"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  compact?: boolean;
  className?: string;
}

/**
 * Clean typographic + geometric mark for Mokhalasa — NO boxed white container, NO purple.
 * Adapts seamlessly to light and dark themes via --brand and --text-primary.
 */
export default function BrandLogo({ size = "md", compact = false, className = "" }: BrandLogoProps) {
  const markSize = size === "lg" ? 32 : size === "md" ? 26 : 24;
  const textSize =
    size === "lg" ? "text-[18px]" : size === "md" ? "text-[15px]" : "text-[14px]";

  return (
    <div className={cn("inline-flex items-center gap-2 select-none shrink-0", className)}>
      <svg
        width={markSize}
        height={markSize}
        viewBox="0 0 28 28"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="28" height="28" rx="6" fill="var(--brand)" />
        <path
          d="M7.5 19V10.5L14 15.2L20.5 10.5V19"
          stroke="var(--brand-on)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="7.5"
          y1="21.5"
          x2="20.5"
          y2="21.5"
          stroke="var(--brand-on)"
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity="0.7"
        />
      </svg>
      {!compact && (
        <div className="leading-none flex flex-col">
          <span className={cn("font-bold text-[var(--text-primary)] tracking-tight", textSize)}>
            مخالصة
          </span>
          {size === "lg" && (
            <span className="text-[10px] font-mono text-[var(--text-secondary)] mt-0.5 tracking-wider">
              MOKHALASA
            </span>
          )}
        </div>
      )}
    </div>
  );
}
