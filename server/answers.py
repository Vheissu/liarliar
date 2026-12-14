"""Align spoken answers to video time without sending the transcript for analysis."""

import io
import re
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from openai import OpenAI

ANSWER = re.compile(
    r"\b(yes|yeah|yep|yup|absolutely|no|nope|nah|never)\b", re.IGNORECASE
)
SECONDS = 480


def align_answers(path: Path, transcript):
    candidates = [s for s in transcript if ANSWER.search(s["text"])]
    if not candidates:
        return []
    with wave.open(str(path), "rb") as stream:
        rate = stream.getframerate()
        duration = stream.getnframes() / rate
    client = OpenAI(timeout=180, max_retries=1)
    starts = range(0, int(duration) + 1, SECONDS)
    starts = [
        start
        for start in starts
        if any(
            s["start"] < start + SECONDS + 1 and s["end"] > start - 1
            for s in candidates
        )
    ]

    def align(start):
        offset = max(0, start - 1)
        stop = min(duration, start + SECONDS + 1)
        buf = io.BytesIO()
        with wave.open(str(path), "rb") as sound, wave.open(buf, "wb") as part:
            sound.setpos(offset * rate)
            part.setparams(sound.getparams())
            part.writeframes(sound.readframes(round((stop - offset) * rate)))
        result = client.audio.transcriptions.create(
            model="whisper-1",
            file=("voice.wav", buf.getvalue(), "audio/wav"),
            timestamp_granularities=["word"],
            response_format="verbose_json",
            temperature=0,
        )
        found = []
        for item in result.words or []:
            key = item.word.casefold().strip(' ,.!?;:"“”')
            centre = offset + (item.start + item.end) / 2
            if not start <= centre < start + SECONDS or not ANSWER.fullmatch(key):
                continue
            possible = [
                s
                for s in candidates
                if s["start"] - 0.55 <= centre <= s["end"] + 0.55
                and re.search(rf"\b{key}\b", s["text"], re.IGNORECASE)
            ]
            if not possible:
                continue
            segment = min(
                possible, key=lambda s: max(s["start"] - centre, centre - s["end"], 0)
            )
            found.append(
                {
                    "word": key,
                    "start": round(max(0, offset + item.start), 3),
                    "end": round(min(duration, offset + item.end), 3),
                    "segment": segment["start"],
                }
            )
        return found

    with ThreadPoolExecutor(2) as pool:
        return [answer for batch in pool.map(align, starts) for answer in batch]
