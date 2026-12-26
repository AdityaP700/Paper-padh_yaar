"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { DrawnCta } from "@/components/SketchButton";
import {
  EarDoodle,
  FlagPeakDoodle,
  HeadphonesDoodle,
  OpenBookDoodle,
  PencilDoodle,
  WaveformDoodle,
} from "@/components/Doodles";

const PILE_SHEETS = [
  {
    title: "Why attention exists",
    note: "Skip the one-word-at-a-time queue.",
    color: "#d5ee84",
    tilt: "-3deg",
    href: "/read/?i=0",
    Doodle: EarDoodle,
  },
  {
    title: "The scary equation",
    note: "Four small moves, explained without fear.",
    color: "#a9d6ff",
    tilt: "2deg",
    href: "/read/?i=3",
    Doodle: PencilDoodle,
  },
  {
    title: "Softmax, simply",
    note: "Scores turned into shares that add to one.",
    color: "#ffb7d3",
    tilt: "-1.5deg",
    href: "/read/?i=2",
    Doodle: WaveformDoodle,
  },
  {
    title: "Heads and why many",
    note: "Eight friends watching eight parts of a film.",
    color: "#a5e8c4",
    tilt: "2.5deg",
    href: "/read/?i=4",
    Doodle: OpenBookDoodle,
  },
  {
    title: "Position, the missing bit",
    note: "Seat numbers made from sine and cosine waves.",
    color: "#cfbfff",
    tilt: "-2deg",
    href: "/read/?i=5",
    Doodle: FlagPeakDoodle,
  },
  {
    title: "Reading your paper",
    note: "Attention Is All You Need · 8 ideas · 5 min",
    color: "#ffe083",
    tilt: "0.8deg",
    href: "/paper/",
    Doodle: HeadphonesDoodle,
    front: true,
  },
];

export default function LandingPage() {
  const router = useRouter();

  return (
    <div className="min-h-dvh bg-white text-[#09090b] flex flex-col">
      <Header
        right={
          <Link href="/paper/" className="text-[#09090b] hover:opacity-70 transition-opacity font-medium">
            All ideas
          </Link>
        }
      />

      <main className="flex-1 w-full max-w-[1160px] mx-auto px-5 sm:px-8 pt-6 pb-16 lg:pt-12 grid grid-cols-1 lg:grid-cols-[1fr_1.05fr] gap-12 lg:gap-14 items-start">
        <section className="max-w-[460px] pt-2 lg:pt-8">
          <h1
            className="pp-serif text-[#09090b] m-0"
            style={{ fontSize: "clamp(42px, 6.2vw, 70px)" }}
          >
            Papers that explain themselves.
          </h1>
          <p className="mt-6 text-[18px] leading-[1.55] text-[#55555c] max-w-[38ch]">
            Drop a paper in. It reads it back, one idea at a time, and stops when you say samjha nahi.
          </p>

          <div className="mt-9">
            <DrawnCta
              label="Start with a paper"
              onClick={() => router.push("/paper/")}
            />
          </div>

          <p className="mt-4 text-[13px] text-[#55555c]">
            No sign-up. It starts reading while you wait.
          </p>
        </section>

        <section aria-label="Paper ideas preview" className="w-full pt-2">
          <div className="pp-pile">
            {PILE_SHEETS.map((sheet, idx) => {
              const Doodle = sheet.Doodle;
              return (
                <div
                  key={sheet.title}
                  className={`pp-wish-slot ${sheet.front ? "pp-wish-slot-front" : ""}`}
                  style={{ "--n": idx } as React.CSSProperties}
                >
                  <button
                    type="button"
                    onClick={() => router.push(sheet.href)}
                    className="pp-wish-sheet"
                    style={
                      {
                        backgroundColor: sheet.color,
                        "--tilt": sheet.tilt,
                        "--n": idx,
                      } as React.CSSProperties
                    }
                  >
                    <div className="pr-3">
                      <span className="pp-serif block text-[24px] sm:text-[28px] text-[#09090b]">
                        {sheet.title}
                      </span>
                      <span className="pp-wish-note block mt-2 text-[14px] text-[#09090b]/75 leading-snug max-w-[26ch]">
                        {sheet.note}
                      </span>
                    </div>
                    <Doodle size={64} delayIndex={idx} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
