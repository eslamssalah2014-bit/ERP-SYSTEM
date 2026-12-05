"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  MOTION,
  useActiveViewport,
  usePrefersReducedMotion,
} from "@/lib/motion";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives/Badge";
import { Amount, Qty, BdiCode } from "@/components/ui/primitives/Numeric";
import { CountUp } from "./motion/CountUp";
import { Reveal } from "./motion/Reveal";
import { CaretDown, Check } from "@phosphor-icons/react";

function BentoTile({
  eyebrow,
  title,
  description,
  className,
  children,
  delayMs = 0,
}: {
  eyebrow: string;
  title: string;
  description: string;
  className?: string;
  children: React.ReactNode;
  delayMs?: number;
}) {
  return (
    <Reveal delayMs={delayMs} className={cn("flex", className)}>
      <div className="w-full p-5 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-lg)] flex flex-col justify-between gap-4 hover:-translate-y-[2px] hover:border-[var(--border-strong)] transition-[transform,border-color] duration-[180ms]">
        <div className="space-y-1">
          <span className="text-[11px] font-semibold text-[var(--brand)]">{eyebrow}</span>
          <h3 className="text-[16px] font-bold text-[var(--text-primary)]">{title}</h3>
          <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">{description}</p>
        </div>
        {children}
      </div>
    </Reveal>
  );
}

/* ============================================================================
 * 1. GENERAL LEDGER MINI-UI (Large): Expanding/Collapsing Chart of Accounts Tree
 * ========================================================================== */
