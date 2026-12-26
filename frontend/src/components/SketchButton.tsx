"use client";

import React from "react";
import { CtaPencilIcon } from "./Doodles";

type DrawnCtaProps = {
  label: string;
  onClick?: () => void;
  className?: string;
};

export function DrawnCta({ label, onClick, className = "" }: DrawnCtaProps) {
  return (
    <button type="button" onClick={onClick} className={`pp-cta ${className}`}>
      <span className="pp-cta-fill" aria-hidden="true" />
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full z-10"
        viewBox="0 0 300 64"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M16 5 C92 3.5, 208 4.2, 284 5.5 C293 6, 296 12, 295.5 22 L295 44 C295.5 54, 291 59, 282 59.5 C206 60.5, 96 59.2, 17 59 C8 58.8, 4.5 53, 4.8 43 L5.2 21 C4.8 11, 8.5 5.4, 16 5 Z"
          stroke="#09090b"
          strokeWidth="2.1"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
        />
        <path
          d="M19 8 C96 7.2, 206 7.6, 281 8.4 C289 8.8, 292 14, 291.8 23 L291.4 42 C291.6 50.5, 288 55.6, 279 56 C204 56.8, 97 56, 20 55.8 C12 55.5, 8.6 50.8, 8.8 41.5 L9.2 22.5 C8.8 13.5, 12 8.4, 19 8 Z"
          stroke="#09090b"
          strokeWidth="1.2"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
        />
      </svg>
      <span className="pp-cta-label pp-serif text-[20px] relative">
        {label}
        <svg
          className="pp-cta-squiggle pointer-events-none absolute left-0 -bottom-2 w-full h-[6px]"
          viewBox="0 0 180 8"
          preserveAspectRatio="none"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M2 5 C34 2, 62 7, 94 4 C126 1.5, 152 6.5, 178 3.5"
            stroke="#ffe083"
            strokeWidth="3"
            strokeLinecap="round"
            pathLength={1}
          />
        </svg>
      </span>
      <CtaPencilIcon />
    </button>
  );
}

type SketchButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "outline" | "ink";
  serif?: boolean;
};

export function SketchButton({
  children,
  variant = "outline",
  serif = true,
  className = "",
  ...rest
}: SketchButtonProps) {
  const isInk = variant === "ink";
  return (
    <button
      type="button"
      {...rest}
      className={`pp-sketch-btn ${isInk ? "pp-sketch-btn-ink" : ""} ${serif ? "pp-serif text-[16px]" : "text-[14px] font-medium pp-ui-label"} ${className}`}
    >
      {!isInk && (
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 180 46"
          preserveAspectRatio="none"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M13 3.5 C64 2.6, 118 3.2, 167 3.8 C174 4.2, 177 8.5, 176.8 16 L176.4 31 C176.6 38.5, 173.5 42.6, 166 42.8 C116 43.4, 65 42.6, 14 42.5 C6.8 42.2, 3.4 38, 3.6 30.5 L4 15.5 C3.8 8.2, 6.8 3.8, 13 3.5 Z"
            stroke="#09090b"
            strokeWidth="1.6"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d="M15 5.4 C65 4.8, 117 5.2, 165 5.6 C171.5 6, 174.2 9.8, 174 16.5 L173.8 30 C174 36.8, 171 40.4, 164.2 40.6 C115 41, 66 40.5, 15.8 40.4 C9.4 40.2, 6.4 36.5, 6.6 29.8 L6.8 16.2 C6.6 9.6, 9.5 5.8, 15 5.4 Z"
            stroke="#09090b"
            strokeWidth="0.9"
            strokeOpacity="0.65"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      <span className="relative z-10">{children}</span>
    </button>
  );
}
