import React from "react";
import Link from "next/link";
import { ArrowRight, FolderKanban } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div className="result-pop mx-auto max-w-lg rounded-3xl border border-[#d9d7cf] bg-[#fffefa] p-8 text-center shadow-sm">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#f3e8cf] font-serif text-2xl font-bold text-[#7a5214]">
        §
      </div>
      <h1 className="text-2xl font-bold text-[#0a2135]">
        المسار غير موجود (404)
      </h1>
      <p className="mt-2 text-sm text-[#66727b]">
        لم نتمكن من مطابقة هذا الرابط مع أي قسم قانوني. يمكنك العودة إلى الصفحة
        العامة أو استعراض جميع الأقسام.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a2135] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#123b59]"
        >
          <ArrowRight className="h-4 w-4" />
          الصفحة العامة
        </Link>
        <Link
          href="/sections"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#d9d7cf] bg-white px-4 py-2 text-xs font-bold text-[#0a2135] transition hover:border-[#ad7b2c]"
        >
          <FolderKanban className="h-4 w-4 text-[#ad7b2c]" />
          كل الأقسام
        </Link>
      </div>
    </div>
  );
}
