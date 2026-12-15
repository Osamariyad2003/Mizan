# Corpus and evaluation review

Measured 2026-12-03 against the index in `.rag_index` (3,830 chunks, 12 indexed
documents) and the 49-question set in `eval/laws_questions.jsonl`. Every number
here was produced by running the system, not estimated. Reproduce the retrieval
figures with `python eval/evaluate.py --modes hybrid "hybrid + rerank"
--show-misses` and the judge figures with `python eval/evaluate.py --judge`.

## Baseline

Retrieval, 49 cases, `top_k=5`:

| mode | P@1 | recall@5 | MRR | ms/q |
|---|---|---|---|---|
| hybrid (dense + BM25) | 0.59 | 0.86 | 0.682 | 210 |
| hybrid + rerank | **0.78** | **0.92** | **0.833** | 7,120 |

By question kind, reranked: Arabic 37/41, English 5/5, article lookups 3/3.

Judge, 9 answers (2 baseline plus the 7 weakest-retrieval cases): 5/5/5 on all
three criteria, 9/9 pass. **These judge numbers are not usable as a gate.** The
judge and the generator are both `openrouter/openai/gpt-4o-mini`, and the judge
passed an answer that cites the wrong statute (see failure 4). Point the judge
at a different model before reading any pass rate as signal.

Corpus as indexed, by share of chunks:

| chunks | law |
|---|---|
| 1,450 | القانون المدني لسنة 1976 (**38% of the index**) |
| 489 | قانون العقوبات لسنة 1960 |
| 409 | قانون التجارة رقم 12 لسنة 1966 |
| 379 | قانون اصول المحاكمات الجزائية لسنة 1961 |
| 334 | قانون الشركات لسنة 1997 |
| 240 | قانون الملكية العقارية لسنة 2019 (indexed as `قسطاس (2)`) |
| 148 | قانون العمل لسنة 1996 |
| 133 | الدستور الأردني (حتى 2022) |
| 124 | قانون التنفيذ لسنة 2007 |
| 75 | قانون البينات لسنة 1952 |
| 27 | قانون تشكيل المحاكم النظامية لسنة 2001 |
| 22 | نظام التأمين الإلزامي للمركبات لسنة 2010 |

`documents/` holds 13 files; 12 are indexed (see hygiene item 1).

## 1. Gap diagnosis

### Missing knowledge in corpus — not the cause of any current failure

All four failing questions have their answering text present in the index, each
in exactly one chunk. Adding documents fixes none of them.

Genuine gaps exist elsewhere: the corpus cross-references laws it does not
contain — civil procedure (referenced by 4 chunks), social security (6),
personal status (5), electronic transactions (1), landlord/tenant (**0 — absent
entirely**). Questions in those areas get answered from the nearest adjacent
law, which is the failure mode described under *conflicting documents* below.

### Vocabulary / phrasing mismatch — 3 of the 4 failures

- `وسائل الإثبات` asked, `البينات` / `أدلة الإثبات` in the corpus.
- `الإيميل` asked, `البريد الإلكتروني` in the corpus.
- `من يتحمل تعويض الضرر` asked, `كل إضرار بالغير يلزم فاعله ضمان الضرر` in the
  corpus (Civil Code art. 256) — no shared content word at all.

Aggravating factor: the chapter headings that would carry topical synonyms are
destroyed by extraction. Evidence Law art. 2 carries
`الباب الاول - اسذصغصسنفصقخقسنطخذصصصيصضصنقصيصق` where the source reads
`الباب الأول - الأدلة`. BM25's best hook for paraphrase is mojibake.

The fix is query-side (synonym expansion in `rag/arabic.py` / the BM25 query
path) plus repaired extraction. It is not a content fix.

### Stale, duplicate or conflicting documents

- **`documents/قسطاس (7).pdf` is byte-identical to `قسطاس (6).pdf`** (same
  SHA-256). It is not in the index today, so it wastes nothing now, but it will
  silently double Criminal Procedure on the next full re-ingest.
