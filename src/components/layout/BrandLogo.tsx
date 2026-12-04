"use client";

import React from "react";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

export default function BrandLogo({ size = "md", className = "" }: BrandLogoProps) {
  const heightClass =
    size === "sm" ? "h-8" : size === "lg" ? "h-16" : "h-10";

  return (
    <div
      className={
        "mokhalasa-logo-frame inline-flex items-center justify-center rounded-xl bg-white px-2.5 py-1 border border-[#6C00FF]/35 shadow-sm shadow-[#6C00FF]/20 overflow-hidden shrink-0 " +
        className
      }
    >
      <img
        src="/mokhalasa-logo.jpg"
        alt="مخالصة - Mokhalasa"
        className={`${heightClass} w-auto object-contain select-none`}
        draggable={false}
      />
    </div>
  );
}
