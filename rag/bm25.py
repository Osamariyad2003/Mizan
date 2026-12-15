"""BM25 (Okapi) lexical retrieval.

Implemented directly rather than pulled in as a dependency: the whole algorithm
is about sixty lines, and owning it means the tokenizer can be shared with the
rest of the pipeline and tuned for the corpus.

BM25 earns its place next to dense retrieval because embeddings are weak exactly
where keyword search is strong -- rare proper nouns, identifiers, error codes,
version numbers, and any term the embedding model never saw in training.
"""

from __future__ import annotations

import math
import re
import unicodedata
from collections import Counter
from typing import Iterable, Sequence

from .arabic import has_arabic, light_stem, normalize_for_search

# Unicode-aware: keeps Arabic, Cyrillic, CJK and accented Latin word characters.
# Arabic text is normalized *before* this runs -- see tokenize().
_TOKEN_RE = re.compile(r"[^\W_]+", re.UNICODE)

# Deliberately small. Aggressive stopword removal hurts phrase-like queries, and
# BM25's IDF term already discounts words that appear everywhere. Negations
# (la, lam, lan, not, no, non, sans) are kept on purpose: in legal text they
# invert the meaning.
_ENGLISH_STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from",
    "how", "in", "is", "it", "of", "on", "or", "that", "the", "this", "to",
    "was", "were", "what", "when", "where", "which", "who", "why", "with",
}
_FRENCH_SPANISH_STOPWORDS = {
    "au", "aux", "avec", "ce", "ces", "dans", "de", "des", "du", "el", "en",
    "es", "et", "il", "la", "las", "le", "les", "los", "ou", "par", "para",
    "por", "pour", "que", "qui", "se", "sur", "un", "una", "une", "y",
}
# Arabic function words as escapes (see arabic.py for why), folded with the same
# normalizer as the text so their spelling variants are caught too.
_ARABIC_STOPWORDS = (
    "\u0641\u064A", "\u0645\u0646", "\u0639\u0644\u0649", "\u0625\u0644\u0649",  # fi, min, ala, ila
    "\u0639\u0646", "\u0647\u0630\u0627", "\u0647\u0630\u0647", "\u0630\u0644\u0643",  # an, hadha, hadhihi, dhalika
    "\u062A\u0644\u0643", "\u0647\u0648", "\u0647\u064A", "\u0623\u0648",  # tilka, huwa, hiya, aw
    "\u0623\u0646", "\u0625\u0646", "\u0627\u0644\u062A\u064A", "\u0627\u0644\u0630\u064A",  # an, inna, allati, alladhi
    "\u0645\u0639", "\u0628\u064A\u0646", "\u0642\u062F", "\u0639\u0646\u062F",  # ma, bayna, qad, inda
)
STOPWORDS = (
    _ENGLISH_STOPWORDS
    | _FRENCH_SPANISH_STOPWORDS
    | {normalize_for_search(w) for w in _ARABIC_STOPWORDS}
)

# Query-side expansions for international acronyms, citation shorthands, and
# bilingual legal synonyms (never indexed as documents). Keys are compared
# after normalize_for_search + lowercasing.
_QUERY_ACRONYMS: dict[str, str] = {
    "vclt": "vienna convention law treaties",
    "cisg": "united nations convention contracts international sale goods",
    "udhr": "universal declaration human rights",
    "iccpr": "international covenant civil political rights",
    "icescr": "international covenant economic social cultural rights",
    "unclos": "united nations convention law sea",
    "uncitral": "international commercial arbitration model law",
    "icj": "international court justice statute",
    "icc": "rome statute international criminal court",
    "vcdr": "vienna convention diplomatic relations",
    "vccr": "vienna convention consular relations",
    "nyc": "recognition enforcement foreign arbitral awards new york",
    "art": "article",
    "sec": "section",
}

_BILINGUAL_SYNONYMS: tuple[tuple[str, str], ...] = (
    ("\u062A\u062D\u0643\u064A\u0645", "arbitration arbitral"),
    ("\u0645\u0639\u0627\u0647\u062F\u0647", "treaty convention"),
    ("\u0627\u062A\u0641\u0627\u0642\u064A\u0647", "convention treaty"),
    ("\u0642\u0648\u0647 \u0642\u0627\u0647\u0631\u0647", "force majeure impediment"),
    ("\u062D\u0635\u0627\u0646\u0647", "immunity inviolability"),
    ("\u062F\u0628\u0644\u0648\u0645\u0627\u0633\u064A", "diplomatic"),
    ("\u062A\u0633\u0644\u064A\u0645 \u0627\u0644\u0645\u062C\u0631\u0645\u064A\u0646", "extradition surrender"),
    ("\u062D\u0642\u0648\u0642 \u0627\u0644\u0627\u0646\u0633\u0627\u0646", "human rights"),
    ("\u062C\u0631\u0627\u0626\u0645 \u0627\u0644\u062D\u0631\u0628", "war crimes"),
    ("\u0627\u0628\u0627\u062F\u0647 \u062C\u0645\u0627\u0639\u064A\u0647", "genocide"),
    ("\u062A\u0639\u0648\u064A\u0636", "damages compensation reparation"),
    ("\u0627\u062E\u062A\u0635\u0627\u0635 \u0642\u0636\u0627\u0626\u064A", "jurisdiction competence"),
    ("\u062A\u0642\u0627\u062F\u0645", "limitation prescription"),
    ("\u0648\u0633\u0627\u0626\u0644 \u0627\u0644\u0627\u062B\u0628\u0627\u062A", "\u0627\u0644\u0628\u064A\u0646\u0627\u062A \u0627\u062F\u0644\u0647"),
    ("\u0627\u064A\u0645\u064A\u0644", "\u0627\u0644\u0628\u0631\u064A\u062F \u0627\u0644\u0627\u0644\u0643\u062A\u0631\u0648\u0646\u064A email"),
    ("\u0627\u0636\u0631\u0627\u0631", "\u0636\u0645\u0627\u0646 \u062A\u0639\u0648\u064A\u0636"),
)


