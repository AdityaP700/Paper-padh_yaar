"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Header } from "@/components/Header";
import { CheckMarkDoodle, OpenBookDoodle } from "@/components/Doodles";
import { SketchButton } from "@/components/SketchButton";
import {
  formatTime,
  loadPaperBundle,
  PaperData,
  PeaksData,
  readProgress,
  writeProgress,
} from "@/lib/audio";

function PaperPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const mode = params.get("p") === "full" ? "full" : "story";

  const [paper, setPaper] = useState<PaperData | null>(null);
  const [peaks, setPeaks] = useState<PeaksData | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [floodIdx, setFloodIdx] = useState<number | null>(null);
  const [floodOrigin, setFloodOrigin] = useState({ x: "14%", y: "50%" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadPaperBundle(mode)
      .then((b) => {
        if (!alive) return;
        setPaper(b.paper);
        setPeaks(b.peaks);
        const prog = readProgress(b.paper.id);
        const clamped = Math.max(0, Math.min(b.paper.pieces.length - 1, prog.i));
        setCurrentIdx(clamped);
      })
      .catch((e) => {
        if (alive) setError(String(e));
      });
    return () => {
      alive = false;
    };
  }, [mode]);

  const totalSec = useMemo(() => {
    if (!paper || !peaks) return 0;
    return paper.pieces.reduce((sum, p) => sum + (p.audio ? peaks.durations[p.audio] || 0 : 0), 0);
  }, [paper, peaks]);

  const handleSelectRow = (idx: number, e: React.MouseEvent<HTMLButtonElement>) => {
    if (!paper) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = `${Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100)}%`;
    const y = `${Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * 100)}%`;
    setFloodOrigin({ x, y });
    setFloodIdx(idx);
    setCurrentIdx(idx);
    const prev = readProgress(paper.id);
    writeProgress(paper.id, { ...prev, i: idx });
    const q = mode === "full" ? `?p=full&i=${idx}` : `?i=${idx}`;
    setTimeout(() => router.push(`/read/${q}`), 220);
  };

  const continueQuery = mode === "full" ? `?p=full&i=${currentIdx}` : `?i=${currentIdx}`;
  const switchHref = mode === "full" ? "/paper/" : "/paper/?p=full";

  return (
    <div className="min-h-dvh bg-white text-[#09090b] flex flex-col">
      <Header
        right={
          <div className="flex items-center gap-4">
            <Link href={switchHref} className="text-[#55555c] hover:text-[#09090b] transition-colors">
              {mode === "full" ? "5 minute version" : "Full paper (45m)"}
            </Link>
            <Link href={`/read/${continueQuery}`} className="text-[#09090b] font-medium hover:opacity-70">
              Reading now
            </Link>
          </div>
        }
      />

      <main className="flex-1 w-full max-w-[960px] mx-auto px-4 sm:px-8 pt-2 pb-16">
        <section className="pp-sheet pp-sheet-enter bg-[#a9d6ff] px-6 py-8 sm:px-12 sm:py-11">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1
                className="pp-serif text-[#09090b] m-0"
                style={{ fontSize: "clamp(34px, 4.8vw, 54px)" }}
              >
                {paper ? paper.title.replace(/, the 5 minute version$/i, "") : "Attention Is All You Need"}
              </h1>
              <p className="mt-3 text-[13px] text-[#09090b]/70 pp-ui-label tabular-nums">
                {paper
                  ? `${paper.pieces.length} ideas · ${formatTime(totalSec)} · heard ${currentIdx} of ${paper.pieces.length}`
                  : "Loading ideas…"}
              </p>
            </div>
            <OpenBookDoodle size={62} delayIndex={0} />
          </div>

          <div className="mt-6">
            <SketchButton
              onClick={() => router.push(`/read/${continueQuery}`)}
              className="px-5"
            >
              {currentIdx > 0 ? `Continue at idea ${currentIdx + 1}` : "Start at idea 1"}
            </SketchButton>
          </div>

          {error && <p className="mt-6 text-[14px] text-[#09090b]">{error}</p>}

          <div className="mt-8 border-t border-[#09090b]/12" role="list" aria-label="Paper ideas">
            {paper?.pieces.map((piece, idx) => {
              const isActive = idx === currentIdx;
              const isFlooding = idx === floodIdx;
              const isHeard = idx < currentIdx;
              const dur = piece.audio && peaks ? peaks.durations[piece.audio] : 0;

              return (
                <button
                  key={piece.id}
                  type="button"
                  role="listitem"
                  aria-current={isActive ? "step" : undefined}
                  onClick={(e) => handleSelectRow(idx, e)}
                  className={`pp-choice-row ${isActive ? "pp-choice-row-active" : ""}`}
                  style={
                    {
                      "--n": Math.min(idx, 12),
                      "--ink-x": floodOrigin.x,
                      "--ink-y": floodOrigin.y,
                    } as React.CSSProperties
                  }
                >
                  {isFlooding && <span className="pp-choice-row-flood" aria-hidden="true" />}
                  <div className="relative z-10 flex items-baseline gap-4 pr-4 min-w-0">
                    <span
                      className={`text-[13px] tabular-nums w-6 shrink-0 ${
                        isActive ? "text-white/75" : "text-[#09090b]/55"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span
                      className={`pp-serif text-[20px] truncate ${
                        isActive ? "text-white" : isHeard ? "text-[#09090b]/52" : "text-[#09090b]"
                      }`}
                    >
                      {piece.section}
                    </span>
                  </div>
                  <div className="relative z-10 flex items-center gap-3 shrink-0">
                    <span
                      className={`text-[13px] tabular-nums ${
                        isActive ? "text-white/80" : "text-[#09090b]/55"
                      }`}
                    >
                      {dur ? formatTime(dur) : ""}
                    </span>
                    {isActive && <CheckMarkDoodle className="text-white" />}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}

export default function PaperPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-white" />}>
      <PaperPageInner />
    </Suspense>
  );
}
