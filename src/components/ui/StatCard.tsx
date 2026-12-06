"use client";

import React from "react";
import {
  TrendUp as TrendingUp,
  TrendDown as TrendingDown,
} from "@phosphor-icons/react";
import { formatCurrency } from "@/lib/utils";
import { useERP } from "@/context/erp-context";
import { Currency } from "@/types/erp";
import { BdiCode } from "@/components/ui/primitives/Numeric";

interface StatCardProps {
  titleAr: string;
  titleEn: string;
  value: number | string;
  isCurrency?: boolean;
  currency?: Currency;
  changePercent?: number;
  icon?: React.ElementType;
  color?: "emerald" | "blue" | "amber" | "rose" | "purple";
  subtitle?: string;
}

/**
 * Quiet, border-only StatCard — removes decorative colored icon boxes,
 * keeps values tabular in --text-primary, color only for meaningful change deltas.
 */
export default function StatCard({
  titleAr,
  titleEn,
  value,
  isCurrency = false,
  currency,
  changePercent,
  subtitle,
}: StatCardProps) {
  const { locale, organization } = useERP();
  const isAr = locale === "ar";
  const curr: Currency = currency || organization.currency;

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] px-4 py-3.5 transition-colors duration-[150ms] hover:border-[var(--border-strong)]">
      <div className="text-[12px] font-medium text-[var(--text-secondary)]">
        {isAr ? titleAr : titleEn}
      </div>

      <div className="flex items-baseline justify-between gap-2 mt-1">
        <div className="text-[20px] font-semibold text-[var(--text-primary)] tracking-tight">
          <BdiCode>
            {typeof value === "number" && isCurrency ? formatCurrency(value, curr, locale) : value}
          </BdiCode>
        </div>
        {changePercent !== undefined && (
          <div
            className={
              "inline-flex items-center gap-1 text-[12px] font-semibold " +
              (changePercent >= 0 ? "text-[var(--positive)]" : "text-[var(--negative)]")
            }
          >
            {changePercent >= 0 ? (
              <TrendingUp size={13} weight="bold" />
            ) : (
              <TrendingDown size={13} weight="bold" />
            )}
            <BdiCode>{Math.abs(changePercent)}%</BdiCode>
          </div>
        )}
      </div>

      {subtitle && (
        <div className="text-[12px] text-[var(--text-muted)] mt-1">{subtitle}</div>
      )}
    </div>
  );
}
