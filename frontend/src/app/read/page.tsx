"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Header } from "@/components/Header";
import { ConceptFlashcard } from "@/components/ConceptFlashcard";
import { PaperPrismLoader } from "@/components/PaperPrismLoader";
import { RoughIcon, RoughIconName } from "@/components/RoughIcons";
import { Waveform } from "@/components/Waveform";
import {
  CertaintyData,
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
  spokenWeight,
  splitSentences,
  writePrefs,
  writeProgress,
} from "@/lib/audio";
import { getOriginalPdfUrl, UI_COPY } from "@/lib/i18n";
import { playLineTap, playStepBeacon, playToggleTone, readSfxEnabled } from "@/lib/sound";

const IDEA_ICONS: RoughIconName[] = ["ear", "wave", "book"];

type CertaintyLevel = CertaintyData["level"];

type SleepMode = "off" | "5m" | "10m" | "chapter";
const SLEEP_MODES: readonly SleepMode[] = ["off", "5m", "10m", "chapter"];
const SLEEP_LABELS: Record<SleepMode, string> = {
  off: "Sleep",
  "5m": "Sleep 5m",
  "10m": "Sleep 10m",
  chapter: "Sleep ch.",
};
const SLEEP_ANNOUNCE: Record<SleepMode, string> = {
  off: "Sleep timer off.",
  "5m": "Sleep timer set for 5 minutes.",
  "10m": "Sleep timer set for 10 minutes.",
  chapter: "Sleep timer set for end of chapter.",
};

function disposeAudioEl(ref: React.MutableRefObject<HTMLAudioElement | null>) {
  const el = ref.current;
  if (!el) return;
  ref.current = null;
  el.onended = null;
  el.onerror = null;
  el.ontimeupdate = null;
  el.onloadedmetadata = null;
  try {
    el.pause();
    el.src = "";
    el.load();
  } catch {
    // ignore media teardown errors
  }
}

const DOUBT_LOAD_STEPS = [
  "1. Reading this chapter's exact notes",
  "2. Sarvam 105B checking facts & framing example",
  "3. Aarya recording voice reply",
] as const;

const PODCAST_LOAD_STEPS = [
  "1. Sarvam 105B scripting Aarya & Shubh banter",
  "2. Recording 2 voices in parallel on Sarvam TTS",
  "3. Stitching studio audio clip",
] as const;

type PodcastTurn = { name: string; text: string };

