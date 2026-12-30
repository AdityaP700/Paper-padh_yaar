"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { CertaintyData } from "@/lib/audio";

export type ConceptFlashcardProps = {
  open: boolean;
  onClose: () => void;
  paperId: string;
  paperTitle: string;
  pieceId: string;
  section: string;
  text: string;
  certainty?: CertaintyData;
};

type SceneId = "attention" | "multihead" | "lora" | "cot" | "bleu" | "evidence";

type SceneStep = {
  kicker: string;
  title: string;
  caption: string;
};

type SceneSpec = {
  id: SceneId;
  badge: string;
  heading: string;
  steps: [SceneStep, SceneStep, SceneStep];
};

function firstSentence(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "Core insight from this chapter.";
  const match = clean.match(/[^.!?।]+[.!?।]/);
  const picked = match ? match[0].trim() : clean;
  return picked.length > 155 ? `${picked.slice(0, 152)}…` : picked;
}

function takeawaySentence(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "Listen closely to how the authors connect this claim to evidence.";
  const parts = clean.match(/[^.!?।]+[.!?।]?/g) || [clean];
  const candidate = (parts[parts.length - 1] || parts[0] || clean).trim();
  return candidate.length > 175 ? `${candidate.slice(0, 172)}…` : candidate;
}

function pickSceneId(
  paperId: string,
  paperTitle: string,
  pieceId: string,
  section: string,
  text: string
): SceneId {
  const pid = pieceId.toLowerCase();
  const paperSig = `${paperId} ${paperTitle}`.toLowerCase();
  const body = `${section} ${text}`.toLowerCase();

  if (
    pid === "s4" ||
    /\b(scaled dot|dot[- ]product|softmax|query|key|equation)\b/.test(body)
  ) {
    return "attention";
  }
  if (pid === "s5" || /\b(multi[- ]?head|heads|parallel heads)\b/.test(body)) {
    return "multihead";
  }
  if (pid === "s7" || /\b(bleu|benchmark|score|table|flops)\b/.test(body)) {
    return "bleu";
  }
  if (
    paperSig.includes("lora") ||
    /\b(lora|low[- ]rank|adapter|parameters)\b/.test(`${paperSig} ${body}`)
  ) {
    return "lora";
  }
  if (
    paperSig.includes("cot") ||
    /\b(cot|chain[- ]of[- ]thought|reasoning|step[- ]by[- ]step)\b/.test(`${paperSig} ${body}`)
  ) {
    return "cot";
  }
  return "evidence";
}

