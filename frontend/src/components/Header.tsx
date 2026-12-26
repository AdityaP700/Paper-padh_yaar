"use client";

import React from "react";
import Link from "next/link";
import { RoughIcon } from "./RoughIcons";

type HeaderProps = {
  leftAction?: React.ReactNode;
  right?: React.ReactNode;
  hideRightOnMobile?: boolean;
};

export function Header({ leftAction, right, hideRightOnMobile = false }: HeaderProps) {
  return (
    <header className="pp-nav">
      <div className="inline-flex items-center gap-3 min-w-0">
        {leftAction}
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-[#09090b] no-underline hover:opacity-75 transition-opacity shrink-0"
        >
          <RoughIcon name="doc" size={20} className="shrink-0" />
          <span className="pp-serif text-[20px]">Paper Padh, Yaar</span>
        </Link>
      </div>
      {right ? (
        <div
          className={`text-[13px] text-[#55555c] shrink-0 ${hideRightOnMobile ? "pp-breadcrumb" : ""}`}
        >
          {right}
        </div>
      ) : null}
    </header>
  );
}
