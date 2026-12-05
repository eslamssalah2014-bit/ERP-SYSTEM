"use client";

import React, { useEffect, useRef, useState } from "react";
import { MOTION, usePrefersReducedMotion } from "@/lib/motion";

export interface DrawPathProps {
  d: string;
  active: boolean;
  stroke?: string;
  strokeWidth?: number;
  durationMs?: number;
  delayMs?: number;
  strokeLinecap?: "round" | "butt" | "square";
  strokeLinejoin?: "round" | "miter" | "bevel";
  className?: string;
}

/**
 * <DrawPath> — Animates any SVG path via stroke-dasharray / stroke-dashoffset.
 * Measures exact path length once on mount; instant final state under reduced-motion.
 */
export function DrawPath({
  d,
  active,
  stroke = "var(--brand)",
  strokeWidth = 2,
  durationMs = MOTION.durations.chartLine,
  delayMs = 0,
  strokeLinecap = "round",
  strokeLinejoin = "round",
  className,
}: DrawPathProps) {
  const reduced = usePrefersReducedMotion();
  const pathRef = useRef<SVGPathElement | null>(null);
  const [length, setLength] = useState<number>(600);

  useEffect(() => {
    const el = pathRef.current;
    if (el && typeof el.getTotalLength === "function") {
      try {
        const len = Math.ceil(el.getTotalLength());
        if (len > 0) setLength(len);
      } catch {}
    }
  }, [d]);

  const drawn = reduced || active;

  return (
    <path
      ref={pathRef}
      d={d}
      fill="none"
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap={strokeLinecap}
      strokeLinejoin={strokeLinejoin}
      strokeDasharray={length}
      strokeDashoffset={drawn ? 0 : length}
      style={{
        transition: reduced
          ? "none"
          : `stroke-dashoffset ${durationMs}ms ${MOTION.easing.enter} ${delayMs}ms`,
      }}
      className={className}
    />
  );
}
