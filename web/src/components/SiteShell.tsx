"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUp,
  FolderKanban,
  Globe,
  Home,
  MessageSquare,
  Scale,
} from "lucide-react";
import { fetchStats, type StatsResponse } from "@/lib/api";
import {
  INTERNATIONAL_SECTIONS,
  NATIONAL_SECTIONS,
  THEMATIC_SECTIONS,
  resolveSection,
} from "@/lib/laws";
import { MizanLogo } from "@/components/MizanLogo";
import { SectionIcon } from "@/components/SectionIcon";

const NAV_ITEMS = [
  { href: "/", label: "الصفحة العامة", icon: Home },
  { href: "/sections", label: "الأقسام", icon: FolderKanban },
  { href: "/ask", label: "سؤال وبحث", icon: MessageSquare },
  { href: "/case", label: "تحليل قضية", icon: Scale },
];

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [statsError, setStatsError] = useState(false);
  const [showTop, setShowTop] = useState(false);

  const navContainerRef = useRef<HTMLElement | null>(null);
  const navPillRef = useRef<HTMLSpanElement | null>(null);
  const nationalStripRef = useRef<HTMLDivElement | null>(null);
  const intlStripRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchStats()
      .then((s) => {
        setStats(s);
        setStatsError(false);
      })
      .catch(() => setStatsError(true));
  }, []);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 360);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const rawSegment = pathname.startsWith("/sections/")
    ? pathname.slice("/sections/".length).split("/")[0] || ""
    : pathname.slice(1).split("/")[0] || "";

  const resolvedSection = resolveSection(rawSegment);
  const activeSlug = resolvedSection?.slug || "";
  const showSectionBars =
    pathname === "/sections" ||
    pathname.startsWith("/sections/") ||
    Boolean(activeSlug);

  const activeNavHref = (() => {
    if (pathname === "/") return "/";
    if (showSectionBars) return "/sections";
    const found = NAV_ITEMS.find(
      (item) =>
        item.href !== "/" &&
        (pathname === item.href || pathname.startsWith(`${item.href}/`))
    );
    return found?.href || "";
  })();

  useEffect(() => {
    const container = navContainerRef.current;
    const pill = navPillRef.current;
    if (!container || !pill) return;

    const syncPill = () => {
      const activeEl = container.querySelector<HTMLElement>(
        `[data-nav-href="${activeNavHref}"]`
      );
      if (!activeEl) {
        pill.style.opacity = "0";
        return;
      }
      const cRect = container.getBoundingClientRect();
      const aRect = activeEl.getBoundingClientRect();
      pill.style.opacity = "1";
      pill.style.width = `${aRect.width}px`;
      pill.style.transform = `translate3d(${aRect.left - cRect.left}px, 0, 0)`;
    };

    const raf = requestAnimationFrame(syncPill);
    const ro = new ResizeObserver(syncPill);
    ro.observe(container);
    window.addEventListener("resize", syncPill);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", syncPill);
    };
  }, [activeNavHref, pathname, stats, statsError]);

  useEffect(() => {
    if (!showSectionBars || !activeSlug) return;
    const target =
      nationalStripRef.current?.querySelector<HTMLElement>(
        `[data-topic-slug="${activeSlug}"]`
      ) ||
      intlStripRef.current?.querySelector<HTMLElement>(
        `[data-topic-slug="${activeSlug}"]`
      );
    target?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [activeSlug, showSectionBars]);

  return (
    <div className="flex min-h-screen flex-col">
      {/* Animated top route transition sweep */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] overflow-hidden">
        <div
          key={pathname}
          className="route-sweep h-full w-full bg-gradient-to-r from-[#f3e8cf] via-[#ad7b2c] to-[#f3e8cf]"
        />
      </div>

      <header className="sticky top-0 z-30 border-b border-[#ad7b2c]/35 bg-[#0a2135]/95 text-white shadow-md backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-3">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="group flex items-center gap-3.5 transition-transform duration-200 active:scale-95"
            >
              <span className="border-l border-[#ad7b2c]/25 pl-3">
                <MizanLogo className="h-10 w-10 shrink-0 transition-transform duration-300 group-hover:scale-105" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-serif text-xl font-bold leading-none text-[#f8edd4]">
                    ميزان
                  </span>
                  <span className="rounded-full border border-[#ad7b2c]/40 bg-[#ad7b2c]/15 px-2 py-0.5 text-[10px] font-bold text-[#f3e8cf]">
                    القانوني
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-[#b8c4cc]">
                  التشريعات الأردنية والقانون الدولي
                </div>
              </div>
            </Link>

            <nav
              ref={navContainerRef}
              aria-label="التنقل الرئيسي"
              className="relative flex flex-wrap items-center gap-1"
            >
              <span
                ref={navPillRef}
                aria-hidden="true"
                className="sliding-pill pointer-events-none absolute top-0 left-0 h-full rounded-full bg-[#ad7b2c] opacity-0 shadow-sm"
              />
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = activeNavHref === href;
                return (
                  <Link
                    key={href}
                    href={href}
                    data-nav-href={href}
                    className={`relative z-10 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors duration-200 active:scale-95 ${
                      active
                        ? "text-white"
                        : "text-[#dce4e9] hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#dce4e9]">
            <span className="relative flex h-2.5 w-2.5">
              {stats && !statsError && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#65c294] opacity-55" />
              )}
              <span
                className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                  statsError
                    ? "bg-[#ef837b]"
                    : stats
                      ? "bg-[#65c294]"
                      : "bg-[#91a2ad]"
                }`}
              />
            </span>
            <span>
              {statsError
                ? "تعذر الاتصال بالخادم (8000)"
                : stats
                  ? "النظام متصل وجاهز"
                  : "جارٍ الاتصال…"}
            </span>
          </div>
        </div>

        {/* Section bars appear ONLY inside /sections or a section route */}
        {showSectionBars && (
          <div className="result-pop border-t border-white/10 bg-[#0d2942]/95 backdrop-blur">
            {/* Bar 1: National / Normal Legal Sections (shown on /sections or national sections) */}
            {(!resolvedSection || resolvedSection.scope === "national") && (
              <div
                ref={nationalStripRef}
                aria-label="أقسام التشريعات المحلية"
                className="no-scrollbar mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-5 py-2"
              >
                <span className="shrink-0 pl-1 text-[10px] font-bold text-[#9fb3c4]">
                  التشريع الوطني:
                </span>
                {NATIONAL_SECTIONS.map((sec) => {
                  const isActive = activeSlug === sec.slug;
                  return (
                    <Link
                      key={sec.slug}
                      href={`/${sec.slug}`}
                      data-topic-slug={sec.slug}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition-all duration-200 active:scale-95 ${
                        isActive
                          ? "bg-[#f3e8cf] text-[#0a2135] shadow-sm"
                          : "text-[#c8d4dc] hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <SectionIcon slug={sec.slug} className="h-3 w-3" />
                      <span>{sec.shortLabel}</span>
                    </Link>
                  );
                })}
                {resolvedSection?.scope === "national" && (
                  <Link
                    href="/international"
                    className="mr-auto inline-flex shrink-0 items-center gap-1 rounded-full border border-[#ad7b2c]/45 px-2.5 py-1 text-[10px] font-bold text-[#f3e8cf] transition hover:bg-[#ad7b2c] hover:text-white"
                  >
                    <Globe className="h-3 w-3" />
                    القانون الدولي ↗
                  </Link>
                )}
              </div>
            )}

            {/* Bar 2: Separate International Laws Bar (shown on /sections or international sections) */}
            {(!resolvedSection || resolvedSection.scope === "international") && (
              <div className="border-t border-[#ad7b2c]/25 bg-[#091c2e]/95">
                <div
                  ref={intlStripRef}
                  aria-label="شريط القانون الدولي والمعاهدات"
                  className="no-scrollbar mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-5 py-1.5"
                >
                  <span className="inline-flex shrink-0 items-center gap-1 pl-1 text-[10px] font-bold text-[#f3e8cf]">
                    <Globe className="h-3 w-3 text-[#ad7b2c]" />
                    القانون الدولي:
                  </span>
                  {INTERNATIONAL_SECTIONS.map((sec) => {
                    const isActive = activeSlug === sec.slug;
                    return (
                      <Link
                        key={sec.slug}
                        href={`/${sec.slug}`}
                        data-topic-slug={sec.slug}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition-all duration-200 active:scale-95 ${
                          isActive
                            ? "bg-[#ad7b2c] text-white shadow-sm"
                            : "text-[#dfd7c3] hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <SectionIcon slug={sec.slug} className="h-3 w-3" />
                        <span>{sec.shortLabel}</span>
                      </Link>
                    );
                  })}
                  {resolvedSection?.scope === "international" && (
                    <Link
                      href="/health"
                      className="mr-auto inline-flex shrink-0 items-center gap-1 rounded-full border border-white/25 px-2.5 py-1 text-[10px] font-bold text-[#dce4e9] transition hover:bg-white/15 hover:text-white"
                    >
                      التشريع الوطني ↗
                    </Link>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">
        {children}
      </main>

      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        aria-label="العودة للأعلى"
        className={`fixed bottom-6 left-6 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-[#ad7b2c]/40 bg-[#0a2135] text-[#f3e8cf] shadow-lg transition-all duration-300 hover:-translate-y-1 hover:bg-[#ad7b2c] hover:text-white ${
          showTop
            ? "pointer-events-auto translate-y-0 opacity-100"
            : "pointer-events-none translate-y-4 opacity-0"
        }`}
      >
        <ArrowUp className="h-4 w-4" />
      </button>

      <footer className="border-t border-[#e2ddd2] bg-[#fffefa]/85 py-6 text-center text-xs text-[#5c6872] backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-5 sm:flex-row">
          <div className="flex items-center gap-2 font-bold text-[#0a2135]">
            <MizanLogo tone="dark" className="h-5 w-5" />
            <span>ميزان — البحث والتحليل القانوني</span>
          </div>
          <span>
            التشريع الأردني والمعاهدات الدولية · الإجابات استرشادية ولا تُغني عن
            الاستشارة القانونية المتخصصة.
          </span>
        </div>
      </footer>
    </div>
  );
}

// Keep unused THEMATIC_SECTIONS import referenced if needed elsewhere
export { THEMATIC_SECTIONS };
