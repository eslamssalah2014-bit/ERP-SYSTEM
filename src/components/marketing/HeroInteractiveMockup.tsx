"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useScroll, useTransform } from "framer-motion";
import {
  MOTION,
  useActiveViewport,
  usePrefersReducedMotion,
} from "@/lib/motion";
import { cn, formatAmountPlain } from "@/lib/utils";
import { CountUp } from "./motion/CountUp";
import { DrawPath } from "./motion/DrawPath";
import { Amount, Qty, BdiCode } from "@/components/ui/primitives/Numeric";
import { Badge } from "@/components/ui/primitives/Badge";

type MockupTabId = "dashboard" | "invoice" | "kardex" | "trial_balance";

const TABS: Array<{ id: MockupTabId; label: string }> = [
  { id: "dashboard", label: "لوحة التحكم" },
  { id: "invoice", label: "فاتورة" },
  { id: "kardex", label: "كارت صنف" },
  { id: "trial_balance", label: "ميزان مراجعة" },
];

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

const INVOICE_LINES = [
  { sku: "SKU-1042", name: "محرك كهربائي 3 حصان", qty: 4, price: 1450, total: 5800 },
  { sku: "SKU-2081", name: "لوحة تحكم صناعية 24V", qty: 2, price: 1500, total: 3000 },
  { sku: "SKU-3115", name: "كابل طاقة مدرّع 25م", qty: 3, price: 400, total: 1200 },
];

const KARDEX_ROWS = [
  { date: "01/12/2026", ref: "OPN-2026", type: "رصيد أول المدة", inQty: 0, outQty: 0, balance: 0 },
  { date: "02/12/2026", ref: "PUR-2026-0088", type: "توريد مشتريات", inQty: 50, outQty: 0, balance: 50 },
  { date: "03/12/2026", ref: "INV-2026-0145", type: "صرف مبيعات", inQty: 0, outQty: 12, balance: 38 },
  { date: "05/12/2026", ref: "INV-2026-0148", type: "صرف مبيعات", inQty: 0, outQty: 4, balance: 34 },
];

const TRIAL_BALANCE_ROWS = [
  { code: "1101", name: "النقدية بالخزينة والبنوك", debit: 642950, credit: 0 },
  { code: "1102001", name: "عملاء المبيعات", debit: 418250, credit: 0 },
  { code: "1104", name: "المخزون السلعي", debit: 587200, credit: 0 },
  { code: "2102", name: "ضريبة القيمة المضافة", debit: 0, credit: 163200 },
  { code: "4101", name: "إيرادات المبيعات", debit: 0, credit: 1485200 },
];

const BASE_SALES = 1485200;
const BASE_PURCHASES = 892400;
const BASE_CASH = 642950;

