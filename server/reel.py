"""Render a bounded selection from a local analysis. No model calls."""

import json
import subprocess
from bisect import bisect_right
from functools import lru_cache
from pathlib import Path
from threading import Event
from typing import Annotated

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from pydantic import BaseModel, Field, FiniteFloat, model_validator

from .media import probe
from .settings import ROOT, MediaError

FPS = 30
MINT = "#76f4bf"
INK = (6, 14, 18, 231)
LIGHT = "#d1dfe6"
FACE = json.loads((ROOT / "src" / "face.json").read_text())


class Clip(BaseModel):
    start: Annotated[FiniteFloat, Field(ge=0)]
    peak: FiniteFloat
    title: str = Field(min_length=1, max_length=512)
    scores: list[Annotated[int, Field(ge=-1, le=100)]] = Field(
        min_length=FPS, max_length=14 * FPS
    )
    shifts: list[Annotated[int, Field(ge=-1, le=4)]] = Field(max_length=14 * FPS)

    @property
    def length(self):
        return len(self.scores) / FPS

    @property
    def peak_index(self):
        return round((self.peak - self.start) * FPS)

    @model_validator(mode="after")
    def validate_track(self):
        if (
            len(self.shifts) != len(self.scores)
            or not self.start <= self.peak < self.start + self.length
            or not 0 <= self.peak_index < len(self.scores)
        ):
            raise ValueError("Invalid clip timing or frame count")
        return self


Reel = Annotated[list[Clip], Field(min_length=1, max_length=5)]


@lru_cache(maxsize=48)
def font(size, mono=False):
    # Reuse the web player's bundled fonts with a fallback for FreeType
    # builds without WOFF2 support.
    web = (
        "@fontsource/spline-sans-mono/files/spline-sans-mono-latin-500-normal.woff2"
        if mono
        else "@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2"
    )
    for name in (
        str(ROOT / "node_modules" / web),
        "DejaVuSans-Bold.ttf",
        "Arial Bold.ttf",
    ):
        try:
            face = ImageFont.truetype(name, size)
            if name.endswith(".woff2") and not mono:
                face.set_variation_by_axes([665])
            return face
        except (OSError, ValueError):
            pass
    return ImageFont.load_default(size)


def lines(text, face, width):
    result = []
    line = ""
    for word in text.split():
        if line and face.getlength(line + word) > width:
            result.append(line)
            line = ""
        for ch in word:
            if face.getlength(line + ch) > width:
                result.append(line)
                line = ""
            line += ch
        line += " "
    if line.strip():
        result.append(line.strip())
    return [s.strip() for s in result if s.strip()]


def captions(transcript, clip, face, width):
    # The transcript has segment times. Split long segments into two-line
    # pages in proportion to the text length, preserving the source words.
    for seg in transcript:
        a, b = seg["start"], seg["end"]
        if b <= clip.start or a >= clip.start + clip.length or a >= b:
            continue
        rows = lines(seg["text"], face, width)
        total = sum(map(len, rows))
        done = 0
        for i in range(0, len(rows), 2):
            page = rows[i : i + 2]
            start = a + (b - a) * done / total
            done += sum(map(len, page))
            yield start, a + (b - a) * done / total, page


def stamp(t):
    h, rest = divmod(int(t), 3600)
    return (
        f"{h}:" if h else ""
    ) + f"{rest // 60:02}:{rest % 60:02}.{int(t * 100) % 100:02}"


def colour(value):
    return (
        LIGHT
        if value < 0
        else "#ff8574"
        if value >= 70
        else "#ffc06b"
        if value >= 35
        else MINT
    )


