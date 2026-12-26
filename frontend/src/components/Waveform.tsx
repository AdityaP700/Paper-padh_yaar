"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

type WaveformProps = {
  peaks: number[];
  progress: number; // 0..1
  duration: number;
  onSeek: (ratio: number) => void;
  bars?: number;
  height?: number;
  className?: string;
};

/**
 * Real-peak waveform scrubber.
 * Renders strictly from decoded audio peaks (never synthetic/random bars).
 */
export function Waveform({
  peaks,
  progress,
  duration,
  onSeek,
  bars = 96,
  height = 38,
  className = "",
}: WaveformProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [fitBars, setFitBars] = useState(bars);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) {
        // Each bar is 2px + 2px gap = 4px; never overflow container width
        setFitBars(Math.max(20, Math.min(bars, Math.floor((w + 2) / 4))));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [bars]);

  const sampled = useMemo(() => {
    if (!peaks || peaks.length === 0) return [];
    const count = fitBars;
    const out: number[] = [];
    const step = peaks.length / count;
    for (let i = 0; i < count; i++) {
      const a = Math.floor(i * step);
      const b = Math.max(a + 1, Math.floor((i + 1) * step));
      let mx = 0;
      for (let j = a; j < b && j < peaks.length; j++) {
        if (peaks[j] > mx) mx = peaks[j];
      }
      out.push(mx);
    }
    return out;
  }, [peaks, fitBars]);

  const ratioFromClientX = (clientX: number) => {
    const el = ref.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    onSeek(ratioFromClientX(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    onSeek(ratioFromClientX(e.clientX));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setDragging(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!duration) return;
    const step = 5 / duration;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onSeek(Math.min(1, progress + step));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onSeek(Math.max(0, progress - step));
    }
  };

  const pct = Math.max(0, Math.min(1, progress));

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="Audio waveform position"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration || 0)}
      aria-valuenow={Math.round((duration || 0) * pct)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
      style={{ height }}
      className={`relative flex items-center gap-[2px] w-full overflow-hidden cursor-pointer select-none touch-none ${className}`}
    >
      {sampled.length === 0 ? (
        <div className="h-[2px] w-full rounded-full bg-[#09090b]/18" />
      ) : (
        sampled.map((v, idx) => {
          const barRatio = (idx + 0.5) / sampled.length;
          const played = barRatio <= pct;
          const barH = Math.max(4, Math.round(v * (height - 4)));
          return (
            <span
              key={idx}
              aria-hidden="true"
              style={{
                height: `${barH}px`,
                backgroundColor: played ? "#09090b" : "rgba(9, 9, 11, 0.18)",
              }}
              className="flex-1 min-w-[2px] rounded-full transition-colors duration-75"
            />
          );
        })
      )}
    </div>
  );
}
