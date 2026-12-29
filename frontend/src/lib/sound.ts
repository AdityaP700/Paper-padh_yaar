"use client";

/**
 * Warm, soothing, non-generic tactile sounds for card interactions.
 * Pure Web Audio API (no external audio files):
 * - Soft band-passed paper brush + gentle pentatonic kalimba harmonic on card hover
 * - Warm wooden-paper settle chord on card open
 * - Soft mellow chime on line tap
 * Automatically muted when the user pauses Sound or enables Calm mode.
 */

const SFX_KEY = "ppy:sfx";

// Warm C-major pentatonic frequencies (Hz) so gliding across the 5 cards feels musical and soothing
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0];

let sfxCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let lastHoverAt = 0;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!sfxCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    sfxCtx = new AudioCtx();
  }
  if (sfxCtx.state === "suspended") {
    sfxCtx.resume().catch(() => {});
  }
  return sfxCtx;
}

function getSoftNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 0.14);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  // Pink-tinted soft noise (gentle low-pass running average) so it sounds like linen paper, not static
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    prev = prev * 0.78 + white * 0.22;
    ch[i] = prev;
  }
  noiseBuffer = buf;
  return buf;
}

export function readSfxEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(SFX_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

export function writeSfxEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SFX_KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
}

/**
 * Soothing paper-brush + subtle kalimba harmonic when hovering a collapsible card.
 */
export function playCardHover(cardIndex: number, enabled = true): void {
  if (!enabled) return;
  const nowMs = performance.now();
  if (nowMs - lastHoverAt < 65) return; // prevent rapid jitter
  lastHoverAt = nowMs;

  const ctx = getCtx();
  if (!ctx) return;
  const t = ctx.currentTime;

  // 1. Soft paper-linen brush
  const src = ctx.createBufferSource();
  src.buffer = getSoftNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(1050 + (cardIndex % 5) * 140, t);
  filter.Q.setValueAtTime(1.3, t);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, t);
  nGain.gain.linearRampToValueAtTime(0.045, t + 0.018);
  nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);

  src.connect(filter).connect(nGain).connect(ctx.destination);
  src.start(t);
  src.stop(t + 0.095);

  // 2. Whisper-soft kalimba harmonic (pentatonic note per card)
  const osc = ctx.createOscillator();
  osc.type = "sine";
  const freq = PENTATONIC[Math.abs(cardIndex) % PENTATONIC.length];
  osc.frequency.setValueAtTime(freq, t);

  const oGain = ctx.createGain();
  oGain.gain.setValueAtTime(0.0001, t);
  oGain.gain.linearRampToValueAtTime(0.032, t + 0.014);
  oGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

  osc.connect(oGain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.26);
}

/**
 * Warm paper settle + soft fifth interval when opening/clicking a card.
 */
export function playCardOpen(enabled = true): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const t = ctx.currentTime;

  // Soft low-passed paper fold
  const src = ctx.createBufferSource();
  src.buffer = getSoftNoiseBuffer(ctx);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(780, t);
  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, t);
  nGain.gain.linearRampToValueAtTime(0.05, t + 0.012);
  nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
  src.connect(lp).connect(nGain).connect(ctx.destination);
  src.start(t);
  src.stop(t + 0.085);

  // Gentle warm fifth (C5 -> G5)
  [523.25, 783.99].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    const start = t + i * 0.045;
    osc.frequency.setValueAtTime(freq, start);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(0.038, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
    osc.connect(g).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.3);
  });
}

/**
 * Mellow bell note when tapping a phrase in the Reader.
 */
export function playLineTap(enabled = true): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const t = ctx.currentTime;

  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(659.25, t); // E5
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.034, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.24);
}

/**
 * Crisp tactile toggle chime (rising for ON, soft falling for OFF).
 */
export function playToggleTone(on: boolean, enabled = true): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const t = ctx.currentTime;
  const notes = on ? [523.25, 659.25] : [587.33, 440.0];
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    const start = t + i * 0.04;
    osc.frequency.setValueAtTime(freq, start);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(0.032, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
    osc.connect(g).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.15);
  });
}

const STEP_BEACON_FREQS = [330, 440, 523.25, 659.25] as const;

/**
 * Distinct warm harmonic earcon per Guided Tour zone so blind/low-vision users hear where they are:
 * 0: Chapters (330 Hz E4), 1: Audiobook Player (440 Hz A4),
 * 2: Pakka ya kachcha (523.25 Hz C5), 3: Doubt & 2-Host Podcast (659.25 Hz E5).
 */
export function playStepBeacon(stepIndex: number, enabled = true): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const t = ctx.currentTime;
  const baseFreq = STEP_BEACON_FREQS[Math.max(0, Math.min(STEP_BEACON_FREQS.length - 1, stepIndex))];

  // Warm fundamental + gentle soft 2x harmonic
  [
    { freq: baseFreq, peak: 0.042, dur: 0.28 },
    { freq: baseFreq * 2, peak: 0.014, dur: 0.18 },
  ].forEach(({ freq, peak, dur }) => {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  });
}