def _fold_latin_accents(text: str) -> str:
    """Strip Latin combining accents (e.g. traité -> traite) without touching Arabic."""
    if text.isascii():
        return text
    out: list[str] = []
    for ch in unicodedata.normalize("NFKD", text):
        if unicodedata.category(ch) == "Mn" and not ("\u0600" <= ch <= "\u06FF"):
            continue
        out.append(ch)
    return "".join(out)


def expand_query(query: str) -> str:
    """Return query-side alias and bilingual synonym terms for BM25 recall."""
    norm = normalize_for_search(query).lower()
    raw_tokens = _TOKEN_RE.findall(norm)
    extras: list[str] = []
    for tok in raw_tokens:
        if tok in _QUERY_ACRONYMS:
            extras.append(_QUERY_ACRONYMS[tok])
    stemmed = " ".join(light_stem(t) if has_arabic(t) else t for t in raw_tokens)
    for ar_phrase, en_phrase in _BILINGUAL_SYNONYMS:
        ar_norm = normalize_for_search(ar_phrase)
        ar_stemmed = " ".join(light_stem(t) for t in _TOKEN_RE.findall(ar_norm))
        if ar_norm in norm or (ar_stemmed and ar_stemmed in stemmed):
            extras.append(en_phrase)
        else:
            for en_word in en_phrase.split():
                if len(en_word) >= 4 and re.search(rf"\b{re.escape(en_word)}\b", norm):
                    extras.append(ar_phrase)
                    break
    return " ".join(extras)


def tokenize(text: str, drop_stopwords: bool = True) -> list[str]:
    """Lower-case word tokens, with Arabic and Latin spelling variants folded.

    Normalization must come first: Arabic diacritics are combining marks, and
    the word regex would otherwise split a vowelled word at every one of them.
    """
    text = _fold_latin_accents(normalize_for_search(text))
    tokens = [t.lower() for t in _TOKEN_RE.findall(text)]
    if drop_stopwords:
        tokens = [t for t in tokens if t not in STOPWORDS]
    if has_arabic(text):  # English-only text skips the per-token pass
        tokens = [light_stem(t) for t in tokens]
    return tokens


class BM25Index:
    """Okapi BM25 over an in-memory corpus.

    ``k1`` controls term-frequency saturation and ``b`` the length
    normalisation; the defaults are the standard ones and are a reasonable
    starting point for mixed prose and code.
    """

    def __init__(self, corpus: Sequence[str] | None = None, k1: float = 1.5, b: float = 0.75):
        self.k1 = k1
        self.b = b
        self.doc_count = 0
        self.avg_len = 0.0
        self.doc_lens: list[int] = []
        self.postings: dict[str, list[tuple[int, int]]] = {}
        self.idf: dict[str, float] = {}
        if corpus is not None:
            self.build(corpus)

    def build(self, corpus: Sequence[str]) -> "BM25Index":
        self.doc_count = len(corpus)
        self.doc_lens = []
        self.postings = {}
        if self.doc_count == 0:
            self.avg_len = 0.0
            self.idf = {}
            return self

        doc_freq: Counter[str] = Counter()
        for idx, text in enumerate(corpus):
            tokens = tokenize(text)
            self.doc_lens.append(len(tokens))
            counts = Counter(tokens)
            for term, tf in counts.items():
                self.postings.setdefault(term, []).append((idx, tf))
            doc_freq.update(counts.keys())

        self.avg_len = sum(self.doc_lens) / self.doc_count or 1.0
        # Robertson/Sparck-Jones IDF with the +1 smoothing that keeps very
        # common terms at a small positive weight instead of a negative one.
        self.idf = {
            term: math.log(1 + (self.doc_count - df + 0.5) / (df + 0.5))
            for term, df in doc_freq.items()
        }
        return self

    def search(self, query: str, top_k: int = 10) -> list[tuple[int, float]]:
        """Return ``(doc_index, score)`` for the best ``top_k`` matches."""
        if self.doc_count == 0:
            return []
        query_terms = tokenize(query)
        if not query_terms:
            return []

        orig_set = set(query_terms)
        extra_text = expand_query(query)
        extra_set = (set(tokenize(extra_text)) - orig_set) if extra_text else set()

        scores: dict[int, float] = {}
        weighted_terms = [(t, 1.0) for t in orig_set] + [(t, 0.45) for t in extra_set]
        for term, weight in weighted_terms:
            postings = self.postings.get(term)
            if not postings:
                continue
            idf = self.idf.get(term, 0.0)
            for doc_idx, tf in postings:
                norm = 1 - self.b + self.b * (self.doc_lens[doc_idx] / self.avg_len)
                scores[doc_idx] = scores.get(doc_idx, 0.0) + weight * idf * (
                    tf * (self.k1 + 1) / (tf + self.k1 * norm)
                )

        ranked = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)
        return ranked[:top_k]

    def __len__(self) -> int:
        return self.doc_count
