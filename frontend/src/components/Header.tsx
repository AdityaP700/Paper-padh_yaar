"use client";

import React from "react";
import Link from "next/link";
import { RoughIcon } from "./RoughIcons";

type HeaderProps = {
  right?: React.ReactNode;
  hideRightOnMobile?: boolean;
};

export function Header({ right, hideRightOnMobile = false }: HeaderProps) {
  return (
    <header className="pp-nav">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-[#09090b] no-underline hover:opacity-75 transition-opacity"
      >
        <RoughIcon name="doc" size={20} className="shrink-0" />
        <span className="pp-serif text-[20px]">Paper Padh, Yaar</span>
      </Link>
      {right ? (
        <div
          className={`text-[13px] text-[#55555c] ${hideRightOnMobile ? "pp-breadcrumb" : ""}`}
        >
          {right}
        </div>
      ) : null}
    </header>
  );
}
