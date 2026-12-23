import json
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

from .settings import MediaError

MAX_DURATION = 7200
MAX_BYTES = 2 * 1024**3


def youtube_id(value: str):
    """Accept video links, then reconstruct the URL rather than handing user input to yt-dlp."""
    value = value.strip()
    parsed = urlsplit(value if "://" in value else f"https://{value}")
    host = parsed.hostname
    parts = parsed.path.strip("/").split("/")
    key = ""
    if (
        parsed.scheme not in {"http", "https"}
        or parsed.username is not None
        or parsed.port
    ):
        raise ValueError("Invalid URL")
    if host in {"youtu.be", "www.youtu.be"} and len(parts) == 1:
        key = parts[0]
    elif host in {
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "music.youtube.com",
        "www.youtube-nocookie.com",
    }:
        if parts == ["watch"]:
            key = parse_qs(parsed.query).get("v", [""])[0]
        elif len(parts) == 2 and parts[0] in {"shorts", "embed", "live", "v"}:
            key = parts[1]
    if not re.fullmatch(r"[a-zA-Z0-9_-]{11}", key):
        raise ValueError("Invalid video ID")
    return key


def download(folder: Path, video_id: str):
    args = [
        sys.executable,
        "-m",
        "yt_dlp",
        "--ignore-config",
        "--no-playlist",
        "--no-progress",
        "--no-warnings",
        "--no-simulate",
        "--no-cache-dir",
        "--no-write-info-json",
        "--socket-timeout",
        "25",
        "--retries",
        "2",
        "--max-filesize",
        str(MAX_BYTES),
        "--match-filter",
        f"!is_live & duration <= {MAX_DURATION}",
        "-f",
        "bv[height<=720][vcodec^=avc]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv[height<=720]+ba/b[height<=720]/worst",
        "--merge-output-format",
        "mp4",
        "-o",
        str(folder / "input.%(ext)s"),
        "--print",
        "after_move:%(.{title,uploader,upload_date,filepath})j",
        f"https://www.youtube.com/watch?v={video_id}",
    ]
    try:
        proc = subprocess.run(
            args, check=False, capture_output=True, timeout=1200, text=True
        )
    except subprocess.TimeoutExpired as exc:
        raise MediaError("YouTube timed out. Try again or upload the file.") from exc
    if proc.returncode:
        if "sign in" in proc.stderr.lower() or "private video" in proc.stderr.lower():
            raise MediaError(
                "YouTube requires sign-in for this video. Upload a copy you have permission to use."
            )
        raise MediaError(
            "YouTube didn’t provide a playable video. Check the link or upload the file."
        )
    if not proc.stdout.strip():
        raise MediaError("Choose a recorded video under two hours and 2 GB.")
    info = json.loads(proc.stdout.strip().splitlines()[-1])
    source = Path(info["filepath"]).resolve()
    if (
        source.parent != folder.resolve()
        or source.stem != "input"
        or not source.is_file()
    ):
        raise MediaError("The video didn’t finish downloading.")
    return source, {
        "title": info.get("title") or "YouTube video",
        "channel": info.get("uploader") or "YouTube",
        "date": info.get("upload_date") or "",
    }


def probe(path: Path):
    # Only accept self-contained video files, including on the upload route.
    try:
        result = subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-protocol_whitelist",
                "file",
                "-format_whitelist",
                "mov,matroska,webm,avi,mpeg,mpegts,flv,asf",
                "-show_entries",
                "format=duration:stream=codec_type,codec_name,width,height,duration,pix_fmt:stream_tags=rotate:stream_side_data=rotation",
                "-of",
                "json",
                str(path),
            ],
            timeout=45,
        )
        data = json.loads(result)
        video = next(s for s in data["streams"] if s["codec_type"] == "video")
        audio = next((s for s in data["streams"] if s["codec_type"] == "audio"), None)
        duration = float(
            video.get("duration") or data["format"].get("duration") or last_packet(path)
        )
    except (subprocess.SubprocessError, ValueError, KeyError, StopIteration) as exc:
        raise MediaError(
            "Couldn’t read this video. Try an MP4, WebM or MOV file."
        ) from exc
    if not 0 < duration <= MAX_DURATION:
        raise MediaError("Choose a video up to two hours long.")
    return duration, video, audio


def last_packet(path: Path):
    """Browsers record without writing a length. Find where the video ends."""
    result = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-protocol_whitelist",
            "file",
            "-format_whitelist",
            "matroska,webm,mov",
            "-select_streams",
            "v:0",
            "-show_entries",
            "packet=pts_time",
            "-of",
            "csv=p=0",
            str(path),
        ],
        timeout=120,
        text=True,
    )
    times = [
        float(line.strip(",")) for line in result.split() if line.strip(",") != "N/A"
    ]
    return max(times, default=0)


def ffmpeg(*args):
    try:
        subprocess.run(
            ["ffmpeg", "-nostdin", "-y", "-v", "error", *map(str, args)],
            check=True,
            timeout=1800,
        )
    except subprocess.SubprocessError as exc:
        raise MediaError("Couldn’t decode the video. Try another file.") from exc


def prepare(folder, source):
    _, video, audio = probe(source)
    target = folder / "video.mp4"
    mapping = ["-map", "0:v:0", "-map", "0:a:0?", "-map_metadata", "-1"]
    compatible = (
        video["codec_name"] == "h264"
        and video.get("pix_fmt") == "yuv420p"
        and max(video["width"], video["height"]) <= 1920
        and not video.get("side_data_list")
    )
    codec = (
        ["-c:v", "copy"]
        if compatible
        else [
            "-vf",
            "scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
            "-fps_mode",
            "passthrough",
        ]
    )
    ffmpeg(
        "-protocol_whitelist",
        "file",
        "-i",
        source,
        *mapping,
        *codec,
        "-c:a",
        "copy" if audio and audio["codec_name"] == "aac" else "aac",
        "-movflags",
        "+faststart",
        target,
    )
    duration, video, _ = probe(target)
    if audio:
        extract_audio(target, folder / "audio.wav", duration)
    return {
        "duration": round(duration, 4),
        "width": video["width"],
        "height": video["height"],
    }


def extract_audio(video: Path, target: Path, duration: float):
    """Mono 16 kHz speech audio, padded so its clock matches the video."""
    ffmpeg(
        "-i",
        video,
        "-vn",
        "-t",
        duration,
        "-af",
        "aresample=async=1:first_pts=0",
        "-ac",
        "1",
        "-ar",
        "16000",
        target,
    )


def poster(folder: Path, start: float) -> bool:
    """Save a still for History and the player. Never expose a half-written one."""
    temp = folder / f"poster-{uuid4().hex}.jpg"
    try:
        ffmpeg(
            "-ss",
            start,
            "-i",
            folder / "video.mp4",
            "-an",
            "-frames:v",
            "1",
            "-q:v",
            "3",
            temp,
        )
        temp.replace(folder / "poster.jpg")
    except (MediaError, OSError):
        temp.unlink(missing_ok=True)
        return False
    return True
