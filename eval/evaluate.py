"""Retrieval evaluation harness.

Retrieval quality is the part of a RAG system that actually moves answer
quality, and it is measurable without touching the generator. This compares the
three retrieval modes on the same questions:

    python eval/evaluate.py --dataset eval/questions.jsonl

Dataset format, one JSON object per line::

    {"question": "How do I roll back a deploy?",
     "expected_source": "deploy.md",          # substring match on the path
     "expected_text": "ship rollback"}        # optional substring in the chunk

A question counts as a hit when a retrieved chunk matches *either* expectation,
so a dataset can be written from memory without knowing the chunk boundaries.

``--judge`` scores answer quality instead of retrieval: it runs the full
pipeline (retrieve + generate) on each question and asks the configured model to
rate context relevance, groundedness and answer relevance on a 1-5 scale. A
judge is a noisy instrument -- it shares the generator's blind spots and its
scores are only comparable between runs of the same rubric -- so treat the
numbers as a regression signal, not ground truth.

``--generate`` builds a starter dataset by asking the configured model (Gemini
or Claude) to write questions from sampled chunks (needs an API key). Synthetic questions are a starting point, not
a substitute for real user queries -- they are drawn from the same text the
retriever indexes, which flatters the retriever.
"""

from __future__ import annotations

import argparse
import json
import random
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from rag.arabic import normalize_for_search  # noqa: E402
from rag.config import Config  # noqa: E402
from rag.pipeline import RAGPipeline  # noqa: E402
from rag.retriever import RetrievedChunk  # noqa: E402


def _fold(text: str) -> str:
    """Compare text the way search does: Arabic variants folded, spacing collapsed."""
    return " ".join(normalize_for_search(text).lower().split())


@dataclass
class Case:
    question: str
    expected_source: str | None = None
    expected_text: str | None = None
    kind: str = "all"
    match_all: bool = False  # require source AND text, not either
    reference_answer: str | None = None
    judge_only: bool = False  # no retrieval expectations; scorable only by --judge

    def matches(self, hit: RetrievedChunk) -> bool:
        source_ok = bool(self.expected_source) and (
            self.expected_source.lower() in hit.chunk.source.lower()
        )
        text_ok = bool(self.expected_text) and _fold(self.expected_text) in _fold(hit.text)
        if self.match_all:
            return (source_ok or not self.expected_source) and (text_ok or not self.expected_text)
        return source_ok or text_ok

    def is_usable(self) -> bool:
        return bool(self.expected_source or self.expected_text or self.reference_answer)


def load_dataset(path: Path) -> list[Case]:
    cases: list[Case] = []
    for line_no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            raise SystemExit(f"{path}:{line_no}: invalid JSON ({exc})")
        case = Case(
            question=row["question"],
            expected_source=row.get("expected_source"),
            expected_text=row.get("expected_text"),
            kind=row.get("kind", "all"),
            match_all=row.get("match") == "all",
            reference_answer=row.get("reference_answer"),
        )
        case.judge_only = not (case.expected_source or case.expected_text)
        if not case.is_usable():
            raise SystemExit(
                f"{path}:{line_no}: needs expected_source or expected_text (retrieval) "
                f"or reference_answer (--judge) to be scorable"
            )
        cases.append(case)
    return cases


@dataclass
class Metrics:
    mode: str
    n: int = 0
    hits_at_1: int = 0
    hits_at_k: int = 0
    reciprocal_rank_total: float = 0.0
    seconds: float = 0.0
    misses: list = None  # type: ignore[assignment]

    def __post_init__(self) -> None:
        if self.misses is None:
            self.misses = []

    @property
    def ms_per_query(self) -> float:
        return 1000 * self.seconds / self.n if self.n else 0.0

    def record(self, hits: Sequence[RetrievedChunk], case: Case, seconds: float = 0.0) -> None:
        self.n += 1
        self.seconds += seconds
        ranks = [i for i, hit in enumerate(hits) if case.matches(hit)]
        if not ranks:
            self.misses.append(case.question)
            return
        first = ranks[0]
        self.hits_at_k += 1
        if first == 0:
            self.hits_at_1 += 1
        self.reciprocal_rank_total += 1.0 / (first + 1)

    @property
    def precision_at_1(self) -> float:
        return self.hits_at_1 / self.n if self.n else 0.0

    @property
    def recall_at_k(self) -> float:
        return self.hits_at_k / self.n if self.n else 0.0

    @property
    def mrr(self) -> float:
        return self.reciprocal_rank_total / self.n if self.n else 0.0


