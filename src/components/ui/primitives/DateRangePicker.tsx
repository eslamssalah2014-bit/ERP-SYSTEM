"use client";

import React, { useState, useRef, useEffect } from "react";
import { CalendarBlank, CaretDown, X } from "@phosphor-icons/react";
import { cn, formatDate } from "@/lib/utils";
import { DateInput, BdiCode } from "./Numeric";
import { FieldLabel } from "./Input";
import { Button } from "./Button";

export interface DateRangePickerProps {
  from: string;
  to: string;
  onChange: (next: { from: string; to: string }) => void;
  isAr?: boolean;
  fiscalYear?: string;
  className?: string;
}

function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function DateRangePicker({
  from,
  to,
  onChange,
  isAr = true,
  fiscalYear,
  className,
}: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const applyPreset = (preset: "today" | "week" | "month" | "quarter" | "year") => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = toIso(today);

    if (preset === "today") {
      onChange({ from: end, to: end });
    } else if (preset === "week") {
      const start = new Date(today.getTime() - 6 * 86_400_000);
      onChange({ from: toIso(start), to: end });
    } else if (preset === "month") {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      onChange({ from: toIso(start), to: end });
    } else if (preset === "quarter") {
      const qMonth = Math.floor(today.getMonth() / 3) * 3;
      const start = new Date(today.getFullYear(), qMonth, 1);
      onChange({ from: toIso(start), to: end });
    } else {
      const fy = Number(fiscalYear) || today.getFullYear();
      onChange({ from: `${fy}-01-01`, to: `${fy}-12-31` });
    }
    setOpen(false);
  };

  const hasRange = Boolean(from || to);
  const displayLabel = hasRange
    ? `${from ? formatDate(from, isAr ? "ar" : "en") : "..."} — ${to ? formatDate(to, isAr ? "ar" : "en") : "..."}`
    : isAr
    ? "اختر الفترة الزمنية"
    : "Select date range";

  const presets: Array<{ id: "today" | "week" | "month" | "quarter" | "year"; label: string }> = [
    { id: "today", label: isAr ? "اليوم" : "Today" },
    { id: "week", label: isAr ? "هذا الأسبوع" : "This Week" },
    { id: "month", label: isAr ? "هذا الشهر" : "This Month" },
    { id: "quarter", label: isAr ? "الربع الحالي" : "Quarter" },
    { id: "year", label: isAr ? "السنة المالية" : "Fiscal Year" },
  ];

  return (
    <div ref={ref} className={cn("relative inline-block", className)}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen((o) => !o);
          }
        }}
        className={cn(
          "h-8.5 px-3 rounded-[var(--radius-md)] border bg-[var(--bg-surface)] flex items-center justify-between gap-2 text-[12.5px] cursor-pointer transition-colors duration-[150ms] select-none",
          open || hasRange
            ? "border-[var(--brand)] text-[var(--text-primary)]"
            : "border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
        )}
      >
        <span className="flex items-center gap-2 min-w-0">
          <CalendarBlank
            size={15}
            weight={open || hasRange ? "duotone" : "regular"}
            className={open || hasRange ? "text-[var(--brand)] shrink-0" : "text-[var(--text-muted)] shrink-0"}
          />
          {hasRange ? (
            <BdiCode className="text-[12px] font-medium truncate">{displayLabel}</BdiCode>
          ) : (
            <span className="truncate">{displayLabel}</span>
          )}
        </span>

        <span className="flex items-center gap-1 shrink-0">
          {hasRange && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange({ from: "", to: "" });
              }}
              aria-label={isAr ? "مسح الفترة" : "Clear range"}
              className="p-0.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X size={12} weight="bold" />
            </button>
          )}
          <CaretDown
            size={12}
            weight="regular"
            className={cn("text-[var(--text-muted)] transition-transform duration-[150ms]", open && "rotate-180")}
          />
        </span>
      </div>

      {open && (
        <div className="absolute start-0 mt-1.5 w-80 p-4 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-modal)] shadow-[var(--shadow-pop)] space-y-3.5 z-50">
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-[var(--text-muted)]">
              {isAr ? "فترات سريعة" : "Quick Presets"}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className="px-2.5 py-1 rounded-[var(--radius-pill)] bg-[var(--bg-subtle)] hover:bg-[var(--brand-subtle)] hover:text-[var(--brand)] text-[12px] font-medium text-[var(--text-primary)] cursor-pointer transition-colors duration-[120ms]"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--border)] grid grid-cols-2 gap-2.5">
            <div>
              <FieldLabel>{isAr ? "من (dd/mm/yyyy)" : "From"}</FieldLabel>
              <DateInput value={from} onChange={(v) => onChange({ from: v, to })} />
            </div>
            <div>
              <FieldLabel>{isAr ? "إلى (dd/mm/yyyy)" : "To"}</FieldLabel>
              <DateInput value={to} onChange={(v) => onChange({ from, to: v })} />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange({ from: "", to: "" });
                setOpen(false);
              }}
            >
              {isAr ? "إعادة ضبط" : "Reset"}
            </Button>
            <Button variant="primary" size="sm" onClick={() => setOpen(false)}>
              {isAr ? "تطبيق" : "Apply"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
