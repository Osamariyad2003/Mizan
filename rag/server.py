"""HTTP API.

    python -m rag serve --port 8000

    GET  /                 the test page
    GET  /health
    GET  /stats
    POST /search       {"query": "...", "top_k": 5}
    POST /ask          {"question": "...", "history": [...]}
    POST /ask/stream   same body, Server-Sent Events
    POST /ingest       {"paths": [...]}   (disabled unless RAG_ALLOW_INGEST=1)

The pipeline is loaded once at startup: embedding weights take seconds to load
and the whole index is read into memory, so per-request construction would
dominate latency.
"""

from __future__ import annotations

import json
import os
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Event, Thread
from typing import Any, AsyncIterator, Iterator

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field

from .case import analyse_case
from .config import Config
from .llm import MissingCredentials
from .pipeline import RAGPipeline
from .retriever import make_filter

_pipeline: RAGPipeline | None = None


def get_pipeline() -> RAGPipeline:
    global _pipeline
    if _pipeline is None:
        _pipeline = RAGPipeline(Config())
    return _pipeline


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    # Load model weights at startup, not on the first user request: the
    # embedder and the reranker together take several seconds to load.
    rag = get_pipeline()
    _ = rag.embedder
    if rag.store.size:
        rag.search("warm-up", top_k=1)  # also builds BM25 and loads the reranker
    yield


app = FastAPI(
    title="RAG API",
    version="1.0.0",
    description="Hybrid retrieval over local documents, answered by Gemini or Claude.",
    lifespan=lifespan,
)

