"use client";

import React from "react";
import { useParams } from "next/navigation";
import { resolveSection } from "@/lib/laws";
import { SectionPageContent } from "@/components/SectionPageContent";

export default function CatchAllSectionPage() {
  const params = useParams<{ slug: string[] }>();
  const firstSegment = decodeURIComponent(params.slug?.[0] || "");
  const resolved = resolveSection(firstSegment);
  return <SectionPageContent slug={resolved?.slug || firstSegment} />;
}
