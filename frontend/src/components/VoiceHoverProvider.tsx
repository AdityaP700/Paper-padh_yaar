"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

const STORAGE_KEY = "ppy:voice_hover";
const READ_LANG_KEY = "ppy:read_lang";
const INTERACTIVE_SELECTOR = 'button, a, input, [role="button"], [data-speak]';

let spatialCtx: AudioContext | null = null;
const guideVoiceCache = new Map<string, string>();

type VoiceEngine = "sarvam" | "fallback";

function getSpatialCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!spatialCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    spatialCtx = new AudioCtx();
  }
  if (spatialCtx.state === "suspended") {
    spatialCtx.resume().catch(() => {});
  }
  return spatialCtx;
}

function playSpatialTick(pan: number, freq: number): void {
  const ctx = getSpatialCtx();
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, t);

  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(0.036, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.048);

  if (typeof ctx.createStereoPanner === "function") {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.7, Math.min(0.7, pan)), t);
    osc.connect(gain).connect(panner).connect(ctx.destination);
  } else {
    osc.connect(gain).connect(ctx.destination);
  }

  osc.start(t);
  osc.stop(t + 0.055);
}

function speakBrowserFallback(text: string, rate = 1.08): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = "en-IN";
    utter.rate = rate;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speechSynthesis errors
  }
}

function readPreferredLang(): string {
  if (typeof window === "undefined") return "en-IN";
  try {
    return window.localStorage.getItem(READ_LANG_KEY) || "en-IN";
  } catch {
    return "en-IN";
  }
}

