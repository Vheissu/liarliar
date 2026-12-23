import json
import shutil
import time

import pytest
from fastapi.testclient import TestClient

from server import app as api
from server import worker

LOCAL = {"X-Liar-Liar": "1"}
LINE = {"start": 0.0, "end": 2.5, "text": "Yes, that’s right.", "speaker": "A"}


@pytest.fixture
def job(monkeypatch, tmp_path):
    """The bundled clip, saved as if it had been analysed without a key."""
    monkeypatch.setattr(api, "JOBS", tmp_path / "jobs")
    monkeypatch.setattr(api, "running", {})
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    folder = tmp_path / "jobs" / ("b" * 32)
    shutil.copytree(api.SAMPLE, folder)
    report = json.loads((folder / "report.json").read_text())
    report.update(
        id=folder.name,
        transcript=[],
        moments=[{**m, "note": ""} for m in report["moments"]],
        warnings=[worker.NO_KEY, "No audio before 00:01."],
        model=None,
    )
    api.save(folder / "report.json", report)
    api.save(
        folder / "meta.json",
        {"id": folder.name, "state": "ready", "created": 1, "title": "Clip"},
    )
    return folder


def finished(client, path):
    """The reply comes straight away and the work carries on behind it."""
    reply = client.post(path, headers=LOCAL)
    assert reply.status_code == 202 and reply.json()["busy"]
    for _ in range(200):
        state = client.get(path).json()
        if not state["busy"]:
            return state
        time.sleep(0.05)
    raise AssertionError("Still working after ten seconds")


def test_transcript_can_be_added_without_tracking_again(job, monkeypatch):
    heard = []

    def transcribe(folder, progress):
        heard.append((folder / "audio.wav").stat().st_size)
        progress(0.5)
        heard.append(api.adding[job.name]["progress"])
        return [LINE]

    monkeypatch.setattr(worker, "transcribe", transcribe)
    monkeypatch.setattr(worker, "align_answers", lambda *_: [{"word": "yes"}])
    monkeypatch.setattr(
        worker,
        "describe",
        lambda _, moments, __: [{**m, "note": "ok"} for m in moments],
    )
    before = (job / "signals.json").read_bytes()
    with TestClient(api.app) as client:
        path = f"/api/analyses/{job.name}/transcript"
        assert client.get(path).json() == {"busy": False, "progress": 0, "error": ""}
        assert client.post(path).status_code == 403
        assert finished(client, path)["error"] == ""
        report = client.get(f"/api/analyses/{job.name}/report.json").json()
    # The clip runs for 32.3 seconds at 16 kHz with two bytes per sample.
    assert heard == [pytest.approx(32.3 * 32000, rel=0.01), 0.4]
    assert report["warnings"] == ["No audio before 00:01."]
    assert report["transcript"] == [LINE] and report["answers"] == [{"word": "yes"}]
    assert all(m["note"] == "ok" for m in report["moments"])
    assert (job / "signals.json").read_bytes() == before
    assert json.loads((job / "meta.json").read_text())["model"] == worker.MODEL


def test_failed_transcript_leaves_the_analysis_alone(job, monkeypatch):
    def fail(*_):
        raise ValueError("private detail")

    monkeypatch.setattr(worker, "transcribe", fail)
    before = (job / "report.json").read_bytes()
    with TestClient(api.app) as client:
        path = f"/api/analyses/{job.name}/transcript"
        reason = finished(client, path)["error"]
        assert reason.startswith("No transcript yet.") and "private" not in reason
        assert (job / "report.json").read_bytes() == before
        # Silence is an answer too, and it says so.
        monkeypatch.setattr(worker, "transcribe", lambda *_: [])
        assert finished(client, path)["error"] == "No speech was found in this video."
        assert (job / "report.json").read_bytes() == before
        # Nothing starts twice at once, without a key or on the example.
        api.scanning.add(job.name)
        assert client.post(path, headers=LOCAL).status_code == 409
        api.scanning.discard(job.name)
        monkeypatch.delenv("OPENAI_API_KEY")
        assert "key" in client.post(path, headers=LOCAL).json()["detail"]
        sample = client.post("/api/analyses/sample/transcript", headers=LOCAL)
        assert sample.status_code == 400
