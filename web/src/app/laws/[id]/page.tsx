"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Globe,
  Landmark,
  Search,
} from "lucide-react";
import {
  fetchLawChunks,
  fetchSources,
  type IndexedSource,
  type LawChunk,
} from "@/lib/api";
import {
  BINDING_LABELS,
  JURISDICTION_LABELS,
  TYPE_LABELS,
  getPrimarySectionForSource,
} from "@/lib/laws";
import { AskWorkspace } from "@/components/AskWorkspace";

const PAGE_SIZE = 30;

export default function LawSectionPage() {
  const params = useParams<{ id: string }>();
  const rawId = decodeURIComponent(params.id || "");

  const [law, setLaw] = useState<IndexedSource | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [viewMode, setViewMode] = useState<"browse" | "ask">("browse");

  const [chunks, setChunks] = useState<LawChunk[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [filterQ, setFilterQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [loadingChunks, setLoadingChunks] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");

  useEffect(() => {
    fetchSources()
      .then((all) => {
        const match = all.find(
          (item) => item.doc_id === rawId || item.source === rawId
        );
        if (!match) {
          setNotFound(true);
          return;
        }
        setLaw(match);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : String(err))
      );
  }, [rawId]);

  useEffect(() => {
    if (!law) return;
    setLoadingChunks(true);
    fetchLawChunks({
      docId: law.doc_id,
      source: law.doc_id ? undefined : law.source,
      q: appliedQ || undefined,
      offset,
      limit: PAGE_SIZE,
    })
      .then((res) => {
        setChunks(res.chunks);
        setTotal(res.total);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : String(err))
      )
      .finally(() => setLoadingChunks(false));
  }, [law, appliedQ, offset]);

  function handleBrowseSearch(e: React.FormEvent) {
    e.preventDefault();
    setOffset(0);
    setAppliedQ(filterQ.trim());
  }

  return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#66727b]">
          <Link href="/" className="hover:text-[#0a2135]">
            الصفحة العامة
          </Link>
          <span>/</span>
          <Link href="/sections" className="hover:text-[#0a2135]">
            الأقسام
          </Link>
          {law && (
            <>
              <span>/</span>
              <Link
                href={`/${getPrimarySectionForSource(law).slug}`}
                className="hover:text-[#0a2135]"
              >
                قسم {getPrimarySectionForSource(law).shortLabel}
              </Link>
              <span>/</span>
              <span dir="auto" className="font-bold text-[#0a2135]">
                {law.title || law.source}
              </span>
            </>
          )}
        </div>

        {error && (
          <div className="rounded-2xl border border-[#edc4c0] bg-[#f9e9e7] p-4 text-sm text-[#a43c37]">
            {error}
          </div>
        )}

        {notFound && (
          <div className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-8 text-center">
            <p className="text-base font-bold text-[#0a2135]">
              لم يُعثر على هذا القانون في الفهرس.
            </p>
            <Link
              href="/laws"
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0a2135] px-4 py-2 text-xs font-bold text-white"
            >
              <ArrowRight className="h-4 w-4" />
              العودة إلى أقسام القوانين
            </Link>
          </div>
        )}

        {law && (
          <>
            <section className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                        law.jurisdiction === "international"
                          ? "bg-[#f3e8cf] text-[#7a5214]"
                          : "bg-[#e8eef3] text-[#123b59]"
                      }`}
                    >
                      {law.jurisdiction === "international" ? (
                        <Globe className="h-3.5 w-3.5" />
                      ) : (
                        <Landmark className="h-3.5 w-3.5" />
                      )}
                      {JURISDICTION_LABELS[law.jurisdiction || ""] ||
                        law.jurisdiction ||
                        "تشريع"}
                    </span>
                    {law.instrument_type && (
                      <span className="rounded-full bg-[#f5f3ed] px-3 py-1 text-xs font-medium text-[#46525a]">
                        {TYPE_LABELS[law.instrument_type] ||
                          law.instrument_type}
                      </span>
                    )}
                    {law.binding_status && (
                      <span className="rounded-full bg-[#eef0f2] px-3 py-1 text-xs text-[#46525a]">
                        {BINDING_LABELS[law.binding_status] ||
                          law.binding_status}
                      </span>
                    )}
                    {law.language && (
                      <span className="rounded-full bg-[#eef0f2] px-2.5 py-1 text-xs uppercase text-[#46525a]">
                        {law.language}
                      </span>
                    )}
                  </div>

                  <h1
                    dir="auto"
                    className="mt-3 text-2xl font-bold text-[#0a2135] sm:text-3xl"
                  >
                    {law.title || law.source}
                  </h1>
                  <p dir="ltr" className="mt-1 text-xs text-[#66727b]">
                    {law.source}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#d9d7cf] bg-[#f5f3ed] px-5 py-3 text-center">
                  <div className="text-xs text-[#66727b]">المقاطع المفهرسة</div>
                  <div className="text-2xl font-bold text-[#0a2135]">
                    {(law.chunks ?? 0).toLocaleString("ar-JO")}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2 border-t border-[#eceae3] pt-4">
                <button
                  type="button"
                  onClick={() => setViewMode("browse")}
                  className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition ${
                    viewMode === "browse"
                      ? "border-[#0a2135] bg-[#0a2135] text-white"
                      : "border-[#d9d7cf] bg-[#f5f3ed] text-[#123b59] hover:border-[#ad7b2c]"
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  تصفح المواد والنصوص ({total.toLocaleString("ar-JO")})
                </button>

                <button
                  type="button"
                  onClick={() => setViewMode("ask")}
                  className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition ${
                    viewMode === "ask"
                      ? "border-[#0a2135] bg-[#0a2135] text-white"
                      : "border-[#d9d7cf] bg-[#f5f3ed] text-[#123b59] hover:border-[#ad7b2c]"
                  }`}
                >
                  <Search className="h-3.5 w-3.5" />
                  اسأل وابحث داخل هذا القانون
                </button>
              </div>
            </section>

            {viewMode === "ask" ? (
              <AskWorkspace
                fixedSource={law.source}
                fixedSourceTitle={law.title || law.source}
              />
            ) : (
              <section className="space-y-4">
                <form
                  onSubmit={handleBrowseSearch}
                  className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-4"
                >
                  <input
                    type="text"
                    dir="auto"
                    value={filterQ}
                    onChange={(e) => setFilterQ(e.target.value)}
                    placeholder="رشّح المواد برقم المادة أو كلمة مفتاحية…"
                    className="h-10 min-w-[240px] flex-1 rounded-xl border border-[#bfc5c7] bg-white px-3.5 text-sm text-[#17222b]"
                  />
                  <button
                    type="submit"
                    className="h-10 rounded-xl bg-[#0a2135] px-4 text-xs font-bold text-white hover:bg-[#123b59]"
                  >
                    تصفية المواد
                  </button>
                  {appliedQ && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterQ("");
                        setAppliedQ("");
                        setOffset(0);
                      }}
                      className="h-10 rounded-xl border border-[#d9d7cf] px-3 text-xs font-medium text-[#66727b] hover:text-[#0a2135]"
                    >
                      إلغاء التصفية
                    </button>
                  )}
                </form>

                {loadingChunks ? (
                  <div className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-8 text-center text-sm text-[#66727b]">
                    جارٍ تحميل المواد…
                  </div>
                ) : chunks.length === 0 ? (
                  <div className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-8 text-center text-sm text-[#66727b]">
                    لا توجد مقاطع مطابقة في هذا القانون.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {chunks.map((chunk) => {
                      const isOpen = Boolean(expanded[chunk.chunk_id]);
                      return (
                        <article
                          key={chunk.chunk_id}
                          className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div
                              dir="auto"
                              className="text-sm font-bold text-[#0a2135]"
                            >
                              {chunk.location}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#66727b]">
                              {chunk.division && (
                                <span
                                  dir="auto"
                                  className="rounded-full bg-[#f5f3ed] px-2.5 py-0.5 text-[11px]"
                                >
                                  {chunk.division}
                                </span>
                              )}
                              {chunk.topic && (
                                <span
                                  dir="auto"
                                  className="rounded-full bg-[#f3e8cf] px-2.5 py-0.5 text-[11px] font-medium text-[#7a5214]"
                                >
                                  {chunk.topic}
                                </span>
                              )}
                            </div>
                          </div>

                          <p
                            dir="auto"
                            className={`mt-3 whitespace-pre-wrap text-sm leading-7 text-[#17222b] ${
                              isOpen ? "" : "line-clamp-5"
                            }`}
                          >
                            {chunk.text}
                          </p>

                          {chunk.text.length > 320 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpanded((prev) => ({
                                  ...prev,
                                  [chunk.chunk_id]: !isOpen,
                                }))
                              }
                              className="mt-2 text-xs font-bold text-[#ad7b2c] hover:underline"
                            >
                              {isOpen ? "عرض أقل" : "عرض النص كاملاً"}
                            </button>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}

                {total > PAGE_SIZE && (
                  <div className="flex items-center justify-between rounded-2xl border border-[#d9d7cf] bg-[#fffefa] px-5 py-3 text-xs">
                    <button
                      type="button"
                      disabled={offset === 0}
                      onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d9d7cf] px-3 py-1.5 font-bold text-[#0a2135] disabled:opacity-40"
                    >
                      <ChevronRight className="h-4 w-4" />
                      السابق
                    </button>
                    <span className="text-[#66727b]">
                      عرض {(offset + 1).toLocaleString("ar-JO")} –{" "}
                      {Math.min(offset + PAGE_SIZE, total).toLocaleString("ar-JO")}{" "}
                      من {total.toLocaleString("ar-JO")}
                    </span>
                    <button
                      type="button"
                      disabled={offset + PAGE_SIZE >= total}
                      onClick={() => setOffset(offset + PAGE_SIZE)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d9d7cf] px-3 py-1.5 font-bold text-[#0a2135] disabled:opacity-40"
                    >
                      التالي
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
  );
}
