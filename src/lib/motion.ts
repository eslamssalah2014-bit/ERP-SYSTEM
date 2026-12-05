"use client";

import { useEffect, useRef, useState } from "react";

// =============================================================================
// MOKHALASA MARKETING MOTION CONFIG (SINGLE SOURCE OF TRUTH)
// Strict Stripe / Linear / Mercury discipline:
// - Purposeful motion only; zero bounce, zero elastic, zero spring overshoot.
// - Full prefers-reduced-motion support + off-screen & hidden-tab pausing.
// =============================================================================

export const MOTION = {
  durations: {
    micro: 180,
    state: 200,
    tooltip: 120,
    reveal: 480,
    icon: 420,
    underline: 420,
    countStat: 900,
    countKpi: 1200,
    countTick: 400,
    countPrice: 360,
    chartLine: 720,
    liveLoopMs: 4000,
  },
  easing: {
    enter: "cubic-bezier(0.22, 1, 0.36, 1)",
    state: "cubic-bezier(0.4, 0, 0.2, 1)",
    enterTuple: [0.22, 1, 0.36, 1] as const,
    stateTuple: [0.4, 0, 0.2, 1] as const,
  },
  stagger: {
    headlineWord: 80,
    children: 70,
    demoRow: 60,
    bars: 70,
    flowNode: 340,
  },
  heroTabsRotateMs: 5000,
  viewport: {
    threshold: 0.2,
    rootMargin: "0px 0px -40px 0px",
  },
} as const;

/** Smooth ease-out curve (cubic-bezier(0.22, 1, 0.36, 1) approximation) for rAF numeric counters. */
export function easeOutQuintic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 3.6);
}

/** Subscribes to OS / browser `prefers-reduced-motion: reduce`. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  return reduced;
}

/**
 * Single-shot IntersectionObserver hook (threshold ~0.2).
 * Fires ONCE per element and disconnects immediately — never re-animates on scroll back.
 */
export function useInViewOnce<T extends Element = HTMLDivElement>(
  threshold: number = MOTION.viewport.threshold
): { ref: React.RefObject<T | null>; inView: boolean } {
  const ref = useRef<T | null>(null);
  const reduced = usePrefersReducedMotion();
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (reduced) {
      setInView(true);
      return;
    }
    if (inView) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold, rootMargin: MOTION.viewport.rootMargin }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [reduced, inView, threshold]);

  return { ref, inView: reduced || inView };
}

/**
 * Tracks BOTH element on-screen visibility AND browser tab visibility.
 * Used to pause live loops cleanly when off-screen or tab is hidden.
 */
export function useActiveViewport<T extends Element = HTMLDivElement>(): {
  ref: React.RefObject<T | null>;
  isActive: boolean;
} {
  const ref = useRef<T | null>(null);
  const [isVisibleOnScreen, setIsVisibleOnScreen] = useState(true);
  const [isTabVisible, setIsTabVisible] = useState(true);

  useEffect(() => {
    const onVisChange = () => {
      setIsTabVisible(document.visibilityState === "visible");
    };
    onVisChange();
    document.addEventListener("visibilitychange", onVisChange);
    return () => document.removeEventListener("visibilitychange", onVisChange);
  }, []);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsVisibleOnScreen(entry.isIntersecting);
      },
      { threshold: 0.1 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return { ref, isActive: isVisibleOnScreen && isTabVisible };
}