function buildSceneSpec(
  sceneId: SceneId,
  section: string,
  text: string,
  certainty?: CertaintyData
): SceneSpec {
  switch (sceneId) {
    case "attention":
      return {
        id: "attention",
        badge: "VISUAL FORMULA · ATTENTION",
        heading: "Scaled Dot-Product Attention",
        steps: [
          {
            kicker: "STEP 1 · MATCH",
            title: "Q · Kᵀ scores every word pair",
            caption:
              "Each Query vector checks every Key vector at once — high dot products mean strong relevance.",
          },
          {
            kicker: "STEP 2 · SCALE",
            title: "Divide by √d_k to keep gradients alive",
            caption:
              "Large dimensions blow up dot products into extreme zones; dividing by √d_k dials scores back into a safe range.",
          },
          {
            kicker: "STEP 3 · MIX",
            title: "Softmax × V blends the right values",
            caption:
              "Softmax turns scores into clean weights summing to 1.0, then mixes the Value vectors accordingly.",
          },
        ],
      };
    case "multihead":
      return {
        id: "multihead",
        badge: "VISUAL ARCHITECTURE · PARALLELISM",
        heading: "Multi-Head Attention",
        steps: [
          {
            kicker: "STEP 1 · SPLIT",
            title: "One sentence fans into 8 parallel heads",
            caption:
              "Instead of one single spotlight, the model projects the sentence into 8 smaller subspaces simultaneously.",
          },
          {
            kicker: "STEP 2 · SPOTLIGHT",
            title: "Each head tracks a distinct relationship",
            caption:
              "Head 1 watches grammar, Head 2 links pronouns to nouns, and Head 3 captures broader meaning — all at once.",
          },
          {
            kicker: "STEP 3 · MERGE",
            title: "Concatenate & project back to one vector",
            caption:
              "All 8 views are stitched side-by-side and projected by Wᵒ into a single rich representation.",
          },
        ],
      };
    case "lora":
      return {
        id: "lora",
        badge: "VISUAL FORMULA · EFFICIENCY",
        heading: "LoRA Low-Rank Adaptation (W + B·A)",
        steps: [
          {
            kicker: "STEP 1 · FREEZE",
            title: "Keep huge pretrained W locked (175B)",
            caption:
              "The massive pretrained weight matrix stays frozen on disk — no full-model gradients stored in VRAM.",
          },
          {
            kicker: "STEP 2 · BOTTLENECK",
            title: "Train tiny rank-r adapters B × A",
            caption:
              "Two skinny matrices pass through rank r, cutting trainable parameters by up to 10,000×.",
          },
          {
            kicker: "STEP 3 · MERGE",
            title: "Fold W + B·A at inference: 0ms overhead",
            caption:
              "Before serving, add B·A directly into W — zero extra latency and 3× less GPU memory during training.",
          },
        ],
      };
    case "cot":
      return {
        id: "cot",
        badge: "VISUAL REASONING · PROMPTING",
        heading: "Chain-of-Thought Reasoning",
        steps: [
          {
            kicker: "STEP 1 · DIRECT JUMP",
            title: "Single-hop answer skips the math (✗)",
            caption:
              "Asking for a bare answer forces multi-step logic into one forward pass, causing confident slips.",
          },
          {
            kicker: "STEP 2 · INTERMEDIATE STEPS",
            title: "Step 1 → Step 2 → Step 3 light up in order",
            caption:
              "Writing out intermediate thoughts allocates extra compute per token and keeps every quantity grounded.",
          },
          {
            kicker: "STEP 3 · VERIFIED ANSWER",
            title: "Correct conclusion emerges cleanly (✓)",
            caption:
              "Each step checks the previous one, turning brittle guesses into reliable multi-step answers.",
          },
        ],
      };
    case "bleu":
      return {
        id: "bleu",
        badge: "VISUAL RESULTS · BENCHMARK",
        heading: "BLEU Discovery & Training Cost",
        steps: [
          {
            kicker: "STEP 1 · BASELINES",
            title: "RNN & Conv models climb slowly",
            caption:
              "Prior recurrent and convolutional sequence models reached ~24–26 BLEU on WMT14 En-De with heavy sequential compute.",
          },
          {
            kicker: "STEP 2 · BREAKTHROUGH",
            title: "Transformer jumps to 28.4 BLEU",
            caption:
              "Pure self-attention beat every single model and ensemble by over 2.0 BLEU points.",
          },
          {
            kicker: "STEP 3 · EFFICIENCY",
            title: "Trained at a fraction of prior FLOPs",
            caption:
              "Parallel training cut compute cost dramatically — 3.5 days on 8 GPUs instead of weeks.",
          },
        ],
      };
    case "evidence":
    default: {
      const level = certainty?.level || "pakka";
      const gaugeLabel =
        level === "pakka"
          ? "Pakka (Measured)"
          : level === "lagta_hai"
          ? "Lagta hai (Hedged)"
          : "Proof kahan (Unsupported)";
      return {
        id: "evidence",
        badge: "VISUAL FLASHCARD · CLAIM & EVIDENCE",
        heading: section || "Chapter Insight",
        steps: [
          {
            kicker: "STEP 1 · CORE CLAIM",
            title: section || "What this section says",
            caption: firstSentence(certainty?.quote || text),
          },
          {
            kicker: "STEP 2 · EVIDENCE GAUGE",
            title: `Evidence check: ${gaugeLabel}`,
            caption:
              level === "pakka"
                ? "Backed directly by experiments, numbers, or formal results reported in the paper."
                : level === "lagta_hai"
                ? "Authors express intuition or a hypothesis rather than a settled benchmark."
                : "Claim goes beyond what this section directly proves — listen with a sharp eye.",
          },
          {
            kicker: "STEP 3 · TAKEAWAY",
            title: "One line to remember",
            caption: takeawaySentence(text),
          },
        ],
      };
    }
  }
}

function ChalkGrid() {
  return (
    <g aria-hidden="true" opacity="0.08">
      {[40, 80, 120, 160, 200, 240].map((y) => (
        <line key={`h-${y}`} x1="0" y1={y} x2="640" y2={y} stroke="#fdf9ef" strokeWidth="1" />
      ))}
      {[80, 160, 240, 320, 400, 480, 560].map((x) => (
        <line key={`v-${x}`} x1={x} y1="0" x2={x} y2="270" stroke="#fdf9ef" strokeWidth="1" />
      ))}
    </g>
  );
}

