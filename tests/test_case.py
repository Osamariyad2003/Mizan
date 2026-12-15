"""Tests for the case-analysis pipeline.

A fake backend returns canned JSON, so these exercise the parts that must not
depend on a model's goodwill: issue splitting, domain routing into the right
statutes, the fallback when a filter starves an issue, and -- most importantly
-- that an uncited or unsupported analysis is reported as having no basis
instead of being presented as law.
"""

from __future__ import annotations

import json
import types

import pytest

from rag import case as C
from rag.config import Config


class FakeChunk:
    def __init__(self, source, text, chunk_id):
        self.source = source
        self.text = text
        self.chunk_id = chunk_id
        self.token_count = 50
        self.metadata = {}


class FakeHit:
    def __init__(self, source, text, chunk_id):
        self.chunk = FakeChunk(source, text, chunk_id)
        self.text = text
        self.location = f"{source} — المادة 1"


class FakeRag:
    """Returns one hit per law, so a filter's effect is visible in the output."""

    def __init__(self, config=None, corpus=None):
        self.config = config or Config()
        self.corpus = corpus or [
            ("documents/قانون-العمل-1996.pdf", "ينتهي العقد بإشعار"),
            ("documents/القانون-المدني-1976.pdf", "كل اضرار بالغير يلزم فاعله"),
            ("documents/قانون-العقوبات-1960.pdf", "يعاقب بالحبس"),
        ]
        self.queries: list[str] = []

    def search(self, query, top_k=None, chunk_filter=None, rerank=None):
        self.queries.append(query)
        hits = []
        for i, (source, text) in enumerate(self.corpus):
            hit = FakeHit(source, text, f"c{i}")
            if chunk_filter is None or chunk_filter(hit.chunk):
                hits.append(hit)
        return hits[: top_k or 5]


def backend_returning(*replies, refused=False):
    class FakeBackend:
        name, model = "fake", "fake-1"

        def __init__(self):
            self.calls = 0
            self.prompts: list[str] = []

        def complete(self, system_parts, messages, max_tokens=None, effort=None):
            self.prompts.append(messages[0]["content"])
            reply = replies[min(self.calls, len(replies) - 1)]
            self.calls += 1
            return types.SimpleNamespace(text=reply, refused=refused, refusal_detail="policy")

        def describe_error(self, exc):
            return str(exc)

    return FakeBackend()


INTAKE = json.dumps({
    "domain": "labour",
    "summary": "عامل أُنهيت خدمته",
    "parties": ["العامل", "صاحب العمل"],
    "timeline": [{"date": "2024", "event": "إنهاء الخدمة"}],
    "amounts": ["راتب شهرين"],
    "issues": [
        {"question": "هل الإنهاء مشروع؟", "domain": "labour",
         "queries": ["إنهاء الخدمة", "الإشعار"], "facts": ["أُنهيت خدمته دون إشعار"]},
        {"question": "هل يستحق الأجور المتأخرة؟", "domain": "labour",
         "queries": ["الأجر المتأخر"], "facts": ["لم يُدفع شهران"]},
    ],
    "missing_facts": ["تاريخ بدء العمل"],
})

GROUNDED = json.dumps({
    "insufficient": False,
    "analysis": "يلزم الإشعار قبل الإنهاء [1].",
    "articles": ["قانون العمل - المادة 23"],
    "evidence_needed": ["إشعار الإنهاء"],
    "deadline": "شهر واحد [1]",
})

UNCITED = json.dumps({
    "insufficient": False,
    "analysis": "الإنهاء غير مشروع بالتأكيد.",   # asserts, cites nothing
    "articles": [],
    "evidence_needed": [],
    "deadline": "",
})

POSITION = json.dumps({
    "position": "موقفك قوي بشأن الإشعار.",
    "missing_facts": ["كشف الرواتب"],
    "documents": ["عقد العمل"],
})


