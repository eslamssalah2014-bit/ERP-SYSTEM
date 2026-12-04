"use client";

import React from "react";
import { cn } from "@/lib/utils";

export interface TabOption<T extends string = string> {
  value: T;
  label: string;
  count?: number;
}

export function Tabs<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: TabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn(
        "inline-flex items-center gap-1 border-b border-[var(--border)]",
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "relative inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium transition-colors duration-[120ms] cursor-pointer whitespace-nowrap -mb-px border-b-2",
              active
                ? "border-[var(--brand)] text-[var(--brand)] font-semibold"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <bdi
                dir="ltr"
                style={{ direction: "ltr", unicodeBidi: "isolate" }}
                className={cn(
                  "px-1.5 py-0.25 text-[11px] font-mono tabular-nums rounded-[var(--radius-sm)]",
                  active
                    ? "bg-[var(--brand-subtle)] text-[var(--brand)]"
                    : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                )}
              >
                {opt.count}
              </bdi>
            )}
          </button>
        );
      })}
    </div>
  );
}
