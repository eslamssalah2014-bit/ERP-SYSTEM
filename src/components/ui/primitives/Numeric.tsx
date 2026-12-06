"use client";

import React, { useRef, useState, useEffect } from "react";
import { cn, formatAmountPlain, formatNumber, getCurrencyLabel } from "@/lib/utils";
import { Currency, Language } from "@/types/erp";
import { CalendarBlank } from "@phosphor-icons/react";

/**
 * <Amount> — Fixes the RTL bidi negative-sign bug ("130.00-" -> "-130.00").
 * Always isolates numeric string inside <bdi dir="ltr"> with tabular-nums & nowrap.
 * Only negative/positive delta values carry semantic color; neutral amounts stay --text-primary.
 */
export function Amount({
  value,
  currency,
  locale = "ar",
  showCurrency = false,
  showPlus = false,
  colorBySign = false,
  className,
}: {
  value: number;
  currency?: Currency;
  locale?: Language;
  showCurrency?: boolean;
  showPlus?: boolean;
  colorBySign?: boolean;
  className?: string;
}) {
  const safe = Number.isFinite(Number(value)) ? Number(value) : 0;
  const formatted = formatAmountPlain(safe, showPlus);
  const symbol = showCurrency && currency ? getCurrencyLabel(currency, locale) : null;

  const toneClass =
    safe < 0
      ? "text-[var(--negative)]"
      : colorBySign && safe > 0
      ? "text-[var(--positive)]"
      : "text-[var(--text-primary)]";

  return (
    <span className={cn("inline-flex items-baseline gap-1 whitespace-nowrap", toneClass, className)}>
      <bdi
        dir="ltr"
        style={{ direction: "ltr", unicodeBidi: "isolate" }}
        className="font-mono tabular-nums whitespace-nowrap"
      >
        {formatted}
      </bdi>
      {symbol && (
        <span className="text-[11px] text-[var(--text-secondary)] font-normal">{symbol}</span>
      )}
    </span>
  );
}

/**
 * <Qty> — Renders quantities & stock deltas safely inside <bdi dir="ltr">
 * so "+310" and "-1" never flip to "1-" in RTL.
 */
export function Qty({
  value,
  signed = false,
  colorBySign = false,
  decimals = 0,
  className,
}: {
  value: number;
  signed?: boolean;
  colorBySign?: boolean;
  decimals?: number;
  className?: string;
}) {
  const safe = Number.isFinite(Number(value)) ? Number(value) : 0;
  const sign = safe < 0 ? "-" : signed && safe > 0 ? "+" : "";
  const formatted = `${sign}${formatNumber(Math.abs(safe), decimals)}`;

  const toneClass =
    safe < 0
      ? "text-[var(--negative)]"
      : (signed || colorBySign) && safe > 0
      ? "text-[var(--positive)]"
      : "text-[var(--text-primary)]";

  return (
    <bdi
      dir="ltr"
      style={{ direction: "ltr", unicodeBidi: "isolate" }}
      className={cn("font-mono tabular-nums whitespace-nowrap", toneClass, className)}
    >
      {formatted}
    </bdi>
  );
}

/**
 * <BdiCode> — Wraps SKUs, invoice numbers, dates, percentages, and account codes
 * inside <bdi dir="ltr"> so symbols (-, /, %, +) never reverse in RTL.
 */
export function BdiCode({
  children,
  className,
  title,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <bdi
      dir="ltr"
      title={title}
      style={{ direction: "ltr", unicodeBidi: "isolate" }}
      className={cn("font-mono tabular-nums whitespace-nowrap", className)}
    >
      {children}
    </bdi>
  );
}

/**
 * <DateInput> — Displays and accepts dd/mm/yyyy format with zero "mm/dd/yyyy" placeholders,
 * while syncing cleanly with ISO YYYY-MM-DD state and native date picker via calendar button.
 */
function isoToDisplay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((iso || "").trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

function displayToIso(display: string): string | null {
  const m = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(display.trim());
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function DateInput({
  value,
  onChange,
  required,
  disabled,
  placeholder = "dd/mm/yyyy",
  title,
  className,
}: {
  value: string;
  onChange: (isoValue: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  title?: string;
  className?: string;
}) {
  const [text, setText] = useState(() => isoToDisplay(value));
  const nativeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setText(isoToDisplay(value));
  }, [value]);

  const handleTextChange = (raw: string) => {
    setText(raw);
    if (!raw.trim()) {
      onChange("");
      return;
    }
    const parsed = displayToIso(raw);
    if (parsed) {
      onChange(parsed);
    }
  };

  const handleBlur = () => {
    const parsed = displayToIso(text);
    if (parsed) {
      setText(isoToDisplay(parsed));
    } else if (!text.trim()) {
      onChange("");
    } else {
      setText(isoToDisplay(value));
    }
  };

  const openPicker = () => {
    if (disabled || !nativeRef.current) return;
    const el = nativeRef.current as HTMLInputElement & { showPicker?: () => void };
    if (typeof el.showPicker === "function") {
      try {
        el.showPicker();
      } catch {
        el.focus();
      }
    } else {
      el.focus();
    }
  };

  return (
    <div className={cn("relative flex items-center", className)} title={title}>
      <input
        type="text"
        dir="ltr"
        inputMode="numeric"
        required={required}
        disabled={disabled}
        value={text}
        placeholder={placeholder}
        onChange={(e) => handleTextChange(e.target.value)}
        onBlur={handleBlur}
        className="w-full h-8.5 ps-3 pe-8 bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] rounded-[var(--radius-md)] text-[13px] font-mono tabular-nums placeholder:text-[var(--text-muted)] transition-[border-color,box-shadow] duration-[150ms] focus:outline-none focus:border-[var(--brand)] focus:shadow-[var(--focus-ring)] disabled:bg-[var(--bg-subtle)] disabled:opacity-60"
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        onClick={openPicker}
        aria-label={title || "Select date"}
        className="absolute end-1.5 h-6 w-6 inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
      >
        <CalendarBlank size={14} weight="regular" />
      </button>
      <input
        ref={nativeRef}
        type="date"
        lang="ar-EG"
        tabIndex={-1}
        aria-hidden="true"
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        className="sr-only"
      />
    </div>
  );
}
