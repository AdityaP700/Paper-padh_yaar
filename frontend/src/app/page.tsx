"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { RoughIcon } from "@/components/RoughIcons";
import { DrawnCta } from "@/components/SketchButton";

const BACK_CARDS = [
  { color: "#cfbfff", transform: "rotate(-26deg) translate(-58px, 6px)", z: 1 },
  { color: "#a9d6ff", transform: "rotate(-19deg) translate(-42px, 0px)", z: 2 },
  { color: "#ffe083", transform: "rotate(-12deg) translate(-26px, -4px)", z: 3 },
  { color: "#ffb7d3", transform: "rotate(-6deg) translate(-12px, -6px)", z: 4 },
  { color: "#a9d6ff", transform: "rotate(27deg) translate(60px, 6px)", z: 1 },
  { color: "#cfbfff", transform: "rotate(18deg) translate(42px, 0px)", z: 2 },
  { color: "#a5e8c4", transform: "rotate(9deg) translate(22px, -5px)", z: 5 },
];

export default function HomePage() {
  const router = useRouter();

  return (
    <div className="min-h-dvh bg-[#fdf9ef] text-[#09090b] flex flex-col">
      <Header
        right={
          <Link href="/paper/" className="text-[#55555c] hover:text-[#09090b] transition-colors">
            All ideas
          </Link>
        }
      />

      <main className="flex-1 w-full max-w-[1160px] mx-auto px-5 pt-2 pb-10 flex flex-col items-center justify-center text-center">
        {/* Dedicated fixed-height fan stage so h1 below never overlaps */}
        <div className="pp-fan-stage" aria-label="Featured paper card">
          <div className="pp-fan-deck">
            {BACK_CARDS.map((card, i) => (
              <div
                key={i}
                aria-hidden="true"
                className="pp-fan-back pp-card-in"
                style={
                  {
                    backgroundColor: card.color,
                    zIndex: card.z,
                    "--rest-transform": card.transform,
                    "--i": i,
                  } as React.CSSProperties
                }
              />
            ))}

            <button
              type="button"
              onClick={() => router.push("/read/")}
              className="pp-card pp-fan-front pp-card-in"
              style={
                {
                  "--rest-transform": "rotate(-1.5deg)",
                  "--i": BACK_CARDS.length,
                } as React.CSSProperties
              }
            >
              <RoughIcon name="ear" className="pp-card-icon" />

              <div>
                <p className="pp-meta m-0">arXiv · 1706.03762 · cs.CL</p>
                <h2 className="pp-serif pp-card-title text-[25px] sm:text-[27px] leading-[1.06] text-[#09090b] mt-2 mb-0">
                  Attention Is All You Need
                </h2>
                <hr className="border-0 border-t border-[#09090b]/15 my-3.5" />
                <p className="text-[12.5px] sm:text-[13px] leading-[1.48] text-[#09090b]/80 m-0">
                  Drop recurrence. Attention alone is enough. Eight authors, one idea, and every model you use today.
                </p>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#09090b]/60 pt-3">
                <span>3 ideas</span>
                <span>6 min</span>
              </div>
            </button>
          </div>
        </div>

        {/* Hero copy strictly below stage with 28px gap */}
        <div className="mt-[28px] relative z-20 flex flex-col items-center">
          <h1
            className="pp-serif text-[#09090b] m-0"
            style={{
              fontSize: "clamp(34px, 4.2vw, 54px)",
              letterSpacing: "-0.04em",
            }}
          >
            Papers that explain themselves.
          </h1>

          <p className="mt-3.5 text-[16px] sm:text-[17px] leading-[1.55] text-[#55555c] max-w-[44ch] mx-auto">
            Drop a paper in. It reads it back, one idea at a time, and stops when you say samjha nahi.
          </p>

          <div className="mt-6">
            <DrawnCta
              label="Start with a paper"
              onClick={() => router.push("/read/")}
            />
          </div>

          <p className="mt-3 text-[12px] text-[#55555c]/80 m-0">
            No sign-up. It starts reading while you wait.
          </p>
        </div>
      </main>
    </div>
  );
}
