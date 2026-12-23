import json
import os
import sys
import traceback
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock

from openai import APIStatusError, OpenAIError

from .answers import align_answers
from .focus import appearance_index
from .media import download, extract_audio, poster, prepare, probe
from .review import changes, describe
from .settings import JOBS, MODEL, MediaError, save
from .signals import measure
from .transcript import transcribe


def model_error(error):
    if isinstance(error, APIStatusError):
        if error.status_code == 401:
            return "OpenAI rejected the API key."
        if error.status_code == 429:
            return "OpenAI returned a usage or rate limit."
        if error.status_code in (403, 404):
            return "OpenAI didn’t grant access to this model."
    if isinstance(error, OpenAIError):
        return "The OpenAI request failed."
    return "The response couldn’t be processed."


# Each remote step can fail alone. Its warning starts with this label.
REMOTE = ("Transcript", "Answer timing", "Visual notes")
NO_KEY = "Add OPENAI_API_KEY on the server to enable transcription and Astra review."


def optional(warnings, label, task, default):
    try:
        return task()
    except Exception as error:  # noqa: BLE001 - report failures at the job boundary
        # Keep measurements available even if just one remote step fails.
        print(f"{label}: {type(error).__name__}", file=sys.stderr)
        warnings.append(f"{label} unavailable. {model_error(error)}")
        return default


def complete(folder: Path, progress=lambda part: None):
    """Add the remote steps to an analysis made without a key, or after a failure.

    Tracking takes most of the time and never leaves the machine, so keep it.
    """
    report = json.loads((folder / "report.json").read_text())
    frames = json.loads((folder / "signals.json").read_text())["frames"]
    warnings = [
        w for w in report["warnings"] if w != NO_KEY and not w.startswith(REMOTE)
    ]
    duration, _, audio = probe(folder / "video.mp4")
    if audio is None:
        raise MediaError("This video has no sound to transcribe.")
    with TemporaryDirectory(prefix="liarliar-") as temp:
        sound = Path(temp) / "audio.wav"
        extract_audio(folder / "video.mp4", sound, duration)
        # A failure here leaves the saved analysis untouched.
        text = transcribe(Path(temp), lambda part: progress(part * 0.8))
        if not text:
            raise MediaError("No speech was found in this video.")
        answers = optional(
            warnings, "Answer timing", lambda: align_answers(sound, text), []
        )
        progress(0.9)
    moments = report["moments"]
    if any(not m["note"] for m in moments):
        moments = optional(
            warnings,
            "Visual notes",
            lambda: describe(folder, moments, frames),
            moments,
        )
    report.update(
        transcript=text,
        answers=answers,
        moments=moments,
        warnings=warnings,
        model=MODEL,
    )
    save(folder / "report.json", report)
    meta = json.loads((folder / "meta.json").read_text())
    save(folder / "meta.json", {**meta, "model": MODEL})
    return report


def analyse(folder: Path, meta: dict):
    lock = Lock()
    warnings = []
    scores = {"tracking": 0, "speech": 0}

    def status(stage, progress):
        meta.update(stage=stage, progress=round(progress, 1))
        save(folder / "meta.json", meta)

    def advance(part, n):
        with lock:
            scores[part] = n
            message = (
                "Tracking video frames"
                if scores["tracking"] < 1
                else "Transcribing audio"
            )
            status(message, 9 + 66 * scores["tracking"] + 17 * scores["speech"])

    if meta["videoId"]:
        status("Fetching video from YouTube", 2)
        source, details = download(folder, meta["videoId"])
        meta.update(details)
    else:
        source = folder / "input.upload"
    status("Preparing video and audio", 6)
    meta.update(prepare(folder, source))
    source.unlink(missing_ok=True)
    status("Loading tracking models", 9)
    key = bool(os.environ.get("OPENAI_API_KEY"))
    if not key:
        warnings.append(NO_KEY)

    def speech():
        text, answers = [], []
        if key and (folder / "audio.wav").is_file():
            text = optional(
                warnings,
                "Transcript",
                lambda: transcribe(folder, lambda x: advance("speech", x * 0.8)),
                [],
            )
            if text:
                answers = optional(
                    warnings,
                    "Answer timing",
                    lambda: align_answers(folder / "audio.wav", text),
                    [],
                )
        advance("speech", 1)
        return text, answers

    with ThreadPoolExecutor(1) as pool:
        transcript = pool.submit(speech)
        data = measure(folder, lambda x: advance("tracking", x))
        save(folder / "signals.json", data)
        text, answers = transcript.result()

    (folder / "audio.wav").unlink(missing_ok=True)
    (folder / "transcript.json").unlink(missing_ok=True)
    status("Reviewing key frames", 94)
    moments = changes(data["frames"])
    if key and moments:
        moments = optional(
            warnings,
            "Visual notes",
            lambda: describe(folder, moments, data["frames"]),
            moments,
        )
    status("Finding people", 97)
    try:
        appearance_index(folder)
    except Exception:  # noqa: BLE001 - the player can look for them later
        traceback.print_exc()
    visible = next((f[0] for f in data["frames"] if None not in f[1:5] and not f[5]), 0)
    meta.update(
        state="ready",
        stage="Complete",
        progress=100,
        startAt=visible,
        poster=poster(folder, visible),
        model=MODEL if key else None,
    )
    save(
        folder / "report.json",
        dict(
            **meta, transcript=text, answers=answers, moments=moments, warnings=warnings
        ),
    )
    save(folder / "meta.json", meta)


def run(folder):
    meta = json.loads((folder / "meta.json").read_text())
    try:
        analyse(folder, meta)
    except Exception as error:  # noqa: BLE001 - report failures at the job boundary
        traceback.print_exc()
        reason = (
            str(error)
            if isinstance(error, MediaError)
            else "Analysis stopped. Check the server log and try again."
        )
        meta.update(state="error", stage=reason)
        save(folder / "meta.json", meta)


if __name__ == "__main__":
    run(JOBS / sys.argv[1])
