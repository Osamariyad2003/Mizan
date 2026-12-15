"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, FolderKanban, Globe, Search } from "lucide-react";
import {
  INTERNATIONAL_SECTIONS,
  NATIONAL_SECTIONS,
  THEMATIC_SECTIONS,
  findMatchingSections,
  getSectionImage,
  type ThematicSection,
} from "@/lib/laws";
import { SectionIcon, getSectionIconBadgeClass } from "@/components/SectionIcon";

function SectionCardGrid({
  items,
  isInternational = false,
}: {
  items: ThematicSection[];
  isInternational?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
      {items.map((sec, idx) => (
        <Link
          key={sec.slug}
          href={`/${sec.slug}`}
          style={{ "--stagger-index": idx } as React.CSSProperties}
          className="modern-card topic-card stagger-card group flex flex-col justify-between overflow-hidden rounded-2xl"
        >
          <div>
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#0a2135]">
              <img
                src={getSectionImage(sec.slug)}
                alt={sec.title}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a2135]/85 via-[#0a2135]/20 to-transparent" />
              <div className="absolute right-3 bottom-3 left-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg border shadow-sm transition-transform duration-200 group-hover:scale-110 ${getSectionIconBadgeClass(sec.slug)}`}
                  >
                    <SectionIcon slug={sec.slug} className="h-3.5 w-3.5" />
                  </span>
                  <span
                    className={`rounded-full px-3 py-0.5 text-xs font-bold text-white backdrop-blur ${
                      isInternational ? "bg-[#ad7b2c]" : "bg-[#0a2135]/90"
                    }`}
                  >
                    {sec.shortLabel}
                  </span>
                </div>
                <span className="rounded-full bg-[#f3e8cf]/95 px-2.5 py-0.5 text-[10px] font-bold text-[#7a5214]">
                  {sec.badgeText}
                </span>
              </div>
            </div>

            <div className="p-5 pb-3">
              <h2 className="text-lg font-bold text-[#0a2135] transition-colors group-hover:text-[#7a5214]">
                {sec.title}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#4a5760]">
                {sec.description}
              </p>
            </div>
          </div>

          <div className="mx-5 flex items-center justify-between border-t border-[#eceae3] py-3 text-xs font-bold text-[#123b59] group-hover:text-[#ad7b2c]">
            <span>فتح قسم {sec.shortLabel}</span>
            <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-1.5" />
          </div>
        </Link>
      ))}
    </div>
  );
}

export default function SectionsIndexPage() {
  const router = useRouter();
  const [filter, setFilter] = useState("");
  const visibleNational = findMatchingSections(filter, NATIONAL_SECTIONS);
  const visibleIntl = findMatchingSections(filter, INTERNATIONAL_SECTIONS);
  const visibleAll = [...visibleNational, ...visibleIntl];

  function handleQuickJump(e: React.FormEvent) {
    e.preventDefault();
    if (visibleAll.length > 0) {
      router.push(`/${visibleAll[0].slug}`);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-2 text-xs text-[#66727b]">
        <Link href="/" className="transition-colors hover:text-[#0a2135]">
          الصفحة العامة
        </Link>
        <span>/</span>
        <span className="font-bold text-[#0a2135]">
          الأقسام التخصصية ({THEMATIC_SECTIONS.length})
        </span>
      </div>

      <section className="modern-card result-pop rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-[#0a2135]">
              <FolderKanban className="h-6 w-6 text-[#ad7b2c]" />
              الأقسام القانونية التخصصية ({THEMATIC_SECTIONS.length})
            </h1>
            <p className="mt-1.5 text-sm text-[#4a5760]">
              التشريعات الوطنية الأردنية مفصولة عن شريط القانون الدولي والمعاهدات
              أعلاه وفي المجموعات أدناه.
            </p>
          </div>

          <form onSubmit={handleQuickJump} className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#66727b]" />
            <input
              type="text"
              dir="auto"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="تصفية سريعة: بيئة، طلاق، IP، دولي…"
              className="h-10 w-full rounded-xl border border-[#bfc5c7] bg-white pr-9 pl-3 text-xs text-[#17222b] outline-none transition focus:border-[#0a2135] focus:ring-2 focus:ring-[#ad7b2c]/25"
            />
          </form>
        </div>
      </section>

      {visibleAll.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#bfc5c7] bg-[#fffefa] p-8 text-center text-sm text-[#66727b]">
          لا يوجد قسم يطابق «{filter}». جرّب عبارة أخرى أو{" "}
          <Link
            href={`/ask?q=${encodeURIComponent(filter)}`}
            className="font-bold text-[#ad7b2c] underline"
          >
            ابحث في البحث الموحّد
          </Link>
          .
        </div>
      ) : (
        <>
          {visibleNational.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-xl font-bold text-[#0a2135]">
                أقسام التشريع الوطني الأردني ({visibleNational.length})
              </h2>
              <SectionCardGrid items={visibleNational} />
            </section>
          )}

          {visibleIntl.length > 0 && (
            <section className="space-y-4 rounded-3xl border border-[#ad7b2c]/35 bg-gradient-to-br from-[#0a2135]/[0.03] via-[#f3e8cf]/45 to-[#0a2135]/[0.04] p-6 shadow-sm">
              <h2 className="flex items-center gap-2 text-xl font-bold text-[#0a2135]">
                <Globe className="h-5 w-5 text-[#ad7b2c]" />
                شريط القانون الدولي والمعاهدات ({visibleIntl.length})
              </h2>
              <SectionCardGrid items={visibleIntl} isInternational />
            </section>
          )}
        </>
      )}
    </div>
  );
}
