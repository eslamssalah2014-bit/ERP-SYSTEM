"use client";

import React, { useState } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { cn, formatNumber } from "@/lib/utils";
import { formatCompactNumber } from "@/lib/format-human";
import { usePrefersReducedMotion } from "@/lib/motion";
import { Language } from "@/types/erp";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { AgingBar, AgingBucket } from "@/components/ui/primitives/InsightPrimitives";

/* ============================================================================
 * SHARED CUSTOM CHART THEME (Modern, non-Excel, max 3 colors, faint gridlines)
 * ========================================================================== */
export const ERP_CHART_THEME = {
  gridStroke: "var(--border)",
  gridOpacity: 0.6,
  tickStyle: { fill: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-mono-num)" },
  animDuration: 600,
  animEasing: "ease-out" as const,
};

/* ============================================================================
 * 1. CASH FLOW / SALES VS PURCHASES CHART
 *    Mode A: Smooth monotone lines (Sales in violet w/ 8% flat fill + Purchases in muted)
 *            with dashed "متوسط الفترة" reference line & "أعلى شهر" annotation.
 *    Mode B: Net Cash-Flow bars around zero line (positive up / negative down),
 *            hover dims other bars to 35%.
 * ========================================================================== */
export interface CashFlowPoint {
  label: string;
  sales: number;
  purchases: number;
  net: number;
}

