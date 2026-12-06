"use client";

import React from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "success" | "warning" | "danger" | "brand" | "neutral";

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: "bg-[var(--positive-subtle)] text-[var(--positive)]",
  warning: "bg-[var(--warning-subtle)] text-[var(--warning)]",
  danger: "bg-[var(--negative-subtle)] text-[var(--negative)]",
  brand: "bg-[var(--brand-subtle)] text-[var(--brand)]",
  neutral: "bg-[var(--bg-subtle)] text-[var(--text-secondary)]",
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  success: "bg-[var(--positive)]",
  warning: "bg-[var(--warning)]",
  danger: "bg-[var(--negative)]",
  brand: "bg-[var(--brand)]",
  neutral: "bg-[var(--text-muted)]",
};

export function Badge({
  children,
  tone = "neutral",
  dot = false,
  className,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[12px] font-medium leading-tight rounded-[var(--radius-pill)] whitespace-nowrap",
        TONE_CLASSES[tone],
        className
      )}
    >
      {dot && <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", DOT_CLASSES[tone])} />}
      {children}
    </span>
  );
}
