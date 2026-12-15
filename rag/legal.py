"""Article structure of legislation (Arabic and international).

Laws and treaties are cited and asked about by article or section ("what does
Article 61 of the Labour Law say?", "what does Article 31 of the VCLT say?"),
so the article -- not the page, and not an arbitrary 500-token window -- is
the natural unit for retrieval and for citations. This module finds article
boundaries in extracted text.

Arabic heading styles:

* ``- <al-madda> 61 <title> <effective-date label> 2019-05-16`` -- legal-database
  exports, where the heading line also carries a topic and an effective date.
* ``<al-madda> 7`` alone on a line -- Word and most official PDFs.
* ``<al-madda> 4- <text...>`` -- heading and first sentence on one line.

International / English heading styles:

* ``Article 31`` / ``Article IV`` / ``Art. 5`` / ``Section 12`` / ``Rule 7`` /
  ``§ 4`` alone on a line, or followed by ``-`` / ``:`` / ``.`` and a topic or
  inline body.

A line that merely *mentions* an article ("under Article 70 of this law",
"Article 5 of the present Convention") must not start a new one. The guard is
numbering: articles run in increasing order, so a candidate is accepted only if
it continues the sequence (a small forward jump is allowed for repealed
articles, and a restart at 1 for an annexed regulation or protocol). Mid-text
references almost never happen to continue it.

Code points are written as escapes (see arabic.py for why).
"""

from __future__ import annotations

import re
from dataclasses import dataclass

_MADDA = "\u0627\u0644\u0645\u0627\u062F\u0629"  # al-madda, "article"
_BIS = "\u0645\u0643\u0631\u0631[\u0629\u0647]?"  # mukarrar(a), "bis"
_EFFECTIVE = "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0633\u0631\u064A\u0627\u0646"  # effective date
_FROM = "\u0645\u0646"  # "min", as in "Article 70 *of* this law"
_AR_DIGITS = "0-9\u0660-\u0669"
_AR_DIGIT_TRANS = str.maketrans("\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669", "0123456789")


def _parse_ar_int(token: str) -> int:
    return int(token.translate(_AR_DIGIT_TRANS))


# "- al-madda 61 <topic> <effective> 2019-05-16"
_DB_HEADING = re.compile(
    rf"^-\s*{_MADDA}\s+([{_AR_DIGITS}]+)\s*((?:{_BIS})?)\s*(.*?)\s*(?:{_EFFECTIVE}\s+(\d{{4}}-\d{{2}}-\d{{2}}))?\s*$"
)
# "al-madda 7" / "al-madda (7)" / "al-madda )7 (" alone, optionally "bis" and trailing punctuation
_BARE_HEADING = re.compile(
    rf"^{_MADDA}\s*[\(\)]?\s*([{_AR_DIGITS}]+)\s*[\(\)]?\s*((?:{_BIS})?)\s*[-\u2013:.]*\s*$"
)
# Visual-RTL PDF extraction: ")1المادة" / ")29المادة"
_RTL_BARE_HEADING = re.compile(
    rf"^[)\(]\s*([{_AR_DIGITS}]+)\s*((?:{_BIS})?)\s*{_MADDA}\s*[-\u2013:.]*\s*$"
)
# "al-madda 4- first sentence..." (dash or colon right after the number)
_INLINE_HEADING = re.compile(
    rf"^{_MADDA}\s*[\(\)]?\s*([{_AR_DIGITS}]+)\s*[\(\)]?\s*((?:{_BIS})?)\s*[-\u2013:]+\s*(\S.*)$"
)
# Part / chapter / section lines that give an article its context.
_DIVISION = re.compile(
    "^(?:\u0627\u0644\u0643\u062A\u0627\u0628|\u0627\u0644\u0628\u0627\u0628"
    "|\u0627\u0644\u0641\u0635\u0644|\u0627\u0644\u0641\u0631\u0639|\u0627\u0644\u0642\u0633\u0645"
    "|\u0627\u0644\u062C\u0632\u0621)\\s+\\S"
)

