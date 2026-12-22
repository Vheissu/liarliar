"""Render a bounded selection from a local analysis. No model calls."""

import json
import subprocess
from bisect import bisect_right
from functools import lru_cache
from itertools import pairwise
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from typing import Annotated, Literal
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from pydantic import AfterValidator, BaseModel, Field, FiniteFloat, model_validator

from . import portrait
from .media import probe
from .settings import ROOT, MediaError

FPS = 30
MAX_CLIP_FRAMES = 60 * FPS
MINT = "#76f4bf"
INK = (6, 14, 18, 231)
LIGHT = "#d1dfe6"
FACE = json.loads((ROOT / "src" / "face.json").read_text())


ShortPart = Literal["Earlier", "Later", "Moment", "Question", "Reply"]


class Clip(BaseModel):
    part: ShortPart | None = None
    start: Annotated[FiniteFloat, Field(ge=0)]
    peak: FiniteFloat
    title: str = Field(min_length=1, max_length=512)
    scores: list[Annotated[int, Field(ge=-1, le=100)]] = Field(
        min_length=FPS, max_length=MAX_CLIP_FRAMES
    )
    shifts: list[Annotated[int, Field(ge=-1, le=4)]] = Field(max_length=MAX_CLIP_FRAMES)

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


def check_reel_duration(clips: list[Clip]):
    # Keep the existing five-minute render budget while allowing more short clips.
    if sum(len(c.scores) for c in clips) > 5 * MAX_CLIP_FRAMES:
        raise ValueError("Select at most five minutes of video.")
    return clips


Reel = Annotated[
    list[Clip], Field(min_length=1, max_length=20), AfterValidator(check_reel_duration)
]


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


def balanced(rows, face, width):
    """Move a line break without changing the caption's words or timing."""
    if len(rows) != 2:
        return rows
    a, b = rows
    while " " in a:
        before, word = a.rsplit(" ", 1)
        after = word + " " + b
        if face.getlength(after) > width or face.getlength(after) >= face.getlength(a):
            break
        a, b = before, after
    return [a, b]


def captions(transcript, clip, face, width, *, balance=False):
    # The transcript has segment times. Split long segments into two-line
    # pages in proportion to the text length, preserving the source words.
    for seg in transcript:
        a, b = seg["start"], seg["end"]
        # Snapping dialogue to the peak's frame grid can leave a fraction
        # of the previous or next caption at the cut. Avoid a one-frame flash.
        if min(b, clip.start + clip.length) - max(a, clip.start) < 1 / FPS:
            continue
        rows = lines(seg["text"], face, width)
        total = sum(map(len, rows))
        done = 0
        for i in range(0, len(rows), 2):
            page = rows[i : i + 2]
            start = a + (b - a) * done / total
            done += sum(map(len, page))
            if balance:
                page = balanced(page, face, width)
            yield start, a + (b - a) * done / total, page


def stamp(t):
    h, rest = divmod(int(t), 3600)
    return (
        f"{h}:" if h else ""
    ) + f"{rest // 60:02}:{rest % 60:02}.{int(t * 100 + 0.000001) % 100:02}"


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


