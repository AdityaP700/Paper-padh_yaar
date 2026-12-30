"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { PaperPrismLoader } from "@/components/PaperPrismLoader";
import { RoughIcon, RoughIconName } from "@/components/RoughIcons";
import { formatTime, loadPaperBundle, readProgress } from "@/lib/audio";
import { getOriginalPdfUrl } from "@/lib/i18n";
import { playCardHover, playCardOpen, readSfxEnabled, writeSfxEnabled } from "@/lib/sound";

type LibraryPaper = {
  id: string;
  arxivId: string;
  paperKey: string;
  progressId: string;
  meta: string;
  title: string;
  peek: string;
  color: string;
  rotate: string;
  offsetTop: string;
  icon: RoughIconName;
  ready: boolean;
  prebuilt?: boolean;
  isLive?: boolean;
  totalIdeas: number;
  heardIdeas: number;
  savedSec: number;
  totalMin: number;
};

const INITIAL_PAPERS: LibraryPaper[] = [
  {
    id: "attention-story",
    arxivId: "1706.03762",
    paperKey: "story",
    progressId: "attention-story",
    meta: "ARXIV · 1706.03762",
    title: "Attention Is All You Need",
    peek: "Recurrence hata, attention laao.",
    color: "#d5ee84",
    rotate: "-2deg",
    offsetTop: "0px",
    icon: "ear",
    ready: true,
    prebuilt: true,
    totalIdeas: 8,
    heardIdeas: 0,
    savedSec: 0,
    totalMin: 6,
  },
  {
    id: "lora",
    arxivId: "2106.09685",
    paperKey: "lora",
    progressId: "lora",
    meta: "ARXIV · 2106.09685",
    title: "LoRA",
    peek: "Model freeze karo, chhota delta seekho.",
    color: "#a9d6ff",
    rotate: "1.2deg",
    offsetTop: "18px",
    icon: "pencil",
    ready: false,
    prebuilt: true,
    totalIdeas: 0,
    heardIdeas: 0,
    savedSec: 0,
    totalMin: 5,
  },
  {
    id: "cot",
    arxivId: "2201.11903",
    paperKey: "cot",
    progressId: "cot",
    meta: "ARXIV · 2201.11903",
    title: "Chain-of-Thought",
    peek: "Pehle steps likhwao, phir jawab.",
    color: "#ffb7d3",
    rotate: "-1deg",
    offsetTop: "-6px",
    icon: "chart",
    ready: false,
    prebuilt: true,
    totalIdeas: 0,
    heardIdeas: 0,
    savedSec: 0,
    totalMin: 5,
  },
  {
    id: "resnet",
    arxivId: "1512.03385",
    paperKey: "resnet",
    progressId: "resnet",
    meta: "ARXIV · 1512.03385",
    title: "Deep Residual Learning (ResNet)",
    peek: "Skip connections se 152 layers bhi train ho jaate hain.",
    color: "#a5e8c4",
    rotate: "1.4deg",
    offsetTop: "12px",
    icon: "book",
    ready: false,
    totalIdeas: 0,
    heardIdeas: 0,
    savedSec: 0,
    totalMin: 5,
  },
  {
    id: "rag",
    arxivId: "2005.11401",
    paperKey: "rag",
    progressId: "rag",
    meta: "ARXIV · 2005.11401",
    title: "Retrieval-Augmented Generation",
    peek: "Yaad mat rakho, live kitab khol ke jawab do.",
    color: "#cfbfff",
    rotate: "-1.5deg",
    offsetTop: "-4px",
    icon: "wave",
    ready: false,
    totalIdeas: 0,
    heardIdeas: 0,
    savedSec: 0,
    totalMin: 5,
  },
  {
    id: "bert",
    arxivId: "1810.04805",
    paperKey: "bert",
    progressId: "bert",
    meta: "ARXIV · 1810.04805",
    title: "BERT",
    peek: "Left aur right dono taraf dekh kar sentence samjho.",
    color: "#ffe083",
    rotate: "1deg",
    offsetTop: "16px",
    icon: "headphones",
    ready: false,
    totalIdeas: 0,
    heardIdeas: 0,
    savedSec: 0,
    totalMin: 5,
  },
  {
    id: "ddpm",
    arxivId: "2006.11239",
    paperKey: "ddpm",
    progressId: "ddpm",
    meta: "ARXIV · 2006.11239",
    title: "Denoising Diffusion (DDPM)",
    peek: "Noise hataate jao, nayi tasveer ban jaayegi.",
    color: "#d5ee84",
    rotate: "-1.2deg",
    offsetTop: "-2px",
    icon: "doc",
    ready: false,
    totalIdeas: 0,
    heardIdeas: 0,
    savedSec: 0,
    totalMin: 5,
  },
  {
    id: "dpo",
    arxivId: "2305.18290",
    paperKey: "dpo",
    progressId: "dpo",
    meta: "ARXIV · 2305.18290",
    title: "Direct Preference Optimization",
    peek: "Reward model chhodo, seedha human pasand seekho.",
    color: "#a9d6ff",
    rotate: "1.5deg",
    offsetTop: "14px",
    icon: "ear",
    ready: false,
    totalIdeas: 0,
    heardIdeas: 0,
    savedSec: 0,
    totalMin: 5,
  },
  {
    id: "flashattention",
    arxivId: "2205.14135",
    paperKey: "flashattention",
    progressId: "flashattention",
    meta: "ARXIV · 2205.14135",
    title: "FlashAttention",
    peek: "Exact attention, par GPU memory mein 4x tez.",
    color: "#ffb7d3",
    rotate: "-1.4deg",
    offsetTop: "-6px",
    icon: "wave",
    ready: false,
    totalIdeas: 0,
    heardIdeas: 0,
    savedSec: 0,
    totalMin: 5,
  },
  {
    id: "scaling-laws",
    arxivId: "2001.08361",
    paperKey: "scaling-laws",
    progressId: "scaling-laws",
    meta: "ARXIV · 2001.08361",
    title: "Scaling Laws for Neural LMs",
    peek: "Data, compute aur size — kitna badhaane pe kitna fayda.",
    color: "#a5e8c4",
    rotate: "1.1deg",
    offsetTop: "10px",
    icon: "chart",
    ready: false,
    totalIdeas: 0,
    heardIdeas: 0,
    savedSec: 0,
    totalMin: 5,
  },
];

