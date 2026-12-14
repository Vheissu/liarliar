import wave
from types import SimpleNamespace as Data

import numpy as np
import pytest

from server import answers
from server.hands import Wrists
from server.signals import expressions


def point(x, y, visibility=1):
    return Data(x=x, y=y, visibility=visibility, presence=1)


def test_uses_same_pose_and_does_not_treat_hidden_hands_as_stationary():
    points = [point(0.5, 0.2)] + [point(0.5, 0.5) for _ in range(22)]
    points[11], points[12] = point(0.25, 0.6), point(0.75, 0.6)
    pose = Data(pose_landmarks=[points])
    hands = Wrists()

    def sample(t, nose=(0.5, 0.2)):
        return hands.measure(pose, t, 400, 400, nose)

    assert sample(0)[:2] == [None, None]
    points[15] = point(0.6, 0.5)
    assert sample(0.2) == pytest.approx([100, 0, -80, -80, 60])
    points[15] = point(0.5, 0.4, 0.2)
    assert sample(0.4)[0] is None
    assert sample(0.5, (0.9, 0.9)) == [None] * 5
    assert sample(0.6)[:2] == [None, None]


def test_only_bilateral_eye_closure_counts():
    names = [
        "eyeBlinkLeft",
        "eyeBlinkRight",
        "mouthPressLeft",
        "mouthPressRight",
        "jawOpen",
    ]
    values = [0.95, 0.08, 0.21, 0.39, 0.1]
    face = Data(
        face_landmarks=[[1]],
        facial_transformation_matrixes=[np.eye(4)],
        face_blendshapes=[
            [Data(category_name=k, score=v) for k, v in zip(names, values, strict=True)]
        ],
    )
    assert expressions(face) == [0, 0.08, 0.3, 0.1]
    face.face_landmarks = []
    assert expressions(face) == [None] * 4


def test_answer_alignment_requires_matching_transcript_and_word(monkeypatch, tmp_path):
    path = tmp_path / "audio.wav"
    with wave.open(str(path), "wb") as out:
        out.setparams((1, 2, 16000, 0, "NONE", ""))
        out.writeframes(bytes(4 * 32000))
    calls = []

    def create(**kw):
        calls.append(kw)
        return Data(
            words=[
                Data(word="Yeah,", start=0.6, end=0.9),
                Data(word="no", start=1.2, end=1.4),
                Data(word="yeah", start=3.5, end=3.8),
            ]
        )

    monkeypatch.setattr(
        answers,
        "OpenAI",
        lambda **kw: Data(audio=Data(transcriptions=Data(create=create))),
    )
    assert not answers.align_answers(path, [{"text": "Nobody knows."}])
    assert not calls
    result = answers.align_answers(
        path, [{"text": "Yeah, absolutely.", "start": 0.5, "end": 2}]
    )
    assert result == [{"word": "yeah", "start": 0.6, "end": 0.9, "segment": 0.5}]
    assert calls[0]["timestamp_granularities"] == ["word"]
