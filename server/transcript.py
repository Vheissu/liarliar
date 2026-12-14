import io
import wave
from pathlib import Path

from openai import BadRequestError, NotFoundError, OpenAI, PermissionDeniedError

from .settings import save


def speaker_name(index: int):
    """Anonymous labels persist within one transcription request only."""
    label = ""
    while index:
        index, offset = divmod(index - 1, 26)
        label = chr(ord("A") + offset) + label
    return label


def transcribe(folder: Path, progress=lambda x: None):
    """Keep each mono PCM request below the transcription upload limit."""
    client = OpenAI(timeout=240, max_retries=1)
    segments = []
    diarise = True
    next_id = 1
    with wave.open(str(folder / "audio.wav"), "rb") as sound:
        rate = sound.getframerate()
        frames = sound.getnframes()
        while sound.tell() < frames:
            start = sound.tell() / rate
            chunk = sound.readframes(600 * rate)
            end = sound.tell() / rate
            if end - start < 0.1:
                break
            buffer = io.BytesIO()
            with wave.open(buffer, "wb") as out:
                out.setnchannels(1)
                out.setsampwidth(2)
                out.setframerate(rate)
                out.writeframes(chunk)
            upload = ("audio.wav", buffer.getvalue(), "audio/wav")
            if diarise:
                try:
                    reply = client.audio.transcriptions.create(
                        model="gpt-4o-transcribe-diarize",
                        file=upload,
                        response_format="diarized_json",
                        chunking_strategy="auto",
                    )
                except (BadRequestError, PermissionDeniedError, NotFoundError):
                    diarise = False
            if not diarise:
                reply = client.audio.transcriptions.create(
                    model="whisper-1",
                    file=upload,
                    response_format="verbose_json",
                    timestamp_granularities=["segment"],
                    temperature=0,
                )
            # Dissimilar voices can both be called "A" in two independent requests.
            labels = {}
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
                if voice is not None and str(voice).strip().lower() not in {
                    "",
                    "unknown",
                }:
                    if voice not in labels:
                        labels[voice] = speaker_name(next_id)
                        next_id += 1
                    part["speaker"] = labels[voice]
                segments.append(part)
            progress(sound.tell() / frames)
            save(folder / "transcript.json", segments)
    return segments
