"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Reveal } from "@/components/marketing/motion/Reveal";
import { Button } from "@/components/ui/primitives/Button";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { useActiveViewport, usePrefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import {
  PlayCircle,
  CheckCircle,
  ArrowLeft,
  Receipt,
  ArrowsClockwise,
} from "@phosphor-icons/react";

interface PreviewJournalRow {
  code: string;
  account: string;
  debit: string;
  credit: string;
  appearsAtStep: number;
}

const PREVIEW_ROWS: PreviewJournalRow[] = [
  {
    code: "1101",
    account: "الخزينة الرئيسية (تحصيل الفاتورة)",
    debit: "11,400.00",
    credit: "—",
    appearsAtStep: 1,
  },
  {
    code: "4101",
    account: "إيرادات المبيعات",
    debit: "—",
    credit: "10,000.00",
    appearsAtStep: 2,
  },
  {
    code: "2102",
    account: "ضريبة القيمة المضافة (14%)",
    debit: "—",
    credit: "1,400.00",
    appearsAtStep: 3,
  },
];

export function MarketingDemoTeaser() {
  const reduced = usePrefersReducedMotion();
  const { ref, isActive } = useActiveViewport<HTMLElement>();

  // Start at step 4 (fully visible) so SSR & non-JS never show an empty card
  const [step, setStep] = useState<number>(4);

  useEffect(() => {
    if (reduced || !isActive) {
      setStep(4);
      return;
    }

    const id = setInterval(() => {
      setStep((prev) => (prev >= 4 ? 1 : prev + 1));
    }, 1750);

    return () => clearInterval(id);
  }, [isActive, reduced]);

  const isBalancedVisible = step >= 4 || reduced;

  return (
    <section
      id="demo-teaser"
      ref={ref}
      className="w-full bg-[var(--mkt-tint)] py-20 lg:py-24 border-t border-[var(--border)]"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Copy Column */}
          <Reveal className="lg:col-span-5 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--brand-subtle-border)] text-[12.5px] font-semibold text-[var(--brand)]">
              <PlayCircle size={17} weight="duotone" />
              <span>معاينة تفاعلية بدون حساب</span>
            </div>

            <h2 className="text-[32px] sm:text-[40px] font-bold text-[var(--text-primary)] leading-[1.2] tracking-tight">
              جرّب قبل ما تسجّل
            </h2>

            <p className="text-[16px] text-[var(--text-secondary)] leading-relaxed">
              عايز تشوف النظام شغال إزاي من جوّه قبل ما تاخد قرار؟ افتح صفحة التجربة الحية وجرّب المبيعات، المخزون، القيود الآلية، والتقارير ببيانات جاهزة.
            </p>

            <ul className="space-y-2.5 pt-1">
              {[
                "اكتب أي مبلغ وشوف القيد بيتبني ويتزن قدامك فوراً",
                "قلّب بين الفاتورة، كارت الصنف، وميزان المراجعة",
                "من غير إيميل، ومن غير ما تسجّل أي بيانات",
              ].map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 text-[14.5px] text-[var(--text-primary)] font-medium"
                >
                  <CheckCircle
                    size={19}
                    weight="duotone"
                    className="text-[var(--brand)] shrink-0 mt-0.5"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link href="/demo">
                <Button variant="primary" size="md" className="h-11 px-6 text-[14.5px] mk-cta-btn">
                  <span>افتح التجربة</span>
                  <ArrowLeft size={16} weight="bold" className="mk-cta-arrow" />
                </Button>
              </Link>
              <Link
                href="/signup"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-[14px] font-semibold text-[var(--text-primary)] hover:text-[var(--brand)] transition-colors"
              >
                <span>أو ابدأ تجربة مجانية 14 يوم</span>
              </Link>
            </div>
          </Reveal>

          {/* Animated Journal Entry Preview Card */}
          <Reveal delayMs={100} className="lg:col-span-7">
            <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[16px] shadow-[var(--shadow-mkt)] overflow-hidden">
              {/* Card Header */}
              <div className="px-5 py-3.5 bg-[var(--bg-subtle)] border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-[8px] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] flex items-center justify-center text-[var(--brand)]">
                    <Receipt size={18} weight="duotone" />
                  </span>
                  <div>
                    <div className="text-[13.5px] font-bold text-[var(--text-primary)]">
                      قيد يومية آلي من فاتورة مبيعات
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)]">
                      <BdiCode>INV-2026-0148</BdiCode> ← <BdiCode>JV-2026-0312</BdiCode>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border)] text-[11px] font-semibold text-[var(--text-secondary)]">
                    بيانات تجريبية
                  </span>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    title="إعادة تشغيل المعاينة"
                    aria-label="إعادة تشغيل المعاينة"
                    className="w-8 h-8 rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--brand)] hover:border-[var(--brand-subtle-border)] transition-colors"
                  >
                    <ArrowsClockwise size={15} weight="bold" />
                  </button>
                </div>
              </div>

              {/* Journal Entry Table */}
              <div className="p-5 space-y-3">
                {/* Table Columns Header */}
                <div className="grid grid-cols-12 gap-2 px-3 py-2 rounded-[8px] bg-[var(--bg-subtle)] text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  <div className="col-span-6">الحساب</div>
                  <div className="col-span-3 text-left">مدين (ج.م)</div>
                  <div className="col-span-3 text-left">دائن (ج.م)</div>
                </div>

                {/* Animated Rows */}
                <div className="space-y-2">
                  {PREVIEW_ROWS.map((row) => {
                    const visible = reduced || step >= row.appearsAtStep;
                    const isJustAdded = !reduced && step === row.appearsAtStep;
                    return (
                      <div
                        key={row.code}
                        className={cn(
                          "grid grid-cols-12 gap-2 items-center px-3 py-3 rounded-[10px] border transition-all duration-[280ms]",
                          visible
                            ? "opacity-100 translate-y-0"
                            : "opacity-25 translate-y-1",
                          isJustAdded
                            ? "bg-[var(--brand-subtle)] border-[var(--brand-subtle-border)]"
                            : "bg-[var(--bg-surface)] border-[var(--border)]"
                        )}
                      >
                        <div className="col-span-6 flex items-center gap-2 min-w-0">
                          <span className="text-[11px] font-semibold text-[var(--text-muted)] shrink-0">
                            <BdiCode>{row.code}</BdiCode>
                          </span>
                          <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                            {row.account}
                          </span>
                        </div>
                        <div className="col-span-3 text-left text-[13px] font-bold text-[var(--text-primary)] tabular-nums">
                          {row.debit}
                        </div>
                        <div className="col-span-3 text-left text-[13px] font-bold text-[var(--text-primary)] tabular-nums">
                          {row.credit}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Totals + Auto-Balanced Status */}
                <div
                  className={cn(
                    "grid grid-cols-12 gap-2 items-center px-3 py-3 rounded-[10px] border transition-colors duration-[280ms]",
                    isBalancedVisible
                      ? "bg-[var(--positive-subtle)] border-[var(--positive)]"
                      : "bg-[var(--bg-app)] border-[var(--border)]"
                  )}
                >
                  <div className="col-span-6 flex items-center gap-2">
                    <CheckCircle
                      size={18}
                      weight="duotone"
                      className={cn(
                        isBalancedVisible
                          ? "text-[var(--positive)]"
                          : "text-[var(--text-muted)]"
                      )}
                    />
                    <span
                      className={cn(
                        "text-[12.5px] font-bold",
                        isBalancedVisible
                          ? "text-[var(--positive)]"
                          : "text-[var(--text-secondary)]"
                      )}
                    >
                      {isBalancedVisible
                        ? "القيد متزن تلقائياً"
                        : "جاري بناء أطراف القيد..."}
                    </span>
                  </div>
                  <div className="col-span-3 text-left text-[13px] font-bold text-[var(--text-primary)] tabular-nums">
                    {step >= 1 ? "11,400.00" : "0.00"}
                  </div>
                  <div className="col-span-3 text-left text-[13px] font-bold text-[var(--text-primary)] tabular-nums">
                    {step >= 3 ? "11,400.00" : step === 2 ? "10,000.00" : "0.00"}
                  </div>
                </div>

                {/* Step Progress Pills */}
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4].map((idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setStep(idx)}
                        aria-label={`الخطوة ${idx}`}
                        className={cn(
                          "h-1.5 rounded-full transition-all duration-[200ms]",
                          step === idx
                            ? "w-7 bg-[var(--brand)]"
                            : "w-2 bg-[var(--border-strong)] hover:bg-[var(--text-muted)]"
                        )}
                      />
                    ))}
                  </div>
                  <Link
                    href="/demo?tab=ledger"
                    className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[var(--brand)] hover:underline"
                  >
                    <span>جرّب بأرقامك في صفحة التجربة</span>
                    <ArrowLeft size={14} weight="bold" />
                  </Link>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
