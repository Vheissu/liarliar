import json
import subprocess

import pytest
from fastapi.testclient import TestClient

from server import app as api
from server.media import prepare, probe

LOCAL = {"X-Liar-Liar": "1"}


@pytest.fixture
def browser(monkeypatch, tmp_path):
    monkeypatch.setattr(api, "JOBS", tmp_path / "jobs")
    monkeypatch.setattr(api, "running", {})
    monkeypatch.setattr(api, "launch", lambda *_: None)
    with TestClient(api.app) as client:
        yield client


def record(browser, questions, **data):
    return browser.post(
        "/api/analyses",
        headers=LOCAL,
        files={"video": ("hot-seat.webm", b"bytes", "video/webm")},
        data={"questions": json.dumps(questions), **data},
    )


def test_warm_up_answers_become_the_baseline(browser):
    reply = record(
        browser,
        [
            {"start": 30.5, "text": " Who finished the milk? ", "control": False},
            {"start": 2, "text": "What’s your name?", "control": True},
            {"start": 12, "text": "Where are you?", "control": True},
        ],
        title="Hot seat with Sam",
    )
    assert reply.status_code == 202
    job = reply.json()
    assert job["title"] == "Hot seat with Sam" and job["channel"] == "Hot seat"
    assert [q["start"] for q in job["questions"]] == [2, 12, 30.5]
    assert job["questions"][2]["text"] == "Who finished the milk?"
    assert job["baseline"] == [2, 30.5]


def test_a_short_warm_up_sets_no_baseline(browser):
    job = record(
        browser,
        [
            {"start": 1, "text": "Name?", "control": True},
            {"start": 4, "text": "Did you do it?"},
        ],
    ).json()
    assert "baseline" not in job and len(job["questions"]) == 2


@pytest.mark.parametrize(
    "questions",
    [
        [{"start": -1, "text": "Hi?"}],
        [{"start": 1, "text": ""}],
        [{"start": 1, "text": "Hi?", "extra": 1}],
        [{"start": 1, "text": "Hi?"}] * 31,
        {"start": 1},
    ],
)
def test_bad_questions_are_refused(browser, questions):
    assert record(browser, questions).status_code == 400
    assert browser.get("/api/history").json()["jobs"] == []


def test_browser_recording_without_a_length(tmp_path):
    # MediaRecorder streams WebM, so the header never learns the duration.
    source = tmp_path / "input.upload"
    streamed = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc=s=320x240:r=30:d=2",
            "-f",
            "lavfi",
            "-i",
            "sine=d=2",
            "-c:v",
            "libvpx",
            "-c:a",
            "libopus",
            "-f",
            "webm",
            "-live",
            "1",
            "pipe:1",
        ],
        check=True,
        capture_output=True,
    )
    source.write_bytes(streamed.stdout)
    duration, _video, audio = probe(source)
    assert duration == pytest.approx(2, abs=0.1) and audio
    result = prepare(tmp_path, source)
    assert result["duration"] == pytest.approx(2, abs=0.1)
    assert (tmp_path / "audio.wav").stat().st_size > 50000
