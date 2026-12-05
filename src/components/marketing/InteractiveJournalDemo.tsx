"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { MOTION, usePrefersReducedMotion } from "@/lib/motion";
import { cn, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/primitives/Button";
import { Badge } from "@/components/ui/primitives/Badge";
import { Amount, Qty, BdiCode } from "@/components/ui/primitives/Numeric";
import { CountUp } from "./motion/CountUp";
import { Reveal } from "./motion/Reveal";
import { ArrowLeft } from "@phosphor-icons/react";

type OperationType = "sales" | "purchase" | "return" | "receipt";

interface JournalLine {
  code: string;
  account: string;
  debit: number;
  credit: number;
}

const OPERATIONS: Array<{ id: OperationType; label: string }> = [
  { id: "sales", label: "فاتورة مبيعات" },
  { id: "purchase", label: "فاتورة مشتريات" },
  { id: "return", label: "مرتجع مبيعات" },
  { id: "receipt", label: "سند قبض" },
];

const QUICK_AMOUNTS = [5000, 10000, 25000, 100000];
const BASE_PARTY_BALANCE = 42000;
const BASE_STOCK_QTY = 34;
const BASE_TRIAL_TOTAL = 1648400;

export function InteractiveJournalDemo() {
  const reduced = usePrefersReducedMotion();

  const [operation, setOperation] = useState<OperationType>("sales");
  const [amountInput, setAmountInput] = useState<string>("10000");
  const [vatEnabled, setVatEnabled] = useState<boolean>(true);
  const [scaleTilt, setScaleTilt] = useState<number>(0);

  const numericAmount = useMemo(() => {
    const parsed = parseFloat(amountInput.replace(/,/g, ""));
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.min(parsed, 99999999);
  }, [amountInput]);

  // Subtle balance-scale settling animation whenever inputs change (tilts 4.5deg -> levels to 0deg)
  useEffect(() => {
    if (reduced) {
      setScaleTilt(0);
      return;
    }
    setScaleTilt(operation === "purchase" || operation === "return" ? -4.5 : 4.5);
    const t = setTimeout(() => setScaleTilt(0), 170);
    return () => clearTimeout(t);
  }, [operation, numericAmount, vatEnabled, reduced]);

  const effectiveVatOn = operation !== "receipt" && vatEnabled;
  const vatAmount = effectiveVatOn ? Number((numericAmount * 0.14).toFixed(2)) : 0;
  const totalWithVat = Number((numericAmount + vatAmount).toFixed(2));

  // Build exact double-entry journal lines
  const journalLines = useMemo<JournalLine[]>(() => {
    if (operation === "sales") {
      const lines: JournalLine[] = [
        { code: "1102001", account: "عملاء المبيعات — شركة الدلتا", debit: totalWithVat, credit: 0 },
        { code: "4101", account: "إيرادات المبيعات", debit: 0, credit: numericAmount },
      ];
      if (effectiveVatOn) {
        lines.push({
          code: "2102",
          account: "ضريبة القيمة المضافة (مخرجات 14%)",
          debit: 0,
          credit: vatAmount,
        });
      }
      return lines;
    }

    if (operation === "purchase") {
      const lines: JournalLine[] = [
        { code: "1104", account: "المخزون السلعي — المستودع الرئيسي", debit: numericAmount, credit: 0 },
      ];
      if (effectiveVatOn) {
        lines.push({
          code: "1106",
          account: "ضريبة القيمة المضافة (مدخلات 14%)",
          debit: vatAmount,
          credit: 0,
        });
      }
      lines.push({
        code: "2101",
        account: "الموردون — مؤسسة النيل للاستيراد",
        debit: 0,
        credit: totalWithVat,
      });
      return lines;
    }

    if (operation === "return") {
      const lines: JournalLine[] = [
        { code: "4102", account: "مرتجعات ومسموحات المبيعات", debit: numericAmount, credit: 0 },
      ];
      if (effectiveVatOn) {
        lines.push({
          code: "2102",
          account: "ضريبة القيمة المضافة (تسوية مرتجع)",
          debit: vatAmount,
          credit: 0,
        });
      }
      lines.push({
        code: "1102001",
        account: "عملاء المبيعات — شركة الدلتا",
        debit: 0,
        credit: totalWithVat,
      });
      return lines;
    }

    // Cash Receipt
    return [
      { code: "1101001", account: "الخزينة النقدية الرئيسية", debit: numericAmount, credit: 0 },
      { code: "1102001", account: "عملاء المبيعات — شركة الدلتا", debit: 0, credit: numericAmount },
    ];
  }, [operation, numericAmount, vatAmount, totalWithVat, effectiveVatOn]);

  const totalDebit = journalLines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = journalLines.reduce((s, l) => s + l.credit, 0);

  // Stock Movement Computation
  const stockEffect = useMemo(() => {
    if (numericAmount <= 0) {
      return {
        hasMovement: false,
        label: "أدخل مبلغاً لعرض حركة المخزون",
        delta: 0,
        afterQty: BASE_STOCK_QTY,
      };
    }
    const unitQty = Math.max(1, Math.min(25, Math.round(numericAmount / 2500) || 1));
    if (operation === "sales") {
      return {
        hasMovement: true,
        label: "أمر صرف مبيعات",
        delta: -unitQty,
        afterQty: BASE_STOCK_QTY - unitQty,
      };
    }
    if (operation === "purchase") {
      return {
        hasMovement: true,
        label: "إذن إضافة مشتريات",
        delta: unitQty,
        afterQty: BASE_STOCK_QTY + unitQty,
      };
    }
    if (operation === "return") {
      return {
        hasMovement: true,
        label: "إذن ارتجاع للمخزن",
        delta: unitQty,
        afterQty: BASE_STOCK_QTY + unitQty,
      };
    }
    return {
      hasMovement: false,
      label: "لا يؤثر على المخزون (تحصيل نقدي)",
      delta: 0,
      afterQty: BASE_STOCK_QTY,
    };
  }, [operation, numericAmount]);

  // Customer / Supplier Balance Update
  const partyEffect = useMemo(() => {
    if (operation === "purchase") {
      return {
        role: "رصيد المورد — مؤسسة النيل للاستيراد",
        delta: totalWithVat,
        after: BASE_PARTY_BALANCE + totalWithVat,
      };
    }
    if (operation === "sales") {
      return {
        role: "رصيد العميل — شركة الدلتا",
        delta: totalWithVat,
        after: BASE_PARTY_BALANCE + totalWithVat,
      };
    }
    if (operation === "return") {
      return {
        role: "رصيد العميل — شركة الدلتا",
        delta: -totalWithVat,
        after: BASE_PARTY_BALANCE - totalWithVat,
      };
    }
    return {
      role: "رصيد العميل — شركة الدلتا",
      delta: -numericAmount,
      after: BASE_PARTY_BALANCE - numericAmount,
    };
  }, [operation, totalWithVat, numericAmount]);

  const updatedTrialTotal = BASE_TRIAL_TOTAL + totalDebit;

  return (
    <section
      id="interactive-demo"
      className="py-24 lg:py-36 bg-[var(--bg-app)] border-b border-[var(--border)]"
    >
      <div className="max-w-6xl mx-auto px-5 space-y-10">
        {/* Section Eyebrow + Heading (36-44px rhythm) */}
        <Reveal className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2.5">
              <span className="text-[12px] font-semibold text-[var(--brand)]">
                تجربة فورية بدون تسجيل
              </span>
              <Badge tone="brand">عرض توضيحي</Badge>
            </div>
            <h2 className="text-[32px] sm:text-[40px] font-bold tracking-tight text-[var(--text-primary)] leading-[1.18]">
              جرّب القيد بنفسك
            </h2>
            <p className="text-[15px] text-[var(--text-secondary)]">
              اختر نوع العملية واكتب أي مبلغ وشاهد لحظياً كيف يولّد مخالصة قيد اليومية المتزن
              ويحدّث المخزون ورصيد العميل وميزان المراجعة.
            </p>
          </div>
        </Reveal>

        {/* Interactive Workspace Box */}
        <Reveal delayMs={80}>
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-lg)] p-4 sm:p-6 space-y-5">
            {/* Controls Bar */}
            <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              {/* Operation Picker */}
              <div className="lg:col-span-5 space-y-1.5">
                <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
                  نوع العملية المحاسبية
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {OPERATIONS.map((op) => {
                    const active = operation === op.id;
                    return (
                      <button
                        key={op.id}
                        type="button"
                        onClick={() => setOperation(op.id)}
                        className={cn(
                          "h-9 px-2.5 rounded-[var(--radius-sm)] text-[12px] font-medium border cursor-pointer transition-colors duration-[160ms] whitespace-nowrap",
                          active
                            ? "bg-[var(--brand)] text-[var(--brand-on)] border-[var(--brand)]"
                            : "bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                        )}
                      >
                        {op.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Amount Input + Quick Chips */}
              <div className="lg:col-span-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="demo-amount-input"
                    className="text-[12px] font-medium text-[var(--text-secondary)]"
                  >
                    المبلغ الأساسي (ج.م)
                  </label>
                  <div className="flex items-center gap-1">
                    {QUICK_AMOUNTS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAmountInput(String(preset))}
                        className={cn(
                          "px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded-[var(--radius-sm)] border cursor-pointer transition-colors",
                          numericAmount === preset
                            ? "bg-[var(--brand-subtle)] text-[var(--brand)] border-[var(--brand)]"
                            : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-primary)]"
                        )}
                      >
                        {formatNumber(preset)}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="demo-amount-input"
                  type="number"
                  min={0}
                  step="any"
                  dir="ltr"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full h-9 px-3 bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] font-mono tabular-nums text-[14px] font-semibold text-end focus:outline-none focus:border-[var(--brand)] focus:shadow-[var(--focus-ring)]"
                />
              </div>

              {/* VAT 14% Toggle */}
              <div className="lg:col-span-3 space-y-1.5">
                <span className="block text-[12px] font-medium text-[var(--text-secondary)]">
                  ضريبة القيمة المضافة (<BdiCode>14%</BdiCode>)
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={effectiveVatOn}
                  disabled={operation === "receipt"}
                  onClick={() => setVatEnabled((v) => !v)}
                  className={cn(
                    "w-full h-9 px-3 rounded-[var(--radius-sm)] border flex items-center justify-between gap-2 text-[12px] font-medium transition-colors duration-[160ms]",
                    operation === "receipt"
                      ? "bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--text-muted)] cursor-not-allowed"
                      : effectiveVatOn
                      ? "bg-[var(--brand-subtle)] border-[var(--brand)] text-[var(--brand)] cursor-pointer"
                      : "bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-secondary)] cursor-pointer"
                  )}
                >
                  <span>
                    {operation === "receipt"
                      ? "لا تنطبق على السند"
                      : effectiveVatOn
                      ? "مفعّلة (+14%)"
                      : "بدون ضريبة (0%)"}
                  </span>
                  <span
                    className={cn(
                      "w-8 h-[18px] rounded-full p-0.5 flex items-center transition-colors duration-[160ms]",
                      effectiveVatOn ? "bg-[var(--brand)] justify-start" : "bg-[var(--border-strong)] justify-end"
                    )}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-[var(--bg-surface)] block" />
                  </span>
                </button>
              </div>
            </div>

            {/* Live Animated Outputs Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Output 1: Automatic Double-Entry Journal (7 cols) */}
              <div className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden flex flex-col justify-between">
                <div>
                  <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border)] flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                      قيد اليومية التلقائي
                    </span>
                    <Badge tone="brand">ترحيل فوري</Badge>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-[13px]">
                      <thead>
                        <tr className="h-9 bg-[var(--bg-subtle)]/60 border-b border-[var(--border)] text-[12px] text-[var(--text-secondary)] font-medium">
                          <th className="px-3 text-start">كود الحساب</th>
                          <th className="px-3 text-start">البيان / الحساب</th>
                          <th className="px-3 text-end">مدين (ج.م)</th>
                          <th className="px-3 text-end">دائن (ج.م)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {journalLines.map((line, idx) => (
                          <motion.tr
                            key={`${operation}-${line.code}-${effectiveVatOn}`}
                            initial={reduced ? false : { opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: 0.24,
                              delay: reduced ? 0 : idx * (MOTION.stagger.demoRow / 1000),
                              ease: MOTION.easing.enterTuple,
                            }}
                            className="h-10"
                          >
                            <td className="px-3 text-[var(--text-secondary)]">
                              <BdiCode>{line.code}</BdiCode>
                            </td>
                            <td className="px-3 font-medium text-[var(--text-primary)]">
                              {line.account}
                            </td>
                            <td className="px-3 text-end font-semibold">
                              {line.debit > 0 ? (
                                <CountUp
                                  value={line.debit}
                                  decimals={2}
                                  duration={360}
                                  triggerOnView={false}
                                  active={true}
                                />
                              ) : (
                                <span className="text-[var(--text-muted)]">—</span>
                              )}
                            </td>
                            <td className="px-3 text-end font-semibold">
                              {line.credit > 0 ? (
                                <CountUp
                                  value={line.credit}
                                  decimals={2}
                                  duration={360}
                                  triggerOnView={false}
                                  active={true}
                                />
                              ) : (
                                <span className="text-[var(--text-muted)]">—</span>
                              )}
                            </td>
                          </motion.tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Sticky Totals Footer */}
                <div className="px-3 py-2.5 bg-[var(--bg-subtle)] border-t border-[var(--border-strong)] flex items-center justify-between text-[13px] font-bold">
                  <span className="text-[var(--text-primary)]">إجمالي القيد</span>
                  <div className="flex items-center gap-6">
                    <span className="text-[var(--text-secondary)] text-[12px] font-medium">
                      مدين:{" "}
                      <CountUp
                        value={totalDebit}
                        decimals={2}
                        duration={360}
                        triggerOnView={false}
                        active={true}
                        className="text-[var(--brand)] font-bold text-[13px]"
                      />
                    </span>
                    <span className="text-[var(--text-secondary)] text-[12px] font-medium">
                      دائن:{" "}
                      <CountUp
                        value={totalCredit}
                        decimals={2}
                        duration={360}
                        triggerOnView={false}
                        active={true}
                        className="text-[var(--brand)] font-bold text-[13px]"
                      />
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Side: Stock + Party Balance + Mini Trial Balance with Levelling Scale (5 cols) */}
              <div className="lg:col-span-5 flex flex-col gap-3">
                {/* Output 2: Stock Movement */}
                <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold text-[var(--text-primary)]">حركة المخزون</span>
                    <span className="text-[var(--text-secondary)]">{stockEffect.label}</span>
                  </div>
                  <div className="flex items-center justify-between text-[13px] pt-1 border-t border-[var(--border)]">
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--text-primary)] truncate">
                        محرك كهربائي 3 حصان
                      </div>
                      <BdiCode className="text-[11px] text-[var(--text-secondary)]">SKU-1042</BdiCode>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {stockEffect.hasMovement ? (
                        <Qty value={stockEffect.delta} signed className="font-semibold" />
                      ) : (
                        <span className="text-[12px] text-[var(--text-muted)]">بدون حركة</span>
                      )}
                      <div className="text-end">
                        <div className="text-[10px] text-[var(--text-secondary)]">الرصيد الجديد</div>
                        <CountUp
                          value={stockEffect.afterQty}
                          duration={360}
                          triggerOnView={false}
                          active={true}
                          className="text-[14px] font-bold text-[var(--text-primary)]"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Output 3: Customer / Supplier Balance */}
                <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold text-[var(--text-primary)]">{partyEffect.role}</span>
                    <Amount
                      value={partyEffect.delta}
                      showPlus
                      colorBySign
                      className="text-[12px] font-semibold"
                    />
                  </div>
                  <div className="flex items-baseline justify-between pt-1 border-t border-[var(--border)]">
                    <span className="text-[12px] text-[var(--text-secondary)]">
                      السابق: <Amount value={BASE_PARTY_BALANCE} />
                    </span>
                    <span className="text-[15px] font-bold text-[var(--text-primary)]">
                      <CountUp
                        value={partyEffect.after}
                        decimals={2}
                        duration={360}
                        triggerOnView={false}
                        active={true}
                      />{" "}
                      <span className="text-[11px] font-normal text-[var(--text-secondary)]">ج.م</span>
                    </span>
                  </div>
                </div>

                {/* Output 4: Mini Trial Balance + Animated Levelling Scale SVG */}
                <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-3.5 flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                        ميزان المراجعة المصغّر
                      </span>
                      <Badge tone="success">متزن</Badge>
                    </div>
                    <div className="flex items-center gap-4 text-[12px] text-[var(--text-secondary)]">
                      <span>
                        مدين:{" "}
                        <CountUp
                          value={updatedTrialTotal}
                          decimals={2}
                          duration={360}
                          triggerOnView={false}
                          active={true}
                          className="text-[var(--text-primary)] font-semibold"
                        />
                      </span>
                      <span>
                        دائن:{" "}
                        <CountUp
                          value={updatedTrialTotal}
                          decimals={2}
                          duration={360}
                          triggerOnView={false}
                          active={true}
                          className="text-[var(--text-primary)] font-semibold"
                        />
                      </span>
                    </div>
                  </div>

                  {/* Levelling Balance Scale SVG */}
                  <svg
                    width="36"
                    height="36"
                    viewBox="0 0 36 36"
                    fill="none"
                    stroke="var(--brand)"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="shrink-0"
                    aria-hidden="true"
                  >
                    {/* Pillar & Base */}
                    <line x1="18" y1="8" x2="18" y2="29" />
                    <line x1="12" y1="29" x2="24" y2="29" />
                    {/* Tilting & Levelling Beam */}
                    <g
                      style={{
                        transformOrigin: "18px 11px",
                        transform: `rotate(${scaleTilt}deg)`,
                        transition: reduced
                          ? "none"
                          : `transform 360ms ${MOTION.easing.enter}`,
                      }}
                    >
                      <line x1="7" y1="11" x2="29" y2="11" />
                      <path d="M7 11l-3 7h6l-3-7Z" />
                      <path d="M29 11l-3 7h6l-3-7Z" />
                    </g>
                    <circle cx="18" cy="11" r="1.5" fill="var(--brand)" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Bottom CTA Strip */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)]">
              <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                عجبك؟ أنشئ شركتك في أقل من <BdiCode>30</BdiCode> ثانية
              </span>
              <Link href="/signup?plan=professional&trial=1">
                <Button variant="primary" className="mk-cta-btn h-9 px-5 text-[13px]">
                  <span>ابدأ التجربة المجانية 14 يوم</span>
                  <ArrowLeft size={15} weight="regular" className="mk-cta-arrow" />
                </Button>
              </Link>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