def tracking(draw, pts, row, w, h, vertical=False):
    if not pts.get(10, (0, 0))[0]:
        return
    outline = [pts[k] for k in FACE["outline"]]
    for group in FACE["mesh"]:
        draw.line([pts[k] for k in group], (145, 255, 218, 104))
    for group in FACE["features"]:
        draw.line(
            [pts[k] for k in group], (145, 255, 218, 208), width=2 if vertical else 1
        )
    draw.line(outline, (145, 255, 218, 184), width=2 if vertical else 1)
    for k in FACE["dots"]:
        x, y = pts[k]
        draw.ellipse((x - 1, y - 1, x + 1, y + 1), fill="#baffea")
    left, top = map(min, zip(*outline))
    right, bottom = map(max, zip(*outline))
    for x, dx in ((left - 12, 1), (right + 12, -1)):
        for y, dy in ((top - 12, 1), (bottom + 12, -1)):
            draw.line([(x + dx * 22, y), (x, y), (x, y + dy * 22)], MINT, 3)
    if vertical:
        return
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
        if count > 1:
            draw.text(
                (230, 40),
                f"{rank} / {count}",
                font=font(17, True),
                fill=LIGHT,
                anchor="rm",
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
            f"Peak {peak}" if peak >= 0 else "Unscored",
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


def video_filter(clip):
    return (
        f"fps={FPS}:start_time=0:round=up,tpad=stop_mode=clone:stop_duration=1,"
        f"trim=end_frame={len(clip.scores)},setpts=PTS-STARTPTS"
    )


def portrait_title(title, comparison=False):
    width = 760 if comparison else 595
    for size in range(42 if comparison else 36, 25, -2):
        label = font(size)
        rows = lines(title, label, width)
        if len(rows) <= 2:
            return balanced(rows, label, width) if comparison else rows, label
    # Keep even unusually long custom titles inside the panel.
    last = rows[1]
    while label.getlength(last + "…") > width:
        last = last[:-1]
    return [rows[0], last.rstrip() + "…"], label


def portrait_hud(
    draw, rank, count, t, score, shifts, row, peak, progress, title, part=None
):
    # Leave room above, to the right and below for social video controls.
    draw.rounded_rectangle((78, 214, 906, 354), 20, fill=INK)
    accent = "#ffc06b" if part in ("Later", "Reply") else MINT
    draw.text(
        (108, 255),
        part.upper() if part else "Liar Liar",
        font=font(34 if part == "Question" else 42 if part else 45),
        fill=accent,
        anchor="lm",
    )
    if count > 1:
        draw.text(
            (430, 255),
            f"{rank} / {count}",
            font=font(28, True),
            fill=LIGHT,
            anchor="rm",
        )
    draw.text((108, 313), stamp(t), font=font(32, True), fill="white", anchor="lm")
    draw.line((473, 240, 473, 328), "#425259", 2)
    draw.text((510, 254), "Lie risk", font=font(35), fill="white", anchor="lm")
    draw.text((510, 295), "Game score", font=font(23), fill=LIGHT, anchor="lm")
    draw.text(
        (785, 273),
        str(score) if score >= 0 else "–",
        font=font(55),
        fill=colour(score),
        anchor="rm",
    )
    draw.text((875, 280), "/100", font=font(28, True), fill=LIGHT, anchor="rm")
    for j in range(25):
        x = 510 + j * 15
        draw.rectangle(
            (x, 324, x + 11, 331), fill=colour(j * 4) if score > j * 4 else "#425259"
        )

    draw.rounded_rectangle((78, 1075, 906, 1153), 16, fill=INK)
    for x, name, value, tint in [
        (108, "Eyes", f"{row[2]:.1f}%" if row[2] is not None else "–", "#74bdff"),
        (382, "Head", f"{row[3]:.1f}°" if row[3] is not None else "–", "#ffc076"),
        (660, "Shifts", f"{shifts}/4" if shifts >= 0 else "–", MINT),
    ]:
        draw.text((x, 1113), name, font=font(30), anchor="lm", fill=LIGHT)
        draw.text(
            (x + 105, 1113),
            value if score >= 0 else "–",
            font=font(30, True),
            anchor="lm",
            fill=tint,
        )

    rows, label = title
    draw.rounded_rectangle((78, 1330, 906, 1460), 16, fill=INK)
    if not part:
        draw.text(
            (108, 1389),
            f"Peak {peak}" if peak >= 0 else "Unscored",
            font=font(33),
            fill=colour(peak),
            anchor="lm",
        )
    for j, line in enumerate(rows):
        draw.text(
            (
                492 if part else 281,
                1389 + (j - (len(rows) - 1) / 2) * (48 if part else 43),
            ),
            line,
            font=label,
            fill="white",
            anchor="mm" if part else "lm",
        )
    draw.rounded_rectangle((108, 1441, 876, 1447), 3, fill="#425259")
    draw.rounded_rectangle((108, 1441, 108 + 768 * progress, 1447), 3, fill=accent)


def render_vertical(clip, rank, count, video, signals, xy, report, pipe, cancel):
    w, h = report["width"], report["height"]
    rows = signals["frames"]
    times = [row[0] for row in rows]
    indices = [
        max(0, bisect_right(times, clip.start + n / FPS + 0.00001) - 1)
        for n in range(len(clip.scores))
    ]
    cuts = [False] + [
        any(rows[k][5] for k in range(a + 1, b + 1)) for a, b in pairwise(indices)
    ]
    faces = [
        xy[i] if score >= 0 and xy[i].any() else None
        for i, score in zip(indices, clip.scores, strict=True)
    ]
    crops = portrait.follow(w, h, faces, cuts, FPS)
    caption_face = font(49)
    pages = list(captions(report["transcript"], clip, caption_face, 776, balance=True))
    title = portrait_title(clip.title, bool(clip.part))
    peak = clip.scores[clip.peak_index]
    # Decode only this clip and stream frames straight into the final encode.
    args = [
        "ffmpeg",
        "-v",
        "error",
        "-nostdin",
        "-ss",
        str(clip.start),
        "-t",
        str(clip.length + 0.1),
        "-i",
        str(video),
        "-an",
        "-vf",
        video_filter(clip),
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "pipe:1",
    ]
    with subprocess.Popen(args, stdout=subprocess.PIPE) as decoder:
        try:
            for n, crop in enumerate(crops):
                if cancel.is_set():
                    raise MediaError("Export cancelled.")
                data = decoder.stdout.read(w * h * 3)
                if len(data) != w * h * 3:
                    raise MediaError("Couldn’t read the selected video frames.")
                source = np.frombuffer(data, np.uint8).reshape(h, w, 3)
                image = Image.fromarray(crop.crop(source))
                draw = ImageDraw.Draw(image, "RGBA")
                t = clip.start + n / FPS
                row = rows[indices[n]]
                if faces[n] is not None:
                    pts = crop.project(signals["points"], faces[n])
                    tracking(draw, pts, row, *portrait.SIZE, vertical=True)
                portrait_hud(
                    draw,
                    rank,
                    count,
                    t,
                    clip.scores[n],
                    clip.shifts[n],
                    row,
                    peak,
                    (n + 1) / len(crops),
                    title,
                    clip.part,
                )
                caption = next((page for a, b, page in pages if a <= t < b), [])
                if caption:
                    half = max(map(caption_face.getlength, caption)) / 2 + 24
                    y = 1298 - 60 * len(caption)
                    draw.rounded_rectangle(
                        (492 - half, y - 10, 492 + half, 1308), 16, fill=(3, 7, 10, 225)
                    )
                    for j, line in enumerate(caption):
                        draw.text(
                            (492, y + 30 + j * 60),
                            line,
                            font=caption_face,
                            fill="white",
                            anchor="mm",
                        )
                pipe.write(image.tobytes())
            if decoder.wait(timeout=15):
                raise MediaError("FFmpeg couldn’t decode this clip.")
        finally:
            if decoder.poll() is None:
                decoder.kill()


def scaled_size(w, h):
    scale = min(1280 / max(w, h), max(1, 720 / min(w, h)))
    return tuple(max(2, 2 * round(v * scale / 2)) for v in (w, h))


def command(video, output, clips, size, content, audio, sample, vertical):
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
        "rgb24" if vertical else "rgba",
        "-s",
        f"{w}x{h}",
        "-r",
        str(FPS),
        "-i",
        "pipe:0",
    ]
    filters = []
    for i, c in enumerate(clips, 1):
        if audio or not vertical:
            args += ["-ss", str(c.start), "-t", str(c.length + 0.1), "-i", str(video)]
        if not vertical:
            filters.append(f"[{i}:v]{video_filter(c)}[v{i}]")
        if audio:
            filters.append(
                f"[{i}:a]aresample=48000,apad,atrim=end_sample={len(c.scores) * 1600},asetpts=N/SR/TB,afade=t=in:d=0.012,afade=t=out:st={c.length - 0.012}:d=0.012[a{i}]"
            )
    count = len(clips)
    if vertical:
        filters.append(
            "[0:v]scale=out_color_matrix=bt709,format=yuv420p,setsar=1[picture]"
        )
    else:
        filters.append(
            "".join(f"[v{i + 1}]" for i in range(count))
            + f"concat=n={count}:v=1:a=0,scale={content[0]}:{content[1]}:out_color_matrix=bt709,settb=1/{FPS},setpts=N,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1[base]"
        )
        filters.append("[base][0:v]overlay=shortest=1:format=yuv420[picture]")
    # Set tags on the frames too. FFmpeg can discard encoder-only colour
    # metadata when the input is a raw RGB pipe.
    filters.append(
        "[picture]setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709[out]"
    )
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