def tracking(draw, pts, row, w, h):
    if not pts.get(10, (0, 0))[0]:
        return
    outline = [pts[k] for k in FACE["outline"]]
    for group in FACE["mesh"]:
        draw.line([pts[k] for k in group], (145, 255, 218, 104))
    for group in FACE["features"]:
        draw.line([pts[k] for k in group], (145, 255, 218, 208))
    draw.line(outline, (145, 255, 218, 184))
    for k in FACE["dots"]:
        x, y = pts[k]
        draw.ellipse((x - 1, y - 1, x + 1, y + 1), fill="#baffea")
    left, top = map(min, zip(*outline))
    right, bottom = map(max, zip(*outline))
    for x, dx in ((left - 12, 1), (right + 12, -1)):
        for y, dy in ((top - 12, 1), (bottom + 12, -1)):
            draw.line([(x + dx * 22, y), (x, y), (x, y + dy * 22)], MINT, 3)
    for point, side, col, label, unit, tint in [
        (468, -1, 2, "Eyes", "%", "#74bdff"),
        (356, 1, 3, "Head", "°", "#ffc076"),
    ]:
        if row[col] is None:
            continue
        x, y = pts[point]
        value = f"{label}   {row[col]:.1f}{unit}"
        face = font(18)
        length = face.getlength(value) + 24
        edge = left - 75 if side < 0 else right + 75
        bx = edge - length if side < 0 else edge
        by = max(116, min(h - 192, y - 48))
        if bx < 10 or bx + length > w - 10:
            continue
        draw.line([(x, y), (edge - side * 18, by), (edge, by)], tint, 2)
        draw.ellipse((x - 6, y - 6, x + 6, y + 6), outline=tint, width=2)
        draw.rounded_rectangle((bx, by - 18, bx + length, by + 18), 6, fill=INK)
        draw.text((bx + 12, by), label, font=face, fill="white", anchor="lm")
        draw.text(
            (bx + length - 12, by),
            f"{row[col]:.1f}{unit}",
            font=face,
            fill=tint,
            anchor="rm",
        )


def render_track(clip, rank, count, size, signals, xy, report, pipe, cancel):
    w, h = size
    rows = signals["frames"]
    times = [row[0] for row in rows]
    content_w, content_h = scaled_size(report["width"], report["height"])
    caption_face = font(33 if w >= 950 else 28)
    pages = list(captions(report["transcript"], clip, caption_face, w * 0.84))
    label = font(20 if w >= 950 else 17)
    title = lines(clip.title, label, w - 212)
    peak = clip.scores[clip.peak_index]
    for n, score in enumerate(clip.scores):
        if cancel.is_set():
            raise MediaError("Export cancelled.")
        t = clip.start + n / FPS
        i = max(0, bisect_right(times, t + 0.00001) - 1)
        image = Image.new("RGBA", size)
        draw = ImageDraw.Draw(image)
        if score >= 0:
            pts = {
                k: (
                    (w - content_w) // 2 + int(x) * content_w // 10000,
                    (h - content_h) // 2 + int(y) * content_h // 10000,
                )
                for k, (x, y) in zip(signals["points"], xy[i])
            }
            tracking(draw, pts, rows[i], w, h)
        # The live score and source timestamp change with the video. Keep
        # the peak label fixed so the build-up remains easy to follow.
        draw.rounded_rectangle((20, 18, 246, 94), 10, fill=INK)
        draw.text((35, 39), "Liar Liar", font=font(24), fill=MINT, anchor="lm")
        draw.text(
            (230, 40), f"{rank} / {count}", font=font(17, True), fill=LIGHT, anchor="rm"
        )
        draw.text((35, 72), stamp(t), font=font(17, True), fill="white", anchor="lm")
        shifts = clip.shifts[n]
        if shifts >= 0:
            draw.text(
                (230, 72), f"{shifts}/4 shifts", font=font(15), fill=LIGHT, anchor="rm"
            )
        draw.rounded_rectangle((w - 217, 18, w - 20, 94), 10, fill=INK)
        draw.text((w - 201, 38), "Lie risk", font=font(18), fill="white", anchor="lm")
        draw.text((w - 36, 38), "Game score", font=font(13), fill=LIGHT, anchor="rm")
        draw.text(
            (w - 202, 70),
            str(score) if score >= 0 else "–",
            font=font(30),
            fill=colour(score),
            anchor="lm",
        )
        draw.text((w - 36, 70), "/ 100", font=font(18, True), fill=LIGHT, anchor="rm")
        for j in range(25):
            draw.rectangle(
                (w - 202 + j * 7, 86, w - 197 + j * 7, 89),
                fill=colour(j * 4) if score > j * 4 else "#425259",
            )
        bar = h - 33 - 24 * len(title)
        draw.rectangle((0, bar, w, h), fill=INK)
        draw.text(
            (24, (bar + h) / 2),
            f"Peak {peak}",
            font=font(21),
            fill=colour(peak),
            anchor="lm",
        )
        for j, line in enumerate(title):
            draw.text((158, bar + 16 + j * 24), line, font=label, fill=LIGHT)
        draw.rectangle((0, h - 4, w * (n + 1) / len(clip.scores), h), fill=MINT)
        caption = next((page for a, b, page in pages if a <= t < b), [])
        if caption:
            step = caption_face.size + 9
            y = bar - 22 - len(caption) * step
            half = max(map(caption_face.getlength, caption)) / 2 + 18
            draw.rounded_rectangle(
                (w / 2 - half, y - 6, w / 2 + half, bar - 16), 8, fill=(3, 7, 10, 220)
            )
            for j, line in enumerate(caption):
                draw.text(
                    (w / 2, y + (j + 0.5) * step),
                    line,
                    anchor="mm",
                    fill="white",
                    font=caption_face,
                )
        pipe.write(image.tobytes())