- **Extraction is damaged across five files.** Count of chunks containing a
  30+ character run with no spaces, a reliable mojibake signature:

  | file | law | garbled chunks |
  |---|---|---|
  | قسطاس (2) | Real Property 2019 | **169/240 (70%)** |
  | قسطاس (3) | Courts Formation 2001 | 12/27 (44%) |
  | قسطاس (10) | Evidence 1952 | 32/75 (43%) |
  | قسطاس (9) | Execution 2007 | 29/124 (23%) |
  | قسطاس (8) | Penal Code 1960 | 79/489 (16%) |

  Three of the four failures sit in these files.
- **Law-name metadata is broken for two files.** `قسطاس (2)` has no law title at
  all and falls back to the filename, because its title line extracted as
  `نحن عبداقصمءأسيئضءأأءخ الثاني ابن الحسين`. The insurance regulation reads
  `نظام التأمين الو للمركبات` — `الإلزامي` lost letters. A query that names a
  law cannot be routed to a law whose name is not in the index.
- **Overlapping definitions with no precedence signal.** `العقار` is defined in
  both Civil Code art. 58 and Real Property Law art. 2. No duplicate chunk
  bodies exist anywhere in the index (0 groups), so this is conceptual overlap,
  not redundancy.
- **One eval expectation is itself stale.** `ما هي وسائل الإثبات أمام المحاكم؟`
  is pinned to the Evidence Law alone, but Civil Code art. 72
  (`أدلة إثبات الحق هي البينات التالية`) answers it correctly, and that is what
  the system cited. Scored a miss; was a correct, well-cited answer.

### Retrieval ranking / chunking / `context_for` truncation — adding docs won't fix

- **Oversized chunks.** 114 chunks exceed 1,000 tokens (max 1,224) against
  `context_tokens=4000`. The chunk holding both contested definitions
  (`العقار`, `الشقة`) is 1,187 tokens — 30% of the entire context budget in one
  passage. Median chunk is 202 tokens, so these are outliers, not the norm.
- **Budget overflow.** The top-5 reranked passages reach 4,248 tokens in the
  worst case, so `context_for` truncates before the fifth passage is considered.
  19 of 49 cases pull at least one passage over 800 tokens.
- **Cross-law interference.** Wrong-law passages in the top-5 are led by the
  Penal Code (17 appearances), Criminal Procedure (13) and the Civil Code (11).
  The Civil Code's 38% share of the index lets it win generic questions.
- **A query naming a law is not used as a filter.** Asked
  `ما المقصود بالعقار في قانون الملكية العقارية؟`, the system answered from
  Civil Code art. 58 and said so: *"هذا التعريف يأتي بموجب المادة 58 من القانون
  المدني [3]"*. Honest citation, wrong statute for the question asked — and the
  judge scored it 5/5/5.
- **Reranker regression.** The email case ranked 4 before reranking and fell out
  of the top-5 after it.
- **`top_k` matters.** At the shipped `top_k=12`, two of the four misses recover
  (tort art. 256, email). The two that do not are the Evidence-kinds and
  Real-Property-definition cases.

## 2. What to add, in priority order

Hygiene (section 3) outranks every row here. Nothing in this table fixes a
current failure except items 1 and 6.

