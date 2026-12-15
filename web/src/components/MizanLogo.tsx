import React from "react";

export function MizanLogo({
  className = "h-10 w-10",
  tone = "light",
}: {
  className?: string;
  tone?: "light" | "dark";
}) {
  const structure = tone === "light" ? "#f8edd4" : "#0a2135";
  const brass = tone === "light" ? "#d4a24c" : "#ad7b2c";

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Top fulcrum diamond outline */}
      <path
        d="M32 6 L38 12 L32 18 L26 12 Z"
        stroke={brass}
        strokeWidth="2.6"
        strokeLinejoin="miter"
      />

      {/* Split stepped balance yoke */}
      <path
        d="M13 31.5 V22 H25.5 L29.5 18.5"
        stroke={structure}
        strokeWidth="2.6"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M51 31.5 V22 H38.5 L34.5 18.5"
        stroke={structure}
        strokeWidth="2.6"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />

      {/* Central pillar & hollow architectural plinth */}
      <path
        d="M32 22 V50"
        stroke={structure}
        strokeWidth="2.6"
        strokeLinecap="square"
      />
      <path
        d="M22 50 H42 L45 56 H19 Z"
        stroke={structure}
        strokeWidth="2.6"
        strokeLinejoin="miter"
      />

      {/* Suspended semicircular pan outlines */}
      <path
        d="M6 36.5 H20 A7 7 0 0 1 6 36.5 Z"
        stroke={brass}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M44 36.5 H58 A7 7 0 0 1 44 36.5 Z"
        stroke={brass}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}
