"use client";

import React, { useState } from "react";
import Link from "next/link";
import { cn, formatNumber } from "@/lib/utils";
import { formatCompactNumber, formatCompactNumberParts } from "@/lib/format-human";
import { Language } from "@/types/erp";
import { BdiCode, Amount } from "./Numeric";
import { Tabs, TabOption } from "./Tabs";
import { Drawer } from "./Drawer";
import { Badge } from "./Badge";
import { TwoDotsMark } from "./BrandMotifs";
import {
  ArrowUp,
  ArrowDown,
  X,
  Clock,
  ArrowLeft,
} from "@phosphor-icons/react";

/* ============================================================================
 * 1. SPARKLINE (30-day inline SVG, 2px monotone-like path, 8% flat area fill)
 * ========================================================================== */
export function Sparkline({
  data,
  tone = "brand",
  width = 84,
  height = 28,
  className,
}: {
  data: number[];
  tone?: "brand" | "positive" | "negative" | "neutral";
  width?: number;
  height?: number;
  className?: string;
}) {
  const safe = data.length >= 2 ? data : [0, ...(data.length ? data : [0])];
  const min = Math.min(...safe);
  const max = Math.max(...safe);
  const range = max - min || 1;
  const padY = 3;
  const innerH = height - padY * 2;
  const stepX = width / Math.max(1, safe.length - 1);

  const pts = safe.map((v, idx) => ({
    x: Number((idx * stepX).toFixed(1)),
    y: Number((padY + innerH - ((v - min) / range) * innerH).toFixed(1)),
  }));

  const lineD = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
  const areaD = `${lineD} L ${width} ${height} L 0 ${height} Z`;

  const strokeColor =
    tone === "positive"
      ? "var(--positive)"
      : tone === "negative"
      ? "var(--negative)"
      : tone === "neutral"
      ? "var(--text-muted)"
      : "var(--brand)";

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0 overflow-visible", className)}
    >
      <path d={areaD} fill={strokeColor} fillOpacity={0.08} />
      <path
        d={lineD}
        stroke={strokeColor}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ============================================================================
 * 2. SUMMARY STRIP (3-4 metrics max, compact + exact tooltip, delta, sparkline)
 * ========================================================================== */
export interface SummaryMetric {
  id: string;
  label: string;
  value: number;
  exactLabel?: string;
  unitSuffix?: string;
  deltaPercent?: number | null;
  deltaInvert?: boolean; // e.g. for receivables or expenses where lower is better
  sparkline?: number[];
  caption?: string;
  href?: string;
  onClick?: () => void;
}

export function SummaryStrip({
  metrics,
  locale = "ar",
  className,
}: {
  metrics: SummaryMetric[];
  locale?: Language;
  className?: string;
}) {
  const colsClass =
    metrics.length === 3
      ? "grid-cols-1 sm:grid-cols-3"
      : metrics.length === 2
      ? "grid-cols-1 sm:grid-cols-2"
      : "grid-cols-2 lg:grid-cols-4";

  return (
    <div
      className={cn(
        "bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] grid divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[var(--border)] overflow-hidden",
        colsClass,
        className
      )}
    >
      {metrics.map((m) => {
        const hasDelta = m.deltaPercent !== undefined && m.deltaPercent !== null && Number.isFinite(m.deltaPercent);
        const delta = hasDelta ? Math.round(m.deltaPercent!) : 0;
        const isGood = m.deltaInvert ? delta <= 0 : delta >= 0;
        const compact = formatCompactNumber(m.value, locale);
        const exactTooltip =
          m.exactLabel || `${formatNumber(m.value, 2)}${m.unitSuffix ? ` ${m.unitSuffix}` : ""}`;

        const inner = (
          <div className="px-5 py-4 flex items-end justify-between gap-3 h-full">
            <div className="min-w-0 space-y-1">
              <div className="text-[12px] font-normal text-[var(--text-secondary)] truncate">
                {m.label}
              </div>

              <div
                title={exactTooltip}
                className="flex items-baseline gap-1.5 flex-wrap"
              >
                <span className="text-[22px] font-semibold text-[var(--text-primary)] leading-tight tabular-nums">
                  {locale === "ar" ? (
                    (() => {
                      const parts = formatCompactNumberParts(m.value, locale);
                      return (
                        <span dir="rtl" style={{ unicodeBidi: "isolate" }}>
                          <bdi dir="ltr">{parts.numberText}</bdi>
                          {parts.suffix ? ` ${parts.suffix}` : ""}
                        </span>
                      );
                    })()
                  ) : (
                    <BdiCode>{compact}</BdiCode>
                  )}
                </span>
                {m.unitSuffix && (
                  <span className="text-[12px] font-normal text-[var(--text-muted)]">
                    {m.unitSuffix}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-[11.5px] min-h-[18px]">
                {hasDelta && delta !== 0 ? (
                  <span
                    className={cn(
                      "inline-flex items-center gap-0.5 font-medium",
                      isGood ? "text-[var(--positive)]" : "text-[var(--negative)]"
                    )}
                  >
                    {delta > 0 ? <ArrowUp size={11} weight="bold" /> : <ArrowDown size={11} weight="bold" />}
                    <BdiCode>{Math.abs(delta)}%</BdiCode>
                  </span>
                ) : null}
                {m.caption && (
                  <span className="text-[var(--text-muted)] truncate">{m.caption}</span>
                )}
              </div>
            </div>

            {m.sparkline && m.sparkline.length > 1 && (
              <Sparkline
                data={m.sparkline}
                tone={hasDelta && delta !== 0 ? (isGood ? "positive" : "negative") : "brand"}
              />
            )}
          </div>
        );

        if (m.href) {
          return (
            <Link
              key={m.id}
              href={m.href}
              className="block hover:bg-[var(--bg-subtle)]/60 transition-colors duration-[150ms]"
            >
              {inner}
            </Link>
          );
        }

        if (m.onClick) {
          return (
            <button
              key={m.id}
              type="button"
              onClick={m.onClick}
              className="block text-start hover:bg-[var(--bg-subtle)]/60 transition-colors duration-[150ms] cursor-pointer"
            >
              {inner}
            </button>
          );
        }

        return <div key={m.id}>{inner}</div>;
      })}
    </div>
  );
}

/* ============================================================================
 * 3. DISTRIBUTION BAR (One horizontal stacked bar for status split)
 * ========================================================================== */
export interface DistributionSegment {
  id: string;
  label: string;
  value: number;
  count?: number;
  tone: "positive" | "warning" | "negative" | "brand" | "muted";
  onClick?: () => void;
}

const SEG_COLOR: Record<DistributionSegment["tone"], string> = {
  positive: "bg-[var(--positive)]",
  warning: "bg-[var(--warning)]",
  negative: "bg-[var(--negative)]",
  brand: "bg-[var(--brand)]",
  muted: "bg-[var(--border-strong)]",
};

export function DistributionBar({
  segments,
  activeId,
  emptyLabel,
  className,
}: {
  segments: DistributionSegment[];
  activeId?: string;
  emptyLabel?: string;
  className?: string;
}) {
  const total = segments.reduce((s, seg) => s + Math.max(0, seg.value), 0);
  if (total <= 0) {
    if (!emptyLabel) return null;
    return (
      <div className={cn("space-y-2", className)}>
        <div className="h-2 w-full rounded-[4px] bg-[var(--bg-subtle)]" />
        <div className="text-[12px] text-[var(--text-muted)]">{emptyLabel}</div>
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", className)}>
      <div className="h-2 w-full rounded-[4px] bg-[var(--bg-subtle)] overflow-hidden flex gap-[2px]">
        {segments.map((seg) => {
          const pct = (Math.max(0, seg.value) / total) * 100;
          if (pct <= 0) return null;
          const isDimmed = activeId && activeId !== "all" && activeId !== seg.id;
          return (
            <button
              key={seg.id}
              type="button"
              onClick={seg.onClick}
              title={`${seg.label}: ${formatNumber(seg.count ?? seg.value)} (${Math.round(pct)}%)`}
              style={{ width: `${Math.max(pct, 2)}%` }}
              className={cn(
                "h-full transition-opacity duration-[150ms]",
                SEG_COLOR[seg.tone],
                seg.onClick ? "cursor-pointer" : "cursor-default",
                isDimmed ? "opacity-30" : "opacity-100"
              )}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--text-secondary)]">
        {segments.map((seg) => {
          const pct = Math.round((Math.max(0, seg.value) / total) * 100);
          return (
            <button
              key={seg.id}
              type="button"
              onClick={seg.onClick}
              className={cn(
                "inline-flex items-center gap-1.5 transition-opacity duration-[150ms]",
                seg.onClick && "cursor-pointer hover:text-[var(--text-primary)]",
                activeId && activeId !== "all" && activeId !== seg.id && "opacity-45"
              )}
            >
              <span className={cn("w-2 h-2 rounded-full shrink-0", SEG_COLOR[seg.tone])} />
              <span>{seg.label}</span>
              <BdiCode className="text-[11.5px] font-medium text-[var(--text-primary)]">
                {formatNumber(seg.count ?? seg.value)}
              </BdiCode>
              <BdiCode className="text-[11px] text-[var(--text-muted)]">({pct}%)</BdiCode>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. SMART VIEWS (URL-friendly tabs with counts)
 * ========================================================================== */
export function SmartViews<T extends string>({
  views,
  activeView,
  onChange,
  className,
}: {
  views: TabOption<T>[];
  activeView: T;
  onChange: (view: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("border-b border-[var(--border)] overflow-x-auto", className)}>
      <Tabs options={views} value={activeView} onChange={onChange} className="border-b-0" />
    </div>
  );
}

/* ============================================================================
 * 5. DETAIL DRAWER (Progressive disclosure for row inspection)
 * ========================================================================== */
export function DetailDrawer({
  isOpen,
  onClose,
  title,
  code,
  status,
  actions,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  code?: string;
  status?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={code}
      widthClass="max-w-xl"
      footer={actions}
    >
      <div className="space-y-5">
        {status && <div className="flex items-center gap-2">{status}</div>}
        {children}
      </div>
    </Drawer>
  );
}

/* ============================================================================
 * 6. STOCK GAUGE (Current vs Reorder Point vs Max + Calm Status Dot)
 * ========================================================================== */
export function StockGauge({
  current,
  reorderPoint,
  maxStock,
  suppressRedText = false,
  tooltip,
}: {
  current: number;
  reorderPoint: number;
  maxStock?: number;
  suppressRedText?: boolean;
  tooltip?: string;
}) {
  const safeMax = Math.max(maxStock || reorderPoint * 3 || 20, current, 1);
  const pct = Math.max(0, Math.min(100, Math.round((Math.max(0, current) / safeMax) * 100)));
  const markerPct = Math.max(6, Math.min(92, Math.round((Math.max(1, reorderPoint) / safeMax) * 100)));

  const isNegative = current < 0;
  const isLow = !isNegative && current <= reorderPoint;

  const dotColor = isNegative
    ? "bg-[var(--negative)]"
    : isLow
    ? "bg-[var(--warning)]"
    : "bg-[var(--positive)]";

  const barColor = isNegative
    ? "bg-[var(--negative)]"
    : isLow
    ? "bg-[var(--warning)]"
    : "bg-[var(--brand)]";

  return (
    <div title={tooltip} className="inline-flex flex-col gap-1 min-w-[104px]">
      <div className="flex items-center justify-between gap-2 text-[12px]">
        <span className="inline-flex items-center gap-1.5">
          <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", dotColor)} />
          <BdiCode
            className={cn(
              "font-semibold",
              isNegative && !suppressRedText
                ? "text-[var(--negative)]"
                : isLow
                ? "text-[var(--warning)]"
                : "text-[var(--text-primary)]"
            )}
          >
            {formatNumber(current)}
          </BdiCode>
        </span>
        <BdiCode className="text-[10.5px] text-[var(--text-muted)]">
          /{formatNumber(reorderPoint)}
        </BdiCode>
      </div>

      <div className="relative h-1.5 w-full rounded-[3px] bg-[var(--bg-subtle)] overflow-visible">
        <div
          style={{ width: `${isNegative ? 100 : pct}%` }}
          className={cn(
            "h-full rounded-[3px] transition-[width] duration-[200ms]",
            isNegative ? "bg-[var(--negative-subtle)] border border-[var(--negative)]" : barColor
          )}
        />
        {!isNegative && (
          <span
            aria-hidden="true"
            style={{ insetInlineStart: `${markerPct}%` }}
            className="absolute -top-0.5 -bottom-0.5 w-[1.5px] bg-[var(--text-muted)]"
          />
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 7. PAYMENT PROGRESS (Thin Paid/Total Bar + Optional Overdue Days Badge)
 * ========================================================================== */
export function PaymentProgress({
  paid,
  total,
  overdueDays = 0,
  isAr = true,
}: {
  paid: number;
  total: number;
  overdueDays?: number;
  isAr?: boolean;
}) {
  const safeTotal = Math.max(0, Number(total) || 0);
  const safePaid = Math.max(0, Math.min(safeTotal, Number(paid) || 0));
  const pct = safeTotal > 0 ? Math.round((safePaid / safeTotal) * 100) : 0;
  const isFull = pct >= 100;
  const isOverdue = !isFull && overdueDays > 0;

  return (
    <div className="inline-flex flex-col gap-1 min-w-[116px]">
      <div className="flex items-center justify-between gap-2 text-[11.5px]">
        <BdiCode
          className={cn(
            "font-medium",
            isFull
              ? "text-[var(--positive)]"
              : isOverdue
              ? "text-[var(--negative)]"
              : "text-[var(--text-secondary)]"
          )}
        >
          {pct}%
        </BdiCode>
        {isOverdue ? (
          <Badge tone="danger" className="px-1.5 py-0 text-[10.5px]">
            {isAr ? `متأخرة ${overdueDays} يوم` : `${overdueDays}d overdue`}
          </Badge>
        ) : isFull ? (
          <span className="text-[11px] text-[var(--positive)]">{isAr ? "مسددة" : "Paid"}</span>
        ) : null}
      </div>
      <div className="h-1.5 w-full rounded-[3px] bg-[var(--bg-subtle)] overflow-hidden">
        <div
          style={{ width: `${pct}%` }}
          className={cn(
            "h-full rounded-[3px] transition-[width] duration-[200ms]",
            isFull
              ? "bg-[var(--positive)]"
              : isOverdue
              ? "bg-[var(--negative)]"
              : "bg-[var(--brand)]"
          )}
        />
      </div>
    </div>
  );
}

/* ============================================================================
 * 8. AGING BAR (0-30 / 31-60 / 61-90 / 90+ stacked horizontal clickable bar)
 * ========================================================================== */
export interface AgingBucket {
  id: "0-30" | "31-60" | "61-90" | "90+";
  label: string;
  amount: number;
  count: number;
}

const AGING_STYLES: Record<AgingBucket["id"], string> = {
  "0-30": "bg-[var(--brand)]",
  "31-60": "bg-[var(--brand)]/55",
  "61-90": "bg-[var(--warning)]",
  "90+": "bg-[var(--negative)]",
};

export function AgingBar({
  buckets,
  activeBucket,
  onSelectBucket,
  showRows = true,
  currencyLabel,
}: {
  buckets: AgingBucket[];
  activeBucket?: AgingBucket["id"] | null;
  onSelectBucket?: (id: AgingBucket["id"] | null) => void;
  showRows?: boolean;
  currencyLabel?: string;
}) {
  const total = buckets.reduce((s, b) => s + Math.max(0, b.amount), 0);

  return (
    <div className="space-y-3">
      {/* Stacked Bar */}
      <div className="h-2.5 w-full rounded-[4px] bg-[var(--bg-subtle)] overflow-hidden flex gap-[2px]">
        {total > 0 &&
          buckets.map((b) => {
            const pct = (Math.max(0, b.amount) / total) * 100;
            if (pct <= 0) return null;
            const dimmed = activeBucket && activeBucket !== b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBucket?.(activeBucket === b.id ? null : b.id)}
                title={`${b.label}: ${formatNumber(b.amount, 2)} (${Math.round(pct)}%)`}
                style={{ width: `${Math.max(pct, 3)}%` }}
                className={cn(
                  "h-full transition-opacity duration-[150ms]",
                  AGING_STYLES[b.id],
                  onSelectBucket ? "cursor-pointer" : "cursor-default",
                  dimmed ? "opacity-30" : "opacity-100"
                )}
              />
            );
          })}
      </div>

      {/* Breakdown Rows */}
      {showRows && (
        <div className="space-y-1.5">
          {buckets.map((b) => {
            const pct = total > 0 ? Math.round((Math.max(0, b.amount) / total) * 100) : 0;
            const isSelected = activeBucket === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBucket?.(isSelected ? null : b.id)}
                className={cn(
                  "w-full px-2.5 py-1.5 rounded-[var(--radius-sm)] flex items-center justify-between gap-2 text-[12.5px] transition-colors duration-[120ms]",
                  onSelectBucket && "cursor-pointer hover:bg-[var(--bg-subtle)]",
                  isSelected && "bg-[var(--brand-subtle)]"
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className={cn("w-2 h-2 rounded-full shrink-0", AGING_STYLES[b.id])} />
                  <span className="text-[var(--text-primary)] truncate">{b.label}</span>
                  <BdiCode className="text-[11px] text-[var(--text-muted)]">({b.count})</BdiCode>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <Amount value={b.amount} className="font-semibold text-[12.5px]" />
                  {currencyLabel && (
                    <span className="text-[11px] text-[var(--text-muted)]">{currencyLabel}</span>
                  )}
                  <BdiCode className="text-[11px] text-[var(--text-muted)] w-8 text-end">
                    {pct}%
                  </BdiCode>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 9. INSIGHT LIST ("يحتاج انتباهك" prioritized, actionable, dismissable/snoozable)
 * ========================================================================== */
export interface ActionInsightItem {
  id: string;
  severity: "critical" | "warning" | "info";
  icon: React.ElementType;
  content: React.ReactNode;
  actionLabel: string;
  actionHref?: string;
  onAction?: () => void;
}

export function InsightList({
  title,
  items,
  isAr = true,
  storageKey = "mokhalasa_dismissed_insights_v1",
  emptyMessage,
}: {
  title: string;
  items: ActionInsightItem[];
  isAr?: boolean;
  storageKey?: string;
  emptyMessage?: string;
}) {
  const [hiddenIds, setHiddenIds] = useState<Record<string, number>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const now = Date.now();
  const visibleItems = items.filter((item) => {
    const until = hiddenIds[item.id];
    return !until || until < now;
  });

  const hideItem = (id: string, hours: number) => {
    const next = { ...hiddenIds, [id]: Date.now() + hours * 3600_000 };
    setHiddenIds(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  };

  const restoreAll = () => {
    setHiddenIds({});
    try {
      localStorage.removeItem(storageKey);
    } catch {}
  };

  const hiddenCount = items.length - visibleItems.length;

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">{title}</h2>
          {visibleItems.length > 0 && (
            <BdiCode className="px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--brand-subtle)] text-[var(--brand)] text-[11px] font-semibold">
              {visibleItems.length}
            </BdiCode>
          )}
        </div>
        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={restoreAll}
            className="text-[12px] text-[var(--text-secondary)] hover:text-[var(--brand)] cursor-pointer transition-colors"
          >
            {isAr ? `إظهار المؤجل (${hiddenCount})` : `Show snoozed (${hiddenCount})`}
          </button>
        )}
      </div>

      {visibleItems.length === 0 ? (
        <div className="px-4 py-7 text-center flex flex-col items-center gap-1.5">
          <TwoDotsMark size={6} tone="brand" className="opacity-70" />
          <p className="text-[13px] text-[var(--text-secondary)]">
            {emptyMessage || (isAr ? "كل الأمور تحت السيطرة — لا توجد تنبيهات عاجلة." : "All clear — no urgent items right now.")}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border)]">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const iconColor =
              item.severity === "critical"
                ? "text-[var(--negative)]"
                : item.severity === "warning"
                ? "text-[var(--warning)]"
                : "text-[var(--brand)]";

            return (
              <div
                key={item.id}
                className="group px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-[var(--bg-subtle)]/60 transition-colors duration-[150ms]"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <Icon size={18} weight="duotone" className={cn("shrink-0", iconColor)} />
                  <p className="text-[13.5px] text-[var(--text-primary)] leading-snug">
                    {item.content}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {item.actionHref ? (
                    <Link
                      href={item.actionHref}
                      className="h-7.5 px-3 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors duration-[120ms]"
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowLeft size={12} weight="regular" className="icon-directional text-[var(--text-muted)]" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={item.onAction}
                      className="h-7.5 px-3 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-[120ms]"
                    >
                      <span>{item.actionLabel}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => hideItem(item.id, 24)}
                    title={isAr ? "تأجيل ليوم واحد" : "Snooze 24h"}
                    aria-label={isAr ? "تأجيل ليوم واحد" : "Snooze 24h"}
                    className="h-7 w-7 inline-flex items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity duration-[150ms] cursor-pointer"
                  >
                    <Clock size={14} weight="regular" />
                  </button>
                  <button
                    type="button"
                    onClick={() => hideItem(item.id, 24 * 7)}
                    title={isAr ? "تجاهل" : "Dismiss"}
                    aria-label={isAr ? "تجاهل" : "Dismiss"}
                    className="h-7 w-7 inline-flex items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity duration-[150ms] cursor-pointer"
                  >
                    <X size={14} weight="regular" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