export function HeroInteractiveMockup() {
  const reduced = usePrefersReducedMotion();
  const { ref: activeRef, isActive } = useActiveViewport<HTMLDivElement>();
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [isDesktop, setIsDesktop] = useState(false);
  const [activeTab, setActiveTab] = useState<MockupTabId>("dashboard");
  const [isHovered, setIsHovered] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [deltasVisible, setDeltasVisible] = useState(false);
  const [chartLineActive, setChartLineActive] = useState(false);
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);

  const [entryIdx, setEntryIdx] = useState(0);
  const [liveSalesTotal, setLiveSalesTotal] = useState(BASE_SALES);
  const [liveCashTotal, setLiveCashTotal] = useState(BASE_CASH);
  const [kpiDuration, setKpiDuration] = useState<number>(MOTION.durations.countKpi);

  useEffect(() => {
    const check = () => setIsDesktop(window.innerWidth >= 1024);
    check();
    window.addEventListener("resize", check, { passive: true });
    return () => window.removeEventListener("resize", check);
  }, []);

  // Scroll-linked subtle perspective tilt (-6deg -> 0deg straight on scroll)
  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ["start 120px", "end 260px"],
  });
  const rotateY = useTransform(scrollYProgress, [0, 0.75], [-6, 0]);
  const rotateX = useTransform(scrollYProgress, [0, 0.75], [1.5, 0]);

  // Orchestrated enter sequence (max ~1.6s)
  useEffect(() => {
    if (reduced) {
      setMounted(true);
      setDeltasVisible(true);
      setChartLineActive(true);
      return;
    }
    const tMount = setTimeout(() => setMounted(true), 120);
    const tLine = setTimeout(() => setChartLineActive(true), 560);
    const tDelta = setTimeout(() => setDeltasVisible(true), 1300);
    return () => {
      clearTimeout(tMount);
      clearTimeout(tLine);
      clearTimeout(tDelta);
    };
  }, [reduced]);

  // Auto-rotate mockup tabs every 5s (paused on hover, off-screen, hidden tab, or reduced-motion)
  useEffect(() => {
    if (reduced || !isActive || isHovered) return;
    const id = setInterval(() => {
      setActiveTab((prev) => {
        const idx = TABS.findIndex((t) => t.id === prev);
        return TABS[(idx + 1) % TABS.length].id;
      });
    }, MOTION.heroTabsRotateMs);
    return () => clearInterval(id);
  }, [reduced, isActive, isHovered]);

  // Live posting ticker loop every 4s (paused off-screen or hidden tab)
  useEffect(() => {
    if (reduced || !isActive || !deltasVisible) return;
    const id = setInterval(() => {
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
    return () => clearInterval(id);
  }, [reduced, isActive, deltasVisible]);

  const currentEntry = LIVE_ENTRIES[entryIdx];

  const linePoints = CHART_SERIES.map((item, idx) => ({
    x: 48 + idx * 70,
    y: 122 - (item.sales - item.purchases) * 1.85,
  }));
  const linePathD = linePoints.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`).join(" ");
  const hoveredPoint = hoveredBarIdx !== null ? CHART_SERIES[hoveredBarIdx] : null;

  return (
    <div
      ref={(el) => {
        stageRef.current = el;
        (activeRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
      }}
      style={{ perspective: "1400px" }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="w-full"
    >
      <motion.div
        initial={reduced ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.48, ease: MOTION.easing.enterTuple }}
        style={
          !reduced && isDesktop
            ? {
                rotateY,
                rotateX,
                transformStyle: "preserve-3d",
              }
            : undefined
        }
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] overflow-hidden"
      >
        {/* Top Window Chrome + Interactive Tabs */}
        <div className="bg-[var(--bg-subtle)] border-b border-[var(--border)] px-3.5 pt-2.5 flex flex-wrap items-center justify-between gap-2">
          {/* 4 Interactive Product Tabs */}
          <div role="tablist" aria-label="معاينة شاشات مخالصة" className="flex items-center gap-0.5 overflow-x-auto">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "relative px-3 pb-2.5 pt-1 text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-[160ms]",
                    active
                      ? "text-[var(--brand)] font-semibold"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  <span>{tab.label}</span>
                  {active && (
                    <motion.span
                      layoutId="hero-mockup-tab-line"
                      transition={{ duration: 0.2, ease: MOTION.easing.stateTuple }}
                      className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--brand)]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Sole Subtle Pulse Dot: "متزن محاسبياً" */}
          <div className="pb-2 shrink-0">
            <span className="inline-flex items-center gap-2 px-2 py-0.5 rounded-[var(--radius-sm)] bg-[var(--positive-subtle)] text-[var(--positive)] font-medium text-[11px]">
              <span
                className={cn(
                  "w-1.5 h-1.5 rounded-full bg-[var(--positive)]",
                  isActive && !reduced && "mk-balanced-pulse"
                )}
              />
              <span>متزن محاسبياً</span>
            </span>
          </div>
        </div>

        {/* Crossfading Real HTML/SVG Product Screens (Fixed min-height = Zero CLS) */}
        <div className="min-h-[348px] bg-[var(--bg-surface)]">
          <AnimatePresence mode="wait">
            {activeTab === "dashboard" && (
              <motion.div
                key="dashboard"
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: MOTION.easing.enterTuple }}
              >
                {/* KPI Strip */}
                <div className="grid grid-cols-3 divide-x divide-x-reverse divide-[var(--border)] border-b border-[var(--border)]">
                  <div className="p-3.5">
                    <div className="text-[11px] text-[var(--text-secondary)]">المبيعات (ج.م)</div>
                    <div className="text-[16px] sm:text-[18px] font-semibold text-[var(--text-primary)] mt-0.5">
                      <CountUp
                        value={liveSalesTotal}
                        decimals={2}
                        duration={kpiDuration}
                        triggerOnView={false}
                        active={mounted}
                      />
                    </div>
                    <div
                      style={{ opacity: reduced || deltasVisible ? 1 : 0, transition: "opacity 240ms ease" }}
                      className="text-[11px] text-[var(--positive)] mt-0.5"
                    >
                      <BdiCode>+14.2%</BdiCode>
                    </div>
                  </div>

                  <div className="p-3.5">
                    <div className="text-[11px] text-[var(--text-secondary)]">المشتريات (ج.م)</div>
                    <div className="text-[16px] sm:text-[18px] font-semibold text-[var(--text-primary)] mt-0.5">
                      <CountUp
                        value={BASE_PURCHASES}
                        decimals={2}
                        duration={MOTION.durations.countKpi}
                        triggerOnView={false}
                        active={mounted}
                      />
                    </div>
                    <div
                      style={{ opacity: reduced || deltasVisible ? 1 : 0, transition: "opacity 240ms ease" }}
                      className="text-[11px] text-[var(--text-secondary)] mt-0.5"
                    >
                      <BdiCode>42</BdiCode> فاتورة
                    </div>
                  </div>

                  <div className="p-3.5">
                    <div className="text-[11px] text-[var(--text-secondary)]">النقدية بالخزينة</div>
                    <div className="text-[16px] sm:text-[18px] font-semibold text-[var(--text-primary)] mt-0.5">
                      <CountUp
                        value={liveCashTotal}
                        decimals={2}
                        duration={kpiDuration}
                        triggerOnView={false}
                        active={mounted}
                      />
                    </div>
                    <div
                      style={{ opacity: reduced || deltasVisible ? 1 : 0, transition: "opacity 240ms ease" }}
                      className="text-[11px] text-[var(--positive)] mt-0.5"
                    >
                      <BdiCode>+8.6%</BdiCode>
                    </div>
                  </div>
                </div>

                {/* Chart */}
                <div className="p-4 space-y-2 relative">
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
                        الصافي
                      </span>
                    </div>
                  </div>

                  {/* Hover Tooltip (120ms fade) */}
                  <div
                    style={{
                      opacity: hoveredPoint ? 1 : 0,
                      transition: reduced ? "none" : "opacity 120ms cubic-bezier(0.4, 0, 0.2, 1)",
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
                          صافي: <BdiCode className="text-[var(--positive)] font-semibold">+{formatAmountPlain(hoveredPoint.salesAmount - hoveredPoint.purchasesAmount)}</BdiCode>
                        </span>
                      </>
                    )}
                  </div>

                  <svg
                    viewBox="0 0 460 165"
                    className="w-full h-48 block"
                    role="img"
                    aria-label="رسم بياني للمبيعات والمشتريات"
                    onMouseLeave={() => setHoveredBarIdx(null)}
                  >
                    {[18, 52, 87, 122].map((y) => (
                      <line key={y} x1="12" y1={y} x2="448" y2={y} stroke="var(--border)" strokeWidth="1" />
                    ))}

                    {CHART_SERIES.map((item, idx) => {
                      const groupX = 28 + idx * 70;
                      const salesH = item.sales * 1.05;
                      const purchH = item.purchases * 1.05;
                      const barDelay = idx * MOTION.stagger.bars;
                      const hovered = hoveredBarIdx === idx;
                      return (
                        <g
                          key={item.label}
                          onMouseEnter={() => setHoveredBarIdx(idx)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={groupX - 10}
                            y={14}
                            width="60"
                            height="136"
                            rx="3"
                            fill={hovered ? "var(--bg-subtle)" : "transparent"}
                          />
                          <rect
                            x={groupX}
                            y={122 - salesH}
                            width="18"
                            height={salesH}
                            rx="2"
                            fill="var(--brand)"
                            style={{
                              transformOrigin: `${groupX + 9}px 122px`,
                              transform: reduced || mounted ? "scaleY(1)" : "scaleY(0)",
                              transition: reduced ? "none" : `transform 460ms ${MOTION.easing.enter} ${barDelay}ms`,
                            }}
                          />
                          <rect
                            x={groupX + 22}
                            y={122 - purchH}
                            width="18"
                            height={purchH}
                            rx="2"
                            fill="var(--border-strong)"
                            style={{
                              transformOrigin: `${groupX + 31}px 122px`,
                              transform: reduced || mounted ? "scaleY(1)" : "scaleY(0)",
                              transition: reduced ? "none" : `transform 460ms ${MOTION.easing.enter} ${barDelay + 35}ms`,
                            }}
                          />
                          <text
                            x={groupX + 20}
                            y="145"
                            textAnchor="middle"
                            fontSize="11"
                            fill={hovered ? "var(--text-primary)" : "var(--text-secondary)"}
                            fontWeight={hovered ? "600" : "400"}
                          >
                            {item.label}
                          </text>
                        </g>
                      );
                    })}

                    <DrawPath
                      d={linePathD}
                      active={chartLineActive}
                      stroke="var(--positive)"
                      strokeWidth={2}
                      durationMs={MOTION.durations.chartLine}
                    />
                    {linePoints.map((pt, idx) => (
                      <circle
                        key={idx}
                        cx={pt.x}
                        cy={pt.y}
                        r={hoveredBarIdx === idx ? 4.2 : 3}
                        fill="var(--bg-surface)"
                        stroke="var(--positive)"
                        strokeWidth="2"
                        style={{
                          transformOrigin: `${pt.x}px ${pt.y}px`,
                          opacity: reduced || chartLineActive ? 1 : 0,
                          transform: reduced || chartLineActive ? "scale(1)" : "scale(0.6)",
                          transition: reduced
                            ? "none"
                            : `opacity 240ms ${MOTION.easing.enter} ${220 + idx * 70}ms, transform 240ms ${MOTION.easing.enter} ${220 + idx * 70}ms`,
                        }}
                      />
                    ))}
                  </svg>
                </div>
              </motion.div>
            )}

            {activeTab === "invoice" && (
              <motion.div
                key="invoice"
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: MOTION.easing.enterTuple }}
                className="p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border)]">
                  <div>
                    <div className="flex items-center gap-2">
                      <BdiCode className="text-[14px] font-bold text-[var(--brand)]">INV-2026-0148</BdiCode>
                      <Badge tone="brand">مرحّلة للأستاذ العام</Badge>
                    </div>
                    <div className="text-[13px] font-semibold text-[var(--text-primary)] mt-1">
                      شركة الدلتا للتوريدات الصناعية
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      تاريخ الإصدار: <BdiCode>05/12/2026</BdiCode> · الرقم الضريبي: <BdiCode>301-482-910</BdiCode>
                    </div>
                  </div>
                  {/* Clean Inline QR Matrix */}
                  <svg width="46" height="46" viewBox="0 0 28 28" className="border border-[var(--border)] rounded-[var(--radius-sm)] p-1 bg-[var(--bg-surface)] shrink-0" aria-hidden="true">
                    <rect x="2" y="2" width="7" height="7" fill="var(--text-primary)" />
                    <rect x="4" y="4" width="3" height="3" fill="var(--bg-surface)" />
                    <rect x="19" y="2" width="7" height="7" fill="var(--text-primary)" />
                    <rect x="21" y="4" width="3" height="3" fill="var(--bg-surface)" />
                    <rect x="2" y="19" width="7" height="7" fill="var(--text-primary)" />
                    <rect x="4" y="21" width="3" height="3" fill="var(--bg-surface)" />
                    <rect x="12" y="4" width="3" height="3" fill="var(--text-primary)" />
                    <rect x="12" y="11" width="4" height="4" fill="var(--brand)" />
                    <rect x="19" y="13" width="3" height="3" fill="var(--text-primary)" />
                    <rect x="13" y="19" width="3" height="6" fill="var(--text-primary)" />
                    <rect x="20" y="20" width="5" height="5" fill="var(--text-primary)" />
                  </svg>
                </div>

                <div className="border border-[var(--border)] rounded-[var(--radius-sm)] overflow-hidden">
                  <table className="w-full border-collapse text-[12px]">
                    <thead>
                      <tr className="h-8 bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
                        <th className="px-2.5 text-start font-medium">الصنف</th>
                        <th className="px-2.5 text-end font-medium">الكمية</th>
                        <th className="px-2.5 text-end font-medium">السعر (ج.م)</th>
                        <th className="px-2.5 text-end font-medium">الإجمالي (ج.م)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {INVOICE_LINES.map((l) => (
                        <tr key={l.sku} className="h-9">
                          <td className="px-2.5">
                            <span className="font-medium text-[var(--text-primary)]">{l.name}</span>{" "}
                            <BdiCode className="text-[10px] text-[var(--text-muted)]">{l.sku}</BdiCode>
                          </td>
                          <td className="px-2.5 text-end"><Qty value={l.qty} /></td>
                          <td className="px-2.5 text-end"><Amount value={l.price} /></td>
                          <td className="px-2.5 text-end font-semibold"><Amount value={l.total} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end">
                  <div className="w-60 space-y-1 text-[12px] bg-[var(--bg-subtle)] p-2.5 rounded-[var(--radius-sm)] border border-[var(--border)]">
                    <div className="flex justify-between text-[var(--text-secondary)]">
                      <span>قبل الضريبة</span>
                      <Amount value={10000} />
                    </div>
                    <div className="flex justify-between text-[var(--text-secondary)]">
                      <span>ضريبة القيمة المضافة (<BdiCode>14%</BdiCode>)</span>
                      <Amount value={1400} />
                    </div>
                    <div className="flex justify-between font-bold text-[13px] pt-1 border-t border-[var(--border-strong)]">
                      <span>الإجمالي النهائي</span>
                      <Amount value={11400} className="text-[var(--brand)]" />
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === "kardex" && (
              <motion.div
                key="kardex"
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: MOTION.easing.enterTuple }}
                className="p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
                  <div>
                    <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                      كارت حركة صنف — محرك كهربائي 3 حصان
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      كود: <BdiCode>SKU-1042</BdiCode> · المستودع الرئيسي
                    </div>
                  </div>
                  <Badge tone="success">
                    الرصيد الحالي: <Qty value={34} />
                  </Badge>
                </div>

                <div className="border border-[var(--border)] rounded-[var(--radius-sm)] overflow-hidden">
                  <table className="w-full border-collapse text-[12px]">
                    <thead>
                      <tr className="h-8 bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
                        <th className="px-2.5 text-start font-medium">التاريخ</th>
                        <th className="px-2.5 text-start font-medium">المرجع</th>
                        <th className="px-2.5 text-start font-medium">الحركة</th>
                        <th className="px-2.5 text-end font-medium">وارد</th>
                        <th className="px-2.5 text-end font-medium">منصرف</th>
                        <th className="px-2.5 text-end font-medium">الرصيد</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {KARDEX_ROWS.map((r) => (
                        <tr key={r.ref} className="h-9">
                          <td className="px-2.5 text-[var(--text-secondary)]"><BdiCode>{r.date}</BdiCode></td>
                          <td className="px-2.5 text-[var(--brand)] font-medium"><BdiCode>{r.ref}</BdiCode></td>
                          <td className="px-2.5 text-[var(--text-primary)]">{r.type}</td>
                          <td className="px-2.5 text-end">
                            {r.inQty > 0 ? <Qty value={r.inQty} signed /> : <span className="text-[var(--text-muted)]">—</span>}
                          </td>
                          <td className="px-2.5 text-end">
                            {r.outQty > 0 ? <Qty value={-r.outQty} /> : <span className="text-[var(--text-muted)]">—</span>}
                          </td>
                          <td className="px-2.5 text-end font-semibold"><Qty value={r.balance} /></td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-[var(--bg-subtle)] border-t border-[var(--border-strong)] font-bold">
                      <tr className="h-9">
                        <td colSpan={3} className="px-2.5 text-[var(--text-primary)]">إجمالي الحركات</td>
                        <td className="px-2.5 text-end"><Qty value={50} signed /></td>
                        <td className="px-2.5 text-end"><Qty value={-16} /></td>
                        <td className="px-2.5 text-end"><Qty value={34} /></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </motion.div>
            )}

            {activeTab === "trial_balance" && (
              <motion.div
                key="trial_balance"
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: MOTION.easing.enterTuple }}
                className="p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
                  <div>
                    <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                      ميزان المراجعة بالأرصدة
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      حتى تاريخ <BdiCode>05/12/2026</BdiCode>
                    </div>
                  </div>
                  <Badge tone="success" dot>
                    الفرق: <BdiCode>0.00</BdiCode>
                  </Badge>
                </div>

                <div className="border border-[var(--border)] rounded-[var(--radius-sm)] overflow-hidden">
                  <table className="w-full border-collapse text-[12px]">
                    <thead>
                      <tr className="h-8 bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
                        <th className="px-2.5 text-start font-medium">الكود</th>
                        <th className="px-2.5 text-start font-medium">اسم الحساب</th>
                        <th className="px-2.5 text-end font-medium">مدين (ج.م)</th>
                        <th className="px-2.5 text-end font-medium">دائن (ج.م)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {TRIAL_BALANCE_ROWS.map((r) => (
                        <tr key={r.code} className="h-9">
                          <td className="px-2.5 text-[var(--text-secondary)]"><BdiCode>{r.code}</BdiCode></td>
                          <td className="px-2.5 font-medium text-[var(--text-primary)]">{r.name}</td>
                          <td className="px-2.5 text-end">
                            {r.debit > 0 ? <Amount value={r.debit} /> : <span className="text-[var(--text-muted)]">—</span>}
                          </td>
                          <td className="px-2.5 text-end">
                            {r.credit > 0 ? <Amount value={r.credit} /> : <span className="text-[var(--text-muted)]">—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-[var(--bg-subtle)] border-t border-[var(--border-strong)] font-bold">
                      <tr className="h-9">
                        <td colSpan={2} className="px-2.5 text-[var(--text-primary)]">الإجمالي العام</td>
                        <td className="px-2.5 text-end text-[var(--brand)]"><Amount value={1648400} /></td>
                        <td className="px-2.5 text-end text-[var(--brand)]"><Amount value={1648400} /></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Live Ledger Posting Footer Ticker */}
        <div className="border-t border-[var(--border)] px-4 py-2.5 bg-[var(--bg-subtle)] flex items-center justify-between gap-2 text-[12px] overflow-hidden min-h-[40px]">
          <span className="text-[var(--text-secondary)] shrink-0">آخر قيد يومية مرحّل</span>
          <div key={currentEntry.code} className="mk-ticker-enter flex items-center gap-2.5 min-w-0">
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
              {formatAmountPlain(
                currentEntry.amount,
                currentEntry.kind === "sales" || currentEntry.kind === "cash"
              )}{" "}
              ج.م
            </BdiCode>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
