"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  compact?: boolean;
  className?: string;
}

/**
 * Clean geometric SVG logo for Mokhalasa derived directly from the brand mark:
 * - Deep Navy (--text-primary) geometric "م" loop + wordmark
 * - Flat Electric Violet (--brand) slanted diagonal tail cut
 * - Signature two rounded violet dots (from "ة")
 * - Slanted-ends violet dash alongside "Mokhalasa"
 * Zero raster images, zero gradients, adapts seamlessly to Light & Dark mode.
 */
export default function BrandLogo({
  size = "md",
  compact = false,
  className = "",
}: BrandLogoProps) {
  const markSize = size === "lg" ? 36 : size === "md" ? 30 : 26;
  const wordmarkClass =
    size === "lg"
      ? "text-[20px]"
      : size === "md"
      ? "text-[16px]"
      : "text-[14px]";

  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none shrink-0", className)}>
      {/* Compact Brand Mark: Geometric "م" with slanted violet tail & two dots */}
      <svg
        width={markSize}
        height={markSize}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="32"
          height="32"
          rx="8"
          fill="var(--brand-subtle)"
          stroke="var(--brand-subtle-border)"
          strokeWidth="1"
        />
        {/* Two signature dots (from "ة") */}
        <circle cx="11.2" cy="8.5" r="2.1" fill="var(--brand)" />
        <circle cx="16.8" cy="8.5" r="2.1" fill="var(--brand)" />
        {/* Geometric Arabic "م" body in Navy (--text-primary) */}
        <path
          d="M19.5 13.2C23.1 13.2 25.4 15.3 25.4 18.5C25.4 21.7 23.1 23.8 19.5 23.8H16.5L18.6 19.9H19.6C20.8 19.9 21.6 19.3 21.6 18.5C21.6 17.6 20.8 17 19.6 17H15.2L11.7 23.8H7.2L11.3 15.8C12.2 14.1 13.8 13.2 15.8 13.2H19.5Z"
          fill="var(--text-primary)"
        />
        {/* Slanted diagonal violet tail cut */}
        <path d="M18.6 19.9H24.6L22.5 23.8H16.5L18.6 19.9Z" fill="var(--brand)" />
      </svg>

      {!compact && (
        <div className="flex flex-col leading-none">
          <span
            className={cn(
              "font-bold text-[var(--text-primary)] tracking-tight leading-none",
              wordmarkClass
            )}
          >
            مخالصة
          </span>
          <span className="inline-flex items-center gap-1.5 mt-1" dir="ltr">
            {/* Signature slanted-ends violet dash */}
            <span
              aria-hidden="true"
              className="mk-slanted-dash inline-block w-3.5 h-[2.5px] bg-[var(--brand)] shrink-0"
            />
            <span className="text-[9.5px] font-medium tracking-[0.14em] text-[var(--text-secondary)] leading-none">
              Mokhalasa
            </span>
          </span>
        </div>
      )}
    </div>
  );
}
