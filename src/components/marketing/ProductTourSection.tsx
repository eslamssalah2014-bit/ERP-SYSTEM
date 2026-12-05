"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { MOTION, usePrefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives/Badge";
import { Amount, Qty, BdiCode } from "@/components/ui/primitives/Numeric";
import { CountUp } from "./motion/CountUp";
import { Reveal } from "./motion/Reveal";

interface TourStep {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  description: string;
  highlightNote: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: "invoice",
    number: "01",
    title: "إصدار فاتورة مبيعات",
    subtitle: "نقطة البداية — الفوترة الضريبية",
    description:
      "تُسجّل الفاتورة للعميل مع الأصناف والأسعار، ويحسب النظام ضريبة القيمة المضافة 14% تلقائياً مع ترقيم تسلسلي غير قابل للتكرار.",
    highlightNote: "INV-2026-0148 · إجمالي 11,400.00 ج.م",
  },
  {
    id: "inventory",
    number: "02",
    title: "خصم المخزون تلقائياً",
    subtitle: "المستودع الرئيسي — كارت الصنف",
    description:
      "في نفس لحظة اعتماد الفاتورة يصدر أمر صرف مخزني، وتنخفض كمية الصنف SKU-1042 من 38 إلى 34 وحدة مع احتساب تكلفة البضاعة المباعة.",
    highlightNote: "SKU-1042 · منصرف -4 · الرصيد 34",
  },
  {
    id: "journal",
    number: "03",
    title: "قيد يومية تلقائي متزن",
    subtitle: "القيد المزدوج بدون إدخال يدوي",
    description:
      "يولّد مخالصة قيد المبيعات وقيد التكلفة تلقائياً بتوازن تام بين المدين والدائن، مربوطين برقم الفاتورة كمرجع تدقيق.",
    highlightNote: "JV-2026-0312 · مدين = دائن = 17,800.00",
  },
  {
    id: "ledger",
    number: "04",
    title: "ترحيل الأستاذ العام وكشف العميل",
    subtitle: "تحديث فوري للأرصدة والميزان",
    description:
      "تترحّل الحركات إلى حسابات الأستاذ العام الأربعة، ويرتفع رصيد عميل المبيعات ومجموع ميزان المراجعة دون الحاجة لترحيل يدوي نهاية اليوم.",
    highlightNote: "حساب 1102001 · الرصيد الجديد 53,400.00",
  },
  {
    id: "reports",
    number: "05",
    title: "انعكاس لحظي في التقارير المالية",
    subtitle: "قائمة الدخل وإقرار الضريبة",
    description:
      "تظهر الإيرادات وتكلفة المبيعات وصافي الربح وضريبة المخرجات فوراً في التقارير التحليلية الجاهزة للطباعة أو التصدير.",
    highlightNote: "صافي ربح العملية: +3,600.00 ج.م",
  },
];

