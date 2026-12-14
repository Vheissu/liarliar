import io
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from openai import (
    APITimeoutError,
    BadRequestError,
    NotFoundError,
    OpenAI,
    PermissionDeniedError,
)

from .settings import save

CHUNK_SECONDS = 120


def speaker_name(index: int):
    """Anonymous labels persist within one transcription request only."""
    label = ""
    while index:
        index, offset = divmod(index - 1, 26)
        label = chr(ord("A") + offset) + label
    return label


def transcribe_chunk(path, start, client):
    with wave.open(str(path), "rb") as sound:
        rate = sound.getframerate()
        sound.setpos(start * rate)
        chunk = sound.readframes(CHUNK_SECONDS * rate)
        end = sound.tell() / rate
    if end - start < 0.1:
        return end, []
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes(chunk)
    upload = ("audio.wav", buffer.getvalue(), "audio/wav")
    try:
        reply = client.audio.transcriptions.create(
            model="gpt-4o-transcribe-diarize",
            file=upload,
            response_format="diarized_json",
            chunking_strategy="auto",
        )
    except (BadRequestError, PermissionDeniedError, NotFoundError, APITimeoutError):
        reply = client.audio.transcriptions.create(
            model="whisper-1",
            file=upload,
            response_format="verbose_json",
            timestamp_granularities=["segment"],
            temperature=0,
        )
    segments = []
    for seg in reply.segments or []:
        a = round(max(start, start + seg.start), 3)
        b = round(min(end, start + seg.end), 3)
        if (
            b <= a
            or not seg.text.strip()
            or (getattr(seg, "no_speech_prob", 0) or 0) >= 0.85
        ):
            continue
        part = {"start": a, "end": b, "text": seg.text.strip()}
        voice = getattr(seg, "speaker", None)
        if voice is not None and str(voice).strip().lower() not in {"", "unknown"}:
            part["speaker"] = voice
        segments.append(part)
    return end, segments


def transcribe(folder: Path, progress=lambda x: None):
    """Use bounded chunks. Slow responses on long recordings can exceed request timeouts."""
    path = folder / "audio.wav"
    client = OpenAI(timeout=180, max_retries=1)
    with wave.open(str(path), "rb") as sound:
        duration = sound.getnframes() / sound.getframerate()
    segments = []
    next_id = 1
    with ThreadPoolExecutor(4) as pool:
        for end, parts in pool.map(
            lambda t: transcribe_chunk(path, t, client),
            range(0, int(duration) + 1, CHUNK_SECONDS),
        ):
            # A label such as "A" can refer to different voices in independent calls.
            names = {}
            for part in parts:
                if "speaker" in part:
                    key = part["speaker"]
                    if key not in names:
                        names[key] = speaker_name(next_id)
                        next_id += 1
                    part["speaker"] = names[key]
                segments.append(part)
            progress(end / duration)
            save(folder / "transcript.json", segments)
    return segments