MODES = {
    # label: (dense, lexical-only override, rerank)
    "bm25 only": {"dense": False, "rerank": False},
    "dense only": {"dense": True, "lexical": False, "rerank": False},
    "hybrid": {"dense": True, "rerank": False},
    "hybrid + rerank": {"dense": True, "rerank": True},
}


def _retrieve(rag: RAGPipeline, case: Case, mode: dict[str, Any], top_k: int) -> list[RetrievedChunk]:
    """Run one retrieval mode by temporarily disabling a retriever."""
    store = rag.store
    saved_embeddings = store.embeddings
    saved_bm25 = store._bm25

    try:
        if not mode.get("dense", True):
            store.embeddings = None
        if mode.get("lexical", True) is False:
            # Empty BM25 index -> dense-only fusion.
            from rag.bm25 import BM25Index

            store._bm25 = BM25Index([])
        return rag.search(case.question, top_k=top_k, rerank=mode.get("rerank", False))
    finally:
        store.embeddings = saved_embeddings
        store._bm25 = saved_bm25


def evaluate(
    rag: RAGPipeline, cases: Sequence[Case], top_k: int, modes: Sequence[str],
    by_kind: bool = True,
) -> list[Metrics]:
    """Score each mode overall, and per question kind (ar / en / article)."""
    results = []
    cases = [c for c in cases if not c.judge_only]
    if not cases:
        raise SystemExit(
            "Every case is judge-only (no expected_source / expected_text). "
            "Score these with --judge."
        )
    kinds = sorted({c.kind for c in cases}) if by_kind else []
    # Build the lexical index and load the embedder before timing anything:
    # both are one-off startup costs, not per-query latency. (_retrieve swaps
    # the BM25 index out and back, so it must exist before the first swap.)
    _ = rag.store.bm25
    if rag.embedder is not None:
        rag.embedder.encode_queries(["warm-up"])
    for label in modes:
        mode = MODES[label]
        if mode.get("dense", True) and rag.store.embeddings is None:
            continue  # index has no vectors; nothing to compare
        overall = Metrics(mode=label)
        per_kind = {k: Metrics(mode=f"  {label} [{k}]") for k in kinds}
        for case in cases:
            start = time.perf_counter()
            hits = _retrieve(rag, case, mode, top_k)
            elapsed = time.perf_counter() - start
            overall.record(hits, case, elapsed)
            if case.kind in per_kind:
                per_kind[case.kind].record(hits, case, elapsed)
        results.append(overall)
        if len(per_kind) > 1:
            results.extend(per_kind.values())
    return results


def sweep_weights(
    rag: RAGPipeline, cases: Sequence[Case], top_k: int
) -> list[Metrics]:
    """Try a few dense:lexical fusion ratios and report each.

    Which retriever to trust is a property of the corpus, not a universal
    constant, so it is worth measuring rather than assuming.
    """
    ratios = [(1.0, 2.0), (1.0, 1.0), (1.5, 1.0), (2.0, 1.0), (3.0, 1.0), (1.0, 0.0)]
    original = (rag.config.dense_weight, rag.config.lexical_weight)
    results = []
    try:
        for dense_w, lex_w in ratios:
            rag.config.dense_weight = dense_w
            rag.config.lexical_weight = lex_w
            metrics = Metrics(mode=f"dense {dense_w:g} : bm25 {lex_w:g}")
            for case in cases:
                metrics.record(rag.search(case.question, top_k=top_k), case)
            results.append(metrics)
    finally:
        rag.config.dense_weight, rag.config.lexical_weight = original
    return results