function AttentionDiagram({ step }: { step: number }) {
  const s1 = step >= 0;
  const s2 = step >= 1;
  const s3 = step >= 2;
  const probs = [
    { label: "it", w: 18, color: "#a9d6ff" },
    { label: "animal", w: 68, color: "#d5ee84" },
    { label: "tired", w: 14, color: "#ffe083" },
  ];

  return (
    <svg viewBox="0 0 640 270" className="w-full h-auto block" role="img" aria-label="Scaled Dot-Product Attention diagram">
      <ChalkGrid />
      <text x="24" y="28" fill="#fdf9ef" opacity="0.65" fontSize="11" fontFamily="monospace">
        Attention(Q, K, V) = softmax( (Q · Kᵀ) / √d_k ) · V
      </text>

      {/* Step 1: Q and K^T matrices */}
      <g
        style={{
          opacity: s1 ? 1 : 0.2,
          transition: "opacity 400ms ease, transform 450ms ease",
          transform: s1 ? "translateY(0px)" : "translateY(8px)",
        }}
      >
        <rect x="26" y="64" width="66" height="86" rx="8" fill="none" stroke="#ffe083" strokeWidth="2" />
        <text x="59" y="113" textAnchor="middle" fill="#ffe083" fontSize="22" fontWeight="700" fontFamily="monospace">
          Q
        </text>
        <text x="59" y="168" textAnchor="middle" fill="#fdf9ef" opacity="0.7" fontSize="11" fontFamily="monospace">
          Query
        </text>

        <text x="110" y="112" textAnchor="middle" fill="#fdf9ef" fontSize="20" fontWeight="700" fontFamily="monospace">
          ·
        </text>

        <rect x="128" y="64" width="66" height="86" rx="8" fill="none" stroke="#a9d6ff" strokeWidth="2" />
        <text x="161" y="113" textAnchor="middle" fill="#a9d6ff" fontSize="22" fontWeight="700" fontFamily="monospace">
          Kᵀ
        </text>
        <text x="161" y="168" textAnchor="middle" fill="#fdf9ef" opacity="0.7" fontSize="11" fontFamily="monospace">
          Keys
        </text>

        {/* Chalk arrow from Q·K^T to Scale */}
        <path
          d="M 204 107 L 254 107"
          fill="none"
          stroke="#ffe083"
          strokeWidth="2.2"
          strokeDasharray="60"
          strokeDashoffset={s1 ? 0 : 60}
          style={{ transition: "stroke-dashoffset 600ms ease" }}
        />
        <path d="M 248 100 L 258 107 L 248 114" fill="none" stroke="#ffe083" strokeWidth="2.2" strokeLinecap="round" />
      </g>

      {/* Step 2: ÷ √d_k scaling dial */}
      <g
        style={{
          opacity: s2 ? 1 : 0.18,
          transition: "opacity 450ms ease, transform 500ms ease",
          transform: s2 ? "scale(1)" : "scale(0.92)",
          transformOrigin: "320px 110px",
        }}
      >
        <circle cx="320" cy="107" r="46" fill="none" stroke="#ffb7d3" strokeWidth="2" strokeDasharray="6 4" />
        <circle cx="320" cy="107" r="36" fill="#09090b" stroke="#ffb7d3" strokeWidth="2" />
        <line
          x1="320"
          y1="107"
          x2="320"
          y2="78"
          stroke="#ffe083"
          strokeWidth="2.5"
          strokeLinecap="round"
          style={{
            transformOrigin: "320px 107px",
            transform: s2 ? "rotate(-48deg)" : "rotate(45deg)",
            transition: "transform 650ms cubic-bezier(0.2, 0.8, 0.2, 1)",
          }}
        />
        <circle cx="320" cy="107" r="4" fill="#ffe083" />
        <text x="320" y="176" textAnchor="middle" fill="#ffb7d3" fontSize="13" fontWeight="700" fontFamily="monospace">
          ÷ √d_k
        </text>
        <text x="320" y="194" textAnchor="middle" fill="#fdf9ef" opacity="0.7" fontSize="10.5" fontFamily="monospace">
          dial down huge scores
        </text>

        <path
          d="M 374 107 L 420 107"
          fill="none"
          stroke="#d5ee84"
          strokeWidth="2.2"
          strokeDasharray="60"
          strokeDashoffset={s2 ? 0 : 60}
          style={{ transition: "stroke-dashoffset 600ms ease" }}
        />
        <path d="M 414 100 L 424 107 L 414 114" fill="none" stroke="#d5ee84" strokeWidth="2.2" strokeLinecap="round" />
      </g>

      {/* Step 3: Softmax bars × V */}
      <g
        style={{
          opacity: s3 ? 1 : 0.16,
          transition: "opacity 450ms ease",
        }}
      >
        <rect x="432" y="54" width="184" height="122" rx="10" fill="none" stroke="#d5ee84" strokeWidth="2" />
        <text x="446" y="76" fill="#d5ee84" fontSize="11.5" fontWeight="700" fontFamily="monospace">
          Softmax × V (Σ = 1.0)
        </text>
        {probs.map((bar, i) => {
          const y = 92 + i * 26;
          const barW = s3 ? bar.w * 1.45 : 8;
          return (
            <g key={bar.label}>
              <text x="446" y={y + 12} fill="#fdf9ef" fontSize="11" fontFamily="monospace">
                {bar.label}
              </text>
              <rect
                x="498"
                y={y}
                width={barW}
                height="15"
                rx="4"
                fill={bar.color}
                style={{ transition: "width 600ms cubic-bezier(0.2, 0.8, 0.2, 1)" }}
              />
              <text x="606" y={y + 12} textAnchor="end" fill="#fdf9ef" opacity="0.85" fontSize="10" fontFamily="monospace">
                0.{bar.w}
              </text>
            </g>
          );
        })}
        <text x="524" y="198" textAnchor="middle" fill="#d5ee84" fontSize="11" fontFamily="monospace">
          weighted Value mix
        </text>
      </g>
    </svg>
  );
}

