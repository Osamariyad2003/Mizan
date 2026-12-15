"use client";

import React from "react";

interface CitationTextProps {
  text: string;
  onCiteClick: (n: number) => void;
}

export function extractCitedNumbers(text: string): number[] {
  const seen: number[] = [];
  for (const match of text.matchAll(/\[(\d{1,3})\]/g)) {
    const n = Number(match[1]);
    if (!seen.includes(n)) seen.push(n);
  }
  return seen;
}

export function CitationText({ text, onCiteClick }: CitationTextProps) {
  const nodes: React.ReactNode[] = [];
  let last = 0;

  for (const match of text.matchAll(/\[(\d{1,3})\]/g)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      nodes.push(text.slice(last, idx));
    }
    const n = Number(match[1]);
    nodes.push(
      <button
        key={`${idx}-${n}`}
        type="button"
        onClick={() => onCiteClick(n)}
        aria-label={`الانتقال إلى الدليل ${n}`}
        className="mx-0.5 inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-[#ad7b2c]/50 bg-[#f3e8cf] px-1.5 align-baseline text-xs font-bold text-[#775017] transition hover:bg-[#ad7b2c] hover:text-white"
      >
        {n}
      </button>
    );
    last = idx + match[0].length;
  }

  if (last < text.length) {
    nodes.push(text.slice(last));
  }

  return <>{nodes}</>;
}