def print_report(results: Sequence[Metrics], top_k: int) -> None:
    width = max(len(r.mode) for r in results) + 2
    print(f"\n{'mode'.ljust(width)}{'P@1':>8}{f'recall@{top_k}':>12}{'MRR':>8}{'n':>6}{'ms/q':>8}")
    print("-" * (width + 42))
    for r in results:
        print(
            f"{r.mode.ljust(width)}"
            f"{r.precision_at_1:>8.2f}{r.recall_at_k:>12.2f}{r.mrr:>8.3f}{r.n:>6}{r.ms_per_query:>8.0f}"
        )
    best = max(
        (r for r in results if not r.mode.startswith(" ")),
        key=lambda r: (r.recall_at_k, r.mrr),
        default=None,
    )
    if best:
        print(f"\nBest recall@{top_k}: {best.mode}")
    print(
        "\nP@1     the top chunk was relevant\n"
        f"recall@{top_k} a relevant chunk appeared anywhere in the top {top_k}\n"
        "MRR     1/rank of the first relevant chunk, averaged"
    )


# --------------------------------------------------------------------------
# Answer judging (LLM-as-judge)
# --------------------------------------------------------------------------

JUDGE_SYSTEM = """You are an impartial evaluator auditing a Retrieval-Augmented \
Generation (RAG) system.
Score the response strictly on the inputs provided below using a 1-5 scale
(1 = Very Poor, 5 = Excellent). Do not assume facts outside the provided context
unless explicitly marked as general knowledge.

### Evaluation Criteria
1. **Context Relevance (1-5):** Does the retrieved context contain the facts needed
   to answer the user question without excessive noise?
2. **Groundedness / Faithfulness (1-5):** Is every factual claim in the generated
   answer directly supported by the retrieved context? Penalize hallucinations or
   unsupported extrapolations.
3. **Answer Relevance & Completeness (1-5):** Does the answer directly address all
   parts of the user question and stay consistent with the reference answer (if
   provided)?

### Output Format (JSON only)
{
  "context_relevance": { "score": 1-5, "reason": "concise explanation" },
  "groundedness": { "score": 1-5, "reason": "concise explanation" },
  "answer_relevance": { "score": 1-5, "reason": "concise explanation" },
  "overall_pass": true or false,
  "summary": "one-sentence verdict"
}

Output the JSON object and nothing else -- no prose, no code fence."""

JUDGE_TEMPLATE = """### Inputs
- **User Question:** {question}
- **Retrieved Context:**
{context}
- **Generated Answer:** {answer}
- **Reference / Ground Truth Answer (optional):** {reference}"""

CRITERIA = ("context_relevance", "groundedness", "answer_relevance")


@dataclass
class Verdict:
    """One judged question. ``error`` set means the judge could not be scored."""

    question: str
    scores: dict[str, int] = None  # type: ignore[assignment]
    reasons: dict[str, str] = None  # type: ignore[assignment]
    overall_pass: bool = False
    summary: str = ""
    retrieval_hit: bool | None = None  # None when the case has no expectations
    n_sources: int = 0
    error: str | None = None

    def __post_init__(self) -> None:
        if self.scores is None:
            self.scores = {}
        if self.reasons is None:
            self.reasons = {}

    @property
    def ok(self) -> bool:
        return self.error is None


def _context_block(hits: Sequence[RetrievedChunk], char_cap: int = 2000) -> str:
    """The passages exactly as the generator saw them, numbered for citation."""
    if not hits:
        return "(no passages retrieved)"
    parts = []
    for i, hit in enumerate(hits, 1):
        text = hit.text.strip()
        if len(text) > char_cap:
            text = text[:char_cap] + " ..."
        parts.append(f"[{i}] source: {hit.chunk.source}\n{text}")
    return "\n\n".join(parts)


def _parse_verdict(raw: str) -> dict[str, Any]:
    """Pull the JSON object out of a judge reply, fence or stray prose included."""
    text = raw.strip()
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        raise ValueError(f"no JSON object in judge reply: {text[:120]!r}")
    return json.loads(text[start : end + 1])


