"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { RoughIcon, RoughIconName } from "@/components/RoughIcons";
import { DrawnCta } from "@/components/SketchButton";
import { playCardHover, playCardOpen, readSfxEnabled, writeSfxEnabled } from "@/lib/sound";

type DeckCard = {
  id: string;
  meta: string;
  title: string;
  snippet: string;
  footerLeft: string;
  footerRight: string;
  color: string;
  icon: RoughIconName;
  href: string;
  baseRotate: number;
  baseX: number;
  baseY: number;
  peekX: number;
  depth: number;
  z: number;
  isFront?: boolean;
};

const DECK_CARDS: DeckCard[] = [
  {
    id: "s6",
    meta: "IDEA 6 · POSITION",
    title: "Position, the missing bit",
    snippet: "Sine and cosine waves give every word its own seat number.",
    footerLeft: "Idea 6",
    footerRight: "0:48",
    color: "#cfbfff",
    icon: "chart",
    href: "/read/?i=5",
    baseRotate: -13,
    baseX: -54,
    baseY: 6,
    peekX: -94,
    depth: 1.0,
    z: 1,
  },
  {
    id: "s4",
    meta: "IDEA 4 · EQUATION",
    title: "The scary equation",
    snippet: "Four small moves, explained without fear.",
    footerLeft: "Idea 4",
    footerRight: "1:08",
    color: "#a9d6ff",
    icon: "pencil",
    href: "/read/?i=3",
    baseRotate: -6.5,
    baseX: -26,
    baseY: 1,
    peekX: -54,
    depth: 0.7,
    z: 2,
  },
  {
    id: "s5",
    meta: "IDEA 5 · HEADS",
    title: "Eight heads, eight views",
    snippet: "Eight friends watching eight parts of the same film.",
    footerLeft: "Idea 5",
    footerRight: "0:53",
    color: "#ffb7d3",
    icon: "book",
    href: "/read/?i=4",
    baseRotate: 13,
    baseX: 54,
    baseY: 6,
    peekX: 94,
    depth: 1.0,
    z: 1,
  },
  {
    id: "s3",
    meta: "IDEA 3 · ATTENTION",
    title: "Softmax, simply",
    snippet: "Scores turned into shares that add up to one.",
    footerLeft: "Idea 3",
    footerRight: "0:48",
    color: "#a5e8c4",
    icon: "wave",
    href: "/read/?i=2",
    baseRotate: 6.5,
    baseX: 26,
    baseY: 1,
    peekX: 54,
    depth: 0.7,
    z: 3,
  },
  {
    id: "s1",
    meta: "ARXIV · 1706.03762 · CS.CL",
    title: "Attention Is All You Need",
    snippet: "Drop recurrence. Attention alone is enough. Eight authors, one idea, and every model you use today.",
    footerLeft: "8 ideas",
    footerRight: "6 min",
    color: "#d5ee84",
    icon: "ear",
    href: "/read/",
    baseRotate: -1.5,
    baseX: 0,
    baseY: 0,
    peekX: 0,
    depth: 0.35,
    z: 5,
    isFront: true,
  },
];

