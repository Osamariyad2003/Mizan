"""HTTP tests for the case-analysis endpoints.

The engine is tested in test_case.py; what matters here is the web contract:
validation limits, the JSON shape the page consumes, SSE event order, and that
a missing provider key fails as a clear 503 rather than a traceback.
"""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from rag import case as case_module
from rag import server
from rag.config import Config
from rag.llm import MissingCredentials
from rag.pipeline import RAGPipeline

from test_rag import FakeEmbedder


@pytest.fixture
def client(tmp_path, monkeypatch):
    docs = tmp_path / "docs"
    docs.mkdir()
    (docs / "labour.md").write_text(
        "Article 23. Termination requires one month of notice.", encoding="utf-8"
    )
    config = Config(index_dir=tmp_path / "index", rerank=False)
    config.llm_provider = "auto"
    config.model = ""
    pipeline = RAGPipeline(config, load=False)
    pipeline._embedder = FakeEmbedder()
    pipeline.ingest([str(docs)])
    monkeypatch.setattr(server, "_pipeline", pipeline)
    for var in ("GEMINI_API_KEY", "GOOGLE_API_KEY", "ANTHROPIC_API_KEY",
                "ANTHROPIC_AUTH_TOKEN", "OPENROUTER_API_KEY"):
        monkeypatch.delenv(var, raising=False)
    with TestClient(server.app) as test_client:
        yield test_client


NARRATIVE = "عملت في شركة سنتين وأنهيت خدمتي دون إنذار ولم يدفع لي راتب شهرين"


def fake_analysis(narrative="x", insufficient=False):
    issue = case_module.Issue(question="هل الإنهاء مشروع؟", domain="labour")
    finding = case_module.Finding(
        issue=issue, sources=[], analysis="يلزم الإشعار [1].",
        articles=["قانون العمل - المادة 23"], grounded=True, insufficient=insufficient,
    )
    return case_module.CaseAnalysis(
        narrative=narrative, intake=case_module.Intake(domain="labour", issues=[issue]),
        findings=[finding], position="موقفك قوي.", missing_facts=["كشف الرواتب"],
        documents=["عقد العمل"], laws_not_indexed=["قانون الضمان الاجتماعي"], model="fake-1",
    )


# -- validation -----------------------------------------------------------


@pytest.mark.parametrize("payload", [
    {},                                  # no narrative
    {"narrative": "قصير"},               # under the 20-character floor
    {"narrative": "x" * 6001},           # over the cap the engine truncates at
    {"narrative": NARRATIVE, "top_k": 0},
    {"narrative": NARRATIVE, "top_k": 99},
])
def test_invalid_requests_are_rejected_before_any_model_call(client, payload, monkeypatch):
    def explode(*a, **k):
        raise AssertionError("the model must not be called for an invalid request")

    monkeypatch.setattr(server, "analyse_case", explode)
    assert client.post("/case", json=payload).status_code == 422


# -- the JSON contract ----------------------------------------------------


def test_case_returns_the_shape_the_page_renders(client, monkeypatch):
    monkeypatch.setattr(server, "analyse_case",
                        lambda rag, narrative, top_k=None, progress=None: fake_analysis(narrative))
    body = client.post("/case", json={"narrative": NARRATIVE}).json()
    assert body["intake"]["domain_label"] == "عمل وعمال"
    assert body["findings"][0]["articles"] == ["قانون العمل - المادة 23"]
    assert body["findings"][0]["insufficient"] is False
    assert body["position"] == "موقفك قوي."
    assert body["laws_not_indexed"] == ["قانون الضمان الاجتماعي"]
    assert body["narrative"] == NARRATIVE


def test_missing_provider_key_is_a_503(client, monkeypatch):
    def no_key(*a, **k):
        raise MissingCredentials("no API key configured")

    monkeypatch.setattr(server, "analyse_case", no_key)
    response = client.post("/case", json={"narrative": NARRATIVE})
    assert response.status_code == 503
    assert "no API key" in response.json()["detail"]


def test_engine_level_error_is_a_502(client, monkeypatch):
    broken = fake_analysis()
    broken.error = "تعذر تحليل الوقائع"
    monkeypatch.setattr(server, "analyse_case", lambda *a, **k: broken)
    response = client.post("/case", json={"narrative": NARRATIVE})
    assert response.status_code == 502


# -- streaming ------------------------------------------------------------


def _events(text):
    out = []
    for block in text.split("\n\n"):
        if not block.strip():
            continue
        name = next((l[7:] for l in block.splitlines() if l.startswith("event: ")), None)
        raw = next((l[6:] for l in block.splitlines() if l.startswith("data: ")), "")
        out.append((name, raw))
    return out


def test_stream_emits_progress_then_the_full_analysis(client, monkeypatch):
    def run(rag, narrative, top_k=None, progress=None):
        progress("intake", {"domain": "labour", "domain_label": "عمل وعمال",
                            "summary": "s", "issues": ["هل الإنهاء مشروع؟"]})
        progress("finding", {"n": 1, "total": 1, "question": "هل الإنهاء مشروع؟",
                             "insufficient": False, "articles": []})
        progress("position", {"position": "موقفك قوي.", "missing_facts": [],
                              "documents": [], "laws_not_indexed": []})
        return fake_analysis(narrative)

    monkeypatch.setattr(server, "analyse_case", run)
    with client.stream("POST", "/case/stream", json={"narrative": NARRATIVE}) as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        events = _events("".join(response.iter_text()))

    names = [name for name, _ in events]
    assert names == ["intake", "finding", "position", "analysis", "done"]
    intake = json.loads(events[0][1])
    assert intake["issues"] == ["هل الإنهاء مشروع؟"]
    full = json.loads(events[3][1])
    assert full["findings"][0]["question"] == "هل الإنهاء مشروع؟"


def test_stream_reports_a_failure_as_an_error_event(client, monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("provider unreachable")

    monkeypatch.setattr(server, "analyse_case", boom)
    with client.stream("POST", "/case/stream", json={"narrative": NARRATIVE}) as response:
        events = _events("".join(response.iter_text()))
    assert events[-1][0] == "error"
    assert "provider unreachable" in json.loads(events[-1][1])["detail"]


# -- the page itself ------------------------------------------------------


def test_page_serves_the_case_tab_and_its_script(client):
    html = client.get("/").text
    for marker in ('id="mode-case"', 'id="case-panel"', "/case/stream", "api.sse"):
        assert marker in html