def scaled_size(w, h):
    scale = min(1280 / max(w, h), max(1, 720 / min(w, h)))
    return tuple(max(2, 2 * round(v * scale / 2)) for v in (w, h))


def command(video, output, clips, size, content, audio, sample):
    w, h = size
    args = [
        "ffmpeg",
        "-v",
        "error",
        "-nostdin",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-s",
        f"{w}x{h}",
        "-r",
        str(FPS),
        "-i",
        "pipe:0",
    ]
    filters = []
    for i, c in enumerate(clips, 1):
        args += ["-ss", str(c.start), "-t", str(c.length + 0.1), "-i", str(video)]
        filters.append(
            f"[{i}:v]fps={FPS}:start_time=0:round=up,tpad=stop_mode=clone:stop_duration=1,trim=end_frame={len(c.scores)},setpts=PTS-STARTPTS[v{i}]"
        )
        if audio:
            filters.append(
                f"[{i}:a]aresample=48000,apad,atrim=end_sample={len(c.scores) * 1600},asetpts=N/SR/TB,afade=t=in:d=0.012,afade=t=out:st={c.length - 0.012}:d=0.012[a{i}]"
            )
    count = len(clips)
    filters.append(
        "".join(f"[v{i + 1}]" for i in range(count))
        + f"concat=n={count}:v=1:a=0,scale={content[0]}:{content[1]}:out_color_matrix=bt709,settb=1/{FPS},setpts=N,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1[base]"
    )
    filters.append("[base][0:v]overlay=shortest=1:format=yuv420[out]")
    if audio:
        # Rebuild timestamps after loudnorm. Resampling can leave gaps in its final packets.
        samples = sum(len(c.scores) for c in clips) * 1600
        filters.append(
            "".join(f"[a{i + 1}]" for i in range(count))
            + f"concat=n={count}:v=0:a=1,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,apad,atrim=end_sample={samples},asetpts=N/SR/TB[sound]"
        )
    args += ["-filter_complex", ";".join(filters), "-map", "[out]"]
    if audio:
        args += ["-map", "[sound]", "-c:a", "aac", "-b:a", "192k"]
    if sample:
        args += [
            "-metadata",
            "comment=PRISM: Snowden Interview, Praxis Films / Laura Poitras, 2013. Excerpt with overlays, CC BY-SA 3.0 https://creativecommons.org/licenses/by-sa/3.0/",
        ]
    return args + [
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-colorspace",
        "bt709",
        "-color_trc",
        "bt709",
        "-color_primaries",
        "bt709",
        "-movflags",
        "+faststart",
        str(output),
    ]


def render(folder: Path, clips: list[Clip], output: Path, cancel: Event):
    video = folder / "video.mp4"
    duration, info, audio = probe(video)
    if any(c.start + c.length > duration + 0.001 for c in clips):
        raise MediaError("A highlight falls outside the video.")
    w, h = info["width"], info["height"]
    content = scaled_size(w, h)
    size = tuple(max(540, n) for n in content)
    report = json.loads((folder / "report.json").read_text())
    signals = json.loads((folder / "signals.json").read_text())
    xy = np.memmap(
        folder / "landmarks.bin",
        dtype="<u2",
        mode="r",
        shape=(len(signals["frames"]), len(signals["points"]), 2),
    )
    args = command(
        video, output, clips, size, content, bool(audio), folder.name == "sample"
    )
    with subprocess.Popen(args, stdin=subprocess.PIPE) as encoder:
        try:
            for i, c in enumerate(clips, 1):
                render_track(
                    c, i, len(clips), size, signals, xy, report, encoder.stdin, cancel
                )
            encoder.stdin.close()
            if encoder.wait(timeout=90):
                raise MediaError("FFmpeg couldn’t encode this reel.")
        finally:
            if encoder.poll() is None:
                encoder.kill()
