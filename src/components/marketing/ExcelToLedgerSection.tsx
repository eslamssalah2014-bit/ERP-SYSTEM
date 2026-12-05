"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  MOTION,
  useInViewOnce,
  usePrefersReducedMotion,
} from "@/lib/motion";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives/Badge";
import { Amount, BdiCode } from "@/components/ui/primitives/Numeric";
import { Reveal } from "./motion/Reveal";
import { DrawPath } from "./motion/DrawPath";
import { ArrowCounterClockwise } from "@phosphor-icons/react";

interface ExcelRow {
  rowNum: number;
  colA: string;
  colB: string;
  colC: string;
  colD: string;
  isError?: boolean;
  isWarning?: boolean;
}

const EXCEL_ROWS: ExcelRow[] = [
  { rowNum: 2, colA: "فاتورة 148", colB: "شركة الدلتا", colC: "28500", colD: "=C2*0.14" },
  { rowNum: 3, colA: "ضريبة ؟؟", colB: "#REF!", colC: "#VALUE!", colD: "غير محسوب", isError: true },
  { rowNum: 4, colA: "مخزن", colB: "محرك 3 حصان", colC: "16200", colD: "نسخ مكرر", isWarning: true },
  { rowNum: 5, colA: "عميل؟", colB: "تعديل يدوي", colC: "-4250", colD: "#REF!", isError: true },
  { rowNum: 6, colA: "مبيعات", colB: "شركة الدلتا", colC: "25000", colD: "فرق رصيد", isWarning: true },
];

interface LedgerRow {
  code: string;
  account: string;
  debit: number;
  credit: number;
}

const LEDGER_ROWS: LedgerRow[] = [
  { code: "1102001", account: "عملاء المبيعات — شركة الدلتا", debit: 28500, credit: 0 },
  { code: "4101", account: "إيرادات المبيعات", debit: 0, credit: 25000 },
  { code: "2102", account: "ضريبة القيمة المضافة (14%)", debit: 0, credit: 3500 },
  { code: "5101", account: "تكلفة البضاعة المباعة", debit: 16200, credit: 0 },
  { code: "1104", account: "المخزون السلعي (صرف آلي)", debit: 0, credit: 16200 },
];

