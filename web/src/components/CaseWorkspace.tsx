"use client";

import React, { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Scale, ShieldAlert } from "lucide-react";
import {
  streamCase,
  type CaseAnalysis,
  type CaseIntakeEvent,
} from "@/lib/api";
import { CitationText } from "./CitationText";

const SAMPLE_CASES = [
  {
    label: "قضية عمالية (أردني)",
    framework: "jordan",
    text: "عملت في شركة سنتين بعقد غير محدد المدة، وأُنهيت خدمتي فجأة دون إنذار مسبق، ولم يُدفع لي راتب آخر شهرين ولا بدل الإجازات السنوية غير المستعملة، كما تعرضت لإصابة أثناء العمل.",
  },
  {
    label: "قضية أحوال شخصية وطلاق (أردني)",
    framework: "jordan",
    text: "تزوجت قبل خمس سنوات ولدي طفلان، وقد نشب خلاف وشقاق مستمر مع الزوج ورفض الإنفاق، وأرغب في رفع دعوى تفريق للشقاق والنزاع والمطالبة بالنفقة والحضانة.",
  },
];

interface CaseWorkspaceProps {
  initialFramework?: string;
}

export function CaseWorkspace({
  initialFramework = "jordan",
}: CaseWorkspaceProps = {}) {
  const [narrative, setNarrative] = useState("");
  const [framework, setFramework] = useState(initialFramework);
  const [busy, setBusy] = useState(false);
  const [validation, setValidation] = useState("");
  const [status, setStatus] = useState<{
    text: string;
    tone: "idle" | "loading" | "success" | "error";
  }>({ text: "", tone: "idle" });

  const [intake, setIntake] = useState<CaseIntakeEvent | null>(null);
  const [analysis, setAnalysis] = useState<CaseAnalysis | null>(null);
  const [openSrc, setOpenSrc] = useState<Record<string, boolean>>({});
  const [flashedSrc, setFlashedSrc] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function jumpToCaseSource(issueIdx: number, n: number) {
    const key = `${issueIdx}-${n}`;
    setOpenSrc((prev) => ({ ...prev, [key]: true }));
    const el = document.getElementById(`case-src-${key}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlashedSrc(null);
    requestAnimationFrame(() => setFlashedSrc(key));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const text = narrative.trim();
    if (!text) {
      setValidation("اكتب تفاصيل القضية أولاً.");
      return;
    }
    if (text.length < 20) {
      setValidation("اكتب عشرين حرفاً على الأقل حتى يمكن تمييز المسائل.");
      return;
    }
    setValidation("");

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setBusy(true);
    setIntake(null);
    setAnalysis(null);
    setOpenSrc({});
    setStatus({
      text: "جارٍ قراءة الوقائع وتمييز المسائل القانونية…",
      tone: "loading",
    });

    const started = performance.now();
    let totalIssues = 0;

    try {
      await streamCase(
        text,
        framework,
        {
          onIntake: (data) => {
            totalIssues = data.issues.length;
            setIntake(data);
            setStatus({
              text: `تم تمييز ${totalIssues} مسألة. جارٍ استرجاع النصوص وتحليل كل مسألة…`,
              tone: "loading",
            });
          },
          onFinding: (p) => {
            setStatus({
              text: `المسألة ${p.n} من ${p.total}: ${
                p.insufficient ? "لا أساس مفهرس" : "مُسندة بنص"
              }…`,
              tone: "loading",
            });
          },
          onAnalysis: (data) => {
            setAnalysis(data);
          },
        },
        controller.signal
      );

      const sec = ((performance.now() - started) / 1000).toFixed(1);
      setStatus({
        text: `اكتمل تحليل القضية خلال ${sec} ثانية (${totalIssues} مسألة).`,
        tone: "success",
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

  return (
    <div className="space-y-6">
      <section className="modern-card rounded-3xl p-6">
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="case-narrative"
              className="text-sm font-bold text-[#0a2135]"
            >
              اشرح قضيتك بكلماتك، كما تحكيها لمحام
            </label>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_CASES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setNarrative(sample.text);
                    setFramework(sample.framework);
                    setValidation("");
                  }}
                  className="rounded-full border border-[#d9d7cf] bg-[#f5f3ed] px-3 py-1 text-xs text-[#123b59] hover:border-[#ad7b2c] hover:bg-[#f3e8cf]"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          <textarea
            id="case-narrative"
            dir="auto"
            rows={5}
            maxLength={6000}
            readOnly={busy}
            value={narrative}
            onChange={(e) => {
              setNarrative(e.target.value);
              if (validation) setValidation("");
            }}
            placeholder="اشرح الوقائع والتواريخ والمبالغ والدول أو الجهات المعنية…"
            className="w-full rounded-xl border border-[#bfc5c7] bg-white p-4 text-sm leading-7 text-[#17222b] outline-none focus:border-[#0a2135] focus:ring-2 focus:ring-[#ad7b2c]/25"
          />

          {validation && (
            <p role="alert" className="text-xs font-medium text-[#a43c37]">
              {validation}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eceae3] pt-3.5">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0a2135] px-5 text-sm font-bold text-white transition hover:bg-[#123b59] disabled:opacity-50"
              >
                <Scale className="h-4 w-4 text-[#f3e8cf]" />
                حلّل القضية
              </button>

              <label className="inline-flex items-center gap-2 text-xs text-[#66727b]">
                نطاق التحليل
                <select
                  value={framework}
                  onChange={(e) => setFramework(e.target.value)}
                  className="rounded-lg border border-[#d9d7cf] bg-white px-2.5 py-1.5 text-[#17222b]"
                >
                  <option value="jordan">القضايا العادية (التشريع الأردني)</option>
                  <option value="international">القانون الدولي فقط</option>
                  <option value="comparative">مقارن (وطني + دولي)</option>
                  <option value="auto">تلقائي</option>
                </select>
              </label>
            </div>

            <span className="text-xs text-[#66727b]">
              يُقسَّم النص إلى مسائل مستقلة ويُذكر ما ينقص وما ليس مفهرساً.
            </span>
          </div>
        </form>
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

      {intake && (
        <section className="modern-card rounded-3xl p-6">
          <h2 className="text-base font-bold text-[#0a2135]">
            المجال الرئيسي: {intake.domain_label}
          </h2>
          {intake.summary && (
            <p dir="auto" className="mt-1.5 text-sm text-[#46525a]">
              {intake.summary}
            </p>
          )}
          {intake.issues.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {intake.issues.map((q, i) => (
                <span
                  key={i}
                  dir="auto"
                  className="rounded-full border border-[#d9d7cf] bg-[#f5f3ed] px-3 py-1 text-xs text-[#123b59]"
                >
                  {i + 1}. {q}
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {analysis && (
        <div className="space-y-5">
          {analysis.findings.map((finding, idx) => (
            <article
              key={idx}
              className={`modern-card rounded-3xl p-6 ${
                finding.insufficient
                  ? "border-r-4 border-r-[#ad7b2c]"
                  : "border-r-4 border-r-[#0a2135]"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h3 dir="auto" className="text-base font-bold text-[#0a2135]">
                  {idx + 1}. {finding.question}
                </h3>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                    finding.insufficient
                      ? "bg-[#f3e8cf] text-[#8a5d16]"
                      : "bg-[#e4f1ea] text-[#287451]"
                  }`}
                >
                  {finding.insufficient ? (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5" />
                      لا أساس في النصوص المفهرسة
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      مُسند إلى نص
                    </>
                  )}
                </span>
              </div>

              <div
                dir="auto"
                className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#17222b]"
              >
                {finding.error ? (
                  <span className="text-[#a43c37]">{finding.error}</span>
                ) : (
                  <CitationText
                    text={finding.analysis || "لا تحليل."}
                    onCiteClick={(n) => jumpToCaseSource(idx, n)}
                  />
                )}
              </div>

              <div className="mt-3 space-y-1 text-xs text-[#66727b]">
                {finding.articles.length > 0 && (
                  <div dir="auto">
                    <strong className="text-[#123b59]">المواد / النصوص: </strong>
                    {finding.articles.join(" · ")}
                  </div>
                )}
                {finding.deadline && (
                  <div dir="auto">
                    <strong className="text-[#123b59]">المدة القانونية: </strong>
                    {finding.deadline}
                  </div>
                )}
                {finding.evidence_needed.length > 0 && (
                  <div dir="auto">
                    <strong className="text-[#123b59]">ما يلزم إثباته: </strong>
                    {finding.evidence_needed.join(" · ")}
                  </div>
                )}
                <div>
                  <strong className="text-[#123b59]">نطاق البحث: </strong>
                  {finding.filtered
                    ? `${finding.domain_label} فقط`
                    : "كل المجموعة"}
                </div>
              </div>

              {finding.sources.length > 0 && (
                <div className="mt-4 space-y-2 border-t border-[#eceae3] pt-3">
                  {finding.sources.map((src) => {
                    const key = `${idx}-${src.n}`;
                    const open = Boolean(openSrc[key]);
                    return (
                      <div
                        key={src.n}
                        id={`case-src-${key}`}
                        onClick={() =>
                          setOpenSrc((prev) => ({ ...prev, [key]: !open }))
                        }
                        className={`flex cursor-pointer gap-2.5 rounded-xl border border-[#d9d7cf] bg-[#f5f3ed] p-3 ${
                          flashedSrc === key ? "flash-card" : ""
                        }`}
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#0a2135] text-xs font-bold text-white">
                          {src.n}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div
                            dir="auto"
                            className="text-xs font-bold text-[#123b59]"
                          >
                            {src.location || src.source}
                          </div>
                          <p
                            dir="auto"
                            className={`mt-1 text-xs leading-6 text-[#17222b] ${
                              open ? "" : "line-clamp-3"
                            }`}
                          >
                            {src.text}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          ))}

          {analysis.position && (
            <section className="rounded-2xl bg-[#0a2135] p-6 text-white shadow-sm">
              <h2 className="mb-2 text-lg font-bold text-[#f3e8cf]">الموقف</h2>
              <p dir="auto" className="text-sm leading-8 text-white/95">
                {analysis.position}
              </p>
            </section>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {analysis.missing_facts.length > 0 && (
              <div className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-4">
                <h3 className="mb-2 text-sm font-bold text-[#0a2135]">
                  وقائع ينقص إثباتها
                </h3>
                <ul className="list-disc space-y-1 ps-5 text-xs leading-6 text-[#17222b]">
                  {analysis.missing_facts.map((item, i) => (
                    <li key={i} dir="auto">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {analysis.documents.length > 0 && (
              <div className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-4">
                <h3 className="mb-2 text-sm font-bold text-[#0a2135]">
                  مستندات يُستحسن جمعها
                </h3>
                <ul className="list-disc space-y-1 ps-5 text-xs leading-6 text-[#17222b]">
                  {analysis.documents.map((item, i) => (
                    <li key={i} dir="auto">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {analysis.laws_not_indexed.length > 0 && (
              <div className="rounded-2xl border border-[#edc4c0] bg-[#f9e9e7] p-4">
                <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[#a43c37]">
                  <ShieldAlert className="h-4 w-4" />
                  نصوص تمسّ القضية وغير مفهرسة
                </h3>
                <ul className="list-disc space-y-1 ps-5 text-xs leading-6 text-[#17222b]">
                  {analysis.laws_not_indexed.map((item, i) => (
                    <li key={i} dir="auto">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
