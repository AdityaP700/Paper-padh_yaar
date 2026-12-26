"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { RoughIcon, RoughIconName } from "@/components/RoughIcons";

type LibraryPaper = {
  id: string;
  meta: string;
  title: string;
  peek: string;
  leftFooter: string;
  rightFooter: string;
  progress: number; // 0..1
  color: string;
  rotate: string;
  offsetTop: string;
  icon: RoughIconName;
  href: string | null;
};

const LIBRARY_PAPERS: LibraryPaper[] = [
  {
    id: "attention",
    meta: "ARXIV · 1706.03762",
    title: "Attention Is All You Need",
    peek: "Recurrence hata, attention laao.",
    leftFooter: "3 / 3 ideas",
    rightFooter: "done",
    progress: 1,
    color: "#d5ee84",
    rotate: "-2deg",
    offsetTop: "0px",
    icon: "ear",
    href: "/read/",
  },
  {
    id: "lora",
    meta: "ARXIV · 2106.09685",
    title: "LoRA",
    peek: "Model freeze karo, chhota delta seekho.",
    leftFooter: "2 / 4 ideas",
    rightFooter: "4 min left",
    progress: 0.5,
    color: "#a9d6ff",
    rotate: "1.2deg",
    offsetTop: "20px",
    icon: "pencil",
    href: "/read/?i=1",
  },
  {
    id: "cot",
    meta: "ARXIV · 2201.11903",
    title: "Chain-of-Thought",
    peek: "Pehle steps likhwao, phir jawab.",
    leftFooter: "0 / 5 ideas",
    rightFooter: "9 min",
    progress: 0,
    color: "#ffb7d3",
    rotate: "-1deg",
    offsetTop: "-6px",
    icon: "chart",
    href: "/read/?i=2",
  },
];

export default function LibraryPage() {
  const router = useRouter();
  const [notice, setNotice] = useState("");

  return (
    <div className="min-h-dvh bg-[#fdf9ef] text-[#09090b] flex flex-col">
      <Header
        right={
          <Link href="/paper/" className="text-[#55555c] hover:text-[#09090b] transition-colors">
            All ideas
          </Link>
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
          4 papers, 14 ideas, sab tumhare pace pe.
        </p>

        <section className="pp-library-grid" aria-label="Paper library">
          {LIBRARY_PAPERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.href) router.push(item.href);
              }}
              className="pp-card pp-lib-card"
              style={{
                backgroundColor: item.color,
                transform: `rotate(${item.rotate})`,
                marginTop: item.offsetTop,
              }}
            >
              <RoughIcon name={item.icon} className="pp-card-icon" />

              <div>
                <p className="pp-meta m-0">{item.meta}</p>
                <h2 className="pp-serif pp-card-title text-[23px] leading-[1.08] text-[#09090b] mt-2 mb-0">
                  {item.title}
                </h2>
                <p className="mt-4 text-[13px] leading-[1.45] text-[#09090b]/75 m-0">
                  {item.peek}
                </p>
              </div>

              <div className="pt-5 w-full">
                <div className="flex items-center justify-between text-[11px] text-[#09090b]/65 mb-2">
                  <span>{item.leftFooter}</span>
                  <span>{item.rightFooter}</span>
                </div>
                <div className="h-[3px] w-full rounded-full bg-[#09090b]/15 overflow-hidden">
                  <div
                    className="h-full bg-[#09090b] rounded-full"
                    style={{ width: `${Math.round(item.progress * 100)}%` }}
                  />
                </div>
              </div>
            </button>
          ))}

          {/* Fourth tile: dashed "Naya paper daalo" */}
          <button
            type="button"
            onClick={() =>
              setNotice("Read-only preview: Attention Is All You Need is ready to listen now.")
            }
            className="pp-lib-dashed"
            style={{ transform: "rotate(2deg)", marginTop: "10px" }}
          >
            <span className="w-10 h-10 rounded-full bg-[#09090b] text-[#fdf9ef] inline-flex items-center justify-center text-[22px] leading-none">
              +
            </span>
            <span className="text-[13px] text-[#55555c] font-medium">
              Naya paper daalo
            </span>
          </button>
        </section>

        {notice && (
          <p role="status" className="mt-8 text-[13px] text-[#55555c]">
            {notice}{" "}
            <Link href="/read/" className="text-[#09090b] underline">
              Open reader
            </Link>
          </p>
        )}
      </main>
    </div>
  );
}
