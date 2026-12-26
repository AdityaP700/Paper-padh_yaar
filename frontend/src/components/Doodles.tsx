"use client";

import React from "react";

type DoodleProps = {
  className?: string;
  size?: number;
  delayIndex?: number;
  animate?: boolean;
};

const baseSvg = (size: number, className: string, delayIndex: number, animate: boolean) => ({
  width: size,
  height: Math.round((size * 116) / 120),
  viewBox: "0 0 120 116",
  fill: "none" as const,
  "aria-hidden": true as const,
  className: `${animate ? "pp-doodle" : ""} pp-doodle-float shrink-0 ${className}`.trim(),
  style: { "--n": delayIndex } as React.CSSProperties,
});

const strokeProps = {
  stroke: "#09090b",
  strokeWidth: 3,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  pathLength: 1,
};

export function EarDoodle({ className = "", size = 76, delayIndex = 0, animate = true }: DoodleProps) {
  return (
    <svg {...baseSvg(size, className, delayIndex, animate)}>
      <path d="M36 44 C37 22, 56 14, 72 22 C88 30, 88 53, 74 66 C66 74, 65 86, 61 95" {...strokeProps} />
      <path d="M47 45 C49 32, 62 28, 70 35 C77 42, 74 54, 65 60 C59 64, 57 72, 57 79" {...strokeProps} />
      <path d="M55 50 C60 47, 65 51, 62 56" {...strokeProps} />
    </svg>
  );
}

export function PencilDoodle({ className = "", size = 76, delayIndex = 1, animate = true }: DoodleProps) {
  return (
    <svg {...baseSvg(size, className, delayIndex, animate)}>
      <path d="M29 89 L42 63 L79 25 L94 40 L57 78 Z" {...strokeProps} />
      <path d="M42 63 L57 78" {...strokeProps} />
      <path d="M70 34 L85 49" {...strokeProps} />
      <path d="M29 89 L37 85 L33 81 Z" fill="#09090b" {...strokeProps} />
    </svg>
  );
}

export function WaveformDoodle({ className = "", size = 76, delayIndex = 2, animate = true }: DoodleProps) {
  return (
    <svg {...baseSvg(size, className, delayIndex, animate)}>
      <path d="M16 60 L33 60 L41 37 L52 81 L63 45 L72 64 L82 60" {...strokeProps} />
      <path d="M93 46 C100 54, 100 66, 93 74" {...strokeProps} />
    </svg>
  );
}

export function OpenBookDoodle({ className = "", size = 76, delayIndex = 3, animate = true }: DoodleProps) {
  return (
    <svg {...baseSvg(size, className, delayIndex, animate)}>
      <path d="M24 30 C36 27, 50 29, 60 35 L60 84 C50 78, 36 77, 23 80 Z" {...strokeProps} />
      <path d="M96 30 C84 27, 70 29, 60 35 L60 84 C70 78, 84 77, 97 80 Z" {...strokeProps} />
      <path d="M20 84 C36 81, 50 83, 60 88 C70 83, 84 81, 100 84" {...strokeProps} />
    </svg>
  );
}

export function FlagPeakDoodle({ className = "", size = 76, delayIndex = 4, animate = true }: DoodleProps) {
  return (
    <svg {...baseSvg(size, className, delayIndex, animate)}>
      <path d="M22 86 L46 58 L61 70 L88 34" {...strokeProps} />
      <path d="M74 36 L89 33 L87 48" {...strokeProps} />
      <path d="M22 86 L94 86" {...strokeProps} />
    </svg>
  );
}

export function HeadphonesDoodle({ className = "", size = 76, delayIndex = 5, animate = true }: DoodleProps) {
  return (
    <svg {...baseSvg(size, className, delayIndex, animate)}>
      <path d="M28 65 C28 36, 42 24, 60 24 C78 24, 92 36, 92 65" {...strokeProps} />
      <path d="M28 58 L39 58 C42 58, 43 60, 43 63 L43 79 C43 82, 41 84, 38 84 L31 84 C27 84, 26 81, 26 77 L26 62 C26 59, 27 58, 28 58 Z" {...strokeProps} />
      <path d="M92 58 L81 58 C78 58, 77 60, 77 63 L77 79 C77 82, 79 84, 82 84 L89 84 C93 84, 94 81, 94 77 L94 62 C94 59, 93 58, 92 58 Z" {...strokeProps} />
    </svg>
  );
}

export function PageWordmarkIcon() {
  return (
    <svg width="16" height="18" viewBox="0 0 18 20" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M3 2.5 L11.5 2.5 L15.5 6.5 L15.5 17.5 L3 17.5 Z"
        stroke="#09090b"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.2 2.5 L11.2 6.8 L15.5 6.8"
        stroke="#09090b"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CtaPencilIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="pp-cta-pencil">
      <path d="M6 22 L10 14 L20 4 L24 8 L14 18 Z" fill="#ff9152" stroke="#09090b" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M6 22 L10 20 L8 18 Z" fill="#09090b" />
    </svg>
  );
}

export function CheckMarkDoodle({ className = "" }: { className?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" className={`pp-check-draw ${className}`}>
      <path
        d="M4 10.5 L8.2 14.8 L16.2 5.8"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
      />
    </svg>
  );
}