function MultiHeadDiagram({ step }: { step: number }) {
  const s1 = step >= 0;
  const s2 = step >= 1;
  const s3 = step >= 2;
  const heads = [
    { label: "H1", role: "grammar", color: "#ffe083", y: 52 },
    { label: "H2", role: "coreference", color: "#d5ee84", y: 92 },
    { label: "H3", role: "meaning", color: "#a9d6ff", y: 132 },
    { label: "H4…H8", role: "context", color: "#ffb7d3", y: 172 },
  ];

  return (
    <svg viewBox="0 0 640 270" className="w-full h-auto block" role="img" aria-label="Multi-Head Attention diagram">
      <ChalkGrid />
      <text x="24" y="26" fill="#fdf9ef" opacity="0.65" fontSize="11" fontFamily="monospace">
        MultiHead(Q,K,V) = Concat(head₁ … head₈) · Wᵒ
      </text>

      {/* Input sentence box */}
      <g style={{ opacity: s1 ? 1 : 0.25, transition: "opacity 400ms ease" }}>
        <rect x="24" y="98" width="124" height="68" rx="10" fill="none" stroke="#fdf9ef" strokeWidth="2" />
        <text x="86" y="126" textAnchor="middle" fill="#fdf9ef" fontSize="12" fontWeight="700" fontFamily="monospace">
          Input Tokens
        </text>
        <text x="86" y="146" textAnchor="middle" fill="#ffe083" fontSize="10.5" fontFamily="monospace">
          “The animal… it”
        </text>
      </g>

      {/* Fan-out lines + 8 parallel heads */}
      {heads.map((h, i) => (
        <g key={h.label}>
          <path
            d={`M 148 132 C 185 132, 185 ${h.y + 15}, 224 ${h.y + 15}`}
            fill="none"
            stroke={h.color}
            strokeWidth="2"
            strokeDasharray="120"
            strokeDashoffset={s1 ? 0 : 120}
            style={{ transition: `stroke-dashoffset 550ms ease ${i * 70}ms` }}
          />
          <g
            style={{
              opacity: s2 ? 1 : 0.35,
              transition: `opacity 450ms ease ${i * 80}ms`,
            }}
          >
            <rect x="228" y={h.y} width="168" height="30" rx="7" fill="#09090b" stroke={h.color} strokeWidth="2" />
            <text x="240" y={h.y + 19} fill={h.color} fontSize="11.5" fontWeight="700" fontFamily="monospace">
              {h.label}
            </text>
            <text x="296" y={h.y + 19} fill="#fdf9ef" opacity="0.9" fontSize="11" fontFamily="monospace">
              {h.role}
            </text>
          </g>
          <path
            d={`M 396 ${h.y + 15} C 435 ${h.y + 15}, 435 132, 470 132`}
            fill="none"
            stroke={h.color}
            strokeWidth="2"
            strokeDasharray="120"
            strokeDashoffset={s3 ? 0 : 120}
            style={{ transition: `stroke-dashoffset 550ms ease ${i * 70}ms` }}
          />
        </g>
      ))}

      {/* Step 3: Concat & Project */}
      <g
        style={{
          opacity: s3 ? 1 : 0.16,
          transition: "opacity 450ms ease, transform 500ms ease",
          transform: s3 ? "translateX(0px)" : "translateX(10px)",
        }}
      >
        <rect x="474" y="84" width="142" height="96" rx="10" fill="none" stroke="#d5ee84" strokeWidth="2.2" />
        <text x="545" y="114" textAnchor="middle" fill="#d5ee84" fontSize="13" fontWeight="700" fontFamily="monospace">
          Concat · Wᵒ
        </text>
        <rect x="492" y="128" width="24" height="16" rx="3" fill="#ffe083" />
        <rect x="520" y="128" width="24" height="16" rx="3" fill="#d5ee84" />
        <rect x="548" y="128" width="24" height="16" rx="3" fill="#a9d6ff" />
        <rect x="576" y="128" width="24" height="16" rx="3" fill="#ffb7d3" />
        <text x="545" y="164" textAnchor="middle" fill="#fdf9ef" opacity="0.8" fontSize="10.5" fontFamily="monospace">
          1 rich vector
        </text>
      </g>
    </svg>
  );
}