function MiniChartOfAccounts({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [expandedAssets, setExpandedAssets] = useState(true);
  const [expandedRevenue, setExpandedRevenue] = useState(false);

  useEffect(() => {
    if (reduced || !active) return;
    let phase = 0;
    const id = setInterval(() => {
      phase = (phase + 1) % 3;
      if (phase === 0) {
        setExpandedAssets(true);
        setExpandedRevenue(false);
      } else if (phase === 1) {
        setExpandedAssets(true);
        setExpandedRevenue(true);
      } else {
        setExpandedAssets(false);
        setExpandedRevenue(true);
      }
    }, 3000);
    return () => clearInterval(id);
  }, [active, reduced]);

  return (
    <div className="bg-[var(--bg-app)] border border-[var(--border)] rounded-[var(--radius-md)] p-3 text-[12px] space-y-1.5 min-h-[196px]">
      <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border)] text-[11px] text-[var(--text-secondary)]">
        <span className="font-medium">شجرة دليل الحسابات</span>
        <span>الرصيد (ج.م)</span>
      </div>

      {/* Group 1: Assets */}
      <div>
        <button
          type="button"
          onClick={() => setExpandedAssets((v) => !v)}
          className="w-full flex items-center justify-between py-1 px-1.5 rounded-[var(--radius-sm)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
        >
          <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
            <CaretDown
              size={12}
              weight="bold"
              style={{
                transform: expandedAssets ? "rotate(0deg)" : "rotate(90deg)",
                transition: reduced ? "none" : "transform 200ms cubic-bezier(0.4, 0, 0.2, 1)",
              }}
              className="text-[var(--brand)]"
            />
            <BdiCode className="text-[var(--brand)]">1</BdiCode>
            <span>الأصول المتداولة</span>
          </span>
          <Amount value={1648400} className="font-semibold text-[var(--text-primary)]" />
        </button>

        <AnimatePresence initial={false}>
          {expandedAssets && (
            <motion.div
              initial={reduced ? false : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.22, ease: MOTION.easing.enterTuple }}
              className="ps-5 mt-1 space-y-1 border-s border-[var(--border-strong)] ms-2.5"
            >
              <div className="flex items-center justify-between py-1 px-2 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border)]">
                <span className="text-[var(--text-secondary)]">
                  <BdiCode className="text-[11px] me-1.5">1101</BdiCode>النقدية بالخزينة والبنوك
                </span>
                <Amount value={642950} className="font-medium text-[var(--text-primary)]" />
              </div>
              <div className="flex items-center justify-between py-1 px-2 rounded-[var(--radius-sm)] bg-[var(--brand-subtle)] border border-[var(--brand)]">
                <span className="text-[var(--brand)] font-medium">
                  <BdiCode className="text-[11px] me-1.5">1104</BdiCode>المخزون السلعي
                </span>
                <Amount value={587200} className="font-semibold text-[var(--brand)]" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Group 4: Revenues */}
      <div>
        <button
          type="button"
          onClick={() => setExpandedRevenue((v) => !v)}
          className="w-full flex items-center justify-between py-1 px-1.5 rounded-[var(--radius-sm)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
        >
          <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
            <CaretDown
              size={12}
              weight="bold"
              style={{
                transform: expandedRevenue ? "rotate(0deg)" : "rotate(90deg)",
                transition: reduced ? "none" : "transform 200ms cubic-bezier(0.4, 0, 0.2, 1)",
              }}
              className="text-[var(--brand)]"
            />
            <BdiCode className="text-[var(--brand)]">4</BdiCode>
            <span>الإيرادات والمبيعات</span>
          </span>
          <Amount value={1485200} className="font-semibold text-[var(--positive)]" />
        </button>

        <AnimatePresence initial={false}>
          {expandedRevenue && (
            <motion.div
              initial={reduced ? false : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.22, ease: MOTION.easing.enterTuple }}
              className="ps-5 mt-1 space-y-1 border-s border-[var(--border-strong)] ms-2.5"
            >
              <div className="flex items-center justify-between py-1 px-2 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border)]">
                <span className="text-[var(--text-secondary)]">
                  <BdiCode className="text-[11px] me-1.5">4101</BdiCode>مبيعات ضريبية
                </span>
                <Amount value={1485200} className="font-medium text-[var(--text-primary)]" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. POS MINI-UI (Large): Items Added to Cart, Total Ticks Up, Receipt Prints
 * ========================================================================== */
const POS_ITEMS = [
  { id: "1", name: "محرك كهربائي 3 حصان", qty: 1, price: 2500 },
  { id: "2", name: "كابل طاقة مدرّع 25م", qty: 2, price: 800 },
  { id: "3", name: "قاطع حماية صناعي", qty: 1, price: 450 },
];

function MiniPosTerminal({ active, reduced }: { active: boolean; reduced: boolean }) {
  // stages: 1 = 1 item, 2 = 2 items, 3 = 3 items, 4 = Paid + Receipt printed
  const [stage, setStage] = useState<number>(reduced ? 4 : 1);

  useEffect(() => {
    if (reduced) {
      setStage(4);
      return;
    }
    if (!active) return;
    const id = setInterval(() => {
      setStage((s) => (s >= 4 ? 1 : s + 1));
    }, 1600);
    return () => clearInterval(id);
  }, [active, reduced]);

  const visibleItems = POS_ITEMS.slice(0, Math.min(stage, POS_ITEMS.length));
  const total = visibleItems.reduce((sum, item) => sum + item.price, 0);
  const isPaid = stage === 4;

  return (
    <div className="bg-[var(--bg-app)] border border-[var(--border)] rounded-[var(--radius-md)] p-3 text-[12px] grid grid-cols-12 gap-2.5 min-h-[196px]">
      {/* Cart Side */}
      <div className="col-span-7 flex flex-col justify-between bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-sm)] p-2.5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] pb-1 border-b border-[var(--border)]">
            <span className="font-semibold text-[var(--text-primary)]">سلة الكاشير</span>
            <BdiCode>POS-04</BdiCode>
          </div>
          <div className="space-y-1">
            {visibleItems.map((item) => (
              <motion.div
                key={item.id}
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: MOTION.easing.enterTuple }}
                className="flex items-center justify-between text-[11px]"
              >
                <span className="text-[var(--text-primary)] truncate">
                  {item.name} <BdiCode className="text-[var(--text-muted)]">×{item.qty}</BdiCode>
                </span>
                <Amount value={item.price} className="font-medium shrink-0" />
              </motion.div>
            ))}
          </div>
        </div>

        <div className="pt-2 mt-2 border-t border-[var(--border)] flex items-center justify-between">
          <span className="text-[11px] text-[var(--text-secondary)]">الإجمالي</span>
          <CountUp
            value={total}
            decimals={2}
            duration={300}
            triggerOnView={false}
            active={true}
            className="text-[14px] font-bold text-[var(--brand)]"
          />
        </div>
      </div>

      {/* Thermal Receipt Printer Slot */}
      <div className="col-span-5 flex flex-col justify-between bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] p-2.5 overflow-hidden">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-[var(--text-secondary)] font-medium">الإيصال الحراري</span>
          <span className="w-6 h-1 rounded-full bg-[var(--border-strong)]" />
        </div>

        <div className="flex-1 flex items-end pt-2 overflow-hidden">
          <motion.div
            initial={false}
            animate={
              isPaid
                ? { opacity: 1, y: 0 }
                : { opacity: 0.25, y: 26 }
            }
            transition={{ duration: reduced ? 0 : 0.36, ease: MOTION.easing.enterTuple }}
            className="w-full bg-[var(--bg-surface)] border border-dashed border-[var(--border-strong)] rounded-[var(--radius-sm)] p-2 space-y-1.5 text-center"
          >
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-sm)] bg-[var(--positive-subtle)] text-[var(--positive)] text-[10px] font-bold">
              <Check size={11} weight="bold" />
              <span>تم الدفع</span>
            </div>
            <div className="text-[11px] font-bold text-[var(--text-primary)]">
              <Amount value={3750} /> ج.م
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              <BdiCode>RCP-2026-8841</BdiCode>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. INVENTORY KARDEX MINI-UI: New Row Slides In, Balance Updates
 * ========================================================================== */
