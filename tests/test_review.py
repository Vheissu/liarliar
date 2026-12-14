from types import SimpleNamespace

from server.review import Check, changes, source_index, verified_checks


def test_unsupported_model_url_does_not_count_as_evidence():
    url = "https://example.org/article"
    call = SimpleNamespace(
        type="web_search_call",
        action=SimpleNamespace(sources=[SimpleNamespace(url=url)]),
    )
    sources = source_index([call])
    rows = [{"start": 1, "end": 2, "text": "Example"}]
    claim = Check(
        words="Example",
        first_segment=0,
        last_segment=0,
        claim="Example.",
        finding="supported",
        explanation="Evidence.",
        sources=[url + "?utm_source=openai"],
    )
    assert verified_checks([claim], sources, rows)[0]["sources"] == [url]
    claim.sources = ["javascript:alert(1)", url + "-fake"]
    result = verified_checks([claim], sources, rows)[0]
    assert result["finding"] == "unresolved" and not result["sources"]
    claim.words = "A different sentence"
    assert not verified_checks([claim], sources, rows)
    claim.words = "Example"
    claim.last_segment = 17
    assert not verified_checks([claim], sources, rows)


def test_signals_ignore_a_cut():
    video = [
        [i / 30, 155, None, 0 if i < 30 else 25, 0, int(i == 30)] for i in range(60)
    ]
    assert not changes(video)
    video[30][-1] = 0
    assert changes(video)[0]["metric"] == "head"