def _score_of(payload: dict[str, Any], key: str) -> tuple[int, str]:
    """Accept both {"score": n, "reason": s} and a bare number."""
    field_value = payload.get(key)
    if isinstance(field_value, dict):
        score, reason = field_value.get("score"), str(field_value.get("reason", ""))
    else:
        score, reason = field_value, ""
    if isinstance(score, str):
        score = score.strip()
    try:
        score = int(round(float(score)))
    except (TypeError, ValueError):
        raise ValueError(f"judge gave no numeric score for {key}: {field_value!r}")
    if not 1 <= score <= 5:
        raise ValueError(f"judge score for {key} out of range: {score}")
    return score, reason


def judge_case(
    rag: RAGPipeline,
    backend: Any,
    case: Case,
    top_k: int,
    rerank: bool | None,
    judge_backend: Any | None = None,
) -> Verdict:
    """Answer one question with the real pipeline, then score that answer."""
    verdict = Verdict(question=case.question)
    try:
        answer = rag.ask(case.question, top_k=top_k, rerank=rerank)
    except Exception as exc:  # noqa: BLE001 - one bad question must not end the run
        verdict.error = f"generation failed: {backend.describe_error(exc)}"
        return verdict

    verdict.n_sources = len(answer.sources)
    if not case.judge_only:
        verdict.retrieval_hit = any(case.matches(hit) for hit in answer.sources)

    prompt = JUDGE_TEMPLATE.format(
        question=case.question,
        context=_context_block(answer.sources),
        answer=answer.text.strip() or "(empty answer)",
        reference=case.reference_answer or "(none provided)",
    )
    scorer = judge_backend or backend
    try:
        reply = scorer.complete(
            [JUDGE_SYSTEM],
            [{"role": "user", "content": prompt}],
            max_tokens=1200,
            effort="low",
        )
        if reply.refused:
            verdict.error = f"judge refused: {reply.refusal_detail or 'no detail'}"
            return verdict
        payload = _parse_verdict(reply.text)
        for key in CRITERIA:
            score, reason = _score_of(payload, key)
            verdict.scores[key] = score
            verdict.reasons[key] = reason
        verdict.overall_pass = bool(payload.get("overall_pass"))
        verdict.summary = str(payload.get("summary", ""))
    except Exception as exc:  # noqa: BLE001
        verdict.error = f"judge failed: {exc}"
    return verdict


def judge_report(
    rag: RAGPipeline,
    cases: Sequence[Case],
    top_k: int,
    rerank: bool | None = None,
    limit: int | None = None,
    out_path: Path | None = None,
    judge_model: str | None = None,
    judge_provider: str | None = None,
) -> list[Verdict]:
    from dataclasses import replace
    from rag.llm import get_backend

    backend = get_backend(rag.config)
    judge_backend = backend
    if judge_model or judge_provider:
        judge_cfg = replace(
            rag.config,
            model=judge_model or rag.config.model,
            llm_provider=judge_provider or rag.config.llm_provider,
        )
        judge_backend = get_backend(judge_cfg)

    selected = list(cases)[:limit] if limit else list(cases)
    print(
        f"Judging {len(selected)} answers: generator={backend.name}/{backend.model}, "
        f"judge={judge_backend.name}/{judge_backend.model} "
        f"(top_k={top_k}, rerank={bool(rerank)})..."
    )

    verdicts: list[Verdict] = []
    for i, case in enumerate(selected, 1):
        verdict = judge_case(rag, backend, case, top_k, rerank, judge_backend=judge_backend)
        verdicts.append(verdict)
        if verdict.ok:
            marks = "/".join(str(verdict.scores[k]) for k in CRITERIA)
            flag = "PASS" if verdict.overall_pass else "FAIL"
            print(f"  [{i}/{len(selected)}] {marks} {flag}  {case.question[:60]}")
        else:
            print(f"  [{i}/{len(selected)}] ----  {verdict.error}")

    print_judge_report(verdicts)
    if out_path:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with out_path.open("w", encoding="utf-8") as fh:
            for verdict in verdicts:
                fh.write(
                    json.dumps(
                        {
                            "question": verdict.question,
                            "scores": verdict.scores,
                            "reasons": verdict.reasons,
                            "overall_pass": verdict.overall_pass,
                            "summary": verdict.summary,
                            "retrieval_hit": verdict.retrieval_hit,
                            "n_sources": verdict.n_sources,
                            "error": verdict.error,
                        },
                        ensure_ascii=False,
                    )
                    + "\n"
                )
        print(f"Wrote {len(verdicts)} verdicts to {out_path}")
    return verdicts


