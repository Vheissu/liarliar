import io
import wave
from pathlib import Path

from openai import OpenAI

from .settings import save


def transcribe(folder: Path, progress=lambda x: None):
    """Keep each mono PCM request below the transcription upload limit."""
    client = OpenAI(timeout=180, max_retries=1)
    segments = []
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
            reply = client.audio.transcriptions.create(
                model="whisper-1",
                file=("audio.wav", buffer.getvalue(), "audio/wav"),
                response_format="verbose_json",
                timestamp_granularities=["segment"],
                temperature=0,
            )
            for seg in reply.segments or []:
                a = max(start, start + seg.start)
                b = min(end, start + seg.end)
                if b > a and seg.text.strip() and (seg.no_speech_prob or 0) < 0.85:
                    segments.append(
                        {
                            "start": round(a, 3),
                            "end": round(b, 3),
                            "text": seg.text.strip(),
                        }
                    )
            progress(sound.tell() / frames)
            save(folder / "transcript.json", segments)
    return segments