def render(
    folder: Path,
    clips: list[Clip],
    output: Path,
    cancel: Event,
    vertical=False,
    separate=False,
):
    video = folder / "video.mp4"
    duration, info, audio = probe(video)
    if any(c.start + c.length > duration + 0.001 for c in clips):
        raise MediaError("A highlight falls outside the video.")
    w, h = info["width"], info["height"]
    content = scaled_size(w, h)
    size = portrait.SIZE if vertical else tuple(max(540, n) for n in content)
    report = json.loads((folder / "report.json").read_text())
    signals = json.loads((folder / "signals.json").read_text())
    xy = np.memmap(
        folder / "landmarks.bin",
        dtype="<u2",
        mode="r",
        shape=(len(signals["frames"]), len(signals["points"]), 2),
    )

    def encode(batch: list[Clip], destination: Path):
        if cancel.is_set():
            raise MediaError("Export cancelled.")
        args = command(
            video,
            destination,
            batch,
            size,
            content,
            bool(audio),
            folder.name == "sample",
            vertical,
        )
        with subprocess.Popen(args, stdin=subprocess.PIPE) as encoder:
            try:
                for i, clip in enumerate(batch, 1):
                    if vertical:
                        render_vertical(
                            clip,
                            i,
                            len(batch),
                            video,
                            signals,
                            xy,
                            report,
                            encoder.stdin,
                            cancel,
                        )
                    else:
                        render_track(
                            clip,
                            i,
                            len(batch),
                            size,
                            signals,
                            xy,
                            report,
                            encoder.stdin,
                            cancel,
                        )
                encoder.stdin.close()
                if encoder.wait(timeout=90):
                    raise MediaError("FFmpeg couldn’t encode this reel.")
            finally:
                if encoder.poll() is None:
                    encoder.kill()

    if not separate:
        encode(clips, output)
        return

    # MP4 is already compressed. Reuse one scratch file in the request's
    # temporary directory, keeping each encode independent and seekable.
    with TemporaryDirectory(dir=output.parent) as work, ZipFile(output, "w") as archive:
        scratch = Path(work) / "clip.mp4"
        for rank, clip in enumerate(clips, 1):
            encode([clip], scratch)
            timestamp = stamp(clip.peak).replace(":", "-")
            peak = clip.scores[clip.peak_index]
            score = f"peak-{peak}" if peak >= 0 else "unscored"
            archive.write(scratch, f"{rank:02d}-at-{timestamp}-{score}.mp4")
