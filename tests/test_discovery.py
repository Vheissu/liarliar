from types import SimpleNamespace

from fastapi.testclient import TestClient

from server import app as api
from server import discovery as d

HEADERS = {"X-Liar-Liar": "1"}


def sample():
    return {
        "title": "private title",
        "transcript": [
            {"start": 0, "end": 3, "speaker": "A", "text": "What was the budget?"},
            {"start": 3, "end": 9, "speaker": "B", "text": "We finished on schedule."},
            {
                "start": 10,
                "end": 18,
                "speaker": "B",
                "text": "Our team worked all night.",
            },
            {"start": 18, "end": 26, "speaker": "A", "text": "And the cost?"},
        ],
    }


def moment(first, last, n):
    return d.Moment(
        passage=d.Passage(first=first, last=last),
        category="Story",
        hook="How did the deadline hold?",
        reason="A late turnaround.",
        scores=d.Scores(opening=n, clarity=n, surprise=n, payoff=n),
    )


def dodge(a, b):
    return d.Dodge(
        question=d.Passage(first=a, last=a),
        reply=d.Passage(first=b, last=b),
        category="Pivot",
        hook="How much did it cost?",
        missing="The final cost.",
        context="The reply discusses timing.",
    )


def test_ranking_and_question_boundaries():
    report = sample()
    data = d.Discovery(
        moments=[
            moment(0, 1, 10),
            moment(2, 2, 11),
            moment(1, 1, 20),
            moment(1, 3, 26),
            moment(-1, 2, 24),
            moment(0, 90, 22),
        ],
        dodges=[dodge(0, 2), dodge(1, 2), dodge(-1, 0), dodge(0, 1), dodge(0, 1)],
    )
    result = d.validate(data, d.rows_for(report), report["transcript"])
    assert [m["score"] for m in result["moments"]] == [80, 44]
    assert result["dodges"] == [dodge(0, 1).model_dump()]
    report["transcript"][1]["start"] = 8.5
    assert not d.validate(data, d.rows_for(report), report["transcript"])["dodges"]


def test_discovery_one_call_saved_with_analysis(tmp_path, monkeypatch):
    calls = []

    def parse(**kwargs):
        calls.append(kwargs)
        return SimpleNamespace(
            output_parsed=d.Discovery(moments=[moment(2, 2, 19)], dodges=[dodge(0, 1)])
        )

    monkeypatch.setattr(
        d, "OpenAI", lambda **_: SimpleNamespace(responses=SimpleNamespace(parse=parse))
    )
    monkeypatch.setattr(api, "JOBS", tmp_path / "jobs")
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    job = "e" * 32
    folder = api.JOBS / job
    folder.mkdir(parents=True)
    api.save(folder / "meta.json", {"state": "ready"})
    report = sample()
    api.save(folder / "report.json", report)
    url = f"/api/analyses/{job}/discovery"
    with TestClient(api.app) as client:
        assert client.get(url).json()["result"] is None
        assert client.post(url).status_code == 403
        saved = client.post(url, headers=HEADERS).json()
        assert saved["moments"][0]["score"] == 76
        assert saved["dodges"][0]["question"]["first"] == 0
        assert (
            "budget" in calls[0]["input"] and "private title" not in calls[0]["input"]
        )
        assert not calls[0].get("tools") and calls[0]["store"] is False
    with TestClient(api.app) as client:
        monkeypatch.delenv("OPENAI_API_KEY")
        assert client.get(url).json()["result"] == saved
        assert client.post(url, headers=HEADERS).json() == saved
        assert (
            client.get(url.replace("discovery", "contradictions")).json()["pairs"]
            is None
        )
        report["transcript"][0]["text"] = "New question"
        api.save(folder / "report.json", report)
        assert client.get(url).json()["result"] is None
        assert client.post(url, headers=HEADERS).status_code == 409
        assert len(calls) == 1
        assert client.delete(url.removesuffix("/discovery"), headers=HEADERS).is_success
        assert not folder.exists()