const LIVE_COLORS = ["#ffe083", "#d5ee84", "#a9d6ff", "#ffb7d3", "#a5e8c4", "#cfbfff"];
const LIVE_ROTATIONS = ["1.4deg", "-1.6deg", "0.9deg", "-1.1deg"];
const LIVE_ICONS: RoughIconName[] = ["book", "wave", "ear", "pencil", "headphones", "doc"];

const CALM_INGEST_ERROR =
  "Couldn't finish analyzing this paper — try again or pick another paper.";

const STAGE_STEPS = [
  { key: "downloading", label: "Downloading PDF…" },
  { key: "parsing", label: "Sarvam Document AI parsing…" },
  { key: "chunking", label: "Chunking ideas…" },
  { key: "certainty", label: "Sarvam Prism rating claims…" },
  { key: "speaking", label: "Recording voice…" },
] as const;

function mapStageLabel(stage?: string, message?: string): { label: string; stepIndex: number } {
  const s = (stage || "").toLowerCase();
  if (s.includes("download") || s.includes("fetch") || s.includes("queue")) {
    return { label: message || "Downloading PDF…", stepIndex: 0 };
  }
  if (s.includes("pars") || s.includes("doc")) {
    return { label: message || "Sarvam Document AI parsing…", stepIndex: 1 };
  }
  if (s.includes("chunk") || s.includes("script") || s.includes("idea")) {
    return { label: message || "Chunking ideas…", stepIndex: 2 };
  }
  if (s.includes("prism") || s.includes("certain") || s.includes("claim") || s.includes("rate")) {
    return { label: message || "Sarvam Prism rating claims…", stepIndex: 3 };
  }
  if (s.includes("speak") || s.includes("tts") || s.includes("audio") || s.includes("voice") || s.includes("record")) {
    return { label: message || "Recording voice…", stepIndex: 4 };
  }
  return { label: message || "Downloading PDF…", stepIndex: 0 };
}

type ApiPaperItem = {
  id: string;
  title?: string;
  meta?: string;
  peek?: string;
  pieces?: number;
  pieces_count?: number;
  live?: boolean;
};

type TrendingPick = {
  arxiv_id: string;
  title: string;
  hook: string;
  tag: string;
  paper_key?: string;
  upvotes?: number;
};

const FALLBACK_TRENDING_PICKS: TrendingPick[] = [
  {
    arxiv_id: "2106.09685",
    title: "LoRA: Low-Rank Adaptation of Large Language Models",
    hook: "Poora model retrain mat karo — sirf chhote low-rank deltas seekho aur GPU memory bachaao.",
    tag: "Weekend Pick · Ready",
    paper_key: "lora",
  },
  {
    arxiv_id: "2201.11903",
    title: "Chain-of-Thought Prompting Elicits Reasoning in LLMs",
    hook: "Seedha answer mat maango — model ko pehle steps likhne do, math aur logic dono jump kar jaate hain.",
    tag: "Weekend Pick · Ready",
    paper_key: "cot",
  },
  {
    arxiv_id: "1706.03762",
    title: "Attention Is All You Need",
    hook: "Recurrence hata ke pure attention laaya — aur poori modern AI ki neev rakh di.",
    tag: "All-Time Classic · Ready",
    paper_key: "story",
  },
  {
    arxiv_id: "2501.12948",
    title: "DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via RL",
    hook: "Pure reinforcement learning se model khud sochna, rukna, aur apni galti sudhaarna seekh gaya.",
    tag: "Live Trending",
  },
  {
    arxiv_id: "2205.14135",
    title: "FlashAttention: Fast and Memory-Efficient Exact Attention",
    hook: "Exact attention, zero approximation — bas GPU SRAM ka smart use karke 4x tez.",
    tag: "Systems Favorite",
  },
];

function readWeekendSaved(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem("ppy:weekend_saved");
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeWeekendSaved(saved: Record<string, boolean>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("ppy:weekend_saved", JSON.stringify(saved));
  } catch {
    // ignore storage errors
  }
}

