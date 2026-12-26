"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Header } from "@/components/Header";
import { RoughIcon, RoughIconName } from "@/components/RoughIcons";
import { Waveform } from "@/components/Waveform";
import {
  activeSentenceIndex,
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
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizPicked, setQuizPicked] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [copied, setCopied] = useState(false);

  // Screen 3 Line Tap state
  const [tappedSentenceIdx, setTappedSentenceIdx] = useState<number | null>(
    initialTap ? 0 : null
  );

  // Preferences
  const [calm, setCalm] = useState(false);
  const [lettersOn, setLettersOn] = useState(true);
  const [speed, setSpeed] = useState<number>(1);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const runRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const speedRef = useRef(speed);
  const calmRef = useRef(calm);
  speedRef.current = speed;
  calmRef.current = calm;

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
        const initialIdx =
          paramIndex !== null && !Number.isNaN(Number(paramIndex))
            ? Math.max(0, Math.min(b.paper.pieces.length - 1, Number(paramIndex)))
            : Math.max(0, Math.min(b.paper.pieces.length - 1, prog.i));
        setIdx(initialIdx);
        writeProgress(b.paper.id, { i: initialIdx, score: prog.score });
      })
      .catch((e) => {
        if (alive) announce(`Could not load paper: ${String(e)}`);
      });

    return () => {
      alive = false;
      stopAudio();
    };
  }, [mode, paramIndex, announce, stopAudio]);

  useEffect(() => {
    writePrefs({ calm, lettersOn, speed });
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [calm, lettersOn, speed]);

  const currentPiece = paper?.pieces[idx] ?? null;

  useEffect(() => {
    const clip = activeClip || currentPiece;
    if (!clip) return;
    const audioKey = (calm && clip.calm) || clip.audio || "";
    const url = audioKey ? `${base}${audioKey}` : "";
    setActiveAudioUrl(url);
    const knownDur = audioKey && peaksData ? peaksData.durations[audioKey] || 0 : 0;
    if (knownDur) setDuration(knownDur);
    if (!activeClip) setCurrentTime(0);

    if (audioKey && peaksData?.peaks[audioKey]) {
      setClipPeaks(peaksData.peaks[audioKey]);
    } else if (url) {
      decodePeaksFromUrl(url, 200).then((p) => setClipPeaks(p)).catch(() => setClipPeaks([]));
    } else {
      setClipPeaks([]);
    }
  }, [currentPiece, activeClip, calm, base, peaksData]);

  const playClip = useCallback(
    (clip: ClipRef): Promise<boolean> => {
      stopAudio();
      const myRun = runRef.current;
      const audioKey = (calmRef.current && clip.calm) || clip.audio || "";
      if (!audioKey) {
        announce("Recording missing for this clip.");
        return Promise.resolve(false);
      }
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
          if (runRef.current === myRun && Number.isFinite(a.duration) && a.duration > 0) {
            setDuration(a.duration);
          }
        };
        a.ontimeupdate = () => {
          if (runRef.current === myRun) setCurrentTime(a.currentTime);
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
          announce("Could not play this audio clip.");
          resolve(false);
        };

        a.play()
          .then(() => {
            if (runRef.current !== myRun) {
              a.pause();
              return resolve(false);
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
    async (targetIdx: number, autoPlay: boolean) => {
      if (!paper) return;
      stopAudio();
      setQuizOpen(false);
      setQuizPicked(null);
      setActiveClip(null);
      setTappedSentenceIdx(null);
      setFinished(false);

      if (targetIdx < 0) targetIdx = 0;
      if (targetIdx >= paper.pieces.length) {
        finishOrRematch(score);
        return;
      }

      setIdx(targetIdx);
      setCurrentTime(0);
      writeProgress(paper.id, { i: targetIdx, score });

      const piece = paper.pieces[targetIdx];
      if (!autoPlay) return;

      const finishedClip = await playClip(piece);
      if (!finishedClip) return;
      if (piece.quiz && score[piece.id] === undefined) {
        await startQuiz(piece);
        return;
      }
      if (piece.notes) {
        const myRun = runRef.current;
        const ok = await playGraphNotes(piece.notes, announce, () => runRef.current !== myRun);
        if (!ok) return;
      }
      goTo(targetIdx + 1, true);
    },
    [paper, stopAudio, score, playClip, startQuiz, announce, finishOrRematch]
  );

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
    if (!currentPiece) return;
    if (!audioRef.current) {
      goTo(idx, true);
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
  }, [currentPiece, goTo, idx]);

  const handleSeek = useCallback(
    (ratio: number) => {
      if (!duration) return;
      const nextTime = ratio * duration;
      setCurrentTime(nextTime);
      if (audioRef.current) {
        audioRef.current.currentTime = nextTime;
      } else if (activeAudioUrl) {
        const a = new Audio(activeAudioUrl);
        a.playbackRate = speedRef.current;
        a.onloadedmetadata = () => {
          a.currentTime = nextTime;
          setDuration(a.duration || duration);
        };
        audioRef.current = a;
      }
    },
    [duration, activeAudioUrl]
  );

  const handleSamjhaNahi = useCallback(async () => {
    if (!currentPiece) return;
    if (!currentPiece.again) {
      goTo(idx, true);
      return;
    }
    const wasQuiz = quizOpen;
    setQuizOpen(false);
    setActiveClip(currentPiece.again);
    const done = await playClip(currentPiece.again);
    if (!done) return;
    setActiveClip(null);
    if (wasQuiz || (currentPiece.quiz && score[currentPiece.id] === undefined)) {
      await startQuiz(currentPiece);
    } else if (!inRematch) {
      goTo(idx + 1, true);
    }
  }, [currentPiece, goTo, idx, quizOpen, playClip, score, startQuiz, inRematch]);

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
      announce(next ? "Calm mode on. No shouting or sound effects." : "Calm mode off.");
      return next;
    });
  }, [announce]);

  // Keyboard map parity with web/index.html
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName || "";
      if (e.key === "Escape" && tappedSentenceIdx !== null) {
        e.preventDefault();
        setTappedSentenceIdx(null);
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
      if (k === "n") { e.preventDefault(); goTo(idx + 1, true); }
      else if (k === "p") { e.preventDefault(); goTo(idx - 1, true); }
      else if (k === "j") { e.preventDefault(); handleNextHard(); }
      else if (k === "s" || k === "?") { e.preventDefault(); handleSamjhaNahi(); }
      else if (k === "g") { e.preventDefault(); handleHearGraph(); }
      else if (k === "r") { e.preventDefault(); goTo(idx, true); }
      else if (k === "c") { e.preventDefault(); toggleCalm(); }
      else if (k === "f") {
        e.preventDefault();
        router.push(mode === "full" ? `/focus/?p=full&i=${idx}` : `/focus/?i=${idx}`);
      } else if (k === "h") {
        e.preventDefault();
        announce("Space play or pause. N next. P previous. J next hard part. S samjha nahi. G hear the graph. C calm mode.");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    lettersOn, quizOpen, idx, mode, router, tappedSentenceIdx,
    handlePlayPause, handleAnswer, goTo, handleNextHard, handleSamjhaNahi, handleHearGraph, toggleCalm, announce,
  ]);

  const displayedText = activeClip ? activeClip.text : currentPiece?.text || "";
  const sentences = useMemo(() => splitSentences(displayedText), [displayedText]);
  const activeSentence = useMemo(
    () => activeSentenceIndex(sentences, currentTime, duration),
    [sentences, currentTime, duration]
  );

  // Headline sentence (current sentence) & remaining explainer lines
  const headlineIdx = Math.max(0, Math.min(sentences.length - 1, activeSentence));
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

  // Split headline into spoken (underlined #f2c230) and unspoken (28% ink) strictly by audio progress
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const sentenceProgress = useMemo(() => {
    if (!sentences.length || duration <= 0) return 0.65;
    const sizes = sentences.map((s) => Math.max(1, s.length));
    const total = sizes.reduce((a, b) => a + b, 0);
    const startChar = sizes.slice(0, headlineIdx).reduce((a, b) => a + b, 0);
    const curChar = progress * total;
    if (currentTime === 0) return 0.65;
    return Math.max(0, Math.min(1, (curChar - startChar) / sizes[headlineIdx]));
  }, [sentences, duration, headlineIdx, progress, currentTime]);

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

  // Visible 3-idea window on left lime card
  const visibleIdeas = useMemo(() => {
    if (!paper) return [];
    const start = Math.max(0, Math.min(idx, Math.max(0, paper.pieces.length - 3)));
    return paper.pieces.slice(start, start + 3).map((p, offset) => ({
      piece: p,
      index: start + offset,
      icon: IDEA_ICONS[offset % IDEA_ICONS.length],
    }));
  }, [paper, idx]);

  const againDur =
    currentPiece?.again?.audio && peaksData
      ? peaksData.durations[currentPiece.again.audio] || 9
      : 9;

  const tappedPhraseText =
    tappedSentenceIdx !== null
      ? headlineClauses[Math.min(tappedSentenceIdx, headlineClauses.length - 1)] || headlineSentence
      : "";

  const isLineTap = tappedSentenceIdx !== null;
  const totalIdeas = paper?.pieces.length || 3;
  const overallProgress = totalIdeas > 0 ? (idx + 1) / totalIdeas : 0;

  return (
    <div className="min-h-dvh bg-[#fdf9ef] text-[#09090b] flex flex-col justify-between">
      <Header
        hideRightOnMobile
        right={
          <div className="flex items-center gap-2">
            <Link href="/paper/" className="text-[#55555c] hover:text-[#09090b] transition-colors">
              All ideas
            </Link>
            <span className="opacity-40">/</span>
            <span className="text-[#09090b] font-medium">Attention Is All You Need</span>
          </div>
        }
      />

      <main className="pp-reader-grid flex-1">
        {/* Left: Lime paper card 330x430 */}
        <aside className={`pp-card pp-reader-card ${isLineTap ? "pp-reader-card-hide-tap" : ""}`} aria-label="Paper outline">
          <div>
            <p className="pp-meta m-0">arXiv · 1706.03762 · cs.CL</p>
            <h2 className="pp-serif text-[26px] leading-[1.08] text-[#09090b] mt-2 mb-0">
              Attention Is All You Need
            </h2>
            <hr className="border-0 border-t border-[#09090b]/15 my-4" />

            <ol className="list-none p-0 m-0 flex flex-col gap-3.5">
              {visibleIdeas.map(({ piece, index, icon }) => {
                const isCurrent = index === idx;
                return (
                  <li key={piece.id}>
                    <button
                      type="button"
                      onClick={() => goTo(index, true)}
                      className={`w-full flex items-center justify-between gap-2 text-left bg-transparent border-0 p-0 cursor-pointer transition-opacity ${
                        isCurrent ? "opacity-100 font-semibold" : "opacity-45 hover:opacity-75"
                      }`}
                    >
                      <span className="flex items-baseline gap-2.5 text-[13px] leading-snug text-[#09090b] min-w-0">
                        <span className="tabular-nums text-[11px] shrink-0">{index + 1}</span>
                        <span className="truncate">{piece.section}</span>
                      </span>
                      <RoughIcon name={icon} size={17} className="shrink-0" />
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#09090b]/60 pt-6">
            <span>{totalIdeas} ideas</span>
            <span>{Math.max(1, Math.round(totalSec / 60))} min</span>
          </div>
        </aside>

        {/* Right: Kicker, Newsreader 40px sentence, Waveform pill / Line Tap popover, explainer, buttons */}
        <section className="min-w-0">
          {finished ? (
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
                  className="pp-press px-5 py-2.5 rounded-[10px] bg-[#09090b] text-white text-[14px] font-medium border-0 cursor-pointer"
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
                  className="pp-press px-5 py-2.5 rounded-[10px] bg-transparent text-[#09090b] text-[14px] font-medium border-[1.5px] border-[#09090b] cursor-pointer"
                >
                  Listen again
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Kicker */}
              <div className="flex items-center justify-between gap-3">
                <p className="pp-meta m-0 flex items-center gap-2">
                  {isLineTap && <RoughIcon name="wave" size={15} className="shrink-0" />}
                  <span className="w-[6px] h-[6px] rounded-full bg-[#09090b] inline-block" />
                  <span>
                    {inRematch
                      ? `REMATCH · ${rematchQueue.length} LEFT`
                      : `IDEA ${idx + 1} OF ${totalIdeas} · ${
                          isLineTap ? "LINE TAP" : playing ? "PLAYING" : "PAUSED"
                        }`}
                  </span>
                </p>

                <div className="flex items-center gap-3 text-[11px] text-[#55555c]">
                  <button
                    type="button"
                    aria-pressed={calm}
                    onClick={toggleCalm}
                    className={`bg-transparent border-0 p-0 cursor-pointer hover:text-[#09090b] ${
                      calm ? "text-[#09090b] font-semibold underline" : ""
                    }`}
                  >
                    Calm {calm ? "on" : "off"}
                  </button>
                  <button
                    type="button"
                    aria-pressed={lettersOn}
                    onClick={() => setLettersOn((v) => !v)}
                    className="bg-transparent border-0 p-0 cursor-pointer hover:text-[#09090b]"
                  >
                    Keys {lettersOn ? "on" : "off"}
                  </button>
                </div>
              </div>

              {/* Newsreader 40px sentence: spoken underlined #f2c230, unspoken at 28%, every phrase tappable */}
              <h1
                className="pp-serif mt-3 mb-0 text-[28px] sm:text-[40px] leading-[1.18]"
                style={{ letterSpacing: "-0.025em" }}
              >
                {headlineClauses.map((clause, cIdx) => {
                  const clauseEndRatio = (cIdx + 1) / headlineClauses.length;
                  const isSpoken = clauseEndRatio <= sentenceProgress + 0.15;
                  const isTapped = tappedSentenceIdx === cIdx;
                  return (
                    <span
                      key={cIdx}
                      role="button"
                      tabIndex={0}
                      onClick={() => setTappedSentenceIdx(isTapped ? null : cIdx)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") setTappedSentenceIdx(isTapped ? null : cIdx);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isTapped
                          ? "pp-tapped-phrase"
                          : isSpoken
                          ? "pp-spoken"
                          : "pp-unspoken"
                      }`}
                    >
                      {clause}
                    </span>
                  );
                })}
              </h1>

              {/* SCREEN 3: LINE TAP POPOVER (desktop with tail; mobile bottom sheet with drag handle) */}
              {isLineTap && (
                <>
                  <div
                    className="pp-popover-sheet-backdrop sm:hidden"
                    onClick={() => setTappedSentenceIdx(null)}
                    aria-hidden="true"
                  />
                  <div className="pp-popover" role="dialog" aria-label="Line explanation">
                    <svg
                      className="pp-popover-tail"
                      viewBox="0 0 18 10"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path d="M1 10 L9 1.5 L17 10" fill="#ffffff" stroke="#09090b" strokeWidth="1.5" />
                    </svg>
                    <div className="sm:hidden w-10 h-1 rounded-full bg-[#09090b]/20 mx-auto mb-3" />

                    <p className="pp-meta m-0">
                      {tappedPhraseText.replace(/[.!?।,]+$/g, "").trim().slice(0, 36) || "ONE WORD AT A TIME"}
                    </p>
                    <p className="mt-2.5 text-[14px] leading-[1.6] text-[#09090b]/85 m-0">
                      {currentPiece?.again?.text ||
                        "Purana model har shabd ke baad rukta tha, agla shabd paane ke liye. Lambi line mein shuru ki baat itni baar haath badalti thi ki aakhir tak pahunchte-pahunchte ghul jaati thi."}
                    </p>
                    <div className="mt-4 flex items-center gap-5 text-[13px]">
                      <button
                        type="button"
                        onClick={() => {
                          handleSamjhaNahi();
                        }}
                        className="bg-transparent border-0 p-0 cursor-pointer font-semibold text-[#09090b] hover:opacity-70"
                      >
                        Sunno <span className="font-normal text-[#55555c] tabular-nums">{formatTime(againDur)}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => goTo(idx + 1, true)}
                        className="bg-transparent border-0 p-0 cursor-pointer font-semibold text-[#09090b] hover:opacity-70"
                      >
                        Aage badho
                      </button>
                      <button
                        type="button"
                        onClick={() => setTappedSentenceIdx(null)}
                        className="bg-transparent border-0 p-0 cursor-pointer text-[#55555c] hover:text-[#09090b]"
                      >
                        Band karo
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* SCREEN 2: WAVEFORM PILL + EXPLAINER + BUTTONS */}
              {!isLineTap && (
                <>
                  <div className="pp-wave-pill mt-6">
                    <button
                      type="button"
                      onClick={handlePlayPause}
                      aria-label={playing ? "Pause" : "Play"}
                      className="pp-press w-[40px] h-[40px] rounded-full bg-[#09090b] text-white inline-flex items-center justify-center shrink-0 border-0 cursor-pointer"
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

                    <span className="text-[12px] text-[#55555c] tabular-nums shrink-0">
                      {formatTime(currentTime)} / {formatTime(duration)}
                    </span>

                    <button
                      type="button"
                      onClick={cycleSpeed}
                      aria-label={`Playback speed ${speed}x`}
                      className="pp-press px-2.5 py-1 rounded-[8px] border border-[#09090b]/30 bg-white text-[12px] font-semibold text-[#09090b] tabular-nums cursor-pointer shrink-0"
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

                  {currentPiece?.notes && !quizOpen && (
                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={handleHearGraph}
                        className="pp-press px-4 py-2 rounded-[10px] border-[1.5px] border-[#09090b] bg-transparent text-[#09090b] text-[13px] font-medium cursor-pointer"
                      >
                        Hear the graph
                      </button>
                    </div>
                  )}

                  {quizOpen && currentPiece?.quiz && (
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
                              className={`pp-press text-left px-3.5 py-2.5 rounded-[10px] border-[1.5px] border-[#09090b] text-[14px] cursor-pointer ${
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
                      onClick={() => goTo(idx + 1, true)}
                      className="pp-press px-5 py-2.5 rounded-[10px] bg-[#09090b] text-[#fdf9ef] pp-serif text-[16px] border-[1.5px] border-[#09090b] cursor-pointer"
                    >
                      Aage badho
                    </button>
                    <button
                      type="button"
                      onClick={() => setTappedSentenceIdx(0)}
                      className="pp-press px-5 py-2.5 rounded-[10px] bg-transparent text-[#09090b] pp-serif text-[16px] border-[1.5px] border-[#09090b] cursor-pointer"
                    >
                      Samjha nahi
                    </button>
                    <span className="hidden sm:inline text-[12px] text-[#55555c]/80 ml-1">
                      ya kisi bhi line pe tap karo
                    </span>
                  </div>
                </>
              )}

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
