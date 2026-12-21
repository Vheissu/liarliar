import json
import subprocess
from io import BytesIO
from threading import Event
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from server import app as api
from server.reel import Clip, captions, font, render
from server.settings import MediaError

HEADERS = {"X-Liar-Liar": "1"}


@pytest.fixture(autouse=True)
def isolated_jobs(monkeypatch, tmp_path):
    monkeypatch.setattr(api, "JOBS", tmp_path / "jobs")
    monkeypatch.setattr(api, "running", {})


def sample_clip(start=4):
    return {
        "peak": start + 0.5,
        "start": start,
        "scores": [34] * 30,
        "shifts": [1] * 30,
        "title": "Glance left",
    }


def test_clip_length_and_missing_analysis():
    with TestClient(api.app) as client:
        url = "/api/analyses/sample/reel"
        assert client.post(url, json=[sample_clip()]).status_code == 403
        for payload in [
            [],
            [sample_clip()] * 21,
            [dict(sample_clip(), scores=[10] * 1800, shifts=[1] * 1800)] * 6,
            [dict(sample_clip(), scores=[90])],
            [dict(sample_clip(), peak=48)],
            [dict(sample_clip(), start=-1)],
        ]:
            assert client.post(url, json=payload, headers=HEADERS).status_code == 422
        assert (
            client.post(url, json=[sample_clip(100)], headers=HEADERS).status_code
            == 400
        )
        assert (
            client.post(
                "/api/analyses/missing/reel", json=[sample_clip()], headers=HEADERS
            ).status_code
            == 404
        )


def test_pages_split_without_repeating_or_dropping_words():
    text = "Words from a much longer segment should appear in order exactly once on screen."
    pages = list(
        captions(
            [{"start": 4, "end": 5, "text": text}], Clip(**sample_clip()), font(22), 160
        )
    )
    assert pages[0][0] == 4 and pages[-1][1] == 5
    assert len(pages) > 1 and all(a < b and len(rows) <= 2 for a, b, rows in pages)
    assert " ".join(line for _, _, page in pages for line in page) == text


@pytest.mark.parametrize("vertical", [False, True])
def test_mp4_download(tmp_path, vertical):
    with TestClient(api.app) as client:
        result = client.post(
            "/api/analyses/sample/reel" + ("?vertical=true" if vertical else ""),
            headers=HEADERS,
            json=[sample_clip(6), sample_clip(1)],
        )
    assert result.status_code == 200 and result.headers["content-type"] == "video/mp4"
    output = tmp_path / "reel.mp4"
    output.write_bytes(result.content)
    streams = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", output]
        )
    )["streams"]
    assert [s["codec_name"] for s in streams] == ["h264", "aac"]
    assert ("-9x16.mp4" in result.headers["content-disposition"]) == vertical
    assert (streams[0]["width"], streams[0]["height"]) == (
        (1080, 1920) if vertical else (1280, 720)
    )
    assert streams[0]["avg_frame_rate"] == "30/1"
    assert int(streams[0]["nb_frames"]) == 60
    assert all(abs(float(s["duration"]) - 2) < 0.025 for s in streams)


@pytest.mark.parametrize("separate", [False, True])
def test_cancel_before_encoding(tmp_path, separate):
    stop = Event()
    stop.set()
    with pytest.raises(MediaError, match="cancelled"):
        render(
            api.SAMPLE,
            [Clip(**sample_clip())],
            tmp_path / "cancel.mp4",
            stop,
            separate=separate,
        )


def test_fractional_audio_duration(tmp_path):
    clip = Clip(**dict(sample_clip(), scores=[40] * 113, shifts=[0] * 113))
    output = tmp_path / "fractional.mp4"
    render(api.SAMPLE, [clip], output, Event())
    data = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", output]
        )
    )
    video, audio = data["streams"]
    assert int(video["nb_frames"]) == 113
    assert abs(float(video["duration"]) - float(audio["duration"])) < 0.002


