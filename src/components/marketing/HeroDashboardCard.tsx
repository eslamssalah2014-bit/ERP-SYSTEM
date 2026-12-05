"use client";

import React, { useEffect, useState } from "react";
import {
  MOTION,
  useActiveViewport,
  usePrefersReducedMotion,
} from "@/lib/motion";
import { cn, formatAmountPlain } from "@/lib/utils";
import { CountUp } from "./motion/CountUp";
import { DrawPath } from "./motion/DrawPath";
import { BdiCode } from "@/components/ui/primitives/Numeric";

interface SeriesPoint {
  label: string;
  sales: number;
  purchases: number;
  salesAmount: number;
  purchasesAmount: number;
}

const CHART_SERIES: SeriesPoint[] = [
  { label: "يوليو", sales: 56, purchases: 35, salesAmount: 198400, purchasesAmount: 124100 },
  { label: "أغسطس", sales: 65, purchases: 41, salesAmount: 229800, purchasesAmount: 145600 },
  { label: "سبتمبر", sales: 61, purchases: 43, salesAmount: 216500, purchasesAmount: 152300 },
  { label: "أكتوبر", sales: 77, purchases: 48, salesAmount: 268900, purchasesAmount: 169800 },
  { label: "نوفمبر", sales: 83, purchases: 52, salesAmount: 281200, purchasesAmount: 148900 },
  { label: "ديسمبر", sales: 93, purchases: 56, salesAmount: 290400, purchasesAmount: 151700 },
];

interface LiveEntry {
  code: string;
  label: string;
  amount: number;
  kind: "sales" | "purchase" | "journal" | "cash";
}

const LIVE_ENTRIES: LiveEntry[] = [
  { code: "INV-2026-0148", label: "فاتورة مبيعات مرحلة", amount: 48500, kind: "sales" },
  { code: "PUR-2026-0091", label: "فاتورة مشتريات وتوريد مخزن", amount: -21300, kind: "purchase" },
  { code: "JV-2026-0312", label: "قيد يومية آلي (متزن)", amount: 14200, kind: "journal" },
  { code: "INV-2026-0149", label: "فاتورة مبيعات ضريبية", amount: 32750, kind: "sales" },
  { code: "CHK-2026-0064", label: "تحصيل شيك عميل بالبنك", amount: 19000, kind: "cash" },
];

const BASE_SALES = 1485200;
const BASE_PURCHASES = 892400;
const BASE_CASH = 642950;