const PODCAST_LANGS = [
  { code: "en-IN", label: "Hinglish" },
  { code: "hi-IN", label: "Hindi" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
  { code: "bn-IN", label: "Bengali" },
  { code: "mr-IN", label: "Marathi" },
] as const;

const READ_LANGS = [
  { code: "en-IN", label: "Hinglish", name: "Hinglish", speakLabel: "Listen in Hinglish" },
  { code: "ta-IN", label: "தமிழ்", name: "Tamil", speakLabel: "Listen in Tamil" },
  { code: "bn-IN", label: "বাংলা", name: "Bengali", speakLabel: "Listen in Bengali" },
  { code: "te-IN", label: "తెలుగు", name: "Telugu", speakLabel: "Listen in Telugu" },
] as const;

type ReadLangCode = (typeof READ_LANGS)[number]["code"];
type ReadVibe = "classic" | "chill";

type LangClipEntry = {
  text: string;
  audio: string;
  peaks: number[];
  duration: number;
  voice: string;
  vibe?: ReadVibe;
  prosody?: { pace?: number; pitch?: number; emotion?: string };
};

type RegionHint = {
  lang: ReadLangCode;
  native_label: string;
  name: string;
  region: string;
};

function isReadLangCode(value: unknown): value is ReadLangCode {
  return value === "en-IN" || value === "ta-IN" || value === "bn-IN" || value === "te-IN";
}

function isReadVibe(value: unknown): value is ReadVibe {
  return value === "classic" || value === "chill";
}

const SHORTCUT_ITEMS: { keys: string; label: string }[] = [
  { keys: "Space", label: "Play / Pause" },
  { keys: "← / →", label: "Prev / Next chapter" },
  { keys: "[ / ]", label: "-10s / +10s" },
  { keys: "1 / 2 / 3", label: "Pakka ya kachcha" },
  { keys: "S", label: "Samjha nahi" },
  { keys: "A", label: "Ask a doubt" },
  { keys: "F", label: "Visual Flashcard" },
  { keys: "M", label: "Speak a doubt via Saaras" },
  { keys: "G", label: "Audio guide" },
  { keys: "C", label: "Calm mode" },
  { keys: "Esc", label: "Close" },
];

const TOUR_STEPS = [
  {
    kicker: "STEP 1 OF 4 · CHAPTERS",
    body: "Left card lists every idea with duration. Use ← / → to jump chapters.",
    spoken:
      "Step 1 of 4, Chapters. The left card lists every idea with its duration. Use Left or Right arrow to jump chapters.",
  },
  {
    kicker: "STEP 2 OF 4 · AUDIOBOOK PLAYER",
    body: "Press Space to play, [ / ] for ±10s, and Audiobook auto-plays the next chapter.",
    spoken:
      "Step 2 of 4, Audiobook Player. Press Space to play, left or right bracket for 10 second skip, and Audiobook mode auto-plays the next chapter.",
  },
  {
    kicker: "STEP 3 OF 4 · PAKKA YA KACHCHA?",
    body: "Press 1, 2, or 3 to guess if the paper measured it or only suspected it.",
    spoken:
      "Step 3 of 4, Pakka ya kachcha. Press 1, 2, or 3 to guess if the paper measured it or only suspected it.",
  },
  {
    kicker: "STEP 4 OF 4 · DOUBT & 2-HOST PODCAST",
    body: "Press A to ask a doubt or open 2-Host Podcast for Aarya & Shubh in 6 Indian languages.",
    spoken:
      "Step 4 of 4, Doubt and 2-Host Podcast. Press A to ask a doubt or open 2-Host Podcast for Aarya and Shubh in 6 Indian languages.",
  },
] as const;

const CERTAINTY_OPTIONS: {
  value: CertaintyLevel;
  keyNum: string;
  shortLabel: string;
  revealLabel: string;
}[] = [
  { value: "pakka", keyNum: "1", shortLabel: "Pakka", revealLabel: "Pakka — measured" },
  { value: "lagta_hai", keyNum: "2", shortLabel: "Lagta hai", revealLabel: "Lagta hai — authors suspect" },
  { value: "proof_kahan", keyNum: "3", shortLabel: "Proof kahan", revealLabel: "Proof kahan — not supported here" },
];

function getPaperMetaLabel(paperKey: string, isLive: boolean, paperId?: string): string {
  if (isLive) return "LIVE PAPER · AUDIO";
  if (paperKey === "story" || paperKey === "full" || paperKey === "attention" || paperKey === "attention-story") {
    return "arXiv · 1706.03762 · cs.CL";
  }
  if (paperKey === "lora") return "arXiv · 2106.09685 · cs.CL";
  if (paperKey === "cot") return "arXiv · 2201.11903 · cs.CL";
  return (paperId || paperKey).toUpperCase();
}

function ReaderPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const paperParam = params.get("paper");
  const legacyMode = params.get("p") === "full" ? "full" : "story";
  const paperKey = paperParam || legacyMode;
  const isLive = params.get("live") === "1";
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
  const [certaintyGuesses, setCertaintyGuesses] = useState<Record<string, CertaintyLevel>>({});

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

  // Slide-over drawer (Ask a Doubt / 2-Host Podcast), Guided Tour, Toast & Shortcuts state
  const [drawerMode, setDrawerMode] = useState<"doubt" | "podcast" | null>(null);
  const [doubtInput, setDoubtInput] = useState("");
  const [doubtLoading, setDoubtLoading] = useState(false);
  const [doubtReply, setDoubtReply] = useState<{
    text: string;
    audioUrl?: string;
    check?: string;
    checkAudioUrl?: string;
  } | null>(null);
  const [doubtError, setDoubtError] = useState("");
  const [checkInput, setCheckInput] = useState("");
  const [gradeLoading, setGradeLoading] = useState(false);
  const [gradeReply, setGradeReply] = useState<{
    right: boolean | null;
    text: string;
    audioUrl?: string;
  } | null>(null);
  const [gradeError, setGradeError] = useState("");
  const [loadStepIdx, setLoadStepIdx] = useState(0);
  const [micRecording, setMicRecording] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [flashcardOpen, setFlashcardOpen] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [toastMsg, setToastMsg] = useState("");
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doubtAudioRef = useRef<HTMLAudioElement | null>(null);
  const micRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const micChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<{
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
    onerror: (() => void) | null;
    start: () => void;
    stop: () => void;
  } | null>(null);
  const liveTranscriptRef = useRef("");

  // 2-Host Chai-Pe-Charcha Podcast state
  const [podcastLang, setPodcastLang] = useState<string>("en-IN");
  const [podcastLoading, setPodcastLoading] = useState(false);
  const [podcastTurns, setPodcastTurns] = useState<PodcastTurn[]>([]);
  const [podcastAudioUrl, setPodcastAudioUrl] = useState("");
  const [podcastPlaying, setPodcastPlaying] = useState(false);
  const [podcastError, setPodcastError] = useState("");
  const podcastAudioRef = useRef<HTMLAudioElement | null>(null);

  // Multilingual paper reading & region auto-detection state
  const [readLang, setReadLang] = useState<ReadLangCode>("en-IN");
  const [vibe, setVibe] = useState<ReadVibe>("classic");
  const [langLoading, setLangLoading] = useState(false);
  const [langError, setLangError] = useState("");
  const [activeLangClip, setActiveLangClip] = useState<LangClipEntry | null>(null);
  const [regionHint, setRegionHint] = useState<RegionHint | null>(null);
  const readLangRef = useRef<ReadLangCode>(readLang);
  const vibeRef = useRef<ReadVibe>(vibe);
  const activeLangClipRef = useRef<LangClipEntry | null>(activeLangClip);
  const langCacheRef = useRef<Record<string, LangClipEntry>>({});
  const inFlightLangRef = useRef<Record<string, Promise<LangClipEntry>>>({});
  const langReqRef = useRef(0);
  const autoPlayAfterLangRef = useRef(false);

  // Preferences
  const [calm, setCalm] = useState(false);
  const [lettersOn, setLettersOn] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [audiobook, setAudiobook] = useState(true);
  const [sleepMode, setSleepMode] = useState<SleepMode>("off");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const auxAudioRef = useRef<HTMLAudioElement | null>(null);
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playTokenRef = useRef(0);
  const goToRef = useRef<
    ((targetIdx: number, autoPlay: boolean, options?: { pushHistory?: boolean; restorePlayhead?: boolean }) => Promise<void>) | null
  >(null);
  const rafRef = useRef<number | null>(null);
  const speedRef = useRef(speed);
  const calmRef = useRef(calm);
  const audiobookRef = useRef(audiobook);
  const sleepModeRef = useRef<SleepMode>(sleepMode);
  const sleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scoreRef = useRef(score);
  const currentTimeRef = useRef(currentTime);
  const lastSavedSecRef = useRef(-1);
  const playheadsRef = useRef<Record<string, number>>({});
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const optionsMenuRef = useRef<HTMLDivElement | null>(null);
  const voiceMenuRef = useRef<HTMLDivElement | null>(null);
  const activeIdeaBtnRef = useRef<HTMLButtonElement | null>(null);

  readLangRef.current = readLang;
  vibeRef.current = vibe;
  activeLangClipRef.current = activeLangClip;
  speedRef.current = speed;
  calmRef.current = calm;
  audiobookRef.current = audiobook;
  sleepModeRef.current = sleepMode;
  scoreRef.current = score;
  currentTimeRef.current = currentTime;

  const announce = useCallback((msg: string) => {
    setStatusMsg("");
    setTimeout(() => setStatusMsg(msg), 25);
  }, []);

  const showToast = useCallback(
    (msg: string) => {
      setToastMsg(msg);
      announce(msg);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToastMsg(""), 2600);
    },
    [announce]
  );

  const stopAllAudio = useCallback(() => {
    playTokenRef.current += 1;
    autoPlayAfterLangRef.current = false;
    if (autoAdvanceTimerRef.current !== null) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    disposeAudioEl(audioRef);
    disposeAudioEl(auxAudioRef);
    disposeAudioEl(doubtAudioRef);
    disposeAudioEl(podcastAudioRef);
    setPodcastPlaying(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speechSynthesis cancel errors
      }
    }
    setPlaying(false);
  }, []);

  // Load paper & preferences once per paperKey/isLive
  useEffect(() => {
    const prefs = readPrefs();
    setCalm(prefs.calm);
    setLettersOn(prefs.lettersOn);
    setSpeed(prefs.speed);
    setAudiobook(prefs.audiobook !== false);
    setCertaintyGuesses({});
    try {
      if (typeof window !== "undefined" && !window.localStorage.getItem("ppy:tour_done")) {
        setTourStep(0);
      }
    } catch {
      // ignore storage errors
    }

    let alive = true;
    loadPaperBundle(paperKey, isLive)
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
        const restoredSec = validIdx === prog.i && prog.t && prog.t > 0 ? prog.t : 0;
        const initialPiece = b.paper.pieces[validIdx];
        if (initialPiece && restoredSec > 0) {
          playheadsRef.current[initialPiece.id] = restoredSec;
          setCurrentTime(restoredSec);
        } else {
          setCurrentTime(0);
        }
        lastSavedSecRef.current = Math.floor(restoredSec);
        setIdx(validIdx);
        writeProgress(b.paper.id, { i: validIdx, t: restoredSec, score: prog.score });
      })
      .catch((e) => {
        if (alive) announce(`Could not load paper: ${String(e)}`);
      });

    return () => {
      alive = false;
      stopAllAudio();
      if (sleepTimerRef.current) {
        clearTimeout(sleepTimerRef.current);
        sleepTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paperKey, isLive]);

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
    stopAllAudio();
    setInlineNote("");
    setAudioFailed(false);
    setTapOpen(false);
    setWashedClauseIdx(null);
    setQuizOpen(false);
    setQuizPicked(null);
    setActiveClip(null);
    setFinished(false);
    setIdx(clamped);
    const restored = playheadsRef.current[candidate.id] || 0;
    setCurrentTime(restored);
    lastSavedSecRef.current = Math.floor(restored);
    writeProgress(paper.id, { i: clamped, t: restored, score });
  }, [paramIndex, paper, idx, stopAllAudio, score]);

  // Persist prefs & apply live volume/playbackRate
  useEffect(() => {
    writePrefs({ calm, lettersOn, speed, audiobook });
    const vol = calm ? 0.65 : 1.0;
    for (const el of [audioRef.current, auxAudioRef.current, doubtAudioRef.current, podcastAudioRef.current]) {
      if (el) {
        el.playbackRate = speed;
        el.volume = vol;
      }
    }
  }, [calm, lettersOn, speed, audiobook]);

  // Cycle orchestration loader steps (0 -> 1 -> 2 every 2.2s) while Ask-a-Doubt or 2-Host Podcast runs
  useEffect(() => {
    if (!doubtLoading && !podcastLoading) {
      setLoadStepIdx(0);
      return;
    }
    setLoadStepIdx(0);
    const timer = setInterval(() => {
      setLoadStepIdx((prev) => (prev < 2 ? prev + 1 : 2));
    }, 2200);
    return () => clearInterval(timer);
  }, [doubtLoading, podcastLoading]);

  // Persist exact playhead (t seconds) smoothly while playing (every ~2s)
  useEffect(() => {
    if (!paper || activeClip) return;
    const whole = Math.floor(currentTime);
    if (Math.abs(whole - lastSavedSecRef.current) >= 2) {
      lastSavedSecRef.current = whole;
      writeProgress(paper.id, { i: idx, t: whole, score: scoreRef.current });
    }
  }, [paper, idx, currentTime, activeClip]);

  // Sleep timer countdown for 5m / 10m modes
  useEffect(() => {
    if (sleepTimerRef.current) {
      clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
    if (sleepMode !== "5m" && sleepMode !== "10m") return;
    const ms = sleepMode === "5m" ? 5 * 60_000 : 10 * 60_000;
    sleepTimerRef.current = setTimeout(() => {
      sleepTimerRef.current = null;
      stopAllAudio();
      setSleepMode("off");
      announce("Sleep timer finished. Playback paused.");
    }, ms);
    return () => {
      if (sleepTimerRef.current) {
        clearTimeout(sleepTimerRef.current);
        sleepTimerRef.current = null;
      }
    };
  }, [sleepMode, announce, stopAllAudio]);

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

  // Click outside Options or Voice Studio popover closes them cleanly
  useEffect(() => {
    if (!optionsOpen && !voiceMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (optionsOpen && !optionsMenuRef.current?.contains(target)) {
        setOptionsOpen(false);
      }
      if (voiceMenuOpen && !voiceMenuRef.current?.contains(target)) {
        setVoiceMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [optionsOpen, voiceMenuOpen]);

  const currentPiece = paper?.pieces[idx] ?? null;

  // Restore saved reading language & vibe, and run privacy-safe region detection once on mount
  useEffect(() => {
    let savedLang: string | null = null;
    try {
      if (typeof window !== "undefined") {
        savedLang = window.localStorage.getItem("ppy:read_lang");
        if (isReadLangCode(savedLang)) {
          setReadLang(savedLang);
          setPodcastLang(savedLang);
        }
        const savedVibe = window.localStorage.getItem("ppy:vibe");
        if (isReadVibe(savedVibe)) {
          setVibe(savedVibe);
        }
      }
    } catch {
      // ignore storage errors
    }

    if (savedLang) return;

    let alive = true;
    fetch("/api/region-lang")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!alive || !data) return;
        if (data.lang === "ta-IN" || data.lang === "bn-IN" || data.lang === "te-IN") {
          const fallbackMeta = READ_LANGS.find((l) => l.code === data.lang);
          setRegionHint({
            lang: data.lang,
            native_label:
              typeof data.native_label === "string" && data.native_label.trim()
                ? data.native_label.trim()
                : fallbackMeta?.label || data.lang,
            name:
              typeof data.name === "string" && data.name.trim()
                ? data.name.trim()
                : fallbackMeta?.name || data.lang,
            region: typeof data.region === "string" ? data.region.trim() : "",
          });
        }
      })
      .catch(() => {
        // Gracefully ignore when offline or on static host
      });

    return () => {
      alive = false;
    };
  }, []);

  const fetchLocalizedClip = useCallback(
    async (
      targetPaper: PaperData,
      targetPiece: Piece,
      lang: ReadLangCode,
      isCalm: boolean,
      targetVibe: ReadVibe
    ): Promise<LangClipEntry> => {
      const key = `${targetPaper.id}:${targetPiece.id}:${lang}:${targetVibe}:${isCalm ? "calm" : "std"}`;
      const cached = langCacheRef.current[key];
      if (cached) return cached;

      const existing = inFlightLangRef.current[key];
      if (existing) return existing;

      const req = (async () => {
        const res = await fetch("/api/read-lang", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: targetPaper.title,
            section: targetPiece.section,
            text: targetPiece.text,
            lang,
            vibe: targetVibe,
            piece_index: Math.max(0, targetPaper.pieces.findIndex((p) => p.id === targetPiece.id)),
            total_pieces: targetPaper.pieces.length,
            certainty_level: targetPiece.certainty?.level || "",
            calm: isCalm,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            (typeof data.error === "string" && data.error.trim()) ||
              `Could not adapt audio (${res.status}).`
          );
        }
        const rawAudio = typeof data.audio === "string" ? data.audio.trim() : "";
        if (!rawAudio) {
          throw new Error("Localized audio was empty.");
        }
        const audio = rawAudio.startsWith("data:")
          ? rawAudio
          : `data:audio/wav;base64,${rawAudio}`;
        const peaks = Array.isArray(data.peaks)
          ? data.peaks.filter((v: unknown): v is number => typeof v === "number")
          : [];
        const dur = typeof data.duration === "number" && data.duration > 0 ? data.duration : 0;
        const text =
          typeof data.text === "string" && data.text.trim() ? data.text.trim() : targetPiece.text;
        const voice = typeof data.voice === "string" ? data.voice.trim() : "";
        const resolvedVibe: ReadVibe = isReadVibe(data.vibe) ? data.vibe : targetVibe;
        const prosody =
          data.prosody && typeof data.prosody === "object"
            ? {
                pace: typeof data.prosody.pace === "number" ? data.prosody.pace : undefined,
                pitch: typeof data.prosody.pitch === "number" ? data.prosody.pitch : undefined,
                emotion:
                  typeof data.prosody.emotion === "string" ? data.prosody.emotion : undefined,
              }
            : undefined;

        const entry: LangClipEntry = {
          text,
          audio,
          peaks,
          duration: dur,
          voice,
          vibe: resolvedVibe,
          prosody,
        };
        langCacheRef.current[key] = entry;
        return entry;
      })();

      inFlightLangRef.current[key] = req;
      try {
        return await req;
      } finally {
        delete inFlightLangRef.current[key];
      }
    },
    []
  );

  // Load real peaks & duration for current Hinglish/default clip (never resets playhead when toggling tapOpen!)
  useEffect(() => {
    const clip = activeClip || currentPiece;
    if (!clip) return;
    if (!activeClip && (readLang !== "en-IN" || vibe === "chill") && !langError) return;
    const audioKey = (calm && clip.calm) || clip.audio || "";
    const isDirect =
      audioKey.startsWith("data:") ||
      audioKey.startsWith("blob:") ||
      audioKey.startsWith("http://") ||
      audioKey.startsWith("https://");
    const url = audioKey ? (isDirect ? audioKey : `${base}${audioKey}`) : "";
    setActiveAudioUrl(url);
    const knownDur = !isDirect && audioKey && peaksData ? peaksData.durations[audioKey] || 0 : 0;
    if (knownDur) setDuration(knownDur);

    if (!isDirect && audioKey && peaksData?.peaks[audioKey]) {
      setClipPeaks(peaksData.peaks[audioKey]);
    } else if (url) {
      decodePeaksFromUrl(url, 200).then((p) => setClipPeaks(p)).catch(() => setClipPeaks([]));
    } else {
      setClipPeaks([]);
    }
  }, [currentPiece, activeClip, calm, base, peaksData, readLang, vibe, langError]);

  const playClip = useCallback(
    (
      clip: ClipRef,
      startAtSec = 0,
      overridePeaks?: number[],
      overrideDuration?: number
    ): Promise<boolean> => {
      stopAllAudio();
      const myToken = playTokenRef.current;
      const audioKey = (calmRef.current && clip.calm) || clip.audio || "";
      if (!audioKey) {
        setAudioFailed(true);
        announce("audio nahi mila");
        return Promise.resolve(false);
      }
      setAudioFailed(false);
      const isDirect =
        audioKey.startsWith("data:") ||
        audioKey.startsWith("blob:") ||
        audioKey.startsWith("http://") ||
        audioKey.startsWith("https://");
      const url = isDirect ? audioKey : `${base}${audioKey}`;
      setActiveAudioUrl(url);
      if (overridePeaks && overridePeaks.length > 0) {
        setClipPeaks(overridePeaks);
      } else if (!isDirect && peaksData?.peaks[audioKey]) {
        setClipPeaks(peaksData.peaks[audioKey]);
      } else {
        decodePeaksFromUrl(url, 200).then((p) => {
          if (playTokenRef.current === myToken) setClipPeaks(p);
        });
      }
      if (overrideDuration && overrideDuration > 0) {
        setDuration(overrideDuration);
      }

      return new Promise((resolve) => {
        const a = new Audio(url);
        audioRef.current = a;
        a.playbackRate = speedRef.current;
        a.volume = calmRef.current ? 0.65 : 1.0;

        const tick = () => {
          if (playTokenRef.current !== myToken || audioRef.current !== a) return;
          setCurrentTime(a.currentTime);
          if (Number.isFinite(a.duration) && a.duration > 0) setDuration(a.duration);
          if (!a.paused && !a.ended) rafRef.current = requestAnimationFrame(tick);
        };

        a.onloadedmetadata = () => {
          if (playTokenRef.current !== myToken || audioRef.current !== a) return;
          if (Number.isFinite(a.duration) && a.duration > 0) {
            setDuration(a.duration);
            if (startAtSec > 0 && startAtSec < a.duration) {
              a.currentTime = startAtSec;
              setCurrentTime(startAtSec);
            }
          }
        };
        a.ontimeupdate = () => {
          if (playTokenRef.current !== myToken || audioRef.current !== a) return;
          setCurrentTime(a.currentTime);
        };
        a.onended = () => {
          if (playTokenRef.current !== myToken) return resolve(false);
          if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
          const finalDur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : duration;
          disposeAudioEl(audioRef);
          setPlaying(false);
          setCurrentTime(finalDur);
          resolve(true);
        };
        a.onerror = () => {
          if (playTokenRef.current !== myToken) return resolve(false);
          disposeAudioEl(audioRef);
          setPlaying(false);
          setAudioFailed(true);
          announce("audio nahi mila");
          resolve(false);
        };

        a.play()
          .then(() => {
            if (playTokenRef.current !== myToken || audioRef.current !== a) {
              a.onended = null;
              a.onerror = null;
              a.ontimeupdate = null;
              a.onloadedmetadata = null;
              try {
                a.pause();
                a.src = "";
                a.load();
              } catch {
                // ignore
              }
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
            if (playTokenRef.current === myToken) {
              disposeAudioEl(audioRef);
              setPlaying(false);
              announce("Press Play or Space to start audio.");
            }
            resolve(false);
          });
      });
    },
    [base, peaksData, stopAllAudio, announce, duration]
  );

  const playAuxClip = useCallback(
    (clip: ClipRef): Promise<boolean> => {
      stopAllAudio();
      const myToken = playTokenRef.current;
      const audioKey = (calmRef.current && clip.calm) || clip.audio || "";
      if (!audioKey) return Promise.resolve(false);
      const isDirect =
        audioKey.startsWith("data:") ||
        audioKey.startsWith("blob:") ||
        audioKey.startsWith("http://") ||
        audioKey.startsWith("https://");
      const url = isDirect ? audioKey : `${base}${audioKey}`;

      return new Promise((resolve) => {
        const a = new Audio(url);
        auxAudioRef.current = a;
        a.playbackRate = speedRef.current;
        a.volume = calmRef.current ? 0.65 : 1.0;

        a.onended = () => {
          if (playTokenRef.current !== myToken) return resolve(false);
          disposeAudioEl(auxAudioRef);
          setPlaying(false);
          resolve(true);
        };
        a.onerror = () => {
          if (playTokenRef.current !== myToken) return resolve(false);
          disposeAudioEl(auxAudioRef);
          setPlaying(false);
          resolve(false);
        };

        a.play()
          .then(() => {
            if (playTokenRef.current !== myToken || auxAudioRef.current !== a) {
              a.onended = null;
              a.onerror = null;
              try {
                a.pause();
                a.src = "";
                a.load();
              } catch {
                // ignore
              }
              return resolve(false);
            }
            setPlaying(true);
          })
          .catch(() => {
            if (playTokenRef.current === myToken) {
              disposeAudioEl(auxAudioRef);
              setPlaying(false);
            }
            resolve(false);
          });
      });
    },
    [base, stopAllAudio]
  );

  const startQuiz = useCallback(
    async (piece: Piece) => {
      if (!piece.quiz) return;
      stopAllAudio();
      setQuizOpen(true);
      setQuizPicked(null);
      playQuizBlip(true, calmRef.current);
      announce("Alright, quick check. Pick 1, 2, or 3, or press R to hear the options read aloud.");
    },
    [stopAllAudio, announce]
  );

  const handleReadQuizAloud = useCallback(() => {
    if (!currentPiece?.quiz?.audio) return;
    void playAuxClip({
      text: `${currentPiece.quiz.q} ${currentPiece.quiz.options.map((o, k) => `${k + 1}. ${o}.`).join(" ")}`,
      audio: currentPiece.quiz.audio,
    });
  }, [currentPiece, playAuxClip]);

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
      stopAllAudio();
      setInRematch(false);
      setFinished(true);
    },
    [paper, inRematch, playClip, startQuiz, stopAllAudio]
  );

  const handleMainChapterEnded = useCallback(
    async (piece: Piece, pieceIdx: number, token: number) => {
      if (playTokenRef.current !== token || !paper) return;

      if (sleepModeRef.current === "chapter") {
        setSleepMode("off");
        announce("Sleep timer paused at end of chapter.");
        return;
      }

      // If chapter has an unanswered quiz: NEVER auto-advance; stop main audio and open quiz
      if (piece.quiz && scoreRef.current[piece.id] === undefined) {
        if (autoAdvanceTimerRef.current !== null) {
          clearTimeout(autoAdvanceTimerRef.current);
          autoAdvanceTimerRef.current = null;
        }
        await startQuiz(piece);
        return;
      }

      if (piece.notes) {
        const ok = await playGraphNotes(
          piece.notes,
          announce,
          () => playTokenRef.current !== token
        );
        if (!ok || playTokenRef.current !== token) return;
      }

      if (!audiobookRef.current) return;

      if (pieceIdx + 1 >= paper.pieces.length) {
        finishOrRematch(scoreRef.current);
        return;
      }

      if (autoAdvanceTimerRef.current !== null) {
        clearTimeout(autoAdvanceTimerRef.current);
      }
      setInlineNote("Next chapter…");
      announce("Next chapter…");
      autoAdvanceTimerRef.current = setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        if (playTokenRef.current !== token) return;
        setInlineNote("");
        goToRef.current?.(pieceIdx + 1, true);
      }, 1200);
    },
    [paper, announce, startQuiz, finishOrRematch]
  );

  // Sync localized text, peaks, duration & audio whenever readLang, vibe, piece, or calm changes
  useEffect(() => {
    if (activeClip) return;
    if (readLang === "en-IN" && vibe === "classic") {
      langReqRef.current += 1;
      setActiveLangClip(null);
      setLangLoading(false);
      setLangError("");
      if (autoPlayAfterLangRef.current && currentPiece) {
        autoPlayAfterLangRef.current = false;
        const pieceAtStart = currentPiece;
        const idxAtStart = idx;
        playClip(pieceAtStart, 0).then((finishedClip) => {
          if (finishedClip) handleMainChapterEnded(pieceAtStart, idxAtStart, playTokenRef.current);
        });
      }
      return;
    }
    if (!paper || !currentPiece) return;

    const key = `${paper.id}:${currentPiece.id}:${readLang}:${vibe}:${calm ? "calm" : "std"}`;
    const cached = langCacheRef.current[key];
    if (cached) {
      langReqRef.current += 1;
      setActiveLangClip(cached);
      setActiveAudioUrl(cached.audio);
      if (cached.peaks.length > 0) setClipPeaks(cached.peaks);
      if (cached.duration > 0) setDuration(cached.duration);
      setAudioFailed(false);
      setLangLoading(false);
      setLangError("");
      if (autoPlayAfterLangRef.current) {
        autoPlayAfterLangRef.current = false;
        const pieceAtStart = currentPiece;
        const idxAtStart = idx;
        playClip({ text: cached.text, audio: cached.audio }, 0, cached.peaks, cached.duration).then(
          (finishedClip) => {
            if (finishedClip) handleMainChapterEnded(pieceAtStart, idxAtStart, playTokenRef.current);
          }
        );
      }
      return;
    }

    const reqId = ++langReqRef.current;
    const shouldAutoPlay = autoPlayAfterLangRef.current;
    if (audioRef.current) stopAllAudio();
    if (shouldAutoPlay) autoPlayAfterLangRef.current = true;
    const reqToken = playTokenRef.current;
    const pieceAtStart = currentPiece;
    const idxAtStart = idx;
    setActiveLangClip(null);
    setLangLoading(true);
    setLangError("");

    fetchLocalizedClip(paper, pieceAtStart, readLang, calm, vibe)
      .then((entry) => {
        if (langReqRef.current !== reqId) return;
        setActiveLangClip(entry);
        setActiveAudioUrl(entry.audio);
        if (entry.peaks.length > 0) {
          setClipPeaks(entry.peaks);
        } else {
          decodePeaksFromUrl(entry.audio, 200)
            .then((p) => {
              if (langReqRef.current === reqId) setClipPeaks(p);
            })
            .catch(() => {});
        }
        if (entry.duration > 0) setDuration(entry.duration);
        setCurrentTime(0);
        setAudioFailed(false);
        setLangLoading(false);
        if (autoPlayAfterLangRef.current && playTokenRef.current === reqToken) {
          autoPlayAfterLangRef.current = false;
          playClip({ text: entry.text, audio: entry.audio }, 0, entry.peaks, entry.duration).then(
            (finishedClip) => {
              if (finishedClip) {
                handleMainChapterEnded(pieceAtStart, idxAtStart, playTokenRef.current);
              }
            }
          );
        }
      })
      .catch(() => {
        if (langReqRef.current !== reqId) return;
        const canAutoPlay = autoPlayAfterLangRef.current && playTokenRef.current === reqToken;
        autoPlayAfterLangRef.current = false;
        setLangLoading(false);
        setLangError("Live Sarvam voice unavailable — defaulting cleanly to English/Hinglish");
        if (canAutoPlay) {
          playClip(pieceAtStart, 0).then((finishedClip) => {
            if (finishedClip) handleMainChapterEnded(pieceAtStart, idxAtStart, playTokenRef.current);
          });
        }
      });
  }, [paper, currentPiece, idx, readLang, vibe, calm, activeClip, stopAllAudio, fetchLocalizedClip, playClip, handleMainChapterEnded]);

  const handleSelectReadLang = useCallback(
    (code: ReadLangCode) => {
      try {
        if (typeof window !== "undefined") {
          window.localStorage.setItem("ppy:read_lang", code);
        }
      } catch {
        // ignore storage errors
      }
      setRegionHint(null);
      setLangError("");
      setPodcastLang(code);
      if (code === readLangRef.current) return;
      const wasPlaying = playing || Boolean(audioRef.current && !audioRef.current.paused);
      stopAllAudio();
      setCurrentTime(0);
      autoPlayAfterLangRef.current = wasPlaying;
      setReadLang(code);
      const langMeta = READ_LANGS.find((l) => l.code === code);
      if (langMeta) announce(`Reading language set to ${langMeta.name}.`);
    },
    [playing, stopAllAudio, announce]
  );

  const handleSelectVibe = useCallback(
    (next: ReadVibe) => {
      if (vibeRef.current === next) return;
      try {
        if (typeof window !== "undefined") {
          window.localStorage.setItem("ppy:vibe", next);
        }
      } catch {
        // ignore storage errors
      }
      setLangError("");
      const wasPlaying = playing || Boolean(audioRef.current && !audioRef.current.paused);
      stopAllAudio();
      setCurrentTime(0);
      autoPlayAfterLangRef.current = wasPlaying;
      setVibe(next);
      playToggleTone(next === "chill", !calmRef.current && readSfxEnabled());
      showToast(
        next === "chill"
          ? "Hooked · Simran ON — energetic 3-beat cadence"
          : "Classic · Aarya ON — warm steady narration"
      );
    },
    [playing, stopAllAudio, showToast]
  );

  const handleToggleVibe = useCallback(() => {
    handleSelectVibe(vibeRef.current === "chill" ? "classic" : "chill");
  }, [handleSelectVibe]);

  const dismissRegionHint = useCallback(() => {
    setRegionHint(null);
  }, []);

  const goTo = useCallback(
    async (
      targetIdx: number,
      autoPlay: boolean,
      options?: { pushHistory?: boolean; restorePlayhead?: boolean }
    ) => {
      if (!paper) return;

      if (targetIdx < 0) {
        // From idea 1, back returns to library
        stopAllAudio();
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

      stopAllAudio();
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
      lastSavedSecRef.current = Math.floor(savedTime);
      writeProgress(paper.id, { i: targetIdx, t: savedTime, score });

      if (options?.pushHistory !== false) {
        const qs = new URLSearchParams();
        if (paperParam) {
          qs.set("paper", paperParam);
        } else if (legacyMode === "full") {
          qs.set("p", "full");
        }
        if (isLive) qs.set("live", "1");
        qs.set("i", String(targetIdx));
        router.push(`/read/?${qs.toString()}`, { scroll: false });
      }

      if (!autoPlay) return;

      let finishedClip = false;
      const targetLang = readLangRef.current;
      const targetVibe = vibeRef.current;
      if (targetLang !== "en-IN" || targetVibe === "chill") {
        const goToToken = playTokenRef.current;
        try {
          setLangLoading(true);
          setLangError("");
          const entry = await fetchLocalizedClip(
            paper,
            candidate,
            targetLang,
            calmRef.current,
            targetVibe
          );
          if (playTokenRef.current !== goToToken) return;
          setActiveLangClip(entry);
          setLangLoading(false);
          finishedClip = await playClip(
            { text: entry.text, audio: entry.audio },
            savedTime,
            entry.peaks,
            entry.duration
          );
        } catch {
          if (playTokenRef.current !== goToToken) return;
          setLangLoading(false);
          setLangError("Live Sarvam voice unavailable — defaulting cleanly to English/Hinglish");
          finishedClip = await playClip(candidate, savedTime);
        }
      } else {
        finishedClip = await playClip(candidate, savedTime);
      }
      if (!finishedClip) return;
      await handleMainChapterEnded(candidate, targetIdx, playTokenRef.current);
    },
    [
      paper,
      idx,
      stopAllAudio,
      router,
      finishOrRematch,
      score,
      announce,
      paperParam,
      legacyMode,
      isLive,
      playClip,
      fetchLocalizedClip,
      handleMainChapterEnded,
    ]
  );

  goToRef.current = goTo;

  const handleBack = useCallback(() => {
    if (idx <= 0) {
      stopAllAudio();
      router.push("/paper/");
      return;
    }
    goTo(idx - 1, false, { pushHistory: true, restorePlayhead: true });
  }, [idx, stopAllAudio, router, goTo]);

  const handleForward = useCallback(() => {
    goTo(idx + 1, true, { pushHistory: true, restorePlayhead: false });
  }, [idx, goTo]);

  const handleAnswer = useCallback(
    async (optIdx: number) => {
      if (!currentPiece?.quiz || !paper || quizPicked !== null) return;
      stopAllAudio();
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
      const done = await playAuxClip(fb);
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
    [currentPiece, paper, quizPicked, stopAllAudio, score, inRematch, idx, playAuxClip, playClip, goTo, rematchQueue, startQuiz]
  );

  const handlePlayPause = useCallback(() => {
    const speechSpeaking =
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      window.speechSynthesis.speaking;
    const anyAudioActive =
      playing ||
      podcastPlaying ||
      autoAdvanceTimerRef.current !== null ||
      Boolean(audioRef.current && !audioRef.current.paused) ||
      Boolean(auxAudioRef.current && !auxAudioRef.current.paused) ||
      Boolean(doubtAudioRef.current && !doubtAudioRef.current.paused) ||
      Boolean(podcastAudioRef.current && !podcastAudioRef.current.paused) ||
      speechSpeaking;

    if (anyAudioActive) {
      if (paper && !activeClip && currentPiece) {
        const sec = audioRef.current ? audioRef.current.currentTime : currentTimeRef.current;
        playheadsRef.current[currentPiece.id] = sec;
        const whole = Math.floor(sec);
        lastSavedSecRef.current = whole;
        writeProgress(paper.id, { i: idx, t: whole, score: scoreRef.current });
      }
      stopAllAudio();
      setInlineNote("");
      return;
    }

    if (!currentPiece || audioFailed || langLoading) return;
    const isMainChapter = !activeClip;
    const localized =
      isMainChapter && (readLangRef.current !== "en-IN" || vibeRef.current === "chill")
        ? activeLangClipRef.current
        : null;
    const clipToPlay: ClipRef = localized
      ? { text: localized.text, audio: localized.audio }
      : activeClip || currentPiece;
    const startSec =
      isMainChapter && duration > 0 && currentTimeRef.current >= duration - 0.4
        ? 0
        : currentTimeRef.current;
    const pieceAtStart = currentPiece;
    const idxAtStart = idx;
    playClip(
      clipToPlay,
      startSec,
      localized ? localized.peaks : undefined,
      localized ? localized.duration : undefined
    ).then(async (finishedClip) => {
      if (!finishedClip || !isMainChapter) return;
      await handleMainChapterEnded(pieceAtStart, idxAtStart, playTokenRef.current);
    });
  }, [
    playing,
    podcastPlaying,
    paper,
    activeClip,
    currentPiece,
    idx,
    stopAllAudio,
    audioFailed,
    langLoading,
    duration,
    playClip,
    handleMainChapterEnded,
  ]);

  const handleSeek = useCallback(
    (ratio: number) => {
      if (!duration) return;
      const nextTime = Math.max(0, Math.min(duration, ratio * duration));
      setCurrentTime(nextTime);
      if (currentPiece) {
        playheadsRef.current[currentPiece.id] = nextTime;
      }
      if (paper && !activeClip) {
        lastSavedSecRef.current = Math.floor(nextTime);
        writeProgress(paper.id, { i: idx, t: Math.floor(nextTime), score: scoreRef.current });
      }
      if (audioRef.current) {
        audioRef.current.currentTime = nextTime;
      }
    },
    [duration, currentPiece, paper, activeClip, idx]
  );

  const handleSeekBy = useCallback(
    (deltaSec: number) => {
      if (!duration) return;
      const nextTime = Math.max(0, Math.min(duration, currentTimeRef.current + deltaSec));
      setCurrentTime(nextTime);
      if (currentPiece) {
        playheadsRef.current[currentPiece.id] = nextTime;
      }
      if (paper && !activeClip) {
        lastSavedSecRef.current = Math.floor(nextTime);
        writeProgress(paper.id, { i: idx, t: Math.floor(nextTime), score: scoreRef.current });
      }
      if (audioRef.current) {
        audioRef.current.currentTime = nextTime;
      }
      announce(`${deltaSec < 0 ? "Back" : "Forward"} ${Math.abs(deltaSec)} seconds.`);
    },
    [duration, currentPiece, paper, activeClip, idx, announce]
  );

  const cycleSleepMode = useCallback(() => {
    setSleepMode((cur) => {
      const next = SLEEP_MODES[(SLEEP_MODES.indexOf(cur) + 1) % SLEEP_MODES.length];
      announce(SLEEP_ANNOUNCE[next]);
      return next;
    });
  }, [announce]);

  const toggleAudiobook = useCallback(() => {
    setAudiobook((prev) => {
      const next = !prev;
      playToggleTone(next, !calmRef.current && readSfxEnabled());
      showToast(
        next
          ? "Audiobook ON — auto-plays next chapter"
          : "Audiobook OFF — stops after chapter"
      );
      return next;
    });
  }, [showToast]);

  const toggleLetters = useCallback(() => {
    setLettersOn((prev) => {
      const next = !prev;
      playToggleTone(next, !calmRef.current && readSfxEnabled());
      showToast(
        next
          ? "Letter keys ON — N/P/S/A/G/C shortcuts active"
          : "Letter keys OFF — screen-reader safe"
      );
      return next;
    });
  }, [showToast]);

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
    stopAllAudio();
    const myToken = playTokenRef.current;
    await playGraphNotes(currentPiece.notes, announce, () => playTokenRef.current !== myToken);
  }, [currentPiece, stopAllAudio, announce]);

  const cycleSpeed = useCallback(() => {
    setSpeed((cur) => {
      const i = SPEEDS.indexOf(cur as (typeof SPEEDS)[number]);
      return SPEEDS[(i + 1) % SPEEDS.length];
    });
  }, []);

  const toggleCalm = useCallback(() => {
    setCalm((prev) => {
      const next = !prev;
      playToggleTone(next, !next && readSfxEnabled());
      showToast(
        next
          ? "Calm ON — softer volume, no sound effects"
          : "Calm OFF — full expressive volume"
      );
      return next;
    });
  }, [showToast]);

  const handleAudioGuide = useCallback(() => {
    stopAllAudio();
    const title = paper?.title || "this paper";
    const total = paper?.pieces.length || 8;
    const section = currentPiece?.section || "Overview";
    const msg = `You are on ${title}, Idea ${idx + 1} of ${total}, ${section}. Press Space to play, Left or Right arrow for chapters, S for Samjha nahi, A to ask a doubt, or 1, 2, 3 to guess Pakka ya kachcha.`;
    showToast(msg);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(msg);
        utter.rate = 1.02;
        utter.volume = calmRef.current ? 0.7 : 1.0;
        window.speechSynthesis.speak(utter);
      } catch {
        // ignore speechSynthesis errors
      }
    }
  }, [paper, currentPiece, idx, showToast, stopAllAudio]);

  const startPodcastPlayback = useCallback(
    (url: string) => {
      stopAllAudio();
      const myToken = playTokenRef.current;
      const a = new Audio(url);
      a.playbackRate = speedRef.current;
      a.volume = calmRef.current ? 0.65 : 1.0;
      a.onended = () => {
        if (playTokenRef.current !== myToken) return;
        disposeAudioEl(podcastAudioRef);
        setPodcastPlaying(false);
      };
      a.onerror = () => {
        if (playTokenRef.current !== myToken) return;
        disposeAudioEl(podcastAudioRef);
        setPodcastPlaying(false);
      };
      podcastAudioRef.current = a;
      a.play()
        .then(() => {
          if (playTokenRef.current !== myToken || podcastAudioRef.current !== a) {
            a.onended = null;
            a.onerror = null;
            try {
              a.pause();
              a.src = "";
              a.load();
            } catch {
              // ignore
            }
            return;
          }
          setPodcastPlaying(true);
        })
        .catch(() => {
          if (playTokenRef.current === myToken) {
            disposeAudioEl(podcastAudioRef);
            setPodcastPlaying(false);
          }
        });
    },
    [stopAllAudio]
  );

  const togglePodcastPlay = useCallback(() => {
    if (!podcastAudioUrl) return;
    if (!podcastAudioRef.current) {
      startPodcastPlayback(podcastAudioUrl);
      return;
    }
    if (podcastAudioRef.current.paused) {
      const myToken = playTokenRef.current;
      const a = podcastAudioRef.current;
      a.play()
        .then(() => {
          if (playTokenRef.current !== myToken || podcastAudioRef.current !== a) {
            a.pause();
            return;
          }
          setPodcastPlaying(true);
        })
        .catch(() => setPodcastPlaying(false));
    } else {
      podcastAudioRef.current.pause();
      setPodcastPlaying(false);
    }
  }, [podcastAudioUrl, startPodcastPlayback]);

  const replayPodcast = useCallback(() => {
    if (!podcastAudioUrl) return;
    startPodcastPlayback(podcastAudioUrl);
  }, [podcastAudioUrl, startPodcastPlayback]);

  const generatePodcast = useCallback(
    async (overrideLang?: string) => {
      if (!paper || !currentPiece || podcastLoading) return;
      const targetLang = overrideLang || podcastLang;
      stopAllAudio();
      const myToken = playTokenRef.current;
      setPodcastLoading(true);
      setPodcastError("");
      setPodcastTurns([]);
      setPodcastAudioUrl("");

      try {
        const res = await fetch("/api/podcast", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: paper.title,
            section: currentPiece.section,
            text: currentPiece.text,
            lang: targetLang,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setPodcastError(
            data.error || "Could not generate 2-host audio right now. Try again shortly."
          );
          return;
        }
        const turns: PodcastTurn[] = Array.isArray(data.turns)
          ? data.turns.filter(
              (t: unknown): t is PodcastTurn =>
                Boolean(t) &&
                typeof (t as PodcastTurn).name === "string" &&
                typeof (t as PodcastTurn).text === "string"
            )
          : [];
        setPodcastTurns(turns);

        if (typeof data.audio === "string" && data.audio.trim()) {
          const url = data.audio.startsWith("data:")
            ? data.audio
            : `data:audio/wav;base64,${data.audio}`;
          setPodcastAudioUrl(url);
          if (playTokenRef.current === myToken) {
            startPodcastPlayback(url);
          }
        }
      } catch {
        setPodcastError(
          "2-Host Podcast runs when connected to the local Python server (python server.py)."
        );
      } finally {
        setPodcastLoading(false);
      }
    },
    [paper, currentPiece, podcastLoading, podcastLang, stopAllAudio, startPodcastPlayback]
  );

  const handleCertaintyGuess = useCallback(
    (guess: CertaintyLevel) => {
      if (!currentPiece?.certainty || !paper) return;
      if (certaintyGuesses[currentPiece.id]) return;

      setCertaintyGuesses((prev) => ({ ...prev, [currentPiece.id]: guess }));
      const actual = currentPiece.certainty.level;
      const isCorrect = guess === actual;
      playQuizBlip(isCorrect, calmRef.current);

      const reveal =
        CERTAINTY_OPTIONS.find((o) => o.value === actual)?.revealLabel || actual;
      announce(
        `${isCorrect ? "Sahi pakda!" : "Thoda alag nikla."} ${reveal}. ${currentPiece.certainty.section}.`
      );

      fetch("/api/guess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paper_id: paper.id,
          claim_id: currentPiece.id,
          intended: actual,
          guessed: guess,
        }),
      }).catch(() => {
        // Silently ignore if offline or static host
      });
    },
    [currentPiece, paper, certaintyGuesses, announce]
  );

  const playDoubtAudio = useCallback(
    (url: string) => {
      stopAllAudio();
      const myToken = playTokenRef.current;
      const a = new Audio(url);
      a.playbackRate = speedRef.current;
      a.volume = calmRef.current ? 0.65 : 1.0;
      a.onended = () => {
        if (playTokenRef.current !== myToken) return;
        disposeAudioEl(doubtAudioRef);
      };
      a.onerror = () => {
        if (playTokenRef.current !== myToken) return;
        disposeAudioEl(doubtAudioRef);
      };
      doubtAudioRef.current = a;
      a.play()
        .then(() => {
          if (playTokenRef.current !== myToken || doubtAudioRef.current !== a) {
            a.onended = null;
            a.onerror = null;
            try {
              a.pause();
              a.src = "";
              a.load();
            } catch {
              // ignore
            }
          }
        })
        .catch(() => {
          if (playTokenRef.current === myToken) {
            disposeAudioEl(doubtAudioRef);
          }
        });
    },
    [stopAllAudio]
  );

  const closeTour = useCallback(() => {
    setTourStep(null);
    try {
      window.localStorage.setItem("ppy:tour_done", "1");
    } catch {
      // ignore storage errors
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  const startTour = useCallback(() => {
    setShortcutsOpen(false);
    setDrawerMode(null);
    setTourStep(0);
    playStepBeacon(0, !calmRef.current && readSfxEnabled());
  }, []);

  const advanceTour = useCallback(() => {
    setTourStep((cur) => {
      if (cur === null) return null;
      const next = cur + 1;
      if (next >= TOUR_STEPS.length) {
        try {
          window.localStorage.setItem("ppy:tour_done", "1");
        } catch {
          // ignore
        }
        return null;
      }
      playStepBeacon(next, !calmRef.current && readSfxEnabled());
      return next;
    });
  }, []);

  const speakTourStep = useCallback(
    (stepIndex: number) => {
      const step = TOUR_STEPS[stepIndex];
      if (!step) return;
      playStepBeacon(stepIndex, !calmRef.current && readSfxEnabled());
      announce(step.spoken);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(step.spoken);
          utter.rate = 1.02;
          utter.volume = calmRef.current ? 0.7 : 1.0;
          window.speechSynthesis.speak(utter);
        } catch {
          // ignore
        }
      }
    },
    [announce]
  );

  const submitDoubt = useCallback(
    async (rawQuestion: string) => {
      const q = rawQuestion.trim().slice(0, 300);
      if (!q || doubtLoading) return;

      // Pause all audio cleanly before answering
      stopAllAudio();

      setDoubtLoading(true);
      setDoubtError("");
      setDoubtReply(null);
      setCheckInput("");
      setGradeReply(null);
      setGradeError("");

      try {
        const contextStr = `${paper?.title || ""} — ${currentPiece?.section || ""}: ${
          currentPiece?.text || ""
        }`.slice(0, 800);
        const res = await fetch("/api/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: q,
            current: contextStr,
            calm: calmRef.current,
            lang: readLangRef.current,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setDoubtError(
            (typeof data.error === "string" && data.error.trim()) ||
              `Server error (${res.status}). Try again shortly.`
          );
          return;
        }
        const replyText =
          typeof data.text === "string" && data.text.trim()
            ? data.text.trim()
            : typeof data.answer === "string"
            ? data.answer.trim()
            : "";
        let audioUrl: string | undefined;
        if (typeof data.audio === "string" && data.audio.trim()) {
          audioUrl = data.audio.startsWith("data:")
            ? data.audio
            : `data:audio/wav;base64,${data.audio}`;
        }
        const checkText =
          typeof data.check === "string" && data.check.trim() ? data.check.trim() : undefined;
        let checkAudioUrl: string | undefined;
        if (typeof data.check_audio === "string" && data.check_audio.trim()) {
          checkAudioUrl = data.check_audio.startsWith("data:")
            ? data.check_audio
            : `data:audio/wav;base64,${data.check_audio}`;
        }
        setDoubtReply({
          text: replyText || "Is chapter ke notes mein iska seedha jawab nahi mila.",
          audioUrl,
          check: checkText,
          checkAudioUrl,
        });
        if (replyText) announce(replyText);
        if (audioUrl) playDoubtAudio(audioUrl);
      } catch {
        setDoubtError(
          "Ask a doubt runs when connected to the local Python server (python server.py)."
        );
      } finally {
        setDoubtLoading(false);
      }
    },
    [doubtLoading, paper, currentPiece, announce, playDoubtAudio, stopAllAudio]
  );

  const submitGrade = useCallback(async () => {
    const checkQ = doubtReply?.check;
    const reply = checkInput.trim().slice(0, 300);
    if (!checkQ || !reply || gradeLoading) return;

    setGradeLoading(true);
    setGradeError("");
    setGradeReply(null);

    try {
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          check: checkQ,
          reply,
          calm: calmRef.current,
          lang: readLangRef.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setGradeError(
          (typeof data.error === "string" && data.error.trim()) ||
            `Server error (${res.status}). Try again shortly.`
        );
        return;
      }
      const feedbackText =
        typeof data.text === "string" && data.text.trim()
          ? data.text.trim()
          : "Nice try! Let's keep going.";
      let audioUrl: string | undefined;
      if (typeof data.audio === "string" && data.audio.trim()) {
        audioUrl = data.audio.startsWith("data:")
          ? data.audio
          : `data:audio/wav;base64,${data.audio}`;
      }
      setGradeReply({
        right: typeof data.right === "boolean" ? data.right : null,
        text: feedbackText,
        audioUrl,
      });
      announce(feedbackText);
      if (audioUrl) playDoubtAudio(audioUrl);
    } catch {
      setGradeError("Could not reach the server to check your reply.");
    } finally {
      setGradeLoading(false);
    }
  }, [doubtReply, checkInput, gradeLoading, announce, playDoubtAudio]);

  const stopSpeechRec = useCallback(() => {
    if (speechRecRef.current) {
      speechRecRef.current.onresult = null;
      speechRecRef.current.onerror = null;
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
  }, []);

  const cleanupMic = useCallback(() => {
    if (micTimeoutRef.current) {
      clearTimeout(micTimeoutRef.current);
      micTimeoutRef.current = null;
    }
    stopSpeechRec();
    if (micRecorderRef.current) {
      micRecorderRef.current.onstop = null;
      micRecorderRef.current.ondataavailable = null;
      if (micRecorderRef.current.state !== "inactive") {
        try {
          micRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      micRecorderRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    micChunksRef.current = [];
    liveTranscriptRef.current = "";
    setMicRecording(false);
  }, [stopSpeechRec]);

  // Clean up mic on unmount or when leaving the Ask-a-Doubt drawer
  useEffect(() => {
    if (drawerMode !== "doubt") cleanupMic();
  }, [drawerMode, cleanupMic]);

  useEffect(() => {
    return () => cleanupMic();
  }, [cleanupMic]);

  const toggleMicRecording = useCallback(async () => {
    if (micBusy || doubtLoading) return;

    // If currently recording, stop to trigger transcription & submission
    if (micRecording && micRecorderRef.current && micRecorderRef.current.state !== "inactive") {
      if (micTimeoutRef.current) {
        clearTimeout(micTimeoutRef.current);
        micTimeoutRef.current = null;
      }
      stopSpeechRec();
      try {
        micRecorderRef.current.stop();
      } catch {
        cleanupMic();
      }
      return;
    }

    // Stop all active audio cleanly before recording
    stopAllAudio();
    setShortcutsOpen(false);
    setDrawerMode("doubt");
    setDoubtError("");
    liveTranscriptRef.current = "";

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setDoubtError("Mic not available in this browser — type your doubt instead.");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setDoubtError("Mic permission denied — type your doubt instead.");
      return;
    }

    try {
      const recorder = new MediaRecorder(stream);
      micStreamRef.current = stream;
      micRecorderRef.current = recorder;
      micChunksRef.current = [];

      // Start live browser SpeechRecognition in parallel so words stream into doubtInput in real time
      type SpeechRecCtor = new () => NonNullable<typeof speechRecRef.current>;
      const win = window as unknown as {
        SpeechRecognition?: SpeechRecCtor;
        webkitSpeechRecognition?: SpeechRecCtor;
      };
      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = readLangRef.current;
          rec.onresult = (ev) => {
            const liveText = Array.from(ev.results)
              .map((r) => r[0]?.transcript || "")
              .join(" ")
              .replace(/\s+/g, " ")
              .trim();
            if (liveText) {
              liveTranscriptRef.current = liveText;
              setDoubtInput(liveText);
            }
          };
          rec.onerror = () => {
            // Silently ignore browser speech recognition hiccups; Saaras STT still handles the recording
          };
          speechRecRef.current = rec;
          rec.start();
        } catch {
          // Ignore if SpeechRecognition cannot start alongside MediaRecorder
        }
      }

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) micChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        if (micTimeoutRef.current) {
          clearTimeout(micTimeoutRef.current);
          micTimeoutRef.current = null;
        }
        stopSpeechRec();
        stream.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        micRecorderRef.current = null;
        setMicRecording(false);

        const chunks = micChunksRef.current;
        micChunksRef.current = [];
        const fallbackLive = liveTranscriptRef.current.trim();
        if (!chunks.length) {
          if (fallbackLive) {
            setDoubtInput(fallbackLive);
            await submitDoubt(fallbackLive);
          }
          return;
        }

        const mime = (recorder.mimeType || "audio/webm").split(";")[0];
        const blob = new Blob(chunks, { type: mime });

        setMicBusy(true);
        announce("Saaras listening to your voice…");
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const res = typeof reader.result === "string" ? reader.result : "";
              resolve(res.includes(",") ? res.split(",")[1] : res);
            };
            reader.onerror = () => reject(new Error("read failed"));
            reader.readAsDataURL(blob);
          });

          const res = await fetch("/api/hear", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audio: base64, mime }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && typeof data.text === "string" && data.text.trim()) {
            const transcribed = data.text.trim();
            setDoubtInput(transcribed);
            await submitDoubt(transcribed);
            return;
          }
          if (fallbackLive) {
            setDoubtInput(fallbackLive);
            await submitDoubt(fallbackLive);
            return;
          }
          if (!res.ok) {
            setDoubtError(
              (typeof data.error === "string" && data.error.trim()) ||
                `Could not transcribe voice (${res.status}). Try typing instead.`
            );
            return;
          }
          setDoubtError("Could not hear speech clearly — try again or type your doubt.");
        } catch {
          if (fallbackLive) {
            setDoubtInput(fallbackLive);
            await submitDoubt(fallbackLive);
          } else {
            setDoubtError(
              "Voice transcription runs when connected to the local Python server (python server.py)."
            );
          }
        } finally {
          setMicBusy(false);
        }
      };

      recorder.start();
      setMicRecording(true);
      announce("Recording started. Speak your doubt, then press M to send.");

      micTimeoutRef.current = setTimeout(() => {
        if (micRecorderRef.current && micRecorderRef.current.state !== "inactive") {
          micRecorderRef.current.stop();
        }
      }, 20_000);
    } catch {
      stopSpeechRec();
      stream.getTracks().forEach((t) => t.stop());
      setDoubtError("Could not start voice recording — type your doubt instead.");
    }
  }, [micBusy, doubtLoading, micRecording, stopSpeechRec, cleanupMic, announce, submitDoubt, stopAllAudio]);

  // Keyboard map: ArrowLeft/ArrowRight + full web/index.html parity + 1/2/3 Pakka ya kachcha + A doubt + M mic + ? shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName || "";
      const typing = tag === "INPUT" || tag === "TEXTAREA";

      if (e.key === "Escape") {
        if (optionsOpen) {
          e.preventDefault();
          setOptionsOpen(false);
          return;
        }
        if (voiceMenuOpen) {
          e.preventDefault();
          setVoiceMenuOpen(false);
          return;
        }
        if (flashcardOpen) {
          e.preventDefault();
          setFlashcardOpen(false);
          return;
        }
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
          return;
        }
        if (drawerMode !== null) {
          e.preventDefault();
          setDrawerMode(null);
          return;
        }
        if (tapOpen) {
          e.preventDefault();
          setTapOpen(false);
          return;
        }
        if (tourStep !== null) {
          e.preventDefault();
          closeTour();
          return;
        }
      }
      if (e.key === "?" && !typing) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }
      if (e.key === "ArrowLeft") {
        if (typing || (e.target as HTMLElement | null)?.getAttribute("role") === "slider") return;
        e.preventDefault();
        handleBack();
        return;
      }
      if (e.key === "ArrowRight") {
        if (typing || (e.target as HTMLElement | null)?.getAttribute("role") === "slider") return;
        e.preventDefault();
        handleForward();
        return;
      }
      if (e.key === " ") {
        if (/BUTTON|A|INPUT|TEXTAREA/.test(tag)) return;
        e.preventDefault();
        handlePlayPause();
        return;
      }
      if ((e.key === "[" || e.key === "]") && !typing) {
        e.preventDefault();
        handleSeekBy(e.key === "[" ? -10 : 10);
        return;
      }
      if (!lettersOn || typing) return;
      if (/^[1-3]$/.test(e.key)) {
        if (quizOpen) {
          e.preventDefault();
          handleAnswer(Number(e.key) - 1);
          return;
        }
        if (currentPiece?.certainty && !certaintyGuesses[currentPiece.id]) {
          e.preventDefault();
          handleCertaintyGuess(CERTAINTY_OPTIONS[Number(e.key) - 1].value);
          return;
        }
      }
      const k = e.key.toLowerCase();
      if (k === "n") { e.preventDefault(); handleForward(); }
      else if (k === "p") { e.preventDefault(); handleBack(); }
      else if (k === "j") { e.preventDefault(); handleNextHard(); }
      else if (k === "s") { e.preventDefault(); setWashedClauseIdx(0); setTapOpen(true); }
      else if (k === "a") {
        e.preventDefault();
        setShortcutsOpen(false);
        setDrawerMode((prev) => (prev === "doubt" ? null : "doubt"));
      }
      else if (k === "m") {
        e.preventDefault();
        toggleMicRecording();
      }
      else if (k === "g") { e.preventDefault(); handleAudioGuide(); }
      else if (k === "r") {
        e.preventDefault();
        if (quizOpen && currentPiece?.quiz?.audio) {
          handleReadQuizAloud();
        } else {
          goTo(idx, true, { pushHistory: false });
        }
      }
      else if (k === "c") { e.preventDefault(); toggleCalm(); }
      else if (k === "f") {
        e.preventDefault();
        setShortcutsOpen(false);
        setDrawerMode(null);
        setFlashcardOpen((prev) => !prev);
      } else if (k === "h") {
        e.preventDefault();
        announce("Space play or pause. [ back 10 seconds. ] forward 10 seconds. ArrowLeft or P back. ArrowRight or N next. J next hard part. S samjha nahi. A ask a doubt. F visual flashcard. G audio guide. ? keyboard shortcuts. 1, 2, 3 guess pakka ya kachcha. C calm mode.");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    lettersOn, quizOpen, currentPiece, certaintyGuesses, idx, tapOpen, drawerMode, shortcutsOpen, optionsOpen, voiceMenuOpen, flashcardOpen, tourStep, closeTour,
    handleBack, handleForward, handlePlayPause, handleSeekBy, handleAnswer, handleCertaintyGuess, handleReadQuizAloud, goTo, handleNextHard, handleAudioGuide, toggleMicRecording, toggleCalm, announce,
  ]);

  const displayedText = activeClip
    ? activeClip.text
    : (readLang !== "en-IN" || vibe === "chill") && activeLangClip
    ? activeLangClip.text
    : currentPiece?.text || "";
  const activeLangMeta = READ_LANGS.find((l) => l.code === readLang) || READ_LANGS[0];
  const sentences = useMemo(() => splitSentences(displayedText), [displayedText]);

  // Compute true spoken-time progress [0..1] using a voice-activity gate on decoded 200-bin audio peaks:
  // soft and loud spoken words advance at equal steady speed (1.0), while pauses/silence barely move (0.04).
  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const speechProgress = useMemo(() => {
    if (duration <= 0 || currentTime <= 0) return 0;
    if (progress >= 1) return 1;
    if (!clipPeaks || clipPeaks.length < 10) return progress;
    const n = clipPeaks.length;
    let totalW = 0;
    const cum = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) {
      const p = clipPeaks[i];
      // Voice-activity gate: active speech = 1.0 regardless of loudness; breath/silence = 0.04
      const w = p > 0.09 ? 1.0 : p > 0.05 ? 0.35 : 0.04;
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

  // Determine active sentence + exact word progress using spoken phonetic weights (Indic-matra & acronym aware)
  const { headlineIdx, sentenceWordProgress } = useMemo(() => {
    if (!sentences.length) return { headlineIdx: 0, sentenceWordProgress: 0 };
    if (currentTime <= 0 || duration <= 0) {
      return { headlineIdx: 0, sentenceWordProgress: 0 };
    }
    const sizes = sentences.map((s) => spokenWeight(s));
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

  // Flatten clauses into individual words weighted by spoken syllable duration (not raw UTF-16 length)
  const headlineWords = useMemo(() => {
    const rawTokens: { text: string; clauseIdx: number; weight: number }[] = [];
    headlineClauses.forEach((clause, cIdx) => {
      const parts = clause.match(/\S+\s*/g) || [clause];
      for (const word of parts) {
        rawTokens.push({ text: word, clauseIdx: cIdx, weight: spokenWeight(word) });
      }
    });
    const totalW = Math.max(1, rawTokens.reduce((sum, t) => sum + t.weight, 0));
    let cursor = 0;
    return rawTokens.map((tok) => {
      const startRatio = cursor / totalW;
      cursor += tok.weight;
      const endRatio = Math.min(1, cursor / totalW);
      return { text: tok.text, clauseIdx: tok.clauseIdx, startRatio, endRatio };
    });
  }, [headlineClauses]);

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
  const paperTitle = paper?.title || "Attention Is All You Need";
  const paperMeta = getPaperMetaLabel(paperKey, isLive, paper?.id);
  const copy = UI_COPY[readLang] || UI_COPY["en-IN"];
  const originalPdfUrl = getOriginalPdfUrl(paper?.id || paperKey, paperMeta);
  const pickedCertainty = currentPiece ? certaintyGuesses[currentPiece.id] || null : null;

  return (
    <div className="min-h-dvh bg-[#fdf9ef] text-[#09090b] flex flex-col justify-between">
      <a
        href="#audio-player"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-[10px] focus:bg-[#09090b] focus:text-[#fdf9ef] focus:text-[13px] focus:font-medium focus:border-[1.5px] focus:border-[#09090b]"
      >
        Skip to audio player
      </a>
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
          <div className="flex items-center gap-2.5">
            <div className="pp-breadcrumb flex items-center gap-2 mr-1">
              <Link href="/paper/" className="text-[#55555c] hover:text-[#09090b] transition-colors">
                All ideas
              </Link>
              <span className="opacity-40">/</span>
              <span className="text-[#09090b] font-medium truncate max-w-[220px]">{paperTitle}</span>
            </div>
            <div ref={optionsMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={optionsOpen}
                aria-haspopup="true"
                onClick={() => {
                  setVoiceMenuOpen(false);
                  setOptionsOpen((v) => !v);
                }}
                data-speak="Reader options menu"
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border-[1.5px] border-[#09090b] text-[12px] font-semibold cursor-pointer transition-colors shrink-0 ${
                  optionsOpen
                    ? "bg-[#09090b] text-[#fdf9ef]"
                    : "bg-[#fdf9ef] text-[#09090b] hover:bg-white"
                }`}
              >
                <span>Options</span>
                <span aria-hidden="true" className="text-[10px] leading-none">
                  ▾
                </span>
              </button>

              {optionsOpen && (
                <div
                  role="menu"
                  aria-label="Reader options"
                  className="absolute right-0 top-full mt-2 z-50 w-[250px] rounded-[16px] border-[1.5px] border-[#09090b] bg-[#fdf9ef] p-2.5 shadow-[0_6px_0_#09090b] text-[#09090b]"
                >
                  <div className="flex flex-col gap-1">
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={audiobook}
                      onClick={toggleAudiobook}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] bg-transparent hover:bg-white border-0 text-left text-[12.5px] font-medium text-[#09090b] cursor-pointer transition-colors"
                    >
                      <span>Audiobook autoplay</span>
                      <span
                        className={`px-2 py-0.5 rounded-full border-[1.5px] border-[#09090b] text-[10px] font-bold tracking-wide shrink-0 ${
                          audiobook
                            ? "bg-[#09090b] text-[#fdf9ef]"
                            : "bg-white text-[#55555c]"
                        }`}
                      >
                        {audiobook ? "ON" : "OFF"}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={calm}
                      onClick={toggleCalm}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] bg-transparent hover:bg-white border-0 text-left text-[12.5px] font-medium text-[#09090b] cursor-pointer transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span>Calm mode</span>
                        <span className="text-[10.5px] text-[#55555c] font-semibold">C</span>
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full border-[1.5px] border-[#09090b] text-[10px] font-bold tracking-wide shrink-0 ${
                          calm
                            ? "bg-[#09090b] text-[#fdf9ef]"
                            : "bg-white text-[#55555c]"
                        }`}
                      >
                        {calm ? "ON" : "OFF"}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={lettersOn}
                      onClick={toggleLetters}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] bg-transparent hover:bg-white border-0 text-left text-[12.5px] font-medium text-[#09090b] cursor-pointer transition-colors"
                    >
                      <span>Letter shortcuts</span>
                      <span
                        className={`px-2 py-0.5 rounded-full border-[1.5px] border-[#09090b] text-[10px] font-bold tracking-wide shrink-0 ${
                          lettersOn
                            ? "bg-[#09090b] text-[#fdf9ef]"
                            : "bg-white text-[#55555c]"
                        }`}
                      >
                        {lettersOn ? "ON" : "OFF"}
                      </span>
                    </button>
                  </div>

                  <hr className="border-0 border-t border-[#09090b]/15 my-1.5" />

                  <div className="flex flex-col gap-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOptionsOpen(false);
                        handleAudioGuide();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] bg-transparent hover:bg-white border-0 text-left text-[12.5px] font-medium text-[#09090b] cursor-pointer transition-colors"
                    >
                      <span>Spoken Audio Guide</span>
                      <span className="px-1.5 py-0.5 rounded-[6px] border border-[#09090b]/30 bg-white text-[10px] font-semibold text-[#55555c]">
                        G
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOptionsOpen(false);
                        setShortcutsOpen(true);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] bg-transparent hover:bg-white border-0 text-left text-[12.5px] font-medium text-[#09090b] cursor-pointer transition-colors"
                    >
                      <span>Keyboard shortcuts</span>
                      <span className="px-1.5 py-0.5 rounded-[6px] border border-[#09090b]/30 bg-white text-[10px] font-semibold text-[#55555c]">
                        ?
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOptionsOpen(false);
                        startTour();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] bg-transparent hover:bg-white border-0 text-left text-[12.5px] font-medium text-[#09090b] cursor-pointer transition-colors"
                    >
                      <span>Replay guided tour</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        }
      />

      <main className="pp-reader-grid flex-1">
        {/* Left: Lime paper card 330x430 with ALL ideas scrollable, scrollbar hidden */}
        <aside
          className={`pp-card pp-reader-card pp-card-in ${
            tourStep === 0 ? "ring-2 ring-[#09090b] ring-offset-4 ring-offset-[#fdf9ef] rounded-[18px]" : ""
          }`}
          aria-label="Paper outline"
        >
          <div className="shrink-0">
            <div className="flex items-center justify-between gap-2">
              <p className="pp-meta m-0 truncate">{paperMeta}</p>
              {originalPdfUrl && (
                <a
                  href={originalPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-[11px] font-semibold text-[#09090b] underline underline-offset-2 hover:opacity-70 shrink-0"
                >
                  {copy.originalPdf}
                </a>
              )}
            </div>
            <h2 className="pp-serif text-[25px] leading-[1.08] text-[#09090b] mt-2 mb-0">
              {paperTitle}
            </h2>
            <hr className="border-0 border-t border-[#09090b]/15 my-3.5" />
          </div>

          <ol className="list-none p-0 m-0 flex-1 overflow-y-auto pp-no-scrollbar flex flex-col gap-3 pr-1">
            {(paper?.pieces || []).map((piece, index) => {
              const isCurrent = index === idx;
              const icon = IDEA_ICONS[index % IDEA_ICONS.length];
              const pieceDur = piece.audio && peaksData ? peaksData.durations[piece.audio] || 0 : 0;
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
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      {pieceDur > 0 && (
                        <span className="tabular-nums text-[11px] text-[#09090b]/65">
                          {formatTime(pieceDur)}
                        </span>
                      )}
                      <RoughIcon name={icon} size={17} className="shrink-0" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="shrink-0 flex items-center justify-between text-[11px] text-[#09090b]/60 pt-4 border-t border-[#09090b]/10 mt-3 tabular-nums">
            <span>{totalIdeas} ideas</span>
            <span>{formatTime(totalSec)} total</span>
          </div>
        </aside>

        {/* Right: Kicker, Newsreader 40px sentence, ALWAYS-MOUNTED waveform pill, optional Line Tap popover */}
        <section className="min-w-0">
          {!currentPiece || !headlineSentence ? (
            <div
              role="status"
              aria-live="polite"
              className="py-12 px-6 rounded-[16px] border-[1.5px] border-[#09090b] bg-white flex flex-col items-center justify-center"
            >
              <PaperPrismLoader
                size={76}
                label="Opening your paper…"
                sublabel="Setting up chapters, notes, and Aarya's voice"
              />
            </div>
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
              {/* Kicker + Compact Multilingual Switcher Pill Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <p className="pp-meta m-0 flex items-center gap-2">
                  {tapOpen && <RoughIcon name="wave" size={15} className="shrink-0" />}
                  <span className="w-[6px] h-[6px] rounded-full bg-[#09090b] inline-block" />
                  <span>
                    {inRematch
                      ? `REMATCH · ${rematchQueue.length} LEFT`
                      : `IDEA ${idx + 1} OF ${totalIdeas} · ${
                          tapOpen ? "LINE TAP" : langLoading ? "ADAPTING" : playing ? "PLAYING" : "PAUSED"
                        }`}
                  </span>
                </p>

                <div ref={voiceMenuRef} className="relative">
                  <button
                    type="button"
                    aria-expanded={voiceMenuOpen}
                    aria-haspopup="true"
                    data-speak="Open voice and language studio"
                    onClick={() => {
                      setOptionsOpen(false);
                      setVoiceMenuOpen((v) => !v);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border-[1.5px] border-[#09090b] text-[12px] font-semibold leading-snug cursor-pointer transition-colors ${
                      voiceMenuOpen
                        ? "bg-[#09090b] text-[#fdf9ef]"
                        : "bg-[#fdf9ef] text-[#09090b] hover:bg-white"
                    }`}
                  >
                    {vibe === "chill" && (
                      <span
                        aria-hidden="true"
                        className="w-[6px] h-[6px] rounded-full bg-[#ffe083] border border-[#09090b]/40 shrink-0"
                      />
                    )}
                    <span>
                      {readLang === "ta-IN"
                        ? "Gokul · தமிழ்"
                        : readLang === "bn-IN"
                        ? "Aarya · বাংলা"
                        : readLang === "te-IN"
                        ? "Kavitha · తెలుగు"
                        : vibe === "chill"
                        ? "Simran · Hinglish"
                        : "Aarya · Hinglish"}
                    </span>
                    <span aria-hidden="true" className="text-[10px] leading-none">
                      ▾
                    </span>
                  </button>

                  {voiceMenuOpen && (
                    <div
                      role="dialog"
                      aria-label="Voice and language settings"
                      className="absolute right-0 top-full mt-2 z-50 w-[280px] rounded-[16px] border-[1.5px] border-[#09090b] bg-[#fdf9ef] p-3.5 shadow-[0_6px_0_#09090b] text-[#09090b]"
                    >
                      <p className="pp-meta m-0 text-[#55555c]">LANGUAGE</p>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        {READ_LANGS.map((lang) => {
                          const isActive = readLang === lang.code;
                          return (
                            <button
                              key={lang.code}
                              type="button"
                              aria-pressed={isActive}
                              data-speak={lang.speakLabel}
                              onClick={() => {
                                handleSelectReadLang(lang.code);
                                setVoiceMenuOpen(false);
                              }}
                              className={`px-3 py-2 rounded-[10px] border-[1.5px] border-[#09090b] text-[12px] font-semibold leading-snug cursor-pointer transition-colors ${
                                isActive
                                  ? "bg-[#09090b] text-[#fdf9ef]"
                                  : "bg-white text-[#09090b] hover:bg-[#ffe083]"
                              }`}
                            >
                              {lang.label}
                            </button>
                          );
                        })}
                      </div>

                      <hr className="border-0 border-t border-[#09090b]/15 my-3" />

                      <p className="pp-meta m-0 text-[#55555c]">DELIVERY STYLE</p>
                      <div className="mt-2 flex flex-col gap-1.5">
                        <button
                          type="button"
                          aria-pressed={vibe === "chill"}
                          data-speak="Select Hooked Simran energetic 3-beat cadence"
                          onClick={() => {
                            handleSelectVibe("chill");
                            setVoiceMenuOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-[10px] border-[1.5px] border-[#09090b] cursor-pointer transition-colors ${
                            vibe === "chill"
                              ? "bg-[#09090b] text-[#fdf9ef]"
                              : "bg-white text-[#09090b] hover:bg-[#ffe083]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] font-semibold">Hooked · Simran</span>
                            {vibe === "chill" && (
                              <span
                                aria-hidden="true"
                                className="w-[7px] h-[7px] rounded-full bg-[#ffe083] shrink-0"
                              />
                            )}
                          </div>
                          <p
                            className={`mt-0.5 mb-0 text-[11px] ${
                              vibe === "chill" ? "text-[#fdf9ef]/80" : "text-[#55555c]"
                            }`}
                          >
                            Energetic 3-beat cadence (1.1×)
                          </p>
                        </button>

                        <button
                          type="button"
                          aria-pressed={vibe === "classic"}
                          data-speak="Select Classic Aarya warm steady narration"
                          onClick={() => {
                            handleSelectVibe("classic");
                            setVoiceMenuOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-[10px] border-[1.5px] border-[#09090b] cursor-pointer transition-colors ${
                            vibe === "classic"
                              ? "bg-[#09090b] text-[#fdf9ef]"
                              : "bg-white text-[#09090b] hover:bg-[#ffe083]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] font-semibold">Classic · Aarya</span>
                            {vibe === "classic" && (
                              <span
                                aria-hidden="true"
                                className="w-[7px] h-[7px] rounded-full bg-[#ffe083] shrink-0"
                              />
                            )}
                          </div>
                          <p
                            className={`mt-0.5 mb-0 text-[11px] ${
                              vibe === "classic" ? "text-[#fdf9ef]/80" : "text-[#55555c]"
                            }`}
                          >
                            Warm steady narration
                          </p>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Privacy-safe Region Auto-Detection suggestion chip (never auto-plays) */}
              {regionHint && (
                <div
                  role="region"
                  aria-label="Detected region language suggestion"
                  className="mt-3 inline-flex flex-wrap items-center gap-2.5 px-3.5 py-1.5 rounded-[12px] border-[1.5px] border-[#09090b] bg-[#ffe083] text-[#09090b] text-[12px]"
                >
                  <span className="font-medium">
                    {regionHint.region ? `Region: ${regionHint.region} · ` : ""}
                    Switch to {regionHint.native_label}?
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectReadLang(regionHint.lang)}
                    data-speak={`Switch reading language to ${regionHint.name}`}
                    className="px-2.5 py-0.5 rounded-[7px] border-[1.5px] border-[#09090b] bg-[#09090b] text-[#fdf9ef] text-[11px] font-semibold cursor-pointer"
                  >
                    Switch
                  </button>
                  <button
                    type="button"
                    onClick={dismissRegionHint}
                    aria-label="Dismiss language suggestion"
                    className="bg-transparent border-0 p-0.5 text-[#09090b]/70 hover:text-[#09090b] text-[15px] leading-none cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              )}

              {/* Inline multilingual adaptation status, error, or understated native prosody badge */}
              {langLoading && (
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-2.5 mb-0 inline-flex items-center gap-2 text-[12px] text-[#55555c]"
                >
                  <span
                    className="inline-block w-2 h-2 rounded-full bg-[#09090b] motion-safe:animate-pulse shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {vibe === "chill" && readLang === "en-IN"
                      ? "Tuning Simran's 3-beat nonchalant delivery…"
                      : `Adapting to ${activeLangMeta.label} with native prosody & stress…`}
                  </span>
                </p>
              )}

              {!langLoading && langError && (
                <div
                  role="status"
                  aria-live="polite"
                  className="mt-2.5 inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-full border-[1.5px] border-[#09090b] bg-[#ffe083] text-[12px] font-medium text-[#09090b]"
                >
                  <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[#09090b] shrink-0" />
                  <span>{langError}</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (vibeRef.current === "chill") handleToggleVibe();
                      if (readLangRef.current !== "en-IN") handleSelectReadLang("en-IN");
                    }}
                    className="bg-[#09090b] text-[#fdf9ef] border-0 px-2.5 py-0.5 rounded-full font-semibold cursor-pointer text-[11px]"
                  >
                    Use Hinglish
                  </button>
                </div>
              )}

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
                        {copy.next}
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

              {/* Living Companion Voice Bar */}
              <div
                aria-label="Companion narrator status"
                className="mt-6 mb-2.5 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-[12px] border-[1.5px] border-[#09090b] bg-[#fdf9ef] text-[#09090b]"
              >
                <div className="inline-flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className="inline-flex items-end gap-[2.5px] h-[14px] shrink-0"
                  >
                    {[0, 140, 280, 100, 220].map((delay, barIdx) => (
                      <span
                        key={barIdx}
                        className={`pp-eq-bar ${playing ? "pp-eq-bar-live" : ""}`}
                        style={{ animationDelay: `${delay}ms` }}
                      />
                    ))}
                  </span>
                  <span className="text-[12.5px] font-semibold truncate">
                    {!langError &&
                    ((vibe === "chill" && readLang === "en-IN") ||
                      Boolean(activeLangClip?.voice?.toLowerCase().includes("simran")))
                      ? "Simran · Chill Hinglish host"
                      : readLang === "ta-IN" && !langError
                      ? vibe === "chill"
                        ? "Gokul · தமிழ் narrator · Chill"
                        : "Gokul · தமிழ் narrator"
                      : readLang === "te-IN" && !langError
                      ? vibe === "chill"
                        ? "Kavitha · తెలుగు narrator · Chill"
                        : "Kavitha · తెలుగు narrator"
                      : readLang === "bn-IN" && !langError
                      ? vibe === "chill"
                        ? "Aarya · বাংলা narrator · Chill"
                        : "Aarya · বাংলা narrator"
                      : playing
                      ? "Aarya · Speaking warmly"
                      : "Aarya · Warm Hinglish narrator"}
                  </span>
                </div>
                <div className="inline-flex flex-wrap items-center gap-1.5 shrink-0">
                  {currentPiece.mood && (
                    <span className="px-2 py-0.5 rounded-full border border-[#09090b]/40 bg-white text-[10.5px] font-medium capitalize text-[#09090b]">
                      {currentPiece.mood}
                    </span>
                  )}
                  {currentPiece.certainty && (
                    <span
                      className="px-2 py-0.5 rounded-full border border-[#09090b] text-[10.5px] font-semibold text-[#09090b]"
                      style={{
                        backgroundColor:
                          currentPiece.certainty.level === "pakka"
                            ? "#d5ee84"
                            : currentPiece.certainty.level === "lagta_hai"
                            ? "#ffe083"
                            : "#ffb7d3",
                      }}
                    >
                      {currentPiece.certainty.level === "pakka"
                        ? "Pakka"
                        : currentPiece.certainty.level === "lagta_hai"
                        ? "Lagta hai"
                        : "Proof kahan"}
                    </span>
                  )}
                </div>
              </div>

              {/* ALWAYS-MOUNTED Waveform pill — never lost or reset when closing Line Tap */}
              <div
                id="audio-player"
                tabIndex={-1}
                className={`pp-wave-pill ${
                  tourStep === 1 ? "ring-2 ring-[#09090b] ring-offset-4 ring-offset-[#fdf9ef] rounded-[18px]" : ""
                }`}
              >
                <div className="inline-flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSeekBy(-10)}
                    disabled={audioFailed || langLoading || !duration}
                    aria-label="Back 10 seconds"
                    title="Back 10s ([)"
                    className="px-1.5 py-1 rounded-[8px] border border-[#09090b]/25 bg-transparent hover:bg-[#09090b]/8 text-[11px] font-semibold text-[#09090b] tabular-nums cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    -10s
                  </button>
                  <button
                    type="button"
                    onClick={handlePlayPause}
                    disabled={audioFailed || langLoading}
                    aria-label={
                      audioFailed
                        ? "audio nahi mila"
                        : langLoading
                        ? "Adapting audio"
                        : playing
                        ? "Pause"
                        : "Play"
                    }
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
                  <button
                    type="button"
                    onClick={() => handleSeekBy(10)}
                    disabled={audioFailed || langLoading || !duration}
                    aria-label="Forward 10 seconds"
                    title="Forward 10s (])"
                    className="px-1.5 py-1 rounded-[8px] border border-[#09090b]/25 bg-transparent hover:bg-[#09090b]/8 text-[11px] font-semibold text-[#09090b] tabular-nums cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    +10s
                  </button>
                </div>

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
                ) : langLoading ? (
                  <span className="text-[12px] text-[#55555c] shrink-0">Adapting…</span>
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

                <button
                  type="button"
                  onClick={cycleSleepMode}
                  aria-pressed={sleepMode !== "off"}
                  aria-label={`Sleep timer: ${SLEEP_LABELS[sleepMode]}`}
                  title="Sleep timer (Off / 5m / 10m / End of chapter)"
                  className={`px-2.5 py-1 rounded-[8px] border text-[12px] font-semibold cursor-pointer shrink-0 transition-colors ${
                    sleepMode !== "off"
                      ? "border-[#09090b] bg-[#09090b] text-[#fdf9ef]"
                      : "border-[#09090b]/30 bg-white text-[#09090b]"
                  }`}
                >
                  {SLEEP_LABELS[sleepMode]}
                </button>
              </div>

              <hr className="border-0 border-t border-[#09090b]/12 my-5" />

              <p className="text-[14px] leading-[1.65] text-[#55555c] max-w-[56ch] m-0">
                {sentences.slice(1, 3).join("") ||
                  "That is slow, and it forgets. By the time the model reaches the end of a long sentence, the beginning has been squeezed through every step in between."}{" "}
                <strong className="text-[#09090b] font-semibold">
                  {copy.tapHint}
                </strong>
              </p>

              {/* Interactive Pakka ya kachcha? card when certainty metadata is present */}
              {currentPiece.certainty && (
                <div
                  className={`mt-5 p-4 rounded-[16px] border-[1.5px] border-[#09090b] bg-white max-w-[56ch] ${
                    tourStep === 2 ? "ring-2 ring-[#09090b] ring-offset-4 ring-offset-[#fdf9ef] rounded-[18px]" : ""
                  }`}
                  aria-label="Pakka ya kachcha claim check"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="pp-serif text-[19px] leading-tight text-[#09090b] m-0">
                      Pakka ya kachcha?
                    </p>
                    <span className="text-[11px] text-[#55555c]">
                      {pickedCertainty ? "Revealed" : "Keys 1 · 2 · 3"}
                    </span>
                  </div>
                  {!pickedCertainty && (
                    <p className="mt-1.5 mb-0 text-[13px] text-[#55555c]">
                      Guess karo: ye claim paper mein measured hai, authors ka andaza hai, ya proof nahi hai?
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2">
                    {CERTAINTY_OPTIONS.map((opt) => {
                      const isPicked = pickedCertainty === opt.value;
                      const isActual = currentPiece.certainty!.level === opt.value;
                      const revealed = pickedCertainty !== null;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={revealed}
                          aria-pressed={isPicked}
                          onClick={() => handleCertaintyGuess(opt.value)}
                          className={`px-3.5 py-2 rounded-[10px] border-[1.5px] border-[#09090b] text-[13px] font-medium transition-colors cursor-pointer disabled:cursor-default ${
                            revealed && isActual
                              ? "bg-[#09090b] text-[#fdf9ef]"
                              : revealed && isPicked && !isActual
                              ? "bg-[#ffb7d3] text-[#09090b]"
                              : "bg-[#fdf9ef] text-[#09090b] hover:bg-[#d5ee84]"
                          }`}
                        >
                          <span className="opacity-60 mr-1.5 tabular-nums">{opt.keyNum}</span>
                          {opt.shortLabel}
                        </button>
                      );
                    })}
                  </div>

                  {pickedCertainty && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="mt-3.5 pt-3.5 border-t border-[#09090b]/12"
                    >
                      <p className="text-[13px] font-semibold text-[#09090b] m-0">
                        {pickedCertainty === currentPiece.certainty.level
                          ? "Sahi pakda! "
                          : "Asli rating: "}
                        {CERTAINTY_OPTIONS.find((o) => o.value === currentPiece.certainty!.level)?.revealLabel}
                      </p>
                      {currentPiece.certainty.quote && (
                        <blockquote className="mt-2 mb-0 pl-3 border-l-2 border-[#09090b] text-[13px] leading-[1.55] text-[#09090b]/85 italic">
                          “{currentPiece.certainty.quote}”
                        </blockquote>
                      )}
                      {currentPiece.certainty.section && (
                        <p className="mt-1.5 mb-0 text-[11px] text-[#55555c]">
                          Section: {currentPiece.certainty.section}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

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
                <div
                  role="region"
                  aria-label="Quick check quiz"
                  className="mt-5 p-4 rounded-[16px] border-[1.5px] border-[#09090b] bg-white"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div>
                      <p className="pp-meta m-0 text-[#09090b]/70">QUICK CHECK</p>
                      <p className="pp-serif text-[21px] leading-tight mt-0.5 mb-0 text-[#09090b]">
                        Alright, quick check
                      </p>
                      <p className="mt-1 mb-0 text-[12.5px] text-[#55555c]">
                        Pick 1, 2, or 3 — or press R to hear the options read aloud.
                      </p>
                    </div>
                    {currentPiece.quiz.audio && (
                      <button
                        type="button"
                        onClick={handleReadQuizAloud}
                        data-speak="Read quiz question and options aloud"
                        className="px-3 py-1.5 rounded-[10px] border-[1.5px] border-[#09090b] bg-[#fdf9ef] hover:bg-[#ffe083] text-[12px] font-semibold text-[#09090b] cursor-pointer shrink-0 transition-colors"
                      >
                        Read options aloud (R)
                      </button>
                    )}
                  </div>
                  <p className="pp-serif text-[19px] leading-snug mt-3.5 mb-0 text-[#09090b]">
                    {currentPiece.quiz.q}
                  </p>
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

              {/* Buttons: 4 crisp balanced actions — Next (solid ink), Samjha nahi, Ask & Podcast, Visual Flashcard (butter) */}
              <div
                className={`mt-6 flex flex-wrap items-center gap-3 ${
                  tourStep === 3
                    ? "ring-2 ring-[#09090b] ring-offset-4 ring-offset-[#fdf9ef] rounded-[18px] p-2 -mx-2"
                    : ""
                }`}
              >
                <button
                  type="button"
                  onClick={handleForward}
                  className="px-5 py-2.5 rounded-[10px] bg-[#09090b] text-[#fdf9ef] pp-serif text-[16px] border-[1.5px] border-[#09090b] cursor-pointer"
                >
                  {copy.next}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWashedClauseIdx(0);
                    setTapOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-[10px] bg-transparent text-[#09090b] pp-serif text-[16px] border-[1.5px] border-[#09090b] cursor-pointer"
                >
                  {copy.samjhaNahi}
                </button>
                <button
                  type="button"
                  aria-expanded={drawerMode !== null}
                  data-speak="Open Ask a doubt and 2-Host Podcast drawer"
                  title="Ask a doubt (A) or 2-Host Podcast"
                  onClick={() => {
                    setShortcutsOpen(false);
                    setDrawerMode((prev) => (prev !== null ? null : "doubt"));
                  }}
                  className="px-5 py-2.5 rounded-[10px] bg-transparent text-[#09090b] pp-serif text-[16px] border-[1.5px] border-[#09090b] cursor-pointer"
                >
                  {readLang === "en-IN" ? "Ask & Podcast" : copy.askDoubt}
                </button>
                <button
                  type="button"
                  aria-expanded={flashcardOpen}
                  data-speak="Open Visual Flashcard for this chapter"
                  title="3B1B-style Visual Flashcard (F)"
                  onClick={() => {
                    setShortcutsOpen(false);
                    setDrawerMode(null);
                    setFlashcardOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-[10px] bg-[#ffe083] text-[#09090b] pp-serif text-[16px] border-[1.5px] border-[#09090b] cursor-pointer hover:bg-[#d5ee84] transition-colors"
                  style={{ boxShadow: "0 3px 0 #09090b" }}
                >
                  {copy.flashcard}
                </button>
              </div>

              <p role="status" aria-live="polite" className="sr-only">
                {statusMsg}
              </p>
            </>
          )}
        </section>
      </main>

      {/* Right Slide-Over Drawer (Bottom Sheet on mobile) for Ask a Doubt & 2-Host Podcast */}
      {drawerMode !== null && (
        <>
          <div
            className="fixed inset-0 z-40 bg-[#09090b]/25"
            onClick={() => setDrawerMode(null)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={drawerMode === "doubt" ? "Ask a doubt" : "2-Host Chai-Pe-Charcha Podcast"}
            className="fixed inset-y-0 right-0 z-50 w-full max-w-[440px] bg-[#fdf9ef] border-l-[1.5px] border-[#09090b] shadow-[-12px_0_32px_rgba(9,9,11,.14)] flex flex-col max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:h-[82vh] max-sm:max-w-none max-sm:rounded-t-[20px] max-sm:border-l-0 max-sm:border-t-[1.5px]"
          >
            {/* Mobile drag handle */}
            <div className="sm:hidden w-10 h-1 rounded-full bg-[#09090b]/20 mx-auto mt-2.5 shrink-0" />

            {/* Slide-over header with 2-tab pill switcher */}
            <div className="px-5 pt-4 pb-3.5 border-b border-[#09090b]/15 flex items-center justify-between gap-3 shrink-0">
              <div
                role="tablist"
                aria-label="Study companion mode"
                className="inline-flex items-center p-1 rounded-full border-[1.5px] border-[#09090b] bg-white"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={drawerMode === "doubt"}
                  onClick={() => setDrawerMode("doubt")}
                  className={`px-3.5 py-1 rounded-full text-[12px] font-medium border-0 cursor-pointer transition-colors ${
                    drawerMode === "doubt"
                      ? "bg-[#09090b] text-[#fdf9ef]"
                      : "bg-transparent text-[#09090b] hover:bg-[#09090b]/8"
                  }`}
                >
                  {copy.askDoubt}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={drawerMode === "podcast"}
                  onClick={() => setDrawerMode("podcast")}
                  className={`px-3.5 py-1 rounded-full text-[12px] font-medium border-0 cursor-pointer transition-colors ${
                    drawerMode === "podcast"
                      ? "bg-[#09090b] text-[#fdf9ef]"
                      : "bg-transparent text-[#09090b] hover:bg-[#09090b]/8"
                  }`}
                >
                  {copy.podcast}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDrawerMode(null)}
                aria-label="Close panel"
                className="w-8 h-8 rounded-full border-[1.5px] border-[#09090b]/30 bg-transparent text-[#09090b] hover:border-[#09090b] cursor-pointer inline-flex items-center justify-center text-[18px] leading-none shrink-0"
              >
                ×
              </button>
            </div>

            {/* Scrollable slide-over content */}
            <div className="flex-1 overflow-y-auto p-5">
              {drawerMode === "doubt" ? (
                <div>
                  <p className="pp-meta m-0">ASK A DOUBT · KEY A</p>
                  <h2 className="pp-serif text-[22px] leading-[1.15] text-[#09090b] mt-1 mb-0">
                    {currentPiece?.section || paperTitle}
                  </h2>
                  <p className="mt-1.5 mb-0 text-[13px] text-[#55555c]">
                    Grounded strictly in this paper&apos;s notes — no hallucinated numbers.
                  </p>

                  <div className="mt-3.5 flex flex-wrap gap-2">
                    {[copy.starter1, copy.starter2].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={doubtLoading}
                        onClick={() => {
                          setDoubtInput(chip);
                          submitDoubt(chip);
                        }}
                        className="px-3 py-1 rounded-full border-[1.5px] border-[#09090b] bg-white hover:bg-[#d5ee84] text-[12px] font-medium text-[#09090b] cursor-pointer transition-colors disabled:opacity-50"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitDoubt(doubtInput);
                    }}
                    className="mt-4 flex flex-col gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={doubtInput}
                        onChange={(e) => setDoubtInput(e.target.value)}
                        placeholder={copy.doubtPlaceholder}
                        aria-label="Type your doubt"
                        maxLength={300}
                        autoFocus
                        className="flex-1 min-w-0 px-3.5 py-2 rounded-[10px] border-[1.5px] border-[#09090b] bg-white text-[13px] text-[#09090b] placeholder:text-[#55555c]/70"
                      />
                      <button
                        type="submit"
                        disabled={doubtLoading || micBusy || !doubtInput.trim()}
                        className="px-4 py-2 rounded-[10px] bg-[#09090b] text-[#fdf9ef] border-[1.5px] border-[#09090b] pp-serif text-[14px] cursor-pointer shrink-0 disabled:opacity-45"
                      >
                        {doubtLoading ? "…" : copy.askBtn}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        aria-pressed={micRecording}
                        disabled={micBusy || doubtLoading}
                        onClick={toggleMicRecording}
                        className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border-[1.5px] border-[#09090b] text-[12px] font-medium cursor-pointer transition-colors disabled:opacity-45 ${
                          micRecording
                            ? "bg-[#09090b] text-[#fdf9ef]"
                            : "bg-transparent text-[#09090b] hover:bg-[#ffe083]"
                        }`}
                      >
                        {micRecording && (
                          <span
                            aria-hidden="true"
                            className="w-2 h-2 rounded-full bg-[#ffe083] motion-safe:animate-pulse shrink-0"
                          />
                        )}
                        <span>{micRecording ? copy.stopSendBtn : copy.speakBtn}</span>
                      </button>
                      {micBusy && (
                        <span
                          role="status"
                          aria-live="polite"
                          className="text-[12px] font-medium text-[#09090b] motion-safe:animate-pulse"
                        >
                          Saaras listening to your voice…
                        </span>
                      )}
                    </div>
                  </form>

                  {doubtLoading && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="mt-4 p-4 rounded-[14px] border-[1.5px] border-[#09090b] bg-[#ffe083] text-[#09090b]"
                    >
                      <PaperPrismLoader
                        compact
                        size={36}
                        label="SARVAM ORCHESTRATING"
                        sublabel="Aarya is thinking…"
                      />
                      <ol className="list-none p-0 mt-3 mb-0 flex flex-col gap-2">
                        {DOUBT_LOAD_STEPS.map((label, sIdx) => {
                          const done = sIdx < loadStepIdx;
                          const active = sIdx === loadStepIdx;
                          return (
                            <li
                              key={label}
                              className={`flex items-center gap-2 text-[12.5px] ${
                                active
                                  ? "font-semibold text-[#09090b]"
                                  : done
                                  ? "text-[#09090b]/80"
                                  : "text-[#09090b]/45"
                              }`}
                            >
                              <span className="w-3.5 text-center shrink-0" aria-hidden="true">
                                {done ? (
                                  "✓"
                                ) : active ? (
                                  <span className="inline-block w-2 h-2 rounded-full bg-[#09090b] motion-safe:animate-pulse" />
                                ) : (
                                  <span className="inline-block w-2 h-2 rounded-full border-[1.5px] border-[#09090b]/45" />
                                )}
                              </span>
                              <span>{label}</span>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}

                  {doubtError && (
                    <p
                      role="status"
                      className="mt-4 p-3 rounded-[12px] border-[1.5px] border-[#09090b]/30 bg-white text-[13px] text-[#09090b] m-0"
                    >
                      {doubtError}
                    </p>
                  )}

                  {doubtReply && (
                    <div className="mt-4 flex flex-col gap-3">
                      <div
                        role="status"
                        aria-live="polite"
                        className="p-4 rounded-[14px] border-[1.5px] border-[#09090b] bg-white"
                      >
                        <p className="pp-meta m-0 text-[#55555c]">AARYA</p>
                        <p className="mt-1.5 text-[14px] leading-[1.6] text-[#09090b] m-0">
                          {doubtReply.text}
                        </p>
                        {doubtReply.audioUrl && (
                          <div className="mt-3 flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => playDoubtAudio(doubtReply.audioUrl!)}
                              className="px-3 py-1 rounded-[8px] border-[1.5px] border-[#09090b] bg-[#fdf9ef] hover:bg-[#d5ee84] text-[12px] font-medium text-[#09090b] cursor-pointer"
                            >
                              Replay voice
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Two-Way Check-Back Conversation (POST /api/grade) */}
                      {doubtReply.check && (
                        <div
                          aria-label="Your turn check-back"
                          className="p-4 rounded-[14px] border-[1.5px] border-[#09090b] bg-[#d5ee84] text-[#09090b]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="pp-meta m-0 text-[#09090b]/80">YOUR TURN · CHECK-BACK</p>
                            {doubtReply.checkAudioUrl && (
                              <button
                                type="button"
                                onClick={() => playDoubtAudio(doubtReply.checkAudioUrl!)}
                                className="px-2.5 py-0.5 rounded-full border-[1.5px] border-[#09090b] bg-[#fdf9ef] text-[11px] font-medium text-[#09090b] cursor-pointer"
                              >
                                Hear question
                              </button>
                            )}
                          </div>
                          <p className="mt-1.5 mb-0 text-[13.5px] font-medium leading-[1.5] text-[#09090b]">
                            {doubtReply.check}
                          </p>

                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              submitGrade();
                            }}
                            className="mt-3 flex items-center gap-2"
                          >
                            <input
                              type="text"
                              value={checkInput}
                              onChange={(e) => setCheckInput(e.target.value)}
                              placeholder="Apne words mein 1 line likho..."
                              aria-label="Your check-back reply"
                              maxLength={300}
                              className="flex-1 min-w-0 px-3 py-2 rounded-[10px] border-[1.5px] border-[#09090b] bg-[#fdf9ef] text-[13px] text-[#09090b] placeholder:text-[#55555c]/75"
                            />
                            <button
                              type="submit"
                              disabled={gradeLoading || !checkInput.trim()}
                              className="px-3.5 py-2 rounded-[10px] bg-[#09090b] text-[#fdf9ef] border-[1.5px] border-[#09090b] text-[12.5px] font-semibold cursor-pointer shrink-0 disabled:opacity-45"
                            >
                              {gradeLoading ? "…" : copy.checkReplyBtn}
                            </button>
                          </form>

                          {gradeLoading && (
                            <p
                              role="status"
                              className="mt-2.5 mb-0 text-[12px] font-medium text-[#09090b]/80 motion-safe:animate-pulse"
                            >
                              Checking your understanding…
                            </p>
                          )}

                          {gradeError && (
                            <p role="status" className="mt-2.5 mb-0 text-[12.5px] text-[#991b1b]">
                              {gradeError}
                            </p>
                          )}

                          {gradeReply && (
                            <div
                              role="status"
                              aria-live="polite"
                              className="mt-3 pt-3 border-t border-[#09090b]/20"
                            >
                              <span
                                className={`inline-block px-2.5 py-0.5 rounded-full border-[1.5px] border-[#09090b] text-[11px] font-semibold ${
                                  gradeReply.right === true
                                    ? "bg-[#09090b] text-[#fdf9ef]"
                                    : "bg-[#ffe083] text-[#09090b]"
                                }`}
                              >
                                {gradeReply.right === true
                                  ? "Sahi samjhe!"
                                  : "Ek aur angle se dekhte hain"}
                              </span>
                              <p className="mt-2 mb-0 text-[13.5px] leading-[1.55] text-[#09090b]">
                                {gradeReply.text}
                              </p>
                              {gradeReply.audioUrl && (
                                <button
                                  type="button"
                                  onClick={() => playDoubtAudio(gradeReply.audioUrl!)}
                                  className="mt-2.5 px-3 py-1 rounded-[8px] border-[1.5px] border-[#09090b] bg-[#fdf9ef] hover:bg-white text-[12px] font-medium text-[#09090b] cursor-pointer"
                                >
                                  Replay
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <p className="pp-meta m-0">CHAI-PE-CHARCHA · 2-HOST PODCAST</p>
                  <h2 className="pp-serif text-[22px] leading-[1.15] text-[#09090b] mt-1 mb-0">
                    Aarya &amp; Shubh
                  </h2>
                  <p className="mt-1.5 mb-0 text-[13px] text-[#55555c]">
                    Aarya &amp; Shubh discuss this idea — powered by Sarvam
                  </p>

                  <div
                    role="group"
                    aria-label="Podcast language"
                    className="mt-3.5 flex flex-wrap gap-1.5"
                  >
                    {PODCAST_LANGS.map((lang) => {
                      const active = podcastLang === lang.code;
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          aria-pressed={active}
                          disabled={podcastLoading}
                          onClick={() => {
                            setPodcastLang(lang.code);
                            setPodcastError("");
                            disposeAudioEl(podcastAudioRef);
                            setPodcastPlaying(false);
                            if (podcastTurns.length > 0 && lang.code !== podcastLang) {
                              generatePodcast(lang.code);
                            }
                          }}
                          className={`px-3 py-1 rounded-full border-[1.5px] border-[#09090b] text-[12px] font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                            active
                              ? "bg-[#09090b] text-[#fdf9ef]"
                              : "bg-white text-[#09090b] hover:bg-[#ffe083]"
                          }`}
                        >
                          {lang.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={podcastLoading}
                      onClick={() => generatePodcast()}
                      className="px-4 py-2 rounded-[10px] bg-[#09090b] text-[#fdf9ef] border-[1.5px] border-[#09090b] pp-serif text-[14px] cursor-pointer disabled:opacity-55"
                    >
                      {podcastLoading
                        ? "Writing banter & recording Aarya + Shubh…"
                        : `Generate ${
                            PODCAST_LANGS.find((l) => l.code === podcastLang)?.label || "Hinglish"
                          } 2-host audio`}
                    </button>

                    {podcastAudioUrl && (
                      <>
                        <button
                          type="button"
                          onClick={togglePodcastPlay}
                          className="px-3.5 py-2 rounded-[10px] border-[1.5px] border-[#09090b] bg-white hover:bg-[#d5ee84] text-[12px] font-semibold text-[#09090b] cursor-pointer"
                        >
                          {podcastPlaying ? "Pause" : "Play"}
                        </button>
                        <button
                          type="button"
                          onClick={replayPodcast}
                          className="px-3 py-2 rounded-[10px] border-[1.5px] border-[#09090b] bg-transparent hover:bg-[#09090b]/8 text-[12px] font-medium text-[#09090b] cursor-pointer"
                        >
                          Replay
                        </button>
                      </>
                    )}
                  </div>

                  {podcastLoading && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="mt-4 p-4 rounded-[14px] border-[1.5px] border-[#09090b] bg-[#ffe083] text-[#09090b]"
                    >
                      <PaperPrismLoader
                        compact
                        size={36}
                        label="STUDIO ORCHESTRATION"
                        sublabel="Aarya & Shubh stepping up to the mic…"
                      />
                      <ol className="list-none p-0 mt-3 mb-0 flex flex-col gap-2">
                        {PODCAST_LOAD_STEPS.map((label, sIdx) => {
                          const done = sIdx < loadStepIdx;
                          const active = sIdx === loadStepIdx;
                          return (
                            <li
                              key={label}
                              className={`flex items-center gap-2 text-[12.5px] ${
                                active
                                  ? "font-semibold text-[#09090b]"
                                  : done
                                  ? "text-[#09090b]/80"
                                  : "text-[#09090b]/45"
                              }`}
                            >
                              <span className="w-3.5 text-center shrink-0" aria-hidden="true">
                                {done ? (
                                  "✓"
                                ) : active ? (
                                  <span className="inline-block w-2 h-2 rounded-full bg-[#09090b] motion-safe:animate-pulse" />
                                ) : (
                                  <span className="inline-block w-2 h-2 rounded-full border-[1.5px] border-[#09090b]/45" />
                                )}
                              </span>
                              <span>{label}</span>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}

                  {podcastError && (
                    <p
                      role="status"
                      className="mt-4 p-3 rounded-[12px] border-[1.5px] border-[#09090b]/30 bg-white text-[13px] text-[#09090b] m-0"
                    >
                      {podcastError}
                    </p>
                  )}

                  {podcastTurns.length > 0 && (
                    <div className="mt-4 pt-3.5 border-t border-[#09090b]/15 flex flex-col gap-2.5">
                      {podcastTurns.map((turn, tIdx) => {
                        const lowerName = turn.name.toLowerCase();
                        const isAarya = lowerName.includes("aarya") || lowerName.includes("aparna");
                        const displayName = turn.name.replace(/aparna/gi, "Aarya");
                        return (
                          <div
                            key={tIdx}
                            className="p-3 rounded-[12px] border-[1.5px] border-[#09090b]"
                            style={{ backgroundColor: isAarya ? "#d5ee84" : "#a9d6ff" }}
                          >
                            <p className="pp-meta m-0 text-[#09090b]/80">{displayName}</p>
                            <p className="mt-1 mb-0 text-[13px] leading-[1.55] text-[#09090b]">
                              {turn.text}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        </>
      )}

      {/* 3B1B / Manim-Style Animated Visual Flashcard (F key) */}
      <ConceptFlashcard
        open={flashcardOpen}
        onClose={() => setFlashcardOpen(false)}
        paperId={paper?.id || paperKey}
        paperTitle={paperTitle}
        pieceId={currentPiece?.id || ""}
        section={currentPiece?.section || ""}
        text={displayedText}
        certainty={currentPiece?.certainty}
      />

      {/* Tactile Keyboard Shortcuts Cheat-Sheet overlay (? key) */}
      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090b]/45 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShortcutsOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="shortcuts-title"
            className="w-full max-w-[420px] bg-[#fdf9ef] border-[1.5px] border-[#09090b] rounded-[16px] p-6 text-[#09090b]"
            style={{ boxShadow: "0 10px 0 #09090b" }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="pp-meta m-0">HANDS-FREE CONTROLS</p>
                <h2 id="shortcuts-title" className="pp-serif text-[24px] leading-[1.1] mt-1 mb-0">
                  Keyboard shortcuts
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close shortcuts"
                className="w-8 h-8 rounded-full border-[1.5px] border-[#09090b]/30 bg-transparent text-[#09090b] hover:border-[#09090b] cursor-pointer inline-flex items-center justify-center text-[18px] leading-none shrink-0"
              >
                ×
              </button>
            </div>

            <ul className="list-none p-0 mt-5 mb-0 flex flex-col gap-2.5">
              {SHORTCUT_ITEMS.map((item) => (
                <li
                  key={item.keys}
                  className="flex items-center justify-between gap-3 py-1.5 border-b border-[#09090b]/10 last:border-b-0"
                >
                  <span className="text-[13px] text-[#09090b]/85">{item.label}</span>
                  <kbd
                    className="px-2.5 py-0.5 rounded-[6px] border-[1.5px] border-[#09090b] bg-white text-[12px] font-semibold text-[#09090b] font-mono shrink-0"
                    style={{ boxShadow: "0 2px 0 #09090b" }}
                  >
                    {item.keys}
                  </kbd>
                </li>
              ))}
            </ul>

            <div className="mt-4 pt-3.5 border-t border-[#09090b]/12 flex items-center justify-between gap-3">
              <span className="text-[12px] text-[#55555c]">Want a 4-step audio walkthrough?</span>
              <button
                type="button"
                onClick={startTour}
                className="px-3.5 py-1.5 rounded-[8px] border-[1.5px] border-[#09090b] bg-[#ffe083] text-[#09090b] text-[12px] font-semibold cursor-pointer"
              >
                Replay Tour
              </button>
            </div>
          </div>
        </div>
      )}

      {/* First-Time 4-Step Guided Tour floating butter card */}
      {tourStep !== null && TOUR_STEPS[tourStep] && (
        <div
          role="dialog"
          aria-label="Guided tour"
          className="fixed bottom-5 right-5 z-40 w-[min(360px,calc(100vw-2rem))] rounded-[16px] border-[1.5px] border-[#09090b] bg-[#ffe083] p-4 text-[#09090b]"
          style={{ boxShadow: "0 8px 0 #09090b" }}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="m-0 text-[10px] uppercase tracking-[0.11em] font-semibold text-[#09090b]/80">
              {TOUR_STEPS[tourStep].kicker}
            </p>
            <button
              type="button"
              onClick={closeTour}
              className="bg-transparent border-0 p-0 text-[12px] text-[#09090b]/70 hover:text-[#09090b] cursor-pointer underline"
            >
              Skip
            </button>
          </div>
          <p className="mt-2 mb-0 text-[13px] leading-[1.5] text-[#09090b]">
            {TOUR_STEPS[tourStep].body}
          </p>
          <div className="mt-3.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => speakTourStep(tourStep)}
              className="px-3 py-1.5 rounded-[8px] border-[1.5px] border-[#09090b] bg-[#fdf9ef] hover:bg-white text-[12px] font-medium text-[#09090b] cursor-pointer"
            >
              Hear step
            </button>
            <button
              type="button"
              onClick={advanceTour}
              className="px-4 py-1.5 rounded-[8px] border-[1.5px] border-[#09090b] bg-[#09090b] text-[#fdf9ef] text-[12px] font-semibold cursor-pointer"
            >
              {tourStep < TOUR_STEPS.length - 1 ? "Next →" : "Got it"}
            </button>
          </div>
        </div>
      )}

      {/* Live ink-and-cream toggle & guide toast */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-5 z-40 max-w-[360px] px-4 py-2 rounded-full bg-[#09090b] text-[#fdf9ef] border-[1.5px] border-[#09090b] text-[12px] font-medium ${
            tourStep !== null ? "bottom-44" : "bottom-5"
          }`}
          style={{ boxShadow: "0 6px 16px rgba(9, 9, 11, 0.18)" }}
        >
          {toastMsg}
        </div>
      )}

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
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#fdf9ef] flex items-center justify-center p-6">
          <PaperPrismLoader
            size={80}
            label="Opening your paper…"
            sublabel="Getting chapters and audio ready"
          />
        </div>
      }
    >
      <ReaderPageInner />
    </Suspense>
  );
}