_cors_origins = [
    o.strip()
    for o in os.environ.get("RAG_CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class SearchRequest(BaseModel):
    query: str = Field(..., min_length=1)
    top_k: int = Field(5, ge=1, le=50)
    source: str | None = None
    format: str | None = None
    jurisdiction: str | None = None
    instrument_type: str | None = None
    language: str | None = None
    # None means "use the configured default" rather than "off".
    rerank: bool | None = None


class AskRequest(BaseModel):
    question: str = Field(..., min_length=1)
    # None lets context_tokens decide how many passages fit, which is the
    # measured-better behaviour; a number caps it.
    top_k: int | None = Field(None, ge=1, le=50)
    source: str | None = None
    format: str | None = None
    jurisdiction: str | None = None
    instrument_type: str | None = None
    language: str | None = None
    rerank: bool | None = None
    history: list[dict[str, Any]] = Field(default_factory=list)


SSE_TEMPLATE = "event: {event}\ndata: {data}\n\n"


def _json(payload: Any) -> str:
    return json.dumps(payload, ensure_ascii=False)


class CaseRequest(BaseModel):
    # A pasted narrative, not a question: longer, and bounded by the same limit
    # the engine truncates at so a rejection is explicit rather than silent.
    narrative: str = Field(..., min_length=20, max_length=6000)
    top_k: int | None = Field(None, ge=1, le=20)
    framework: str = "auto"


class IngestRequest(BaseModel):
    paths: list[str] = Field(..., min_length=1)
    force: bool = False


PAGE = Path(__file__).parent / "web" / "index.html"
WEB_DIR = PAGE.parent


@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    """The test page: ask questions, see which articles answered them."""
    return FileResponse(PAGE, media_type="text/html")


@app.get("/manifest.webmanifest", include_in_schema=False)
def web_manifest() -> FileResponse:
    """Metadata that makes the browser client installable as a web app."""
    return FileResponse(WEB_DIR / "manifest.webmanifest", media_type="application/manifest+json")


@app.get("/sw.js", include_in_schema=False)
def service_worker() -> FileResponse:
    """Offline shell; API calls intentionally remain network-first."""
    return FileResponse(
        WEB_DIR / "sw.js",
        media_type="application/javascript",
        headers={"Service-Worker-Allowed": "/", "Cache-Control": "no-cache"},
    )


@app.get("/app-icon.svg", include_in_schema=False)
def app_icon() -> FileResponse:
    return FileResponse(WEB_DIR / "app-icon.svg", media_type="image/svg+xml")


@app.get("/examples", include_in_schema=False)
def examples(limit: int = 4) -> list[str]:
    """A few questions to click on the test page.

    Taken from the evaluation sets when present, mixing domestic and
    international questions across languages.
    """
    eval_dir = Path(__file__).resolve().parent.parent / "eval"
    datasets = [eval_dir / "laws_questions.jsonl", eval_dir / "international_questions.jsonl"]
    by_kind: dict[str, list[str]] = {}
    for dataset in datasets:
        if not dataset.exists():
            continue
        tag = "intl_" if "international" in dataset.name else ""
        for line in dataset.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            if row.get("kind") == "edge":
                continue
            by_kind.setdefault(f"{tag}{row.get('kind', 'all')}", []).append(row["question"])
    if not by_kind:
        return []
    picked: list[str] = []
    for kind in sorted(by_kind):
        picked.extend(by_kind[kind][:1])
    for kind in sorted(by_kind):
        picked.extend(q for q in by_kind[kind][1:3] if q not in picked)
    return picked[:limit]


@app.get("/health")
def health() -> dict[str, Any]:
    rag = get_pipeline()
    return {"status": "ok", "chunks": rag.store.size, "dense": rag.store.embeddings is not None}


@app.get("/stats")
def stats() -> dict[str, Any]:
    return get_pipeline().stats()


@app.get("/sources")
def sources() -> list[dict[str, Any]]:
    """List indexed documents and their metadata."""
    rag = get_pipeline()
    return [
        {"source": source, **meta}
        for source, meta in sorted(rag.store.sources.items())
    ]


@app.get("/chunks")
def list_chunks(
    doc_id: str | None = None,
    source: str | None = None,
    q: str | None = None,
    offset: int = 0,
    limit: int = 40,
) -> dict[str, Any]:
    """Browse indexed articles/chunks for a specific law or document."""
    rag = get_pipeline()
    if not doc_id and not source:
        raise HTTPException(status_code=422, detail="Provide doc_id or source.")
    limit = max(1, min(limit, 200))
    offset = max(0, offset)
    needle = (q or "").strip().lower()

    matched = []
    for chunk in rag.store.chunks:
        if doc_id and chunk.doc_id != doc_id:
            continue
        if source and source.lower() not in chunk.source.lower():
            continue
        if needle:
            hay = " ".join(
                str(x)
                for x in (
                    chunk.metadata.get("article", ""),
                    chunk.metadata.get("topic", ""),
                    chunk.metadata.get("division", ""),
                    chunk.text,
                )
            ).lower()
            if needle not in hay:
                continue
        matched.append(chunk)

    page = matched[offset : offset + limit]
    return {
        "total": len(matched),
        "offset": offset,
        "limit": limit,
        "chunks": [
            {
                "chunk_id": c.chunk_id,
                "doc_id": c.doc_id,
                "source": c.source,
                "ordinal": c.ordinal,
                "location": c.location,
                "article": c.metadata.get("article"),
                "unit": c.metadata.get("unit"),
                "topic": c.metadata.get("topic"),
                "division": c.metadata.get("division"),
                "pages": c.pages,
                "text": c.text,
            }
            for c in page
        ],
    }


@app.post("/search")
def search(req: SearchRequest) -> dict[str, Any]:
    rag = get_pipeline()
    hits = rag.search(
        req.query,
        top_k=req.top_k,
        chunk_filter=make_filter(
            req.source,
            req.format,
            jurisdiction=req.jurisdiction,
            instrument_type=req.instrument_type,
            language=req.language,
        ),
        rerank=req.rerank,
    )
    return {"query": req.query, "results": [h.to_dict() for h in hits]}


@app.post("/ask")
def ask(req: AskRequest) -> dict[str, Any]:
    rag = get_pipeline()
    try:
        answer = rag.ask(
            req.question,
            top_k=req.top_k,
            chunk_filter=make_filter(
                req.source,
                req.format,
                jurisdiction=req.jurisdiction,
                instrument_type=req.instrument_type,
                language=req.language,
            ),
            history=req.history,
            rerank=req.rerank,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return answer.to_dict()


@app.post("/ask/stream")
def ask_stream(req: AskRequest) -> StreamingResponse:
    """SSE: a `sources` event first, then `delta` events, then `done`."""
    rag = get_pipeline()
    hits, stream = rag.ask_stream(
        req.question,
        top_k=req.top_k,
        chunk_filter=make_filter(
            req.source,
            req.format,
            jurisdiction=req.jurisdiction,
            instrument_type=req.instrument_type,
            language=req.language,
        ),
        history=req.history,
        rerank=req.rerank,
    )

    def events() -> Iterator[str]:
        payload = [h.to_dict() for h in hits]
        yield f"event: sources\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"
        try:
            for delta in stream:
                yield f"event: delta\ndata: {json.dumps({'text': delta}, ensure_ascii=False)}\n\n"
        except RuntimeError as exc:
            yield f"event: error\ndata: {json.dumps({'detail': str(exc)})}\n\n"
            return
        yield "event: done\ndata: {}\n\n"

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/case")
def analyse_case_endpoint(req: CaseRequest) -> dict[str, Any]:
    """Analyse a case narrative: issues, applicable provisions, what is missing."""
    rag = get_pipeline()
    kwargs: dict[str, Any] = {"top_k": req.top_k}
    if req.framework and req.framework != "auto":
        kwargs["framework"] = req.framework
    try:
        analysis = analyse_case(rag, req.narrative, **kwargs)
    except MissingCredentials as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if analysis.error:
        raise HTTPException(status_code=502, detail=analysis.error)
    return analysis.to_dict()


@app.post("/case/stream")
def analyse_case_stream(req: CaseRequest) -> StreamingResponse:
    """SSE: `intake`, then one `finding` per issue, then `position`, then `done`.

    Issues are analysed one model call at a time, so a whole case takes long
    enough that a single blocking response would look broken. Events are emitted
    as each stage finishes.
    """
    rag = get_pipeline()

    def events() -> Iterator[str]:
        queue: list[tuple[str, dict[str, Any]]] = []
        pending = Event()

        def collect(event: str, payload: dict[str, Any]) -> None:
            queue.append((event, payload))
            pending.set()

        result: dict[str, Any] = {}

        def work() -> None:
            kwargs: dict[str, Any] = {"top_k": req.top_k, "progress": collect}
            if req.framework and req.framework != "auto":
                kwargs["framework"] = req.framework
            try:
                result["analysis"] = analyse_case(rag, req.narrative, **kwargs)
            except Exception as exc:  # surfaced to the client as an error event
                result["error"] = str(exc)
            finally:
                result.setdefault("done", True)
                pending.set()

        worker = Thread(target=work, daemon=True)
        worker.start()
        sent = 0
        while True:
            pending.wait(timeout=1.0)
            pending.clear()
            while sent < len(queue):
                event, payload = queue[sent]
                sent += 1
                yield SSE_TEMPLATE.format(event=event, data=_json(payload))
            if "done" in result and sent >= len(queue):
                break
        if "error" in result:
            yield SSE_TEMPLATE.format(event="error", data=_json({"detail": result["error"]}))
            return
        analysis = result.get("analysis")
        if analysis is not None:
            yield SSE_TEMPLATE.format(event="analysis", data=_json(analysis.to_dict()))
        yield SSE_TEMPLATE.format(event="done", data="{}")

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/ingest")
def ingest(req: IngestRequest) -> dict[str, Any]:
    """Index paths on the server's filesystem.

    Off by default: it reads arbitrary server-side paths, which is a real
    capability to hand to an HTTP caller. Enable deliberately with
    ``RAG_ALLOW_INGEST=1`` behind whatever authentication you already run.
    """
    if os.environ.get("RAG_ALLOW_INGEST", "").lower() not in {"1", "true", "yes"}:
        raise HTTPException(
            status_code=403,
            detail="Ingestion over HTTP is disabled. Set RAG_ALLOW_INGEST=1 to enable.",
        )
    rag = get_pipeline()
    report = rag.ingest(req.paths, force=req.force)
    return {
        "summary": report.summary(),
        "added_chunks": report.added_chunks,
        "failures": report.failures,
        "chunks": rag.store.size,
    }