# International / English headings: "Article 1", "Article IV", "Art. 5 bis",
# "Section 12", "Rule 7", "Regulation 4", "Clause 3", or "§ 4".
_EN_UNIT_RE = r"((?i:Article|Art\.?|Section|Sec\.?|Rule|Regulation|Clause))"
_EN_BIS_RE = r"(?:(?i:bis|ter|quater|quinquies)|[A-Z](?![A-Za-z]))"
_EN_HEADING = re.compile(
    rf"^{_EN_UNIT_RE}\s+\(?\s*(\d+|[IVXLCDM]+)\s*\)?(?:(?:\s+|-)({_EN_BIS_RE}))?(?:\s*([.\-\u2013\u2014:])\s*(.*)|\s+([^\s.\-\u2013\u2014:].*))?$"
)
_SECTION_SIGN_HEADING = re.compile(
    r"^(\u00A7)\s*(\d+)\s*([A-Za-z]?)\s*([.\-\u2013\u2014:]?)\s*(.*)$"
)
_EN_DIVISION = re.compile(
    r"^(?:PART|CHAPTER|TITLE|SECTION|SUBCHAPTER|ANNEX|APPENDIX|PROTOCOL|SCHEDULE)\s+"
    r"(?:\d+|[IVXLCDM]+|[A-Z]\b)(?:[\s:.\-\u2013\u2014].*)?$",
    re.IGNORECASE,
)
# Mid-text cross-references that sometimes land at the start of a wrapped line:
# "Article 5 of the present Convention...", "Section 3 above states..."
_EN_REF_TAIL = re.compile(
    r"^(?:of\s+(?:the|this)|above|below|hereof|thereof|shall|may|does|do|is|are|was|were|has|have|applies|apply|provides|provide|states|state|sets|set|refers|refer|and|or)\b",
    re.IGNORECASE,
)

_UNIT_CANONICAL = {
    "article": "Article",
    "art": "Article",
    "art.": "Article",
    "section": "Section",
    "sec": "Section",
    "sec.": "Section",
    "rule": "Rule",
    "regulation": "Regulation",
    "clause": "Clause",
}

_ROMAN_VALUES = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100, "D": 500, "M": 1000}
_VALID_ROMAN = re.compile(r"^M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$")

MAX_FORWARD_JUMP = 50  # repealed or renumbered articles leave gaps
MIN_ARTICLES = 5       # fewer than this and the text is not treated as legislation


def _parse_number(token: str) -> int | None:
    if token.isdigit():
        num = int(token)
        return num if num > 0 else None
    upper = token.upper()
    if not upper or not _VALID_ROMAN.match(upper):
        return None
    total = 0
    prev = 0
    for ch in reversed(upper):
        val = _ROMAN_VALUES[ch]
        total += -val if val < prev else val
        prev = val
    return total if total > 0 else None


@dataclass
class Article:
    number: int
    label: str          # e.g. "61" or "42 bis" or "IV" in the document's own wording
    start: int          # offset of the heading line
    body_start: int     # offset just after the heading (and its division line)
    end: int            # offset where the next article (or the text) begins
    topic: str = ""     # the heading's topic/title, if any
    division: str = ""  # enclosing part / chapter, if known
    effective: str = ""  # effective date from the heading, if any
    unit: str = _MADDA  # "المادة" for Arabic, "Article" / "Section" / ... for English

    @property
    def citation(self) -> str:
        return f"{self.unit} {self.label}"


def _accept(number: int, bis: bool, previous: int | None) -> bool:
    if previous is None or number == 1:
        return True
    if bis and number == previous:
        return True
    return previous < number <= previous + MAX_FORWARD_JUMP


def _match_english_heading(raw: str, line: str, line_offset: int):
    """Parse an English/international article/section/rule heading, or None."""
    m = _EN_HEADING.match(line)
    if m:
        raw_unit, num_tok, bis_tok, sep, sep_tail, space_tail = m.groups()
        # Reject lowercase 'article 5 ...' mid-sentence unless it's 'art.' or at start with title/punctuation
        if raw_unit[0].islower() and sep is None:
            return None
        number = _parse_number(num_tok)
        if number is None:
            return None
        unit = _UNIT_CANONICAL.get(raw_unit.lower(), "Article")
        bis = bool(bis_tok)
        tail = (sep_tail if sep is not None else space_tail) or ""
        tail = tail.strip()
        if sep is None and tail and _EN_REF_TAIL.match(tail):
            return None
        # Reject decimal sub-numbers like "Article 5.1" (no space after dot),
        # while allowing "Article 1. 1. For the purposes..." (paragraph 1).
        if sep == "." and tail and tail[0].isdigit() and f"{num_tok}.{tail[0]}" in line:
            return None
        label = num_tok + (f" {bis_tok}" if bis_tok else "")
        # Distinguish short heading topic ("Article 31 - General rule") from inline body ("Article 1. Everyone has...")
        topic = ""
        inline_body = False
        if tail:
            if sep in ("-", "\u2013", "\u2014", ":") and len(tail) <= 90 and "." not in tail[:-1]:
                topic = tail
            elif sep is None and len(tail) <= 90 and not tail.endswith((".", ";", ",")):
                topic = tail
            else:
                inline_body = True
        body_start = line_offset + (raw.index(tail) if inline_body and tail in raw else len(raw) + 1)
        return number, bis, label, unit, topic, body_start

    ms = _SECTION_SIGN_HEADING.match(line)
    if ms:
        sign, num_tok, letter_tok, sep, tail = ms.groups()
        tail = (tail or "").strip()
        if not sep and tail and _EN_REF_TAIL.match(tail):
            return None
        number = int(num_tok)
        bis = bool(letter_tok)
        label = f"{num_tok}{letter_tok}"
        topic = tail if (tail and len(tail) <= 90 and not tail.endswith(".")) else ""
        inline_body = bool(tail and not topic)
        body_start = line_offset + (raw.index(tail) if inline_body and tail in raw else len(raw) + 1)
        return number, bis, label, sign, topic, body_start

    return None


