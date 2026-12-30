"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { PaperPrismLoader } from "@/components/PaperPrismLoader";
import { RoughIcon, RoughIconName } from "@/components/RoughIcons";
import { DrawnCta } from "@/components/SketchButton";
import { playCardHover, playCardOpen, readSfxEnabled, writeSfxEnabled } from "@/lib/sound";

const CALM_INGEST_ERROR =
  "Couldn't finish analyzing this paper — try again or pick another paper.";

const INGEST_STAGES = [
  { key: "downloading", label: "Downloading PDF…" },
  { key: "parsing", label: "Sarvam Document AI parsing…" },
  { key: "chunking", label: "Chunking ideas…" },
  { key: "certainty", label: "Sarvam Prism rating claims…" },
  { key: "speaking", label: "Recording voice…" },
] as const;

function mapIngestStage(stage?: string, detail?: string): { label: string; stepIndex: number } {
  const s = (stage || "").toLowerCase();
  if (s.includes("download") || s.includes("fetch") || s.includes("queue")) {
    return { label: detail || "Downloading PDF…", stepIndex: 0 };
  }
  if (s.includes("pars") || s.includes("doc")) {
    return { label: detail || "Sarvam Document AI parsing…", stepIndex: 1 };
  }
  if (s.includes("chunk") || s.includes("script") || s.includes("idea")) {
    return { label: detail || "Chunking ideas…", stepIndex: 2 };
  }
  if (s.includes("prism") || s.includes("certain") || s.includes("claim") || s.includes("rate")) {
    return { label: detail || "Sarvam Prism rating claims…", stepIndex: 3 };
  }
  if (s.includes("speak") || s.includes("tts") || s.includes("audio") || s.includes("voice") || s.includes("record")) {
    return { label: detail || "Recording voice…", stepIndex: 4 };
  }
  return { label: detail || "Downloading PDF…", stepIndex: 0 };
}

type DeckCard = {
  id: string;
  meta: string;
  title: string;
  snippet: string;
  footerLeft: string;
  footerRight: string;
  color: string;
  icon: RoughIconName;
  href: string;
  baseRotate: number;
  baseX: number;
  baseY: number;
  peekX: number;
  depth: number;
  z: number;
  isFront?: boolean;
};

const DECK_CARDS: DeckCard[] = [
  {
    id: "s6",
    meta: "IDEA 6 · POSITION",
    title: "Position, the missing bit",
    snippet: "Sine and cosine waves give every word its own seat number.",
    footerLeft: "Idea 6",
    footerRight: "0:48",
    color: "#cfbfff",
    icon: "chart",
    href: "/read/?i=5",
    baseRotate: -13,
    baseX: -54,
    baseY: 6,
    peekX: -94,
    depth: 1.0,
    z: 1,
  },
  {
    id: "s4",
    meta: "IDEA 4 · EQUATION",
    title: "The scary equation",
    snippet: "Four small moves, explained without fear.",
    footerLeft: "Idea 4",
    footerRight: "1:08",
    color: "#a9d6ff",
    icon: "pencil",
    href: "/read/?i=3",
    baseRotate: -6.5,
    baseX: -26,
    baseY: 1,
    peekX: -54,
    depth: 0.7,
    z: 2,
  },
  {
    id: "s5",
    meta: "IDEA 5 · HEADS",
    title: "Eight heads, eight views",
    snippet: "Eight friends watching eight parts of the same film.",
    footerLeft: "Idea 5",
    footerRight: "0:53",
    color: "#ffb7d3",
    icon: "book",
    href: "/read/?i=4",
    baseRotate: 13,
    baseX: 54,
    baseY: 6,
    peekX: 94,
    depth: 1.0,
    z: 1,
  },
  {
    id: "s3",
    meta: "IDEA 3 · ATTENTION",
    title: "Softmax, simply",
    snippet: "Scores turned into shares that add up to one.",
    footerLeft: "Idea 3",
    footerRight: "0:48",
    color: "#a5e8c4",
    icon: "wave",
    href: "/read/?i=2",
    baseRotate: 6.5,
    baseX: 26,
    baseY: 1,
    peekX: 54,
    depth: 0.7,
    z: 3,
  },
  {
    id: "s1",
    meta: "ARXIV · 1706.03762 · CS.CL",
    title: "Attention Is All You Need",
    snippet: "Drop recurrence. Attention alone is enough. Eight authors, one idea, and every model you use today.",
    footerLeft: "8 ideas",
    footerRight: "6 min",
    color: "#d5ee84",
    icon: "ear",
    href: "/read/",
    baseRotate: -1.5,
    baseX: 0,
    baseY: 0,
    peekX: 0,
    depth: 0.35,
    z: 5,
    isFront: true,
  },
];

