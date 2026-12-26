"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Header } from "@/components/Header";
import { HeadphonesDoodle } from "@/components/Doodles";
import { SketchButton } from "@/components/SketchButton";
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

function ReaderPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const mode = params.get("p") === "full" ? "full" : "story";
  const paramIndex = params.get("i");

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
  const [activeAudioUrl, setActiveAudioUrl] = useState<string>("");
  const [clipPeaks, setClipPeaks] = useState<number[]>([]);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizPicked, setQuizPicked] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [copied, setCopied] = useState(false);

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

  // Load paper & preferences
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

  // Persist prefs
  useEffect(() => {
    writePrefs({ calm, lettersOn, speed });
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [calm, lettersOn, speed]);

  const currentPiece = paper?.pieces[idx] ?? null;

  // Sync displayed clip & real peaks whenever currentPiece or calm changes (without auto-playing!)
  useEffect(() => {
    if (!currentPiece || activeClip) return;
    const audioKey = (calm && currentPiece.calm) || currentPiece.audio || "";
    const url = audioKey ? `${base}${audioKey}` : "";
    setActiveAudioUrl(url);
    const knownDur = audioKey && peaksData ? peaksData.durations[audioKey] || 0 : 0;
    setDuration(knownDur);
    setCurrentTime(0);

    if (audioKey && peaksData?.peaks[audioKey]) {
      setClipPeaks(peaksData.peaks[audioKey]);
    } else if (url) {
      decodePeaksFromUrl(url, 200).then((p) => setClipPeaks(p)).catch(() => setClipPeaks([]));
    } else {
      setClipPeaks([]);
    }
  }, [currentPiece, activeClip, calm, base, peaksData]);

  // Sync activeClip peaks when playing an alternate clip (again / quiz)
  useEffect(() => {
    if (!activeClip) return;
    const audioKey = (calm && activeClip.calm) || activeClip.audio || "";
    const url = audioKey ? `${base}${audioKey}` : "";
    setActiveAudioUrl(url);
    const knownDur = audioKey && peaksData ? peaksData.durations[audioKey] || 0 : 0;
    if (knownDur) setDuration(knownDur);
    if (audioKey && peaksData?.peaks[audioKey]) {
      setClipPeaks(peaksData.peaks[audioKey]);
    } else if (url) {
      decodePeaksFromUrl(url, 200).then((p) => setClipPeaks(p)).catch(() => setClipPeaks([]));
    }
  }, [activeClip, calm, base, peaksData]);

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
          if (Number.isFinite(a.duration) && a.duration > 0) {
            setDuration(a.duration);
          }
          if (!a.paused && !a.ended) {
            rafRef.current = requestAnimationFrame(tick);
          }
        };

        a.onloadedmetadata = () => {
          if (runRef.current !== myRun) return;
          if (Number.isFinite(a.duration) && a.duration > 0) setDuration(a.duration);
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
        // Load audio at seeked position without forcing play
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
    if (found < 0) {
      announce("No more hard parts.");
    } else {
      goTo(found, true);
    }
  }, [paper, idx, announce, goTo]);

  const handleHearGraph = useCallback(async () => {
    if (!currentPiece?.notes) return;
    stopAudio();
    const myRun = runRef.current;
    await playGraphNotes(currentPiece.notes, announce, () => runRef.current !== myRun);
  }, [currentPiece, stopAudio, announce]);

  const toggleCalm = useCallback(() => {
    setCalm((prev) => {
      const next = !prev;
      announce(next ? "Calm mode on. No shouting or sound effects." : "Calm mode off.");
      return next;
    });
  }, [announce]);

  const toggleLetters = useCallback(() => {
    setLettersOn((prev) => {
      const next = !prev;
      announce(next ? "Letter keys on." : "Letter keys off.");
      return next;
    });
  }, [announce]);

  // 1-to-1 Keyboard map parity with web/index.html + F for Focus
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName || "";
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
      if (k === "n") {
        e.preventDefault();
        goTo(idx + 1, true);
      } else if (k === "p") {
        e.preventDefault();
        goTo(idx - 1, true);
      } else if (k === "j") {
        e.preventDefault();
        handleNextHard();
      } else if (k === "s" || k === "?") {
        e.preventDefault();
        handleSamjhaNahi();
      } else if (k === "g") {
        e.preventDefault();
        handleHearGraph();
      } else if (k === "r") {
        e.preventDefault();
        goTo(idx, true);
      } else if (k === "c") {
        e.preventDefault();
        toggleCalm();
      } else if (k === "f") {
        e.preventDefault();
        const q = mode === "full" ? `?p=full&i=${idx}` : `?i=${idx}`;
        router.push(`/focus/${q}`);
      } else if (k === "h") {
        e.preventDefault();
        announce("Space play or pause. N next. P previous. J next hard part. S samjha nahi. G hear the graph. C calm mode. F focus mode.");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    lettersOn,
    quizOpen,
    idx,
    mode,
    router,
    handlePlayPause,
    handleAnswer,
    goTo,
    handleNextHard,
    handleSamjhaNahi,
    handleHearGraph,
    toggleCalm,
    announce,
  ]);

  const displayedText = activeClip ? activeClip.text : currentPiece?.text || "";
  const sentences = useMemo(() => splitSentences(displayedText), [displayedText]);
  const activeSentence = useMemo(
    () => activeSentenceIndex(sentences, currentTime, duration),
    [sentences, currentTime, duration]
  );

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const focusHref = mode === "full" ? `/focus/?p=full&i=${idx}` : `/focus/?i=${idx}`;
  const paperHref = mode === "full" ? "/paper/?p=full" : "/paper/";

  const quizTotal = paper ? paper.pieces.filter((p) => p.quiz).length : 0;
  const quizKept = paper
    ? paper.pieces.filter((p) => p.quiz && (score[p.id] ?? 0) > 0).length
    : 0;

  return (
    <div className="min-h-dvh bg-white text-[#09090b] flex flex-col">
      <Header
        right={
          <div className="flex items-center gap-4">
            <Link href={focusHref} className="text-[#55555c] hover:text-[#09090b] transition-colors">
              Focus
            </Link>
            <Link href={paperHref} className="text-[#55555c] hover:text-[#09090b] transition-colors tabular-nums">
              {inRematch
                ? `Rematch · ${rematchQueue.length} left`
                : paper
                ? `Idea ${idx + 1} of ${paper.pieces.length}`
                : "Loading…"}
            </Link>
          </div>
        }
      />

      <main className="flex-1 w-full max-w-[960px] mx-auto px-4 sm:px-8 pt-4 pb-10 flex flex-col justify-between gap-8">
        {/* Stacked pastel sheets: sky (0.7deg) + lavender (-0.8deg) peeking behind lime */}
        <div className="relative pt-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-4 right-4 top-0 h-16 rounded-t-[26px] bg-[#a9d6ff]"
            style={{ transform: "rotate(0.7deg)" }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-2 right-2 top-2.5 h-16 rounded-t-[26px] bg-[#cfbfff]"
            style={{ transform: "rotate(-0.8deg)" }}
          />

          <article className="relative z-10 pp-sheet pp-sheet-enter bg-[#d5ee84] px-6 py-8 sm:px-12 sm:py-11">
            {finished ? (
              <div>
                <h1
                  className="pp-serif text-[#09090b] m-0"
                  style={{ fontSize: "clamp(34px, 5vw, 54px)" }}
                >
                  {quizTotal > 0
                    ? `You kept ${quizKept} of ${quizTotal} ideas.`
                    : "You finished the paper."}
                </h1>
                <p className="mt-5 text-[17px] leading-[1.78] text-[#09090b] max-w-[60ch]">
                  {paper?.title}
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <SketchButton
                    variant="ink"
                    onClick={() => {
                      const msg = `I kept ${quizKept} of ${quizTotal} ideas. Paper: ${paper?.title}. Heard on Paper Padh, Yaar.`;
                      navigator.clipboard?.writeText(msg).then(() => {
                        setCopied(true);
                        announce("Copied.");
                      });
                    }}
                  >
                    {copied ? "Copied" : "Copy result"}
                  </SketchButton>
                  <SketchButton
                    onClick={() => {
                      setScore({});
                      if (paper) writeProgress(paper.id, { i: 0, score: {} });
                      goTo(0, true);
                    }}
                  >
                    Listen again
                  </SketchButton>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-4">
                  <h1
                    className="pp-serif text-[#09090b] m-0"
                    style={{ fontSize: "clamp(34px, 5vw, 54px)" }}
                  >
                    {currentPiece ? currentPiece.section : "Loading…"}
                  </h1>
                  <HeadphonesDoodle size={56} delayIndex={0} />
                </div>

                {activeClip && (
                  <p className="mt-3 text-[13px] font-medium text-[#09090b]/70 pp-ui-label">
                    Explaining it another way
                  </p>
                )}

                <p className="mt-6 text-[17px] leading-[1.78] max-w-[60ch] text-[#09090b]">
                  {sentences.map((s, sIdx) => {
                    const isHeard = currentTime > 0 && sIdx < activeSentence;
                    const isCurrent = sIdx === activeSentence && (playing || currentTime > 0);
                    return (
                      <span
                        key={sIdx}
                        className={
                          isCurrent
                            ? "pp-mark"
                            : isHeard
                            ? "text-[#55555c]"
                            : "text-[#09090b]"
                        }
                      >
                        {s}
                      </span>
                    );
                  })}
                </p>

                {currentPiece?.notes && !quizOpen && (
                  <div className="mt-6">
                    <SketchButton onClick={handleHearGraph}>
                      Hear the graph
                    </SketchButton>
                  </div>
                )}

                {quizOpen && currentPiece?.quiz && (
                  <div className="mt-8 pt-6 border-t border-[#09090b]/15">
                    <h2 className="pp-serif text-[26px] text-[#09090b] m-0">
                      {currentPiece.quiz.q}
                    </h2>
                    <div className="mt-4 flex flex-col gap-2">
                      {currentPiece.quiz.options.map((opt, k) => {
                        const isPicked = quizPicked === k;
                        const isRight = k === currentPiece.quiz!.answer;
                        const showState = quizPicked !== null;
                        return (
                          <button
                            key={k}
                            type="button"
                            disabled={showState}
                            onClick={() => handleAnswer(k)}
                            className={`pp-press text-left px-4 py-3 rounded-[14px] border-[1.5px] border-[#09090b] pp-serif text-[19px] cursor-pointer ${
                              showState && isRight
                                ? "bg-[#09090b] text-white"
                                : showState && isPicked && !isRight
                                ? "bg-[#ffb7d3] text-[#09090b]"
                                : "bg-white/60 text-[#09090b] hover:bg-white"
                            }`}
                          >
                            <span className="font-sans text-[13px] mr-3 opacity-70">{k + 1}</span>
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </article>
        </div>

        {/* Floating white player card */}
        <section
          aria-label="Audio player"
          className="pp-player px-4 py-4 sm:px-6 sm:py-5 flex flex-col gap-4"
        >
          {/* Row 1: sketchy buttons + black/white pills */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1 sm:pb-0 max-w-full">
              <SketchButton
                variant="ink"
                onClick={handleSamjhaNahi}
                disabled={!currentPiece}
              >
                Samjha nahi
              </SketchButton>
              <SketchButton
                onClick={() => goTo(idx - 1, true)}
                disabled={idx <= 0}
              >
                Previous
              </SketchButton>
              <SketchButton
                onClick={() => goTo(idx + 1, true)}
                disabled={!paper || idx >= paper.pieces.length - 1}
              >
                Next
              </SketchButton>
              <SketchButton onClick={handleNextHard}>
                Next hard part
              </SketchButton>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-pressed={calm}
                onClick={toggleCalm}
                className={`pp-pill px-4 py-2 text-[13px] pp-ui-label ${calm ? "pp-pill-active" : ""}`}
              >
                Calm mode
              </button>
              <button
                type="button"
                aria-pressed={lettersOn}
                onClick={toggleLetters}
                className={`pp-pill px-4 py-2 text-[13px] pp-ui-label ${lettersOn ? "pp-pill-active" : ""}`}
              >
                Letter keys
              </button>
            </div>
          </div>

          {/* Row 2: 44px play circle, real-peak waveform, tabular time, speed pills */}
          <div className="flex items-center gap-3 sm:gap-4">
            <button
              type="button"
              onClick={handlePlayPause}
              aria-label={playing ? "Pause" : "Play"}
              className="pp-press w-[44px] h-[44px] rounded-full bg-[#09090b] text-white flex items-center justify-center shrink-0 cursor-pointer border-0"
              style={{ boxShadow: "0 3px 0 #09090b21" }}
            >
              {playing ? (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <rect x="3" y="2.5" width="3.5" height="11" rx="1" />
                  <rect x="9.5" y="2.5" width="3.5" height="11" rx="1" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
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
                bars={88}
                height={36}
              />
            </div>

            <span className="text-[13px] text-[#55555c] tabular-nums shrink-0">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>

            <div className="hidden sm:flex items-center gap-1.5 shrink-0" role="group" aria-label="Playback speed">
              {SPEEDS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  aria-pressed={speed === sp}
                  onClick={() => setSpeed(sp)}
                  className={`pp-pill w-9 h-9 text-[12px] tabular-nums ${
                    speed === sp ? "pp-pill-active" : "border-[#09090b]/25"
                  }`}
                >
                  {sp}
                </button>
              ))}
            </div>
          </div>

          {/* Mobile speed pills */}
          <div className="flex sm:hidden items-center justify-between pt-1 border-t border-[#09090b]/10">
            <span className="text-[12px] text-[#55555c]">Speed</span>
            <div className="flex items-center gap-1.5" role="group" aria-label="Playback speed">
              {SPEEDS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  aria-pressed={speed === sp}
                  onClick={() => setSpeed(sp)}
                  className={`pp-pill w-9 h-8 text-[12px] tabular-nums ${
                    speed === sp ? "pp-pill-active" : "border-[#09090b]/25"
                  }`}
                >
                  {sp}
                </button>
              ))}
            </div>
          </div>

          <p role="status" aria-live="polite" className="sr-only">
            {statusMsg}
          </p>
        </section>
      </main>
    </div>
  );
}

export default function ReaderPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-white" />}>
      <ReaderPageInner />
    </Suspense>
  );
}