def test_vertical_captions_balance_without_retiming():
    text = "A longer sentence should never leave a single word alone"
    transcript = [{"start": 4, "end": 5, "text": text}]
    face = font(49)
    width = face.getlength(text.rsplit(" ", 1)[0]) + 1
    pages = list(captions(transcript, Clip(**sample_clip()), face, width, balance=True))
    assert len(pages) == 1
    a, b, rows = pages[0]
    assert (a, b) == (4, 5)
    assert " ".join(rows) == text and len(rows) == 2
    assert all(
        face.getlength(line) <= width and len(line.split()) >= 3 for line in rows
    )


@pytest.mark.parametrize("vertical", [False, True])
def test_separate_highlights_download(tmp_path, vertical):
    first = dict(
        sample_clip(6), title="../../sneaky", scores=[77] * 45, shifts=[2] * 45
    )
    with TestClient(api.app) as client:
        result = client.post(
            "/api/analyses/sample/reel",
            params={"vertical": vertical, "separate": True},
            headers=HEADERS,
            json=[first, sample_clip(1)],
        )
    assert (
        result.status_code == 200
        and result.headers["content-type"] == "application/zip"
    )
    expected = (
        "liar-liar-highlights-9x16.zip" if vertical else "liar-liar-highlights.zip"
    )
    assert expected in result.headers["content-disposition"]
    with ZipFile(BytesIO(result.content)) as archive:
        assert archive.testzip() is None
        assert archive.namelist() == [
            "01-at-00-06.50-peak-77.mp4",
            "02-at-00-01.50-peak-34.mp4",
        ]
        for name, count in zip(archive.namelist(), [45, 30], strict=True):
            path = archive.extract(name, tmp_path)
            video, audio = json.loads(
                subprocess.check_output(
                    ["ffprobe", "-v", "error", "-show_streams", "-of", "json", path]
                )
            )["streams"]
            assert (video["codec_name"], audio["codec_name"]) == ("h264", "aac")
            assert (video["width"], video["height"]) == (
                (1080, 1920) if vertical else (1280, 720)
            )
            assert all(
                video[tag] == "bt709"
                for tag in ("color_transfer", "color_space", "color_primaries")
            )
            assert int(video["nb_frames"]) == count
            for stream in (video, audio):
                assert abs(float(stream["start_time"])) < 0.002
                assert abs(float(stream["duration"]) - count / 30) < 0.002


def test_manual_clip_length_limit():
    def clip(n):
        return Clip(**dict(sample_clip(), scores=[40] * n, shifts=[0] * n))

    assert clip(1800).length == 60
    with pytest.raises(ValidationError):
        clip(1801)


def test_caption_edges_ignore_fractional_frames_from_adjacent_lines():
    transcript = [
        {"start": 2, "end": 4.01, "text": "Earlier"},
        {"start": 4.01, "end": 4.99, "text": "Selected"},
        {"start": 4.99, "end": 6, "text": "Later"},
    ]
    pages = list(captions(transcript, Clip(**sample_clip()), font(22), 300))
    assert pages == [(4.01, 4.99, ["Selected"])]


def test_saved_edits_survive_restart_and_belong_to_one_analysis():
    jobs = ["a" * 32, "b" * 32]

    def url(job):
        return f"/api/analyses/{job}/reel-edits"

    first, second = map(url, jobs)
    clip = {"peak": 4.25, "cut": {"lead": 45, "frames": 180}, "selected": False}
    settings = {"clips": [clip], "vertical": True, "separate": True, "windowSeconds": 4}
    with TestClient(api.app) as client:
        for job in jobs:
            folder = api.JOBS / job
            folder.mkdir()
            api.save(folder / "meta.json", {"state": "ready"})
            api.save(folder / "report.json", {"duration": 24})
        assert client.patch(first, json=settings).status_code == 403
        assert client.patch(first, json=settings, headers=HEADERS).is_success
        assert client.get(second).json()["clips"] == []
    with TestClient(api.app) as client:
        assert client.get(first).json() == dict(settings, custom=[], order=[])
        other = dict(clip, peak=14.75)
        assert client.patch(
            first, json=dict(settings, clips=[other]), headers=HEADERS
        ).is_success
        reset = dict(clip, cut=None, selected=True)
        assert client.patch(
            first, json=dict(settings, clips=[reset]), headers=HEADERS
        ).is_success
        assert client.get(first).json()["clips"] == [reset, other]
        assert client.delete(
            first.removesuffix("/reel-edits"), headers=HEADERS
        ).is_success
        assert not (api.JOBS / jobs[0]).exists()
        assert client.get(first).status_code == 404