function extractArxivInput(raw: string): string | null {
  const s = raw.trim();
  const cleaned = s.toLowerCase().startsWith("arxiv:") ? s.slice(6).trim() : s;
  if (/^\d{4}\.\d{4,5}(v\d+)?$/.test(cleaned)) return cleaned;
  const m = cleaned.match(
    /^https?:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf)\/([^/?#]+?)(?:\.pdf)?(?:[?#].*)?$/i
  );
  if (m && /^\d{4}\.\d{4,5}(v\d+)?$/.test(m[1])) return m[1];
  return null;
}

export default function LibraryPage() {
  const router = useRouter();
  const [papers, setPapers] = useState<LibraryPaper[]>(INITIAL_PAPERS);
  const [filterMode, setFilterMode] = useState<"all" | "ready" | "arxiv">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState("");
  const [soundOn, setSoundOn] = useState(true);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Weekend Paper Drop state
  const [trendingPicks, setTrendingPicks] = useState<TrendingPick[]>(FALLBACK_TRENDING_PICKS);
  const [pickIdx, setPickIdx] = useState(0);
  const [syncingTrending, setSyncingTrending] = useState(false);
  const [syncedBanner, setSyncedBanner] = useState(false);
  const [savedWeekend, setSavedWeekend] = useState<Record<string, boolean>>({});
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Add-a-paper modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<"arxiv" | "pdf">("arxiv");
  const [modalHeading, setModalHeading] = useState("Naya paper daalo");
  const [serverStatus, setServerStatus] = useState<"checking" | "online" | "offline">("checking");
  const [arxivInput, setArxivInput] = useState("");
  const [pdfFile, setPdfFile] = useState<{ name: string; size: number; base64: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [jobStageLabel, setJobStageLabel] = useState("");
  const [jobStepIdx, setJobStepIdx] = useState(0);
  const [modalError, setModalError] = useState("");
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 2800);
  }, []);

  const startIngest = useCallback(
    async (payload: Record<string, string>) => {
      setModalError("");
      setSubmitting(true);
      setJobStageLabel("Downloading PDF…");
      setJobStepIdx(0);

      try {
        const res = await fetch("/api/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setSubmitting(false);
          setModalError(CALM_INGEST_ERROR);
          return;
        }

        const jobId = data.job_id || data.jobId || data.id;
        const initialPaperId = data.paper_id || data.paperId || "";

        if (data.status === "ready" && initialPaperId) {
          router.push(`/read/?paper=${encodeURIComponent(initialPaperId)}&live=1`);
          return;
        }

        if (!jobId) {
          setSubmitting(false);
          setModalError(CALM_INGEST_ERROR);
          return;
        }

        stopPolling();
        pollTimerRef.current = setInterval(async () => {
          try {
            const pollRes = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
              cache: "no-store",
            });
            if (!pollRes.ok) return;
            const job = await pollRes.json();
            const mapped = mapStageLabel(job.stage || job.status, job.message);
            setJobStageLabel(mapped.label);
            setJobStepIdx(mapped.stepIndex);

            if (job.status === "ready" || job.status === "done") {
              stopPolling();
              const targetPaperId = job.paper_id || job.paperId || initialPaperId;
              if (targetPaperId) {
                router.push(`/read/?paper=${encodeURIComponent(targetPaperId)}&live=1`);
              } else {
                setSubmitting(false);
                setModalOpen(false);
                showToast("Paper ready!");
              }
            } else if (job.status === "error" || job.status === "failed") {
              stopPolling();
              setSubmitting(false);
              setModalError(CALM_INGEST_ERROR);
            }
          } catch {
            // Transient poll hiccup — keep waiting
          }
        }, 2000);
      } catch {
        setSubmitting(false);
        setServerStatus("offline");
        setModalError(
          "Live PDF upload runs when connected to the local Python server (python server.py)."
        );
      }
    },
    [router, stopPolling, showToast]
  );

  useEffect(() => {
    setSoundOn(readSfxEnabled());
    setSavedWeekend(readWeekendSaved());
    let alive = true;

    // Fetch Weekend Paper Drop picks (fallback array stays active if static-only / offline)
    fetch("/api/trending", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!alive || !data || !Array.isArray(data.picks) || data.picks.length === 0) return;
        setTrendingPicks(data.picks);
      })
      .catch(() => {
        // Keep built-in static fallback picks
      });

    async function hydrateLibrary() {
      // 1. Hydrate pre-built static papers (story, lora, cot) in parallel
      const basePapers = await Promise.all(
        INITIAL_PAPERS.map(async (item) => {
          if (!item.prebuilt) return item;
          try {
            const b = await loadPaperBundle(item.paperKey, false);
            const count = b.paper.pieces.length;
            const prog = readProgress(b.paper.id);
            const clamped = Math.max(0, Math.min(count, prog.i || 0));
            const secs = b.paper.pieces.reduce(
              (s, p) => s + (p.audio ? b.peaks.durations[p.audio] || 0 : 0),
              0
            );
            return {
              ...item,
              progressId: b.paper.id,
              title: b.paper.title || item.title,
              ready: count > 0,
              totalIdeas: count,
              heardIdeas: clamped,
              savedSec: prog.t || 0,
              totalMin:
                secs > 0
                  ? Math.max(1, Math.round(secs / 60))
                  : Math.max(1, Math.round(count * 0.75)),
            };
          } catch {
            if (item.paperKey === "story") {
              const prog = readProgress(item.progressId);
              return {
                ...item,
                heardIdeas: Math.max(0, prog.i || 0),
                savedSec: prog.t || 0,
              };
            }
            return { ...item, ready: false };
          }
        })
      );

      if (!alive) return;

      // 2. Optionally fetch /api/papers for live-generated papers (gracefully ignore if static-only)
      let merged = [...basePapers];
      let extraLiveCards: LibraryPaper[] = [];
      try {
        const res = await fetch("/api/papers", { cache: "no-store" });
        if (res.ok) {
          const raw = await res.json();
          const list: ApiPaperItem[] = Array.isArray(raw)
            ? raw
            : Array.isArray(raw?.papers)
            ? raw.papers
            : [];

          const matchedEntryIds = new Set<string>();

          // Match live server papers against curated 10-paper cards
          merged = await Promise.all(
            merged.map(async (card) => {
              const slug = `arxiv-${card.arxivId.replace(".", "-")}`;
              const match = list.find(
                (entry) =>
                  entry &&
                  entry.id &&
                  (entry.id === slug || entry.id === card.paperKey || entry.id === card.id)
              );
              if (!match) return card;
              matchedEntryIds.add(match.id);
              // Keep already-ready prebuilt cards as-is unless live is newer/only source
              if (card.ready && card.prebuilt) return card;

              const isLive = match.live !== false;
              let totalIdeas = match.pieces_count ?? match.pieces ?? 0;
              let title = match.title || card.title;
              let heardIdeas = 0;
              let savedSec = 0;
              let totalMin = card.totalMin;
              let progressId = match.id;
              let ready = totalIdeas > 0;

              try {
                const b = await loadPaperBundle(match.id, isLive);
                totalIdeas = b.paper.pieces.length;
                title = b.paper.title || title;
                progressId = b.paper.id || match.id;
                const prog = readProgress(progressId);
                heardIdeas = Math.max(0, Math.min(totalIdeas, prog.i || 0));
                savedSec = prog.t || 0;
                const secs = b.paper.pieces.reduce(
                  (s, p) => s + (p.audio ? b.peaks.durations[p.audio] || 0 : 0),
                  0
                );
                totalMin =
                  secs > 0
                    ? Math.max(1, Math.round(secs / 60))
                    : Math.max(1, Math.round(totalIdeas * 0.75));
                ready = totalIdeas > 0;
              } catch {
                const prog = readProgress(match.id);
                heardIdeas = Math.max(0, prog.i || 0);
                savedSec = prog.t || 0;
              }

              return {
                ...card,
                paperKey: match.id,
                progressId,
                title,
                ready,
                isLive,
                totalIdeas,
                heardIdeas,
                savedSec,
                totalMin,
              };
            })
          );

          // Append any additional user-uploaded / custom arXiv papers not in the curated 10
          const extra = list.filter(
            (entry) =>
              entry &&
              entry.id &&
              !matchedEntryIds.has(entry.id) &&
              entry.id !== "attention-story" &&
              entry.id !== "story"
          );

          extraLiveCards = await Promise.all(
            extra.map(async (entry, i) => {
              const isLive = entry.live !== false;
              let totalIdeas = entry.pieces_count ?? entry.pieces ?? 0;
              let title = entry.title || entry.id;
              let heardIdeas = 0;
              let savedSec = 0;
              let totalMin = 5;
              let progressId = entry.id;
              let ready = totalIdeas > 0;

              try {
                const b = await loadPaperBundle(entry.id, isLive);
                totalIdeas = b.paper.pieces.length;
                title = b.paper.title || title;
                progressId = b.paper.id || entry.id;
                const prog = readProgress(progressId);
                heardIdeas = Math.max(0, Math.min(totalIdeas, prog.i || 0));
                savedSec = prog.t || 0;
                const secs = b.paper.pieces.reduce(
                  (s, p) => s + (p.audio ? b.peaks.durations[p.audio] || 0 : 0),
                  0
                );
                totalMin =
                  secs > 0
                    ? Math.max(1, Math.round(secs / 60))
                    : Math.max(1, Math.round(totalIdeas * 0.75));
                ready = totalIdeas > 0;
              } catch {
                const prog = readProgress(entry.id);
                heardIdeas = Math.max(0, prog.i || 0);
                savedSec = prog.t || 0;
              }

              return {
                id: `live-${entry.id}`,
                arxivId: "",
                paperKey: entry.id,
                progressId,
                meta: entry.meta || "LIVE · UPLOADED",
                title,
                peek: entry.peek || "Tumhara uploaded paper, seedha audio mein.",
                color: LIVE_COLORS[i % LIVE_COLORS.length],
                rotate: LIVE_ROTATIONS[i % LIVE_ROTATIONS.length],
                offsetTop: i % 2 === 0 ? "12px" : "-4px",
                icon: LIVE_ICONS[i % LIVE_ICONS.length],
                ready,
                isLive,
                totalIdeas,
                heardIdeas,
                savedSec,
                totalMin,
              };
            })
          );
        }
      } catch {
        // Static-only host or server offline — ignore gracefully
      }

      if (alive) {
        setPapers([...merged, ...extraLiveCards]);
      }
    }

    hydrateLibrary();

    return () => {
      alive = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      stopPolling();
    };
  }, [stopPolling]);

  // Escape closes modal
  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        stopPolling();
        setModalOpen(false);
        setSubmitting(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen, stopPolling]);

  const toggleSound = () => {
    setSoundOn((prev) => {
      const next = !prev;
      writeSfxEnabled(next);
      if (next) playCardHover(1, true);
      return next;
    });
  };

  const openAddModal = useCallback(
    (prefill?: { arxivId: string; title: string; autoStart?: boolean }) => {
      playCardOpen(soundOn);
      setModalOpen(true);
      setModalTab("arxiv");
      setModalHeading(prefill ? prefill.title : "Naya paper daalo");
      setArxivInput(prefill ? prefill.arxivId : "");
      setPdfFile(null);
      setModalError("");
      setSubmitting(false);
      setJobStageLabel("");
      setJobStepIdx(0);
      setServerStatus("checking");

      fetch("/api/health", { cache: "no-store" })
        .then((res) => {
          if (!res.ok) throw new Error("offline");
          setServerStatus("online");
          if (prefill?.autoStart && prefill.arxivId) {
            startIngest({ arxiv: prefill.arxivId });
          }
        })
        .catch(() => {
          setServerStatus("offline");
        });
    },
    [soundOn, startIngest]
  );

  const openReadyPaper = useCallback(
    (item: LibraryPaper) => {
      playCardOpen(soundOn);
      const prog = readProgress(item.progressId);
      const saved = Math.max(0, prog.i || 0);
      const qs = new URLSearchParams();
      qs.set("paper", item.paperKey);
      if (item.isLive) qs.set("live", "1");
      if (saved > 0) qs.set("i", String(saved));
      router.push(`/read/?${qs.toString()}`);
    },
    [router, soundOn]
  );

  const handleCardClick = (item: LibraryPaper) => {
    if (!item.ready) {
      if (item.arxivId) {
        openAddModal({ arxivId: item.arxivId, title: item.title, autoStart: true });
      } else {
        playCardHover(0, soundOn);
        showToast("Ye paper jald aa raha hai");
      }
      return;
    }
    openReadyPaper(item);
  };

  const closeAddModal = () => {
    stopPolling();
    setModalOpen(false);
    setSubmitting(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setModalError("");
    const file = e.target.files?.[0];
    if (!file) {
      setPdfFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setModalError("Please pick a .pdf file.");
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
      setModalError("Could not read that PDF file.");
      setPdfFile(null);
    };
    reader.readAsDataURL(file);
  };

  const handleIngestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || serverStatus !== "online") return;

    if (modalTab === "arxiv") {
      const trimmed = arxivInput.trim();
      if (!trimmed) {
        setModalError("Paste an arXiv link or ID (e.g. 2305.10601).");
        return;
      }
      await startIngest({ arxiv: trimmed });
    } else {
      if (!pdfFile) {
        setModalError("Choose a local .pdf file first.");
        return;
      }
      await startIngest({ filename: pdfFile.name, pdf_base64: pdfFile.base64 });
    }
  };

  const handleSyncTrending = useCallback(async () => {
    if (syncingTrending) return;
    setSyncingTrending(true);
    setSyncedBanner(false);
    try {
      const res = await fetch("/api/trending?refresh=1", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.picks) && data.picks.length > 0) {
          setTrendingPicks(data.picks);
          setPickIdx(0);
        }
      }
    } catch {
      // Static-only host — keep fallback picks cleanly
    } finally {
      setSyncingTrending(false);
      setSyncedBanner(true);
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(() => setSyncedBanner(false), 2200);
    }
  }, [syncingTrending]);

  const toggleWeekendBookmark = useCallback((arxivId: string) => {
    setSavedWeekend((prev) => {
      const next = { ...prev, [arxivId]: !prev[arxivId] };
      writeWeekendSaved(next);
      return next;
    });
  }, []);

  const readyPapers = papers.filter((p) => p.ready);
  const readyCount = readyPapers.length;
  const arxivOnlyCount = papers.length - readyCount;
  const continuePaper =
    readyPapers.find((p) => (p.heardIdeas > 0 || p.savedSec > 0) && p.heardIdeas < p.totalIdeas) ||
    readyPapers.find((p) => p.heardIdeas > 0 || p.savedSec > 0) ||
    null;

  const activePick = trendingPicks[pickIdx % trendingPicks.length] || FALLBACK_TRENDING_PICKS[0];
  const matchedPickPaper = papers.find(
    (p) =>
      p.ready &&
      (p.arxivId === activePick.arxiv_id ||
        (activePick.paper_key && p.paperKey === activePick.paper_key) ||
        p.paperKey === `arxiv-${activePick.arxiv_id.replace(".", "-")}`)
  );
  const isPickBookmarked = Boolean(savedWeekend[activePick.arxiv_id]);

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const detectedArxiv = extractArxivInput(searchQuery);
  const visiblePapers = papers.filter((item) => {
    if (filterMode === "ready" && !item.ready) return false;
    if (filterMode === "arxiv" && item.ready) return false;
    if (!trimmedQuery) return true;
    return (
      item.title.toLowerCase().includes(trimmedQuery) ||
      item.peek.toLowerCase().includes(trimmedQuery) ||
      item.meta.toLowerCase().includes(trimmedQuery) ||
      item.arxivId.toLowerCase().includes(trimmedQuery) ||
      item.id.toLowerCase().includes(trimmedQuery)
    );
  });

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && detectedArxiv) {
      e.preventDefault();
      openAddModal({
        arxivId: detectedArxiv,
        title: `arXiv · ${detectedArxiv}`,
        autoStart: true,
      });
    }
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

      <main className="flex-1 w-full max-w-[1120px] mx-auto px-5 sm:px-8 pt-10 sm:pt-14 pb-16">
        <h1
          className="pp-serif text-[#09090b] m-0"
          style={{ fontSize: "clamp(34px, 4vw, 48px)", letterSpacing: "-0.03em" }}
        >
          All ideas
        </h1>
        <p className="mt-2.5 text-[15px] text-[#55555c] m-0">
          {readyCount} ready · {papers.length} papers in library · drop any PDF or arXiv link
        </p>

        {/* Weekend Paper Drop · You should check this out */}
        <section
          aria-label="Weekend Paper Drop"
          className="mt-6 rounded-[18px] border-[1.5px] border-[#09090b] bg-[#ffe083] p-5 text-[#09090b]"
          style={{ boxShadow: "0 10px 22px rgba(9, 9, 11, 0.10)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="m-0 text-[9px] uppercase tracking-[0.11em] font-semibold text-[#09090b]/80">
              WEEKEND DROP · YOU SHOULD CHECK THIS OUT
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full border border-[#09090b]/35 bg-[#fdf9ef]/70 text-[11px] font-medium text-[#09090b]">
                Next drop: Sun 9 AM
              </span>
              <button
                type="button"
                onClick={handleSyncTrending}
                disabled={syncingTrending}
                className="px-2.5 py-0.5 rounded-full border-[1.5px] border-[#09090b] bg-[#09090b] text-[#fdf9ef] text-[11px] font-medium cursor-pointer disabled:opacity-60"
              >
                {syncingTrending ? "Syncing…" : syncedBanner ? "Synced!" : "Sync latest"}
              </button>
            </div>
          </div>

          <div className="mt-3">
            <p className="pp-meta m-0 text-[#09090b]/75">
              arXiv · {activePick.arxiv_id} · {activePick.tag}
              {typeof activePick.upvotes === "number" && activePick.upvotes > 0
                ? ` · ${activePick.upvotes} ▲`
                : ""}
            </p>
            <h2 className="pp-serif text-[24px] leading-[1.12] text-[#09090b] mt-1.5 mb-0">
              {activePick.title}
            </h2>
            <p className="mt-2 mb-0 text-[14px] leading-[1.5] text-[#09090b]/85 max-w-[68ch]">
              {activePick.hook}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            {matchedPickPaper ? (
              <button
                type="button"
                onClick={() => openReadyPaper(matchedPickPaper)}
                className="px-4 py-2 rounded-[10px] bg-[#09090b] text-[#fdf9ef] pp-serif text-[15px] border-[1.5px] border-[#09090b] cursor-pointer"
              >
                Listen now
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  openAddModal({
                    arxivId: activePick.arxiv_id,
                    title: activePick.title,
                    autoStart: true,
                  })
                }
                className="px-4 py-2 rounded-[10px] bg-[#09090b] text-[#fdf9ef] pp-serif text-[15px] border-[1.5px] border-[#09090b] cursor-pointer"
              >
                Generate 5-min audio
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                playCardHover(pickIdx + 1, soundOn);
                setPickIdx((prev) => (prev + 1) % trendingPicks.length);
              }}
              className="px-4 py-2 rounded-[10px] bg-transparent text-[#09090b] text-[13px] font-medium border-[1.5px] border-[#09090b] hover:bg-[#09090b]/8 cursor-pointer transition-colors"
            >
              Next pick →
            </button>

            <button
              type="button"
              aria-pressed={isPickBookmarked}
              onClick={() => toggleWeekendBookmark(activePick.arxiv_id)}
              className={`px-3.5 py-2 rounded-[10px] text-[13px] font-medium border-[1.5px] border-[#09090b] cursor-pointer transition-colors ${
                isPickBookmarked
                  ? "bg-[#fdf9ef] text-[#09090b]"
                  : "bg-transparent text-[#09090b] hover:bg-[#fdf9ef]/60"
              }`}
            >
              {isPickBookmarked ? "Saved for weekend ✓" : "Bookmark"}
            </button>

            <span className="ml-auto text-[11px] text-[#09090b]/65 tabular-nums">
              {(pickIdx % trendingPicks.length) + 1} / {trendingPicks.length}
            </span>
          </div>
        </section>

        {/* Compact cream-and-ink filter pills + instant search / arXiv quick-ingest */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Filter papers" className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "all", label: `All (${papers.length})` },
                { key: "ready", label: `Ready (${readyCount})` },
                { key: "arxiv", label: `1-click arXiv (${arxivOnlyCount})` },
              ] as const
            ).map((pill) => {
              const active = filterMode === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilterMode(pill.key)}
                  className={`px-3.5 py-1.5 rounded-full border-[1.5px] border-[#09090b] text-[12px] font-medium cursor-pointer transition-colors ${
                    active
                      ? "bg-[#09090b] text-[#fdf9ef]"
                      : "bg-transparent text-[#09090b] hover:bg-[#09090b]/8"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 flex-1 min-w-[240px] max-w-[400px]">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              aria-label="Search papers or paste arXiv ID"
              placeholder="Search papers or paste arXiv ID (e.g. 2106.09685)..."
              className="w-full px-3.5 py-2 rounded-[10px] border-[1.5px] border-[#09090b] bg-[#fdf9ef] text-[13px] text-[#09090b] placeholder:text-[#55555c]/70"
            />
            {detectedArxiv && (
              <button
                type="button"
                onClick={() =>
                  openAddModal({
                    arxivId: detectedArxiv,
                    title: `arXiv · ${detectedArxiv}`,
                    autoStart: true,
                  })
                }
                className="px-3 py-2 rounded-[10px] bg-[#09090b] text-[#fdf9ef] border-[1.5px] border-[#09090b] text-[12px] font-medium cursor-pointer shrink-0"
              >
                Ingest
              </button>
            )}
          </div>
        </div>

        {/* Continue listening bar */}
        {continuePaper && (
          <div
            aria-label="Continue listening"
            className="mt-6 px-4 py-3 rounded-[14px] border-[1.5px] border-[#09090b] bg-white flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                aria-hidden="true"
                className="w-8 h-8 rounded-full border-[1.5px] border-[#09090b] inline-flex items-center justify-center shrink-0"
                style={{ backgroundColor: continuePaper.color }}
              >
                <RoughIcon name={continuePaper.icon} size={16} />
              </span>
              <div className="min-w-0">
                <p className="pp-meta m-0 text-[10px]">CONTINUE LISTENING</p>
                <p className="m-0 text-[14px] font-semibold text-[#09090b] truncate">
                  {continuePaper.title}{" "}
                  <span className="font-normal text-[#55555c] tabular-nums">
                    · Idea {Math.min(continuePaper.totalIdeas, continuePaper.heardIdeas + 1)} / {continuePaper.totalIdeas}
                    {continuePaper.savedSec > 2 ? ` · ${formatTime(continuePaper.savedSec)}` : ""}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openReadyPaper(continuePaper)}
              className="px-4 py-1.5 rounded-[10px] bg-[#09090b] text-[#fdf9ef] pp-serif text-[14px] border-[1.5px] border-[#09090b] cursor-pointer shrink-0"
            >
              Resume
            </button>
          </div>
        )}

        <section className="pp-library-grid" aria-label="Paper library">
          {visiblePapers.map((item, idx) => {
            const progressRatio =
              item.totalIdeas > 0 ? Math.min(1, item.heardIdeas / item.totalIdeas) : 0;
            const pdfUrl = getOriginalPdfUrl(
              item.arxivId || item.paperKey || item.id,
              item.meta
            );
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onMouseEnter={() => playCardHover(idx, soundOn)}
                onClick={() => handleCardClick(item)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleCardClick(item);
                  }
                }}
                className="pp-card pp-lib-card pp-card-in text-left"
                style={
                  {
                    backgroundColor: item.color,
                    marginTop: item.offsetTop,
                    "--rest-transform": `rotate(${item.rotate})`,
                    "--i": idx,
                  } as React.CSSProperties
                }
              >
                <RoughIcon name={item.icon} className="pp-card-icon" />

                <div>
                  <p className="pp-meta m-0">{item.meta}</p>
                  <h2 className="pp-serif pp-card-title text-[23px] leading-[1.08] text-[#09090b] mt-2 mb-0">
                    {item.title}
                  </h2>
                  <p className="mt-3.5 text-[13px] leading-[1.45] text-[#09090b]/75 m-0">
                    {item.peek}
                  </p>
                </div>

                <div className="pt-4 w-full">
                  {item.ready ? (
                    <>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#09090b]/80 mb-2.5">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className="w-[6px] h-[6px] rounded-full bg-[#09090b] inline-block shrink-0"
                          />
                          <span>Ready</span>
                        </span>
                        {pdfUrl && (
                          <a
                            href={pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                            className="text-[11px] font-semibold text-[#09090b] underline underline-offset-2 hover:opacity-70 shrink-0"
                          >
                            Original PDF ↗
                          </a>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#09090b]/65 mb-2 tabular-nums">
                        <span>{item.heardIdeas} / {item.totalIdeas} ideas</span>
                        <span>{item.heardIdeas >= item.totalIdeas ? "done" : `${item.totalMin} min`}</span>
                      </div>
                      <div className="h-[3px] w-full rounded-full bg-[#09090b]/15 overflow-hidden">
                        <div
                          className="h-full bg-[#09090b] rounded-full"
                          style={{ width: `${Math.round(progressRatio * 100)}%` }}
                        />
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#09090b]/75">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="w-[6px] h-[6px] rounded-full border-[1.5px] border-[#09090b] bg-transparent inline-block shrink-0"
                        />
                        <span>1-click audio</span>
                      </span>
                      {pdfUrl && (
                        <a
                          href={pdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                          className="text-[11px] font-semibold text-[#09090b] underline underline-offset-2 hover:opacity-70 shrink-0"
                        >
                          Original PDF ↗
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Dashed "+ Naya paper daalo" tile */}
          <button
            type="button"
            onClick={() => openAddModal()}
            className="pp-lib-dashed pp-card-in"
            style={
              {
                marginTop: "10px",
                "--rest-transform": "rotate(2deg)",
                "--i": visiblePapers.length,
              } as React.CSSProperties
            }
          >
            <span className="w-10 h-10 rounded-full bg-[#09090b] text-[#fdf9ef] inline-flex items-center justify-center text-[22px] leading-none">
              +
            </span>
            <span className="text-[13px] text-[#55555c] font-medium">
              Naya paper daalo
            </span>
          </button>
        </section>

        {toast && (
          <div role="status" aria-live="polite" className="pp-toast">
            {toast}
          </div>
        )}
      </main>

      {/* Add a paper modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090b]/45 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAddModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-paper-title"
            className="w-full max-w-[460px] bg-[#fdf9ef] border-[1.5px] border-[#09090b] rounded-[16px] p-6 text-[#09090b]"
            style={{ boxShadow: "0 18px 40px rgba(9, 9, 11, 0.18)" }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="pp-meta m-0">LIVE INGEST</p>
                <h2 id="add-paper-title" className="pp-serif text-[26px] leading-[1.1] mt-1 mb-0">
                  {modalHeading}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeAddModal}
                aria-label="Close modal"
                className="w-8 h-8 rounded-full border-[1.5px] border-[#09090b]/25 bg-transparent text-[#09090b] hover:border-[#09090b] cursor-pointer inline-flex items-center justify-center text-[18px] leading-none shrink-0"
              >
                ×
              </button>
            </div>

            {serverStatus === "offline" ? (
              <div className="mt-5 p-4 rounded-[12px] border-[1.5px] border-[#09090b]/25 bg-white text-[14px] leading-[1.55] text-[#09090b]">
                Live PDF upload runs when connected to the local Python server (
                <code className="font-mono text-[13px] px-1.5 py-0.5 rounded bg-[#fdf9ef] border border-[#09090b]/15">
                  python server.py
                </code>
                ).
              </div>
            ) : submitting ? (
              <div className="mt-5 py-2 flex flex-col items-center" role="status" aria-live="polite">
                <PaperPrismLoader
                  size={80}
                  label={jobStageLabel || "Downloading PDF…"}
                  sublabel={`Step ${jobStepIdx + 1} of ${STAGE_STEPS.length} · Turning this paper into warm audio chapters`}
                />
                <div className="mt-5 w-full">
                  <div className="h-[8px] w-full rounded-full border-[1.5px] border-[#09090b] bg-white overflow-hidden">
                    <div
                      className="h-full bg-[#09090b] transition-all duration-300"
                      style={{
                        width: `${Math.round(((jobStepIdx + 1) / STAGE_STEPS.length) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#55555c] tabular-nums">
                    <span>{STAGE_STEPS[jobStepIdx]?.label || "Working…"}</span>
                    <span>
                      {jobStepIdx + 1} / {STAGE_STEPS.length}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleIngestSubmit} className="mt-5">
                <div
                  role="tablist"
                  aria-label="Paper source"
                  className="grid grid-cols-2 gap-2 p-1 rounded-[12px] border-[1.5px] border-[#09090b]/20 bg-white"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={modalTab === "arxiv"}
                    onClick={() => {
                      setModalTab("arxiv");
                      setModalError("");
                    }}
                    className={`py-2 px-3 rounded-[8px] text-[13px] font-medium border-0 cursor-pointer transition-colors ${
                      modalTab === "arxiv"
                        ? "bg-[#09090b] text-[#fdf9ef]"
                        : "bg-transparent text-[#55555c] hover:text-[#09090b]"
                    }`}
                  >
                    arXiv link / ID
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={modalTab === "pdf"}
                    onClick={() => {
                      setModalTab("pdf");
                      setModalError("");
                    }}
                    className={`py-2 px-3 rounded-[8px] text-[13px] font-medium border-0 cursor-pointer transition-colors ${
                      modalTab === "pdf"
                        ? "bg-[#09090b] text-[#fdf9ef]"
                        : "bg-transparent text-[#55555c] hover:text-[#09090b]"
                    }`}
                  >
                    Local PDF
                  </button>
                </div>

                {modalTab === "arxiv" ? (
                  <div className="mt-4">
                    <label htmlFor="arxiv-input" className="block text-[13px] font-medium text-[#09090b] mb-1.5">
                      arXiv link or paper ID
                    </label>
                    <input
                      id="arxiv-input"
                      type="text"
                      value={arxivInput}
                      onChange={(e) => setArxivInput(e.target.value)}
                      placeholder="2305.10601 or https://arxiv.org/abs/2305.10601"
                      className="w-full px-3.5 py-2.5 rounded-[10px] border-[1.5px] border-[#09090b] bg-white text-[14px] text-[#09090b] placeholder:text-[#55555c]/60"
                      autoFocus
                    />
                  </div>
                ) : (
                  <div className="mt-4">
                    <label htmlFor="pdf-file-input" className="block text-[13px] font-medium text-[#09090b] mb-1.5">
                      Choose a PDF from your device
                    </label>
                    <input
                      id="pdf-file-input"
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={handleFileChange}
                      className="w-full px-3 py-2.5 rounded-[10px] border-[1.5px] border-[#09090b] bg-white text-[13px] text-[#09090b] cursor-pointer"
                    />
                    {pdfFile && (
                      <p className="mt-2 text-[12px] text-[#55555c] m-0">
                        Selected: <strong className="text-[#09090b]">{pdfFile.name}</strong> (
                        {Math.max(1, Math.round(pdfFile.size / 1024))} KB)
                      </p>
                    )}
                  </div>
                )}

                {modalError && (
                  <div
                    role="alert"
                    className="mt-4 p-3.5 rounded-[12px] border-[1.5px] border-[#09090b] bg-[#ffe083] text-[13px] leading-[1.5] text-[#09090b]"
                  >
                    {modalError}
                  </div>
                )}

                <div className="mt-5 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={closeAddModal}
                    className="px-4 py-2 rounded-[10px] border-[1.5px] border-[#09090b] bg-[#fdf9ef] hover:bg-white text-[#09090b] text-[13px] font-medium cursor-pointer transition-colors"
                  >
                    {modalError ? "Try another" : "Cancel"}
                  </button>
                  <button
                    type="submit"
                    disabled={serverStatus === "checking"}
                    className="px-5 py-2 rounded-[10px] border-[1.5px] border-[#09090b] bg-[#09090b] text-[#fdf9ef] pp-serif text-[15px] cursor-pointer disabled:opacity-50"
                  >
                    {serverStatus === "checking"
                      ? "Checking…"
                      : modalError
                      ? "Try again"
                      : "Start narration"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
