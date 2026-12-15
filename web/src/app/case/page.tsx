"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Scale } from "lucide-react";
import { getSectionImage, resolveSection } from "@/lib/laws";
import { CaseWorkspace } from "@/components/CaseWorkspace";

function CasePageInner() {
  const sp = useSearchParams();
  const rawSection = sp.get("section") || "";
  const section = resolveSection(rawSection);
  const framework = sp.get("framework") || section?.defaultFramework || "jordan";
  const bannerSrc = section
    ? getSectionImage(section.slug)
    : "/images/case-analysis.jpg";

  return (
    <div className="space-y-6">
      <section className="modern-card result-pop overflow-hidden rounded-3xl">
        <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[1.4fr_0.6fr]">
          <div className="flex flex-wrap items-center justify-between gap-3 p-6">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ad7b2c]/30 bg-[#f3e8cf]/70 px-3 py-1 text-[11px] font-bold text-[#7a5214]">
                <Scale className="h-3.5 w-3.5 text-[#ad7b2c]" />
                {section ? `تحليل قضية · ${section.shortLabel}` : "منظومة تحليل الوقائع"}
              </span>
              <h1 className="mt-2.5 text-2xl font-bold text-[#0a2135]">
                تحليل قضية{section ? ` — ${section.shortLabel}` : ""}
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5c6872]">
                تحليل الوقائع متعددة المسائل عبر التشريعات الوطنية والاتفاقيات
                الدولية مع بيان ما ينقص وما ليس مفهرساً.
              </p>
            </div>

            {section && (
              <Link
                href={`/${section.slug}`}
                className="rounded-full border border-[#ad7b2c]/35 bg-[#f3e8cf] px-3.5 py-1.5 text-xs font-bold text-[#0a2135] transition hover:bg-[#ad7b2c] hover:text-white"
              >
                العودة إلى قسم {section.shortLabel}
              </Link>
            )}
          </div>
          <div className="relative h-36 w-full overflow-hidden bg-[#0a2135] sm:h-full">
            <img
              src={bannerSrc}
              alt="تحليل قضية قانونية"
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#0a2135]/20 to-transparent" />
          </div>
        </div>
      </section>

      <CaseWorkspace
        key={`${section?.slug || "all"}-${framework}`}
        initialFramework={framework}
      />
    </div>
  );
}

export default function CasePage() {
  return (
    <Suspense fallback={<div className="text-sm text-[#66727b]">جارٍ التحميل…</div>}>
      <CasePageInner />
    </Suspense>
  );
}
