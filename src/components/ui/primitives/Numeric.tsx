"use client";

import React, { useRef, useState, useEffect } from "react";
import { cn, formatAmountPlain, formatNumber, getCurrencyLabel } from "@/lib/utils";
import { Currency, Language } from "@/types/erp";
import { CalendarBlank, CaretLeft, CaretRight } from "@phosphor-icons/react";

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

const AR_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];
const AR_WEEKDAYS = ["س", "ح", "ن", "ث", "ر", "خ", "ج"];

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
  const [pickerOpen, setPickerOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => {
    const m = /^(\d{4})-/.exec(value || "");
    return m ? Number(m[1]) : 2026;
  });
  const [viewMonth, setViewMonth] = useState(() => {
    const m = /^\d{4}-(\d{2})/.exec(value || "");
    return m ? Math.max(0, Math.min(11, Number(m[1]) - 1)) : 0;
  });
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setText(isoToDisplay(value));
    const m = /^(\d{4})-(\d{2})/.exec(value || "");
    if (m) {
      setViewYear(Number(m[1]));
      setViewMonth(Math.max(0, Math.min(11, Number(m[2]) - 1)));
    }
  }, [value]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPickerOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, [pickerOpen]);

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
    if (disabled) return;
    if (!value) {
      const now = new Date();
      setViewYear(now.getFullYear());
      setViewMonth(now.getMonth());
    }
    setPickerOpen((prev) => !prev);
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const selectDay = (day: number) => {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    onChange(iso);
    setPickerOpen(false);
  };

  const selectToday = () => {
    const now = new Date();
    const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    onChange(iso);
    setPickerOpen(false);
  };

  // Saturday = column 0 (matches AR_WEEKDAYS)
  const firstDayDow = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun..6=Sat
  const leadingBlanks = (firstDayDow + 1) % 7;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  return (
    <div ref={wrapperRef} className={cn("relative flex items-center", className)} title={title}>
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
        aria-label={title || "اختيار التاريخ"}
        className="absolute end-1.5 h-6 w-6 inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--brand)] cursor-pointer disabled:opacity-50"
      >
        <CalendarBlank size={14} weight="regular" />
      </button>

      {pickerOpen && (
        <div
          dir="rtl"
          className="absolute top-full mt-1.5 start-0 z-50 w-64 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-md)] shadow-lg p-3 text-xs select-none"
        >
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-1 rounded-[var(--radius-sm)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
              aria-label="الشهر السابق"
            >
              <CaretRight size={14} />
            </button>
            <div className="font-semibold text-[var(--text-primary)]">
              {AR_MONTHS[viewMonth]} <BdiCode>{viewYear}</BdiCode>
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-1 rounded-[var(--radius-sm)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
              aria-label="الشهر التالي"
            >
              <CaretLeft size={14} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-[var(--text-muted)] mb-1">
            {AR_WEEKDAYS.map((wd) => (
              <div key={wd} className="py-1 font-medium">{wd}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {Array.from({ length: leadingBlanks }).map((_, idx) => (
              <div key={`b-${idx}`} />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              const isSelected = value === iso;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => selectDay(day)}
                  className={cn(
                    "h-7 rounded-[var(--radius-sm)] text-[12px] font-mono tabular-nums cursor-pointer transition-colors",
                    isSelected
                      ? "bg-[var(--brand)] text-[var(--brand-on)] font-semibold"
                      : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  )}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2 mt-2 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={selectToday}
              className="px-2 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold text-[var(--brand)] hover:bg-[var(--brand-subtle)] cursor-pointer"
            >
              اليوم
            </button>
            <button
              type="button"
              onClick={() => { onChange(""); setPickerOpen(false); }}
              className="px-2 py-1 rounded-[var(--radius-sm)] text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              مسح
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