export default function HomePage() {
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [pointer, setPointer] = useState({ x: 0, y: 0, active: false });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(true);

  // Instant Drop PDF / arXiv dropdown state
  const [dropOpen, setDropOpen] = useState(false);
  const [dropTab, setDropTab] = useState<"arxiv" | "pdf">("arxiv");
  const [serverStatus, setServerStatus] = useState<"checking" | "online" | "offline">("checking");
  const [arxivInput, setArxivInput] = useState("");
  const [pdfFile, setPdfFile] = useState<{ name: string; size: number; base64: string } | null>(null);
  const [ingesting, setIngesting] = useState(false);
  const [stageLabel, setStageLabel] = useState("");
  const [stageIdx, setStageIdx] = useState(0);
  const [dropError, setDropError] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPoll = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => {
    setSoundOn(readSfxEnabled());
    return () => stopPoll();
  }, [stopPoll]);

  const toggleDrop = () => {
    setDropOpen((prev) => {
      const next = !prev;
      if (next) {
        setDropError("");
        setServerStatus("checking");
        fetch("/api/health", { cache: "no-store" })
          .then((res) => setServerStatus(res.ok ? "online" : "offline"))
          .catch(() => setServerStatus("offline"));
      } else {
        stopPoll();
        setIngesting(false);
      }
      return next;
    });
  };

  const handleHomeFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDropError("");
    const file = e.target.files?.[0];
    if (!file) {
      setPdfFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setDropError("Please pick a .pdf file.");
      setPdfFile(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const b64 = result.includes(",") ? result.split(",")[1] : result;
      setPdfFile({ name: file.name, size: file.size, base64: b64 });
    };
    reader.onerror = () => {
      setDropError("Could not read that PDF file.");
      setPdfFile(null);
    };
    reader.readAsDataURL(file);
  };

  const handleHomeIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ingesting || serverStatus !== "online") return;
    setDropError("");

    let payload: Record<string, string>;
    if (dropTab === "arxiv") {
      const trimmed = arxivInput.trim();
      if (!trimmed) {
        setDropError("Paste an arXiv ID or link (e.g. 2305.10601).");
        return;
      }
      payload = { arxiv: trimmed };
    } else {
      if (!pdfFile) {
        setDropError("Choose a local .pdf file first.");
        return;
      }
      payload = { filename: pdfFile.name, pdf_base64: pdfFile.base64 };
    }

    setIngesting(true);
    setStageLabel("Downloading PDF…");
    setStageIdx(0);

    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setIngesting(false);
        setDropError(CALM_INGEST_ERROR);
        return;
      }
      const jobId = data.job_id || data.jobId || data.id;
      const initialPaperId = data.paper_id || data.paperId || "";
      if (data.status === "ready" && initialPaperId) {
        router.push(`/read/?paper=${encodeURIComponent(initialPaperId)}&live=1`);
        return;
      }
      if (!jobId) {
        setIngesting(false);
        setDropError(CALM_INGEST_ERROR);
        return;
      }
      stopPoll();
      pollRef.current = setInterval(async () => {
        try {
          const pollRes = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
            cache: "no-store",
          });
          if (!pollRes.ok) return;
          const job = await pollRes.json();
          const mapped = mapIngestStage(job.stage || job.status, job.detail || job.message);
          setStageLabel(mapped.label);
          setStageIdx(mapped.stepIndex);
          if (job.status === "ready" || job.status === "done") {
            stopPoll();
            const targetId = job.paper_id || job.paperId || initialPaperId;
            if (targetId) {
              router.push(`/read/?paper=${encodeURIComponent(targetId)}&live=1`);
            }
          } else if (job.status === "error" || job.status === "failed") {
            stopPoll();
            setIngesting(false);
            setDropError(CALM_INGEST_ERROR);
          }
        } catch {
          // transient poll hiccup
        }
      }, 2000);
    } catch {
      setIngesting(false);
      setServerStatus("offline");
      setDropError(
        "Live PDF upload runs when connected to the local Python server (python server.py)."
      );
    }
  };

  const toggleSound = () => {
    setSoundOn((prev) => {
      const next = !prev;
      writeSfxEnabled(next);
      if (next) playCardHover(2, true);
      return next;
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
    setPointer({ x: nx, y: ny, active: true });
  };

  const handlePointerLeave = () => {
    setPointer({ x: 0, y: 0, active: false });
    setHoveredId(null);
  };

  return (
    <div className="min-h-dvh bg-[#fdf9ef] text-[#09090b] flex flex-col">
      <Header
        right={
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-pressed={soundOn}
              onClick={toggleSound}
              className="pp-toggle-pill"
              title={soundOn ? "Pause card sounds" : "Enable card sounds"}
            >
              {soundOn ? "Sound" : "Muted"}
            </button>
            <Link href="/paper/" className="text-[#55555c] hover:text-[#09090b] transition-colors">
              All ideas
            </Link>
          </div>
        }
      />

      <main className="flex-1 w-full max-w-[1160px] mx-auto px-5 pt-2 pb-10 flex flex-col items-center justify-center text-center">
        {/* Smooth blooming 5-card stage */}
        <div
          ref={stageRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          className="pp-fan-stage"
          aria-label="Interactive paper cards"
        >
          <div className="pp-fan-deck">
            {DECK_CARDS.map((card, i) => {
              const isHovered = hoveredId === card.id;
              const anyHovered = hoveredId !== null;
              const isFront = Boolean(card.isFront);

              // Gentle organic bloom: deck breathes open smoothly when cursor enters
              const cursorX = pointer.active ? pointer.x * 8 * card.depth : 0;
              const cursorY = pointer.active ? pointer.y * 5 * card.depth : 0;
              const cursorRot = pointer.active ? pointer.x * 2.5 * card.depth : 0;

              let tx = (pointer.active ? (card.baseX + card.peekX) * 0.5 : card.baseX) + cursorX;
              let ty = card.baseY + cursorY;
              let rot = card.baseRotate + cursorRot;
              let scale = 1;

              if (isHovered) {
                // Hovered card grows calmly outward and lifts into focus
                tx = isFront ? cursorX * 0.4 : card.peekX * 0.85;
                ty = isFront ? -10 : -22;
                rot = isFront ? 0 : card.baseRotate * 0.35;
                scale = 1.045;
              } else if (anyHovered) {
                // Non-hovered cards gently step aside and recede slightly
                scale = 0.985;
              }

              const showBody = isFront || isHovered;

              return (
                <button
                  key={card.id}
                  type="button"
                  data-speak={`${card.title}. ${card.snippet} ${card.footerLeft}, ${card.footerRight}.`}
                  onMouseEnter={() => {
                    if (hoveredId !== card.id) {
                      setHoveredId(card.id);
                      playCardHover(i, soundOn);
                    }
                  }}
                  onMouseLeave={() => setHoveredId(null)}
                  onFocus={() => {
                    setHoveredId(card.id);
                    playCardHover(i, soundOn);
                  }}
                  onBlur={() => setHoveredId(null)}
                  onClick={() => {
                    playCardOpen(soundOn);
                    router.push(card.href);
                  }}
                  className="pp-card pp-fan-card pp-card-in"
                  style={
                    {
                      backgroundColor: card.color,
                      zIndex: isHovered ? 20 : card.z,
                      opacity: anyHovered && !isHovered ? 0.88 : 1,
                      boxShadow: isHovered
                        ? "0 24px 44px rgba(9, 9, 11, 0.18)"
                        : "0 14px 26px rgba(9, 9, 11, 0.12)",
                      transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) rotate(${rot.toFixed(1)}deg) scale(${scale})`,
                      "--rest-transform": `translate(${card.baseX}px, ${card.baseY}px) rotate(${card.baseRotate}deg)`,
                      "--i": i,
                    } as React.CSSProperties
                  }
                >
                  <RoughIcon name={card.icon} className="pp-card-icon" />

                  <div
                    className="transition-opacity duration-200"
                    style={{ opacity: showBody ? 1 : 0 }}
                  >
                    <p className="pp-meta m-0">{card.meta}</p>
                    <h2 className="pp-serif pp-card-title text-[24px] sm:text-[26px] leading-[1.06] text-[#09090b] mt-2 mb-0">
                      {card.title}
                    </h2>
                    <hr className="border-0 border-t border-[#09090b]/15 my-3.5" />
                    <p className="text-[12.5px] sm:text-[13px] leading-[1.48] text-[#09090b]/80 m-0">
                      {card.snippet}
                    </p>
                  </div>

                  <div
                    className="flex items-center justify-between text-[11px] text-[#09090b]/60 pt-3 w-full transition-opacity duration-200"
                    style={{ opacity: showBody ? 1 : 0 }}
                  >
                    <span>{card.footerLeft}</span>
                    <span>{card.footerRight}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Hero copy strictly below stage with 28px gap */}
        <div className="mt-[28px] relative z-20 flex flex-col items-center">
          <h1
            className="pp-serif text-[#09090b] m-0"
            style={{
              fontSize: "clamp(34px, 4.2vw, 54px)",
              letterSpacing: "-0.04em",
            }}
          >
            Papers that explain themselves.
          </h1>

          <p className="mt-3.5 text-[16px] sm:text-[17px] leading-[1.55] text-[#55555c] max-w-[44ch] mx-auto">
            Listen to Attention Is All You Need, one idea at a time. Tap any line or say samjha nahi when something feels dense.
          </p>

          <div className="mt-6" data-speak="Start with a paper, Attention Is All You Need">
            <DrawnCta
              label="Start with a paper"
              onClick={() => router.push("/read/")}
            />
          </div>

          {/* Instant Drop PDF / arXiv dropdown + Quick-Pick Bar */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              aria-expanded={dropOpen}
              data-speak="Drop a PDF or paste an arXiv link to turn any research paper into audio"
              onClick={toggleDrop}
              className={`px-3.5 py-1.5 rounded-full border-[1.5px] border-[#09090b] text-[12.5px] font-medium cursor-pointer transition-colors ${
                dropOpen
                  ? "bg-[#09090b] text-[#fdf9ef]"
                  : "bg-[#ffe083] text-[#09090b] hover:bg-[#09090b] hover:text-[#fdf9ef]"
              }`}
            >
              Drop PDF / arXiv {dropOpen ? "▴" : "▾"}
            </button>
            <Link
              href="/read/?paper=lora"
              data-speak="Open LoRA paper, ready to listen"
              className="px-3.5 py-1.5 rounded-full border-[1.5px] border-[#09090b] bg-[#fdf9ef] hover:bg-[#a9d6ff] text-[12.5px] font-medium text-[#09090b] no-underline transition-colors"
            >
              LoRA
            </Link>
            <Link
              href="/read/?paper=cot"
              data-speak="Open Chain of Thought paper, ready to listen"
              className="px-3.5 py-1.5 rounded-full border-[1.5px] border-[#09090b] bg-[#fdf9ef] hover:bg-[#ffb7d3] text-[12.5px] font-medium text-[#09090b] no-underline transition-colors"
            >
              Chain-of-Thought
            </Link>
            <Link
              href="/paper/"
              data-speak="Open 10-paper library and weekend drops"
              className="px-3.5 py-1.5 rounded-full border-[1.5px] border-[#09090b] bg-[#fdf9ef] hover:bg-[#d5ee84] text-[12.5px] font-medium text-[#09090b] no-underline transition-colors"
            >
              10-Paper Library →
            </Link>
          </div>

          {dropOpen && (
            <div
              role="region"
              aria-label="Drop PDF or arXiv link"
              className="mt-3.5 w-full max-w-[440px] rounded-[16px] border-[1.5px] border-[#09090b] bg-[#fdf9ef] p-4 text-left text-[#09090b]"
              style={{ boxShadow: "0 8px 0 #09090b" }}
            >
              {serverStatus === "offline" ? (
                <p className="m-0 text-[13px] leading-[1.55] text-[#09090b]">
                  Live PDF upload runs when connected to the local Python server (
                  <code className="font-mono text-[12px] px-1 py-0.5 rounded bg-white border border-[#09090b]/20">
                    python server.py
                  </code>
                  ). Meanwhile try <strong>LoRA</strong>, <strong>Chain-of-Thought</strong>, or{" "}
                  <strong>Attention</strong> above!
                </p>
              ) : ingesting ? (
                <div role="status" aria-live="polite" className="py-1 flex flex-col items-center">
                  <PaperPrismLoader
                    size={68}
                    label={stageLabel || "Downloading PDF…"}
                    sublabel={`Step ${stageIdx + 1} of ${INGEST_STAGES.length} · Preparing your paper`}
                  />
                  <div className="mt-4 w-full">
                    <div className="h-[7px] w-full rounded-full border-[1.5px] border-[#09090b] bg-white overflow-hidden">
                      <div
                        className="h-full bg-[#09090b] transition-all duration-300"
                        style={{
                          width: `${Math.round(((stageIdx + 1) / INGEST_STAGES.length) * 100)}%`,
                        }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#55555c] tabular-nums">
                      <span>{INGEST_STAGES[stageIdx]?.label || "Working…"}</span>
                      <span>
                        {stageIdx + 1} / {INGEST_STAGES.length}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleHomeIngest}>
                  <div
                    role="tablist"
                    aria-label="Paper source"
                    className="grid grid-cols-2 gap-1.5 p-1 rounded-[10px] border-[1.5px] border-[#09090b]/25 bg-white"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={dropTab === "arxiv"}
                      onClick={() => {
                        setDropTab("arxiv");
                        setDropError("");
                      }}
                      className={`py-1.5 px-2.5 rounded-[7px] text-[12px] font-medium border-0 cursor-pointer ${
                        dropTab === "arxiv"
                          ? "bg-[#09090b] text-[#fdf9ef]"
                          : "bg-transparent text-[#55555c]"
                      }`}
                    >
                      arXiv ID / link
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={dropTab === "pdf"}
                      onClick={() => {
                        setDropTab("pdf");
                        setDropError("");
                      }}
                      className={`py-1.5 px-2.5 rounded-[7px] text-[12px] font-medium border-0 cursor-pointer ${
                        dropTab === "pdf"
                          ? "bg-[#09090b] text-[#fdf9ef]"
                          : "bg-transparent text-[#55555c]"
                      }`}
                    >
                      Upload PDF
                    </button>
                  </div>

                  {dropTab === "arxiv" ? (
                    <div className="mt-3 flex items-center gap-2">
                      <input
                        type="text"
                        value={arxivInput}
                        onChange={(e) => setArxivInput(e.target.value)}
                        placeholder="2305.10601 or arxiv.org/abs/..."
                        aria-label="arXiv ID or link"
                        autoFocus
                        className="flex-1 min-w-0 px-3 py-2 rounded-[10px] border-[1.5px] border-[#09090b] bg-white text-[13px] text-[#09090b]"
                      />
                      <button
                        type="submit"
                        disabled={serverStatus === "checking"}
                        className="px-4 py-2 rounded-[10px] bg-[#09090b] text-[#fdf9ef] border-[1.5px] border-[#09090b] pp-serif text-[14px] cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        {serverStatus === "checking"
                          ? "…"
                          : dropError
                          ? "Try again"
                          : "Start narration"}
                      </button>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-col gap-2.5">
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        aria-label="Upload PDF file"
                        onChange={handleHomeFileChange}
                        className="w-full px-3 py-2 rounded-[10px] border-[1.5px] border-[#09090b] bg-white text-[12.5px] text-[#09090b] cursor-pointer"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11.5px] text-[#55555c] truncate">
                          {pdfFile
                            ? `${pdfFile.name} (${Math.max(1, Math.round(pdfFile.size / 1024))} KB)`
                            : "Any research paper PDF"}
                        </span>
                        <button
                          type="submit"
                          disabled={serverStatus === "checking" || !pdfFile}
                          className="px-4 py-1.5 rounded-[10px] bg-[#09090b] text-[#fdf9ef] border-[1.5px] border-[#09090b] pp-serif text-[14px] cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          {dropError ? "Try again" : "Start narration"}
                        </button>
                      </div>
                    </div>
                  )}

                  {dropError && (
                    <div
                      role="alert"
                      className="mt-3 p-3 rounded-[12px] border-[1.5px] border-[#09090b] bg-[#ffe083] text-[12.5px] leading-[1.5] text-[#09090b]"
                    >
                      <p className="m-0">{dropError}</p>
                      <div className="mt-2.5 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDropError("");
                            setArxivInput("");
                            setPdfFile(null);
                          }}
                          className="px-3 py-1 rounded-[8px] border-[1.5px] border-[#09090b] bg-[#fdf9ef] hover:bg-white text-[12px] font-medium text-[#09090b] cursor-pointer"
                        >
                          Try another
                        </button>
                        <button
                          type="submit"
                          disabled={serverStatus === "checking" || (dropTab === "pdf" && !pdfFile)}
                          className="px-3 py-1 rounded-[8px] border-[1.5px] border-[#09090b] bg-[#09090b] text-[#fdf9ef] text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Try again
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              )}
            </div>
          )}

          <p className="mt-3 text-[12px] text-[#55555c]/80 m-0">
            No sign-up. It starts reading while you wait.
          </p>
        </div>
      </main>
    </div>
  );
}
