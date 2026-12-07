"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Reveal } from "@/components/marketing/motion/Reveal";
import { Button } from "@/components/ui/primitives/Button";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { usePrefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import {
  Buildings,
  FileXls,
  TrendUp,
  CheckCircle,
  ArrowLeft,
  ShieldCheck,
  Receipt,
} from "@phosphor-icons/react";

export function MarketingStepsSection() {
  const reduced = usePrefersReducedMotion();
  const sectionRef = useRef<HTMLDivElement>(null);
  const [lineDrawn, setLineDrawn] = useState(true);

  useEffect(() => {
    if (reduced) {
      setLineDrawn(true);
      return;
    }
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setLineDrawn(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.9) {
      setLineDrawn(true);
      return;
    }

    setLineDrawn(false);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setLineDrawn(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);

    const safety = setTimeout(() => setLineDrawn(true), 2200);
    return () => {
      clearTimeout(safety);
      observer.disconnect();
    };
  }, [reduced]);

  return (
    <section
      id="steps"
      ref={sectionRef}
      className="w-full bg-[var(--bg-surface)] py-20 lg:py-24 border-t border-[var(--border)]"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        {/* Section Header */}
        <Reveal className="max-w-2xl mx-auto text-center space-y-3 mb-14 lg:mb-16">
          <span className="inline-block text-[13px] font-semibold text-[var(--brand)]">
            البداية السريعة
          </span>
          <h2 className="text-[32px] sm:text-[40px] font-bold text-[var(--text-primary)] leading-[1.2] tracking-tight">
            تبدأ في 3 خطوات
          </h2>
          <p className="text-[16px] text-[var(--text-secondary)] leading-relaxed">
            من غير إعدادات معقدة ولا أسابيع تدريب — في دقايق تكون جاهز تطلع فواتيرك وتتابع مخزنك وحساباتك.
          </p>
        </Reveal>

        {/* 3 Steps with Connecting SVG Line */}
        <div className="relative">
          {/* Desktop Connecting Line (draws in on scroll) */}
          <div
            aria-hidden="true"
            className="hidden lg:block absolute top-[44px] left-[16.5%] right-[16.5%] h-6 pointer-events-none"
          >
            <svg
              viewBox="0 0 800 24"
              fill="none"
              preserveAspectRatio="none"
              className="w-full h-full"
            >
              {/* Static subtle guide line so layout never looks empty */}
              <line
                x1="800"
                y1="12"
                x2="0"
                y2="12"
                stroke="var(--border)"
                strokeWidth="2"
                strokeDasharray="6 6"
              />
              {/* Animated violet progress line drawing RTL (right to left) */}
              <line
                x1="800"
                y1="12"
                x2="0"
                y2="12"
                stroke="var(--brand)"
                strokeWidth="2"
                strokeDasharray="800"
                strokeDashoffset={lineDrawn ? 0 : 800}
                style={{
                  transition: reduced
                    ? "none"
                    : "stroke-dashoffset 820ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              />
            </svg>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 relative z-10">
            {/* Step 1 */}
            <Reveal delayMs={0}>
              <div className="h-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-[16px] p-6 flex flex-col justify-between gap-6 hover:border-[var(--border-strong)] transition-colors duration-[180ms]">
                <div>
                  <div className="flex items-center justify-between gap-3 mb-5">
                    <div className="w-14 h-14 rounded-[14px] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] flex items-center justify-center text-[var(--brand)] shrink-0">
                      <Buildings size={28} weight="duotone" />
                    </div>
                    <span className="inline-flex items-center justify-center h-8 px-3 rounded-full bg-[var(--bg-subtle)] border border-[var(--border)] text-[13px] font-bold text-[var(--text-primary)] tabular-nums">
                      خطوة ١
                    </span>
                  </div>

                  <h3 className="text-[20px] font-bold text-[var(--text-primary)] leading-snug mb-2">
                    سجّل شركتك في أقل من دقيقة
                  </h3>
                  <p className="text-[14.5px] text-[var(--text-secondary)] leading-relaxed">
                    اكتب اسم نشاطك وإيميلك، والنظام بيجهّزلك قاعدة بيانات مستقلة ودليل حسابات جاهز تلقائياً.
                  </p>
                </div>

                {/* Mini HTML UI Visual — Step 1 */}
                <div className="rounded-[12px] bg-[var(--bg-app)] border border-[var(--border)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span className="font-semibold text-[var(--text-primary)]">إنشاء حساب جديد</span>
                    <span className="text-[var(--positive)] font-semibold">أقل من 60 ثانية</span>
                  </div>
                  <div className="rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border)] px-3 py-2 text-[12.5px] text-[var(--text-primary)] font-medium">
                    شركة النور للتجارة والتوزيع
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="inline-flex items-center gap-1.5 text-[var(--positive)] font-semibold">
                      <ShieldCheck size={15} weight="duotone" />
                      قاعدة بيانات معزولة جاهزة
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[var(--brand-subtle)] text-[var(--brand)] font-semibold text-[11px]">
                      ج.م
                    </span>
                  </div>
                </div>
              </div>
            </Reveal>

            {/* Step 2 */}
            <Reveal delayMs={90}>
              <div className="h-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-[16px] p-6 flex flex-col justify-between gap-6 hover:border-[var(--border-strong)] transition-colors duration-[180ms]">
                <div>
                  <div className="flex items-center justify-between gap-3 mb-5">
                    <div className="w-14 h-14 rounded-[14px] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] flex items-center justify-center text-[var(--brand)] shrink-0">
                      <FileXls size={28} weight="duotone" />
                    </div>
                    <span className="inline-flex items-center justify-center h-8 px-3 rounded-full bg-[var(--bg-subtle)] border border-[var(--border)] text-[13px] font-bold text-[var(--text-primary)] tabular-nums">
                      خطوة ٢
                    </span>
                  </div>

                  <h3 className="text-[20px] font-bold text-[var(--text-primary)] leading-snug mb-2">
                    ضيف أصنافك أو ارفع شيت Excel
                  </h3>
                  <p className="text-[14.5px] text-[var(--text-secondary)] leading-relaxed">
                    لو شغال على إكسيل، ارفع ملف الأصناف والعملاء بضغطة واحدة، أو سجّل أصنافك بالباركود مباشرة.
                  </p>
                </div>

                {/* Mini HTML UI Visual — Step 2 */}
                <div className="rounded-[12px] bg-[var(--bg-app)] border border-[var(--border)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                      <BdiCode>items_stock_2026.xlsx</BdiCode>
                    </span>
                    <span className="text-[11px] font-bold text-[var(--brand)] tabular-nums">
                      100%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[var(--border)] overflow-hidden">
                    <div
                      className={cn(
                        "h-full rounded-full bg-[var(--brand)] transition-all duration-[700ms]",
                        lineDrawn ? "w-full" : "w-1/3"
                      )}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11.5px] text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1.5 text-[var(--positive)] font-semibold">
                      <CheckCircle size={15} weight="duotone" />
                      تم استيراد 142 صنف و 38 عميل
                    </span>
                  </div>
                </div>
              </div>
            </Reveal>

            {/* Step 3 */}
            <Reveal delayMs={180}>
              <div className="h-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-[16px] p-6 flex flex-col justify-between gap-6 hover:border-[var(--border-strong)] transition-colors duration-[180ms]">
                <div>
                  <div className="flex items-center justify-between gap-3 mb-5">
                    <div className="w-14 h-14 rounded-[14px] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] flex items-center justify-center text-[var(--brand)] shrink-0">
                      <TrendUp size={28} weight="duotone" />
                    </div>
                    <span className="inline-flex items-center justify-center h-8 px-3 rounded-full bg-[var(--bg-subtle)] border border-[var(--border)] text-[13px] font-bold text-[var(--text-primary)] tabular-nums">
                      خطوة ٣
                    </span>
                  </div>

                  <h3 className="text-[20px] font-bold text-[var(--text-primary)] leading-snug mb-2">
                    ابدأ بيع وتابع مكسبك لحظة بلحظة
                  </h3>
                  <p className="text-[14.5px] text-[var(--text-secondary)] leading-relaxed">
                    كل فاتورة بتطلعها بتخصم المخزن، تزوّد الخزنة، وترحّل القيد المحاسبي تلقائياً من غير تدخل منك.
                  </p>
                </div>

                {/* Mini HTML UI Visual — Step 3 */}
                <div className="rounded-[12px] bg-[var(--bg-app)] border border-[var(--border)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                      <Receipt size={15} weight="duotone" className="text-[var(--brand)]" />
                      ملخص اليوم
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">بيانات تجريبية</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border)] px-3 py-2">
                      <div className="text-[10.5px] text-[var(--text-muted)]">مبيعات اليوم</div>
                      <div className="text-[14px] font-bold text-[var(--text-primary)] tabular-nums">
                        24,650 ج.م
                      </div>
                    </div>
                    <div className="rounded-[8px] bg-[var(--positive-subtle)] border border-[var(--border)] px-3 py-2">
                      <div className="text-[10.5px] text-[var(--text-secondary)]">صافي الربح</div>
                      <div className="text-[14px] font-bold text-[var(--positive)] tabular-nums">
                        +7,420 ج.م
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </div>

        {/* Bottom Action */}
        <Reveal delayMs={220} className="mt-10 flex justify-center">
          <Link href="/signup">
            <Button variant="primary" size="md" className="h-11 px-6 text-[14.5px] mk-cta-btn">
              <span>ابدأ مجاناً 14 يوم</span>
              <ArrowLeft size={16} weight="bold" className="mk-cta-arrow" />
            </Button>
          </Link>
        </Reveal>
      </div>
    </section>
  );
}
