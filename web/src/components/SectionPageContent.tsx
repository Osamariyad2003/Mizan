"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Scale } from "lucide-react";
import { fetchSources, type IndexedSource } from "@/lib/api";
import {
  filterSourcesForSection,
  getSectionImage,
  resolveSection,
} from "@/lib/laws";
import { AskWorkspace } from "@/components/AskWorkspace";
import { SectionIcon, getSectionIconBadgeClass } from "@/components/SectionIcon";

function SectionPageInner({ slug }: { slug: string }) {
  const sp = useSearchParams();
  const initialQ = sp.get("q") || "";
  const explicitJur = sp.get("jur") || sp.get("jurisdiction") || "";

  const section = resolveSection(slug);
  const [allSources, setAllSources] = useState<IndexedSource[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchSources()
      .then(setAllSources)
      .catch((err) =>
        setError(err instanceof Error ? err.message : String(err))
      );
  }, []);

  const scopedSourceList = useMemo(() => {
    if (!section) return "";
    return filterSourcesForSection(section, allSources)
      .map((item) => item.source)
      .join(",");
  }, [section, allSources]);

  const effectiveJurisdiction =
    explicitJur ||
    (section?.scope === "international" ? "international" : "jordan");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#66727b]">
          <Link href="/" className="transition-colors hover:text-[#0a2135]">
            الصفحة العامة
          </Link>
          <span>/</span>
          <Link
            href="/sections"
            className="transition-colors hover:text-[#0a2135]"
          >
            الأقسام التخصصية
          </Link>
          {section && (
            <>
              <span>/</span>
              <span className="font-bold text-[#0a2135]">
                {section.scope === "international" ? "القانون الدولي: " : "قسم "}
                {section.shortLabel}
              </span>
            </>
          )}
        </div>

        {section && (
          <Link
            href={`/case?section=${encodeURIComponent(section.slug)}&framework=${encodeURIComponent(section.defaultFramework)}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#d9d7cf] bg-[#fffefa] px-3.5 py-1.5 text-xs font-bold text-[#123b59] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#ad7b2c] hover:text-[#7a5214]"
          >
            <Scale className="h-3.5 w-3.5 text-[#ad7b2c]" />
            تحليل قضية مرتبطة
          </Link>
        )}
      </div>

      {error && (
        <div className="rounded-2xl border border-[#edc4c0] bg-[#f9e9e7] p-4 text-sm text-[#a43c37]">
          {error}
        </div>
      )}

      {!section ? (
        <div className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-8 text-center">
          <p className="text-base font-bold text-[#0a2135]">
            لم يُعثر على القسم المطلوب.
          </p>
          <Link
            href="/sections"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0a2135] px-4 py-2 text-xs font-bold text-white"
          >
            <ArrowRight className="h-4 w-4" />
            العودة إلى كل الأقسام
          </Link>
        </div>
      ) : (
        <>
          <section className="modern-card result-pop overflow-hidden rounded-3xl">
            <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[1.25fr_0.75fr]">
              <div className="p-6">
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-xl border ${getSectionIconBadgeClass(section.slug)}`}
                  >
                    <SectionIcon slug={section.slug} className="h-5 w-5" />
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#0a2135] px-3 py-1 text-xs font-bold text-white">
                      {section.shortLabel}
                    </span>
                    <span className="rounded-full bg-[#f3e8cf] px-3 py-1 text-xs font-bold text-[#7a5214]">
                      {section.badgeText}
                    </span>
                  </div>
                </div>
                <h1 className="mt-3 text-2xl font-bold text-[#0a2135]">
                  {section.title}
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-[#35434c]">
                  {section.description}
                </p>
              </div>

              <div className="relative aspect-[16/9] h-full min-h-[170px] w-full overflow-hidden bg-[#0a2135]">
                <img
                  src={getSectionImage(section.slug)}
                  alt={section.title}
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0a2135]/40 via-transparent to-transparent" />
              </div>
            </div>
          </section>

          <AskWorkspace
            key={`${section.slug}-${initialQ}-${effectiveJurisdiction}`}
            initialQuestion={initialQ}
            initialJurisdiction={effectiveJurisdiction}
            lockJurisdiction
            fixedSource={scopedSourceList || section.keywords.join(",")}
            fixedSourceTitle={
              section.scope === "international"
                ? `القانون الدولي — ${section.shortLabel}`
                : `قسم ${section.shortLabel}`
            }
            fixedExamples={section.sampleQuestions}
          />
        </>
      )}
    </div>
  );
}

export function SectionPageContent({ slug }: { slug: string }) {
  return (
    <Suspense fallback={<div className="text-sm text-[#66727b]">جارٍ التحميل…</div>}>
      <SectionPageInner slug={slug} />
    </Suspense>
  );
}
