"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  FolderKanban,
  Globe,
  MessageSquare,
  Scale,
  Search,
} from "lucide-react";
import {
  INTERNATIONAL_SECTIONS,
  NATIONAL_SECTIONS,
  THEMATIC_SECTIONS,
  findMatchingSections,
  getImageCredit,
  getSectionImage,
} from "@/lib/laws";
import { SectionIcon, getSectionIconBadgeClass } from "@/components/SectionIcon";
import { MizanLogo } from "@/components/MizanLogo";

export default function HomePage() {
  const router = useRouter();
  const [topicQuery, setTopicQuery] = useState("");
  const matchedNational = findMatchingSections(topicQuery, NATIONAL_SECTIONS);
  const matchedInternational = findMatchingSections(
    topicQuery,
    INTERNATIONAL_SECTIONS,
  );
  const allMatched = findMatchingSections(topicQuery, THEMATIC_SECTIONS);

  function handleQuickRoute(e: React.FormEvent) {
    e.preventDefault();
    if (allMatched.length > 0) {
      router.push(`/${allMatched[0].slug}`);
    } else if (topicQuery.trim()) {
      router.push(`/ask?q=${encodeURIComponent(topicQuery.trim())}`);
    }
  }

  return (
    <div className="space-y-10">
      {/* General Overview Hero */}
      <section className="result-pop relative overflow-hidden rounded-3xl border border-[#ad7b2c]/35 bg-gradient-to-br from-[#0a2135] via-[#123b59] to-[#071828] p-6 text-white shadow-[0_20px_50px_-24px_rgba(10,33,53,0.45)] sm:p-8">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.2fr_0.9fr]">
          <div className="relative z-10">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#ad7b2c]/45 bg-[#0a2135]/60 px-3.5 py-1 text-xs font-bold text-[#f3e8cf] backdrop-blur-sm">
              <MizanLogo className="h-[18px] w-[18px]" />
              <span>الصفحة العامة</span>
              <span>·</span>
              <span>التشريعات الوطنية والقانون الدولي</span>
            </div>
            <h1 className="mt-4 font-serif text-3xl font-bold leading-snug sm:text-4xl">
              منظومة البحث والتحليل القانوني حسب التخصص
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#dce4e9]">
              اختر المجال القانوني الوطني المناسب لقضيتك — الصحة، الطلاق، العمل،
              التجارة، الرياضة، البيانات، البنوك، البيئة، السير، المدني، الجنائي،
              أو الدستور — مع مسار منفصل ومستقل لقوانين ومعاهدات القانون الدولي.
            </p>

            <form
              onSubmit={handleQuickRoute}
              className="mt-5 flex max-w-xl flex-wrap gap-2"
            >
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#b8c4cc]" />
                <input
                  type="text"
                  dir="auto"
                  value={topicQuery}
                  onChange={(e) => setTopicQuery(e.target.value)}
                  placeholder="انتقل سريعاً لقسم (مثال: صحة، طلاق، تجارة، بيئة، ip)…"
                  className="h-11 w-full rounded-xl border border-white/25 bg-white/10 pr-10 pl-3 text-sm text-white placeholder-[#b8c4cc] outline-none transition focus:border-[#ad7b2c] focus:bg-white/15"
                />
              </div>
              <button
                type="submit"
                className="h-11 rounded-xl bg-[#ad7b2c] px-5 text-sm font-bold text-white transition-all duration-200 hover:bg-[#966821] active:scale-95"
              >
                انتقال
              </button>
            </form>

            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href="/sections"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/20 active:scale-95"
              >
                <FolderKanban className="h-4 w-4" />
                كل الأقسام ({THEMATIC_SECTIONS.length})
              </Link>
              <Link
                href="/ask"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/20 active:scale-95"
              >
                <MessageSquare className="h-4 w-4" />
                البحث الموحّد
              </Link>
              <Link
                href="/case"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/20 active:scale-95"
              >
                <Scale className="h-4 w-4" />
                تحليل قضية
              </Link>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-[#ad7b2c]/40 bg-[#071828] shadow-xl">
            <div className="aspect-[16/10] w-full overflow-hidden">
              <img
                src="/images/hero-justice.jpg"
                alt="ميزان العدالة والتشريعات"
                className="h-full w-full object-cover transition-transform duration-700 hover:scale-105"
              />
            </div>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a2135]/75 via-transparent to-transparent" />
            <div className="pointer-events-none absolute right-4 bottom-3 left-4 flex items-center justify-between text-xs text-[#f3e8cf]">
              <span className="font-bold">ميزان العدالة</span>
              <span className="rounded-full bg-[#0a2135]/80 px-2.5 py-0.5 text-[11px] text-[#dce4e9] backdrop-blur">
                {getImageCredit("hero-justice")?.photographer
                  ? `Unsplash · ${getImageCredit("hero-justice")?.photographer}`
                  : "تشريعات وطنية ومعاهدات دولية"}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Primary National / Normal Sections */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold text-[#0a2135]">
              أقسام التشريع الوطني والقضايا العادية
            </h2>
            <p className="mt-1 text-xs text-[#66727b]">
              أقسام القوانين الأردنية المحلية مفصولة عن المعاهدات الدولية
              وبمسارات مباشرة لكل تخصص.
            </p>
          </div>
          {topicQuery.trim() && (
            <button
              type="button"
              onClick={() => setTopicQuery("")}
              className="text-xs font-bold text-[#ad7b2c] hover:underline"
            >
              عرض كل الأقسام ({THEMATIC_SECTIONS.length})
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {matchedNational.map((sec, idx) => (
            <Link
              key={sec.slug}
              href={`/${sec.slug}`}
              style={{ "--stagger-index": Math.min(idx, 10) } as React.CSSProperties}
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
                      <span className="rounded-full bg-[#0a2135]/90 px-3 py-0.5 text-xs font-bold text-white backdrop-blur">
                        {sec.shortLabel}
                      </span>
                    </div>
                    <span className="rounded-full bg-[#f3e8cf]/95 px-2.5 py-0.5 text-[10px] font-bold text-[#7a5214]">
                      {sec.badgeText}
                    </span>
                  </div>
                </div>

                <div className="p-5 pb-3">
                  <h3 className="text-lg font-bold text-[#0a2135] transition-colors group-hover:text-[#7a5214]">
                    {sec.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#4a5760]">
                    {sec.description}
                  </p>
                </div>
              </div>

              <div className="mx-5 flex items-center justify-between border-t border-[#eceae3] py-3 text-xs font-bold text-[#123b59] group-hover:text-[#ad7b2c]">
                <span>دخول قسم {sec.shortLabel}</span>
                <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-1.5" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Separate International Laws Band */}
      {matchedInternational.length > 0 && (
        <section className="space-y-4 rounded-3xl border border-[#ad7b2c]/35 bg-gradient-to-br from-[#0a2135]/[0.03] via-[#f3e8cf]/45 to-[#0a2135]/[0.04] p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0a2135] px-3 py-1 text-[11px] font-bold text-[#f3e8cf]">
                <Globe className="h-3.5 w-3.5 text-[#c9943b]" />
                قسم منفصل · القانون الدولي
              </div>
              <h2 className="mt-2 text-xl font-bold text-[#0a2135]">
                القانون الدولي والمعاهدات والاتفاقيات العالمية
              </h2>
              <p className="mt-1 text-xs text-[#59646d]">
                نطاق مستقل للمعاهدات والاتفاقيات الدولية بعيداً عن القضايا
                الوطنية العادية.
              </p>
            </div>
            <Link
              href="/international"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a2135] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#123b59]"
            >
              فتح القانون الدولي
              <ArrowLeft className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {matchedInternational.map((sec, idx) => (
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
                        <span className="rounded-full bg-[#ad7b2c] px-3 py-0.5 text-xs font-bold text-white">
                          {sec.shortLabel}
                        </span>
                      </div>
                      <span className="rounded-full bg-[#0a2135]/85 px-2.5 py-0.5 text-[10px] font-bold text-[#f3e8cf]">
                        {sec.badgeText}
                      </span>
                    </div>
                  </div>
                  <div className="p-4">
                    <h3 className="text-base font-bold text-[#0a2135] group-hover:text-[#7a5214]">
                      {sec.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#4a5760]">
                      {sec.description}
                    </p>
                  </div>
                </div>
                <div className="mx-4 flex items-center justify-between border-t border-[#eceae3] py-2.5 text-xs font-bold text-[#123b59] group-hover:text-[#ad7b2c]">
                  <span>دخول النطاق الدولي</span>
                  <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-x-1.5" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* General Tools */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Link
          href="/ask"
          className="modern-card topic-card group flex items-center gap-4 overflow-hidden rounded-2xl p-4"
        >
          <div className="h-20 w-28 shrink-0 overflow-hidden rounded-xl bg-[#0a2135]">
            <img
              src="/images/ask-search.jpg"
              alt="البحث الموحد"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          </div>
          <div>
            <div className="text-sm font-bold text-[#0a2135] group-hover:text-[#7a5214]">
              اسأل القانون الموحّد
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#66727b]">
              ابحث عبر التشريعات الأردنية أو صفّ البحث للمعاهدات الدولية حسب
              رغبتك.
            </p>
          </div>
        </Link>

        <Link
          href="/case"
          className="modern-card topic-card group flex items-center gap-4 overflow-hidden rounded-2xl p-4"
        >
          <div className="h-20 w-28 shrink-0 overflow-hidden rounded-xl bg-[#0a2135]">
            <img
              src="/images/case-analysis.jpg"
              alt="تحليل قضية"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          </div>
          <div>
            <div className="text-sm font-bold text-[#0a2135] group-hover:text-[#7a5214]">
              تحليل قضية (وطنية افتراضياً)
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#66727b]">
              تحلل القضايا العادية وفق التشريع الأردني مباشرة، مع خيار مستقل
              للقضايا الدولية عند الحاجة.
            </p>
          </div>
        </Link>
      </section>
    </div>
  );
}
