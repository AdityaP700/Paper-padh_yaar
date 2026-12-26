"use client";

import React from "react";
import Link from "next/link";
import { PageWordmarkIcon } from "./Doodles";

type HeaderProps = {
  right?: React.ReactNode;
  className?: string;
};

export function Header({ right, className = "" }: HeaderProps) {
  return (
    <header className={`w-full max-w-[1160px] mx-auto px-5 sm:px-8 pt-6 pb-4 flex items-center justify-between ${className}`}>
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-[#09090b] no-underline hover:opacity-80 transition-opacity"
      >
        <PageWordmarkIcon />
        <span className="pp-serif text-[20px]">Paper Padh, Yaar</span>
      </Link>
      {right ? <div className="text-[13px] text-[#55555c] pp-ui-label">{right}</div> : null}
    </header>
  );
}