function LoraDiagram({ step }: { step: number }) {
  const s1 = step >= 0;
  const s2 = step >= 1;
  const s3 = step >= 2;

  return (
    <svg viewBox="0 0 640 270" className="w-full h-auto block" role="img" aria-label="LoRA low-rank adaptation diagram">
      <ChalkGrid />
      <text x="24" y="26" fill="#fdf9ef" opacity="0.65" fontSize="11" fontFamily="monospace">
        h = W₀·x + ΔW·x = (W₀ + B·A)·x   where rank r ≪ d
      </text>

      {/* Step 1: Frozen W */}
      <g style={{ opacity: s1 ? 1 : 0.2, transition: "opacity 400ms ease" }}>
        <rect x="34" y="56" width="136" height="136" rx="10" fill="none" stroke="#a9d6ff" strokeWidth="2.2" strokeDasharray="8 4" />
        <text x="102" y="114" textAnchor="middle" fill="#a9d6ff" fontSize="30" fontWeight="700" fontFamily="monospace">
          W₀
        </text>
        <text x="102" y="142" textAnchor="middle" fill="#fdf9ef" fontSize="11.5" fontFamily="monospace">
          FROZEN · 175B
        </text>
        <text x="102" y="162" textAnchor="middle" fill="#a9d6ff" opacity="0.8" fontSize="10.5" fontFamily="monospace">
          d × d (locked)
        </text>
      </g>

      <text x="200" y="132" textAnchor="middle" fill="#fdf9ef" fontSize="24" fontWeight="700" fontFamily="monospace">
        +
      </text>

      {/* Step 2: Tiny B × A bottleneck */}
      <g
        style={{
          opacity: s2 ? 1 : 0.16,
          transition: "opacity 450ms ease, transform 500ms ease",
          transform: s2 ? "scale(1)" : "scale(0.92)",
          transformOrigin: "306px 124px",
        }}
      >
        <rect x="234" y="56" width="42" height="136" rx="8" fill="none" stroke="#ffe083" strokeWidth="2.2" />
        <text x="255" y="130" textAnchor="middle" fill="#ffe083" fontSize="20" fontWeight="700" fontFamily="monospace">
          B
        </text>
        <text x="255" y="210" textAnchor="middle" fill="#ffe083" fontSize="10.5" fontFamily="monospace">
          d × r
        </text>

        <text x="294" y="130" textAnchor="middle" fill="#fdf9ef" fontSize="18" fontFamily="monospace">
          ×
        </text>

        <rect x="312" y="102" width="112" height="44" rx="8" fill="none" stroke="#d5ee84" strokeWidth="2.2" />
        <text x="368" y="130" textAnchor="middle" fill="#d5ee84" fontSize="20" fontWeight="700" fontFamily="monospace">
          A
        </text>
        <text x="368" y="166" textAnchor="middle" fill="#d5ee84" fontSize="10.5" fontFamily="monospace">
          r × d (rank r)
        </text>
        <text x="330" y="228" textAnchor="middle" fill="#ffe083" fontSize="11" fontWeight="700" fontFamily="monospace">
          10,000× fewer trainable params
        </text>
      </g>

      {/* Step 3: Merge W + BA */}
      <g
        style={{
          opacity: s3 ? 1 : 0.16,
          transition: "opacity 450ms ease, transform 500ms ease",
          transform: s3 ? "translateX(0px)" : "translateX(12px)",
        }}
      >
        <path
          d="M 436 124 L 474 124"
          fill="none"
          stroke="#d5ee84"
          strokeWidth="2.4"
          strokeDasharray="48"
          strokeDashoffset={s3 ? 0 : 48}
          style={{ transition: "stroke-dashoffset 550ms ease" }}
        />
        <path d="M 468 117 L 478 124 L 468 131" fill="none" stroke="#d5ee84" strokeWidth="2.4" strokeLinecap="round" />

        <rect x="486" y="64" width="130" height="120" rx="10" fill="none" stroke="#d5ee84" strokeWidth="2.4" />
        <text x="551" y="108" textAnchor="middle" fill="#d5ee84" fontSize="18" fontWeight="700" fontFamily="monospace">
          W₀ + B·A
        </text>
        <text x="551" y="136" textAnchor="middle" fill="#fdf9ef" fontSize="11.5" fontFamily="monospace">
          0ms extra latency
        </text>
        <text x="551" y="158" textAnchor="middle" fill="#ffe083" fontSize="11.5" fontWeight="700" fontFamily="monospace">
          3× less GPU VRAM
        </text>
      </g>
    </svg>
  );
}

