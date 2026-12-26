"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { RoughIcon, RoughIconName } from "@/components/RoughIcons";
import { readProgress } from "@/lib/audio";
import { playCardHover, playCardOpen, readSfxEnabled, writeSfxEnabled } from "@/lib/sound";

type LibraryPaper = {
  id: string;
  meta: string;
  title: string;
  peek: string;
  leftFooter: string;
  rightFooter: string;
  progress: number;
  color: string;
  rotate: string;
  offsetTop: string;
  icon: RoughIconName;
  ready: boolean;
};

const LIBRARY_PAPERS: LibraryPaper[] = [
  {
    id: "attention-story",
    meta: "ARXIV · 1706.03762",
    title: "Attention Is All You Need",
    peek: "Recurrence hata, attention laao.",
    leftFooter: "3 / 3 ideas",
    rightFooter: "done",
    progress: 1,
    color: "#d5ee84",
    rotate: "-2deg",
    offsetTop: "0px",
    icon: "ear",
    ready: true,
  },
  {
    id: "lora",
    meta: "ARXIV · 2106.09685",
    title: "LoRA",
    peek: "Model freeze karo, chhota delta seekho.",
    leftFooter: "2 / 4 ideas",
    rightFooter: "4 min left",
    progress: 0.5,
    color: "#a9d6ff",
    rotate: "1.2deg",
    offsetTop: "20px",
    icon: "pencil",
    ready: false,
  },
  {
    id: "cot",
    meta: "ARXIV · 2201.11903",
    title: "Chain-of-Thought",
    peek: "Pehle steps likhwao, phir jawab.",
    leftFooter: "0 / 5 ideas",
    rightFooter: "9 min",
    progress: 0,
    color: "#ffb7d3",
    rotate: "-1deg",
    offsetTop: "-6px",
    icon: "chart",
    ready: false,
  },
];

export default function LibraryPage() {
  const router = useRouter();
  const [toast, setToast] = useState("");
  const [soundOn, setSoundOn] = useState(true);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setSoundOn(readSfxEnabled());
  }, []);

  const toggleSound = () => {
    setSoundOn((prev) => {
      const next = !prev;
      writeSfxEnabled(next);
      if (next) playCardHover(1, true);
      return next;
    });
  };

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 2800);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleCardClick = (item: LibraryPaper) => {
    if (!item.ready) {
      playCardHover(0, soundOn);
      showToast("Ye paper jald aa raha hai");
      return;
    }
    playCardOpen(soundOn);
    const prog = readProgress(item.id);
    const saved = Math.max(0, prog.i || 0);
    router.push(saved > 0 ? `/read/?i=${saved}` : "/read/");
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

      <main className="flex-1 w-full max-w-[1120px] mx-auto px-5 sm:px-8 pt-10 sm:pt-14 pb-16">
        <h1
          className="pp-serif text-[#09090b] m-0"
          style={{ fontSize: "clamp(34px, 4vw, 48px)", letterSpacing: "-0.03em" }}
        >
          All ideas
        </h1>
        <p className="mt-2.5 text-[15px] text-[#55555c] m-0">
          4 papers, 14 ideas, sab tumhare pace pe.
        </p>

        <section className="pp-library-grid" aria-label="Paper library">
          {LIBRARY_PAPERS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onMouseEnter={() => playCardHover(idx, soundOn)}
              onClick={() => handleCardClick(item)}
              className="pp-card pp-lib-card pp-card-in"
              style={
                {
                  backgroundColor: item.color,
                  marginTop: item.offsetTop,
                  "--rest-transform": `rotate(${item.rotate})`,
                  "--i": idx,
                } as React.CSSProperties
              }
            >
              <RoughIcon name={item.icon} className="pp-card-icon" />

              <div>
                <p className="pp-meta m-0">{item.meta}</p>
                <h2 className="pp-serif pp-card-title text-[23px] leading-[1.08] text-[#09090b] mt-2 mb-0">
                  {item.title}
                </h2>
                <p className="mt-3.5 text-[13px] leading-[1.45] text-[#09090b]/75 m-0">
                  {item.peek}
                </p>
              </div>

              <div className="pt-4 w-full">
                {/* Card status: 6px solid dot + Ready, or hollow dot + Aa raha hai */}
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#09090b]/80 mb-2.5">
                  <span
                    aria-hidden="true"
                    className={
                      item.ready
                        ? "w-[6px] h-[6px] rounded-full bg-[#09090b] inline-block shrink-0"
                        : "w-[6px] h-[6px] rounded-full border-[1.5px] border-[#09090b] bg-transparent inline-block shrink-0"
                    }
                  />
                  <span>{item.ready ? "Ready" : "Aa raha hai"}</span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#09090b]/65 mb-2">
                  <span>{item.leftFooter}</span>
                  <span>{item.rightFooter}</span>
                </div>
                <div className="h-[3px] w-full rounded-full bg-[#09090b]/15 overflow-hidden">
                  <div
                    className="h-full bg-[#09090b] rounded-full"
                    style={{ width: `${Math.round(item.progress * 100)}%` }}
                  />
                </div>
              </div>
            </button>
          ))}

          {/* Fourth tile: dashed "Naya paper daalo" */}
          <button
            type="button"
            onClick={() => showToast("Ye paper jald aa raha hai")}
            className="pp-lib-dashed pp-card-in"
            style={
              {
                marginTop: "10px",
                "--rest-transform": "rotate(2deg)",
                "--i": LIBRARY_PAPERS.length,
              } as React.CSSProperties
            }
          >
            <span className="w-10 h-10 rounded-full bg-[#09090b] text-[#fdf9ef] inline-flex items-center justify-center text-[22px] leading-none">
              +
            </span>
            <span className="text-[13px] text-[#55555c] font-medium">
              Naya paper daalo
            </span>
          </button>
        </section>

        {toast && (
          <div role="status" aria-live="polite" className="pp-toast">
            {toast}
          </div>
        )}
      </main>
    </div>
  );
}
