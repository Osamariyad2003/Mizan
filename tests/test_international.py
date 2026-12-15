"""Tests for international law support: multilingual parsing, metadata, BM25, filtering, and case routing."""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from rag import case as C
from rag import server
from rag.bm25 import BM25Index, expand_query, tokenize
from rag.chunking import chunk_document
from rag.config import Config
from rag.generate import format_context
from rag.legal import find_articles
from rag.loaders import Document, discover, load_document
from rag.pipeline import RAGPipeline
from rag.retriever import RetrievedChunk, make_filter

from test_rag import FakeEmbedder


def _en_treaty(n: int = 6, roman: bool = False) -> str:
    romans = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"]
    parts = [
        "Vienna Convention on Example Matters",
        "Preamble\n\nThe States Parties to the present Convention, have agreed as follows:",
        "PART I: GENERAL PROVISIONS\nSECTION I: SCOPE",
    ]
    for i in range(1, n + 1):
        lbl = romans[i - 1] if roman else str(i)
        parts.append(
            f"Article {lbl}\n"
            f"1. Under Article 99 of this Convention, every State Party shall uphold rule {i}."
        )
    return "\n\n".join(parts)


def test_find_articles_parses_english_numeric_and_roman():
    arts = find_articles(_en_treaty(6, roman=False))
    assert [a.number for a in arts] == [1, 2, 3, 4, 5, 6]
    assert all(a.unit == "Article" for a in arts)

    roman_arts = find_articles(_en_treaty(6, roman=True))
    assert [a.label for a in roman_arts] == ["I", "II", "III", "IV", "V", "VI"]
    assert [a.number for a in roman_arts] == [1, 2, 3, 4, 5, 6]


def test_section_roman_divider_is_not_treated_as_article():
    text = _en_treaty(6, roman=False)
    arts = find_articles(text)
    assert [a.label for a in arts] == ["1", "2", "3", "4", "5", "6"]
    assert "SECTION I" in arts[0].division


def test_english_reference_at_line_start_does_not_split():
    text = _en_treaty(6) + "\n\nArticle 7 of the present Convention shall not apply here."
    arts = find_articles(text)
    assert [a.number for a in arts] == [1, 2, 3, 4, 5, 6]


def test_section_and_sign_headings_use_matching_unit():
    text = "Model Act\n\n" + "\n\n".join(
        f"Section {i} - Rule {i}\nEvery party shall comply with section {i}."
        for i in range(1, 7)
    )
    arts = find_articles(text)
    assert len(arts) == 6
    assert arts[0].unit == "Section"
    assert arts[0].topic == "Rule 1"


def test_chunk_location_and_metadata_propagation(tmp_path):
    doc = Document(
        doc_id="t1",
        source="documents/international/vclt.pdf",
        title="Vienna Convention on the Law of Treaties (1969)",
        text=_en_treaty(6),
        metadata={
            "format": "pdf",
            "jurisdiction": "international",
            "instrument_type": "treaty",
            "language": "en",
            "binding_status": "binding_treaty",
        },
        page_spans=[(0, 5000, "12")],
    )
    cfg = Config(index_dir=tmp_path, chunk_tokens=1200)
    chunks = chunk_document(doc, cfg)
    art1 = next(c for c in chunks if c.metadata.get("article") == "1")
    assert art1.location == "Vienna Convention on the Law of Treaties (1969) — Article 1 (p.12)"
    assert art1.metadata["jurisdiction"] == "international"
    assert art1.metadata["instrument_type"] == "treaty"
    assert art1.metadata["binding_status"] == "binding_treaty"

    preamble = next(c for c in chunks if c.metadata.get("preamble"))
    assert "Preamble" in preamble.location


def test_english_chunks_are_capped_below_embed_limit_when_chunk_tokens_is_1200(tmp_path):
    long_article = " ".join(["treaty obligation state party interpretation"] * 250)
    text = _en_treaty(5) + f"\n\nArticle 6\n{long_article}"
    doc = Document("d", "treaty.pdf", "Big Treaty", text, metadata={"format": "pdf"})
    cfg = Config(index_dir=tmp_path, chunk_tokens=1200, embed_max_tokens=512)
    chunks = chunk_document(doc, cfg)
    art6_chunks = [c for c in chunks if c.metadata.get("article") == "6"]
    assert len(art6_chunks) > 1
    assert all(c.token_count <= 480 for c in art6_chunks)


def test_manifest_and_sidecar_metadata_are_loaded_and_skipped_by_discover(tmp_path):
    intl = tmp_path / "international"
    intl.mkdir()
    (intl / "_manifest.json").write_text(
        json.dumps({
            "_defaults": {"jurisdiction": "international", "language": "en"},
            "files": {"treaty.txt": {"short_title": "Custom Treaty Title", "instrument_type": "treaty"}},
        }),
        encoding="utf-8",
    )
    treaty = intl / "treaty.txt"
    treaty.write_text(_en_treaty(6), encoding="utf-8")
    (intl / "treaty.txt.meta.json").write_text(
        json.dumps({"binding_status": "binding_treaty"}), encoding="utf-8"
    )

    found = list(discover([tmp_path]))
    assert found == [treaty]

    doc = load_document(treaty)
    assert doc.title == "Custom Treaty Title"
    assert doc.metadata["jurisdiction"] == "international"
    assert doc.metadata["instrument_type"] == "treaty"
    assert doc.metadata["binding_status"] == "binding_treaty"


