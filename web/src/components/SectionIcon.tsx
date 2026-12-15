import React from "react";
import {
  Award,
  Briefcase,
  Building2,
  Car,
  Coins,
  Cpu,
  Globe,
  HeartHandshake,
  HeartPulse,
  Landmark,
  Leaf,
  Scale,
  ShieldAlert,
  Store,
  Trophy,
} from "lucide-react";

const SECTION_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  health: HeartPulse,
  family: HeartHandshake,
  labour: Briefcase,
  commerce: Store,
  sports: Trophy,
  "cyber-data": Cpu,
  "finance-banking": Coins,
  anticorruption: Scale,
  environment: Leaf,
  "traffic-insurance": Car,
  civil: Building2,
  criminal: ShieldAlert,
  constitutional: Landmark,
  international: Globe,
  "intl-human-rights": HeartHandshake,
  "intl-trade": Store,
  "ip-rights": Award,
  "intl-global": Scale,
};

const INTERNATIONAL_SLUGS = new Set([
  "international",
  "intl-human-rights",
  "intl-trade",
  "ip-rights",
  "intl-global",
]);

export function SectionIcon({
  slug,
  className = "h-4 w-4",
}: {
  slug: string;
  className?: string;
}) {
  const Icon = SECTION_ICON[slug] || Globe;
  return <Icon className={className} />;
}

export function getSectionIconBadgeClass(slug: string): string {
  if (INTERNATIONAL_SLUGS.has(slug)) {
    return "bg-[#0a2135] text-[#f3e8cf] border-[#ad7b2c]/50";
  }
  return "bg-[#f3e8cf] text-[#0a2135] border-[#ad7b2c]/35";
}
