"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useNavTransition } from "@/components/NavTransitionContext";

export default function RootTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { hydrated, getAnimationClass } = useNavTransition();
  const animClass = hydrated ? getAnimationClass(pathname) : "page-enter-up";

  return (
    <div key={pathname} className={animClass}>
      {children}
    </div>
  );
}
