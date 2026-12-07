"use client";

import React, { useState, useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  ComposedChart,
  Area,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  PieChart,
  Pie,
  Sector,
} from "recharts";
import { cn, formatNumber } from "@/lib/utils";
import { formatCompactNumber } from "@/lib/format-human";
import { usePrefersReducedMotion } from "@/lib/motion";
import { Language } from "@/types/erp";
import { BdiCode } from "@/components/ui/primitives/Numeric";

/* ============================================================================
 * 1. SALES VS PURCHASES — 12 MONTHS CHART
 *    - Segmented toggle in header: أعمدة / خطوط
 *    - Sales = var(--brand), Purchases = var(--text-muted)
 *    - No vertical gridlines, max 3 faint horizontal gridlines, compact ticks
 *    - Hover highlights one month & dims the rest
 *    - Dashed reference line for monthly average with label
 *    - Custom tooltip: sales, purchases, difference, % change
 * ========================================================================== */
export interface MonthlyComparisonPoint {
  monthKey: string;
  label: string;
  sales: number;
  purchases: number;
}

export function SalesVsPurchases12MChart({
  title,
  subtitle,
  data,
  currencyLabel,
  locale = "ar",
  className,
}: {
  title: string;
  subtitle?: string;
  data: MonthlyComparisonPoint[];
  currencyLabel: string;
  locale?: Language;
  className?: string;
}) {
  const isAr = locale === "ar";
  const reduced = usePrefersReducedMotion();
  const [mode, setMode] = useState<"bars" | "lines">("bars");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const avgSales = useMemo(() => {
    const activeMonths = data.filter((d) => d.sales > 0);
    if (activeMonths.length === 0) return 0;
    return activeMonths.reduce((s, d) => s + d.sales, 0) / activeMonths.length;
  }, [data]);

  const hasAnyData = useMemo(
    () => data.some((d) => d.sales > 0 || d.purchases > 0),
    [data]
  );

  const renderTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || payload.length === 0) return null;
    const idx = data.findIndex((d) => d.label === label);
    const cur = idx >= 0 ? data[idx] : null;
    const prev = idx > 0 ? data[idx - 1] : null;
    if (!cur) return null;

    const diff = cur.sales - cur.purchases;
    const pctChange =
      prev && prev.sales > 0
        ? Math.round(((cur.sales - prev.sales) / prev.sales) * 100)
        : null;

    return (
      <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-md)] shadow-[var(--shadow-pop)] px-3.5 py-2.5 text-[12px] space-y-1.5 min-w-[196px]">
        <div className="flex items-center justify-between gap-3 pb-1 border-b border-[var(--border)]">
          <span className="font-semibold text-[var(--text-primary)]">{cur.label}</span>
          {pctChange !== null && (
            <BdiCode
              className={cn(
                "text-[11px] font-semibold",
                pctChange >= 0 ? "text-[var(--positive)]" : "text-[var(--negative)]"
              )}
            >
              {pctChange >= 0 ? `+${pctChange}%` : `${pctChange}%`}
            </BdiCode>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-2 h-2 rounded-full bg-[var(--brand)] shrink-0" />
              {isAr ? "المبيعات" : "Sales"}
            </span>
            <BdiCode className="font-semibold text-[var(--text-primary)]">
              {formatNumber(cur.sales, 0)} {currencyLabel}
            </BdiCode>
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-2 h-2 rounded-full bg-[var(--text-muted)] shrink-0" />
              {isAr ? "المشتريات" : "Purchases"}
            </span>
            <BdiCode className="font-medium text-[var(--text-secondary)]">
              {formatNumber(cur.purchases, 0)} {currencyLabel}
            </BdiCode>
          </div>

          <div className="flex items-center justify-between gap-4 pt-1 border-t border-[var(--border)]">
            <span className="text-[var(--text-secondary)]">
              {isAr ? "الفرق" : "Difference"}
            </span>
            <BdiCode
              className={cn(
                "font-semibold",
                diff >= 0 ? "text-[var(--positive)]" : "text-[var(--negative)]"
              )}
            >
              {diff >= 0 ? "+" : ""}
              {formatNumber(diff, 0)} {currencyLabel}
            </BdiCode>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section
      className={cn(
        "bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 flex flex-col justify-between h-[360px] xl:h-[440px]",
        className
      )}
    >
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3 shrink-0">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)] leading-snug">
            {title}
          </h2>
          {subtitle && (
            <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3">
          {/* Compact Legend */}
          <div className="hidden sm:flex items-center gap-3 text-[12px]">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)] font-medium">
              <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--brand)] inline-block" />
              {isAr ? "المبيعات" : "Sales"}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--text-muted)] inline-block" />
              {isAr ? "المشتريات" : "Purchases"}
            </span>
          </div>

          {/* Segmented Switch: أعمدة / خطوط */}
          <div
            role="group"
            aria-label={isAr ? "نمط الرسم البياني" : "Chart style"}
            className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-[var(--bg-app)] border border-[var(--border)] text-[12px]"
          >
            <button
              type="button"
              onClick={() => setMode("bars")}
              aria-pressed={mode === "bars"}
              className={cn(
                "px-2.5 py-1 rounded-[6px] cursor-pointer transition-colors duration-[150ms]",
                mode === "bars"
                  ? "bg-[var(--bg-surface)] text-[var(--brand)] font-semibold border border-[var(--border)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {isAr ? "أعمدة" : "Bars"}
            </button>
            <button
              type="button"
              onClick={() => setMode("lines")}
              aria-pressed={mode === "lines"}
              className={cn(
                "px-2.5 py-1 rounded-[6px] cursor-pointer transition-colors duration-[150ms]",
                mode === "lines"
                  ? "bg-[var(--bg-surface)] text-[var(--brand)] font-semibold border border-[var(--border)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {isAr ? "خطوط" : "Lines"}
            </button>
          </div>
        </div>
      </div>

      {/* Chart Body */}
      {!hasAnyData ? (
        <div className="flex-1 flex items-center justify-center text-[13px] text-[var(--text-muted)]">
          {isAr ? "لا توجد بيانات لهذه الفترة" : "No data for this period"}
        </div>
      ) : (
        <div className="flex-1 min-h-0 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {mode === "bars" ? (
              <BarChart
                data={data}
                margin={{ top: 18, right: 8, left: 4, bottom: 2 }}
                barGap={3}
                barCategoryGap="26%"
                onMouseMove={(state: any) => {
                  if (typeof state?.activeTooltipIndex === "number") {
                    setHoveredIdx(state.activeTooltipIndex);
                  }
                }}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                <CartesianGrid
                  horizontal
                  vertical={false}
                  stroke="var(--border)"
                  strokeOpacity={0.55}
                />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  dy={6}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickCount={4}
                  width={54}
                  tickFormatter={(v) => formatCompactNumber(Number(v) || 0, locale)}
                  tick={{
                    fill: "var(--text-muted)",
                    fontSize: 11,
                    fontFamily: "var(--font-mono-num)",
                  }}
                />
                <Tooltip
                  content={renderTooltip}
                  cursor={{ fill: "var(--bg-subtle)", fillOpacity: 0.45 }}
                />

                {avgSales > 0 && (
                  <ReferenceLine
                    y={avgSales}
                    stroke="var(--brand)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.55}
                    label={{
                      value: isAr
                        ? `المتوسط: ${formatCompactNumber(avgSales, locale)}`
                        : `Avg: ${formatCompactNumber(avgSales, locale)}`,
                      position: "insideTopRight",
                      fill: "var(--brand)",
                      fontSize: 11,
                    }}
                  />
                )}

                <Bar
                  dataKey="sales"
                  name={isAr ? "المبيعات" : "Sales"}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={14}
                  isAnimationActive={!reduced}
                  animationDuration={600}
                  animationEasing="ease-out"
                >
                  {data.map((entry, idx) => (
                    <Cell
                      key={`s-${entry.monthKey}`}
                      fill="var(--brand)"
                      fillOpacity={hoveredIdx === null || hoveredIdx === idx ? 1 : 0.25}
                    />
                  ))}
                </Bar>

                <Bar
                  dataKey="purchases"
                  name={isAr ? "المشتريات" : "Purchases"}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={14}
                  isAnimationActive={!reduced}
                  animationDuration={600}
                  animationEasing="ease-out"
                >
                  {data.map((entry, idx) => (
                    <Cell
                      key={`p-${entry.monthKey}`}
                      fill="var(--text-muted)"
                      fillOpacity={hoveredIdx === null || hoveredIdx === idx ? 0.72 : 0.2}
                    />
                  ))}
                </Bar>
              </BarChart>
            ) : (
              <ComposedChart
                data={data}
                margin={{ top: 18, right: 8, left: 4, bottom: 2 }}
              >
                <CartesianGrid
                  horizontal
                  vertical={false}
                  stroke="var(--border)"
                  strokeOpacity={0.55}
                />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  dy={6}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickCount={4}
                  width={54}
                  tickFormatter={(v) => formatCompactNumber(Number(v) || 0, locale)}
                  tick={{
                    fill: "var(--text-muted)",
                    fontSize: 11,
                    fontFamily: "var(--font-mono-num)",
                  }}
                />
                <Tooltip
                  content={renderTooltip}
                  cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 3" }}
                />

                {avgSales > 0 && (
                  <ReferenceLine
                    y={avgSales}
                    stroke="var(--brand)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.55}
                    label={{
                      value: isAr
                        ? `المتوسط: ${formatCompactNumber(avgSales, locale)}`
                        : `Avg: ${formatCompactNumber(avgSales, locale)}`,
                      position: "insideTopRight",
                      fill: "var(--brand)",
                      fontSize: 11,
                    }}
                  />
                )}

                <Area
                  type="monotone"
                  dataKey="sales"
                  name={isAr ? "المبيعات" : "Sales"}
                  stroke="var(--brand)"
                  strokeWidth={2.2}
                  fill="var(--brand)"
                  fillOpacity={0.07}
                  activeDot={{ r: 4.5, fill: "var(--brand)", stroke: "var(--bg-surface)", strokeWidth: 2 }}
                  isAnimationActive={!reduced}
                  animationDuration={600}
                  animationEasing="ease-out"
                />

                <Area
                  type="monotone"
                  dataKey="purchases"
                  name={isAr ? "المشتريات" : "Purchases"}
                  stroke="var(--text-muted)"
                  strokeWidth={1.8}
                  fill="var(--text-muted)"
                  fillOpacity={0.05}
                  activeDot={{ r: 4, fill: "var(--text-muted)", stroke: "var(--bg-surface)", strokeWidth: 2 }}
                  isAnimationActive={!reduced}
                  animationDuration={600}
                  animationEasing="ease-out"
                />
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

/* ============================================================================
 * 2. TONAL BRAND DONUT CARD (212px height on desktop)
 *    - Donut ring thickness ~18px (inner 38 / outer 56), active expands +4px
 *    - Center compact total + small label
 *    - Max 5 segments + "أخرى" using tonal tokens --chart-1 .. --chart-6
 *    - Compact legend beside donut: color dot, name, bold %, value on hover
 *    - Bidirectional hover sync (segment <-> legend) & click to open report
 *    - Empty state: "لا توجد بيانات لهذه الفترة"
 * ========================================================================== */
export interface DonutSegmentInput {
  id: string;
  name: string;
  value: number;
  href?: string;
}

const CHART_TOKENS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];
const OTHER_TOKEN = "var(--chart-6)";

function renderDonutSector(activeIndex: number | null) {
  return function DonutSectorShape(props: any) {
    const {
      cx,
      cy,
      innerRadius,
      outerRadius,
      startAngle,
      endAngle,
      fill,
      index,
    } = props;
    const isHovered = activeIndex !== null && index === activeIndex;
    const isDimmed = activeIndex !== null && index !== activeIndex;

    return (
      <Sector
        cx={cx}
        cy={cy}
        innerRadius={innerRadius}
        outerRadius={isHovered ? outerRadius + 4 : outerRadius}
        startAngle={startAngle}
        endAngle={endAngle}
        fill={fill}
        fillOpacity={isDimmed ? 0.3 : 1}
        className="cursor-pointer outline-none transition-opacity duration-[150ms]"
      />
    );
  };
}

export function BrandDonutCard({
  title,
  items,
  currencyLabel,
  locale = "ar",
  headerLinkLabel,
  headerLinkHref,
  onSelectSegment,
  className,
}: {
  title: string;
  items: DonutSegmentInput[];
  currencyLabel: string;
  locale?: Language;
  headerLinkLabel?: string;
  headerLinkHref?: string;
  onSelectSegment?: (segment: DonutSegmentInput) => void;
  className?: string;
}) {
  const isAr = locale === "ar";
  const reduced = usePrefersReducedMotion();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const { segments, total } = useMemo(() => {
    const clean = items
      .filter((i) => Number(i.value) > 0)
      .sort((a, b) => b.value - a.value);

    const sum = clean.reduce((acc, cur) => acc + cur.value, 0);
    if (sum <= 0) return { segments: [], total: 0 };

    const top5 = clean.slice(0, 5).map((item, idx) => ({
      ...item,
      color: CHART_TOKENS[idx % CHART_TOKENS.length],
      pct: Math.round((item.value / sum) * 100),
      isOther: false,
    }));

    const rest = clean.slice(5);
    if (rest.length > 0) {
      const otherVal = rest.reduce((acc, cur) => acc + cur.value, 0);
      top5.push({
        id: "__other__",
        name: isAr ? "أخرى" : "Other",
        value: otherVal,
        color: OTHER_TOKEN,
        pct: Math.max(1, Math.round((otherVal / sum) * 100)),
        isOther: true,
      });
    }

    return { segments: top5, total: sum };
  }, [items, isAr]);

  const activeSeg = activeIndex !== null ? segments[activeIndex] : null;

  return (
    <section
      className={cn(
        "bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 flex flex-col justify-between h-[212px]",
        className
      )}
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <h2 className="text-[15px] font-semibold text-[var(--text-primary)] truncate">
          {title}
        </h2>
        {headerLinkLabel && headerLinkHref && (
          <a
            href={headerLinkHref}
            className="text-[12px] font-medium text-[var(--brand)] hover:underline shrink-0"
          >
            {headerLinkLabel}
          </a>
        )}
      </div>

      {/* Body */}
      {segments.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-[13px] text-[var(--text-muted)]">
          {isAr ? "لا توجد بيانات لهذه الفترة" : "No data for this period"}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex items-center gap-3 pt-1">
          {/* Donut Chart (128x128) with center total */}
          <div className="relative w-[128px] h-[128px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={segments}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={38}
                  outerRadius={56}
                  paddingAngle={1.5}
                  stroke="none"
                  shape={renderDonutSector(activeIndex)}
                  isAnimationActive={!reduced}
                  animationDuration={600}
                  animationEasing="ease-out"
                  onMouseEnter={(_, idx) => setActiveIndex(idx)}
                  onMouseLeave={() => setActiveIndex(null)}
                  onClick={(_, idx) => {
                    const seg = segments[idx];
                    if (seg && onSelectSegment) onSelectSegment(seg);
                  }}
                >
                  {segments.map((seg) => (
                    <Cell
                      key={seg.id}
                      fill={seg.color}
                      className="cursor-pointer outline-none"
                    />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>

            {/* Center Compact Total / Active Value */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-2">
              <BdiCode className="text-[13.5px] font-semibold text-[var(--text-primary)] leading-tight">
                {formatCompactNumber(activeSeg ? activeSeg.value : total, locale)}
              </BdiCode>
              <span className="text-[10px] text-[var(--text-muted)] truncate max-w-[68px] mt-0.5">
                {activeSeg ? `${activeSeg.pct}%` : isAr ? "الإجمالي" : "Total"}
              </span>
            </div>
          </div>

          {/* Compact Legend List Beside Donut */}
          <ul className="flex-1 min-w-0 space-y-1 overflow-y-auto max-h-[144px] custom-scrollbar">
            {segments.map((seg, idx) => {
              const isHovered = activeIndex === idx;
              const isDimmed = activeIndex !== null && !isHovered;
              return (
                <li key={seg.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseLeave={() => setActiveIndex(null)}
                    onFocus={() => setActiveIndex(idx)}
                    onBlur={() => setActiveIndex(null)}
                    onClick={() => onSelectSegment?.(seg)}
                    title={`${seg.name}: ${formatNumber(seg.value, 0)} ${currencyLabel} (${seg.pct}%)`}
                    className={cn(
                      "w-full flex items-center justify-between gap-2 px-1.5 py-0.5 rounded-[4px] text-[12px] cursor-pointer transition-opacity duration-[150ms] text-start",
                      isHovered ? "bg-[var(--bg-subtle)]" : "",
                      isDimmed ? "opacity-45" : "opacity-100"
                    )}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="text-[var(--text-primary)] truncate">
                        {seg.name}
                      </span>
                    </span>

                    <span className="flex items-center gap-1.5 shrink-0">
                      {isHovered && (
                        <BdiCode className="text-[11px] text-[var(--text-secondary)]">
                          {formatCompactNumber(seg.value, locale)}
                        </BdiCode>
                      )}
                      <BdiCode className="font-semibold text-[var(--text-primary)]">
                        {seg.pct}%
                      </BdiCode>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
