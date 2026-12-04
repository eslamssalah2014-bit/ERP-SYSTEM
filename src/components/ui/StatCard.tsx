"use client";

import React from "react";
import { LucideIcon, TrendingUp, TrendingDown } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { useERP } from "@/context/erp-context";
import { Currency } from "@/types/erp";

interface StatCardProps {
  titleAr: string;
  titleEn: string;
  value: number | string;
  isCurrency?: boolean;
  currency?: Currency;
  changePercent?: number;
  icon: LucideIcon;
  color?: "emerald" | "blue" | "amber" | "rose" | "purple";
  subtitle?: string;
}

export default function StatCard({
  titleAr,
  titleEn,
  value,
  isCurrency = false,
  currency,
  changePercent,
  icon: Icon,
  color = "emerald",
  subtitle
}: StatCardProps) {
  const { locale, organization } = useERP();
  const isAr = locale === "ar";
  const curr: Currency = currency || organization.currency;

  const colorStyles = {
    emerald: "bg-[var(--positive-subtle)] text-[var(--positive)] border-[var(--border-strong)]",
    blue: "bg-[var(--brand-subtle)] text-[var(--brand)] border-[var(--border-strong)]",
    amber: "bg-[var(--warning-subtle)] text-[var(--warning)] border-[var(--warning)]",
    rose: "bg-[var(--negative-subtle)] text-[var(--negative)] border-[var(--negative)]",
    purple: "bg-[var(--brand-subtle)] text-[var(--brand)] border-[var(--border-strong)]",
  }[color];

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 hover:border-[var(--border-strong)] transition-all">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">
          {isAr ? titleAr : titleEn}
        </span>
        <div className={"p-2.5 rounded-[var(--radius-sm)] border " + colorStyles}>
          <Icon className="w-5 h-5" />
        </div>
      </div>

      <div className="flex items-baseline justify-between">
        <div className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">
          {typeof value === "number" && isCurrency ? formatCurrency(value, curr, locale) : value}
        </div>
        {changePercent !== undefined && (
          <div
            className={"flex items-center gap-1 text-xs font-bold " + (
              changePercent >= 0 ? "text-[var(--positive)]" : "text-[var(--negative)]"
            )}
          >
            {changePercent >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
            <span>{Math.abs(changePercent)}%</span>
          </div>
        )}
      </div>

      {subtitle && (
        <div className="text-xs text-[var(--text-secondary)] mt-2 font-medium">
          {subtitle}
        </div>
      )}
    </div>
  );
}
