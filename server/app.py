import asyncio
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
from contextlib import asynccontextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event, Thread
from typing import Annotated
from uuid import uuid4

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, TypeAdapter
from starlette.background import BackgroundTask
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import contradictions, discovery
from .media import MAX_BYTES, poster, youtube_id
from .reel import Reel, render
from .reel_edits import ReelUpdate, read_edits, update_edits
from .second_look import FlaggedList, saved_looks, second_look
from .settings import JOBS, MODEL, ROOT, MediaError, save

running: dict[str, subprocess.Popen] = {}
SAMPLE = ROOT / "sample"


class Asked(BaseModel):
    """A question shown on screen while someone recorded their answer."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    start: Annotated[FiniteFloat, Field(ge=0)]
    text: str = Field(min_length=1, max_length=200)
    control: bool = False


AskedList = TypeAdapter(Annotated[list[Asked], Field(max_length=30)])
rendering = asyncio.Lock()
scanning: set[str] = set()
looking: set[str] = set()
# How far each added transcript has got, or why it stopped.
adding: dict[str, dict] = {}


def stop(job: str):
    process = running.pop(job, None)
    if process is not None and process.poll() is None:
        os.killpg(process.pid, signal.SIGTERM)
        try:
            process.wait(timeout=4)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()


def read_meta(folder: Path):
    """One damaged job must not hide the others, or stop the server from starting."""
    try:
        data = json.loads((folder / "meta.json").read_text())
        if data["state"] in ("working", "ready", "error") and data["created"] >= 0:
            return data
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return {
        "id": folder.name,
        "title": "Damaged analysis",
        "channel": "Local file",
        "videoId": "",
        "date": "",
        "created": int(folder.stat().st_mtime),
        "state": "error",
        "stage": "Couldn’t read this analysis. Delete it and analyse the video again.",
        "progress": 0,
    }


def job_status(folder: Path):
    job = folder.name
    done = job in running and running[job].poll() is not None
    data = read_meta(folder)
    if done:
        running.pop(job)
        if data["state"] == "working":
            data.update(
                state="error", stage="Processing stopped before the analysis finished."
            )
            save(folder / "meta.json", data)
    return data


@asynccontextmanager
async def lifespan(_):
    JOBS.mkdir(exist_ok=True, parents=True)
    for path in JOBS.glob("*/meta.json"):
        meta = read_meta(path.parent)
        if meta["state"] == "working":
            meta.update(
                state="error", stage="The server restarted during analysis. Try again."
            )
            save(path, meta)
    yield
    for job in list(running):
        stop(job)


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None)
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["127.0.0.1", "localhost", "testserver", "[::1]"],
)


@app.middleware("http")
async def local_requests(request: Request, call_next):
    if (
        request.method not in {"GET", "HEAD"}
        and request.headers.get("X-Liar-Liar") != "1"
    ):
        return JSONResponse(
            {"detail": "Open the local app to start or delete an analysis."}, 403
        )
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "private, no-store"
    return response


def location(job):
    if job == "sample":
        return SAMPLE
    if re.fullmatch("[0-9a-f]{32}", job) and (JOBS / job / "meta.json").is_file():
        return JOBS / job
    raise HTTPException(404, "Analysis not found.")


@app.get("/api/history")
async def history():
    jobs = [job_status(path.parent) for path in JOBS.glob("*/meta.json")]
    return {
        "jobs": sorted(jobs, key=lambda item: item["created"], reverse=True),
        "hasKey": bool(os.getenv("OPENAI_API_KEY")),
        "model": MODEL,
    }


def launch(folder, job):
    with (folder / "worker.log").open("w") as log:
        running[job] = subprocess.Popen(
            [sys.executable, "-m", "server.worker", job],
            cwd=ROOT,
            stdout=log,
            stderr=log,
            start_new_session=True,
        )


@app.post("/api/analyses", status_code=202)
async def start(
    url: Annotated[str, Form()] = "",
    video: Annotated[UploadFile | None, File()] = None,
    timestamps: Annotated[list[FiniteFloat] | None, Form()] = None,
    title: Annotated[str, Form(max_length=180)] = "",
    questions: Annotated[str, Form(max_length=20000)] = "",
):
    if bool(url.strip()) == bool(video):
        raise HTTPException(400, "Paste a YouTube link or select a video file.")
    if timestamps and min(timestamps) < 0:
        raise HTTPException(400, "Timestamps must be positive or zero.")
    try:
        asked = AskedList.validate_json(questions) if questions else []
    except ValueError as exc:
        raise HTTPException(400, "Couldn’t read the hot seat questions.") from exc
    key = ""
    if url.strip():
        try:
            key = youtube_id(url)
        except ValueError as exc:
            raise HTTPException(
                400, "Use a YouTube video link, including watch, Shorts or youtu.be."
            ) from exc
    if video and video.size and video.size > MAX_BYTES:
        raise HTTPException(413, "Choose a file smaller than 2 GB.")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise HTTPException(503, "Install FFmpeg and ffprobe to read videos.")
    if any(p.poll() is None for p in running.values()):
        raise HTTPException(409, "Finish or cancel the current analysis first.")
    job = uuid4().hex
    folder = JOBS / job
    folder.mkdir(parents=True, mode=0o700)
    meta = {
        "id": job,
        "title": title.strip()
        or (
            Path(video.filename or "Local file").stem[:180]
            if video
            else "YouTube video"
        ),
        "channel": "Hot seat" if asked else "Local file" if video else "YouTube",
        "videoId": key,
        "date": "",
        "created": int(time.time()),
        "examples": timestamps or [],
        "state": "working",
        "stage": "Starting analysis",
        "progress": 1,
    }
    if asked:
        ordered = sorted(asked, key=lambda q: q.start)
        meta["questions"] = [q.model_dump() for q in ordered]
        # The warm-up answers show how this person normally behaves.
        warm = [q.start for q in ordered if q.control]
        rest = [q.start for q in ordered if not q.control]
        if warm and rest and min(rest) - warm[0] >= 5:
            meta["baseline"] = [warm[0], min(rest)]
    try:
        if video:
            with (folder / "input.upload").open("wb") as out:
                while chunk := await video.read(1024 * 1024):
                    if out.tell() + len(chunk) > MAX_BYTES:
                        raise HTTPException(413, "Choose a file smaller than 2 GB.")
                    out.write(chunk)
        if any(p.poll() is None for p in running.values()):
            raise HTTPException(409, "Finish or cancel the current analysis first.")
        save(folder / "meta.json", meta)
        launch(folder, job)
    except Exception:
        shutil.rmtree(folder, ignore_errors=True)
        raise
    return meta


class Rename(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=180)


@app.patch("/api/analyses/{job}")
async def rename(job: str, update: Rename):
    folder = location(job)
    if folder == SAMPLE:
        raise HTTPException(400, "The example keeps its name.")
    if not (folder / "report.json").is_file() or job in scanning:
        raise HTTPException(409, "Wait for this analysis to finish.")
    # The player reads the report and History reads the rest.
    for name in ("report.json", "meta.json"):
        data = json.loads((folder / name).read_text())
        save(folder / name, {**data, "title": update.title})
    return {"title": update.title}


@app.post("/api/analyses/{job}/focus")
def focus(job: str, timestamps: list[FiniteFloat]):
    from .focus import match

    folder = location(job)
    if not (folder / "report.json").is_file():
        raise HTTPException(409, "Wait for this analysis to finish.")
    try:
        return match(folder, timestamps)
    except MediaError as exc:
        raise HTTPException(400, str(exc)) from exc
    except (OSError, ValueError) as exc:
        raise HTTPException(
            409, "Couldn’t read the face track for this recording."
        ) from exc


def cast(job: str, find: bool):
    from .focus import people

    folder = location(job)
    if not (folder / "report.json").is_file():
        raise HTTPException(409, "Wait for this analysis to finish.")
    try:
        return {"people": people(folder, find)}
    except MediaError as exc:
        raise HTTPException(400, str(exc)) from exc
    except (OSError, ValueError) as exc:
        raise HTTPException(
            409, "Couldn’t read the face track for this recording."
        ) from exc


@app.get("/api/analyses/{job}/people")
def known_people(job: str):
    return cast(job, False)


@app.post("/api/analyses/{job}/people")
def find_people(job: str):
    return cast(job, True)


# Route names are fixed here so the client never supplies a cache path.
def scan_source(job: str, detector):
    folder = location(job)
    if not (folder / "report.json").is_file():
        raise HTTPException(409, "Wait for the analysis to finish.")
    report = json.loads((folder / "report.json").read_text())
    name = "discovery" if detector is discovery else "contradictions"
    cache = (
        JOBS.parent / f"sample-{name}.json"
        if folder == SAMPLE
        else folder / f"{name}.json"
    )
    version = contradictions.fingerprint(report, detector.INSTRUCTIONS)
    if cache.exists():
        try:
            data = json.loads(cache.read_text())
            fields = ("moments", "dodges") if detector is discovery else ("pairs",)
            if data.get("fingerprint") == version and all(
                isinstance(data.get(k), list) for k in fields
            ):
                return report, cache, version, {k: data[k] for k in fields}
        except (OSError, ValueError, AttributeError):
            pass
    return report, cache, version, None


async def run_scan(job: str, detector):
    report, cache, version, cached = scan_source(job, detector)
    if cached is not None:
        return cached
    if not report["transcript"] or (
        detector is contradictions and len(report["transcript"]) < 2
    ):
        raise HTTPException(409, "Not enough transcript to scan.")
    if not os.getenv("OPENAI_API_KEY"):
        raise HTTPException(409, "Add an OpenAI key to scan this transcript.")
    if job in scanning:
        raise HTTPException(409, "This transcript is already being scanned.")
    scanning.add(job)
    try:
        try:
            results = await asyncio.to_thread(detector.scan, report)
        except Exception as exc:
            from .worker import model_error

            raise HTTPException(
                502, "Transcript scan failed. " + model_error(exc)
            ) from exc
        location(job)
        if detector is contradictions:
            results = {"pairs": results}
        try:
            save(cache, {"fingerprint": version, **results})
        except OSError as exc:
            raise HTTPException(500, "Couldn’t save the transcript scan.") from exc
        return results
    finally:
        scanning.discard(job)


@app.get("/api/analyses/{job}/contradictions")
async def saved_comparisons(job: str):
    _, _, _, result = scan_source(job, contradictions)
    return {
        "pairs": result["pairs"] if result else None,
        "available": bool(os.getenv("OPENAI_API_KEY")),
    }


@app.post("/api/analyses/{job}/contradictions")
async def compare_statements(job: str):
    return await run_scan(job, contradictions)


@app.get("/api/analyses/{job}/discovery")
async def saved_discovery(job: str):
    _, _, _, result = scan_source(job, discovery)
    return {
        "result": result,
        "available": bool(os.getenv("OPENAI_API_KEY")),
        "scanning": job in scanning,
    }


@app.post("/api/analyses/{job}/discovery")
async def discover(job: str):
    return await run_scan(job, discovery)


def add_words(folder: Path, state: dict):
    from .worker import complete, model_error

    try:
        complete(folder, lambda part: state.update(progress=part))
    except MediaError as exc:
        state["error"] = str(exc)
    except Exception as exc:  # noqa: BLE001 - the page asks for the reason later
        state["error"] = "No transcript yet. " + model_error(exc)
    finally:
        scanning.discard(folder.name)
        state["busy"] = False


@app.get("/api/analyses/{job}/transcript")
async def transcript_progress(job: str):
    location(job)
    return adding.get(job) or {"busy": False, "progress": 0, "error": ""}


@app.post("/api/analyses/{job}/transcript", status_code=202)
async def add_transcript(job: str):
    folder = location(job)
    if folder == SAMPLE:
        raise HTTPException(400, "The example already has its transcript.")
    if not (folder / "report.json").is_file():
        raise HTTPException(409, "Wait for the analysis to finish.")
    if not os.getenv("OPENAI_API_KEY"):
        raise HTTPException(409, "Add an OpenAI key to transcribe this video.")
    if job in scanning:
        raise HTTPException(409, "This video is already being transcribed or scanned.")
    scanning.add(job)
    adding[job] = {"busy": True, "progress": 0, "error": ""}
    # An hour of talking takes longer than a browser waits for one reply.
    Thread(target=add_words, args=(folder, adding[job]), daemon=True).start()
    return adding[job]


@app.get("/api/analyses/{job}/look")
async def looks(job: str):
    return {"looks": saved_looks(location(job))[1]}


@app.post("/api/analyses/{job}/look")
async def look(job: str, tells: FlaggedList):
    from .worker import model_error

    folder = location(job)
    if not (folder / "report.json").is_file():
        raise HTTPException(409, "Wait for the analysis to finish.")
    if not os.getenv("OPENAI_API_KEY"):
        raise HTTPException(409, "Add an OpenAI key to get a second look.")
    if job in looking:
        raise HTTPException(409, "Astra is still looking at another moment.")
    looking.add(job)
    try:
        return {"looks": await asyncio.to_thread(second_look, folder, tells)}
    except MediaError as exc:
        raise HTTPException(400, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(502, "No second look. " + model_error(exc)) from exc
    finally:
        looking.discard(job)


def edit_paths(job: str):
    folder = location(job)
    report = folder / "report.json"
    if not report.is_file():
        raise HTTPException(409, "Wait for the analysis to finish.")
    # Keep the bundled example read-only.
    path = (
        JOBS.parent / "sample-reel-edits.json"
        if folder == SAMPLE
        else folder / "reel-edits.json"
    )
    return path, report


@app.get("/api/analyses/{job}/reel-edits")
async def get_reel_edits(job: str):
    path, _ = edit_paths(job)
    return read_edits(path)


@app.patch("/api/analyses/{job}/reel-edits")
async def save_reel_edits(job: str, update: ReelUpdate):
    path, report = edit_paths(job)
    update_edits(path, report, update)
    return {"saved": True}


@app.post("/api/analyses/{job}/reel")
async def export_reel(
    job: str,
    clips: Reel,
    request: Request,
    vertical: bool = False,
    separate: bool = False,
):
    folder = location(job)
    if not (folder / "report.json").is_file():
        raise HTTPException(409, "Wait for the analysis to finish.")
    if rendering.locked():
        raise HTTPException(
            409, "Another reel is rendering. Try again when it finishes."
        )
    temp = TemporaryDirectory(prefix="liarliar-")
    stem = "liar-liar-highlights" + ("-9x16" if vertical else "")
    output = Path(temp.name) / (stem + (".zip" if separate else ".mp4"))
    cancel = Event()
    try:
        async with rendering:
            task = asyncio.create_task(
                asyncio.to_thread(
                    render, folder, clips, output, cancel, vertical, separate
                )
            )
            try:
                while not task.done():
                    await asyncio.wait([task], timeout=0.25)
                    if await request.is_disconnected():
                        cancel.set()
                await task
            finally:
                cancel.set()
        return FileResponse(
            output,
            media_type="application/zip" if separate else "video/mp4",
            filename=output.name,
            background=BackgroundTask(temp.cleanup),
        )
    except MediaError as exc:
        temp.cleanup()
        raise HTTPException(400, str(exc)) from exc
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        temp.cleanup()
        raise HTTPException(
            500, "Couldn’t render the reel. Check the video and FFmpeg installation."
        ) from exc


@app.delete("/api/analyses/{job}")
async def delete(job: str):
    folder = location(job)
    if folder == SAMPLE:
        raise HTTPException(400, "The example is built in.")
    stop(job)
    shutil.rmtree(folder)
    return {"deleted": job}


@app.get("/api/analyses/{job}/{asset}")
async def asset(job: str, asset: str):
    folder = location(job)
    if (
        asset == "poster.jpg"
        and not (folder / asset).is_file()
        and (folder / "report.json").is_file()
    ):
        # Older analyses never saved a still. Make one the first time it’s wanted.
        start = read_meta(folder).get("startAt") or 0
        await asyncio.to_thread(poster, folder, start)
    if (
        asset
        not in {
            "report.json",
            "signals.json",
            "landmarks.bin",
            "video.mp4",
            "poster.jpg",
        }
        or not (folder / asset).is_file()
    ):
        raise HTTPException(404, "File not found.")
    if asset == "report.json":
        # Serve older analyses without their retired web results. Leave the original file intact.
        report = json.loads((folder / asset).read_text())
        for field in ("checks", "claimRisk"):
            report.pop(field, None)
        report["warnings"] = [
            w
            for w in report.get("warnings", [])
            if not w.startswith("Claim checks unavailable.")
        ]
        return JSONResponse(report)
    return FileResponse(folder / asset)


if (ROOT / "dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True), name="ui")