function CotDiagram({ step }: { step: number }) {
  const s1 = step >= 0;
  const s2 = step >= 1;
  const s3 = step >= 2;

  return (
    <svg viewBox="0 0 640 270" className="w-full h-auto block" role="img" aria-label="Chain-of-Thought reasoning diagram">
      <ChalkGrid />
      <text x="24" y="26" fill="#fdf9ef" opacity="0.65" fontSize="11" fontFamily="monospace">
        Standard Prompting vs. Chain-of-Thought
      </text>

      {/* Top row: Direct jump -> Wrong */}
      <g style={{ opacity: s1 ? 1 : 0.25, transition: "opacity 400ms ease" }}>
        <rect x="24" y="50" width="112" height="44" rx="8" fill="none" stroke="#fdf9ef" strokeWidth="1.8" />
        <text x="80" y="76" textAnchor="middle" fill="#fdf9ef" fontSize="12" fontFamily="monospace">
          Prompt
        </text>

        <path
          d="M 142 72 L 486 72"
          fill="none"
          stroke="#ffb7d3"
          strokeWidth="2.2"
          strokeDasharray="8 6"
        />
        <text x="314" y="62" textAnchor="middle" fill="#ffb7d3" fontSize="11" fontFamily="monospace">
          single-hop jump (skips logic)
        </text>

        <rect x="494" y="50" width="122" height="44" rx="8" fill="none" stroke="#ffb7d3" strokeWidth="2.2" />
        <text x="555" y="77" textAnchor="middle" fill="#ffb7d3" fontSize="13" fontWeight="700" fontFamily="monospace">
          Answer ✗
        </text>
      </g>

      {/* Bottom row: Chain-of-Thought steps */}
      <g style={{ opacity: s2 ? 1 : 0.16, transition: "opacity 450ms ease" }}>
        <rect x="24" y="150" width="96" height="48" rx="8" fill="none" stroke="#a9d6ff" strokeWidth="2" />
        <text x="72" y="179" textAnchor="middle" fill="#a9d6ff" fontSize="12" fontWeight="700" fontFamily="monospace">
          Prompt
        </text>

        {[
          { label: "Step 1", sub: "extract", x: 148, color: "#ffe083" },
          { label: "Step 2", sub: "compute", x: 266, color: "#ffe083" },
          { label: "Step 3", sub: "check", x: 384, color: "#d5ee84" },
        ].map((box, i) => (
          <g
            key={box.label}
            style={{
              opacity: s2 ? 1 : 0.2,
              transition: `opacity 400ms ease ${i * 150}ms`,
            }}
          >
            <path
              d={`M ${box.x - 24} 174 L ${box.x - 4} 174`}
              fill="none"
              stroke={box.color}
              strokeWidth="2.2"
            />
            <rect x={box.x} y="146" width="92" height="56" rx="8" fill="#09090b" stroke={box.color} strokeWidth="2" />
            <text x={box.x + 46} y="170" textAnchor="middle" fill={box.color} fontSize="12" fontWeight="700" fontFamily="monospace">
              {box.label}
            </text>
            <text x={box.x + 46} y="188" textAnchor="middle" fill="#fdf9ef" opacity="0.75" fontSize="10.5" fontFamily="monospace">
              {box.sub}
            </text>
          </g>
        ))}
      </g>

      {/* Step 3: Verified answer */}
      <g
        style={{
          opacity: s3 ? 1 : 0.16,
          transition: "opacity 450ms ease, transform 500ms ease",
          transform: s3 ? "scale(1)" : "scale(0.92)",
          transformOrigin: "558px 174px",
        }}
      >
        <path
          d="M 478 174 L 498 174"
          fill="none"
          stroke="#d5ee84"
          strokeWidth="2.4"
        />
        <rect x="502" y="146" width="114" height="56" rx="8" fill="none" stroke="#d5ee84" strokeWidth="2.4" />
        <text x="559" y="172" textAnchor="middle" fill="#d5ee84" fontSize="13.5" fontWeight="700" fontFamily="monospace">
          Verified ✓
        </text>
        <text x="559" y="190" textAnchor="middle" fill="#fdf9ef" opacity="0.8" fontSize="10" fontFamily="monospace">
          grounded chain
        </text>
      </g>
    </svg>
  );
}

function BleuDiagram({ step }: { step: number }) {
  const s1 = step >= 0;
  const s2 = step >= 1;
  const s3 = step >= 2;
  const bars = [
    { label: "ByteNet", score: 23.8, h: 98, x: 56, color: "#a9d6ff", active: s1 },
    { label: "GNMT+RL", score: 24.6, h: 112, x: 146, color: "#a9d6ff", active: s1 },
    { label: "ConvS2S", score: 25.2, h: 122, x: 236, color: "#ffe083", active: s1 },
    { label: "Transformer", score: 28.4, h: 164, x: 332, color: "#d5ee84", active: s2 },
  ];

  return (
    <svg viewBox="0 0 640 270" className="w-full h-auto block" role="img" aria-label="WMT14 En-De BLEU results diagram">
      <ChalkGrid />
      <text x="24" y="26" fill="#fdf9ef" opacity="0.65" fontSize="11" fontFamily="monospace">
        WMT14 English → German (BLEU Score · Higher is better)
      </text>

      {/* Baseline axis */}
      <line x1="36" y1="224" x2="436" y2="224" stroke="#fdf9ef" strokeOpacity="0.45" strokeWidth="1.5" />

      {bars.map((b) => {
        const curH = b.active ? b.h : 12;
        const y = 224 - curH;
        return (
          <g key={b.label}>
            <rect
              x={b.x}
              y={y}
              width="62"
              height={curH}
              rx="6"
              fill={b.color}
              opacity={b.active ? 1 : 0.25}
              style={{ transition: "height 600ms cubic-bezier(0.2, 0.8, 0.2, 1), y 600ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 400ms ease" }}
            />
            <text
              x={b.x + 31}
              y={y - 8}
              textAnchor="middle"
              fill={b.color}
              fontSize="12"
              fontWeight="700"
              fontFamily="monospace"
              opacity={b.active ? 1 : 0.25}
            >
              {b.score}
            </text>
            <text x={b.x + 31} y="244" textAnchor="middle" fill="#fdf9ef" fontSize="10.5" fontFamily="monospace">
              {b.label}
            </text>
          </g>
        );
      })}

      {/* Step 3: FLOPs efficiency card */}
      <g
        style={{
          opacity: s3 ? 1 : 0.16,
          transition: "opacity 450ms ease, transform 500ms ease",
          transform: s3 ? "translateY(0px)" : "translateY(10px)",
        }}
      >
        <rect x="462" y="64" width="154" height="156" rx="10" fill="none" stroke="#ffe083" strokeWidth="2.2" />
        <text x="539" y="92" textAnchor="middle" fill="#ffe083" fontSize="11.5" fontWeight="700" fontFamily="monospace">
          TRAINING COST
        </text>
        <text x="539" y="130" textAnchor="middle" fill="#d5ee84" fontSize="26" fontWeight="700" fontFamily="monospace">
          3.5 days
        </text>
        <text x="539" y="154" textAnchor="middle" fill="#fdf9ef" fontSize="11" fontFamily="monospace">
          on 8 P100 GPUs
        </text>
        <text x="539" y="184" textAnchor="middle" fill="#ffb7d3" fontSize="10.5" fontFamily="monospace">
          fraction of prior FLOPs
        </text>
      </g>
    </svg>
  );
}

