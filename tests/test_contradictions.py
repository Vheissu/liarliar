from types import SimpleNamespace

from fastapi.testclient import TestClient

from server import app as api
from server import contradictions as detector

HEADERS = {"X-Liar-Liar": "1"}


def sample():
    return {
        "transcript": [
            {"start": 1, "end": 4, "text": "I never bought one.", "speaker": "A"},
            {"start": 5, "end": 7, "text": "Do you still have it?", "speaker": "B"},
            {"start": 10, "end": 15, "text": "I bought one last year.", "speaker": "A"},
            {
                "start": 150,
                "end": 154,
                "text": "That was my last purchase.",
                "speaker": "A",
            },
        ]
    }


def pair(a, b):
    return detector.Candidate(
        earlier=detector.Passage(first=a, last=a),
        later=detector.Passage(first=b, last=b),
        hook="Did the story change?",
        explanation="Two versions of a purchase.",
        context="Check the year.",
        kind="Contradiction",
    )


def test_pair_validation_and_speaker_scope():
    report = sample()
    rows = detector.rows_for(report)

    def validate(*items):
        return detector.validate(items, rows, report["transcript"])

    assert validate(pair(-1, 2), pair(0, 23), pair(2, 0), pair(1, 2), pair(0, 1)) == []
    items = validate(pair(0, 2), pair(0, 2))
    assert (
        len(items) == 1 and items[0]["matched"] and items[0]["kind"] == "Contradiction"
    )
    later = validate(pair(2, 3))[0]
    assert not later["matched"] and later["kind"] == "Tension"
    ambiguous = pair(0, 2)
    ambiguous.earlier.last = 1
    assert validate(ambiguous) == []
    report["transcript"][2]["end"] = 39
    assert not validate(pair(0, 2))


def test_legacy_speaker_turns_only_when_clear():
    report = sample()
    for row in report["transcript"]:
        row.pop("speaker")
    report["speakerTurns"] = [
        {"speaker": "C", "start": 0, "end": 5},
        {"speaker": "C", "start": 10, "end": 13},
        {"speaker": "D", "start": 13, "end": 15},
    ]
    rows = detector.rows_for(report)
    assert [r[2] for r in rows] == ["C", None, None, None]


def test_scan_uses_only_transcript_and_caches_even_empty_results(tmp_path, monkeypatch):
    calls = []

    def parse(**options):
        calls.append(options)
        return SimpleNamespace(
            output_parsed=detector.Comparisons(
                pairs=[pair(0, 2)] if len(calls) == 1 else []
            )
        )

    monkeypatch.setattr(
        detector,
        "OpenAI",
        lambda **kw: SimpleNamespace(responses=SimpleNamespace(parse=parse)),
    )
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    monkeypatch.setattr(api, "JOBS", tmp_path / "jobs")
    job = "e" * 32
    folder = api.JOBS / job
    folder.mkdir(parents=True)
    api.save(folder / "meta.json", {"state": "ready"})
    report = {
        **sample(),
        "title": "private-title",
        "moments": [{"note": "private-data"}],
    }
    api.save(folder / "report.json", report)
    url = f"/api/analyses/{job}/contradictions"
    with TestClient(api.app) as client:
        assert client.get(url).json()["pairs"] is None
        assert client.post(url).status_code == 403
        assert not calls
        result = client.post(url, headers=HEADERS).json()["pairs"]
        assert result[0]["earlier"] == {"first": 0, "last": 0}
        assert client.get(url).json()["pairs"] == result
        assert client.post(url, headers=HEADERS).json()["pairs"] == result
        assert len(calls) == 1
        request = calls[0]
        assert "private" not in request["input"] and "bought" in request["input"]
        assert not request.get("tools") and request["store"] is False
        report["transcript"][0]["text"] = "Correction."
        api.save(folder / "report.json", report)
        assert client.get(url).json()["pairs"] is None
        for _ in range(2):
            assert client.post(url, headers=HEADERS).json()["pairs"] == []
        assert len(calls) == 2
        assert client.delete(
            url.removesuffix("/contradictions"), headers=HEADERS
        ).is_success
        assert client.get(url).status_code == 404
