"use client";

import React, { useEffect, useState } from "react";
import { Database, Globe, Landmark } from "lucide-react";
import {
  fetchSources,
  fetchStats,
  type IndexedSource,
  type StatsResponse,
} from "@/lib/api";

export function CorpusExplorer() {
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [sources, setSources] = useState<IndexedSource[]>([]);
  const [filterJur, setFilterJur] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([fetchStats(), fetchSources()])
      .then(([st, srcs]) => {
        setStats(st);
        setSources(srcs);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : String(err))
      );
  }, []);

  const filtered = sources.filter((item) => {
    if (filterJur && item.jurisdiction !== filterJur) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        item.source.toLowerCase().includes(q) ||
        (item.title || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  if (error) {
    return (
      <div className="rounded-2xl border border-[#edc4c0] bg-[#f9e9e7] p-5 text-sm text-[#a43c37]">
        تعذر الاتصال بخادم ميزان: {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {stats && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-4">
            <div className="text-xs text-[#66727b]">إجمالي الوثائق</div>
            <div className="mt-1 text-2xl font-bold text-[#0a2135]">
              {stats.sources.toLocaleString("ar-JO")}
            </div>
          </div>
          <div className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-4">
            <div className="text-xs text-[#66727b]">إجمالي المقاطع (Chunks)</div>
            <div className="mt-1 text-2xl font-bold text-[#0a2135]">
              {stats.chunks.toLocaleString("ar-JO")}
            </div>
          </div>
          <div className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-4">
            <div className="text-xs text-[#66727b]">الاسترجاع الدلالي</div>
            <div className="mt-1 text-sm font-bold text-[#0a2135]">
              {stats.dense ? stats.embedder || "Dense + BM25" : "BM25 فقط"}
            </div>
          </div>
          <div className="rounded-2xl border border-[#d9d7cf] bg-[#fffefa] p-4">
            <div className="text-xs text-[#66727b]">مزود الإجابة</div>
            <div className="mt-1 text-sm font-bold text-[#0a2135]">
              {stats.provider
                ? `${stats.provider} (${stats.answer_model})`
                : "غير مفعّل (بحث فقط)"}
            </div>
          </div>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-[#d9d7cf] bg-[#fffefa]">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d9d7cf] px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-[#0a2135]">
            <Database className="h-4 w-4 text-[#ad7b2c]" />
            الوثائق والقوانين المفهرسة ({filtered.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterJur}
              onChange={(e) => setFilterJur(e.target.value)}
              className="rounded-lg border border-[#d9d7cf] bg-white px-2.5 py-1.5 text-xs text-[#17222b]"
            >
              <option value="">كل النطاقات</option>
              <option value="jordan">الأردن</option>
              <option value="international">القانون الدولي</option>
            </select>
            <input
              type="text"
              dir="auto"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث باسم القانون أو المعاهدة…"
              className="w-56 rounded-lg border border-[#d9d7cf] bg-white px-3 py-1.5 text-xs text-[#17222b]"
            />
          </div>
        </header>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#f5f3ed] text-[#66727b]">
              <tr>
                <th className="px-4 py-3 font-bold">العنوان</th>
                <th className="px-4 py-3 font-bold">النطاق</th>
                <th className="px-4 py-3 font-bold">النوع</th>
                <th className="px-4 py-3 font-bold">اللغة</th>
                <th className="px-4 py-3 font-bold">المقاطع</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eceae3]">
              {filtered.map((item) => (
                <tr key={item.source} className="hover:bg-[#fbf6e9]/50">
                  <td dir="auto" className="px-4 py-3 font-medium text-[#0a2135]">
                    <div>{item.title || item.source}</div>
                    <div className="text-[11px] text-[#66727b]">
                      {item.source}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {item.jurisdiction === "international" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f3e8cf] px-2.5 py-0.5 font-bold text-[#7a5214]">
                        <Globe className="h-3 w-3" />
                        دولي
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#e8eef3] px-2.5 py-0.5 font-bold text-[#123b59]">
                        <Landmark className="h-3 w-3" />
                        {item.jurisdiction || "عام"}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[#46525a]">
                    {item.instrument_type || item.format || "-"}
                  </td>
                  <td className="px-4 py-3 uppercase text-[#46525a]">
                    {item.language || "-"}
                  </td>
                  <td className="px-4 py-3 font-bold text-[#0a2135]">
                    {(item.chunks ?? 0).toLocaleString("ar-JO")}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-[#66727b]"
                  >
                    لا توجد وثائق مفهرسة مطابقة.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
