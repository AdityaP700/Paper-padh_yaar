"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Header } from "@/components/Header";
import { RoughIcon, RoughIconName } from "@/components/RoughIcons";
import { Waveform } from "@/components/Waveform";
import {
  ClipRef,
  decodePeaksFromUrl,
  formatTime,
  loadPaperBundle,
  PaperData,
  PeaksData,
  Piece,
  playGraphNotes,
  playQuizBlip,
  readPrefs,
  readProgress,
  SPEEDS,
  splitSentences,
  writePrefs,
  writeProgress,
} from "@/lib/audio";
import { playLineTap, readSfxEnabled } from "@/lib/sound";

const IDEA_ICONS: RoughIconName[] = ["ear", "wave", "book"];

function ReaderPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const mode = params.get("p") === "full" ? "full" : "story";
  const paramIndex = params.get("i");
  const initialTap = params.get("tap") === "1";

  const [paper, setPaper] = useState<PaperData | null>(null);
  const [peaksData, setPeaksData] = useState<PeaksData | null>(null);
  const [base, setBase] = useState("/story/");
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState<Record<string, number>>({});
  const [rematchQueue, setRematchQueue] = useState<Piece[]>([]);
  const [inRematch, setInRematch] = useState(false);
  const [finished, setFinished] = useState(false);

  // Playback state
  const [activeClip, setActiveClip] = useState<ClipRef | null>(null);
  const [activeAudioUrl, setActiveAudioUrl] = useState("");
  const [clipPeaks, setClipPeaks] = useState<number[]>([]);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [audioFailed, setAudioFailed] = useState(false);
  const [inlineNote, setInlineNote] = useState("");
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizPicked, setQuizPicked] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [copied, setCopied] = useState(false);

  // Line Tap state: tapOpen controls popover visibility; washedClauseIdx stays washed until idea changes
  const [tapOpen, setTapOpen] = useState(initialTap);
  const [washedClauseIdx, setWashedClauseIdx] = useState<number | null>(initialTap ? 0 : null);

  // Preferences
  const [calm, setCalm] = useState(false);
  const [lettersOn, setLettersOn] = useState(true);
  const [speed, setSpeed] = useState<number>(1);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const runRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const speedRef = useRef(speed);
  const calmRef = useRef(calm);
  const currentTimeRef = useRef(currentTime);
  const playheadsRef = useRef<Record<string, number>>({});
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const activeIdeaBtnRef = useRef<HTMLButtonElement | null>(null);

  speedRef.current = speed;
  calmRef.current = calm;
  currentTimeRef.current = currentTime;

  const announce = useCallback((msg: string) => {
    setStatusMsg("");
    setTimeout(() => setStatusMsg(msg), 25);
  }, []);

  const stopAudio = useCallback(() => {
    runRef.current += 1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.ontimeupdate = null;
      audioRef.current = null;
    }
    setPlaying(false);
  }, []);

  // Load paper & preferences once per mode
  useEffect(() => {
    const prefs = readPrefs();
    setCalm(prefs.calm);
    setLettersOn(prefs.lettersOn);
    setSpeed(prefs.speed);

    let alive = true;
    loadPaperBundle(mode)
      .then((b) => {
        if (!alive) return;
        setPaper(b.paper);
        setPeaksData(b.peaks);
        setBase(b.base);
        const prog = readProgress(b.paper.id);
        setScore(prog.score);
        const requested =
          paramIndex !== null && !Number.isNaN(Number(paramIndex))
            ? Number(paramIndex)
            : prog.i;
        const clamped = Math.max(0, Math.min(b.paper.pieces.length - 1, requested));
        // Guard against empty initial idea
        const validIdx = b.paper.pieces[clamped]?.text?.trim()
          ? clamped
          : Math.max(0, b.paper.pieces.findIndex((p) => p.text?.trim()));
        setIdx(validIdx);
        writeProgress(b.paper.id, { i: validIdx, score: prog.score });
      })
      .catch((e) => {
        if (alive) announce(`Could not load paper: ${String(e)}`);
      });

    return () => {
      alive = false;
      stopAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Sync browser Back / Forward (?i=N) smoothly with saved playhead & cleared tap state
  useEffect(() => {
    if (!paper || paramIndex === null) return;
    const parsed = Number(paramIndex);
    if (Number.isNaN(parsed)) return;
    const clamped = Math.max(0, Math.min(paper.pieces.length - 1, parsed));
    if (clamped === idx) return;

    const candidate = paper.pieces[clamped];
    if (!candidate || !candidate.text?.trim() || !candidate.audio) {
      setInlineNote("Ye idea abhi load ho raha hai");
      return;
    }

    // Save current idea's playhead before switching
    const prevPiece = paper.pieces[idx];
    if (prevPiece) {
      playheadsRef.current[prevPiece.id] = currentTimeRef.current;
    }
    stopAudio();
    setInlineNote("");
    setAudioFailed(false);
    setTapOpen(false);
    setWashedClauseIdx(null);
    setQuizOpen(false);
    setQuizPicked(null);
    setActiveClip(null);
    setFinished(false);
    setIdx(clamped);
    setCurrentTime(playheadsRef.current[candidate.id] || 0);
    writeProgress(paper.id, { i: clamped, score });
  }, [paramIndex, paper, idx, stopAudio, score]);

  // Persist prefs
  useEffect(() => {
    writePrefs({ calm, lettersOn, speed });
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [calm, lettersOn, speed]);

  // Scroll active idea into view inside left card on every idea change
  useEffect(() => {
    activeIdeaBtnRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [idx, paper]);

  // Click outside popover closes it without touching playhead or audio
  useEffect(() => {
    if (!tapOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (target.closest("[data-tappable-clause='true']")) return;
      setTapOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [tapOpen]);

  const currentPiece = paper?.pieces[idx] ?? null;

  // Load real peaks & duration for current clip (never resets playhead when toggling tapOpen!)
  useEffect(() => {
    const clip = activeClip || currentPiece;
    if (!clip) return;
    const audioKey = (calm && clip.calm) || clip.audio || "";
    const url = audioKey ? `${base}${audioKey}` : "";
    setActiveAudioUrl(url);
    const knownDur = audioKey && peaksData ? peaksData.durations[audioKey] || 0 : 0;
    if (knownDur) setDuration(knownDur);

    if (audioKey && peaksData?.peaks[audioKey]) {
      setClipPeaks(peaksData.peaks[audioKey]);
    } else if (url) {
      decodePeaksFromUrl(url, 200).then((p) => setClipPeaks(p)).catch(() => setClipPeaks([]));
    } else {
      setClipPeaks([]);
    }
  }, [currentPiece, activeClip, calm, base, peaksData]);

  const playClip = useCallback(
    (clip: ClipRef, startAtSec = 0): Promise<boolean> => {
      stopAudio();
      const myRun = runRef.current;
      const audioKey = (calmRef.current && clip.calm) || clip.audio || "";
      if (!audioKey) {
        setAudioFailed(true);
        announce("audio nahi mila");
        return Promise.resolve(false);
      }
      setAudioFailed(false);
      const url = `${base}${audioKey}`;
      setActiveAudioUrl(url);
      if (peaksData?.peaks[audioKey]) {
        setClipPeaks(peaksData.peaks[audioKey]);
      } else {
        decodePeaksFromUrl(url, 200).then((p) => {
          if (runRef.current === myRun) setClipPeaks(p);
        });
      }

      return new Promise((resolve) => {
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
          if (runRef.current !== myRun) return;
          if (Number.isFinite(a.duration) && a.duration > 0) {
            setDuration(a.duration);
            if (startAtSec > 0 && startAtSec < a.duration) {
              a.currentTime = startAtSec;
              setCurrentTime(startAtSec);
            }
          }
        };
        a.ontimeupdate = () => {
          if (runRef.current !== myRun) return;
          setCurrentTime(a.currentTime);
        };
        a.onended = () => {
          if (runRef.current !== myRun) return resolve(false);
          setPlaying(false);
          setCurrentTime(a.duration || duration);
          resolve(true);
        };
        a.onerror = () => {
          if (runRef.current !== myRun) return resolve(false);
          setPlaying(false);
          setAudioFailed(true);
          announce("audio nahi mila");
          resolve(false);
        };

        a.play()
          .then(() => {
            if (runRef.current !== myRun) {
              a.pause();
              return resolve(false);
            }
            if (startAtSec > 0 && Number.isFinite(a.duration) && startAtSec < a.duration) {
              a.currentTime = startAtSec;
              setCurrentTime(startAtSec);
            }
            setPlaying(true);
            rafRef.current = requestAnimationFrame(tick);
          })
          .catch(() => {
            if (runRef.current === myRun) {
              setPlaying(false);
              announce("Press Play or Space to start audio.");
            }
            resolve(false);
          });
      });
    },
    [base, peaksData, stopAudio, announce, duration]
  );

  const startQuiz = useCallback(
    async (piece: Piece) => {
      if (!piece.quiz) return;
      setQuizOpen(true);
      setQuizPicked(null);
      if (piece.quiz.audio) {
        await playClip({
          text: `${piece.quiz.q} ${piece.quiz.options.map((o, k) => `${k + 1}. ${o}.`).join(" ")}`,
          audio: piece.quiz.audio,
        });
      }
    },
    [playClip]
  );

  const finishOrRematch = useCallback(
    (latestScore: Record<string, number>) => {
      if (!paper) return;
      const missed = paper.pieces.filter((p) => p.quiz && latestScore[p.id] === 0);
      if (missed.length > 0 && !inRematch) {
        setInRematch(true);
        setRematchQueue(missed);
        const first = missed[0];
        const firstIdx = paper.pieces.indexOf(first);
        setIdx(firstIdx);
        setQuizOpen(false);
        setQuizPicked(null);
        const clip = first.again || first;
        setActiveClip(clip);
        playClip(clip).then((ok) => {
          if (ok) startQuiz(first);
        });
        return;
      }
      stopAudio();
      setInRematch(false);
      setFinished(true);
    },
    [paper, inRematch, playClip, startQuiz, stopAudio]
  );

  const goTo = useCallback(
    async (
      targetIdx: number,
      autoPlay: boolean,
      options?: { pushHistory?: boolean; restorePlayhead?: boolean }
    ) => {
      if (!paper) return;

      if (targetIdx < 0) {
        // From idea 1, back returns to library
        stopAudio();
        router.push("/paper/");
        return;
      }
      if (targetIdx >= paper.pieces.length) {
        finishOrRematch(score);
        return;
      }

      // Guard: never render an idea with no sentence or no audio
      const candidate = paper.pieces[targetIdx];
      if (!candidate || !candidate.text?.trim() || !candidate.audio) {
        setInlineNote("Ye idea abhi load ho raha hai");
        announce("Ye idea abhi load ho raha hai");
        return;
      }

      // Save current playhead before leaving
      const prevPiece = paper.pieces[idx];
      if (prevPiece) {
        playheadsRef.current[prevPiece.id] = currentTimeRef.current;
      }

      stopAudio();
      setInlineNote("");
      setAudioFailed(false);
      setQuizOpen(false);
      setQuizPicked(null);
      setActiveClip(null);
      setTapOpen(false);
      setWashedClauseIdx(null);
      setFinished(false);

      const savedTime = options?.restorePlayhead ? playheadsRef.current[candidate.id] || 0 : 0;
      setIdx(targetIdx);
      setCurrentTime(savedTime);
      writeProgress(paper.id, { i: targetIdx, score });

      if (options?.pushHistory !== false) {
        const nextUrl = mode === "full" ? `/read/?p=full&i=${targetIdx}` : `/read/?i=${targetIdx}`;
        router.push(nextUrl, { scroll: false });
      }

      if (!autoPlay) return;

      const finishedClip = await playClip(candidate, savedTime);
      if (!finishedClip) return;
      if (candidate.quiz && score[candidate.id] === undefined) {
        await startQuiz(candidate);
        return;
      }
      if (candidate.notes) {
        const myRun = runRef.current;
        const ok = await playGraphNotes(candidate.notes, announce, () => runRef.current !== myRun);
        if (!ok) return;
      }
      goTo(targetIdx + 1, true);
    },
    [paper, idx, stopAudio, router, finishOrRematch, score, announce, mode, playClip, startQuiz]
  );

  const handleBack = useCallback(() => {
    if (idx <= 0) {
      stopAudio();
      router.push("/paper/");
      return;
    }
    goTo(idx - 1, false, { pushHistory: true, restorePlayhead: true });
  }, [idx, stopAudio, router, goTo]);

  const handleForward = useCallback(() => {
    goTo(idx + 1, true, { pushHistory: true, restorePlayhead: false });
  }, [idx, goTo]);

  const handleAnswer = useCallback(
    async (optIdx: number) => {
      if (!currentPiece?.quiz || !paper || quizPicked !== null) return;
      stopAudio();
      setQuizPicked(optIdx);
      const ok = optIdx === currentPiece.quiz.answer;
      playQuizBlip(ok, calmRef.current);

      const nextScore = { ...score };
      if (!inRematch) {
        nextScore[currentPiece.id] = ok ? 1 : 0;
      } else if (ok) {
        nextScore[currentPiece.id] = 2;
      }
      setScore(nextScore);
      writeProgress(paper.id, { i: idx, score: nextScore });

      const fb = ok ? currentPiece.quiz.right : currentPiece.quiz.wrong;
      const done = await playClip(fb);
      if (!done) return;

      if (!inRematch) {
        goTo(idx + 1, true);
      } else {
        const rest = rematchQueue.slice(1);
        setRematchQueue(rest);
        if (rest.length === 0) {
          setInRematch(false);
          setFinished(true);
        } else {
          const nxt = rest[0];
          const nxtIdx = paper.pieces.indexOf(nxt);
          setIdx(nxtIdx);
          setQuizOpen(false);
          setQuizPicked(null);
          const clip = nxt.again || nxt;
          setActiveClip(clip);
          const ok2 = await playClip(clip);
          if (ok2) await startQuiz(nxt);
        }
      }
    },
    [currentPiece, paper, quizPicked, stopAudio, score, inRematch, idx, playClip, goTo, rematchQueue, startQuiz]
  );

  const handlePlayPause = useCallback(() => {
    if (!currentPiece || audioFailed) return;
    if (!audioRef.current) {
      playClip(activeClip || currentPiece, currentTimeRef.current);
      return;
    }
    if (audioRef.current.paused) {
      audioRef.current
        .play()
        .then(() => {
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
        })
        .catch(() => {
          setAudioFailed(true);
        });
    } else {
      audioRef.current.pause();
      setPlaying(false);
    }
  }, [currentPiece, audioFailed, activeClip, playClip]);

  const handleSeek = useCallback(
    (ratio: number) => {
      if (!duration) return;
      const nextTime = ratio * duration;
      setCurrentTime(nextTime);
      if (currentPiece) {
        playheadsRef.current[currentPiece.id] = nextTime;
      }
      if (audioRef.current) {
        audioRef.current.currentTime = nextTime;
      } else if (activeAudioUrl) {
        const a = new Audio(activeAudioUrl);
        a.playbackRate = speedRef.current;
        a.onloadedmetadata = () => {
          a.currentTime = nextTime;
          setDuration(a.duration || duration);
        };
        a.onerror = () => setAudioFailed(true);
        audioRef.current = a;
      }
    },
    [duration, activeAudioUrl, currentPiece]
  );

  const handleSamjhaNahi = useCallback(async () => {
    if (!currentPiece) return;
    if (!currentPiece.again) {
      playClip(currentPiece, 0);
      return;
    }
    const savedTime = currentTimeRef.current;
    const wasPlaying = playing;
    const done = await playClip(currentPiece.again, 0);
    if (!done) return;
    // Restore main clip at its exact saved playhead after explanation finishes
    if (wasPlaying) {
      playClip(currentPiece, savedTime);
    } else {
      setCurrentTime(savedTime);
    }
  }, [currentPiece, playing, playClip]);

  const handleNextHard = useCallback(() => {
    if (!paper) return;
    const found = paper.pieces.findIndex((p, n) => n > idx && p.level >= 4);
    if (found < 0) announce("No more hard parts.");
    else goTo(found, true);
  }, [paper, idx, announce, goTo]);

  const handleHearGraph = useCallback(async () => {
    if (!currentPiece?.notes) return;
    stopAudio();
    const myRun = runRef.current;
    await playGraphNotes(currentPiece.notes, announce, () => runRef.current !== myRun);
  }, [currentPiece, stopAudio, announce]);

  const cycleSpeed = useCallback(() => {
    setSpeed((cur) => {
      const i = SPEEDS.indexOf(cur as (typeof SPEEDS)[number]);
      return SPEEDS[(i + 1) % SPEEDS.length];
    });
  }, []);

  const toggleCalm = useCallback(() => {
    setCalm((prev) => {
      const next = !prev;
      announce(next ? "Calm mode on." : "Calm mode off.");
      return next;
    });
  }, [announce]);

  // Keyboard map: ArrowLeft/ArrowRight + full web/index.html parity
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName || "";
      if (e.key === "Escape" && tapOpen) {
        e.preventDefault();
        setTapOpen(false);
        return;
      }
      if (e.key === "ArrowLeft") {
        if (tag === "INPUT" || (e.target as HTMLElement | null)?.getAttribute("role") === "slider") return;
        e.preventDefault();
        handleBack();
        return;
      }
      if (e.key === "ArrowRight") {
        if (tag === "INPUT" || (e.target as HTMLElement | null)?.getAttribute("role") === "slider") return;
        e.preventDefault();
        handleForward();
        return;
      }
      if (e.key === " ") {
        if (/BUTTON|A|INPUT/.test(tag)) return;
        e.preventDefault();
        handlePlayPause();
        return;
      }
      if (!lettersOn) return;
      if (quizOpen && /^[1-3]$/.test(e.key)) {
        e.preventDefault();
        handleAnswer(Number(e.key) - 1);
        return;
      }
      const k = e.key.toLowerCase();
      if (k === "n") { e.preventDefault(); handleForward(); }
      else if (k === "p") { e.preventDefault(); handleBack(); }
      else if (k === "j") { e.preventDefault(); handleNextHard(); }
      else if (k === "s" || k === "?") { e.preventDefault(); setWashedClauseIdx(0); setTapOpen(true); }
      else if (k === "g") { e.preventDefault(); handleHearGraph(); }
      else if (k === "r") { e.preventDefault(); goTo(idx, true, { pushHistory: false }); }
      else if (k === "c") { e.preventDefault(); toggleCalm(); }
      else if (k === "f") {
        e.preventDefault();
        router.push(mode === "full" ? `/focus/?p=full&i=${idx}` : `/focus/?i=${idx}`);
      } else if (k === "h") {
        e.preventDefault();
        announce("Space play or pause. ArrowLeft or P back. ArrowRight or N next. J next hard part. S samjha nahi. G hear the graph. C calm mode.");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    lettersOn, quizOpen, idx, mode, router, tapOpen,
    handleBack, handleForward, handlePlayPause, handleAnswer, goTo, handleNextHard, handleHearGraph, toggleCalm, announce,
  ]);

  const displayedText = activeClip ? activeClip.text : currentPiece?.text || "";
  const sentences = useMemo(() => splitSentences(displayedText), [displayedText]);

  // Compute real speech-weighted progress [0..1] using decoded 200-bin audio peaks so pauses
  // don't race ahead of the voice and every word highlights in lockstep with real speech.
  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const speechProgress = useMemo(() => {
    if (duration <= 0 || currentTime <= 0) return 0;
    if (progress >= 1) return 1;
    if (!clipPeaks || clipPeaks.length < 10) return progress;
    const n = clipPeaks.length;
    // Floor slightly above 0 so silence still moves gently, but active speech carries the weight
    let totalW = 0;
    const cum = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) {
      const w = clipPeaks[i] > 0.08 ? 0.25 + clipPeaks[i] : 0.06;
      totalW += w;
      cum[i + 1] = totalW;
    }
    if (totalW <= 0) return progress;
    const exactBin = progress * n;
    const lo = Math.min(n - 1, Math.floor(exactBin));
    const frac = exactBin - lo;
    const val = cum[lo] + frac * (cum[lo + 1] - cum[lo]);
    return Math.max(0, Math.min(1, val / totalW));
  }, [clipPeaks, progress, duration, currentTime]);

  // Determine active sentence + exact word progress within that sentence from speechProgress
  const { headlineIdx, sentenceWordProgress } = useMemo(() => {
    if (!sentences.length) return { headlineIdx: 0, sentenceWordProgress: 0 };
    if (currentTime <= 0 || duration <= 0) {
      return { headlineIdx: 0, sentenceWordProgress: 0 };
    }
    const sizes = sentences.map((s) => Math.max(1, s.trim().length));
    const total = sizes.reduce((a, b) => a + b, 0);
    let target = speechProgress * total;
    for (let i = 0; i < sizes.length; i++) {
      if (target <= sizes[i] || i === sizes.length - 1) {
        return {
          headlineIdx: i,
          sentenceWordProgress: Math.max(0, Math.min(1, target / sizes[i])),
        };
      }
      target -= sizes[i];
    }
    return { headlineIdx: sentences.length - 1, sentenceWordProgress: 1 };
  }, [sentences, speechProgress, currentTime, duration]);

  const headlineSentence = sentences[headlineIdx] || "";
  const headlineClauses = useMemo(() => {
    const parts = headlineSentence.split(/(,\s*)/);
    const out: string[] = [];
    for (let i = 0; i < parts.length; i += 2) {
      const piece = parts[i] + (parts[i + 1] || "");
      if (piece.trim()) out.push(piece);
    }
    return out.length > 0 ? out : [headlineSentence];
  }, [headlineSentence]);

  // Flatten clauses into individual words (preserving clause index for Line Tap)
  const headlineWords = useMemo(() => {
    const tokens: { text: string; clauseIdx: number; startRatio: number; endRatio: number }[] = [];
    const totalChars = Math.max(1, headlineSentence.trim().length);
    let cursor = 0;
    headlineClauses.forEach((clause, cIdx) => {
      const parts = clause.match(/\S+\s*/g) || [clause];
      for (const word of parts) {
        const len = Math.max(1, word.trim().length);
        const startRatio = cursor / totalChars;
        cursor += len;
        const endRatio = Math.min(1, cursor / totalChars);
        tokens.push({ text: word, clauseIdx: cIdx, startRatio, endRatio });
      }
    });
    return tokens;
  }, [headlineClauses, headlineSentence]);

  const totalSec = useMemo(() => {
    if (!paper || !peaksData) return 360;
    return paper.pieces.reduce((s, p) => s + (p.audio ? peaksData.durations[p.audio] || 0 : 0), 0);
  }, [paper, peaksData]);

  const remainingMin = useMemo(() => {
    if (!paper || !peaksData) return 6;
    const rem = paper.pieces
      .slice(idx)
      .reduce((s, p) => s + (p.audio ? peaksData.durations[p.audio] || 0 : 0), 0);
    return Math.max(1, Math.round(rem / 60));
  }, [paper, peaksData, idx]);

  const againDur =
    currentPiece?.again?.audio && peaksData
      ? peaksData.durations[currentPiece.again.audio] || 9
      : 9;

  const tappedPhraseText =
    washedClauseIdx !== null
      ? headlineClauses[Math.min(washedClauseIdx, headlineClauses.length - 1)] || headlineSentence
      : "";

  const totalIdeas = paper?.pieces.length || 8;
  const overallProgress = totalIdeas > 0 ? (idx + 1) / totalIdeas : 0;

  return (
    <div className="min-h-dvh bg-[#fdf9ef] text-[#09090b] flex flex-col justify-between">
      <Header
        leftAction={
          <button
            type="button"
            onClick={handleBack}
            aria-label={idx <= 0 ? "Back to library" : `Back to idea ${idx}`}
            className="inline-flex items-center justify-center w-8 h-8 rounded-full border-[1.5px] border-[#09090b] bg-transparent text-[#09090b] hover:bg-[#09090b] hover:text-[#fdf9ef] transition-colors cursor-pointer shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M10.5 3.5 L5.5 8 L10.5 12.5"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        }
        right={
          <div className="flex items-center gap-3">
            <div className="pp-breadcrumb flex items-center gap-2 mr-1">
              <Link href="/paper/" className="text-[#55555c] hover:text-[#09090b] transition-colors">
                All ideas
              </Link>
              <span className="opacity-40">/</span>
              <span className="text-[#09090b] font-medium">Attention Is All You Need</span>
            </div>
            <button
              type="button"
              aria-pressed={calm}
              onClick={toggleCalm}
              className="pp-toggle-pill"
            >
              Calm
            </button>
            <button
              type="button"
              aria-pressed={lettersOn}
              onClick={() => setLettersOn((v) => !v)}
              className="pp-toggle-pill"
            >
              Keys
            </button>
          </div>
        }
      />

      <main className="pp-reader-grid flex-1">
        {/* Left: Lime paper card 330x430 with ALL ideas scrollable, scrollbar hidden */}
        <aside className="pp-card pp-reader-card pp-card-in" aria-label="Paper outline">
          <div className="shrink-0">
            <p className="pp-meta m-0">arXiv · 1706.03762 · cs.CL</p>
            <h2 className="pp-serif text-[25px] leading-[1.08] text-[#09090b] mt-2 mb-0">
              Attention Is All You Need
            </h2>
            <hr className="border-0 border-t border-[#09090b]/15 my-3.5" />
          </div>

          <ol className="list-none p-0 m-0 flex-1 overflow-y-auto pp-no-scrollbar flex flex-col gap-3 pr-1">
            {(paper?.pieces || []).map((piece, index) => {
              const isCurrent = index === idx;
              const icon = IDEA_ICONS[index % IDEA_ICONS.length];
              return (
                <li key={piece.id}>
                  <button
                    ref={isCurrent ? activeIdeaBtnRef : null}
                    type="button"
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => goTo(index, true, { pushHistory: true })}
                    className={`w-full flex items-center justify-between gap-2 text-left bg-transparent border-0 p-0 cursor-pointer transition-opacity ${
                      isCurrent
                        ? "opacity-100 font-semibold text-[#09090b]"
                        : "opacity-40 hover:opacity-75 text-[#09090b]"
                    }`}
                  >
                    <span className="flex items-baseline gap-2.5 text-[13px] leading-snug min-w-0">
                      <span className="tabular-nums text-[11px] shrink-0 w-3.5">{index + 1}</span>
                      <span className="truncate">{piece.section}</span>
                    </span>
                    <RoughIcon name={icon} size={17} className="shrink-0" />
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="shrink-0 flex items-center justify-between text-[11px] text-[#09090b]/60 pt-4 border-t border-[#09090b]/10 mt-3">
            <span>{totalIdeas} ideas</span>
            <span>{Math.max(1, Math.round(totalSec / 60))} min</span>
          </div>
        </aside>

        {/* Right: Kicker, Newsreader 40px sentence, ALWAYS-MOUNTED waveform pill, optional Line Tap popover */}
        <section className="min-w-0">
          {!currentPiece || !headlineSentence ? (
            <p className="text-[15px] text-[#55555c]">Ye idea abhi load ho raha hai</p>
          ) : finished ? (
            <div>
              <p className="pp-meta m-0 flex items-center gap-2">
                <span className="w-[6px] h-[6px] rounded-full bg-[#09090b] inline-block" />
                DONE
              </p>
              <h1 className="pp-serif text-[38px] sm:text-[44px] leading-[1.12] mt-3 mb-4">
                You finished the paper.
              </h1>
              <div className="flex flex-wrap gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    const msg = `I finished ${paper?.title} on Paper Padh, Yaar.`;
                    navigator.clipboard?.writeText(msg).then(() => {
                      setCopied(true);
                      announce("Copied.");
                    });
                  }}
                  className="px-5 py-2.5 rounded-[10px] bg-[#09090b] text-white text-[14px] font-medium border-0 cursor-pointer"
                >
                  {copied ? "Copied" : "Copy result"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScore({});
                    if (paper) writeProgress(paper.id, { i: 0, score: {} });
                    goTo(0, true);
                  }}
                  className="px-5 py-2.5 rounded-[10px] bg-transparent text-[#09090b] text-[14px] font-medium border-[1.5px] border-[#09090b] cursor-pointer"
                >
                  Listen again
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Kicker */}
              <p className="pp-meta m-0 flex items-center gap-2">
                {tapOpen && <RoughIcon name="wave" size={15} className="shrink-0" />}
                <span className="w-[6px] h-[6px] rounded-full bg-[#09090b] inline-block" />
                <span>
                  {inRematch
                    ? `REMATCH · ${rematchQueue.length} LEFT`
                    : `IDEA ${idx + 1} OF ${totalIdeas} · ${
                        tapOpen ? "LINE TAP" : playing ? "PLAYING" : "PAUSED"
                      }`}
                </span>
              </p>

              {/* Newsreader 40px sentence: word-by-word yellow #f2c230 underline synced to speech energy */}
              <h1
                className="pp-serif mt-3 mb-0 text-[28px] sm:text-[40px] leading-[1.22]"
                style={{ letterSpacing: "-0.025em" }}
              >
                {headlineWords.map((tok, wIdx) => {
                  const isWashed = washedClauseIdx === tok.clauseIdx;
                  const isSpoken =
                    currentTime > 0 && sentenceWordProgress >= tok.startRatio;
                  return (
                    <span
                      key={wIdx}
                      role="button"
                      tabIndex={wIdx === 0 ? 0 : -1}
                      data-tappable-clause="true"
                      onClick={() => {
                        setWashedClauseIdx(tok.clauseIdx);
                        setTapOpen(true);
                        if (!calm && readSfxEnabled()) playLineTap(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          setWashedClauseIdx(tok.clauseIdx);
                          setTapOpen(true);
                        }
                      }}
                      className={`cursor-pointer transition-colors duration-100 ${
                        isWashed
                          ? "pp-tapped-phrase"
                          : isSpoken
                          ? "pp-spoken"
                          : "pp-unspoken"
                      }`}
                    >
                      {tok.text}
                    </span>
                  );
                })}
              </h1>

              {/* Inline note if a requested next idea wasn't ready */}
              {inlineNote && (
                <p role="status" className="mt-2.5 text-[13px] text-[#55555c] m-0">
                  {inlineNote}
                </p>
              )}

              {/* Line Tap popover (desktop with tail; mobile bottom sheet with drag handle) — NEVER unmounts waveform bar */}
              {tapOpen && (
                <>
                  <div
                    className="pp-popover-sheet-backdrop sm:hidden"
                    onClick={() => setTapOpen(false)}
                    aria-hidden="true"
                  />
                  <div ref={popoverRef} className="pp-popover" role="dialog" aria-label="Line explanation">
                    <svg
                      className="pp-popover-tail"
                      viewBox="0 0 18 10"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path d="M1 10 L9 1.5 L17 10" fill="#ffffff" stroke="#09090b" strokeWidth="1.5" />
                    </svg>
                    <div className="sm:hidden w-10 h-1 rounded-full bg-[#09090b]/20 mx-auto mb-3" />

                    <div className="flex items-center justify-between gap-2">
                      <p className="pp-meta m-0">
                        {tappedPhraseText.replace(/[.!?।,]+$/g, "").trim().slice(0, 36) || "ONE WORD AT A TIME"}
                      </p>
                      <button
                        type="button"
                        onClick={() => setTapOpen(false)}
                        aria-label="Close explanation"
                        className="bg-transparent border-0 p-1 text-[#55555c] hover:text-[#09090b] cursor-pointer text-[16px] leading-none"
                      >
                        ×
                      </button>
                    </div>
                    <p className="mt-2 text-[14px] leading-[1.6] text-[#09090b]/85 m-0">
                      {currentPiece.again?.text ||
                        "Purana model har shabd ke baad rukta tha, agla shabd paane ke liye. Lambi line mein shuru ki baat itni baar haath badalti thi ki aakhir tak pahunchte-pahunchte ghul jaati thi."}
                    </p>
                    <div className="mt-4 flex items-center gap-5 text-[13px]">
                      <button
                        type="button"
                        onClick={handleSamjhaNahi}
                        className="bg-transparent border-0 p-0 cursor-pointer font-semibold text-[#09090b] hover:opacity-70"
                      >
                        Sunno <span className="font-normal text-[#55555c] tabular-nums">{formatTime(againDur)}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleForward}
                        className="bg-transparent border-0 p-0 cursor-pointer font-semibold text-[#09090b] hover:opacity-70"
                      >
                        Aage badho
                      </button>
                      <button
                        type="button"
                        onClick={() => setTapOpen(false)}
                        className="bg-transparent border-0 p-0 cursor-pointer text-[#55555c] hover:text-[#09090b]"
                      >
                        Band karo
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* ALWAYS-MOUNTED Waveform pill — never lost or reset when closing Line Tap */}
              <div className="pp-wave-pill mt-6">
                <button
                  type="button"
                  onClick={handlePlayPause}
                  disabled={audioFailed}
                  aria-label={audioFailed ? "audio nahi mila" : playing ? "Pause" : "Play"}
                  className="w-[40px] h-[40px] rounded-full bg-[#09090b] text-white inline-flex items-center justify-center shrink-0 border-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  {playing ? (
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                      <rect x="3" y="2.5" width="3.5" height="11" rx="1" />
                      <rect x="9.5" y="2.5" width="3.5" height="11" rx="1" />
                    </svg>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                      <path d="M4.2 2.6 L13.4 8 L4.2 13.4 Z" />
                    </svg>
                  )}
                </button>

                <div className="flex-1 min-w-0">
                  <Waveform
                    peaks={clipPeaks}
                    progress={progress}
                    duration={duration}
                    onSeek={handleSeek}
                    bars={76}
                    height={30}
                  />
                </div>

                {audioFailed ? (
                  <span className="text-[12px] text-[#55555c] shrink-0">audio nahi mila</span>
                ) : (
                  <span className="text-[12px] text-[#55555c] tabular-nums shrink-0">
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </span>
                )}

                <button
                  type="button"
                  onClick={cycleSpeed}
                  aria-label={`Playback speed ${speed}x`}
                  className="px-2.5 py-1 rounded-[8px] border border-[#09090b]/30 bg-white text-[12px] font-semibold text-[#09090b] tabular-nums cursor-pointer shrink-0"
                >
                  {speed}x
                </button>
              </div>

              <hr className="border-0 border-t border-[#09090b]/12 my-5" />

              <p className="text-[14px] leading-[1.65] text-[#55555c] max-w-[56ch] m-0">
                {sentences.slice(1, 3).join("") ||
                  "That is slow, and it forgets. By the time the model reaches the end of a long sentence, the beginning has been squeezed through every step in between."}{" "}
                <strong className="text-[#09090b] font-semibold">
                  Tap any line to hear why it mattered.
                </strong>
              </p>

              {currentPiece.notes && !quizOpen && (
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={handleHearGraph}
                    className="px-4 py-2 rounded-[10px] border-[1.5px] border-[#09090b] bg-transparent text-[#09090b] text-[13px] font-medium cursor-pointer"
                  >
                    Hear the graph
                  </button>
                </div>
              )}

              {quizOpen && currentPiece.quiz && (
                <div className="mt-5 p-4 rounded-[16px] border-[1.5px] border-[#09090b] bg-white">
                  <p className="pp-serif text-[20px] m-0 text-[#09090b]">{currentPiece.quiz.q}</p>
                  <div className="mt-3 flex flex-col gap-2">
                    {currentPiece.quiz.options.map((opt, k) => {
                      const isPicked = quizPicked === k;
                      const isRight = k === currentPiece.quiz!.answer;
                      const show = quizPicked !== null;
                      return (
                        <button
                          key={k}
                          type="button"
                          disabled={show}
                          onClick={() => handleAnswer(k)}
                          className={`text-left px-3.5 py-2.5 rounded-[10px] border-[1.5px] border-[#09090b] text-[14px] cursor-pointer ${
                            show && isRight
                              ? "bg-[#09090b] text-white"
                              : show && isPicked && !isRight
                              ? "bg-[#ffb7d3] text-[#09090b]"
                              : "bg-[#fdf9ef] text-[#09090b]"
                          }`}
                        >
                          <span className="opacity-60 mr-2">{k + 1}.</span>
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Buttons: Aage badho (solid ink) + Samjha nahi (outlined) + micro */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleForward}
                  className="px-5 py-2.5 rounded-[10px] bg-[#09090b] text-[#fdf9ef] pp-serif text-[16px] border-[1.5px] border-[#09090b] cursor-pointer"
                >
                  Aage badho
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWashedClauseIdx(0);
                    setTapOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-[10px] bg-transparent text-[#09090b] pp-serif text-[16px] border-[1.5px] border-[#09090b] cursor-pointer"
                >
                  Samjha nahi
                </button>
                <span className="hidden sm:inline text-[12px] text-[#55555c]/80 ml-1">
                  ya kisi bhi line pe tap karo
                </span>
              </div>

              <p role="status" aria-live="polite" className="sr-only">
                {statusMsg}
              </p>
            </>
          )}
        </section>
      </main>

      {/* Bottom progress track */}
      <footer className="w-full max-w-[1180px] mx-auto px-5 sm:px-8 pb-5 pt-2 flex items-center gap-4 text-[11px] text-[#55555c] tabular-nums">
        <span className="shrink-0">Idea {idx + 1} / {totalIdeas}</span>
        <div className="flex-1 h-[2px] bg-[#09090b]/12 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#09090b] transition-all duration-300"
            style={{ width: `${Math.round(overallProgress * 100)}%` }}
          />
        </div>
        <span className="shrink-0">{remainingMin} min left</span>
      </footer>
    </div>
  );
}

export default function ReaderPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#fdf9ef]" />}>
      <ReaderPageInner />
    </Suspense>
  );
}