function TourScreenMockup({
  stepIndex,
  reduced,
  compact = false,
}: {
  stepIndex: number;
  reduced: boolean;
  compact?: boolean;
}) {
  const step = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] overflow-hidden">
      {/* App Window Header */}
      <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BdiCode className="text-[11px] font-bold px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-[var(--brand)] text-[var(--brand-on)]">
            {step.number}
          </BdiCode>
          <span className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
            {step.title}
          </span>
        </div>
        <Badge tone="brand">
          <BdiCode>INV-2026-0148</BdiCode>
        </Badge>
      </div>

      {/* Screen Body */}
      <div className={cn("p-4", !compact && "min-h-[340px]")}>
        {stepIndex === 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[12px] pb-2.5 border-b border-[var(--border)]">
              <div>
                <div className="font-semibold text-[var(--text-primary)]">
                  شركة الدلتا للتوريدات الصناعية
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  المستودع الرئيسي · آجل 30 يوم
                </div>
              </div>
              <Badge tone="brand">معتمدة</Badge>
            </div>

            <div className="border border-[var(--border)] rounded-[var(--radius-sm)] overflow-hidden">
              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr className="h-8 bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
                    <th className="px-2.5 text-start font-medium">الصنف</th>
                    <th className="px-2.5 text-end font-medium">الكمية</th>
                    <th className="px-2.5 text-end font-medium">السعر</th>
                    <th className="px-2.5 text-end font-medium">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  <tr className="h-10 bg-[var(--brand-subtle)] border-s-2 border-s-[var(--brand)]">
                    <td className="px-2.5 font-semibold text-[var(--text-primary)]">
                      محرك كهربائي 3 حصان <BdiCode className="text-[10px] text-[var(--brand)]">SKU-1042</BdiCode>
                    </td>
                    <td className="px-2.5 text-end font-semibold"><Qty value={4} /></td>
                    <td className="px-2.5 text-end"><Amount value={2500} /></td>
                    <td className="px-2.5 text-end font-bold text-[var(--brand)]">
                      <CountUp value={10000} decimals={2} duration={360} triggerOnView={false} active={true} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-[12px]">
              <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--text-secondary)]">الصافي</div>
                <div className="font-semibold text-[var(--text-primary)] mt-0.5"><Amount value={10000} /></div>
              </div>
              <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--text-secondary)]">ضريبة 14%</div>
                <div className="font-semibold text-[var(--text-primary)] mt-0.5"><Amount value={1400} /></div>
              </div>
              <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--brand-subtle)] border border-[var(--brand)]">
                <div className="text-[11px] text-[var(--brand)]">الإجمالي النهائي</div>
                <div className="font-bold text-[var(--brand)] mt-0.5">
                  <CountUp value={11400} decimals={2} duration={400} triggerOnView={false} active={true} />
                </div>
              </div>
            </div>
          </div>
        )}

        {stepIndex === 1 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[12px] pb-2.5 border-b border-[var(--border)]">
              <div>
                <div className="font-semibold text-[var(--text-primary)]">
                  كارت الصنف — محرك كهربائي 3 حصان
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  كود: <BdiCode>SKU-1042</BdiCode> · متوسط التكلفة: <Amount value={1600} /> ج.م
                </div>
              </div>
              <Badge tone="success">
                الرصيد: <CountUp value={34} duration={380} triggerOnView={false} active={true} />
              </Badge>
            </div>

            <div className="border border-[var(--border)] rounded-[var(--radius-sm)] overflow-hidden">
              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr className="h-8 bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
                    <th className="px-2.5 text-start font-medium">المرجع</th>
                    <th className="px-2.5 text-start font-medium">نوع الحركة</th>
                    <th className="px-2.5 text-end font-medium">وارد</th>
                    <th className="px-2.5 text-end font-medium">منصرف</th>
                    <th className="px-2.5 text-end font-medium">الرصيد</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  <tr className="h-9 text-[var(--text-secondary)]">
                    <td className="px-2.5"><BdiCode>PUR-2026-0088</BdiCode></td>
                    <td className="px-2.5">توريد مشتريات</td>
                    <td className="px-2.5 text-end"><Qty value={50} signed /></td>
                    <td className="px-2.5 text-end">—</td>
                    <td className="px-2.5 text-end"><Qty value={50} /></td>
                  </tr>
                  <tr className="h-9 text-[var(--text-secondary)]">
                    <td className="px-2.5"><BdiCode>INV-2026-0145</BdiCode></td>
                    <td className="px-2.5">صرف مبيعات</td>
                    <td className="px-2.5 text-end">—</td>
                    <td className="px-2.5 text-end"><Qty value={-12} /></td>
                    <td className="px-2.5 text-end"><Qty value={38} /></td>
                  </tr>
                  <tr className="h-10 bg-[var(--brand-subtle)] border-s-2 border-s-[var(--brand)] font-semibold">
                    <td className="px-2.5 text-[var(--brand)]"><BdiCode>INV-2026-0148</BdiCode></td>
                    <td className="px-2.5 text-[var(--text-primary)]">صرف مبيعات (آلي)</td>
                    <td className="px-2.5 text-end text-[var(--text-muted)]">—</td>
                    <td className="px-2.5 text-end"><Qty value={-4} /></td>
                    <td className="px-2.5 text-end text-[var(--brand)]">
                      <CountUp value={34} duration={380} triggerOnView={false} active={true} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)] flex items-center justify-between text-[12px]">
              <span className="text-[var(--text-secondary)]">تكلفة البضاعة المباعة المحتسبة (4 × 1,600)</span>
              <Amount value={6400} className="font-bold text-[var(--text-primary)]" />
            </div>
          </div>
        )}

        {stepIndex === 2 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[12px] pb-2.5 border-b border-[var(--border)]">
              <span className="font-semibold text-[var(--text-primary)]">
                قيد يومية رقم <BdiCode className="text-[var(--brand)]">JV-2026-0312</BdiCode>
              </span>
              <Badge tone="success">متزن تلقائياً</Badge>
            </div>

            <div className="border border-[var(--border)] rounded-[var(--radius-sm)] overflow-hidden">
              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr className="h-8 bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
                    <th className="px-2.5 text-start font-medium">الكود</th>
                    <th className="px-2.5 text-start font-medium">الحساب</th>
                    <th className="px-2.5 text-end font-medium">مدين</th>
                    <th className="px-2.5 text-end font-medium">دائن</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  <tr className="h-9 bg-[var(--brand-subtle)] border-s-2 border-s-[var(--brand)]">
                    <td className="px-2.5"><BdiCode>1102001</BdiCode></td>
                    <td className="px-2.5 font-semibold text-[var(--text-primary)]">عملاء المبيعات — شركة الدلتا</td>
                    <td className="px-2.5 text-end font-bold text-[var(--brand)]"><Amount value={11400} /></td>
                    <td className="px-2.5 text-end text-[var(--text-muted)]">—</td>
                  </tr>
                  <tr className="h-9">
                    <td className="px-2.5"><BdiCode>4101</BdiCode></td>
                    <td className="px-2.5 text-[var(--text-primary)]">إيرادات المبيعات</td>
                    <td className="px-2.5 text-end text-[var(--text-muted)]">—</td>
                    <td className="px-2.5 text-end font-semibold"><Amount value={10000} /></td>
                  </tr>
                  <tr className="h-9">
                    <td className="px-2.5"><BdiCode>2102</BdiCode></td>
                    <td className="px-2.5 text-[var(--text-primary)]">ضريبة القيمة المضافة (14%)</td>
                    <td className="px-2.5 text-end text-[var(--text-muted)]">—</td>
                    <td className="px-2.5 text-end font-semibold"><Amount value={1400} /></td>
                  </tr>
                  <tr className="h-9 bg-[var(--brand-subtle)]/60 border-s-2 border-s-[var(--brand)]">
                    <td className="px-2.5"><BdiCode>5101</BdiCode></td>
                    <td className="px-2.5 text-[var(--text-primary)]">تكلفة البضاعة المباعة</td>
                    <td className="px-2.5 text-end font-semibold"><Amount value={6400} /></td>
                    <td className="px-2.5 text-end text-[var(--text-muted)]">—</td>
                  </tr>
                  <tr className="h-9">
                    <td className="px-2.5"><BdiCode>1104</BdiCode></td>
                    <td className="px-2.5 text-[var(--text-primary)]">المخزون السلعي</td>
                    <td className="px-2.5 text-end text-[var(--text-muted)]">—</td>
                    <td className="px-2.5 text-end font-semibold"><Amount value={6400} /></td>
                  </tr>
                </tbody>
                <tfoot className="bg-[var(--bg-subtle)] border-t border-[var(--border-strong)] font-bold">
                  <tr className="h-9">
                    <td colSpan={2} className="px-2.5">إجمالي القيد</td>
                    <td className="px-2.5 text-end text-[var(--brand)]">
                      <CountUp value={17800} decimals={2} duration={360} triggerOnView={false} active={true} />
                    </td>
                    <td className="px-2.5 text-end text-[var(--brand)]">
                      <CountUp value={17800} decimals={2} duration={360} triggerOnView={false} active={true} />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {stepIndex === 3 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[12px] pb-2.5 border-b border-[var(--border)]">
              <div>
                <div className="font-semibold text-[var(--text-primary)]">
                  دفتر الأستاذ العام — الأرصدة المحدّثة
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  ترحيل مباشر لقيد <BdiCode>JV-2026-0312</BdiCode>
                </div>
              </div>
              <Badge tone="brand">مرحّل</Badge>
            </div>

            <div className="border border-[var(--border)] rounded-[var(--radius-sm)] overflow-hidden">
              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr className="h-8 bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
                    <th className="px-2.5 text-start font-medium">الحساب</th>
                    <th className="px-2.5 text-end font-medium">الرصيد السابق</th>
                    <th className="px-2.5 text-end font-medium">الأثر</th>
                    <th className="px-2.5 text-end font-medium">الرصيد الحالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  <tr className="h-10 bg-[var(--brand-subtle)] border-s-2 border-s-[var(--brand)] font-semibold">
                    <td className="px-2.5 text-[var(--text-primary)]">عملاء المبيعات (الدلتا)</td>
                    <td className="px-2.5 text-end text-[var(--text-secondary)]"><Amount value={42000} /></td>
                    <td className="px-2.5 text-end text-[var(--positive)]"><Amount value={11400} showPlus /></td>
                    <td className="px-2.5 text-end text-[var(--brand)] font-bold">
                      <CountUp value={53400} decimals={2} duration={380} triggerOnView={false} active={true} />
                    </td>
                  </tr>
                  <tr className="h-9">
                    <td className="px-2.5 text-[var(--text-primary)]">إيرادات المبيعات</td>
                    <td className="px-2.5 text-end text-[var(--text-secondary)]"><Amount value={1475200} /></td>
                    <td className="px-2.5 text-end text-[var(--positive)]"><Amount value={10000} showPlus /></td>
                    <td className="px-2.5 text-end font-semibold"><Amount value={1485200} /></td>
                  </tr>
                  <tr className="h-9">
                    <td className="px-2.5 text-[var(--text-primary)]">المخزون السلعي</td>
                    <td className="px-2.5 text-end text-[var(--text-secondary)]"><Amount value={593600} /></td>
                    <td className="px-2.5 text-end text-[var(--negative)]"><Amount value={-6400} /></td>
                    <td className="px-2.5 text-end font-semibold"><Amount value={587200} /></td>
                  </tr>
                  <tr className="h-9">
                    <td className="px-2.5 text-[var(--text-primary)]">ضريبة القيمة المضافة</td>
                    <td className="px-2.5 text-end text-[var(--text-secondary)]"><Amount value={161800} /></td>
                    <td className="px-2.5 text-end text-[var(--text-primary)]"><Amount value={1400} showPlus /></td>
                    <td className="px-2.5 text-end font-semibold"><Amount value={163200} /></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {stepIndex === 4 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[12px] pb-2.5 border-b border-[var(--border)]">
              <span className="font-semibold text-[var(--text-primary)]">
                ملخص قائمة الدخل (محدّث لحظياً)
              </span>
              <Badge tone="success">هامش ربح 36%</Badge>
            </div>

            <div className="space-y-2.5">
              {[
                { label: "إيرادات المبيعات", value: 1485200, pct: 100, tone: "brand", highlight: false },
                { label: "تكلفة البضاعة المباعة", value: 892400, pct: 60, tone: "muted", highlight: false },
                { label: "مجمل الربح", value: 592800, pct: 40, tone: "positive", highlight: true },
              ].map((bar) => (
                <div
                  key={bar.label}
                  className={cn(
                    "p-2.5 rounded-[var(--radius-sm)] border",
                    bar.highlight
                      ? "bg-[var(--brand-subtle)] border-[var(--brand)]"
                      : "bg-[var(--bg-subtle)] border-[var(--border)]"
                  )}
                >
                  <div className="flex items-center justify-between text-[12px] mb-1.5">
                    <span className="font-medium text-[var(--text-primary)]">{bar.label}</span>
                    <CountUp
                      value={bar.value}
                      decimals={2}
                      duration={420}
                      triggerOnView={false}
                      active={true}
                      className={cn(
                        "font-bold",
                        bar.highlight ? "text-[var(--brand)]" : "text-[var(--text-primary)]"
                      )}
                    />
                  </div>
                  <div className="h-2 w-full bg-[var(--bg-surface)] rounded-[2px] overflow-hidden">
                    <div
                      style={{
                        width: `${bar.pct}%`,
                        transformOrigin: "right center",
                        transition: reduced
                          ? "none"
                          : `transform 460ms ${MOTION.easing.enter}`,
                      }}
                      className={cn(
                        "h-full rounded-[2px]",
                        bar.tone === "brand" && "bg-[var(--brand)]",
                        bar.tone === "muted" && "bg-[var(--border-strong)]",
                        bar.tone === "positive" && "bg-[var(--positive)]"
                      )}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--positive-subtle)] border border-[var(--border)] flex items-center justify-between text-[12px]">
              <span className="text-[var(--positive)] font-semibold">
                أثر الفاتورة INV-2026-0148 على صافي الربح
              </span>
              <Amount value={3600} showPlus className="font-bold text-[var(--positive)]" />
            </div>
          </div>
        )}
      </div>

      {/* Bottom Status Footnote */}
      <div className="px-4 py-2 bg-[var(--bg-subtle)] border-t border-[var(--border)] flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
        <span>{step.subtitle}</span>
        <BdiCode className="font-semibold text-[var(--brand)]">{step.highlightNote}</BdiCode>
      </div>
    </div>
  );
}