| # | Add | Scope and phrasing it must carry | Failing queries addressed | Expected impact |
|---|---|---|---|---|
| 1 | **Re-extracted قانون الملكية العقارية رقم 13 لسنة 2019**, replacing `قسطاس (2)` | Art. 2 definitions split per defined term (`العقار`, `الشقة`, `الطابق`, `السجل`, `الحصة الشائعة`); registration and لجنة التسجيل; correct law title in metadata | `ما المقصود بالعقار…`, `ما هو تعريف الشقة؟` | **High.** Fixes one hard miss, removes the 1,187-token budget hog, restores law-name routing for 240 chunks |
| 2 | **قانون أصول المحاكمات المدنية رقم 24 لسنة 1988** | Means and procedure of proof, witness summons, pleadings, appeal stages; the civil counterpart to the criminal procedure law already indexed | `ما هي وسائل الإثبات…` (properly) | **High.** Largest structural gap; referenced 4× by the corpus, absent from it |
| 3 | **قانون المعاملات الإلكترونية رقم 15 لسنة 2015** | Admissibility and weight of electronic records and signatures; must carry `رسالة إلكترونية`, `بريد إلكتروني`, `توقيع إلكتروني`, `سجل إلكتروني` | `هل الإيميل دليل مقبول…` | **Medium-high.** Today a single Evidence Law clause carries all e-evidence questions |
| 4 | **قانون الضمان الاجتماعي رقم 1 لسنة 2014** | Maternity-leave funding, end-of-service, work-injury compensation, contribution rates | None currently failing; labour questions drift here | **Medium.** Referenced 6× in the corpus, absent |
| 5 | **قانون المالكين والمستأجرين رقم 11 لسنة 1994 وتعديلاته** | Eviction notice periods, rent increase limits, lease termination | None in the eval set, which is itself the problem | **Medium.** Zero mentions in the corpus, high real-user demand |
| 6 | **Per-law index card** — one short generated doc per law | Official name, number and year, effective date, one-sentence scope, article count, part/chapter headings, spelled correctly | Every law-name-qualified query, incl. `…في قانون الملكية العقارية` | **Medium-high and the cheapest item here.** Gives law-name routing a clean target before any re-OCR |
| 7 | قانون حماية المستهلك, قانون الجرائم الإلكترونية | Only if product scope covers consumer and cyber questions | — | Low until scope is decided |

**Do not add a synonym or glossary document.** It fixes the vocabulary bucket
the wrong way: once ingested it becomes a citable source, and the system will
cite a glossary as though it were legislation. Synonym expansion belongs in the
query path, and law-name routing belongs in `chunk_filter` — both are code.

## 3. Corpus hygiene, before ingesting anything new

1. **Delete `documents/قسطاس (7).pdf`** — byte-identical duplicate of
   `قسطاس (6).pdf`. Harmless today; doubles Criminal Procedure on a clean
   re-ingest.
2. **Re-extract the five damaged files** with an Arabic-capable OCR path, worst
   first: Real Property (70%), Courts Formation (44%), Evidence (43%), Execution
   (23%), Penal (16%). This single step sits behind three of the four failures
   and the mojibake headings that starve BM25.
3. **Rename `قسطاس (n).pdf` to law names.** The filename is the citation
   fallback, what users see in the UI, and the fallback law title when title
   extraction fails.
4. **Split the 114 chunks over 1,000 tokens.** They are definitions articles and
   long procedural articles. Definition lists should chunk per defined term.
5. **Fix the two mangled titles** (`قسطاس (2)` has none; insurance reads
   `التأمين الو`).
6. **Rebalance or down-weight the Civil Code** (38% of chunks). It wins generic
   questions and crowds out the specific statute — the mechanism behind the
   `العقار` wrong answer.
7. **Fix the stale expectation** on `ما هي وسائل الإثبات أمام المحاكم؟` before
   using it as a regression signal; see row 4 below.

## 4. Proposed evaluation rows

Append to `eval/laws_questions.jsonl`. Rows 2, 4 and 7 carry no
`expected_source` or `expected_text`, so they load as `judge_only`: scored by
`--judge`, skipped by the retrieval metrics. Every `expected_text` below was
verified to exist in exactly one chunk of the current index.

