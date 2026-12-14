from types import SimpleNamespace

from server import review
from server.review import changes


def test_signals_ignore_a_cut():
    video = [
        [i / 30, 155, None, 0 if i < 30 else 25, 0, int(i == 30)] for i in range(60)
    ]
    assert not changes(video)
    video[30][-1] = 0
    assert changes(video)[0]["metric"] == "head"


def test_astra_only_receives_measurements_and_images(monkeypatch):
    from server.settings import ROOT

    calls = []

    def parse(**kwargs):
        calls.append(kwargs)
        return SimpleNamespace(output_parsed=review.Observations(observations=[]))

    monkeypatch.setattr(
        review,
        "OpenAI",
        lambda **_: SimpleNamespace(responses=SimpleNamespace(parse=parse)),
    )
    review.describe(
        ROOT / "sample",
        [{"start": 1, "metric": "eyes", "before": 1, "after": 8, "note": ""}],
        [[i / 24] for i in range(48)],
    )
    assert len(calls) == 1
    request = calls[0]
    assert not request.get("tools") and not request.get("include")
    assert request["store"] is False
    content = request["input"][0]["content"]
    assert [item["type"] for item in content] == [
        "input_text",
        "input_image",
        "input_image",
    ]
    assert "transcript" not in content[0]["text"]
