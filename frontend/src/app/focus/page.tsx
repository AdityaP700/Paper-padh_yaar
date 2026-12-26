"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PageWordmarkIcon } from "@/components/Doodles";
import { Waveform } from "@/components/Waveform";
import {
  activeSentenceIndex,
  ClipRef,
  decodePeaksFromUrl,
  formatTime,
  loadPaperBundle,
  PaperData,
  PeaksData,
  readPrefs,
  readProgress,
  splitSentences,
  writeProgress,
} from "@/lib/audio";

function FocusPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const mode = params.get("p") === "full" ? "full" : "story";
  const paramIndex = params.get("i");

  const [paper, setPaper] = useState<PaperData | null>(null);
  const [peaksData, setPeaksData] = useState<PeaksData | null>(null);
  const [base, setBase] = useState("/story/");
  const [idx, setIdx] = useState(0);
  const [activeClip, setActiveClip] = useState<ClipRef | null>(null);
  const [clipPeaks, setClipPeaks] = useState<number[]>([]);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [calm, setCalm] = useState(false);
  const [pressedKey, setPressedKey] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const runRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const speedRef = useRef(speed);
  const calmRef = useRef(calm);
  speedRef.current = speed;
  calmRef.current = calm;

  const stopAudio = useCallback(() => {
    runRef.current += 1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlaying(false);
  }, []);

  useEffect(() => {
    const prefs = readPrefs();
    setSpeed(prefs.speed);
    setCalm(prefs.calm);

    let alive = true;
    loadPaperBundle(mode).then((b) => {
      if (!alive) return;
      setPaper(b.paper);
      setPeaksData(b.peaks);
      setBase(b.base);
      const prog = readProgress(b.paper.id);
      const initial =
        paramIndex !== null && !Number.isNaN(Number(paramIndex))
          ? Math.max(0, Math.min(b.paper.pieces.length - 1, Number(paramIndex)))
          : Math.max(0, Math.min(b.paper.pieces.length - 1, prog.i));
      setIdx(initial);
    });

    return () => {
      alive = false;
      stopAudio();
    };
  }, [mode, paramIndex, stopAudio]);

  const currentPiece = paper?.pieces[idx] ?? null;

  useEffect(() => {
    const clip = activeClip || currentPiece;
    if (!clip) return;
    const audioKey = (calm && clip.calm) || clip.audio || "";
    const url = audioKey ? `${base}${audioKey}` : "";
    if (audioKey && peaksData?.durations[audioKey]) {
      setDuration(peaksData.durations[audioKey]);
    }
    if (audioKey && peaksData?.peaks[audioKey]) {
      setClipPeaks(peaksData.peaks[audioKey]);
    } else if (url) {
      decodePeaksFromUrl(url, 200).then((p) => setClipPeaks(p)).catch(() => setClipPeaks([]));
    }
  }, [currentPiece, activeClip, calm, base, peaksData]);

  const playClip = useCallback(
    (clip: ClipRef) => {
      stopAudio();
      const myRun = runRef.current;
      const audioKey = (calmRef.current && clip.calm) || clip.audio || "";
      if (!audioKey) return;
      const url = `${base}${audioKey}`;
      const a = new Audio(url);
      audioRef.current = a;
      a.playbackRate = speedRef.current;

      const tick = () => {
        if (runRef.current !== myRun) return;
        setCurrentTime(a.currentTime);
        if (Number.isFinite(a.duration) && a.duration > 0) setDuration(a.duration);
        if (!a.paused && !a.ended) rafRef.current = requestAnimationFrame(tick);
      };

      a.onloadedmetadata = () => {
        if (runRef.current === myRun && Number.isFinite(a.duration) && a.duration > 0) {
          setDuration(a.duration);
        }
      };
      a.ontimeupdate = () => {
        if (runRef.current === myRun) setCurrentTime(a.currentTime);
      };
      a.onended = () => {
        if (runRef.current === myRun) setPlaying(false);
      };
      a.play().then(() => {
        if (runRef.current !== myRun) {
          a.pause();
          return;
        }
        setPlaying(true);
        rafRef.current = requestAnimationFrame(tick);
      }).catch(() => setPlaying(false));
    },
    [base, stopAudio]
  );

  const togglePlay = useCallback(() => {
    const clip = activeClip || currentPiece;
    if (!clip) return;
    if (!audioRef.current) {
      playClip(clip);
      return;
    }
    if (audioRef.current.paused) {
      audioRef.current.play().then(() => {
        setPlaying(true);
        const myRun = runRef.current;
        const tick = () => {
          if (runRef.current !== myRun || !audioRef.current) return;
          setCurrentTime(audioRef.current.currentTime);
          if (!audioRef.current.paused && !audioRef.current.ended) {
            rafRef.current = requestAnimationFrame(tick);
          }
        };
        rafRef.current = requestAnimationFrame(tick);
      });
    } else {
      audioRef.current.pause();
      setPlaying(false);
    }
  }, [activeClip, currentPiece, playClip]);

  const handleSamjha = useCallback(() => {
    if (!currentPiece) return;
    const clip = currentPiece.again || currentPiece;
    setActiveClip(currentPiece.again ? clip : null);
    setCurrentTime(0);
    playClip(clip);
  }, [currentPiece, playClip]);

  const handleNextHard = useCallback(() => {
    if (!paper) return;
    const found = paper.pieces.findIndex((p, n) => n > idx && p.level >= 4);
    if (found >= 0) {
      setIdx(found);
      setActiveClip(null);
      setCurrentTime(0);
      const prev = readProgress(paper.id);
      writeProgress(paper.id, { ...prev, i: found });
      playClip(paper.pieces[found]);
    }
  }, [paper, idx, playClip]);

  const leaveFocus = useCallback(() => {
    stopAudio();
    const q = mode === "full" ? `?p=full&i=${idx}` : `?i=${idx}`;
    router.push(`/read/${q}`);
  }, [stopAudio, mode, idx, router]);

  const handleSeek = useCallback(
    (ratio: number) => {
      if (!duration) return;
      const t = ratio * duration;
      setCurrentTime(t);
      if (audioRef.current) {
        audioRef.current.currentTime = t;
      }
    },
    [duration]
  );

  const flashKey = (k: string) => {
    setPressedKey(k);
    setTimeout(() => setPressedKey((cur) => (cur === k ? null : cur)), 140);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === " ") {
        e.preventDefault();
        flashKey("space");
        togglePlay();
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        flashKey("s");
        handleSamjha();
      } else if (e.key.toLowerCase() === "j") {
        e.preventDefault();
        flashKey("j");
        handleNextHard();
      } else if (e.key === "Escape") {
        e.preventDefault();
        flashKey("esc");
        leaveFocus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePlay, handleSamjha, handleNextHard, leaveFocus]);

  const sentences = useMemo(
    () => splitSentences((activeClip || currentPiece)?.text || ""),
    [activeClip, currentPiece]
  );
  const activeIdx = useMemo(() => {
    if (sentences.length === 0) return 0;
    const raw = activeSentenceIndex(sentences, currentTime, duration);
    // When paused at start on a multi-sentence clip, show sentence 0 as current (or sentence 1 if user seeks)
    return Math.max(0, Math.min(sentences.length - 1, raw));
  }, [sentences, currentTime, duration]);

  const prevLine = activeIdx > 0 ? sentences[activeIdx - 1] : "";
  const currLine = sentences[activeIdx] || "";
  const nextLine = activeIdx < sentences.length - 1 ? sentences[activeIdx + 1] : "";
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div className="min-h-dvh bg-white p-[14px] flex flex-col">
      <div className="flex-1 pp-sheet pp-sheet-enter bg-[#a5e8c4] px-6 py-6 sm:px-10 sm:py-8 flex flex-col justify-between">
        {/* Top bar */}
        <header className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[#09090b] no-underline hover:opacity-80"
          >
            <PageWordmarkIcon />
            <span className="pp-serif text-[20px]">Paper Padh, Yaar</span>
          </Link>
          <span className="text-[13px] text-[#09090b]/70 pp-ui-label tabular-nums">
            Focus · {speed.toFixed(1)}x
          </span>
        </header>

        {/* Center 3 serif lines */}
        <main className="my-auto py-8 max-w-[660px] mx-auto w-full flex flex-col gap-5 sm:gap-6">
          <p
            className="pp-serif m-0 text-[#09090b]/30"
            style={{ fontSize: "clamp(30px, 3.6vw, 42px)", lineHeight: 1.18 }}
          >
            {prevLine || "\u00A0"}
          </p>

          <div>
            <p
              className="pp-serif pp-mark-focus m-0"
              style={{ fontSize: "clamp(30px, 3.6vw, 42px)", lineHeight: 1.18 }}
            >
              {currLine || "Loading…"}
            </p>
          </div>

          <p
            className="pp-serif m-0 text-[#09090b]/55"
            style={{ fontSize: "clamp(30px, 3.6vw, 42px)", lineHeight: 1.18 }}
          >
            {nextLine || "\u00A0"}
          </p>
        </main>

        {/* Bottom waveform + tactile keys */}
        <footer className="max-w-[780px] mx-auto w-full flex flex-col items-center gap-4 pt-4">
          <div className="w-full flex items-center gap-3">
            <Waveform
              peaks={clipPeaks}
              progress={progress}
              duration={duration}
              onSeek={handleSeek}
              bars={100}
              height={28}
            />
            <span className="text-[12px] text-[#09090b]/70 tabular-nums shrink-0">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={togglePlay}
              data-pressed={pressedKey === "space"}
              className="pp-key"
            >
              <strong className="font-semibold">space</strong>
              <span className="text-[#55555c]">{playing ? "pause" : "play"}</span>
            </button>
            <button
              type="button"
              onClick={handleSamjha}
              data-pressed={pressedKey === "s"}
              className="pp-key"
            >
              <strong className="font-semibold">s</strong>
              <span className="text-[#55555c]">samjha nahi</span>
            </button>
            <button
              type="button"
              onClick={handleNextHard}
              data-pressed={pressedKey === "j"}
              className="pp-key"
            >
              <strong className="font-semibold">j</strong>
              <span className="text-[#55555c]">next hard part</span>
            </button>
            <button
              type="button"
              onClick={leaveFocus}
              data-pressed={pressedKey === "esc"}
              className="pp-key"
            >
              <strong className="font-semibold">esc</strong>
              <span className="text-[#55555c]">leave</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default function FocusPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-white" />}>
      <FocusPageInner />
    </Suspense>
  );
}
