"use client";

export type ClipRef = {
  text: string;
  audio?: string;
  calm?: string;
};

export type QuizData = {
  q: string;
  options: string[];
  answer: number;
  audio?: string;
  right: ClipRef;
  wrong: ClipRef;
};

export type CertaintyData = {
  level: "pakka" | "lagta_hai" | "proof_kahan";
  quote: string;
  section: string;
  prism_probabilities?: Record<string, number>;
  needs_review?: boolean;
};

export type Piece = {
  id: string;
  section: string;
  mood: string;
  level: number;
  text: string;
  audio?: string;
  calm?: string;
  again?: ClipRef;
  quiz?: QuizData;
  notes?: [string, number][];
  certainty?: CertaintyData;
};

export type PaperData = {
  id: string;
  title: string;
  lang: string;
  pieces: Piece[];
};

export type PeaksData = {
  bins: number;
  peaks: Record<string, number[]>;
  durations: Record<string, number>;
};

export type ProgressState = {
  i: number;
  t?: number;
  score: Record<string, number>;
};

export type PrefsState = {
  calm: boolean;
  lettersOn: boolean;
  speed: number;
  audiobook?: boolean;
};

export const SPEEDS = [0.8, 1, 1.2, 1.5] as const;

// Combining vowel signs / matras / viramas across Devanagari, Bengali, Tamil, Telugu
// have zero standalone duration when estimating spoken syllable length.
const INDIC_COMBINING_RE = /[\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0981-\u0983\u09BC-\u09CD\u0B82\u0BBE-\u0BCD\u0C00-\u0C04\u0C3E-\u0C4D]/g;