def test_bm25_folds_latin_accents_and_expands_acronyms_and_bilingual_queries():
    assert tokenize("traité règlement") == ["traite", "reglement"]
    assert "treaties" in expand_query("VCLT article 31")
    assert "arbitration" in expand_query("شروط التحكيم الدولي")

    idx = BM25Index([
        "Article 31 of the Vienna Convention on the Law of Treaties governs interpretation.",
        "Article 16 governs diplomatic immunity and inviolability.",
    ])
    hits = idx.search("VCLT", top_k=2)
    assert hits and hits[0][0] == 0

    ar_hits = idx.search("حصانة دبلوماسية", top_k=2)
    assert ar_hits and ar_hits[0][0] == 1


def test_make_filter_supports_jurisdiction_type_and_language(tmp_path):
    doc_intl = Document(
        "i1", "documents/international/vclt.txt", "VCLT",
        "Article 1\nTreaties between States.",
        metadata={"format": "txt", "jurisdiction": "international", "instrument_type": "treaty", "language": "en"},
    )
    doc_jo = Document(
        "j1", "documents/civil.txt", "Civil Code",
        "المادة 1\nيسري هذا القانون.",
        metadata={"format": "txt", "jurisdiction": "jordan", "instrument_type": "statute", "language": "ar"},
    )
    c1 = chunk_document(doc_intl, Config(index_dir=tmp_path))[0]
    c2 = chunk_document(doc_jo, Config(index_dir=tmp_path))[0]

    flt = make_filter(jurisdiction="international", instrument_type="treaty", language="en")
    assert flt is not None
    assert flt(c1) is True
    assert flt(c2) is False


def test_format_context_includes_jurisdiction_and_status(tmp_path):
    doc = Document(
        "i1", "vclt.txt", "VCLT", "Treaty text.",
        metadata={"format": "txt", "jurisdiction": "international", "instrument_type": "treaty", "binding_status": "binding_treaty"},
    )
    chunk = chunk_document(doc, Config(index_dir=tmp_path))[0]
    ctx = format_context([RetrievedChunk(chunk=chunk, score=0.9)])
    assert 'jurisdiction="international"' in ctx
    assert 'type="treaty"' in ctx
    assert 'status="binding_treaty"' in ctx


def test_case_framework_filter_routes_international_vs_jordan():
    from test_case import FakeChunk

    c_intl = FakeChunk("documents/international/CISG-1980.pdf", "goods", "1")
    c_intl.metadata = {"jurisdiction": "international"}
    c_jo = FakeChunk("documents/قانون_التجارة_رقم_12_لسنة_1966_.pdf", "تاجر", "2")
    c_jo.metadata = {"jurisdiction": "jordan"}

    dom = C.domain_for("international_trade")
    flt_intl = C.source_filter(dom, framework="international")
    flt_jo = C.source_filter(dom, framework="jordan")
    assert flt_intl is not None and flt_intl(c_intl) is True and flt_intl(c_jo) is False
    assert flt_jo is not None and flt_jo(c_jo) is True and flt_jo(c_intl) is False


def test_repair_dot_spaces_fixes_period_encoded_pdfs():
    from rag.loaders import _repair_dot_spaces

    broken = (
        ". 1 .. Recognition.and.enforcement.of.the.award.may.be.refused,.at.the."
        "request.of.the.party.against.whom.it.is.invoked,.only.if.that.party."
        "furnishes.proof.that.the.parties.were.under.incapacity."
    )
    fixed = _repair_dot_spaces(broken)
    assert "Recognition and enforcement of the award may be refused" in fixed
    assert "Recognition.and" not in fixed


def test_server_search_honours_jurisdiction_filter(tmp_path, monkeypatch):
    docs = tmp_path / "docs"
    intl = docs / "international"
    intl.mkdir(parents=True)
    (intl / "cisg.md").write_text("Article 35. The seller must deliver goods of the quantity.", encoding="utf-8")
    (docs / "local.md").write_text("المادة 10. تسليم المبيع وفق القانون المدني.", encoding="utf-8")

    cfg = Config(index_dir=tmp_path / "idx", rerank=False)
    rag = RAGPipeline(cfg, load=False)
    rag._embedder = FakeEmbedder()
    rag.ingest([str(docs)])
    monkeypatch.setattr(server, "_pipeline", rag)

    with TestClient(server.app) as client:
        res = client.post("/search", json={"query": "goods", "jurisdiction": "international"}).json()
        assert res["results"]
        assert all(r.get("jurisdiction") == "international" for r in res["results"])
        stats = client.get("/stats").json()
        assert stats["by_jurisdiction"]["international"] >= 1
        sources = client.get("/sources").json()
        assert any(s.get("jurisdiction") == "international" for s in sources)
        intl_src = next(s for s in sources if s.get("jurisdiction") == "international")
        chunks_res = client.get(f"/chunks?doc_id={intl_src['doc_id']}").json()
        assert chunks_res["total"] >= 1
        assert "goods" in chunks_res["chunks"][0]["text"]
        cors = client.options(
            "/search",
            headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST"},
        )
        assert cors.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_make_filter_supports_comma_separated_sources():
    from test_case import FakeChunk
    from rag.retriever import make_filter

    flt = make_filter(source="health,sports")
    assert flt is not None
    c1 = FakeChunk("documents/health/law.pdf", "body", "1")
    c2 = FakeChunk("documents/sports/rule.pdf", "body", "2")
    c3 = FakeChunk("documents/civil.pdf", "body", "3")
    assert flt(c1) is True
    assert flt(c2) is True
    assert flt(c3) is False
