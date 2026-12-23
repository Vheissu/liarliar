import wave
from types import SimpleNamespace

import numpy as np
import pytest

from server import transcript
from server.focus import group, rank_people, resolve_examples, spans
from server.settings import MediaError


def test_reappearance_and_conflicts():
    a, b = np.array([1.0, 0]), np.array([0.0, 1])
    tracks = group([(0, 11, a), (11, 20, a), (20, 30, b), (40, 50, a)])
    frames = [[i * 0.1] for i in range(50)]
    assert tracks == [[0, 20, 0], [20, 30, 1], [40, 50, 0]]
    assert resolve_examples(frames, 5, tracks, [0.15, 4.3]) == [[0, 20], [40, 50]]
    assert resolve_examples(frames, 5, tracks, [2.0]) == [[20, 30]]
    for times in ([], [-1], [5], [3.5], [0, 2.1]):
        with pytest.raises(MediaError):
            resolve_examples(frames, 5, tracks, times)


def test_tracking_resets():
    frames = np.array([[i * 0.1, 100, 0, 0, 1, 0] for i in range(20)])
    frames[5, 5] = 1
    frames[7, 3] = np.nan
    xy = np.tile([[0.1, 0.1], [0.2, 0.1]], (20, 1, 1))
    xy[13:] += 0.5
    assert [(a, b) for a, b, _ in spans(frames, xy, [234, 454], 1000)] == [
        (0, 5),
        (5, 7),
        (8, 13),
        (13, 20),
    ]


def test_people_are_ranked_with_a_clear_frame_each():
    # Ten frames a second. One person holds most of the minute.
    frames = np.zeros((600, 15))
    frames[:, 0] = np.arange(600) / 10
    frames[:, 3] = 25
    frames[200, 3] = 0
    frames[260, 3] = 0
    frames[260, 12] = 0.9  # A blink spoils an otherwise perfect frame.
    frames[1, 3] = 0  # So does the opening, where titles tend to run.
    frames[450, 3] = 2
    xy = np.tile([[0.4, 0.3], [0.5, 0.3]], (600, 1, 1))
    runs = [[0, 100, 0], [100, 120, 1], [120, 400, 0], [420, 500, 2], [500, 505, 3]]
    found = rank_people(frames, xy, [234, 454], runs)
    # Half a second is a passer-by. Two seconds is under the four needed.
    assert [round(p["seconds"]) for p in found] == [38, 8]
    assert found[0]["ranges"] == [[0, 100], [120, 400]]
    assert found[0]["at"] == pytest.approx(20, abs=0.01)
    assert found[1]["at"] == pytest.approx(45, abs=0.01)
    # The chosen time has to resolve to the same person.
    for person in found:
        assert (
            resolve_examples(frames.tolist(), 60, runs, [person["at"]])
            == person["ranges"]
        )


def test_different_requests_do_not_share_speaker_ids(tmp_path, monkeypatch):
    def fake(**kwargs):
        assert kwargs["response_format"] == "diarized_json"
        return SimpleNamespace(
            segments=[SimpleNamespace(start=0, end=1, text="Hi", speaker="A")]
        )

    monkeypatch.setattr(
        transcript,
        "OpenAI",
        lambda **_: SimpleNamespace(
            audio=SimpleNamespace(transcriptions=SimpleNamespace(create=fake))
        ),
    )
    with wave.open(str(tmp_path / "audio.wav"), "wb") as fp:
        fp.setparams((1, 2, 20, 0, "NONE", ""))
        fp.writeframes(bytes(121 * 20 * 2))
    rows = transcript.transcribe(tmp_path)
    assert [s["speaker"] for s in rows] == ["A", "B"]
    assert rows[-1]["start"] == 120