export default function HomePage() {
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [pointer, setPointer] = useState({ x: 0, y: 0, active: false });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(true);

  useEffect(() => {
    setSoundOn(readSfxEnabled());
  }, []);

  const toggleSound = () => {
    setSoundOn((prev) => {
      const next = !prev;
      writeSfxEnabled(next);
      if (next) playCardHover(2, true);
      return next;
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
    setPointer({ x: nx, y: ny, active: true });
  };

  const handlePointerLeave = () => {
    setPointer({ x: 0, y: 0, active: false });
    setHoveredId(null);
  };

  return (
    <div className="min-h-dvh bg-[#fdf9ef] text-[#09090b] flex flex-col">
      <Header
        right={
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-pressed={soundOn}
              onClick={toggleSound}
              className="pp-toggle-pill"
              title={soundOn ? "Pause card sounds" : "Enable card sounds"}
            >
              {soundOn ? "Sound" : "Muted"}
            </button>
            <Link href="/paper/" className="text-[#55555c] hover:text-[#09090b] transition-colors">
              All ideas
            </Link>
          </div>
        }
      />

      <main className="flex-1 w-full max-w-[1160px] mx-auto px-5 pt-2 pb-10 flex flex-col items-center justify-center text-center">
        {/* Smooth blooming 5-card stage */}
        <div
          ref={stageRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          className="pp-fan-stage"
          aria-label="Interactive paper cards"
        >
          <div className="pp-fan-deck">
            {DECK_CARDS.map((card, i) => {
              const isHovered = hoveredId === card.id;
              const anyHovered = hoveredId !== null;
              const isFront = Boolean(card.isFront);

              // Gentle organic bloom: deck breathes open smoothly when cursor enters
              const cursorX = pointer.active ? pointer.x * 8 * card.depth : 0;
              const cursorY = pointer.active ? pointer.y * 5 * card.depth : 0;
              const cursorRot = pointer.active ? pointer.x * 2.5 * card.depth : 0;

              let tx = (pointer.active ? (card.baseX + card.peekX) * 0.5 : card.baseX) + cursorX;
              let ty = card.baseY + cursorY;
              let rot = card.baseRotate + cursorRot;
              let scale = 1;

              if (isHovered) {
                // Hovered card grows calmly outward and lifts into focus
                tx = isFront ? cursorX * 0.4 : card.peekX * 0.85;
                ty = isFront ? -10 : -22;
                rot = isFront ? 0 : card.baseRotate * 0.35;
                scale = 1.045;
              } else if (anyHovered) {
                // Non-hovered cards gently step aside and recede slightly
                scale = 0.985;
              }

              const showBody = isFront || isHovered;

              return (
                <button
                  key={card.id}
                  type="button"
                  onMouseEnter={() => {
                    if (hoveredId !== card.id) {
                      setHoveredId(card.id);
                      playCardHover(i, soundOn);
                    }
                  }}
                  onMouseLeave={() => setHoveredId(null)}
                  onFocus={() => {
                    setHoveredId(card.id);
                    playCardHover(i, soundOn);
                  }}
                  onBlur={() => setHoveredId(null)}
                  onClick={() => {
                    playCardOpen(soundOn);
                    router.push(card.href);
                  }}
                  className="pp-card pp-fan-card pp-card-in"
                  style={
                    {
                      backgroundColor: card.color,
                      zIndex: isHovered ? 20 : card.z,
                      opacity: anyHovered && !isHovered ? 0.88 : 1,
                      boxShadow: isHovered
                        ? "0 24px 44px rgba(9, 9, 11, 0.18)"
                        : "0 14px 26px rgba(9, 9, 11, 0.12)",
                      transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) rotate(${rot.toFixed(1)}deg) scale(${scale})`,
                      "--rest-transform": `translate(${card.baseX}px, ${card.baseY}px) rotate(${card.baseRotate}deg)`,
                      "--i": i,
                    } as React.CSSProperties
                  }
                >
                  <RoughIcon name={card.icon} className="pp-card-icon" />

                  <div
                    className="transition-opacity duration-200"
                    style={{ opacity: showBody ? 1 : 0 }}
                  >
                    <p className="pp-meta m-0">{card.meta}</p>
                    <h2 className="pp-serif pp-card-title text-[24px] sm:text-[26px] leading-[1.06] text-[#09090b] mt-2 mb-0">
                      {card.title}
                    </h2>
                    <hr className="border-0 border-t border-[#09090b]/15 my-3.5" />
                    <p className="text-[12.5px] sm:text-[13px] leading-[1.48] text-[#09090b]/80 m-0">
                      {card.snippet}
                    </p>
                  </div>

                  <div
                    className="flex items-center justify-between text-[11px] text-[#09090b]/60 pt-3 w-full transition-opacity duration-200"
                    style={{ opacity: showBody ? 1 : 0 }}
                  >
                    <span>{card.footerLeft}</span>
                    <span>{card.footerRight}</span>
                  </div>
                </button>
              );
            })}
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
            Listen to Attention Is All You Need, one idea at a time. Tap any line or say samjha nahi when something feels dense.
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
