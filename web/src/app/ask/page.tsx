"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MessageSquare } from "lucide-react";
import { fetchSources, type IndexedSource } from "@/lib/api";
import {
  filterSourcesForSection,
  getSectionImage,
  resolveSection,
} from "@/lib/laws";
import { AskWorkspace } from "@/components/AskWorkspace";

function AskPageInner() {
  const sp = useSearchParams();
  const q = sp.get("q") || "";
  const rawSection = sp.get("section") || "";
  const section = resolveSection(rawSection);
  const jurisdiction =
    sp.get("jurisdiction") ||
    sp.get("jur") ||
    (section ? (section.scope === "international" ? "international" : "jordan") : "");

  const [allSources, setAllSources] = useState<IndexedSource[]>([]);

  useEffect(() => {
    if (!section) return;
    fetchSources()
      .then(setAllSources)
      .catch(() => {});
  }, [section]);

  const fixedSource = useMemo(() => {
    if (!section) return "";
    const matched = filterSourcesForSection(section, allSources);
    return matched.length
      ? matched.map((item) => item.source).join(",")
      : section.keywords.join(",");
  }, [section, allSources]);

  const bannerSrc = section ? getSectionImage(section.slug) : "/images/ask-search.jpg";

  return (
    <div className="space-y-6">
      <section className="modern-card result-pop overflow-hidden rounded-3xl">
        <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[1.4fr_0.6fr]">
          <div className="p-6">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ad7b2c]/30 bg-[#f3e8cf]/70 px-3 py-1 text-[11px] font-bold text-[#7a5214]">
              <MessageSquare className="h-3.5 w-3.5 text-[#ad7b2c]" />
              {section ? `بحث متخصص · ${section.shortLabel}` : "البحث القانوني الشامل"}
            </span>
            <h1 className="mt-2.5 text-2xl font-bold text-[#0a2135]">
              {section
                ? `سؤال وبحث — قسم ${section.shortLabel}`
                : "سؤال وبحث شامل في القوانين"}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-[#5c6872]">
              ابحث عبر التشريعات الأردنية والاتفاقيات والمعاهدات الدولية مع
              استشهادات بالمادة والصفحة.
            </p>
          </div>
          <div className="relative h-36 w-full overflow-hidden bg-[#0a2135] sm:h-full">
            <img
              src={bannerSrc}
              alt="البحث القانوني"
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#0a2135]/20 to-transparent" />
          </div>
        </div>
      </section>

      <AskWorkspace
        key={`${section?.slug || "all"}-${q}-${jurisdiction}`}
        initialQuestion={q}
        initialJurisdiction={jurisdiction}
        lockJurisdiction={Boolean(section)}
        fixedSource={fixedSource}
        fixedSourceTitle={section ? `قسم ${section.shortLabel}` : ""}
        fixedExamples={section?.sampleQuestions}
      />
    </div>
  );
}

export default function AskPage() {
  return (
    <Suspense fallback={<div className="text-sm text-[#66727b]">جارٍ التحميل…</div>}>
      <AskPageInner />
    </Suspense>
  );
}