def test_sample_edits_validate_and_do_not_touch_bundled_files():
    url = "/api/analyses/sample/reel-edits"
    clip = {"peak": 4, "cut": {"lead": 30, "frames": 120}, "selected": True}
    with TestClient(api.app) as client:

        def patch(items):
            return client.patch(url, headers=HEADERS, json={"clips": items})

        assert patch([clip]).is_success
        assert (api.JOBS.parent / "sample-reel-edits.json").is_file()
        for items in (
            [],
            [clip] * 6,
            [dict(clip, peak=3000)],
            [dict(clip, cut={"lead": 30, "frames": 30})],
            [dict(clip, peak=0.1)],
            [dict(clip, cut={"lead": 0, "frames": 1801})],
        ):
            assert patch(items).status_code == 422
        assert client.get(url).json()["clips"] == [clip]


def test_custom_highlights_without_suggestions_and_legacy_updates():
    url = "/api/analyses/sample/reel-edits"
    item = {
        "id": "first",
        "part": "Earlier",
        "title": "Opening",
        "startFrame": 0,
        "frames": 60,
        "selected": True,
    }
    second = dict(item, id="second", title="Also at zero", selected=False)
    with TestClient(api.app) as client:

        def write(items):
            return client.patch(
                url, headers=HEADERS, json={"clips": [], "custom": items}
            )

        assert write([item, second]).is_success
        for invalid in [
            dict(item, startFrame=-2),
            dict(item, startFrame=10000),
            dict(item, frames=29),
            dict(item, frames=1801),
            dict(item, title="  "),
        ]:
            assert write([invalid]).status_code == 422
        assert write([item, item]).status_code == 422
        auto = {"peak": 2, "cut": None, "selected": False}
        assert client.patch(url, headers=HEADERS, json={"clips": [auto]}).is_success
        assert client.get(url).json()["custom"] == [item, second]
        assert write([second]).is_success
        assert client.get(url).json()["custom"] == [second]
        assert write([]).is_success
        assert client.get(url).json()["custom"] == []
        assert client.get(url).json()["clips"] == [auto]


def test_more_than_five_short_clips_including_unscored(tmp_path):
    unscored = dict(sample_clip(), scores=[-1] * 30, shifts=[-1] * 30)
    with TestClient(api.app) as client:
        result = client.post(
            "/api/analyses/sample/reel?separate=true",
            headers=HEADERS,
            json=[sample_clip()] * 5 + [unscored],
        )
    assert result.status_code == 200
    with ZipFile(BytesIO(result.content)) as archive:
        assert len(archive.namelist()) == 6
        assert archive.namelist()[-1].endswith("-unscored.mp4")


def test_mixed_order_survives_reload_legacy_updates_and_removal():
    url = "/api/analyses/sample/reel-edits"
    first = {"peak": 2, "cut": None, "selected": True}
    custom = {
        "id": "2",
        "title": "Opening",
        "startFrame": 0,
        "frames": 60,
        "selected": True,
    }
    settings = {
        "clips": [first, dict(first, peak=9.5, selected=False)],
        "custom": [custom],
        "order": [9.5, "2", 2],
    }
    with TestClient(api.app) as client:
        assert client.patch(url, headers=HEADERS, json=settings).is_success
    with TestClient(api.app) as client:
        for invalid in [[2, 2], ["missing"], [False], [-1], [99]]:
            assert (
                client.patch(
                    url, headers=HEADERS, json=dict(settings, order=invalid)
                ).status_code
                == 422
            )
        assert client.patch(url, headers=HEADERS, json={"clips": [first]}).is_success
        assert client.get(url).json()["order"] == [9.5, "2", 2]
        assert client.patch(
            url, headers=HEADERS, json={"clips": [first], "custom": []}
        ).is_success
        assert client.get(url).json()["order"] == [9.5, 2]
