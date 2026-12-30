"use client";

import React from "react";

export type PaperPrismLoaderProps = {
  size?: number;
  label?: string;
  sublabel?: string;
  compact?: boolean;
};

const FACETS: readonly { points: string; fill: string }[] = [
  // Row 1 (top apex): 1 upward triangle
  { points: "48,6 34,30 62,30", fill: "#ffe083" },
  // Row 2 (middle): 3 interlocking triangles
  { points: "34,30 20,54 48,54", fill: "#d5ee84" },
  { points: "34,30 62,30 48,54", fill: "#a9d6ff" },
  { points: "62,30 48,54 76,54", fill: "#a5e8c4" },
  // Row 3 (base): 5 interlocking triangles
  { points: "20,54 6,78 34,78", fill: "#ffb7d3" },
  { points: "20,54 48,54 34,78", fill: "#ffe083" },
  { points: "48,54 34,78 62,78", fill: "#d5ee84" },
  { points: "48,54 76,54 62,78", fill: "#ffb7d3" },
  { points: "76,54 62,78 90,78", fill: "#a9d6ff" },
];

export function PaperPrismLoader({
  size,
  label,
  sublabel,
  compact = false,
}: PaperPrismLoaderProps) {
  const width = size ?? (compact ? 36 : 76);
  const height = Math.round(width * (84 / 96));

  const svg = (
    <svg
      width={width}
      height={height}
      viewBox="0 0 96 84"
      fill="none"
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      {FACETS.map((facet, i) => (
        <polygon
          key={i}
          points={facet.points}
          fill={facet.fill}
          stroke="#09090b"
          strokeWidth={1.5}
          strokeLinejoin="round"
          className="pp-facet"
          style={{ animationDelay: `${i * 110}ms` }}
        />
      ))}
    </svg>
  );

  if (compact) {
    return (
      <div className="inline-flex items-center gap-3 text-left">
        {svg}
        {(label || sublabel) && (
          <div className="min-w-0">
            {label && (
              <p className="pp-meta m-0 text-[#09090b]/85 leading-snug">{label}</p>
            )}
            {sublabel && (
              <p className="mt-0.5 mb-0 text-[12px] text-[#09090b]/75 leading-snug">
                {sublabel}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center text-center gap-2.5">
      {svg}
      {label && (
        <p className="pp-serif text-[18px] leading-snug text-[#09090b] m-0">
          {label}
        </p>
      )}
      {sublabel && (
        <p className="text-[12.5px] leading-snug text-[#55555c] m-0 max-w-[34ch]">
          {sublabel}
        </p>
      )}
    </div>
  );
}
