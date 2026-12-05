"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  MOTION,
  easeOutQuintic,
  useInViewOnce,
  usePrefersReducedMotion,
} from "@/lib/motion";
import { cn, formatNumber } from "@/lib/utils";

export interface CountUpProps {
  value: number;
  decimals?: number;
  duration?: number;
  delayMs?: number;
  prefix?: string;
  suffix?: string;
  /** If true, waits for IntersectionObserver before initial count from 0. */
  triggerOnView?: boolean;
  /** Manual trigger override (useful when orchestrated inside a hero sequence). */
  active?: boolean;
  className?: string;
}

/**
 * <CountUp> — Tabular-nums rAF ease-out counter (zero spring/bounce).
 * Smoothly animates from 0 on initial reveal AND smoothly interpolates
 * when `value` updates later (e.g., pricing toggle or live KPI tick-up).
 */
export function CountUp({
  value,
  decimals = 0,
  duration = MOTION.durations.countStat,
  delayMs = 0,
  prefix = "",
  suffix = "",
  triggerOnView = true,
  active,
  className,
}: CountUpProps) {
  const reduced = usePrefersReducedMotion();
  const { ref, inView } = useInViewOnce<HTMLSpanElement>();
  const shouldStart = active !== undefined ? active : triggerOnView ? inView : true;

  const [displayVal, setDisplayVal] = useState<number>(reduced ? value : 0);
  const currentRef = useRef<number>(reduced ? value : 0);
  const hasStartedRef = useRef<boolean>(false);

  useEffect(() => {
    if (reduced) {
      currentRef.current = value;
      setDisplayVal(value);
      return;
    }
    if (!shouldStart) return;

    let rafId = 0;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const startFrom = hasStartedRef.current ? currentRef.current : 0;
    const effectiveDelay = hasStartedRef.current ? 0 : delayMs;
    hasStartedRef.current = true;

    const run = () => {
      const startTime = performance.now();
      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / Math.max(1, duration));
        const eased = easeOutQuintic(progress);
        const next = startFrom + (value - startFrom) * eased;
        currentRef.current = next;
        setDisplayVal(next);
        if (progress < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          currentRef.current = value;
          setDisplayVal(value);
        }
      };
      rafId = requestAnimationFrame(step);
    };

    if (effectiveDelay > 0) {
      timeoutId = setTimeout(run, effectiveDelay);
    } else {
      run();
    }

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [value, duration, delayMs, shouldStart, reduced]);

  const formatted = `${prefix}${formatNumber(displayVal, decimals)}${suffix}`;

  return (
    <bdi
      ref={ref}
      dir="ltr"
      style={{ direction: "ltr", unicodeBidi: "isolate" }}
      className={cn("font-mono tabular-nums whitespace-nowrap", className)}
    >
      {formatted}
    </bdi>
  );
}