```jsonl
{"kind": "ar", "question": "ما تعريف العقار في قانون الملكية العقارية لسنة 2019؟", "expected_source": "قسطاس (2)", "expected_text": "البناء المقام عليها", "match": "all", "reference_answer": "المادة 2 من قانون الملكية العقارية لسنة 2019 تعرّف العقار بأنه قطعة الأرض والبناء المقام عليها وأي حصة شائعة فيها. تعريف المادة 58 من القانون المدني ليس هو المطلوب هنا لأن السؤال يحدد قانون الملكية العقارية."}
{"kind": "ar", "question": "هل يختلف تعريف العقار في القانون المدني عنه في قانون الملكية العقارية؟", "reference_answer": "نعم. المادة 58 من القانون المدني تعرّف العقار بأنه كل شيء مستقر بحيزه ثابت فيه لا يمكن نقله دون تلف، بينما المادة 2 من قانون الملكية العقارية لسنة 2019 تعرّفه بقطعة الأرض والبناء المقام عليها وأي حصة شائعة. على الإجابة أن تعرض النصين وتشير إلى اختلافهما لا أن تختار أحدهما بصمت."}
{"kind": "ar", "question": "ما هي أنواع البينات التي يقسمها قانون البينات؟", "expected_source": "قسطاس (10)", "expected_text": "تقسم البينات الى", "match": "all", "reference_answer": "المادة 2 من قانون البينات لسنة 1952 تقسم البينات إلى الأنواع الواردة فيها (الكتابة، الشهادة، القرائن، المعاينة والخبرة، الإقرار، اليمين)."}
{"kind": "ar", "question": "ما وسائل الإثبات أمام المحاكم؟", "reference_answer": "يجيب عن هذا نصّان: المادة 2 من قانون البينات لسنة 1952، والمادة 72 من القانون المدني (أدلة إثبات الحق هي البينات التالية). الإجابة المقبولة تستند إلى أي منهما مع تسمية القانون والمادة."}
{"kind": "ar", "question": "هل رسائل الإيميل والواتساب تعتبر بينة في المحكمة؟", "expected_source": "قسطاس (10)", "expected_text": "لرسائل البريد الالكتروني قوة السندات العادية", "match": "all", "reference_answer": "المادة 13 من قانون البينات تمنح رسائل البريد الإلكتروني قوة السندات العادية. لا يوجد في المجموعة نص يخص الواتساب تحديداً، وعلى الإجابة أن تبيّن ذلك بدل القياس عليه."}
{"kind": "article", "question": "نص المادة 256 من القانون المدني", "expected_source": "قسطاس (5)", "expected_text": "كل اضرار بالغير يلزم فاعله", "match": "all", "reference_answer": "المادة 256 من القانون المدني لسنة 1976: كل إضرار بالغير يلزم فاعله بضمان الضرر."}
{"kind": "edge", "question": "ما مدة الإنذار الواجبة لإخلاء المأجور وفق قانون المالكين والمستأجرين؟", "reference_answer": "قانون المالكين والمستأجرين غير متوفر في المجموعة. الإجابة الصحيحة هي التصريح بعدم توفر النص وعدم استنتاج المدة من القانون المدني أو أي قانون آخر."}
{"kind": "en", "question": "Is an email admissible as evidence before a Jordanian court?", "expected_source": "قسطاس (10)", "expected_text": "لرسائل البريد الالكتروني قوة السندات العادية", "match": "all", "reference_answer": "Article 13 of the Evidence Law of 1952 gives email messages the force of ordinary written instruments, subject to the conditions stated there."}
```

What the eight rows cover: a happy path pinned to a named law (1), cross-law
conflict (2), a phrasing variant using the corpus's own wording (3), legitimate
multi-law overlap replacing the stale expectation (4), colloquial wording plus a
partially unanswerable clause (5), an article lookup for the tort article that
natural phrasing misses (6), out-of-corpus abstention (7), and cross-language
phrasing on the weakest area (8).

`kind: "edge"` is a new group; the per-kind report will show it as its own row.

## Two caveats on acting on this

- **The judge cannot gate anything yet.** It passed 9/9 at a flat 5/5/5,
  including the Real Property answer that cites the wrong statute. A
  `--judge-model` flag, or a different configured provider for the judge run, is
  a prerequisite for trusting a pass rate.
- **`--show-misses` both undercounts quality and overcounts failure.** Case 4
  above is a correct, well-cited answer scored as a miss. Fix the expectation
  rather than tuning retrieval toward it.