export function ProductTourSection() {
  const reduced = usePrefersReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const desktopContainerRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const stepRefs = useRef<Array<HTMLDivElement | null>>([]);

  const [activeStep, setActiveStep] = useState(0);

  // GSAP ScrollTrigger ONLY for the desktop sticky product tour
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);

    const mm = gsap.matchMedia();
    mm.add("(min-width: 1024px)", () => {
      if (!desktopContainerRef.current) return;

      // Vertical progress line scrub (transform: scaleY only -> zero layout shift)
      if (progressBarRef.current) {
        if (reduced) {
          gsap.set(progressBarRef.current, { scaleY: 1 });
        } else {
          gsap.fromTo(
            progressBarRef.current,
            { scaleY: 0 },
            {
              scaleY: 1,
              ease: "none",
              scrollTrigger: {
                trigger: desktopContainerRef.current,
                start: "top 35%",
                end: "bottom 65%",
                scrub: 0.25,
              },
            }
          );
        }
      }

      // Per-step activation triggers
      stepRefs.current.forEach((el, idx) => {
        if (!el) return;
        ScrollTrigger.create({
          trigger: el,
          start: "top 52%",
          end: "bottom 52%",
          onEnter: () => setActiveStep(idx),
          onEnterBack: () => setActiveStep(idx),
        });
      });
    });

    return () => {
      mm.revert();
    };
  }, [reduced]);

  return (
    <section
      id="workflow"
      ref={sectionRef}
      className="py-24 lg:py-36 bg-[var(--bg-surface)] border-b border-[var(--border)]"
    >
      <div className="max-w-6xl mx-auto px-5 space-y-12">
        {/* Section Eyebrow + Heading */}
        <Reveal className="max-w-2xl space-y-2">
          <span className="block text-[12px] font-semibold text-[var(--brand)]">
            كيف يعمل النظام
          </span>
          <h2 className="text-[32px] sm:text-[40px] font-bold tracking-tight text-[var(--text-primary)] leading-[1.18]">
            عملية واحدة تحدّث الشركة بالكامل
          </h2>
          <p className="text-[15px] text-[var(--text-secondary)]">
            مرّر للأسفل وتابع رحلة فاتورة مبيعات واحدة من لحظة إصدارها حتى ظهور أثرها في قائمة
            الدخل دون خطوة يدوية واحدة.
          </p>
        </Reveal>

        {/* DESKTOP: Sticky Scrollytelling (2 Columns + Scrubbed Progress Line) */}
        <div
          ref={desktopContainerRef}
          className="hidden lg:grid lg:grid-cols-12 gap-10 items-start"
        >
          {/* Steps Column with Vertical Progress Rail (5 cols) */}
          <div className="lg:col-span-5 relative ps-7">
            {/* Rail Track */}
            <div
              aria-hidden="true"
              className="absolute start-1.5 top-8 bottom-8 w-[2px] bg-[var(--border)]"
            />
            {/* Scrubbed Active Rail Fill (scaleY only) */}
            <div
              ref={progressBarRef}
              aria-hidden="true"
              style={{ transformOrigin: "top center" }}
              className="absolute start-1.5 top-8 bottom-8 w-[2px] bg-[var(--brand)]"
            />

            <div className="space-y-4">
              {TOUR_STEPS.map((step, idx) => {
                const isActive = activeStep === idx;
                const isPast = idx < activeStep;
                return (
                  <div
                    key={step.id}
                    ref={(el) => {
                      stepRefs.current[idx] = el;
                    }}
                    onClick={() => setActiveStep(idx)}
                    className={cn(
                      "relative min-h-[260px] flex flex-col justify-center cursor-pointer transition-opacity duration-[220ms]",
                      isActive ? "opacity-100" : isPast ? "opacity-65 hover:opacity-90" : "opacity-50 hover:opacity-80"
                    )}
                  >
                    {/* Node Dot on Rail */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute -start-[27px] top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 transition-colors duration-[200ms]",
                        isActive
                          ? "bg-[var(--brand)] border-[var(--brand)]"
                          : isPast
                          ? "bg-[var(--brand-subtle)] border-[var(--brand)]"
                          : "bg-[var(--bg-surface)] border-[var(--border-strong)]"
                      )}
                    />

                    <div
                      className={cn(
                        "p-5 rounded-[var(--radius-md)] border transition-colors duration-[200ms] space-y-2",
                        isActive
                          ? "bg-[var(--bg-app)] border-[var(--brand)]"
                          : "bg-transparent border-[var(--border)]"
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <BdiCode
                          className={cn(
                            "text-[12px] font-bold",
                            isActive ? "text-[var(--brand)]" : "text-[var(--text-muted)]"
                          )}
                        >
                          {step.number}
                        </BdiCode>
                        <span className="text-[12px] text-[var(--text-secondary)]">
                          {step.subtitle}
                        </span>
                      </div>
                      <h3 className="text-[20px] font-bold text-[var(--text-primary)]">
                        {step.title}
                      </h3>
                      <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                        {step.description}
                      </p>
                      <div className="pt-1">
                        <BdiCode className="text-[11px] font-medium text-[var(--brand)]">
                          {step.highlightNote}
                        </BdiCode>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sticky Live Product Mockup Column (7 cols) */}
          <div className="lg:col-span-7 sticky top-24 space-y-3">
            {/* Step Quick Switcher Pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {TOUR_STEPS.map((step, idx) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setActiveStep(idx)}
                  className={cn(
                    "px-2.5 py-1 rounded-[var(--radius-sm)] text-[12px] font-medium border cursor-pointer transition-colors duration-[160ms]",
                    activeStep === idx
                      ? "bg-[var(--brand)] text-[var(--brand-on)] border-[var(--brand)]"
                      : "bg-[var(--bg-app)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-primary)]"
                  )}
                >
                  <BdiCode className="me-1 opacity-80">{step.number}</BdiCode>
                  {step.title}
                </button>
              ))}
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeStep}
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: MOTION.easing.enterTuple }}
              >
                <TourScreenMockup stepIndex={activeStep} reduced={reduced} />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* MOBILE / TABLET (< lg): Stacked Steps, Each with Its Own Compact Mockup */}
        <div className="lg:hidden space-y-8">
          {TOUR_STEPS.map((step, idx) => (
            <Reveal key={step.id} delayMs={idx * 40} className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <BdiCode className="text-[12px] font-bold text-[var(--brand)]">
                    {step.number}
                  </BdiCode>
                  <span className="text-[12px] text-[var(--text-secondary)]">
                    {step.subtitle}
                  </span>
                </div>
                <h3 className="text-[18px] font-bold text-[var(--text-primary)]">
                  {step.title}
                </h3>
                <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                  {step.description}
                </p>
              </div>
              <TourScreenMockup stepIndex={idx} reduced={reduced} compact />
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