export function HeroDashboardCard() {
  const reduced = usePrefersReducedMotion();
  const { ref: cardRef, isActive } = useActiveViewport<HTMLDivElement>();

  const [mounted, setMounted] = useState(false);
  const [deltasVisible, setDeltasVisible] = useState(false);
  const [chartLineActive, setChartLineActive] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const [entryIdx, setEntryIdx] = useState(0);
  const [liveSalesTotal, setLiveSalesTotal] = useState(BASE_SALES);
  const [liveCashTotal, setLiveCashTotal] = useState(BASE_CASH);
  const [kpiDuration, setKpiDuration] = useState<number>(MOTION.durations.countKpi);

  // Orchestrated enter sequence (max ~1.8s total)
  useEffect(() => {
    if (reduced) {
      setMounted(true);
      setDeltasVisible(true);
      setChartLineActive(true);
      return;
    }
    const tMount = setTimeout(() => setMounted(true), 140);
    const tLine = setTimeout(() => setChartLineActive(true), 620);
    const tDelta = setTimeout(() => setDeltasVisible(true), 1350);
    return () => {
      clearTimeout(tMount);
      clearTimeout(tLine);
      clearTimeout(tDelta);
    };
  }, [reduced]);

  // Live posting loop every ~4s — strictly paused when off-screen, tab hidden, or reduced-motion
  useEffect(() => {
    if (reduced || !isActive || !deltasVisible) return;

    const timer = setInterval(() => {
      setEntryIdx((prev) => {
        const nextIdx = (prev + 1) % LIVE_ENTRIES.length;
        const nextEntry = LIVE_ENTRIES[nextIdx];
        setKpiDuration(MOTION.durations.countTick);
        if (nextEntry.kind === "sales") {
          setLiveSalesTotal((s) => (s > BASE_SALES + 200000 ? BASE_SALES : s + nextEntry.amount));
        } else if (nextEntry.kind === "cash") {
          setLiveCashTotal((c) => (c > BASE_CASH + 100000 ? BASE_CASH : c + nextEntry.amount));
        }
        return nextIdx;
      });
    }, MOTION.durations.liveLoopMs);

    return () => clearInterval(timer);
  }, [reduced, isActive, deltasVisible]);

  const currentEntry = LIVE_ENTRIES[entryIdx];

  // Build SVG polyline path for net-profit line
  const linePoints = CHART_SERIES.map((item, idx) => {
    const cx = 48 + idx * 70;
    const cy = 125 - (item.sales - item.purchases) * 1.9;
    return { x: cx, y: cy };
  });
  const linePathD = linePoints
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
    .join(" ");

  const hoveredPoint = hoveredIdx !== null ? CHART_SERIES[hoveredIdx] : null;

  return (
    <div
      ref={cardRef}
      style={{
        opacity: reduced || mounted ? 1 : 0,
        transform: reduced || mounted ? "translate3d(0, 0, 0)" : "translate3d(0, 12px, 0)",
        transition: reduced
          ? "none"
          : `opacity ${MOTION.durations.reveal}ms ${MOTION.easing.enter}, transform ${MOTION.durations.reveal}ms ${MOTION.easing.enter}`,
      }}
      className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-lg)] overflow-hidden"
    >
      {/* Top Bar */}
      <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border)] flex items-center justify-between text-[12px]">
        <span className="font-semibold text-[var(--text-primary)]">
          لوحة المتابعة المالية — السنة المالية <BdiCode>2026</BdiCode>
        </span>

        {/* Sole Pulse Element on Page: "متزن محاسبياً" dot */}
        <span className="inline-flex items-center gap-2 px-2 py-0.5 rounded-[var(--radius-sm)] bg-[var(--positive-subtle)] text-[var(--positive)] font-medium text-[12px]">
          <span
            className={cn(
              "w-1.5 h-1.5 rounded-full bg-[var(--positive)]",
              isActive && !reduced && "mk-balanced-pulse"
            )}
          />
          <span>متزن محاسبياً</span>
        </span>
      </div>

      {/* KPI Strip with Ease-Out CountUp & Post-Count Delta Fade */}
      <div className="grid grid-cols-3 divide-x divide-x-reverse divide-[var(--border)] border-b border-[var(--border)]">
        <div className="p-3.5">
          <div className="text-[11px] text-[var(--text-secondary)]">المبيعات (ج.م)</div>
          <div className="text-[16px] font-semibold text-[var(--text-primary)] mt-0.5">
            <CountUp
              value={liveSalesTotal}
              decimals={2}
              duration={kpiDuration}
              triggerOnView={false}
              active={mounted}
            />
          </div>
          <div
            style={{
              opacity: reduced || deltasVisible ? 1 : 0,
              transition: reduced ? "none" : `opacity 240ms ${MOTION.easing.enter}`,
            }}
            className="text-[11px] text-[var(--positive)] mt-0.5"
          >
            <BdiCode>+14.2%</BdiCode>
          </div>
        </div>

        <div className="p-3.5">
          <div className="text-[11px] text-[var(--text-secondary)]">المشتريات (ج.م)</div>
          <div className="text-[16px] font-semibold text-[var(--text-primary)] mt-0.5">
            <CountUp
              value={BASE_PURCHASES}
              decimals={2}
              duration={MOTION.durations.countKpi}
              triggerOnView={false}
              active={mounted}
            />
          </div>
          <div
            style={{
              opacity: reduced || deltasVisible ? 1 : 0,
              transition: reduced ? "none" : `opacity 240ms ${MOTION.easing.enter}`,
            }}
            className="text-[11px] text-[var(--text-secondary)] mt-0.5"
          >
            <BdiCode>42</BdiCode> فاتورة
          </div>
        </div>

        <div className="p-3.5">
          <div className="text-[11px] text-[var(--text-secondary)]">النقدية بالخزينة</div>
          <div className="text-[16px] font-semibold text-[var(--text-primary)] mt-0.5">
            <CountUp
              value={liveCashTotal}
              decimals={2}
              duration={kpiDuration}
              triggerOnView={false}
              active={mounted}
            />
          </div>
          <div
            style={{
              opacity: reduced || deltasVisible ? 1 : 0,
              transition: reduced ? "none" : `opacity 240ms ${MOTION.easing.enter}`,
            }}
            className="text-[11px] text-[var(--positive)] mt-0.5"
          >
            <BdiCode>+8.6%</BdiCode>
          </div>
        </div>
      </div>

      {/* Interactive SVG Bar + Net-Profit Line Chart */}
      <div className="p-4 space-y-2.5 relative">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium text-[var(--text-primary)]">
            التدفقات الشهرية: المبيعات مقابل المشتريات
          </span>
          <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-[2px] bg-[var(--brand)]" />
              المبيعات
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-[2px] bg-[var(--border-strong)]" />
              المشتريات
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[var(--positive)]" />
              صافي الربح
            </span>
          </div>
        </div>

        {/* Hover Tooltip (120ms opacity fade) */}
        <div
          style={{
            opacity: hoveredPoint ? 1 : 0,
            transition: reduced ? "none" : `opacity ${MOTION.durations.tooltip}ms ${MOTION.easing.state}`,
          }}
          className="pointer-events-none absolute top-11 start-4 z-10 px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-pop)] text-[11px] flex items-center gap-3"
        >
          {hoveredPoint && (
            <>
              <span className="font-semibold text-[var(--text-primary)]">{hoveredPoint.label}</span>
              <span className="text-[var(--text-secondary)]">
                مبيعات: <BdiCode className="text-[var(--brand)] font-medium">{formatAmountPlain(hoveredPoint.salesAmount)}</BdiCode>
              </span>
              <span className="text-[var(--text-secondary)]">
                مشتريات: <BdiCode className="text-[var(--text-primary)] font-medium">{formatAmountPlain(hoveredPoint.purchasesAmount)}</BdiCode>
              </span>
              <span className="text-[var(--text-secondary)]">
                صافي:{" "}
                <BdiCode className="text-[var(--positive)] font-semibold">
                  +{formatAmountPlain(hoveredPoint.salesAmount - hoveredPoint.purchasesAmount)}
                </BdiCode>
              </span>
            </>
          )}
        </div>

        <svg
          viewBox="0 0 460 165"
          className="w-full h-44 block"
          role="img"
          aria-label="رسم بياني تفاعلي للمبيعات والمشتريات وصافي الربح"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Gridlines */}
          {[20, 55, 90, 125].map((y) => (
            <line
              key={y}
              x1="12"
              y1={y}
              x2="448"
              y2={y}
              stroke="var(--border)"
              strokeWidth="1"
            />
          ))}

          {/* Bars Growing From Baseline One By One (70ms stagger) */}
          {CHART_SERIES.map((item, idx) => {
            const groupX = 28 + idx * 70;
            const salesH = item.sales * 1.08;
            const purchH = item.purchases * 1.08;
            const barDelay = idx * MOTION.stagger.bars;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={item.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                className="cursor-pointer"
              >
                {/* Invisible hover hit column */}
                <rect
                  x={groupX - 10}
                  y={16}
                  width="60"
                  height="136"
                  rx="3"
                  fill={isHovered ? "var(--bg-subtle)" : "transparent"}
                />

                <rect
                  x={groupX}
                  y={125 - salesH}
                  width="18"
                  height={salesH}
                  rx="2"
                  fill="var(--brand)"
                  style={{
                    transformOrigin: `${groupX + 9}px 125px`,
                    transform: reduced || mounted ? "scaleY(1)" : "scaleY(0)",
                    transition: reduced
                      ? "none"
                      : `transform 460ms ${MOTION.easing.enter} ${barDelay}ms`,
                  }}
                />
                <rect
                  x={groupX + 22}
                  y={125 - purchH}
                  width="18"
                  height={purchH}
                  rx="2"
                  fill="var(--border-strong)"
                  style={{
                    transformOrigin: `${groupX + 31}px 125px`,
                    transform: reduced || mounted ? "scaleY(1)" : "scaleY(0)",
                    transition: reduced
                      ? "none"
                      : `transform 460ms ${MOTION.easing.enter} ${barDelay + 35}ms`,
                  }}
                />
                <text
                  x={groupX + 20}
                  y="146"
                  textAnchor="middle"
                  fontSize="11"
                  fill={isHovered ? "var(--text-primary)" : "var(--text-secondary)"}
                  fontWeight={isHovered ? "600" : "400"}
                >
                  {item.label}
                </text>
              </g>
            );
          })}

          {/* Net-Profit Trend Line Drawing Itself via stroke-dashoffset */}
          <DrawPath
            d={linePathD}
            active={chartLineActive}
            stroke="var(--positive)"
            strokeWidth={2}
            durationMs={MOTION.durations.chartLine}
          />

          {/* Data Point Dots Popping In (scale 0.6 -> 1, opacity) Along the Line */}
          {linePoints.map((pt, idx) => {
            const dotDelay = 240 + idx * 80;
            const visible = reduced || chartLineActive;
            return (
              <circle
                key={`pt-${idx}`}
                cx={pt.x}
                cy={pt.y}
                r={hoveredIdx === idx ? 4.2 : 3}
                fill="var(--bg-surface)"
                stroke="var(--positive)"
                strokeWidth="2"
                style={{
                  transformOrigin: `${pt.x}px ${pt.y}px`,
                  opacity: visible ? 1 : 0,
                  transform: visible ? "scale(1)" : "scale(0.6)",
                  transition: reduced
                    ? "none"
                    : `opacity 260ms ${MOTION.easing.enter} ${dotDelay}ms, transform 260ms ${MOTION.easing.enter} ${dotDelay}ms`,
                }}
              />
            );
          })}
        </svg>
      </div>

      {/* Live Ledger Posting Footer Loop */}
      <div className="border-t border-[var(--border)] px-4 py-2.5 bg-[var(--bg-subtle)] flex items-center justify-between gap-2 text-[12px] overflow-hidden min-h-[40px]">
        <span className="text-[var(--text-secondary)] shrink-0">آخر قيد يومية مرحّل</span>

        <div
          key={currentEntry.code}
          className="mk-ticker-enter flex items-center gap-2.5 min-w-0"
        >
          {/* Checkmark drawing itself = posted */}
          <svg
            width="15"
            height="15"
            viewBox="0 0 16 16"
            fill="none"
            stroke="var(--positive)"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="shrink-0"
            aria-hidden="true"
          >
            <path d="M3.2 8.4l3 3 6.6-6.8" className="mk-check-draw" />
          </svg>

          <BdiCode className="text-[var(--brand)] font-semibold">{currentEntry.code}</BdiCode>
          <span className="hidden sm:inline text-[var(--text-secondary)] truncate">
            {currentEntry.label}
          </span>
          <BdiCode
            className={cn(
              "font-semibold shrink-0",
              currentEntry.amount < 0
                ? "text-[var(--negative)]"
                : currentEntry.kind === "sales" || currentEntry.kind === "cash"
                ? "text-[var(--positive)]"
                : "text-[var(--text-primary)]"
            )}
          >
            {formatAmountPlain(currentEntry.amount, currentEntry.kind === "sales" || currentEntry.kind === "cash")} ج.م
          </BdiCode>
        </div>
      </div>
    </div>
  );
}