def find_articles(text: str) -> list[Article]:
    """Locate article headings; empty if the text does not look like a law."""
    articles: list[Article] = []
    lines = text.split("\n")
    offsets = []
    pos = 0
    for line in lines:
        offsets.append(pos)
        pos += len(line) + 1

    division = ""
    previous: int | None = None
    i = 0
    while i < len(lines):
        raw = lines[i]
        line = raw.strip()
        match_db = _DB_HEADING.match(line)
        match_bare = None if match_db else _BARE_HEADING.match(line)
        match_inline = None if (match_db or match_bare) else _INLINE_HEADING.match(line)
        match_rtl = None if (match_db or match_bare or match_inline) else _RTL_BARE_HEADING.match(line)
        match = match_db or match_bare or match_inline or match_rtl

        if match_inline and match_inline.group(3).startswith(_FROM + " "):
            match = None  # "Article 70 of this law ..." -- a reference, not a heading

        if match:
            number = _parse_ar_int(match.group(1))
            bis = bool(match.group(2))
            if _accept(number, bis, previous):
                start = offsets[i] + (len(raw) - len(raw.lstrip()))
                body_start = offsets[i] + len(raw) + 1
                topic = match_db.group(3).strip() if match_db else ""
                effective = (match_db.group(4) or "") if match_db else ""
                if match_inline:
                    # Body begins on the heading line itself, after the dash.
                    body_start = offsets[i] + raw.index(match_inline.group(3))
                # A database heading is followed by its part name on one line.
                if match_db and i + 1 < len(lines) and _DIVISION.match(lines[i + 1].strip()):
                    division = lines[i + 1].strip()
                    body_start = offsets[i + 1] + len(lines[i + 1]) + 1
                    i += 1
                label = str(number) + (" " + match.group(2) if bis else "")
                articles.append(
                    Article(
                        number=number, label=label, start=start,
                        body_start=min(body_start, len(text)), end=len(text),
                        topic=topic, division=division, effective=effective,
                        unit=_MADDA,
                    )
                )
                previous = number
                i += 1
                continue

        # Check uppercase/Roman section dividers ("SECTION I", "Section II")
        # before treating "Section N" as a statutory section heading.
        is_roman_or_upper_section = bool(
            re.match(r"^(?:SECTION|PART|CHAPTER|TITLE|ANNEX|PROTOCOL|SCHEDULE)\s+[IVXLCDM]+\b", line)
            or re.match(r"^SECTION\s+(?:\d+|[IVXLCDM]+)\b", line)
        )
        en = (
            _match_english_heading(raw, line, offsets[i])
            if (not match and not is_roman_or_upper_section)
            else None
        )
        if en is not None:
            number, bis, label, unit, topic, body_start = en
            if _accept(number, bis, previous):
                start = offsets[i] + (len(raw) - len(raw.lstrip()))
                articles.append(
                    Article(
                        number=number, label=label, start=start,
                        body_start=min(body_start, len(text)), end=len(text),
                        topic=topic, division=division, effective="",
                        unit=unit,
                    )
                )
                previous = number
                i += 1
                continue

        if (_DIVISION.match(line) or _EN_DIVISION.match(line)) and len(line) <= 90:
            # "Part Four" / "CHAPTER I" -- often followed by its title on the next line.
            title = lines[i + 1].strip() if i + 1 < len(lines) else ""
            if (
                title
                and len(title) <= 70
                and not _BARE_HEADING.match(title)
                and not _DB_HEADING.match(title)
                and _match_english_heading(title, title, 0) is None
            ):
                division = f"{line}: {title}"
            else:
                division = line
        i += 1

    for current, following in zip(articles, articles[1:]):
        current.end = following.start
    if len(articles) < MIN_ARTICLES:
        return []
    return articles
