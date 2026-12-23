import json

import numpy as np
import pytest
from fastapi.testclient import TestClient

from server import app as api

LOCAL = {"X-Liar-Liar": "1"}


@pytest.fixture
def browser(monkeypatch, tmp_path):
    monkeypatch.setattr(api, "JOBS", tmp_path / "jobs")
    monkeypatch.setattr(api, "running", {})
    monkeypatch.setattr(api, "launch", lambda *_: None)
    with TestClient(api.app) as client:
        yield client


def test_input_validation(browser):
    assert (
        browser.post(
            "/api/analyses", data={"url": "https://youtu.be/oXqDllZfe5g"}
        ).status_code
        == 403
    )
    assert (
        browser.post(
            "/api/analyses",
            headers=LOCAL,
            data={"url": "https://invalid.example/watch?v=oXqDllZfe5g"},
        ).status_code
        == 400
    )
    assert browser.get("/api/history").json()["jobs"] == []


def test_video_job_and_removal(browser):
    result = browser.post(
        "/api/analyses", headers=LOCAL, data={"url": "https://youtu.be/oXqDllZfe5g?t=5"}
    )
    assert result.status_code == 202
    job = result.json()
    assert job["videoId"] == "oXqDllZfe5g"
    assert browser.get("/api/history").json()["jobs"] == [job]
    path = "/api/analyses/" + job["id"]
    assert browser.get(path + "/meta.json").status_code == 404
    assert browser.delete(path, headers=LOCAL).status_code == 200
    assert browser.get("/api/history").json()["jobs"] == []


def test_upload_is_private(browser):
    response = browser.post(
        "/api/analyses",
        headers=LOCAL,
        files={"video": ("../../test.mp4", b"bytes", "video/mp4")},
    )
    assert response.status_code == 202
    job = response.json()
    assert (api.JOBS / job["id"] / "input.upload").read_bytes() == b"bytes"
    assert (
        browser.get("/api/analyses/" + job["id"] + "/input.upload").status_code == 404
    )


def test_example_playback(browser):
    prefix = "/api/analyses/sample/"
    response = browser.get(prefix + "video.mp4", headers={"Range": "bytes=0-15"})
    assert response.status_code == 206 and len(response.content) == 16
    assert browser.get(prefix + "worker.log").status_code == 404
    assert browser.delete(prefix[:-1], headers=LOCAL).status_code == 400
    data = browser.get(prefix + "signals.json").json()
    assert (
        len(browser.get(prefix + "landmarks.bin").content)
        == len(data["frames"]) * len(data["points"]) * 4
    )
    assert all(b[0] > a[0] for a, b in zip(data["frames"], data["frames"][1:]))


def test_multiple_focus_examples(browser, monkeypatch):
    from server import focus

    monkeypatch.setattr(
        focus,
        "appearance_index",
        lambda folder: [[0, 200, 0], [200, 400, 1], [400, 774, 0]],
    )
    path = "/api/analyses/sample/focus"
    result = browser.post(path, headers=LOCAL, json=[1, 21])
    assert result.status_code == 200 and result.json()["ranges"] == [
        [0, 200],
        [400, 774],
    ]
    assert browser.post(path, headers=LOCAL, json=[1, 10]).status_code == 400
    job = browser.post(
        "/api/analyses",
        headers=LOCAL,
        data={"url": "https://youtu.be/oXqDllZfe5g", "timestamps": [1, 21]},
    )
    assert job.json()["examples"] == [1, 21]


def test_old_reports_omit_web_results(browser):
    job = browser.post(
        "/api/analyses", headers=LOCAL, data={"url": "https://youtu.be/oXqDllZfe5g"}
    ).json()
    path = api.JOBS / job["id"] / "report.json"
    api.save(
        path,
        {
            "checks": [{"claim": "old"}],
            "claimRisk": 15,
            "warnings": ["Claim checks unavailable. Error.", "No audio."],
            "moments": [],
        },
    )
    report = browser.get("/api/analyses/" + job["id"] + "/report.json").json()
    assert report == {"warnings": ["No audio."], "moments": []}
    assert "old" in path.read_text()
    assert "checks" not in browser.get("/api/analyses/sample/report.json").json()


