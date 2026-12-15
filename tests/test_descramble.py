"""Tests for the qistas glyph-descrambling table.

The derivation that *builds* the table needs the real PDFs; what is testable
here is the part that runs on every ingest: rule ordering, scoping to one file,
and leaving unknown text alone.
"""

from __future__ import annotations

import json

import pytest

from rag import descramble as D


@pytest.fixture
def table(tmp_path, monkeypatch):
    """Point the module at a temporary table and clear its caches."""
    def install(payload):
        path = tmp_path / "descramble.json"
        path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        monkeypatch.setattr(D, "DATA_PATH", path)
        D._tables.cache_clear()
        D._rules.cache_clear()
    yield install
    D._tables.cache_clear()
    D._rules.cache_clear()


def test_replaces_a_known_run(table):
    table({"evidence.pdf": {"JUNKJUNK": "الادلة"}})
    assert D.descramble("الباب الاول - JUNKJUNK", "evidence.pdf") == "الباب الاول - الادلة"


def test_rules_are_scoped_to_one_file(table):
    table({"evidence.pdf": {"JUNKJUNK": "الادلة"}})
    assert D.descramble("JUNKJUNK", "other.pdf") == "JUNKJUNK"
    assert D.descramble("JUNKJUNK", "/full/path/to/evidence.pdf") == "الادلة"


def test_longer_runs_win_over_shorter_prefixes(table):
    # Real tables contain many runs sharing a scrambled core; applying the bare
    # core first would strand the word tail of the longer rule.
    table({"a.pdf": {"CORE": "الا", "COREراضي": "الاراضي"}})
    assert D.descramble("COREراضي", "a.pdf") == "الاراضي"


def test_unknown_file_and_empty_text_are_untouched(table):
    table({"a.pdf": {"CORE": "الا"}})
    assert D.descramble("CORE", "unknown.pdf") == "CORE"
    assert D.descramble("", "a.pdf") == ""
    assert not D.has_table("unknown.pdf")
    assert D.has_table("a.pdf")


def test_applying_twice_changes_nothing_more(table):
    table({"a.pdf": {"CORE": "الا"}})
    once = D.descramble("x CORE y", "a.pdf")
    assert D.descramble(once, "a.pdf") == once


def test_missing_data_file_is_not_an_error(tmp_path, monkeypatch):
    monkeypatch.setattr(D, "DATA_PATH", tmp_path / "absent.json")
    D._tables.cache_clear()
    D._rules.cache_clear()
    assert D.descramble("anything", "a.pdf") == "anything"
    D._tables.cache_clear()
    D._rules.cache_clear()


def test_corrupt_data_file_is_not_an_error(tmp_path, monkeypatch):
    path = tmp_path / "bad.json"
    path.write_text("{not json", encoding="utf-8")
    monkeypatch.setattr(D, "DATA_PATH", path)
    D._tables.cache_clear()
    D._rules.cache_clear()
    assert D.descramble("anything", "a.pdf") == "anything"
    D._tables.cache_clear()
    D._rules.cache_clear()
