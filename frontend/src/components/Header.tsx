"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { RoughIcon } from "./RoughIcons";

type HeaderProps = {
  leftAction?: React.ReactNode;
  right?: React.ReactNode;
  hideRightOnMobile?: boolean;
};

export function Header({ leftAction, right, hideRightOnMobile = false }: HeaderProps) {
  const [voiceGuide, setVoiceGuide] = useState(false);

  useEffect(() => {
    try {
      setVoiceGuide(window.localStorage.getItem("ppy:voice_hover") === "1");
    } catch {
      // ignore
    }
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === "boolean") {
        setVoiceGuide(detail.enabled);
      }
    };
    window.addEventListener("ppy:voice-guide-changed", onChange);
    return () => window.removeEventListener("ppy:voice-guide-changed", onChange);
  }, []);

  const toggleVoiceGuide = () => {
    window.dispatchEvent(new CustomEvent("ppy:toggle-voice-guide"));
  };

  return (
    <header className="pp-nav">
      <div className="inline-flex items-center gap-3 min-w-0">
        {leftAction}
        <Link
          href="/"
          data-speak="Paper Padh Yaar, Home"
          className="inline-flex items-center gap-2 text-[#09090b] no-underline hover:opacity-75 transition-opacity shrink-0"
        >
          <RoughIcon name="doc" size={20} className="shrink-0" />
          <span className="pp-serif text-[20px]">Paper Padh, Yaar</span>
        </Link>
      </div>
      <div
        className={`flex items-center gap-2.5 text-[13px] text-[#55555c] shrink-0 ${
          hideRightOnMobile ? "pp-breadcrumb" : ""
        }`}
      >
        <button
          type="button"
          aria-pressed={voiceGuide}
          onClick={toggleVoiceGuide}
          data-speak={voiceGuide ? "Voice Guide is on. Click to turn off." : "Turn on Voice Guide for stereo hover narration"}
          title="Blind-friendly Voice Hover & Stereo Guide (V)"
          className={`px-3 py-1 rounded-full border-[1.5px] border-[#09090b] text-[12px] font-medium cursor-pointer transition-colors shrink-0 ${
            voiceGuide
              ? "bg-[#09090b] text-[#fdf9ef]"
              : "bg-transparent text-[#09090b] hover:bg-[#09090b]/8"
          }`}
        >
          Voice Guide
        </button>
        {right}
      </div>
    </header>
  );
}