export function ExcelToLedgerSection() {
  const reduced = usePrefersReducedMotion();
  const { ref, inView } = useInViewOnce<HTMLDivElement>(0.22);

  const [playCycle, setPlayCycle] = useState(0);
  const [settled, setSettled] = useState(false);

  const shouldAnimate = inView || playCycle > 0;

  useEffect(() => {
    if (reduced) {
      setSettled(true);
      return;
    }
    if (!shouldAnimate) return;
    setSettled(false);
    const t = setTimeout(() => setSettled(true), 680);
    return () => clearTimeout(t);
  }, [shouldAnimate, playCycle, reduced]);

  const handleReplay = () => {
    if (reduced) return;
    setSettled(false);
    setPlayCycle((c) => c + 1);
  };

  return (
    <section
      id="before-after"
      className="py-24 lg:py-36 bg-[var(--bg-surface)] border-b border-[var(--border)]"
    >
      <div ref={ref} className="max-w-6xl mx-auto px-5 space-y-10">
        {/* Eyebrow + One-Sentence Headline */}
        <Reveal className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <span className="block text-[12px] font-semibold text-[var(--brand)]">
              من Excel للنظام
            </span>
            <h2 className="text-[32px] sm:text-[40px] font-bold tracking-tight text-[var(--text-primary)] leading-[1.18]">
              وقّف الحسابات على الشيتات
            </h2>
            <p className="text-[15px] text-[var(--text-secondary)]">
              بدل المعادلات المكسورة والأرصدة غير المتطابقة، كل عملية في مخالصة تتحوّل فوراً إلى
              قيد مزدوج متزن ومربوط بالمخزون.
            </p>
          </div>

          {!reduced && (
            <button
              type="button"
              onClick={handleReplay}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <ArrowCounterClockwise size={14} weight="regular" />
              <span>إعادة التحويل</span>
            </button>
          )}
        </Reveal>

        {/* Before / After Comparison Grid
            Desktop (RTL): lg:order-2 = Left (Messy Excel), lg:order-1 = Right (Clean Mokhalasa Ledger)
            Mobile: Messy Excel first (order-1), Clean Ledger second (order-2) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* LEFT on desktop (Before: Messy Spreadsheet) */}
          <div className="order-1 lg:order-2 lg:col-span-6 flex flex-col bg-[var(--bg-app)] border border-[var(--border)] rounded-[var(--radius-lg)] overflow-hidden">
            {/* Spreadsheet Top Bar */}
            <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-[var(--negative-subtle)] text-[var(--negative)]">
                  قبل
                </span>
                <BdiCode className="text-[12px] text-[var(--text-secondary)] truncate">
                  sales_inventory_final_v4.xlsx
                </BdiCode>
              </div>
              <Badge tone="danger">أخطاء معادلات</Badge>
            </div>

            {/* Spreadsheet Grid */}
            <div className="flex-1 overflow-x-auto bg-[var(--bg-surface)]">
              <table className="w-full border-collapse text-[12px] font-mono tabular-nums">
                <thead>
                  <tr className="h-8 bg-[var(--bg-subtle)] text-[var(--text-muted)] border-b border-[var(--border)]">
                    <th className="w-8 px-2 border-e border-[var(--border)] text-center font-normal">#</th>
                    <th className="px-2.5 border-e border-[var(--border)] text-start font-normal">A</th>
                    <th className="px-2.5 border-e border-[var(--border)] text-start font-normal">B</th>
                    <th className="px-2.5 border-e border-[var(--border)] text-end font-normal">C</th>
                    <th className="px-2.5 text-start font-normal">D</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {EXCEL_ROWS.map((row, idx) => (
                    <motion.tr
                      key={`${playCycle}-${row.rowNum}`}
                      initial={false}
                      animate={
                        !reduced && shouldAnimate
                          ? { opacity: 0.58, x: 0 }
                          : { opacity: 1, x: 0 }
                      }
                      transition={{
                        duration: 0.35,
                        delay: reduced ? 0 : idx * 0.08,
                        ease: MOTION.easing.enterTuple,
                      }}
                      className={cn(
                        "h-10",
                        row.isError && "bg-[var(--negative-subtle)]",
                        row.isWarning && "bg-[var(--warning-subtle)]"
                      )}
                    >
                      <td className="px-2 border-e border-[var(--border)] bg-[var(--bg-subtle)] text-center text-[11px] text-[var(--text-muted)]">
                        {row.rowNum}
                      </td>
                      <td className="px-2.5 border-e border-[var(--border)] text-[var(--text-primary)] font-sans">
                        {row.colA}
                      </td>
                      <td
                        className={cn(
                          "px-2.5 border-e border-[var(--border)]",
                          row.colB.startsWith("#")
                            ? "text-[var(--negative)] font-bold"
                            : "text-[var(--text-secondary)] font-sans"
                        )}
                      >
                        <BdiCode>{row.colB}</BdiCode>
                      </td>
                      <td
                        className={cn(
                          "px-2.5 border-e border-[var(--border)] text-end",
                          row.colC.startsWith("#") || row.colC.startsWith("-")
                            ? "text-[var(--negative)] font-bold"
                            : "text-[var(--text-primary)]"
                        )}
                      >
                        <BdiCode>{row.colC}</BdiCode>
                      </td>
                      <td
                        className={cn(
                          "px-2.5",
                          row.colD.startsWith("#")
                            ? "text-[var(--negative)] font-bold"
                            : row.isWarning
                            ? "text-[var(--warning)] font-sans"
                            : "text-[var(--text-secondary)]"
                        )}
                      >
                        <BdiCode>{row.colD}</BdiCode>
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Unbalanced Footer */}
            <div className="px-4 py-3 bg-[var(--negative-subtle)] border-t border-[var(--border)] flex items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-2 text-[var(--negative)] font-semibold">
                <span>غير متزن</span>
                <span className="text-[var(--text-secondary)] font-normal">·</span>
                <span className="font-normal">
                  الفرق: <BdiCode className="font-semibold">-4,250.00</BdiCode> ج.م
                </span>
              </div>
              <BdiCode className="text-[11px] text-[var(--negative)]">2 #REF!</BdiCode>
            </div>
          </div>

          {/* RIGHT on desktop (After: Clean Balanced Mokhalasa Ledger) */}
          <div className="order-2 lg:order-1 lg:col-span-6 flex flex-col bg-[var(--bg-surface)] border border-[var(--brand)] rounded-[var(--radius-lg)] overflow-hidden">
            {/* Ledger Top Bar */}
            <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-[var(--brand-subtle)] text-[var(--brand)]">
                  بعد
                </span>
                <span className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                  دفتر الأستاذ — مخالصة
                </span>
                <BdiCode className="text-[11px] text-[var(--brand)] font-semibold">
                  JV-2026-0312
                </BdiCode>
              </div>
              <Badge tone="brand">قيد آلي</Badge>
            </div>

            {/* Ledger Table with Cells Flying In from Left (Messy Sheet) & Snapping to Rows */}
            <div className="flex-1 overflow-x-auto bg-[var(--bg-surface)]">
              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr className="h-8 bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
                    <th className="px-3 text-start font-medium">الكود</th>
                    <th className="px-3 text-start font-medium">الحساب</th>
                    <th className="px-3 text-end font-medium">مدين (ج.م)</th>
                    <th className="px-3 text-end font-medium">دائن (ج.م)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {LEDGER_ROWS.map((row, idx) => (
                    <motion.tr
                      key={`${playCycle}-${row.code}`}
                      initial={
                        reduced
                          ? false
                          : { opacity: 0, x: -48, scale: 0.97 }
                      }
                      animate={
                        shouldAnimate || reduced
                          ? { opacity: 1, x: 0, scale: 1 }
                          : { opacity: 0, x: -48, scale: 0.97 }
                      }
                      transition={{
                        duration: 0.42,
                        delay: reduced ? 0 : idx * 0.085,
                        ease: MOTION.easing.enterTuple,
                      }}
                      className="h-10"
                    >
                      <td className="px-3 text-[var(--text-secondary)]">
                        <BdiCode>{row.code}</BdiCode>
                      </td>
                      <td className="px-3 font-medium text-[var(--text-primary)]">
                        {row.account}
                      </td>
                      <td className="px-3 text-end font-semibold">
                        {row.debit > 0 ? (
                          <Amount value={row.debit} />
                        ) : (
                          <span className="text-[var(--text-muted)]">—</span>
                        )}
                      </td>
                      <td className="px-3 text-end font-semibold">
                        {row.credit > 0 ? (
                          <Amount value={row.credit} />
                        ) : (
                          <span className="text-[var(--text-muted)]">—</span>
                        )}
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Animated Total Status: Red "غير متزن" -> Teal "متزن ✓" */}
            <div
              className={cn(
                "px-4 py-3 border-t flex flex-wrap items-center justify-between gap-2 text-[12px] transition-colors duration-[260ms]",
                settled
                  ? "bg-[var(--brand-subtle)] border-[var(--brand)]"
                  : "bg-[var(--negative-subtle)] border-[var(--border)]"
              )}
            >
              <div className="flex items-center gap-2 font-semibold">
                {settled ? (
                  <span className="inline-flex items-center gap-1.5 text-[var(--brand)]">
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 16 16"
                      fill="none"
                      aria-hidden="true"
                    >
                      <DrawPath
                        d="M3 8.5l3.2 3.2L13 4.5"
                        active={settled}
                        stroke="var(--brand)"
                        strokeWidth={2}
                        durationMs={300}
                      />
                    </svg>
                    <span>متزن</span>
                  </span>
                ) : (
                  <span className="text-[var(--negative)]">غير متزن</span>
                )}
                <span className="text-[var(--text-muted)] font-normal">·</span>
                <span className="text-[var(--text-secondary)] font-normal">
                  الفرق: <BdiCode className="font-semibold text-[var(--text-primary)]">0.00</BdiCode>
                </span>
              </div>

              <div className="flex items-center gap-4 font-semibold text-[var(--text-primary)]">
                <span>
                  مدين: <Amount value={44700} className="text-[var(--brand)]" />
                </span>
                <span>
                  دائن: <Amount value={44700} className="text-[var(--brand)]" />
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
