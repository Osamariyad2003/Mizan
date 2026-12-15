"""Undo the glyph scrambling in the qistas.com legal PDFs.

Those PDFs protect two Arabic glyph clusters -- the lam-alef ligature that opens
the definite article, and alef-with-fathatan -- with a scrambled CID mapping
that is *different in every file*. ``pypdf`` has no way to decode it, so it
emits a long junk run where the cluster belonged::

    الباب الاول - اسذصغصسنفصقخقسنطخذصصصيصضصنقصيصقيدلة   ("الباب الأول - الأدلة")
    قطعة ائأءئءقصمءأسيئصكسأءء،تءضإصأءتءأخرض والبناء      ("قطعة الأرض والبناء")
    وفقأءزئإزءمءضمءإضمئقإصأءخ                            ("وفقا")

The damage matters beyond looks: the scramble lands inside *chapter headings and
definition lists*, which is exactly the text carrying the topical synonyms BM25
needs, and it injects nonsense tokens into the lexical index.

``data/descramble.json`` maps each file's junk runs to their real text. Every
rule in it was derived mechanically and kept only when the resulting word is
attested at least twice elsewhere in this corpus, so no rule invents legal text;
runs that could not be verified are left exactly as extracted rather than
guessed at. Rules replace a junk run with the hamza-less spelling (``الاحكام``,
not ``الأحكام``) because that is this corpus's own dominant orthography -- the
Commercial Law writes ``الاحكام`` 30 times against 2 -- and because
``normalize_for_search`` folds the two together anyway, so retrieval cannot tell
them apart.

Regenerate the table with ``python -m rag.descramble --derive`` after changing
the PDF text extraction, since the rules key on exact extracted strings.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

DATA_PATH = Path(__file__).resolve().parent / "data" / "descramble.json"


@lru_cache(maxsize=1)
def _tables() -> dict[str, dict[str, str]]:
    """Every file's table, or an empty mapping when the data file is absent."""
    try:
        loaded = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    return loaded if isinstance(loaded, dict) else {}


@lru_cache(maxsize=128)
def _rules(name: str) -> tuple[tuple[str, str], ...]:
    """One file's rules, longest junk run first.

    Order matters: several runs share a prefix (the same scrambled core followed
    by a different word tail), so a shorter rule applied first would strand the
    tail of a longer one.
    """
    table = _tables().get(name) or {}
    return tuple(sorted(table.items(), key=lambda item: -len(item[0])))


def has_table(source: str | Path) -> bool:
    return bool(_rules(Path(source).name))


def descramble(text: str, source: str | Path) -> str:
    """Apply ``source``'s rules to ``text``; a file with no table is untouched."""
    if not text:
        return text
    for junk, real in _rules(Path(source).name):
        if junk in text:
            text = text.replace(junk, real)
    return text