def print_judge_report(verdicts: Sequence[Verdict]) -> None:
    scored = [v for v in verdicts if v.ok]
    print(f"\n{'criterion'.ljust(22)}{'mean':>8}{'min':>6}{'<=2':>6}{'n':>6}")
    print("-" * 48)
    if not scored:
        print("no verdicts scored")
    for key in CRITERIA:
        values = [v.scores[key] for v in scored if key in v.scores]
        if not values:
            continue
        low = sum(1 for value in values if value <= 2)
        print(
            f"{key.replace('_', ' ').ljust(22)}"
            f"{sum(values) / len(values):>8.2f}{min(values):>6}{low:>6}{len(values):>6}"
        )
    if scored:
        passed = sum(1 for v in scored if v.overall_pass)
        print(f"\noverall_pass: {passed}/{len(scored)} ({passed / len(scored):.0%})")
    failed = [v for v in verdicts if not v.ok]
    if failed:
        print(f"unscored: {len(failed)} (judge or generation error)")

    # Retrieval is the usual cause of a low groundedness score, so show the
    # overlap rather than leaving the two runs to be compared by hand.
    checked = [v for v in scored if v.retrieval_hit is not None]
    if checked:
        hits = sum(1 for v in checked if v.retrieval_hit)
        print(f"expected passage retrieved: {hits}/{len(checked)}")
        groundless = [v for v in checked if not v.retrieval_hit and v.scores.get("groundedness", 0) >= 4]
        if groundless:
            print(
                f"  {len(groundless)} answer(s) scored >=4 on groundedness without the "
                "expected passage -- check the expectations or the judge"
            )

    for verdict in scored:
        if verdict.overall_pass:
            continue
        print(f"\nFAIL  {verdict.question}")
        print(f"      {verdict.summary}")
        for key in CRITERIA:
            if verdict.scores.get(key, 5) <= 3 and verdict.reasons.get(key):
                print(f"      {key}={verdict.scores[key]}: {verdict.reasons[key]}")

    print(
        "\ncontext relevance  the retrieved passages contained what the question needed\n"
        "groundedness       every claim in the answer traces to those passages\n"
        "answer relevance   the answer addressed the whole question\n"
        "Scores come from a model, not a person: compare runs, not absolutes."
    )


GENERATE_SYSTEM = """You write evaluation questions for a document retrieval system.

Given an excerpt, write ONE specific question that the excerpt answers and that
someone would plausibly ask. The question must be answerable from this excerpt
alone and must not quote it verbatim. Output only the question."""