export function spokenWeight(text: string): number {
  const s = (text || "").trim();
  if (!s) return 0;
  // Strip combining marks so Devanagari/Tamil/Telugu/Bengali words don't over-count UTF-16 length.
  const base = s.replace(INDIC_COMBINING_RE, "");
  let w = 0;
  const words = base.split(/\s+/).filter(Boolean);
  for (const word of words) {
    const clean = word.replace(/[.,!?;:।॥"'()…\-–—]+/g, "");
    if (/^[A-Z]{2,5}$/.test(clean)) {
      // Spelled-out acronyms (GPT, GPU, LLM, NLP) take ~1.6x longer per letter
      w += clean.length * 1.6;
    } else if (/^\d+(?:\.\d+)?$/.test(clean)) {
      w += Math.max(2.5, clean.length * 1.4);
    } else {
      w += Math.max(1.2, clean.length * 0.9);
    }
    if (word.includes("...") || word.includes("…")) w += 1.6;
    else if (/[.,!?;:।॥]$/.test(word)) w += 0.9;
  }
  return Math.max(1, w);
}

export function splitSentences(text: string): string[] {
  const norm = (text || "")
    .replace(/\s+/g, " ")
    // Keep "..." attached to the sentence before or after without breaking the splitter
    .replace(/([.!?।॥])\s*(?:\.\.\.|…)\s*/g, "$1 ")
    .trim();
  if (!norm) return [];
  const raw = norm
    .split(/(?<=[.!?।॥]["”’]?)\s+/)
    .map((s) => s.replace(/^(?:\.\.\.|…)\s*/, "").trim())
    .filter(Boolean);
  // Merge tiny 1-2 word fragments (e.g. "Okay." or "Wait!") with the next sentence so the
  // headline never flashes for 0.4s and feels calm and readable.
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const cur = raw[i];
    if (cur.length < 18 && i + 1 < raw.length) {
      raw[i + 1] = `${cur} ${raw[i + 1]}`;
    } else {
      out.push(cur);
    }
  }
  return out.length > 0 ? out : [norm];
}

/**
 * Exact audio-time sentence sync (never timer-driven).
 * Maps HTMLAudioElement.currentTime / duration across cumulative sentence character lengths.
 */
export function activeSentenceIndex(
  sentences: string[],
  currentTime: number,
  duration: number
): number {
  if (!sentences.length) return -1;
  if (!duration || duration <= 0 || currentTime <= 0) return 0;
  if (currentTime >= duration) return sentences.length - 1;
  const sizes = sentences.map((s) => Math.max(1, s.length));
  const total = sizes.reduce((a, b) => a + b, 0);
  let target = (currentTime / duration) * total;
  for (let idx = 0; idx < sizes.length; idx++) {
    if (target <= sizes[idx] || idx === sizes.length - 1) return idx;
    target -= sizes[idx];
  }
  return sentences.length - 1;
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export function readProgress(paperId: string): ProgressState {
  if (typeof window === "undefined") return { i: 0, t: 0, score: {} };
  try {
    const raw = window.localStorage.getItem(`ppy:${paperId}`);
    if (!raw) return { i: 0, t: 0, score: {} };
    const parsed = JSON.parse(raw);
    return {
      i: typeof parsed.i === "number" ? parsed.i : 0,
      t: typeof parsed.t === "number" && Number.isFinite(parsed.t) && parsed.t >= 0 ? parsed.t : 0,
      score: parsed.score && typeof parsed.score === "object" ? parsed.score : {},
    };
  } catch {
    return { i: 0, t: 0, score: {} };
  }
}

export function writeProgress(paperId: string, state: ProgressState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`ppy:${paperId}`, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function readPrefs(): PrefsState {
  if (typeof window === "undefined") return { calm: false, lettersOn: true, speed: 1, audiobook: true };
  try {
    const raw = window.localStorage.getItem("ppy:prefs");
    if (!raw) return { calm: false, lettersOn: true, speed: 1, audiobook: true };
    const parsed = JSON.parse(raw);
    return {
      calm: Boolean(parsed.calm),
      lettersOn: parsed.lettersOn !== false,
      speed: SPEEDS.includes(parsed.speed) ? parsed.speed : 1,
      audiobook: parsed.audiobook !== false,
    };
  } catch {
    return { calm: false, lettersOn: true, speed: 1, audiobook: true };
  }
}

export function writePrefs(prefs: PrefsState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("ppy:prefs", JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export async function loadPaperBundle(
  paperKey: string,
  isLive?: boolean
): Promise<{
  paper: PaperData;
  peaks: PeaksData;
  base: string;
}> {
  let base: string;
  if (isLive) {
    base = `/live/${paperKey}/`;
  } else if (paperKey === "story" || paperKey === "attention" || paperKey === "attention-story") {
    base = "/story/";
  } else if (paperKey === "full") {
    base = "/full/";
  } else {
    base = `/papers/${paperKey}/`;
  }
  const [paperRes, peaksRes] = await Promise.all([
    fetch(`${base}paper.json`),
    fetch(`${base}peaks.json`).catch(() => null),
  ]);
  if (!paperRes.ok) {
    throw new Error(`Could not load ${base}paper.json`);
  }
  const paper = (await paperRes.json()) as PaperData;
  let peaks: PeaksData = { bins: 200, peaks: {}, durations: {} };
  if (peaksRes && peaksRes.ok) {
    peaks = (await peaksRes.json()) as PeaksData;
  }
  return { paper, peaks, base };
}

const decodedCache = new Map<string, number[]>();

/**
 * Fallback peak extractor using Web Audio API decodeAudioData for any MP3 not in peaks.json.
 */
export async function decodePeaksFromUrl(url: string, bins = 200): Promise<number[]> {
  if (decodedCache.has(url)) return decodedCache.get(url)!;
  const res = await fetch(url);
  if (!res.ok) return [];
  const buf = await res.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    const data = decoded.getChannelData(0);
    const step = data.length / bins;
    const raw: number[] = [];
    for (let i = 0; i < bins; i++) {
      const a = Math.floor(i * step);
      const b = Math.max(a + 1, Math.floor((i + 1) * step));
      let mx = 0;
      for (let j = a; j < b && j < data.length; j++) {
        const v = Math.abs(data[j]);
        if (v > mx) mx = v;
      }
      raw.push(mx);
    }
    const maxVal = Math.max(...raw) || 1;
    const norm = raw.map((v) => Math.round((v / maxVal) * 100) / 100);
    decodedCache.set(url, norm);
    return norm;
  } finally {
    ctx.close().catch(() => {});
  }
}

let sharedAudioCtx: AudioContext | null = null;
export function getToneContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudioCtx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playTone(freq: number, startOffset: number, lenSec: number): void {
  const ctx = getToneContext();
  if (!ctx) return;
  const at = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(0.24, at + 0.02);
  gain.gain.linearRampToValueAtTime(0, at + lenSec);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + lenSec);
}

export function playQuizBlip(ok: boolean, calm: boolean): void {
  if (calm) return;
  const freqs = ok ? [523, 784] : [294, 220];
  freqs.forEach((f, idx) => playTone(f, idx * 0.12, 0.14));
}

export async function playGraphNotes(
  notes: [string, number][],
  onSay: (text: string) => void,
  shouldAbort: () => boolean
): Promise<boolean> {
  const vals = notes.map((n) => n[1]);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  for (const [name, val] of notes) {
    if (shouldAbort()) return false;
    const freq = 262 * Math.pow(2, hi > lo ? ((val - lo) / (hi - lo)) * 1.5 : 0);
    playTone(freq, 0, 0.45);
    onSay(`${name}, ${val}`);
    await new Promise((r) => setTimeout(r, 650));
    if (shouldAbort()) return false;
  }
  return true;
}
