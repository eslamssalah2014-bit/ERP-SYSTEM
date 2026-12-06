"use client";

import React, { useId } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface TabOption<T extends string = string> {
  value: T;
  label: string;
  count?: number;
  icon?: React.ElementType;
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
  const layoutGroupId = useId();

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
        const Icon = opt.icon;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "relative inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium transition-colors duration-[150ms] cursor-pointer whitespace-nowrap -mb-px",
              active
                ? "text-[var(--brand)] font-semibold"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            {Icon && (
              <span className="relative inline-flex w-4 h-4 items-center justify-center shrink-0">
                <Icon
                  size={16}
                  weight={active ? "duotone" : "regular"}
                  className={cn(
                    "transition-colors duration-[150ms]",
                    active ? "text-[var(--brand)]" : "text-[var(--text-secondary)]"
                  )}
                />
              </span>
            )}
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <bdi
                dir="ltr"
                style={{ direction: "ltr", unicodeBidi: "isolate" }}
                className={cn(
                  "px-1.5 py-0.25 text-[11px] font-mono tabular-nums rounded-[var(--radius-pill)] transition-colors duration-[150ms]",
                  active
                    ? "bg-[var(--brand-subtle)] text-[var(--brand)]"
                    : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                )}
              >
                {opt.count}
              </bdi>
            )}

            {/* Signature slanted-ends violet dash sliding to active tab */}
            {active && (
              <motion.span
                layoutId={`mk-tab-dash-${layoutGroupId}`}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="mk-slanted-dash absolute inset-x-2 bottom-0 h-[3px] bg-[var(--brand)]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
