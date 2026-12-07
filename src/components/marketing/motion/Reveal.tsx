"use client";

import React, { useEffect, useRef, useState } from "react";
import { MOTION, usePrefersReducedMotion } from "@/lib/motion";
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
 * <Reveal> — Progressive-enhancement scroll reveal.
 * CRITICAL RULE: Content is 100% VISIBLE by default (SSR + initial render + fallback).
 * Only elements positioned clearly below the initial viewport fold arm a one-time
 * fade + translateY reveal when scrolled into view, with a safety fallback so
 * nothing can ever remain blank if JS or IntersectionObserver fails.
 */
export function Reveal({
  children,
  delayMs = 0,
  durationMs = MOTION.durations.reveal,
  offsetY = 16,
  className,
  as = "div",
}: RevealProps) {
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLElement | null>(null);
  // Visible by default — never traps content at opacity: 0 on SSR or slow hydration
  const [hidden, setHidden] = useState(false);
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || typeof window === "undefined" || typeof IntersectionObserver === "undefined") {
      setHidden(false);
      return;
    }

    const rect = el.getBoundingClientRect();
    // Already visible in or above the viewport -> keep visible immediately
    if (rect.top <= window.innerHeight * 0.94) {
      setHidden(false);
      return;
    }

    setHidden(true);
    setAnimated(true);

    let revealed = false;
    const show = () => {
      if (revealed) return;
      revealed = true;
      setHidden(false);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting || e.boundingClientRect.top < window.innerHeight)) {
          show();
          observer.disconnect();
        }
      },
      { threshold: 0.04, rootMargin: "0px 0px 40px 0px" }
    );

    observer.observe(el);

    // Safety net: ensure content can never remain hidden if scrolling stalls or IO misfires
    const fallbackTimer = window.setTimeout(show, 2400);

    return () => {
      observer.disconnect();
      window.clearTimeout(fallbackTimer);
    };
  }, [reduced]);

  const Tag = as as React.ElementType;

  return (
    <Tag
      ref={ref}
      style={
        animated && !reduced
          ? {
              opacity: hidden ? 0 : 1,
              transform: hidden ? `translate3d(0, ${offsetY}px, 0)` : "translate3d(0, 0, 0)",
              transition: `opacity ${durationMs}ms ${MOTION.easing.enter} ${delayMs}ms, transform ${durationMs}ms ${MOTION.easing.enter} ${delayMs}ms`,
            }
          : undefined
      }
      className={cn(className)}
    >
      {children}
    </Tag>
  );
}
