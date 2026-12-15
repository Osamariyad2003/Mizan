"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  MessageSquarePlus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  fetchExamples,
  searchPassages,
  streamAsk,
  type SourceHit,
} from "@/lib/api";
import { CitationText, extractCitedNumbers } from "./CitationText";

interface Turn {
  role: "user" | "assistant";
  content: string;
}

const JURISDICTION_LABELS: Record<string, string> = {
  international: "دولي",
  jordan: "الأردن",
  general: "عام",
};

const TYPE_LABELS: Record<string, string> = {
  treaty: "معاهدة",
  charter: "ميثاق",
  statute: "نظام أساسي",
  model_law: "قانون نموذجي",
  declaration: "إعلان",
};

interface AskWorkspaceProps {
  initialQuestion?: string;
  initialJurisdiction?: string;
  lockJurisdiction?: boolean;
  fixedSource?: string;
  fixedSourceTitle?: string;
  fixedExamples?: string[];
}

export function AskWorkspace({
  initialQuestion = "",
  initialJurisdiction = "",
  lockJurisdiction = false,
  fixedSource = "",
  fixedSourceTitle = "",
  fixedExamples = [],
}: AskWorkspaceProps = {}) {
  const [question, setQuestion] = useState(initialQuestion);
  const [topK, setTopK] = useState(10);
  const [rerank, setRerank] = useState(true);
  const [jurisdiction, setJurisdiction] = useState(initialJurisdiction);
  const [instrumentType, setInstrumentType] = useState("");
  const [language, setLanguage] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [examples, setExamples] = useState<string[]>([]);

  const [busy, setBusy] = useState(false);
  const [modeLabel, setModeLabel] = useState("");
  const [status, setStatus] = useState<{
    text: string;
    tone: "idle" | "loading" | "success" | "error";
  }>({ text: "", tone: "idle" });
  const [validation, setValidation] = useState("");

  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<SourceHit[]>([]);
  const [history, setHistory] = useState<Turn[]>([]);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [flashedIdx, setFlashedIdx] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (fixedSource) return;
    fetchExamples(6)
      .then(setExamples)
      .catch(() => {});
  }, [fixedSource]);

  const cited = extractCitedNumbers(answer);

  function validate(): boolean {
    const q = question.trim();
    if (!q) {
      setValidation("اكتب سؤالاً أو عبارة بحث أولاً.");
      return false;
    }
    if (q.length < 3) {
      setValidation("اكتب ثلاثة أحرف على الأقل للحصول على نتائج أدق.");
      return false;
    }
    if (!Number.isInteger(topK) || topK < 1 || topK > 30) {
      setValidation("اختر عدداً للمقاطع بين 1 و30.");
      return false;
    }
    setValidation("");
    return true;
  }

  function buildPayload() {
    const q = question.trim();
    const isSingleLaw = Boolean(fixedSource && !fixedSource.includes(","));
    const effectiveJurisdiction = lockJurisdiction
      ? initialJurisdiction || null
      : isSingleLaw
        ? null
        : jurisdiction || null;
    return {
      question: q,
      query: q,
      top_k: topK,
      rerank,
      source: fixedSource || sourceFilter.trim() || null,
      jurisdiction: effectiveJurisdiction,
      instrument_type: lockJurisdiction || isSingleLaw ? null : instrumentType || null,
      language: lockJurisdiction || isSingleLaw ? null : language || null,
      history: history.slice(-8),
    };
  }

  function jumpToSource(n: number) {
    const el = document.getElementById(`ask-src-${n}`);
    if (!el) return;
    setExpanded((prev) => ({ ...prev, [n]: true }));
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlashedIdx(null);
    requestAnimationFrame(() => setFlashedIdx(n));
  }

  async function handleSearchOnly() {
    if (busy || !validate()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setBusy(true);
    setAnswer("");
    setExpanded({});
    setModeLabel("بحث مباشر (دون نموذج لغة)");
    setStatus({ text: "جارٍ البحث في النصوص المفهرسة…", tone: "loading" });
    const started = performance.now();

    try {
      const data = await searchPassages(buildPayload(), controller.signal);
      setSources(data.results);
      const ms = Math.round(performance.now() - started);
      setStatus({
        text: data.results.length
          ? `اكتمل البحث: ${data.results.length} مقاطع خلال ${ms} مللي ثانية.`
          : "لم نجد نتائج مطابقة. جرّب عبارة أخرى أو خفّف التصفية.",
        tone: data.results.length ? "success" : "idle",
      });
    } catch (err) {
      setStatus({
        text: err instanceof Error ? err.message : String(err),
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !validate()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const currentQ = question.trim();
    setBusy(true);
    setAnswer("");
    setSources([]);
    setExpanded({});
    setModeLabel("إجابة موثّقة");
    setStatus({
      text: "جارٍ استرجاع المواد والمعاهدات الأقرب إلى سؤالك…",
      tone: "loading",
    });
    const started = performance.now();

    let accumulated = "";
    let fetchedCount = 0;

    try {
      await streamAsk(
        buildPayload(),
        {
          onSources: (hits) => {
            fetchedCount = hits.length;
            setSources(hits);
            setStatus({
              text: "تم العثور على الأدلة. جارٍ صياغة الإجابة…",
              tone: "loading",
            });
          },
          onDelta: (delta) => {
            accumulated += delta;
            setAnswer(accumulated);
          },
        },
        controller.signal
      );

      const used = extractCitedNumbers(accumulated);
      const sec = ((performance.now() - started) / 1000).toFixed(1);
      if (accumulated.trim()) {
        setHistory((prev) =>
          [
            ...prev,
            { role: "user" as const, content: currentQ },
            { role: "assistant" as const, content: accumulated },
          ].slice(-8)
        );
      }
      setStatus({
        text: accumulated
          ? `اكتملت الإجابة خلال ${sec} ثانية، واستندت إلى ${used.length} من ${fetchedCount} مقاطع.`
          : "اكتمل الطلب دون نص للإجابة.",
        tone: accumulated ? "success" : "idle",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus({
        text: `${msg} يمكنك استخدام «ابحث فقط» للاطلاع على النصوص مباشرة.`,
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="modern-card rounded-3xl p-6">
        <form onSubmit={handleAsk} noValidate className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="ask-q" className="text-sm font-bold text-[#0a2135]">
              ما المسألة القانونية التي تبحث عنها؟
            </label>
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => setHistory([])}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d9d7cf] px-2.5 py-1 text-xs font-medium text-[#66727b] hover:border-[#ad7b2c] hover:text-[#0a2135]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                مسح سجل المحادثة ({history.length / 2})
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_auto_auto]">
            <input
              id="ask-q"
              dir="auto"
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (validation) setValidation("");
              }}
              readOnly={busy}
              maxLength={500}
              placeholder={
                lockJurisdiction && initialJurisdiction === "jordan"
                  ? "اكتب سؤالك في نصوص هذا القسم (التشريع الوطني فقط)…"
                  : lockJurisdiction && initialJurisdiction === "international"
                    ? "اكتب سؤالك في نصوص المعاهدات الدولية…"
                    : "مثال: كم عدد أيام الإجازة السنوية للعامل؟ أو What does Article 31 of the VCLT state?"
              }
              className="h-12 w-full rounded-xl border border-[#bfc5c7] bg-white px-4 text-sm text-[#17222b] outline-none transition focus:border-[#0a2135] focus:ring-2 focus:ring-[#ad7b2c]/25"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#0a2135] px-5 text-sm font-bold text-white transition hover:bg-[#123b59] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4 text-[#f3e8cf]" />
              اسأل ميزان
            </button>
            <button
              type="button"
              onClick={handleSearchOnly}
              disabled={busy}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#0a2135] bg-transparent px-4 text-sm font-bold text-[#0a2135] transition hover:bg-[#0a2135] hover:text-white disabled:opacity-50"
            >
              <Search className="h-4 w-4" />
              ابحث فقط
            </button>
          </div>

          {validation && (
            <p role="alert" className="text-xs font-medium text-[#a43c37]">
              {validation}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-[#eceae3] pt-3.5 text-xs text-[#66727b]">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={rerank}
                onChange={(e) => setRerank(e.target.checked)}
                className="h-4 w-4 accent-[#0a2135]"
              />
              تحسين الترتيب (Rerank)
            </label>

            {fixedSource && (
              <span
                dir="auto"
                className="rounded-full bg-[#f3e8cf] px-3 py-1 font-bold text-[#7a5214]"
              >
                البحث محصور في: {fixedSourceTitle || fixedSource}
              </span>
            )}

            {lockJurisdiction && initialJurisdiction && (
              <span
                className={`rounded-full px-3 py-1 font-bold ${
                  initialJurisdiction === "international"
                    ? "bg-[#0a2135] text-[#f3e8cf]"
                    : "bg-[#e8eef3] text-[#123b59]"
                }`}
              >
                {initialJurisdiction === "international"
                  ? "القانون الدولي فقط"
                  : "التشريع الوطني فقط"}
              </span>
            )}

            {!lockJurisdiction && (!fixedSource || fixedSource.includes(",")) && (
              <>
                <label className="inline-flex items-center gap-2">
                  النطاق
                  <select
                    value={jurisdiction}
                    onChange={(e) => setJurisdiction(e.target.value)}
                    className="rounded-lg border border-[#d9d7cf] bg-white px-2.5 py-1.5 text-[#17222b]"
                  >
                    <option value="">الكل (الأردن + الدولي)</option>
                    <option value="jordan">التشريع الأردني</option>
                    <option value="international">القانون الدولي</option>
                  </select>
                </label>

                <label className="inline-flex items-center gap-2">
                  نوع الوثيقة
                  <select
                    value={instrumentType}
                    onChange={(e) => setInstrumentType(e.target.value)}
                    className="rounded-lg border border-[#d9d7cf] bg-white px-2.5 py-1.5 text-[#17222b]"
                  >
                    <option value="">الكل</option>
                    <option value="treaty">معاهدات واتفاقيات</option>
                    <option value="charter">مواثيق</option>
                    <option value="statute">قوانين</option>
                    <option value="constitution">دستور</option>
                    <option value="regulation">أنظمة</option>
                    <option value="model_law">قوانين نموذجية</option>
                    <option value="declaration">إعلانات</option>
                  </select>
                </label>

                <label className="inline-flex items-center gap-2">
                  اللغة
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="rounded-lg border border-[#d9d7cf] bg-white px-2.5 py-1.5 text-[#17222b]"
                  >
                    <option value="">الكل</option>
                    <option value="ar">العربية</option>
                    <option value="en">English</option>
                  </select>
                </label>
              </>
            )}

            <label className="inline-flex items-center gap-2">
              عدد المقاطع
              <input
                type="number"
                min={1}
                max={30}
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="w-16 rounded-lg border border-[#d9d7cf] bg-white px-2 py-1 text-center text-[#17222b]"
              />
            </label>

            {!fixedSource && (
              <label className="inline-flex items-center gap-2">
                اسم الملف
                <input
                  type="text"
                  dir="auto"
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  placeholder="تصفية جزئية…"
                  className="w-36 rounded-lg border border-[#d9d7cf] bg-white px-2.5 py-1 text-[#17222b]"
                />
              </label>
            )}
          </div>
        </form>

        {(fixedExamples.length > 0 ? fixedExamples : examples).length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#66727b]">جرّب سؤالاً:</span>
            {(fixedExamples.length > 0 ? fixedExamples : examples).map((ex) => (
              <button
                key={ex}
                type="button"
                dir="auto"
                onClick={() => setQuestion(ex)}
                className="rounded-full border border-[#d9d7cf] bg-[#f5f3ed] px-3 py-1 text-xs text-[#123b59] transition hover:border-[#ad7b2c] hover:bg-[#f3e8cf]"
              >
                {ex}
              </button>
            ))}
          </div>
        )}
      </section>

      {status.text && (
        <div
          role="status"
          aria-live="polite"
          className={`flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-xs font-medium ${
            status.tone === "error"
              ? "border border-[#edc4c0] bg-[#f9e9e7] text-[#a43c37]"
              : status.tone === "success"
                ? "text-[#287451]"
                : "text-[#66727b]"
          }`}
        >
          {status.tone === "loading" && (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#cfd5d7] border-t-[#ad7b2c]" />
          )}
          <span>{status.text}</span>
        </div>
      )}

      {history.length > 2 && (
        <div className="rounded-xl border border-[#d9d7cf] bg-[#fffefa] px-4 py-3">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#0a2135]">
            <MessageSquarePlus className="h-3.5 w-3.5 text-[#ad7b2c]" />
            سياق الأسئلة السابقة ({Math.floor(history.length / 2)})
          </div>
          <div className="flex flex-wrap gap-2">
            {history
              .filter((t) => t.role === "user")
              .slice(0, -1)
              .map((t, i) => (
                <span
                  key={i}
                  dir="auto"
                  className="rounded-lg bg-[#f5f3ed] px-2.5 py-1 text-xs text-[#46525a]"
                >
                  {t.content}
                </span>
              ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.35fr_0.85fr]">
        <article className="modern-card overflow-hidden rounded-3xl">
          <header className="flex items-center justify-between border-b border-[#d9d7cf] px-5 py-4">
            <h2 className="text-lg font-bold text-[#0a2135]">الإجابة</h2>
            <span className="text-xs text-[#66727b]">{modeLabel}</span>
          </header>
          <div
            dir="auto"
            className="min-h-[220px] whitespace-pre-wrap px-6 py-6 text-base leading-8 text-[#17222b]"
          >
            {answer ? (
              <CitationText text={answer} onCiteClick={jumpToSource} />
            ) : (
              <span className="text-sm text-[#98a0a4]">
                ستظهر الإجابة الموثّقة هنا، مع أرقام استشهاد تفاعلية تنقلك إلى النص
                الأصلي.
              </span>
            )}
          </div>
        </article>

        <aside className="modern-card overflow-hidden rounded-3xl">
          <header className="flex items-center justify-between border-b border-[#d9d7cf] px-5 py-4">
            <h2 className="flex items-center gap-2 text-lg font-bold text-[#0a2135]">
              <BookOpen className="h-4 w-4 text-[#ad7b2c]" />
              الأدلة
            </h2>
            <span className="text-xs text-[#66727b]">
              {sources.length ? `${sources.length} مقاطع` : "لم يبدأ البحث"}
            </span>
          </header>

          <div className="max-h-[760px] divide-y divide-[#d9d7cf] overflow-y-auto">
            {sources.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-[#66727b]">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#d9d7cf] font-serif text-xl text-[#ad7b2c]">
                  §
                </div>
                <p className="font-bold text-[#0a2135]">ابدأ بسؤال قانوني</p>
                <p className="mt-1 text-xs">
                  ستظهر هنا المواد والمعاهدات الأقرب إلى سؤالك، مع بيان ترتيبها
                  ونطاقها القانوني.
                </p>
              </div>
            ) : (
              sources.map((hit, i) => {
                const n = i + 1;
                const isUsed = cited.includes(n);
                const isOpen = Boolean(expanded[n]);
                const scoreBits: string[] = [];
                if (hit.dense_score != null)
                  scoreBits.push(`semantic ${hit.dense_score.toFixed(2)}`);
                if (hit.lexical_score != null)
                  scoreBits.push(`keyword ${hit.lexical_score.toFixed(1)}`);
                if (hit.rerank_score != null)
                  scoreBits.push(`rerank ${hit.rerank_score.toFixed(2)}`);

                return (
                  <article
                    key={hit.chunk_id || n}
                    id={`ask-src-${n}`}
                    style={{ "--stagger-index": Math.min(i, 8) } as React.CSSProperties}
                    className={`stagger-card p-4 transition ${
                      isUsed
                        ? "border-r-4 border-r-[#ad7b2c] bg-[#fbf6e9]"
                        : ""
                    } ${flashedIdx === n ? "flash-card" : ""}`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0a2135] text-xs font-bold text-white">
                        {n}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          dir="auto"
                          className="text-sm font-bold text-[#0a2135] break-words"
                        >
                          {hit.location || hit.source}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {hit.jurisdiction && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                hit.jurisdiction === "international"
                                  ? "bg-[#f3e8cf] text-[#7a5214]"
                                  : "bg-[#e8eef3] text-[#123b59]"
                              }`}
                            >
                              {JURISDICTION_LABELS[hit.jurisdiction] ||
                                hit.jurisdiction}
                            </span>
                          )}
                          {hit.instrument_type && (
                            <span className="rounded-full bg-[#eef0f2] px-2 py-0.5 text-[10px] font-semibold text-[#46525a]">
                              {TYPE_LABELS[hit.instrument_type] ||
                                hit.instrument_type}
                            </span>
                          )}
                          {scoreBits.length > 0 && (
                            <span
                              dir="ltr"
                              className="text-[11px] text-[#66727b]"
                            >
                              {scoreBits.join(" · ")}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div dir="auto" className="mt-2.5 text-xs leading-6 text-[#46525a]">
                      {hit.text.length <= 240 ? (
                        <p>{hit.text}</p>
                      ) : (
                        <>
                          <p>
                            {hit.text.slice(0, 240)}
                            {!isOpen && "…"}
                          </p>
                          <div className="accordion-panel" data-open={isOpen}>
                            <div className="accordion-inner">
                              <p>{hit.text.slice(240)}</p>
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    {hit.text.length > 240 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpanded((prev) => ({ ...prev, [n]: !isOpen }))
                        }
                        className="mt-1.5 text-xs font-bold text-[#ad7b2c] transition-transform duration-150 hover:underline active:scale-95"
                      >
                        {isOpen ? "عرض أقل" : "عرض النص كاملاً"}
                      </button>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
