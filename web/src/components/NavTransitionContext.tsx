"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { THEMATIC_SECTIONS, resolveSection } from "@/lib/laws";

const NAV_ORDER = ["/", "/sections", "/ask", "/case", "/laws"];

function getRouteRank(pathname: string): number {
  const seg = pathname.startsWith("/sections/")
    ? pathname.slice("/sections/".length).split("/")[0] || ""
    : pathname.slice(1).split("/")[0] || "";
  const sec = resolveSection(seg);
  if (sec) {
    const idx = THEMATIC_SECTIONS.findIndex((s) => s.slug === sec.slug);
    return 100 + idx;
  }
  const navIdx = NAV_ORDER.indexOf(pathname);
  return navIdx >= 0 ? navIdx : 50;
}

interface NavTransitionContextValue {
  hydrated: boolean;
  getAnimationClass: (currentPath: string) => string;
}

const NavTransitionContext = createContext<NavTransitionContextValue>({
  hydrated: false,
  getAnimationClass: () => "page-enter-up",
});

export function NavTransitionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [hydrated, setHydrated] = useState(false);
  const prevPathRef = useRef<string | null>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    prevPathRef.current = pathname;
  }, [pathname]);

  function getAnimationClass(currentPath: string): string {
    if (!hydrated) return "page-enter-up";
    const prev = prevPathRef.current;
    if (!prev || prev === currentPath) return "page-enter-up";
    const prevRank = getRouteRank(prev);
    const nextRank = getRouteRank(currentPath);
    if ((prevRank >= 100 && nextRank >= 100) || (prevRank < 100 && nextRank < 100)) {
      return nextRank > prevRank ? "page-enter-next" : "page-enter-prev";
    }
    return "page-enter-up";
  }

  return (
    <NavTransitionContext.Provider value={{ hydrated, getAnimationClass }}>
      {children}
    </NavTransitionContext.Provider>
  );
}

export function useNavTransition() {
  return useContext(NavTransitionContext);
}
