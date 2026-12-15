"""Tests for the LLM-as-judge mode in eval/evaluate.py.

The judge itself is a model call, so what is testable without a network is the
plumbing around it: pulling a verdict out of a reply that may be fenced or
chatty, rejecting scores that are missing or out of range, and keeping one bad
reply from ending a run.
"""

from __future__ import annotations

import importlib.util
import json
import sys
import types
from pathlib import Path

import pytest

_EVAL_PATH = Path(__file__).resolve().parent.parent / "eval" / "evaluate.py"
_spec = importlib.util.spec_from_file_location("eval_evaluate", _EVAL_PATH)
ev = importlib.util.module_from_spec(_spec)
sys.modules["eval_evaluate"] = ev  # dataclasses resolves annotations via sys.modules
_spec.loader.exec_module(ev)


class FakeChunk:
    def __init__(self, source: str, text: str):
        self.source = source
        self.text = text
        self.token_count = 10


class FakeHit:
    def __init__(self, source: str, text: str):
        self.chunk = FakeChunk(source, text)
        self.text = text


class FakeRag:
    """Stands in for RAGPipeline.ask with a fixed answer and one source."""

    def __init__(self, text: str = "Fourteen days. [1]", sources=None, raise_exc=None):
        self.text = text
        self.sources = sources if sources is not None else [FakeHit("law.pdf", "fourteen days")]
        self.raise_exc = raise_exc

    def ask(self, question, top_k=None, rerank=None):
        if self.raise_exc:
            raise self.raise_exc
        return types.SimpleNamespace(text=self.text, sources=self.sources)


class FakeBackend:
    name = "fake"
    model = "fake-1"

    def __init__(self, reply: str, refused: bool = False):
        self.reply = reply
        self.refused = refused
        self.prompts: list[str] = []

    def complete(self, system_parts, messages, max_tokens=None, effort=None):
        self.prompts.append(messages[0]["content"])
        return types.SimpleNamespace(
            text=self.reply, refused=self.refused, refusal_detail="policy"
        )

    def describe_error(self, exc):
        return str(exc)


def verdict_json(context=5, grounded=5, relevance=5, passed=True):
    return json.dumps(
        {
            "context_relevance": {"score": context, "reason": "c"},
            "groundedness": {"score": grounded, "reason": "g"},
            "answer_relevance": {"score": relevance, "reason": "r"},
            "overall_pass": passed,
            "summary": "s",
        }
    )


def test_parse_verdict_ignores_fence_and_prose():
    payload = ev._parse_verdict("Here you go:\n```json\n" + verdict_json() + "\n```\nDone.")
    assert payload["overall_pass"] is True


def test_parse_verdict_rejects_reply_with_no_object():
    with pytest.raises(ValueError):
        ev._parse_verdict("I cannot score this.")


def test_score_accepts_bare_number_and_nested_object():
    assert ev._score_of({"groundedness": 3}, "groundedness") == (3, "")
    assert ev._score_of({"groundedness": {"score": "4", "reason": "ok"}}, "groundedness") == (4, "ok")


@pytest.mark.parametrize("value", [0, 6, None, "high", {"reason": "no score"}])
def test_score_rejects_missing_or_out_of_range(value):
    with pytest.raises(ValueError):
        ev._score_of({"groundedness": value}, "groundedness")


def test_judge_case_scores_and_checks_the_expected_passage():
    case = ev.Case(question="How many days?", expected_source="law.pdf", expected_text="fourteen days")
    backend = FakeBackend(verdict_json(context=5, grounded=4, relevance=3, passed=True))
    verdict = ev.judge_case(FakeRag(), backend, case, top_k=5, rerank=None)

    assert verdict.ok
    assert verdict.scores == {"context_relevance": 5, "groundedness": 4, "answer_relevance": 3}
    assert verdict.overall_pass is True
    assert verdict.retrieval_hit is True
    assert verdict.n_sources == 1


def test_judge_prompt_carries_context_answer_and_reference():
    case = ev.Case(question="Q", expected_source="law.pdf", reference_answer="14 days")
    backend = FakeBackend(verdict_json())
    ev.judge_case(FakeRag(), backend, case, top_k=5, rerank=None)

    prompt = backend.prompts[0]
    assert "fourteen days" in prompt  # the retrieved passage
    assert "Fourteen days. [1]" in prompt  # the generated answer
    assert "14 days" in prompt  # the reference answer


def test_judge_case_without_expectations_reports_no_retrieval_hit():
    case = ev.Case(question="Q", reference_answer="14 days", judge_only=True)
    verdict = ev.judge_case(FakeRag(), FakeBackend(verdict_json()), case, top_k=5, rerank=None)
    assert verdict.retrieval_hit is None


def test_unparseable_reply_is_recorded_not_raised():
    case = ev.Case(question="Q", expected_source="law.pdf")
    verdict = ev.judge_case(FakeRag(), FakeBackend("no."), case, top_k=5, rerank=None)
    assert not verdict.ok
    assert "judge failed" in verdict.error
    assert verdict.scores == {}


def test_refusal_and_generation_failure_are_recorded():
    case = ev.Case(question="Q", expected_source="law.pdf")
    refused = ev.judge_case(
        FakeRag(), FakeBackend("", refused=True), case, top_k=5, rerank=None
    )
    assert "judge refused" in refused.error

    broke = ev.judge_case(
        FakeRag(raise_exc=RuntimeError("no key")),
        FakeBackend(verdict_json()),
        case,
        top_k=5,
        rerank=None,
    )
    assert "generation failed" in broke.error


def test_context_block_numbers_passages_and_caps_length():
    block = ev._context_block([FakeHit("a.pdf", "x" * 50), FakeHit("b.pdf", "short")], char_cap=10)
    assert "[1] source: a.pdf" in block and "[2] source: b.pdf" in block
    assert "..." in block
    assert ev._context_block([]) == "(no passages retrieved)"


def test_dataset_accepts_reference_only_rows_as_judge_only(tmp_path):
    path = tmp_path / "cases.jsonl"
    path.write_text(
        json.dumps({"question": "Q1", "reference_answer": "A1"})
        + "\n"
        + json.dumps({"question": "Q2", "expected_source": "law.pdf"})
        + "\n",
        encoding="utf-8",
    )
    cases = ev.load_dataset(path)
    assert [c.judge_only for c in cases] == [True, False]
    assert cases[0].reference_answer == "A1"


def test_dataset_still_rejects_rows_with_nothing_to_score(tmp_path):
    path = tmp_path / "cases.jsonl"
    path.write_text(json.dumps({"question": "Q"}) + "\n", encoding="utf-8")
    with pytest.raises(SystemExit):
        ev.load_dataset(path)


def test_judge_only_cases_are_excluded_from_retrieval_scoring():
    cases = [ev.Case(question="Q", reference_answer="A", judge_only=True)]
    with pytest.raises(SystemExit):
        ev.evaluate(rag=None, cases=cases, top_k=5, modes=["hybrid"])
