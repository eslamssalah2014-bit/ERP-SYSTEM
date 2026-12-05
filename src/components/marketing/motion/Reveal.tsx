"use client";

import React from "react";
import { MOTION, useInViewOnce, usePrefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

export interface RevealProps {
  children: React.ReactNode;
  delayMs?: number;
  durationMs?: number;
  offsetY?: number;
  className?: string;
  as?: "div" | "section" | "article" | "li";
}

/**
 * <Reveal> — Runs ONCE per element via IntersectionObserver (threshold ~0.2).
 * Fade + 12px translateY, smooth enter easing, never re-animates on scroll back.
 */
export function Reveal({
  children,
  delayMs = 0,
  durationMs = MOTION.durations.reveal,
  offsetY = 12,
  className,
  as = "div",
}: RevealProps) {
  const reduced = usePrefersReducedMotion();
  const { ref, inView } = useInViewOnce<HTMLElement>();
  const Tag = as as React.ElementType;

  const visible = reduced || inView;

  return (
    <Tag
      ref={ref}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? "translate3d(0, 0, 0)" : `translate3d(0, ${offsetY}px, 0)`,
        transition: reduced
          ? "none"
          : `opacity ${durationMs}ms ${MOTION.easing.enter} ${delayMs}ms, transform ${durationMs}ms ${MOTION.easing.enter} ${delayMs}ms`,
      }}
      className={cn(className)}
    >
      {children}
    </Tag>
  );
}