@pytest.mark.parametrize("content", ["", '{"id": "cut off', "[]", '{"state": "ready"}'])
def test_damaged_job_stays_deletable(monkeypatch, tmp_path, content):
    monkeypatch.setattr(api, "JOBS", tmp_path)
    monkeypatch.setattr(api, "running", {})
    folder = tmp_path / ("a" * 32)
    folder.mkdir()
    (folder / "meta.json").write_text(content)
    # The server starts, lists the job as an error and can still remove it.
    with TestClient(api.app) as client:
        (job,) = client.get("/api/history").json()["jobs"]
        assert job["id"] == folder.name and job["state"] == "error"
        assert client.delete("/api/analyses/" + job["id"], headers=LOCAL).is_success
        assert client.get("/api/history").json()["jobs"] == []


def test_rename_reaches_history_and_the_player(browser, tmp_path):
    folder = tmp_path / "jobs" / ("a" * 32)
    folder.mkdir(parents=True)
    meta = {
        "id": folder.name,
        "title": "IMG_2033",
        "state": "ready",
        "created": 5,
        "progress": 100,
    }
    (folder / "meta.json").write_text(json.dumps(meta))
    url = "/api/analyses/" + folder.name
    # There’s no report until tracking finishes.
    assert browser.patch(url, headers=LOCAL, json={"title": "Sam"}).status_code == 409
    (folder / "report.json").write_text(json.dumps({**meta, "transcript": ["line"]}))
    assert browser.patch(url, headers=LOCAL, json={"title": "  "}).status_code == 422
    assert browser.patch(url, json={"title": "Sam"}).status_code == 403
    reply = browser.patch(url, headers=LOCAL, json={"title": " Sam, take two "})
    assert reply.json() == {"title": "Sam, take two"}
    assert browser.get("/api/history").json()["jobs"][0]["title"] == "Sam, take two"
    report = json.loads((folder / "report.json").read_text())
    assert report["title"] == "Sam, take two" and report["transcript"] == ["line"]
    sample = browser.patch(
        "/api/analyses/sample", headers=LOCAL, json={"title": "Mine now"}
    )
    assert sample.status_code == 400


def test_older_analyses_get_a_still_when_asked(browser, tmp_path, monkeypatch):
    folder = tmp_path / "jobs" / ("b" * 32)
    folder.mkdir(parents=True)
    meta = {"id": folder.name, "state": "ready", "created": 5, "startAt": 7.5}
    (folder / "meta.json").write_text(json.dumps(meta))
    url = f"/api/analyses/{folder.name}/poster.jpg"
    made = []

    def still(target, start):
        made.append(start)
        (target / "poster.jpg").write_bytes(b"jpeg")

    monkeypatch.setattr(api, "poster", still)
    assert browser.get(url).status_code == 404 and not made
    (folder / "report.json").write_text(json.dumps(meta))
    assert browser.get(url).content == b"jpeg"
    assert browser.get(url).status_code == 200
    assert made == [7.5]


def test_people_wait_for_someone_to_ask(browser, tmp_path, monkeypatch):
    from server import focus

    folder = tmp_path / "jobs" / ("c" * 32)
    folder.mkdir(parents=True)
    meta = {"id": folder.name, "state": "ready", "created": 5, "width": 1000}
    (folder / "meta.json").write_text(json.dumps(meta))
    (folder / "report.json").write_text(json.dumps(meta))
    frames = [[i / 10, 100, 0, 5, 1, 0] for i in range(100)]
    signals = {"frames": frames, "points": [234, 454]}
    (folder / "signals.json").write_text(json.dumps(signals))
    np.tile(np.array([4000, 3000, 5000, 3000], "<u2"), 100).tofile(
        folder / "landmarks.bin"
    )
    calls = []

    def appearances(target, *_):
        calls.append(target)
        yield 0, 50, np.array([1.0, 0])
        yield 50, 100, np.array([0.0, 1])

    monkeypatch.setattr(focus, "features", appearances)
    url = f"/api/analyses/{folder.name}/people"
    assert browser.get(url).json() == {"people": None} and not calls
    assert browser.post(url).status_code == 403
    found = browser.post(url, headers=LOCAL).json()["people"]
    assert [p["ranges"] for p in found] == [[[0, 50]], [[50, 100]]]
    assert browser.get(url).json()["people"] == found
    assert len(calls) == 1