export function CashFlowComparisonChart({
  data,
  currencyLabel,
  locale = "ar",
}: {
  data: CashFlowPoint[];
  currencyLabel: string;
  locale?: Language;
}) {
  const isAr = locale === "ar";
  const reduced = usePrefersReducedMotion();
  const [mode, setMode] = useState<"lines" | "net">("lines");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const avgSales =
    data.length > 0 ? data.reduce((s, d) => s + d.sales, 0) / data.length : 0;

  const peakPoint = data.reduce<CashFlowPoint | null>(
    (best, cur) => (!best || cur.sales > best.sales ? cur : best),
    null
  );

  const renderTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || payload.length === 0) return null;
    const idx = data.findIndex((d) => d.label === label);
    const prev = idx > 0 ? data[idx - 1] : null;
    const cur = data[idx];
    const salesDelta =
      prev && prev.sales > 0 && cur
        ? Math.round(((cur.sales - prev.sales) / prev.sales) * 100)
        : null;

    return (
      <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-md)] shadow-[var(--shadow-pop)] px-3.5 py-2.5 text-[12px] space-y-1.5 min-w-[180px]">
        <div className="flex items-center justify-between gap-3 pb-1 border-b border-[var(--border)]">
          <span className="font-semibold text-[var(--text-primary)]">{label}</span>
          {salesDelta !== null && (
            <BdiCode
              className={cn(
                "text-[11px] font-semibold",
                salesDelta >= 0 ? "text-[var(--positive)]" : "text-[var(--negative)]"
              )}
            >
              {salesDelta >= 0 ? `+${salesDelta}%` : `${salesDelta}%`}
            </BdiCode>
          )}
        </div>

        {mode === "lines" ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span className="w-2 h-2 rounded-full bg-[var(--brand)]" />
                {isAr ? "المبيعات" : "Sales"}
              </span>
              <BdiCode className="font-semibold text-[var(--text-primary)]">
                {formatNumber(cur?.sales || 0, 0)} {currencyLabel}
              </BdiCode>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span className="w-2 h-2 rounded-full bg-[var(--text-muted)]" />
                {isAr ? "المشتريات" : "Purchases"}
              </span>
              <BdiCode className="font-medium text-[var(--text-secondary)]">
                {formatNumber(cur?.purchases || 0, 0)} {currencyLabel}
              </BdiCode>
            </div>
            <div className="flex items-center justify-between gap-4 pt-1 border-t border-[var(--border)]">
              <span className="text-[var(--text-secondary)]">{isAr ? "صافي الفرق" : "Net"}</span>
              <BdiCode
                className={cn(
                  "font-semibold",
                  (cur?.net || 0) >= 0 ? "text-[var(--positive)]" : "text-[var(--negative)]"
                )}
              >
                {(cur?.net || 0) >= 0 ? "+" : ""}
                {formatNumber(cur?.net || 0, 0)}
              </BdiCode>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-4">
            <span className="text-[var(--text-secondary)]">{isAr ? "صافي التدفق" : "Net Flow"}</span>
            <BdiCode
              className={cn(
                "font-semibold",
                (cur?.net || 0) >= 0 ? "text-[var(--positive)]" : "text-[var(--negative)]"
              )}
            >
              {(cur?.net || 0) >= 0 ? "+" : ""}
              {formatNumber(cur?.net || 0, 0)} {currencyLabel}
            </BdiCode>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Header strip with direct series labels + view mode toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-4 text-[12px]">
          {mode === "lines" ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)] font-medium">
                <span className="w-3 h-[2px] bg-[var(--brand)] inline-block" />
                {isAr ? "المبيعات" : "Sales"}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span className="w-3 h-[2px] bg-[var(--text-muted)] inline-block" />
                {isAr ? "المشتريات" : "Purchases"}
              </span>
              {peakPoint && peakPoint.sales > 0 && (
                <span className="hidden sm:inline text-[11.5px] text-[var(--text-muted)]">
                  · {isAr ? "أعلى فترة:" : "Peak:"}{" "}
                  <strong className="text-[var(--brand)] font-semibold">{peakPoint.label}</strong>
                </span>
              )}
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 text-[var(--positive)] font-medium">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--positive)] inline-block" />
                {isAr ? "فائض تدفق" : "Net Positive"}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--negative)] font-medium">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--negative)] inline-block" />
                {isAr ? "عجز تدفق" : "Net Negative"}
              </span>
            </>
          )}
        </div>

        <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-[var(--bg-app)] border border-[var(--border)] text-[11.5px]">
          <button
            type="button"
            onClick={() => setMode("lines")}
            className={cn(
              "px-2.5 py-1 rounded-[6px] cursor-pointer transition-colors duration-[150ms]",
              mode === "lines"
                ? "bg-[var(--bg-surface)] text-[var(--brand)] font-semibold border border-[var(--border)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            {isAr ? "المبيعات والمشتريات" : "Sales vs Purchases"}
          </button>
          <button
            type="button"
            onClick={() => setMode("net")}
            className={cn(
              "px-2.5 py-1 rounded-[6px] cursor-pointer transition-colors duration-[150ms]",
              mode === "net"
                ? "bg-[var(--bg-surface)] text-[var(--brand)] font-semibold border border-[var(--border)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            {isAr ? "صافي التدفق" : "Net Cash Flow"}
          </button>
        </div>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {mode === "lines" ? (
            <ComposedChart data={data} margin={{ top: 14, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid
                horizontal
                vertical={false}
                stroke={ERP_CHART_THEME.gridStroke}
                strokeOpacity={ERP_CHART_THEME.gridOpacity}
                strokeDasharray="3 3"
              />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={ERP_CHART_THEME.tickStyle}
                dy={6}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tickCount={4}
                tick={ERP_CHART_THEME.tickStyle}
                tickFormatter={(v) => formatCompactNumber(Number(v), locale)}
                width={54}
              />
              <Tooltip content={renderTooltip} />
              {avgSales > 0 && (
                <ReferenceLine
                  y={avgSales}
                  stroke="var(--text-muted)"
                  strokeDasharray="4 4"
                  strokeOpacity={0.7}
                  label={{
                    value: isAr ? "متوسط الفترة" : "Avg",
                    position: "insideTopLeft",
                    fill: "var(--text-muted)",
                    fontSize: 10.5,
                  }}
                />
              )}
              <Area
                type="monotone"
                dataKey="sales"
                stroke="var(--brand)"
                strokeWidth={2}
                fill="var(--brand)"
                fillOpacity={0.08}
                dot={{ r: 3, fill: "var(--bg-surface)", stroke: "var(--brand)", strokeWidth: 2 }}
                activeDot={{ r: 4.5, fill: "var(--brand)", stroke: "var(--bg-surface)", strokeWidth: 2 }}
                isAnimationActive={!reduced}
                animationDuration={ERP_CHART_THEME.animDuration}
                animationEasing={ERP_CHART_THEME.animEasing}
              />
              <Line
                type="monotone"
                dataKey="purchases"
                stroke="var(--text-muted)"
                strokeWidth={1.75}
                strokeDasharray="4 3"
                dot={false}
                activeDot={{ r: 3.5, fill: "var(--text-muted)", stroke: "var(--bg-surface)", strokeWidth: 2 }}
                isAnimationActive={!reduced}
                animationDuration={ERP_CHART_THEME.animDuration}
                animationEasing={ERP_CHART_THEME.animEasing}
              />
            </ComposedChart>
          ) : (
            <BarChart
              data={data}
              margin={{ top: 14, right: 12, left: 4, bottom: 0 }}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <CartesianGrid
                horizontal
                vertical={false}
                stroke={ERP_CHART_THEME.gridStroke}
                strokeOpacity={ERP_CHART_THEME.gridOpacity}
                strokeDasharray="3 3"
              />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={ERP_CHART_THEME.tickStyle}
                dy={6}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tickCount={4}
                tick={ERP_CHART_THEME.tickStyle}
                tickFormatter={(v) => formatCompactNumber(Number(v), locale)}
                width={54}
              />
              <ReferenceLine y={0} stroke="var(--border-strong)" />
              <Tooltip content={renderTooltip} cursor={{ fill: "var(--bg-subtle)", fillOpacity: 0.45 }} />
              <Bar
                dataKey="net"
                maxBarSize={24}
                radius={[4, 4, 0, 0]}
                isAnimationActive={!reduced}
                animationDuration={ERP_CHART_THEME.animDuration}
                animationEasing={ERP_CHART_THEME.animEasing}
                onMouseEnter={(_, idx) => setHoveredIdx(idx)}
              >
                {data.map((entry, idx) => (
                  <Cell
                    key={`cell-${idx}`}
                    fill={entry.net >= 0 ? "var(--positive)" : "var(--negative)"}
                    fillOpacity={hoveredIdx === null || hoveredIdx === idx ? 1 : 0.35}
                  />
                ))}
              </Bar>
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. TOP PRODUCTS HORIZONTAL RANKED BARS (Direct value labels, hover dim 35%)
 * ========================================================================== */
export interface RankedBarItem {
  id: string;
  label: string;
  sublabel?: string;
  value: number;
}

export function TopProductsBarChart({
  items,
  currencyLabel,
  locale = "ar",
  onSelect,
}: {
  items: RankedBarItem[];
  currencyLabel: string;
  locale?: Language;
  onSelect?: (item: RankedBarItem) => void;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const maxVal = Math.max(...items.map((i) => i.value), 1);

  if (items.length === 0) {
    return (
      <div className="py-10 text-center text-[13px] text-[var(--text-secondary)]">
        {locale === "ar" ? "لا توجد مبيعات كافية في هذه الفترة" : "Not enough sales data yet"}
      </div>
    );
  }

  return (
    <div className="space-y-3" onMouseLeave={() => setHoveredId(null)}>
      {items.slice(0, 6).map((item, idx) => {
        const pct = Math.max(4, Math.round((item.value / maxVal) * 100));
        const dimmed = hoveredId !== null && hoveredId !== item.id;
        return (
          <button
            key={item.id}
            type="button"
            onMouseEnter={() => setHoveredId(item.id)}
            onClick={() => onSelect?.(item)}
            className={cn(
              "w-full text-start space-y-1 transition-opacity duration-[150ms]",
              onSelect && "cursor-pointer",
              dimmed ? "opacity-35" : "opacity-100"
            )}
          >
            <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
              <span className="font-medium text-[var(--text-primary)] truncate">
                {item.label}
              </span>
              <BdiCode
                title={`${formatNumber(item.value, 2)} ${currencyLabel}`}
                className="font-semibold text-[var(--text-primary)] shrink-0"
              >
                {formatCompactNumber(item.value, locale)}
              </BdiCode>
            </div>
            <div className="h-2 w-full rounded-[4px] bg-[var(--bg-subtle)] overflow-hidden">
              <div
                style={{ width: `${pct}%` }}
                className={cn(
                  "h-full rounded-[4px] transition-[width] duration-[500ms] ease-out",
                  idx === 0 ? "bg-[var(--brand)]" : "bg-[var(--brand)]/55"
                )}
              />
            </div>
          </button>
        );
      })}
    </div>
  );
}

/* ============================================================================
 * 3. RECEIVABLES AGING CHART (Interactive Stacked Horizontal Bar)
 * ========================================================================== */
export function ReceivablesAgingChart({
  buckets,
  currencyLabel,
  onSelectBucket,
}: {
  buckets: AgingBucket[];
  currencyLabel: string;
  onSelectBucket?: (bucketId: AgingBucket["id"] | null) => void;
}) {
  const [selected, setSelected] = useState<AgingBucket["id"] | null>(null);

  return (
    <AgingBar
      buckets={buckets}
      activeBucket={selected}
      onSelectBucket={(next) => {
        setSelected(next);
        onSelectBucket?.(next);
      }}
      currencyLabel={currencyLabel}
      showRows
    />
  );
}

/* ============================================================================
 * 4. PROFIT WATERFALL CHART (For Reports: Sales -> COGS -> Expenses -> Net)
 * ========================================================================== */
export function ProfitWaterfallChart({
  sales,
  cogs,
  expenses,
  locale = "ar",
  currencyLabel,
}: {
  sales: number;
  cogs: number;
  expenses: number;
  locale?: Language;
  currencyLabel: string;
}) {
  const isAr = locale === "ar";
  const net = sales - cogs - expenses;
  const maxVal = Math.max(sales, Math.abs(net), 1);

  const steps = [
    {
      id: "sales",
      label: isAr ? "المبيعات" : "Sales",
      value: sales,
      offsetPct: 0,
      widthPct: (sales / maxVal) * 100,
      tone: "bg-[var(--brand)]",
    },
    {
      id: "cogs",
      label: isAr ? "تكلفة البضاعة" : "COGS",
      value: -cogs,
      offsetPct: (Math.max(0, sales - cogs) / maxVal) * 100,
      widthPct: (Math.min(cogs, sales) / maxVal) * 100,
      tone: "bg-[var(--text-muted)]",
    },
    {
      id: "expenses",
      label: isAr ? "المصروفات" : "Expenses",
      value: -expenses,
      offsetPct: (Math.max(0, net) / maxVal) * 100,
      widthPct: (Math.min(expenses, Math.max(0, sales - cogs)) / maxVal) * 100,
      tone: "bg-[var(--warning)]",
    },
    {
      id: "net",
      label: isAr ? "صافي الربح" : "Net Profit",
      value: net,
      offsetPct: 0,
      widthPct: (Math.abs(net) / maxVal) * 100,
      tone: net >= 0 ? "bg-[var(--positive)]" : "bg-[var(--negative)]",
    },
  ];

  return (
    <div className="space-y-3">
      {steps.map((s) => (
        <div key={s.id} className="space-y-1">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="text-[var(--text-secondary)]">{s.label}</span>
            <BdiCode
              title={`${formatNumber(s.value, 2)} ${currencyLabel}`}
              className={cn(
                "font-semibold",
                s.id === "net"
                  ? s.value >= 0
                    ? "text-[var(--positive)]"
                    : "text-[var(--negative)]"
                  : "text-[var(--text-primary)]"
              )}
            >
              {s.value > 0 && s.id !== "sales" ? "+" : ""}
              {formatCompactNumber(s.value, locale)} {currencyLabel}
            </BdiCode>
          </div>
          <div className="relative h-2.5 w-full rounded-[4px] bg-[var(--bg-subtle)] overflow-hidden">
            <div
              style={{
                insetInlineStart: `${Math.max(0, Math.min(96, s.offsetPct))}%`,
                width: `${Math.max(3, Math.min(100, s.widthPct))}%`,
              }}
              className={cn("absolute top-0 bottom-0 rounded-[4px]", s.tone)}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ============================================================================
 * 5. SALES BY DAY HEATMAP (GitHub-style in clean violet intensity steps)
 * ========================================================================== */
export function SalesHeatmapChart({
  dailyTotals,
  currencyLabel,
  locale = "ar",
}: {
  dailyTotals: Array<{ date: string; amount: number }>;
  currencyLabel: string;
  locale?: Language;
}) {
  const max = Math.max(...dailyTotals.map((d) => d.amount), 1);

  return (
    <div className="flex flex-wrap gap-1" role="img" aria-label={locale === "ar" ? "خريطة المبيعات اليومية" : "Daily sales heatmap"}>
      {dailyTotals.map((day) => {
        const ratio = day.amount / max;
        const opacity =
          day.amount <= 0
            ? 0
            : ratio < 0.25
            ? 0.22
            : ratio < 0.5
            ? 0.45
            : ratio < 0.75
            ? 0.72
            : 1;
        return (
          <div
            key={day.date}
            title={`${day.date}: ${formatNumber(day.amount, 0)} ${currencyLabel}`}
            className="w-3.5 h-3.5 rounded-[3px] bg-[var(--bg-subtle)] overflow-hidden"
          >
            {opacity > 0 && (
              <div
                style={{ opacity }}
                className="w-full h-full bg-[var(--brand)]"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