# -- intake ---------------------------------------------------------------


def test_intake_splits_issues_and_keeps_queries():
    got = C.intake("narrative text here, long enough", Config(), backend_returning(INTAKE))
    assert got.domain == "labour"
    assert [i.question for i in got.issues] == ["هل الإنهاء مشروع؟", "هل يستحق الأجور المتأخرة؟"]
    assert got.issues[0].queries == ["إنهاء الخدمة", "الإشعار"]
    assert got.missing_facts == ["تاريخ بدء العمل"]
    assert got.error is None


def test_intake_reports_unparseable_and_refused_replies():
    assert "تعذر" in (C.intake("x" * 30, Config(), backend_returning("no json")).error or "")
    refused = C.intake("x" * 30, Config(), backend_returning("{}", refused=True))
    assert "مرفوض" in (refused.error or "")


def test_intake_caps_issues_at_the_configured_limit():
    many = json.dumps({"domain": "labour", "issues": [
        {"question": f"سؤال {i}", "domain": "labour"} for i in range(20)
    ]})
    cfg = Config()
    cfg.case_max_issues = 3
    assert len(C.intake("x" * 30, cfg, backend_returning(many)).issues) == 3


def test_issue_search_terms_always_include_the_question():
    issue = C.Issue(question="س", queries=["أ", "ب"])
    assert issue.search_terms()[0] == "س"
    assert C.Issue(question="س", queries=["س"]).search_terms() == ["س"]


# -- domain routing -------------------------------------------------------


def test_domain_filter_restricts_retrieval_to_that_domain_statutes():
    rag = FakeRag()
    issue = C.Issue(question="هل الإنهاء مشروع؟", domain="labour", queries=["إنهاء"])
    finding = C.analyse_issue(rag, issue, top_k=5, backend=backend_returning(GROUNDED))
    sources = {h.chunk.source for h in finding.sources}
    assert any("قانون-العمل" in s for s in sources)
    assert not any("قانون-العقوبات" in s for s in sources)  # criminal law filtered out
    assert finding.filtered is True


def test_unknown_domain_searches_the_whole_corpus():
    rag = FakeRag()
    issue = C.Issue(question="سؤال", domain="nonsense")
    finding = C.analyse_issue(rag, issue, top_k=5, backend=backend_returning(GROUNDED))
    assert finding.filtered is False
    assert len(finding.sources) == 3


def test_filter_falls_back_when_it_starves_the_issue():
    # Only criminal law is indexed, but the issue is labelled labour: rather than
    # return nothing, retrieval retries across the whole corpus.
    rag = FakeRag(corpus=[("documents/قانون-العقوبات-1960.pdf", "يعاقب بالحبس")])
    issue = C.Issue(question="سؤال", domain="labour")
    finding = C.analyse_issue(rag, issue, top_k=5, backend=backend_returning(GROUNDED))
    assert finding.sources and finding.filtered is False


def test_every_domain_routes_to_files_that_exist_in_the_repo():
    import os
    docs_root = os.path.join(os.path.dirname(os.path.dirname(__file__)), "documents")
    present = [
        name
        for _, _, files in os.walk(docs_root)
        for name in files
    ]
    for domain in C.DOMAINS.values():
        for needle in domain.sources:
            assert any(needle in name for name in present), (domain.key, needle)


# -- grounding ------------------------------------------------------------


def test_grounded_finding_keeps_articles_and_deadline():
    finding = C.analyse_issue(FakeRag(), C.Issue(question="س", domain="labour"),
                              backend=backend_returning(GROUNDED))
    assert finding.grounded and not finding.insufficient
    assert finding.articles == ["قانون العمل - المادة 23"]
    assert finding.deadline.startswith("شهر")
    assert [h.location for h in finding.cited_sources]