export function VoiceHoverProvider() {
  const [voiceGuide, setVoiceGuide] = useState(false);
  const [voiceEngine, setVoiceEngine] = useState<VoiceEngine>("sarvam");
  const lastElRef = useRef<HTMLElement | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const guideAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopGuideSpeech = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (guideAudioRef.current) {
      try {
        guideAudioRef.current.pause();
        guideAudioRef.current.currentTime = 0;
      } catch {
        // ignore audio reset errors
      }
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speechSynthesis errors
      }
    }
  }, []);

  const playCachedOrDataUrl = useCallback((dataUrl: string, fallbackText: string) => {
    if (typeof window === "undefined") return;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    if (!guideAudioRef.current) {
      guideAudioRef.current = new Audio();
    }
    const audioEl = guideAudioRef.current;
    try {
      audioEl.pause();
      audioEl.currentTime = 0;
    } catch {
      // ignore
    }
    audioEl.src = dataUrl;
    audioEl.play().catch(() => {
      setVoiceEngine("fallback");
      speakBrowserFallback(fallbackText);
    });
  }, []);

  const speakGuide = useCallback(
    async (rawText: string) => {
      const clean = rawText.replace(/\s+/g, " ").trim().slice(0, 120);
      if (!clean) return;

      const lang = readPreferredLang();
      const cacheKey = `${lang}::${clean}`;

      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }

      const cached = guideVoiceCache.get(cacheKey);
      if (cached) {
        setVoiceEngine("sarvam");
        playCachedOrDataUrl(cached, clean);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch("/api/guide-voice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: clean, lang }),
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`guide-voice ${res.status}`);
        }
        const data = (await res.json()) as { audio?: string };
        const rawAudio = typeof data.audio === "string" ? data.audio.trim() : "";
        if (!rawAudio) {
          throw new Error("empty audio");
        }
        const dataUrl = rawAudio.startsWith("data:")
          ? rawAudio
          : `data:audio/wav;base64,${rawAudio}`;
        guideVoiceCache.set(cacheKey, dataUrl);
        if (controller.signal.aborted) return;
        setVoiceEngine("sarvam");
        playCachedOrDataUrl(dataUrl, clean);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (controller.signal.aborted) return;
        setVoiceEngine("fallback");
        speakBrowserFallback(clean);
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [playCachedOrDataUrl]
  );

  const setEnabled = useCallback(
    (next: boolean, announce = true) => {
      setVoiceGuide(next);
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      window.dispatchEvent(
        new CustomEvent("ppy:voice-guide-changed", { detail: { enabled: next } })
      );
      if (!announce) {
        if (!next) stopGuideSpeech();
        return;
      }
      if (next) {
        playSpatialTick(0, 480);
        void speakGuide("Voice Guide on. Move cursor or press Tab to hear layout in stereo.");
      } else {
        stopGuideSpeech();
      }
    },
    [speakGuide, stopGuideSpeech]
  );

  // Hydrate from localStorage on mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) === "1";
      setVoiceGuide(saved);
      window.dispatchEvent(
        new CustomEvent("ppy:voice-guide-changed", { detail: { enabled: saved } })
      );
    } catch {
      // ignore
    }
  }, []);

  // Listen to custom toggle event + global V key
  useEffect(() => {
    const onCustomToggle = () => {
      setVoiceGuide((prev) => {
        const next = !prev;
        try {
          window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
        } catch {
          // ignore
        }
        window.dispatchEvent(
          new CustomEvent("ppy:voice-guide-changed", { detail: { enabled: next } })
        );
        if (next) {
          playSpatialTick(0, 480);
          void speakGuide("Voice Guide on. Move cursor or press Tab to hear layout in stereo.");
        } else {
          stopGuideSpeech();
        }
        return next;
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() !== "v") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return;
      e.preventDefault();
      onCustomToggle();
    };

    window.addEventListener("ppy:toggle-voice-guide", onCustomToggle);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("ppy:toggle-voice-guide", onCustomToggle);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [speakGuide, stopGuideSpeech]);

  // Explore-by-hover + keyboard focus spatial audio & Sarvam speech when ON
  useEffect(() => {
    if (!voiceGuide) {
      lastElRef.current = null;
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      stopGuideSpeech();
      return;
    }

    const handleInspect = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const el = target.closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
      if (!el || el === lastElRef.current) return;
      lastElRef.current = el;

      const label =
        el.getAttribute("data-speak") ||
        el.getAttribute("aria-label") ||
        (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 120);
      if (!label) return;

      // Abort any in-flight request as soon as cursor moves to a new element
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }

      const rect = el.getBoundingClientRect();
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const pan = Math.max(-0.7, Math.min(0.7, (cx / vw) * 1.4 - 0.7));
      const yRatio = Math.max(0, Math.min(1, cy / vh));
      const freq = 540 - yRatio * 200; // 540 Hz top -> 340 Hz bottom

      playSpatialTick(pan, freq);

      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        void speakGuide(label);
      }, 260);
    };

    document.addEventListener("pointerover", handleInspect, true);
    document.addEventListener("focusin", handleInspect, true);
    return () => {
      document.removeEventListener("pointerover", handleInspect, true);
      document.removeEventListener("focusin", handleInspect, true);
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      stopGuideSpeech();
    };
  }, [voiceGuide, speakGuide, stopGuideSpeech]);

  const skipToMain = useCallback(() => {
    const target =
      (document.getElementById("audio-player") as HTMLElement | null) ||
      (document.querySelector("main") as HTMLElement | null);
    if (target) {
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: false });
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  return (
    <>
      <p className="sr-only">
        Paper Padh, Yaar. Research papers explained aloud. Press Enter on the first button to turn on Stereo Voice Guide, press V anytime, or press Tab to skip to main content.
      </p>
      <div
        role="region"
        aria-label="Accessibility quick start"
        className="sr-only focus-within:not-sr-only focus-within:fixed focus-within:top-3 focus-within:left-1/2 focus-within:-translate-x-1/2 focus-within:z-[60] focus-within:flex focus-within:flex-wrap focus-within:items-center focus-within:gap-2 focus-within:px-4 focus-within:py-2.5 focus-within:rounded-full focus-within:bg-[#ffe083] focus-within:text-[#09090b] focus-within:border-[2px] focus-within:border-[#09090b] focus-within:shadow-[0_6px_0_#09090b]"
      >
        <button
          type="button"
          data-speak={voiceGuide ? "Turn off Stereo Voice Guide" : "Turn on Stereo Voice Guide"}
          onClick={() => setEnabled(!voiceGuide, true)}
          className="px-3.5 py-1.5 rounded-full bg-[#09090b] text-[#fdf9ef] text-[13px] font-semibold cursor-pointer border-0"
        >
          {voiceGuide ? "Turn off Stereo Voice Guide (V)" : "Turn on Stereo Voice Guide (Enter or V)"}
        </button>
        <button
          type="button"
          data-speak="Skip straight to paper and audio player"
          onClick={skipToMain}
          className="px-3.5 py-1.5 rounded-full bg-[#fdf9ef] text-[#09090b] text-[13px] font-semibold cursor-pointer border-[1.5px] border-[#09090b]"
        >
          Skip to paper &amp; player
        </button>
      </div>

      {voiceGuide && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 z-50 inline-flex flex-wrap items-center gap-2 px-3.5 py-2 rounded-full bg-[#09090b] text-[#fdf9ef] border-[1.5px] border-[#09090b] text-[12px] font-medium max-w-[calc(100vw-2rem)]"
          style={{ boxShadow: "0 4px 0 #09090b" }}
        >
          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: voiceEngine === "sarvam" ? "#d5ee84" : "#ffe083" }}
          />
          <span className="truncate">
            Voice Guide ON · Move cursor or Tab (V)
          </span>
          <span
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-[#fdf9ef]/30 text-[10.5px] font-semibold shrink-0"
            style={{ color: voiceEngine === "sarvam" ? "#d5ee84" : "#ffe083" }}
          >
            <span
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: voiceEngine === "sarvam" ? "#d5ee84" : "#ffe083" }}
            />
            {voiceEngine === "sarvam" ? "Sarvam Voice" : "English fallback"}
          </span>
          <button
            type="button"
            data-speak="Turn off Voice Guide"
            onClick={() => setEnabled(false, false)}
            className="px-2 py-0.5 rounded-full bg-[#fdf9ef] text-[#09090b] text-[11px] font-semibold border-0 cursor-pointer shrink-0"
          >
            Turn off
          </button>
        </div>
      )}
    </>
  );
}
