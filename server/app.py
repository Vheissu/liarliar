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
from threading import Event
from typing import Annotated
from uuid import uuid4

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import FiniteFloat
from starlette.background import BackgroundTask
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import contradictions
from .media import MAX_BYTES, youtube_id
from .reel import Reel, render
from .reel_edits import ReelUpdate, read_edits, update_edits
from .settings import JOBS, MODEL, ROOT, MediaError, save

running: dict[str, subprocess.Popen] = {}
SAMPLE = ROOT / "sample"
rendering = asyncio.Lock()
scanning: set[str] = set()


def stop(job: str):
    process = running.pop(job, None)
    if process is not None and process.poll() is None:
        os.killpg(process.pid, signal.SIGTERM)
        try:
            process.wait(timeout=4)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()


def job_status(folder: Path):
    job = folder.name
    done = job in running and running[job].poll() is not None
    data = json.loads((folder / "meta.json").read_text())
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
        meta = json.loads(path.read_text())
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
):
    if bool(url.strip()) == bool(video):
        raise HTTPException(400, "Paste a YouTube link or select a video file.")
    if timestamps and min(timestamps) < 0:
        raise HTTPException(400, "Timestamps must be positive or zero.")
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
        "title": Path(video.filename or "Local file").stem[:180]
        if video
        else "YouTube video",
        "channel": "Local file" if video else "YouTube",
        "videoId": key,
        "date": "",
        "created": int(time.time()),
        "examples": timestamps or [],
        "state": "working",
        "stage": "Starting analysis",
        "progress": 1,
    }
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


def comparison_source(job: str):
    folder = location(job)
    if not (folder / "report.json").is_file():
        raise HTTPException(409, "Wait for the analysis to finish.")
    report = json.loads((folder / "report.json").read_text())
    cache = (
        JOBS.parent / "sample-contradictions.json"
        if folder == SAMPLE
        else folder / "contradictions.json"
    )
    version = contradictions.fingerprint(report)
    if cache.exists():
        try:
            data = json.loads(cache.read_text())
            if data.get("fingerprint") == version and isinstance(
                data.get("pairs"), list
            ):
                return report, cache, version, data["pairs"]
        except (OSError, ValueError, AttributeError):
            pass
    return report, cache, version, None


@app.get("/api/analyses/{job}/contradictions")
async def saved_comparisons(job: str):
    _, _, _, pairs = comparison_source(job)
    return {"pairs": pairs, "available": bool(os.getenv("OPENAI_API_KEY"))}


@app.post("/api/analyses/{job}/contradictions")
async def compare_statements(job: str):
    report, cache, version, pairs = comparison_source(job)
    if pairs is not None:
        return {"pairs": pairs}
    if len(report["transcript"]) < 2:
        raise HTTPException(409, "This video needs at least two transcript lines.")
    if not os.getenv("OPENAI_API_KEY"):
        raise HTTPException(409, "Add an OpenAI key to scan this transcript.")
    if job in scanning:
        raise HTTPException(409, "This transcript is already being scanned.")
    scanning.add(job)
    try:
        try:
            pairs = await asyncio.to_thread(contradictions.scan, report)
        except Exception as exc:
            from .worker import model_error

            raise HTTPException(
                502, "Transcript scan failed. " + model_error(exc)
            ) from exc
        location(job)
        try:
            save(cache, {"fingerprint": version, "pairs": pairs})
        except OSError as exc:
            raise HTTPException(500, "Couldn’t save the transcript scan.") from exc
        return {"pairs": pairs}
    finally:
        scanning.discard(job)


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
