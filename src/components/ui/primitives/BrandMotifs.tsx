"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { BdiCode } from "./Numeric";

/**
 * Signature Two-Dots alternating pulse loader (from the "ة" in Mokhalasa).
 * Used inside primary buttons while saving, loading toasts, and inline saving indicators.
 */
export function TwoDotsLoader({
  size = 5,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cn("inline-flex items-center gap-1 shrink-0", className)}
    >
      <span
        style={{ width: size, height: size }}
        className="mk-dot-a rounded-full bg-current inline-block"
      />
      <span
        style={{ width: size, height: size }}
        className="mk-dot-b rounded-full bg-current inline-block"
      />
    </span>
  );
}

/**
 * Signature static Two-Dots mark (from "ة") for EmptyState, notifications, and unsaved indicators.
 */
export function TwoDotsMark({
  size = 6,
  tone = "brand",
  className,
}: {
  size?: number;
  tone?: "brand" | "warning" | "muted";
  className?: string;
}) {
  const colorClass =
    tone === "warning"
      ? "bg-[var(--warning)]"
      : tone === "muted"
      ? "bg-[var(--text-muted)]"
      : "bg-[var(--brand)]";

  return (
    <span aria-hidden="true" className={cn("inline-flex items-center gap-1 shrink-0", className)}>
      <span style={{ width: size, height: size }} className={cn("rounded-full inline-block", colorClass)} />
      <span style={{ width: size, height: size }} className={cn("rounded-full inline-block", colorClass)} />
    </span>
  );
}

/**
 * Signature slanted-ends violet dash (from under "Mokhalasa").
 * Used as a 24px accent divider under page titles.
 */
export function SlantedDash({
  width = 24,
  className,
}: {
  width?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ width }}
      className={cn("mk-slanted-dash inline-block h-[3px] bg-[var(--brand)] shrink-0", className)}
    />
  );
}

/**
 * Self-drawing checkmark stroke animation (260ms ease-out) for save success & toasts.
 */
export function AnimatedCheck({
  size = 16,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <path
        d="M3.5 9.5L7.2 13.2L14.5 5.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="mk-save-check"
      />
    </svg>
  );
}

/**
 * Quiet, boxless Page Header sitting directly on --bg-app.
 * Includes the 24px slanted violet dash accent under the title and at most one primary CTA.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  meta,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  meta?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-1.5 min-w-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-[22px] font-semibold text-[var(--text-primary)] leading-tight tracking-tight">
            {title}
          </h1>
          {meta}
        </div>
        <div className="flex items-center gap-2.5">
          <SlantedDash width={24} />
          {subtitle && (
            <p className="text-[13px] text-[var(--text-secondary)] leading-snug">{subtitle}</p>
          )}
        </div>
      </div>

      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

/**
 * Click-to-copy SKU / invoice / account code with a tiny "تم النسخ" tooltip (150ms fade).
 */
export function CopyableCode({
  value,
  isAr = true,
  className,
  onClick,
}: {
  value: string;
  isAr?: boolean;
  className?: string;
  onClick?: (e: React.MouseEvent) => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onClick) onClick(e);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={isAr ? "اضغط للنسخ" : "Click to copy"}
      className={cn(
        "relative inline-flex items-center rounded-[var(--radius-sm)] px-1 -mx-1 hover:bg-[var(--bg-subtle)] transition-colors duration-[120ms] cursor-pointer",
        className
      )}
    >
      <BdiCode>{value}</BdiCode>
      {copied && (
        <span
          role="status"
          className="pointer-events-none absolute -top-7 start-1/2 -translate-x-1/2 px-2 py-0.5 rounded-[var(--radius-sm)] bg-[var(--text-primary)] text-[var(--bg-surface)] text-[11px] font-medium whitespace-nowrap shadow-[var(--shadow-pop)] z-20"
        >
          {isAr ? "تم النسخ" : "Copied"}
        </span>
      )}
    </button>
  );
}

/**
 * Brief --brand-subtle highlight fade (600ms) whenever a numeric value changes.
 */
export function ChangedNumber({
  valueKey,
  children,
  className,
}: {
  valueKey: string | number;
  children: React.ReactNode;
  className?: string;
}) {
  const prevRef = useRef(valueKey);
  const [flashKey, setFlashKey] = useState(0);

  useEffect(() => {
    if (prevRef.current !== valueKey) {
      prevRef.current = valueKey;
      setFlashKey((k) => k + 1);
    }
  }, [valueKey]);

  return (
    <span
      key={flashKey}
      className={cn(
        "inline-flex items-baseline rounded-[var(--radius-sm)] px-1 -mx-1",
        flashKey > 0 && "mk-value-flash",
        className
      )}
    >
      {children}
    </span>
  );
}