function EvidenceDiagram({
  step,
  section,
  text,
  certainty,
}: {
  step: number;
  section: string;
  text: string;
  certainty?: CertaintyData;
}) {
  const s1 = step >= 0;
  const s2 = step >= 1;
  const s3 = step >= 2;
  const level = certainty?.level || "pakka";
  const needleAngle = level === "proof_kahan" ? -56 : level === "lagta_hai" ? 0 : 56;
  const verdictColor =
    level === "pakka" ? "#d5ee84" : level === "lagta_hai" ? "#ffe083" : "#ffb7d3";
  const verdictLabel =
    level === "pakka"
      ? "PAKKA · MEASURED"
      : level === "lagta_hai"
      ? "LAGTA HAI · HEDGED"
      : "PROOF KAHAN · UNSUPPORTED";
  const quoteSnippet = firstSentence(certainty?.quote || text).slice(0, 74);

  return (
    <svg viewBox="0 0 640 270" className="w-full h-auto block" role="img" aria-label="Claim and Evidence gauge diagram">
      <ChalkGrid />
      <text x="24" y="26" fill="#fdf9ef" opacity="0.65" fontSize="11" fontFamily="monospace">
        CLAIM &amp; EVIDENCE CHECK · {(section || "CHAPTER").toUpperCase().slice(0, 34)}
      </text>

      {/* Step 1: Claim card */}
      <g style={{ opacity: s1 ? 1 : 0.2, transition: "opacity 400ms ease" }}>
        <rect x="24" y="54" width="232" height="106" rx="10" fill="none" stroke="#a9d6ff" strokeWidth="2" />
        <text x="40" y="78" fill="#a9d6ff" fontSize="11" fontWeight="700" fontFamily="monospace">
          PAPER CLAIM
        </text>
        <text x="40" y="104" fill="#fdf9ef" fontSize="12" fontFamily="Georgia, serif">
          “{quoteSnippet.slice(0, 34)}
        </text>
        <text x="40" y="124" fill="#fdf9ef" fontSize="12" fontFamily="Georgia, serif">
          {quoteSnippet.slice(34)}…”
        </text>
        <text x="40" y="148" fill="#ffe083" fontSize="10" fontFamily="monospace">
          Source: {certainty?.section || section || "Paper notes"}
        </text>
      </g>

      {/* Step 2: Animated Evidence Gauge */}
      <g style={{ opacity: s2 ? 1 : 0.2, transition: "opacity 450ms ease" }}>
        {/* Left arc: Proof kahan */}
        <path d="M 322 162 A 84 84 0 0 1 364 90" fill="none" stroke="#ffb7d3" strokeWidth="10" strokeLinecap="round" />
        {/* Top arc: Lagta hai */}
        <path d="M 374 84 A 84 84 0 0 1 438 84" fill="none" stroke="#ffe083" strokeWidth="10" strokeLinecap="round" />
        {/* Right arc: Pakka */}
        <path d="M 448 90 A 84 84 0 0 1 490 162" fill="none" stroke="#d5ee84" strokeWidth="10" strokeLinecap="round" />

        {/* Animated Needle */}
        <line
          x1="406"
          y1="162"
          x2="406"
          y2="98"
          stroke={verdictColor}
          strokeWidth="3.2"
          strokeLinecap="round"
          style={{
            transformOrigin: "406px 162px",
            transform: s2 ? `rotate(${needleAngle}deg)` : "rotate(-70deg)",
            transition: "transform 700ms cubic-bezier(0.2, 0.8, 0.2, 1)",
          }}
        />
        <circle cx="406" cy="162" r="6" fill={verdictColor} />
        <text x="406" y="190" textAnchor="middle" fill={verdictColor} fontSize="11.5" fontWeight="700" fontFamily="monospace">
          {verdictLabel}
        </text>
      </g>

      {/* Step 3: Key takeaway banner */}
      <g
        style={{
          opacity: s3 ? 1 : 0.16,
          transition: "opacity 450ms ease, transform 450ms ease",
          transform: s3 ? "translateY(0px)" : "translateY(8px)",
        }}
      >
        <rect x="24" y="208" width="592" height="44" rx="8" fill="none" stroke="#d5ee84" strokeWidth="1.8" />
        <text x="40" y="235" fill="#d5ee84" fontSize="11.5" fontWeight="700" fontFamily="monospace">
          TAKEAWAY →
        </text>
        <text x="128" y="235" fill="#fdf9ef" fontSize="12" fontFamily="Georgia, serif">
          {takeawaySentence(text).slice(0, 66)}
        </text>
      </g>
    </svg>
  );
}