def test_uncited_analysis_is_demoted_to_insufficient():
    finding = C.analyse_issue(FakeRag(), C.Issue(question="س", domain="labour"),
                              backend=backend_returning(UNCITED))
    assert finding.insufficient is True
    assert finding.grounded is False
    assert "لم يرد استشهاد" in finding.analysis


def test_model_declaring_insufficient_is_respected():
    reply = json.dumps({"insufficient": True, "analysis": "لا نص في المقاطع [1].", "articles": []})
    finding = C.analyse_issue(FakeRag(), C.Issue(question="س", domain="labour"),
                              backend=backend_returning(reply))
    assert finding.insufficient is True


def test_issue_with_no_retrieval_is_not_sent_to_the_model():
    class Empty(FakeRag):
        def search(self, *a, **k):
            return []

    backend = backend_returning(GROUNDED)
    finding = C.analyse_issue(Empty(), C.Issue(question="س", domain="labour"), backend=backend)
    assert finding.sources == [] and finding.insufficient
    assert backend.calls == 0


def test_analysis_failure_is_recorded_not_raised():
    finding = C.analyse_issue(FakeRag(), C.Issue(question="س", domain="labour"),
                              backend=backend_returning("not json"))
    assert finding.error and "تعذر" in finding.error


# -- whole pipeline -------------------------------------------------------


def test_analyse_case_runs_every_stage_and_emits_progress():
    rag = FakeRag()
    backend = backend_returning(INTAKE, GROUNDED, GROUNDED, POSITION)
    events: list[str] = []
    analysis = C.analyse_case(rag, "عملت سنتين ثم أُنهيت خدمتي دون إشعار", backend=backend,
                              progress=lambda e, p: events.append(e))
    assert [f.issue.question for f in analysis.findings] == [
        "هل الإنهاء مشروع؟", "هل يستحق الأجور المتأخرة؟"]
    assert analysis.position == "موقفك قوي بشأن الإشعار."
    assert events == ["intake", "finding", "finding", "position"]
    assert len(analysis.grounded_findings) == 2


def test_checklists_merge_model_output_with_the_domain_defaults():
    analysis = C.analyse_case(FakeRag(), "x" * 40,
                              backend=backend_returning(INTAKE, GROUNDED, GROUNDED, POSITION))
    # from the model
    assert "كشف الرواتب" in analysis.missing_facts
    # from the labour domain definition
    assert any("تاريخ بدء العمل" in f for f in analysis.missing_facts)
    assert any("عقد العمل" in d for d in analysis.documents)
    # the gap the corpus review identified, surfaced without being asked
    assert "قانون الضمان الاجتماعي" in analysis.laws_not_indexed


def test_short_narrative_without_issues_becomes_one_issue():
    empty = json.dumps({"domain": "labour", "issues": []})
    analysis = C.analyse_case(FakeRag(), "هل يجوز حبس المدين؟" * 2,
                              backend=backend_returning(empty, GROUNDED, POSITION))
    assert len(analysis.findings) == 1


def test_intake_failure_stops_the_run_with_an_error():
    analysis = C.analyse_case(FakeRag(), "x" * 40, backend=backend_returning("no json"))
    assert analysis.error and analysis.findings == []


def test_position_failure_still_returns_the_findings():
    analysis = C.analyse_case(FakeRag(), "x" * 40,
                              backend=backend_returning(INTAKE, GROUNDED, GROUNDED, "not json"))
    assert analysis.position == ""
    assert len(analysis.findings) == 2


def test_to_dict_is_json_serialisable_and_numbers_sources():
    analysis = C.analyse_case(FakeRag(), "x" * 40,
                              backend=backend_returning(INTAKE, GROUNDED, GROUNDED, POSITION))
    payload = analysis.to_dict()
    json.dumps(payload, ensure_ascii=False)
    assert payload["intake"]["domain_label"] == "عمل وعمال"
    assert payload["findings"][0]["sources"][0]["n"] == 1
    assert payload["findings"][0]["domain_label"] == "عمل وعمال"
