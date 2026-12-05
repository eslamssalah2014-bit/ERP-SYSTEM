"use client";

import React, { useEffect, useState } from "react";
import { MOTION, useInViewOnce, usePrefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { AnimatedIcon, AnimatedIconName } from "./motion/AnimatedIcon";
import { BdiCode } from "@/components/ui/primitives/Numeric";

interface FlowStep {
  id: string;
  title: string;
  icon: AnimatedIconName;
  snippet: React.ReactNode;
}

const FLOW_STEPS: FlowStep[] = [
  {
    id: "invoice",
    title: "فاتورة مبيعات",
    icon: "sales",
    snippet: (
      <span>
        <BdiCode className="text-[var(--brand)] font-medium">INV-2026-0148</BdiCode> · صافي{" "}
        <BdiCode>11,400.00</BdiCode> ج.م
      </span>
    ),
  },
  {
    id: "stock",
    title: "حركة مخزن",
    icon: "warehouses",
    snippet: (
      <span>
        منصرف <BdiCode className="text-[var(--negative)] font-medium">-12</BdiCode> وحدة · المستودع الرئيسي
      </span>
    ),
  },
  {
    id: "journal",
    title: "قيد يومية تلقائي",
    icon: "ledger",
    snippet: (
      <span>
        مدين: العملاء <BdiCode>11,400</BdiCode> / دائن: المبيعات <BdiCode>10,000</BdiCode> + ض.ق.م{" "}
        <BdiCode>1,400</BdiCode>
      </span>
    ),
  },
  {
    id: "gl",
    title: "الأستاذ العام",
    icon: "cheques",
    snippet: (
      <span>
        تحديث رصيد حساب <BdiCode>1102001</BdiCode> لحظياً
      </span>
    ),
  },
  {
    id: "reports",
    title: "التقارير المالية",
    icon: "reports",
    snippet: (
      <span>
        قائمة الدخل وميزان المراجعة <span className="text-[var(--positive)] font-medium">متزن</span>
      </span>
    ),
  },
];

/**
 * Motion-driven Accounting Flow Section:
 * Desktop: horizontal RTL (right -> left). Mobile: vertical (top -> bottom).
 * When entering viewport (once): connecting lines draw node-by-node, a teal dot travels
 * along the path, lighting up each node (border -> --brand, icon animates) and revealing
 * its real accounting snippet underneath.
 */
export function AccountingFlowSection() {
  const reduced = usePrefersReducedMotion();
  const { ref, inView } = useInViewOnce<HTMLElement>(0.2);

  // -1 before start, 0..4 as the teal dot reaches each node
  const [reachedStep, setReachedStep] = useState<number>(reduced ? FLOW_STEPS.length - 1 : -1);

  useEffect(() => {
    if (reduced) {
      setReachedStep(FLOW_STEPS.length - 1);
      return;
    }
    if (!inView) return;

    const timers: ReturnType<typeof setTimeout>[] = [];
    FLOW_STEPS.forEach((_, idx) => {
      const t = setTimeout(() => {
        setReachedStep(idx);
      }, 120 + idx * MOTION.stagger.flowNode);
      timers.push(t);
    });

    return () => timers.forEach(clearTimeout);
  }, [inView, reduced]);

  // Progress ratio 0..1 for the travelling teal dot along the desktop horizontal rail
  const dotProgress =
    reachedStep <= 0 ? 0 : reachedStep / (FLOW_STEPS.length - 1);

  return (
    <section
      ref={ref}
      id="workflow"
      className="py-16 bg-[var(--bg-surface)] border-y border-[var(--border)]"
    >
      <div className="max-w-6xl mx-auto px-5">
        <div className="max-w-2xl space-y-1.5 mb-10">
          <h2 className="text-[22px] font-bold text-[var(--text-primary)]">
            كيف يتدفق القيد المحاسبي داخل مخالصة تلقائياً؟
          </h2>
          <p className="text-[14px] text-[var(--text-secondary)]">
            إجراء واحد في الفواتير يحدّث المخزون ويُنشئ قيد اليومية ويرحّل الأستاذ العام والتقارير
            بلا إدخال مزدوج.
          </p>
        </div>

        {/* DESKTOP: Horizontal RTL Flow (Right -> Left) */}
        <div className="hidden lg:block relative">
          {/* 1px Connecting Track Behind Nodes (Right -> Left in RTL) */}
          <div className="relative mb-6 mx-[10%] h-px bg-[var(--border)]">
            {/* Active Brand Line Drawing Right -> Left */}
            <div
              style={{
                transformOrigin: "right center",
                transform: `scaleX(${dotProgress})`,
                transition: reduced
                  ? "none"
                  : `transform ${MOTION.stagger.flowNode}ms ${MOTION.easing.enter}`,
              }}
              className="absolute inset-0 bg-[var(--brand)]"
            />

            {/* Travelling Teal Dot (Moves Right -> Left in RTL) */}
            {reachedStep >= 0 && (
              <span
                style={{
                  right: `${dotProgress * 100}%`,
                  transform: "translate(50%, -50%)",
                  transition: reduced
                    ? "none"
                    : `right ${MOTION.stagger.flowNode}ms ${MOTION.easing.enter}`,
                }}
                className="absolute top-1/2 w-2.5 h-2.5 rounded-full bg-[var(--brand)] border-2 border-[var(--bg-surface)]"
              />
            )}
          </div>

          <div className="grid grid-cols-5 gap-3.5">
            {FLOW_STEPS.map((step, idx) => {
              const reached = reduced || reachedStep >= idx;
              const isCurrent = reachedStep === idx;

              return (
                <div key={step.id} className="space-y-2.5">
                  <div
                    style={{
                      transition: reduced
                        ? "none"
                        : `border-color 240ms ${MOTION.easing.state}, background-color 240ms ${MOTION.easing.state}`,
                    }}
                    className={cn(
                      "p-3.5 rounded-[var(--radius-md)] border bg-[var(--bg-surface)] space-y-2",
                      reached ? "border-[var(--brand)]" : "border-[var(--border)]"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "w-8 h-8 rounded-[var(--radius-sm)] inline-flex items-center justify-center transition-colors duration-200",
                          reached
                            ? "bg-[var(--brand-subtle)] text-[var(--brand)]"
                            : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                        )}
                      >
                        <AnimatedIcon name={step.icon} active={isCurrent || (reached && idx === 0)} size={18} />
                      </span>
                      <BdiCode className="text-[11px] text-[var(--text-muted)]">
                        0{idx + 1}
                      </BdiCode>
                    </div>
                    <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                      {step.title}
                    </div>
                  </div>

                  {/* Realistic Accounting Snippet Under Each Node */}
                  <div
                    style={{
                      opacity: reached ? 1 : 0,
                      transform: reached ? "translate3d(0, 0, 0)" : "translate3d(0, 6px, 0)",
                      transition: reduced
                        ? "none"
                        : `opacity 300ms ${MOTION.easing.enter}, transform 300ms ${MOTION.easing.enter}`,
                    }}
                    className="px-2.5 py-2 rounded-[var(--radius-sm)] bg-[var(--bg-app)] border border-[var(--border)] text-[11px] text-[var(--text-secondary)] leading-relaxed min-h-[54px]"
                  >
                    {step.snippet}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* MOBILE / TABLET: Vertical Flow (Top -> Bottom) */}
        <div className="lg:hidden relative ps-6 space-y-4">
          {/* Vertical 1px Track */}
          <div className="absolute top-4 bottom-4 start-2.5 w-px bg-[var(--border)]">
            <div
              style={{
                transformOrigin: "top center",
                transform: `scaleY(${dotProgress})`,
                transition: reduced
                  ? "none"
                  : `transform ${MOTION.stagger.flowNode}ms ${MOTION.easing.enter}`,
              }}
              className="absolute inset-0 bg-[var(--brand)]"
            />
          </div>

          {FLOW_STEPS.map((step, idx) => {
            const reached = reduced || reachedStep >= idx;
            const isCurrent = reachedStep === idx;

            return (
              <div key={step.id} className="relative">
                {/* Node Dot on Vertical Track */}
                <span
                  className={cn(
                    "absolute -start-[20px] top-4 w-2.5 h-2.5 rounded-full border-2 border-[var(--bg-surface)] transition-colors duration-200",
                    reached ? "bg-[var(--brand)]" : "bg-[var(--border-strong)]"
                  )}
                />

                <div
                  className={cn(
                    "p-3.5 rounded-[var(--radius-md)] border bg-[var(--bg-surface)] space-y-1.5 transition-colors duration-200",
                    reached ? "border-[var(--brand)]" : "border-[var(--border)]"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "w-7 h-7 rounded-[var(--radius-sm)] inline-flex items-center justify-center shrink-0",
                        reached
                          ? "bg-[var(--brand-subtle)] text-[var(--brand)]"
                          : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                      )}
                    >
                      <AnimatedIcon name={step.icon} active={isCurrent} size={16} />
                    </span>
                    <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                      {step.title}
                    </span>
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)] leading-relaxed ps-9">
                    {step.snippet}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