def generate_dataset(rag: RAGPipeline, out_path: Path, n: int, seed: int = 0) -> None:
    """Draft an eval dataset by asking the configured model to write questions."""
    from rag.llm import get_backend

    chunks = [c for c in rag.store.chunks if len(c.text) > 300]
    if not chunks:
        raise SystemExit("Index has no chunks substantial enough to build questions from.")

    random.seed(seed)
    sample = random.sample(chunks, min(n, len(chunks)))
    backend = get_backend(rag.config)

    rows = []
    for i, chunk in enumerate(sample, 1):
        question = backend.complete(
            [GENERATE_SYSTEM],
            [{"role": "user", "content": chunk.text[:4000]}],
            max_tokens=300,
            effort="low",
        ).text.strip()
        if not question:
            continue
        rows.append(
            {
                "question": question,
                "expected_source": Path(chunk.source).name,
                "expected_text": chunk.text[:60].strip(),
            }
        )
        print(f"  [{i}/{len(sample)}] {question[:72]}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as fh:
        for row in rows:
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(f"\nWrote {len(rows)} cases to {out_path}")


def _widen_stdout() -> None:
    """Let an Arabic question reach a cp1252 console without killing the run.

    Most of the test set is Arabic, and a Windows console defaults to a codepage
    that cannot encode it: every path here that echoes a question would raise
    UnicodeEncodeError mid-report. Replacing the unencodable characters loses a
    little legibility in that one terminal and keeps the numbers.
    """
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[union-attr]
        except (AttributeError, OSError, ValueError):
            pass


def main() -> None:
    _widen_stdout()
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dataset", type=Path, default=Path("eval/laws_questions.jsonl"))
    parser.add_argument("--show-misses", action="store_true",
                        help="List the questions with no correct passage in the top-k.")
    parser.add_argument("--index", type=str, default=None, help="Index directory.")
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--modes", nargs="*", default=["bm25 only", "dense only", "hybrid"],
                        choices=list(MODES), help="Retrieval modes to compare.")
    parser.add_argument("--sweep", action="store_true",
                        help="Sweep dense:bm25 fusion weights instead of comparing modes.")
    parser.add_argument("--judge", action="store_true",
                        help="Score answer quality (context relevance, groundedness, "
                             "answer relevance) with the configured model instead of "
                             "comparing retrieval modes. Uses the API.")
    parser.add_argument("--judge-limit", type=int, default=None, metavar="N",
                        help="Judge only the first N cases (each one costs two calls).")
    parser.add_argument("--judge-rerank", action="store_true",
                        help="Rerank before answering while judging.")
    parser.add_argument("--judge-out", type=Path, default=None, metavar="PATH",
                        help="Write one JSON verdict per line to PATH.")
    parser.add_argument("--judge-model", type=str, default=None,
                        help="Model id for the judge (recommended to differ from generator).")
    parser.add_argument("--judge-provider", type=str, default=None,
                        help="Provider for the judge: gemini | claude | openrouter.")
    parser.add_argument("--generate", type=int, metavar="N",
                        help="Generate N synthetic cases into --dataset and exit (uses the API).")
    args = parser.parse_args()

    config = Config()
    if args.index:
        config.index_dir = Path(args.index)
    rag = RAGPipeline(config)

    if rag.store.size == 0:
        raise SystemExit(f"Index at {config.index_dir} is empty. Run: python -m rag ingest <path>")

    if args.generate:
        generate_dataset(rag, args.dataset, args.generate)
        return

    if not args.dataset.exists():
        raise SystemExit(
            f"No dataset at {args.dataset}. Create one, or generate a draft:\n"
            f"  python eval/evaluate.py --generate 20 --dataset {args.dataset}"
        )

    cases = load_dataset(args.dataset)
    print(f"Evaluating {len(cases)} questions against {rag.store.size} chunks...")

    if args.sweep:
        if rag.store.embeddings is None:
            raise SystemExit("Weight sweep needs a dense index; nothing to weigh against BM25.")
        print_report(sweep_weights(rag, cases, args.top_k), args.top_k)
        print("\nSet the winner with RAG_DENSE_WEIGHT / RAG_LEXICAL_WEIGHT.")
        return

    if args.judge:
        judge_report(
            rag,
            cases,
            args.top_k,
            rerank=args.judge_rerank or None,
            limit=args.judge_limit,
            out_path=args.judge_out,
            judge_model=args.judge_model,
            judge_provider=args.judge_provider,
        )
        return

    results = evaluate(rag, cases, args.top_k, args.modes)
    if not results:
        raise SystemExit("No modes could run (index has no dense vectors?).")
    print_report(results, args.top_k)
    if args.show_misses:
        for r in results:
            if r.misses and not r.mode.startswith(" "):
                print(f"\nMissed by {r.mode}:")
                for question in r.misses:
                    print(f"  - {question}")


if __name__ == "__main__":
    main()
