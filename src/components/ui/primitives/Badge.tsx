"use client";

import React from "react";
import { cn } from "@/lib/utils";

export type BadgeTone =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "brand"
  | "neutral";

const TONE_CLASSES: Record<BadgeTone, string> = {
  success:
    "bg-[var(--semantic-success-bg)] text-[var(--semantic-success)] border-[var(--semantic-success-border)]",
  warning:
    "bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)] border-[var(--semantic-warning-border)]",
  danger:
    "bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)] border-[var(--semantic-danger-border)]",
  info:
    "bg-[var(--semantic-info-bg)] text-[var(--semantic-info)] border-[var(--semantic-info-border)]",
  brand:
    "bg-[var(--accent-tint)] text-[var(--accent)] border-[var(--accent-border)]",
  neutral:
    "bg-[var(--semantic-neutral-bg)] text-[var(--semantic-neutral)] border-[var(--semantic-neutral-border)]",
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  success: "bg-[var(--semantic-success)]",
  warning: "bg-[var(--semantic-warning)]",
  danger: "bg-[var(--semantic-danger)]",
  info: "bg-[var(--semantic-info)]",
  brand: "bg-[var(--accent)]",
  neutral: "bg-[var(--fg-muted)]",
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
        "inline-flex items-center gap-1.5 px-2 py-0.5 text-[12px] font-medium leading-tight rounded-[var(--radius-sm)] border whitespace-nowrap",
        TONE_CLASSES[tone],
        className
      )}
    >
      {dot && <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", DOT_CLASSES[tone])} />}
      {children}
    </span>
  );
}