function MiniKardex({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [hasNewRow, setHasNewRow] = useState(reduced);

  useEffect(() => {
    if (reduced) {
      setHasNewRow(true);
      return;
    }
    if (!active) return;
    setHasNewRow(true);
    const id = setInterval(() => {
      setHasNewRow((v) => !v);
    }, 3000);
    return () => clearInterval(id);
  }, [active, reduced]);

  const currentBalance = hasNewRow ? 49 : 34;

  return (
    <div className="bg-[var(--bg-app)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden text-[11px]">
      <div className="px-3 py-2 bg-[var(--bg-subtle)] border-b border-[var(--border)] flex items-center justify-between">
        <BdiCode className="font-semibold text-[var(--text-primary)]">SKU-1042</BdiCode>
        <span className="font-semibold text-[var(--brand)]">
          الرصيد:{" "}
          <CountUp
            value={currentBalance}
            duration={340}
            triggerOnView={false}
            active={true}
          />
        </span>
      </div>

      <div className="divide-y divide-[var(--border)] bg-[var(--bg-surface)] min-h-[104px]">
        <div className="px-3 py-2 flex items-center justify-between text-[var(--text-secondary)]">
          <span>صرف مبيعات</span>
          <Qty value={-4} />
          <Qty value={34} />
        </div>
        <AnimatePresence initial={false}>
          {hasNewRow && (
            <motion.div
              key="new-kardex-row"
              initial={reduced ? false : { opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: MOTION.easing.enterTuple }}
              className="px-3 py-2 flex items-center justify-between bg-[var(--brand-subtle)] border-s-2 border-s-[var(--brand)] font-semibold"
            >
              <span className="text-[var(--brand)]">توريد جديد</span>
              <Qty value={15} signed />
              <Qty value={49} className="text-[var(--brand)]" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. WAREHOUSES TRANSFER MINI-UI: Box Moves Between Two Warehouses Along a Line
 * ========================================================================== */
function MiniWarehouseTransfer({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [transferred, setTransferred] = useState(reduced);

  useEffect(() => {
    if (reduced) {
      setTransferred(true);
      return;
    }
    if (!active) return;
    const t0 = setTimeout(() => setTransferred(true), 700);
    const id = setInterval(() => {
      setTransferred((v) => !v);
    }, 3000);
    return () => {
      clearTimeout(t0);
      clearInterval(id);
    };
  }, [active, reduced]);

  return (
    <div className="bg-[var(--bg-app)] border border-[var(--border)] rounded-[var(--radius-md)] p-3 space-y-3">
      <div className="flex items-center justify-between text-[11px]">
        <div className="text-start">
          <div className="font-semibold text-[var(--text-primary)]">مستودع القاهرة</div>
          <div className="text-[var(--text-secondary)]">
            الرصيد:{" "}
            <CountUp
              value={transferred ? 38 : 48}
              duration={360}
              triggerOnView={false}
              active={true}
              className="font-semibold text-[var(--text-primary)]"
            />
          </div>
        </div>
        <div className="text-end">
          <div className="font-semibold text-[var(--text-primary)]">الإسكندرية</div>
          <div className="text-[var(--text-secondary)]">
            الرصيد:{" "}
            <CountUp
              value={transferred ? 22 : 12}
              duration={360}
              triggerOnView={false}
              active={true}
              className="font-semibold text-[var(--positive)]"
            />
          </div>
        </div>
      </div>

      {/* Responsive SVG Track + Gliding Package Box (RTL: moves right -> left) */}
      <svg viewBox="0 0 260 36" className="w-full h-9 block overflow-visible" aria-hidden="true">
        <line x1="20" y1="18" x2="240" y2="18" stroke="var(--border-strong)" strokeWidth="2" strokeDasharray="4 4" />
        <circle cx="240" cy="18" r="4.5" fill="var(--brand)" />
        <circle cx="20" cy="18" r="4.5" fill="var(--positive)" />
        <motion.g
          initial={false}
          animate={{ x: transferred ? -156 : 0 }}
          transition={{ duration: reduced ? 0 : 0.85, ease: MOTION.easing.enterTuple }}
        >
          <rect x="176" y="6" width="52" height="24" rx="4" fill="var(--brand)" />
          <text
            x="202"
            y="21"
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill="var(--brand-on)"
          >
            10 وحدات
          </text>
        </motion.g>
      </svg>

      <div className="text-[11px] text-[var(--text-secondary)] flex items-center justify-between">
        <span>إذن تحويل مخزني</span>
        <BdiCode className="text-[var(--brand)] font-semibold">TRN-0092</BdiCode>
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. CHEQUES & BANKS MINI-UI: Timeline مستلم -> مودع -> محصّل
 * ========================================================================== */
const CHEQUE_STAGES = ["مستلم", "مودع", "محصّل"];

function MiniChequeTimeline({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [stageIdx, setStageIdx] = useState(reduced ? 2 : 0);

  useEffect(() => {
    if (reduced) {
      setStageIdx(2);
      return;
    }
    if (!active) return;
    const id = setInterval(() => {
      setStageIdx((s) => (s + 1) % CHEQUE_STAGES.length);
    }, 2000);
    return () => clearInterval(id);
  }, [active, reduced]);

  const progressScale = stageIdx === 0 ? 0.08 : stageIdx === 1 ? 0.5 : 1;

  return (
    <div className="bg-[var(--bg-app)] border border-[var(--border)] rounded-[var(--radius-md)] p-3 space-y-3">
      <div className="flex items-center justify-between text-[11px]">
        <BdiCode className="font-semibold text-[var(--brand)]">CHK-2026-0064</BdiCode>
        <Amount value={19000} className="font-bold text-[var(--text-primary)]" />
      </div>

      {/* 3-Node RTL Timeline */}
      <div className="relative pt-1 pb-1">
        <div className="h-[2px] w-full bg-[var(--border-strong)] relative">
          <div
            style={{
              transformOrigin: "right center",
              transform: `scaleX(${progressScale})`,
              transition: reduced ? "none" : `transform 380ms ${MOTION.easing.enter}`,
            }}
            className="h-full w-full bg-[var(--brand)]"
          />
        </div>

        <div className="flex items-center justify-between mt-2 text-[11px]">
          {CHEQUE_STAGES.map((label, idx) => {
            const done = idx <= stageIdx;
            const current = idx === stageIdx;
            return (
              <div key={label} className="flex items-center gap-1">
                <span
                  className={cn(
                    "w-2 h-2 rounded-full transition-colors duration-[200ms]",
                    idx === 2 && current
                      ? "bg-[var(--positive)]"
                      : done
                      ? "bg-[var(--brand)]"
                      : "bg-[var(--border-strong)]"
                  )}
                />
                <span
                  className={cn(
                    "font-medium transition-colors duration-[200ms]",
                    idx === 2 && current
                      ? "text-[var(--positive)] font-semibold"
                      : current
                      ? "text-[var(--brand)] font-semibold"
                      : "text-[var(--text-secondary)]"
                  )}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="text-[11px] text-[var(--text-secondary)] flex items-center justify-between">
        <span>البنك التجاري الدولي</span>
        <Badge tone={stageIdx === 2 ? "success" : "brand"}>{CHEQUE_STAGES[stageIdx]}</Badge>
      </div>
    </div>
  );
}

/* ============================================================================
 * 6. ANALYTICAL REPORTS MINI-UI: Small P&L Where Bars Grow
 * ========================================================================== */
const PNL_PERIODS = [
  {
    label: "الربع الرابع",
    rows: [
      { name: "الإيرادات", amount: 1485200, pct: 1, tone: "brand" },
      { name: "تكلفة المبيعات", amount: 892400, pct: 0.6, tone: "muted" },
      { name: "المصروفات التشغيلية", amount: 245000, pct: 0.24, tone: "warning" },
      { name: "صافي الربح", amount: 347800, pct: 0.36, tone: "positive" },
    ],
  },
  {
    label: "ديسمبر 2026",
    rows: [
      { name: "الإيرادات", amount: 512000, pct: 0.88, tone: "brand" },
      { name: "تكلفة المبيعات", amount: 298500, pct: 0.52, tone: "muted" },
      { name: "المصروفات التشغيلية", amount: 81200, pct: 0.18, tone: "warning" },
      { name: "صافي الربح", amount: 132300, pct: 0.3, tone: "positive" },
    ],
  },
];

function MiniPnLReport({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [periodIdx, setPeriodIdx] = useState(0);

  useEffect(() => {
    if (reduced || !active) return;
    const id = setInterval(() => {
      setPeriodIdx((p) => (p + 1) % PNL_PERIODS.length);
    }, 6000);
    return () => clearInterval(id);
  }, [active, reduced]);

  const current = PNL_PERIODS[periodIdx];

  return (
    <div className="bg-[var(--bg-app)] border border-[var(--border)] rounded-[var(--radius-md)] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between text-[11px] pb-1.5 border-b border-[var(--border)]">
        <span className="font-semibold text-[var(--text-primary)]">قائمة الدخل المختصرة</span>
        <Badge tone="neutral">{current.label}</Badge>
      </div>

      <div className="space-y-2">
        {current.rows.map((row) => (
          <div key={row.name} className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[var(--text-secondary)]">{row.name}</span>
              <CountUp
                value={row.amount}
                duration={420}
                triggerOnView={false}
                active={active || reduced}
                className={cn(
                  "font-semibold",
                  row.tone === "positive" ? "text-[var(--positive)]" : "text-[var(--text-primary)]"
                )}
              />
            </div>
            <div className="h-1.5 w-full bg-[var(--bg-surface)] rounded-[2px] overflow-hidden">
              <div
                style={{
                  transformOrigin: "right center",
                  transform: active || reduced ? `scaleX(${row.pct})` : "scaleX(0)",
                  transition: reduced ? "none" : `transform 500ms ${MOTION.easing.enter}`,
                }}
                className={cn(
                  "h-full w-full rounded-[2px]",
                  row.tone === "brand" && "bg-[var(--brand)]",
                  row.tone === "muted" && "bg-[var(--border-strong)]",
                  row.tone === "warning" && "bg-[var(--warning)]",
                  row.tone === "positive" && "bg-[var(--positive)]"
                )}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
 * 7. TAX INVOICING & QR MINI-UI: Invoice with QR + Horizontal Scan Line Sweep
 * ========================================================================== */
function MiniTaxQrInvoice({ active, reduced }: { active: boolean; reduced: boolean }) {
  const [scanDown, setScanDown] = useState(false);

  useEffect(() => {
    if (reduced || !active) return;
    const id = setInterval(() => {
      setScanDown((v) => !v);
    }, 3000);
    return () => clearInterval(id);
  }, [active, reduced]);

  return (
    <div className="bg-[var(--bg-app)] border border-[var(--border)] rounded-[var(--radius-md)] p-3.5 flex items-center justify-between gap-4">
      <div className="space-y-2 min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <BdiCode className="text-[12px] font-bold text-[var(--brand)]">INV-2026-0148</BdiCode>
          <Badge tone="success">QR معتمد</Badge>
        </div>
        <div className="space-y-1 text-[11px] text-[var(--text-secondary)]">
          <div className="flex items-center justify-between">
            <span>الصافي قبل الضريبة</span>
            <Amount value={10000} className="text-[var(--text-primary)] font-medium" />
          </div>
          <div className="flex items-center justify-between">
            <span>ضريبة القيمة المضافة (<BdiCode>14%</BdiCode>)</span>
            <Amount value={1400} className="text-[var(--text-primary)] font-medium" />
          </div>
          <div className="flex items-center justify-between pt-1 border-t border-[var(--border)] font-bold text-[var(--text-primary)]">
            <span>الإجمالي الضريبي</span>
            <Amount value={11400} className="text-[var(--brand)]" />
          </div>
        </div>
      </div>

      {/* Crisp QR Matrix + Animated Scan Line (translateY only) */}
      <div className="relative w-20 h-20 p-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-strong)] shrink-0 overflow-hidden">
        <svg viewBox="0 0 28 28" className="w-full h-full block" aria-hidden="true">
          <rect x="2" y="2" width="7" height="7" fill="var(--text-primary)" />
          <rect x="4" y="4" width="3" height="3" fill="var(--bg-surface)" />
          <rect x="19" y="2" width="7" height="7" fill="var(--text-primary)" />
          <rect x="21" y="4" width="3" height="3" fill="var(--bg-surface)" />
          <rect x="2" y="19" width="7" height="7" fill="var(--text-primary)" />
          <rect x="4" y="21" width="3" height="3" fill="var(--bg-surface)" />
          <rect x="11" y="3" width="3" height="3" fill="var(--text-primary)" />
          <rect x="12" y="11" width="4" height="4" fill="var(--brand)" />
          <rect x="19" y="12" width="3" height="3" fill="var(--text-primary)" />
          <rect x="3" y="12" width="4" height="3" fill="var(--text-primary)" />
          <rect x="12" y="19" width="3" height="6" fill="var(--text-primary)" />
          <rect x="19" y="19" width="6" height="6" fill="var(--text-primary)" />
          <rect x="21" y="21" width="2" height="2" fill="var(--bg-surface)" />
        </svg>

        {!reduced && (
          <motion.div
            aria-hidden="true"
            initial={false}
            animate={{ y: scanDown ? 64 : 6 }}
            transition={{ duration: 1.4, ease: MOTION.easing.enterTuple }}
            className="pointer-events-none absolute inset-x-1 top-0 h-[2px] bg-[var(--brand)]"
          />
        )}
      </div>
    </div>
  );
}

export function ModulesBentoSection() {
  const reduced = usePrefersReducedMotion();
  const { ref, isActive } = useActiveViewport<HTMLDivElement>();

  return (
    <section
      id="modules"
      className="py-24 lg:py-36 bg-[var(--bg-app)] border-b border-[var(--border)]"
    >
      <div ref={ref} className="max-w-6xl mx-auto px-5 space-y-12">
        <Reveal className="max-w-2xl space-y-2">
          <span className="block text-[12px] font-semibold text-[var(--brand)]">
            المنظومات المترابطة
          </span>
          <h2 className="text-[32px] sm:text-[40px] font-bold tracking-tight text-[var(--text-primary)] leading-[1.18]">
            كل وحدة تعمل كواجهة حقيقية متصلة بالدفتر
          </h2>
          <p className="text-[15px] text-[var(--text-secondary)]">
            سبع منظومات محاسبية ومخزنية مصممة للعمل اليومي المكثف — كل حركة تُسجّل مرة واحدة
            وتظهر فوراً في باقي النظام.
          </p>
        </Reveal>

        {/* Asymmetric Bento Grid: 2 Large + 3 Compact + 2 Medium (12-col desktop, 1-col mobile) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4">
          {/* Row 1: 2 Large Tiles */}
          <BentoTile
            eyebrow="01 · الأستاذ العام"
            title="دليل الحسابات والقيود المزدوجة"
            description="شجرة حسابات هرمية غير محدودة المستويات مع ترحيل فوري وميزان مراجعة متزن دائماً."
            className="md:col-span-2 lg:col-span-6"
            delayMs={0}
          >
            <MiniChartOfAccounts active={isActive} reduced={reduced} />
          </BentoTile>

          <BentoTile
            eyebrow="02 · نقطة البيع POS"
            title="كاشير سريع مربوط بالمخزون"
            description="إضافة أصناف بالباركود، تحصيل فوري، طباعة إيصال حراري، وخصم لحظي من المستودع."
            className="md:col-span-2 lg:col-span-6"
            delayMs={60}
          >
            <MiniPosTerminal active={isActive} reduced={reduced} />
          </BentoTile>

          {/* Row 2: 3 Smaller Tiles */}
          <BentoTile
            eyebrow="03 · المخزون"
            title="كارت الصنف والتقييم"
            description="تتبع دقيق لكل حركة وارد ومنصرف مع تنبيهات حد إعادة الطلب."
            className="lg:col-span-4"
            delayMs={120}
          >
            <MiniKardex active={isActive} reduced={reduced} />
          </BentoTile>

          <BentoTile
            eyebrow="04 · المستودعات"
            title="تحويلات بين الفروع والمخازن"
            description="إدارة متعددة المستودعات مع أذون تحويل موثقة وجرد مطابق للدفاتر."
            className="lg:col-span-4"
            delayMs={180}
          >
            <MiniWarehouseTransfer active={isActive} reduced={reduced} />
          </BentoTile>

          <BentoTile
            eyebrow="05 · الخزينة والبنوك"
            title="دورة حياة الشيكات وأوراق القبض"
            description="متابعة كل شيك من الاستلام وحتى الإيداع والتحصيل البنكي أو التظهير."
            className="md:col-span-2 lg:col-span-4"
            delayMs={240}
          >
            <MiniChequeTimeline active={isActive} reduced={reduced} />
          </BentoTile>

          {/* Row 3: 2 Medium Tiles */}
          <BentoTile
            eyebrow="06 · التقارير التحليلية"
            title="قائمة الدخل ومراكز التكلفة"
            description="قوائم مالية فورية وربحية كل فرع ومشروع وتصدير مباشر إلى CSV و Excel."
            className="lg:col-span-6"
            delayMs={300}
          >
            <MiniPnLReport active={isActive} reduced={reduced} />
          </BentoTile>

          <BentoTile
            eyebrow="07 · الفوترة الضريبية"
            title="فواتير ضريبية ورمز QR متوافق"
            description="احتساب ضريبة القيمة المضافة آلياً وإقرار ضريبي جاهز مع رمز QR لكل فاتورة."
            className="lg:col-span-6"
            delayMs={360}
          >
            <MiniTaxQrInvoice active={isActive} reduced={reduced} />
          </BentoTile>
        </div>
      </div>
    </section>
  );
}