export function ConceptFlashcard({
  open,
  onClose,
  paperId,
  paperTitle,
  pieceId,
  section,
  text,
  certainty,
}: ConceptFlashcardProps) {
  const [step, setStep] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);

  const sceneId = useMemo(
    () => pickSceneId(paperId, paperTitle, pieceId, section, text),
    [paperId, paperTitle, pieceId, section, text]
  );

  const spec = useMemo(
    () => buildSceneSpec(sceneId, section, text, certainty),
    [sceneId, section, text, certainty]
  );

  // Reset step cleanly whenever opened or chapter changes
  useEffect(() => {
    if (open) {
      setStep(0);
    } else {
      setAutoPlay(false);
    }
  }, [open, pieceId]);

  // Close on Esc
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  // Auto-play steps every 2.8s (respecting prefers-reduced-motion)
  useEffect(() => {
    if (!open || !autoPlay) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const timer = setInterval(() => {
      setStep((prev) => (prev + 1) % 3);
    }, 2800);
    return () => clearInterval(timer);
  }, [open, autoPlay]);

  if (!open) return null;

  const activeStep = spec.steps[step];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090b]/50 px-4 py-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="flashcard-title"
        className="w-full max-w-[680px] max-h-[92vh] overflow-y-auto bg-[#fdf9ef] border-[1.5px] border-[#09090b] rounded-[18px] p-5 sm:p-6 text-[#09090b]"
        style={{ boxShadow: "0 6px 0 #09090b" }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="pp-meta m-0">{spec.badge}</p>
            <h2
              id="flashcard-title"
              className="pp-serif text-[24px] sm:text-[28px] leading-[1.1] mt-1 mb-0 text-[#09090b]"
            >
              {spec.heading}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close visual flashcard"
            data-speak="Close visual flashcard"
            className="w-8 h-8 rounded-full border-[1.5px] border-[#09090b] bg-[#fdf9ef] hover:bg-[#09090b] hover:text-[#fdf9ef] text-[#09090b] cursor-pointer inline-flex items-center justify-center text-[18px] leading-none shrink-0 transition-colors"
          >
            ×
          </button>
        </div>

        {/* Chalkboard Canvas */}
        <div className="mt-4 rounded-[14px] border-[1.5px] border-[#09090b] bg-[#09090b] p-3 sm:p-4 overflow-hidden">
          {sceneId === "attention" && <AttentionDiagram step={step} />}
          {sceneId === "multihead" && <MultiHeadDiagram step={step} />}
          {sceneId === "lora" && <LoraDiagram step={step} />}
          {sceneId === "cot" && <CotDiagram step={step} />}
          {sceneId === "bleu" && <BleuDiagram step={step} />}
          {sceneId === "evidence" && (
            <EvidenceDiagram
              step={step}
              section={section}
              text={text}
              certainty={certainty}
            />
          )}
        </div>

        {/* Step Controls + Auto-play toggle */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
          <div role="tablist" aria-label="Visual steps" className="inline-flex flex-wrap items-center gap-2">
            {[0, 1, 2].map((idx) => {
              const active = step === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-speak={`Step ${idx + 1}: ${spec.steps[idx].title}`}
                  onClick={() => setStep(idx)}
                  className={`px-3.5 py-1.5 rounded-full border-[1.5px] border-[#09090b] text-[12px] font-semibold cursor-pointer transition-colors ${
                    active
                      ? "bg-[#09090b] text-[#fdf9ef]"
                      : "bg-[#fdf9ef] text-[#09090b] hover:bg-[#ffe083]"
                  }`}
                >
                  Step {idx + 1}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-pressed={autoPlay}
            data-speak={autoPlay ? "Pause auto-play steps" : "Auto-play visual steps"}
            onClick={() => setAutoPlay((v) => !v)}
            className={`px-3.5 py-1.5 rounded-full border-[1.5px] border-[#09090b] text-[12px] font-semibold cursor-pointer transition-colors ${
              autoPlay
                ? "bg-[#d5ee84] text-[#09090b]"
                : "bg-white text-[#09090b] hover:bg-[#ffe083]"
            }`}
          >
            {autoPlay ? "Auto-play: ON" : "Auto-play steps"}
          </button>
        </div>

        {/* Active Step Editorial Caption */}
        <div className="mt-4 p-4 rounded-[12px] border-[1.5px] border-[#09090b] bg-white">
          <p className="pp-meta m-0 text-[#55555c]">{activeStep.kicker}</p>
          <p className="pp-serif text-[20px] leading-[1.2] text-[#09090b] mt-1 mb-0">
            {activeStep.title}
          </p>
          <p className="mt-1.5 mb-0 text-[13.5px] leading-[1.55] text-[#09090b]/85">
            {activeStep.caption}
          </p>
        </div>
      </div>
    </div>
  );
}
