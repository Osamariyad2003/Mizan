"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BookMarked, Globe, Landmark } from "lucide-react";
import { fetchSources, type IndexedSource } from "@/lib/api";
import { TYPE_LABELS, groupBySection } from "@/lib/laws";

function LawsDirectoryInner() {
  const searchParams = useSearchParams();
  const initialJur = searchParams.get("jurisdiction") || "";

  const [sources, setSources] = useState<IndexedSource[]>([]);
  const [jur, setJur] = useState(initialJur);
  const [typeFilter, setTypeFilter] = useState("");
  const [lang, setLang] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetchSources()
      .then(setSources)
      .catch((err) =>
        setError(err instanceof Error ? err.message : String(err))
      );
  }, []);

  const filtered = sources.filter((item) => {
    if (jur && item.jurisdiction !== jur) return false;
    if (typeFilter && item.instrument_type !== typeFilter) return false;
    if (lang && item.language !== lang) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        (item.title || "").toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const sections = groupBySection(filtered);

  return (
    <div className="space-y-7">
      <section className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-[#0a2135]">
              <BookMarked className="h-5 w-5 text-[#ad7b2c]" />
              أقسام القوانين والمعاهدات
            </h1>
            <p className="mt-1 text-xs text-[#66727b]">
              اختر أي قانون أو معاهدة للدخول إلى قسمه المستقل وتصفّح مواده والبحث
              فيها مباشرة.
            </p>
          </div>
          <span className="rounded-full bg-[#f5f3ed] px-3 py-1 text-xs font-bold text-[#0a2135]">
            {filtered.length.toLocaleString("ar-JO")} وثيقة مطابقة
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#eceae3] pt-4 text-xs">
          <input
            type="text"
            dir="auto"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم القانون أو المعاهدة…"
            className="w-64 rounded-lg border border-[#bfc5c7] bg-white px-3 py-2 text-[#17222b]"
          />

          <select
            value={jur}
            onChange={(e) => setJur(e.target.value)}
            className="rounded-lg border border-[#d9d7cf] bg-white px-3 py-2 text-[#17222b]"
          >
            <option value="">كل النطاقات</option>
            <option value="jordan">التشريع الأردني</option>
            <option value="international">القانون الدولي</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-[#d9d7cf] bg-white px-3 py-2 text-[#17222b]"
          >
            <option value="">كل الأنواع</option>
            <option value="statute">قانون / نظام أساسي</option>
            <option value="constitution">دستور</option>
            <option value="regulation">نظام</option>
            <option value="treaty">معاهدة دولية</option>
            <option value="charter">ميثاق دولي</option>
            <option value="model_law">قانون نموذجي</option>
            <option value="declaration">إعلان دولي</option>
          </select>

          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="rounded-lg border border-[#d9d7cf] bg-white px-3 py-2 text-[#17222b]"
          >
            <option value="">كل اللغات</option>
            <option value="ar">العربية</option>
            <option value="en">English</option>
          </select>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-[#edc4c0] bg-[#f9e9e7] p-4 text-sm text-[#a43c37]">
          تعذر تحميل القوانين: {error}
        </div>
      )}

      {sections.length === 0 && !error && (
        <div className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-8 text-center text-sm text-[#66727b]">
          لا توجد قوانين تطابق التصفية الحالية.
        </div>
      )}

      {sections
        .filter((s) => s.items.length > 0)
        .map((section) => (
          <section key={section.slug} className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d9d7cf] pb-2">
              <div className="flex items-center gap-2">
                {section.slug === "international" ? (
                  <Globe className="h-4 w-4 text-[#ad7b2c]" />
                ) : (
                  <Landmark className="h-4 w-4 text-[#123b59]" />
                )}
                <Link
                  href={`/sections/${section.slug}`}
                  className="text-lg font-bold text-[#0a2135] hover:text-[#7a5214]"
                >
                  {section.title}
                </Link>
                <span className="text-xs text-[#66727b]">— {section.subtitle}</span>
              </div>
              <Link
                href={`/sections/${section.slug}`}
                className="text-xs font-bold text-[#123b59] hover:text-[#ad7b2c]"
              >
                فتح قسم {section.shortLabel} ←
              </Link>
            </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {section.items.map((law) => {
              const href = `/laws/${law.doc_id || encodeURIComponent(law.source)}`;
              const isIntl = law.jurisdiction === "international";
              return (
                <Link
                  key={law.source}
                  href={href}
                  className="group flex flex-col justify-between rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-4 transition hover:border-[#ad7b2c] hover:bg-[#fbf6e9]/50"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          isIntl
                            ? "bg-[#f3e8cf] text-[#7a5214]"
                            : "bg-[#e8eef3] text-[#123b59]"
                        }`}
                      >
                        {isIntl ? "دولي" : "الأردن"}
                      </span>
                      <span className="text-[11px] font-bold text-[#66727b]">
                        {(law.chunks ?? 0).toLocaleString("ar-JO")} مقطع
                      </span>
                    </div>
                    <h3
                      dir="auto"
                      className="mt-2.5 text-sm font-bold leading-6 text-[#0a2135]"
                    >
                      {law.title || law.source}
                    </h3>
                    <div
                      dir="ltr"
                      className="mt-1 truncate text-[11px] text-[#66727b]"
                    >
                      {law.source}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-[#eceae3] pt-2.5 text-[11px] text-[#66727b]">
                    <span>
                      {TYPE_LABELS[law.instrument_type || ""] ||
                        law.instrument_type ||
                        law.format}
                    </span>
                    <span className="font-bold text-[#ad7b2c]">
                      دخول للقسم ←
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

export default function LawsDirectoryPage() {
  return (
    <Suspense fallback={<div className="text-sm text-[#66727b]">جارٍ التحميل…</div>}>
      <LawsDirectoryInner />
    </Suspense>
  );
}
