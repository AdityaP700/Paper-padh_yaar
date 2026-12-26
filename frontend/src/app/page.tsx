"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { RoughIcon } from "@/components/RoughIcons";

const BACK_CARDS = [
  { color: "#cfbfff", transform: "rotate(-30deg) translate(-74px, 16px)", z: 1 },
  { color: "#a9d6ff", transform: "rotate(-22deg) translate(-54px, 6px)", z: 2 },
  { color: "#ffe083", transform: "rotate(-14deg) translate(-34px, -2px)", z: 3 },
  { color: "#ffb7d3", transform: "rotate(-7deg) translate(-16px, -6px)", z: 4 },
  { color: "#a9d6ff", transform: "rotate(31deg) translate(76px, 16px)", z: 1 },
  { color: "#cfbfff", transform: "rotate(21deg) translate(54px, 6px)", z: 2 },
  { color: "#a5e8c4", transform: "rotate(11deg) translate(28px, -4px)", z: 5 },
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

      <main className="flex-1 w-full max-w-[1160px] mx-auto px-5 pt-6 pb-14 flex flex-col items-center justify-center text-center">
        {/* Seven pastel cards fanned behind the front lime card */}
        <div className="pp-fan-wrap" aria-label="Featured paper card">
          {BACK_CARDS.map((card, i) => (
            <div
              key={i}
              aria-hidden="true"
              className="pp-fan-back"
              style={{
                backgroundColor: card.color,
                transform: card.transform,
                zIndex: card.z,
              }}
            />
          ))}

          <button
            type="button"
            onClick={() => router.push("/read/")}
            className="pp-card pp-fan-front"
          >
            <RoughIcon name="ear" className="pp-card-icon" />

            <div>
              <p className="pp-meta m-0">arXiv · 1706.03762 · cs.CL</p>
              <h2 className="pp-serif pp-card-title text-[27px] leading-[1.06] text-[#09090b] mt-2.5 mb-0">
                Attention Is All You Need
              </h2>
              <hr className="border-0 border-t border-[#09090b]/15 my-4" />
              <p className="text-[13px] leading-[1.5] text-[#09090b]/80 m-0">
                Drop recurrence. Attention alone is enough. Eight authors, one idea, and every model you use today.
              </p>
            </div>

            <div className="flex items-center justify-between text-[11px] text-[#09090b]/60 pt-4">
              <span>3 ideas</span>
              <span>6 min</span>
            </div>
          </button>
        </div>

        {/* Hero copy */}
        <h1
          className="pp-serif text-[#09090b] m-0"
          style={{
            fontSize: "clamp(34px, 4.2vw, 54px)",
            letterSpacing: "-0.04em",
          }}
        >
          Papers that explain themselves.
        </h1>

        <p className="mt-4 text-[16px] sm:text-[17px] leading-[1.55] text-[#55555c] max-w-[44ch] mx-auto">
          Drop a paper in. It reads it back, one idea at a time, and stops when you say samjha nahi.
        </p>

        <div className="mt-7">
          <button
            type="button"
            onClick={() => router.push("/read/")}
            className="pp-home-cta pp-serif text-[19px]"
          >
            Start with a paper
          </button>
        </div>

        <p className="mt-3.5 text-[12px] text-[#55555c]/80">
          No sign-up. It starts reading while you wait.
        </p>
      </main>
    </div>
  );
}
