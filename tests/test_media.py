import wave
from collections import deque
from types import SimpleNamespace

import numpy as np
import pytest

from server.media import youtube_id
from server.signals import eye_position, pitch_and_wave, shoulder_speed


@pytest.mark.parametrize(
    "url",
    [
        "https://www.youtube.com/watch?v=oXqDllZfe5g&t=24",
        "https://youtu.be/oXqDllZfe5g?si=q",
        "youtube.com/shorts/oXqDllZfe5g",
        "https://m.youtube.com/live/oXqDllZfe5g",
        "https://www.youtube-nocookie.com/embed/oXqDllZfe5g",
    ],
)
def test_video_link(url):
    assert youtube_id(url) == "oXqDllZfe5g"


@pytest.mark.parametrize(
    "url",
    [
        "file:///dev/null",
        "http://localhost/watch?v=oXqDllZfe5g",
        "https://youtube.com.invalid/watch?v=oXqDllZfe5g",
        "https://youtu.be/../../bad",
        "https://youtube.com/playlist?list=oXqDllZfe5g",
        "https://youtube.com@localhost/watch?v=oXqDllZfe5g",
        "https://youtu.be/123",
    ],
)
def test_only_youtube(url):
    with pytest.raises(ValueError):
        youtube_id(url)


def test_pitch_and_silence(tmp_path):
    path = tmp_path / "audio.wav"
    tone = 8000 * np.sin(2 * np.pi * 175 * np.arange(16000) / 16000)
    with wave.open(str(path), "wb") as wav:
        wav.setparams((1, 2, 16000, 0, "NONE", ""))
        wav.writeframes(np.concatenate((tone, np.zeros(16000))).astype("<i2").tobytes())
    t, pitch, peaks = pitch_and_wave(path)
    assert np.median(pitch[t < 0.95]) == pytest.approx(175, abs=1)
    assert not np.any(pitch[t > 1.05])
    assert peaks[0] > 0 and peaks[-1] == 0


def test_closed_eyes_have_no_reading():
    points = [SimpleNamespace(x=0.5, y=0.5) for _ in range(478)]
    for i in [33, 362]:
        points[i].x = 0.4
    for i in [133, 263]:
        points[i].x = 0.6
    assert eye_position(points, 600, 400) is None
    for i in [145, 374]:
        points[i].y = 0.55
    assert eye_position(points, 600, 400) == pytest.approx(0.0)


def test_shoulder_motion_resets_after_gap():
    def pose(x):
        points = [
            SimpleNamespace(x=x + 0.3 * i, y=0.4, visibility=0.9, presence=0.95)
            for i in [0, 1]
        ]
        return SimpleNamespace(pose_landmarks=[[None] * 11 + points])

    history = deque()
    assert shoulder_speed(pose(0.3), history, 0, 500, 300) is None
    assert shoulder_speed(pose(0.33), history, 0.1, 500, 300) == pytest.approx(100)
    assert (
        shoulder_speed(SimpleNamespace(pose_landmarks=[]), history, 0.2, 500, 300)
        is None
    )
    assert shoulder_speed(pose(0.2), history, 0.3, 500, 300) is None
