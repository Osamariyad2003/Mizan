"use client";

import React from "react";
import { notFound, useParams } from "next/navigation";
import { resolveSection } from "@/lib/laws";
import { SectionPageContent } from "@/components/SectionPageContent";

export default function TopLevelSectionPage() {
  const params = useParams<{ slug: string }>();
  const raw = decodeURIComponent(params.slug || "");
  const resolved = resolveSection(raw);
  if (!resolved) {
    notFound();
  }
  return <SectionPageContent slug={resolved.slug} />;
}
