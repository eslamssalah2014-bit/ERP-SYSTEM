"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  DEFAULT_TRIAL_DAYS,
  OFFICIAL_SUBSCRIPTION_PLANS,
  PLAN_MARKETING_MAP,
} from "@/lib/saas/plans-catalog";
import { MOTION, usePrefersReducedMotion } from "@/lib/motion";
import { cn, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/primitives/Button";
import { Badge } from "@/components/ui/primitives/Badge";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { CountUp } from "./motion/CountUp";
import { Reveal } from "./motion/Reveal";
import { ArrowLeft, Check, CaretDown, Minus } from "@phosphor-icons/react";

type PlanCode = "free" | "professional" | "enterprise";

const SHORT_PLAN_TITLES: Record<PlanCode, { ar: string; en: string }> = {
  free: { ar: "مجانية", en: "Free" },
  professional: { ar: "الأعمال", en: "Business Pro" },
  enterprise: { ar: "المؤسسات", en: "Enterprise" },
};

interface ComparisonRow {
  label: string;
  free: string | boolean;
  pro: string | boolean;
  enterprise: string | boolean;
}

const COMPARISON_ROWS: ComparisonRow[] = [
  { label: "عدد المستخدمين", free: "2", pro: "15", enterprise: "100" },
  { label: "عدد الفروع", free: "1", pro: "5", enterprise: "25" },
  { label: "عدد المستودعات", free: "1", pro: "10", enterprise: "50" },
  { label: "الفواتير الشهرية", free: "150", pro: "15,000", enterprise: "100,000" },
  { label: "مساحة التخزين السحابية", free: "512 MB", pro: "10 GB", enterprise: "50 GB" },
  { label: "عزل قاعدة البيانات لكل شركة", free: true, pro: true, enterprise: true },
  { label: "الحسابات العامة والقيود المزدوجة الآلية", free: true, pro: true, enterprise: true },
  { label: "الفواتير الضريبية ورمز QR", free: true, pro: true, enterprise: true },
  { label: "نقطة البيع السريعة (POS)", free: false, pro: true, enterprise: true },
  { label: "الشيكات والبنوك ومراكز التكلفة", free: false, pro: true, enterprise: true },
  { label: "الأصول الثابتة ومحرك الإهلاك الآلي", free: false, pro: false, enterprise: true },
  { label: "صلاحيات تفصيلية وسجل التدقيق", free: "أساسي", pro: "متقدم", enterprise: "متقدم + أولوية" },
];

function ComparisonCell({ value, highlight = false }: { value: string | boolean; highlight?: boolean }) {
  if (typeof value === "boolean") {
    return value ? (
      <span className="inline-flex items-center justify-center">
        <Check
          size={16}
          weight="bold"
          className={highlight ? "text-[var(--brand)]" : "text-[var(--positive)]"}
        />
      </span>
    ) : (
      <span className="inline-flex items-center justify-center text-[var(--text-muted)]">
        <Minus size={14} weight="regular" />
      </span>
    );
  }
  return (
    <span className={cn("text-[12px] font-medium", highlight ? "text-[var(--brand)] font-semibold" : "text-[var(--text-primary)]")}>
      <BdiCode>{value}</BdiCode>
    </span>
  );
}

export function PricingSection() {
  const reduced = usePrefersReducedMotion();
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [compareOpen, setCompareOpen] = useState(false);

  return (
    <section
      id="pricing"
      className="py-24 lg:py-36 bg-[var(--bg-app)] border-b border-[var(--border)]"
    >
      <div className="max-w-6xl mx-auto px-5 space-y-12">
        {/* Eyebrow + Headline + Billing Toggle */}
        <Reveal className="flex flex-wrap items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <span className="block text-[12px] font-semibold text-[var(--brand)]">
              الباقات والاشتراكات
            </span>
            <h2 className="text-[32px] sm:text-[40px] font-bold tracking-tight text-[var(--text-primary)] leading-[1.18]">
              باقات واضحة تبدأ مجاناً وتنمو مع شركتك
            </h2>
            <p className="text-[15px] text-[var(--text-secondary)]">
              ابدأ على الباقة المجانية أو جرّب أي باقة مدفوعة مجاناً لمدة{" "}
              <BdiCode>{DEFAULT_TRIAL_DAYS}</BdiCode> يوماً بدون بطاقة دفع.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {billingCycle === "annual" && (
              <span className="mk-badge-slide">
                <Badge tone="success">وفّر 17%</Badge>
              </span>
            )}
            <div className="inline-flex items-center p-1 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)]">
              <button
                type="button"
                onClick={() => setBillingCycle("monthly")}
                className={cn(
                  "px-4 py-1.5 rounded-[var(--radius-sm)] text-[13px] font-medium cursor-pointer transition-colors duration-[180ms]",
                  billingCycle === "monthly"
                    ? "bg-[var(--brand)] text-[var(--brand-on)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                شهري
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle("annual")}
                className={cn(
                  "px-4 py-1.5 rounded-[var(--radius-sm)] text-[13px] font-medium cursor-pointer transition-colors duration-[180ms]",
                  billingCycle === "annual"
                    ? "bg-[var(--brand)] text-[var(--brand-on)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                سنوي
              </button>
            </div>
          </div>
        </Reveal>

        {/* 3 Pricing Cards — Business Pro Visually Dominant in Dark Ink */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
          {OFFICIAL_SUBSCRIPTION_PLANS.map((plan, idx) => {
            const code = plan.planCode as PlanCode;
            const info = PLAN_MARKETING_MAP[code];
            const titles = SHORT_PLAN_TITLES[code];
            const isFree = code === "free";
            const isPro = Boolean(info.highlighted);

            const displayPrice = isFree
              ? 0
              : billingCycle === "annual"
              ? Math.round(plan.priceAnnual / 12)
              : plan.priceMonthly;

            // Max 5 features per card
            const topFeatures = info.featuresAr.slice(0, 5);

            return (
              <Reveal key={plan.id} delayMs={idx * 70} className="flex">
                <div
                  className={cn(
                    "w-full p-6 rounded-[var(--radius-lg)] flex flex-col justify-between border transition-[transform,border-color] duration-[180ms] hover:-translate-y-[2px]",
                    isPro
                      ? "bg-[var(--ink-bg)] text-[var(--ink-text)] border-[var(--ink-accent)]"
                      : "bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border)] hover:border-[var(--border-strong)]"
                  )}
                >
                  <div>
                    {/* Short Name (No Wrapping) + Small English Subtitle Underneath */}
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div>
                        <h3
                          className={cn(
                            "text-[22px] font-bold leading-tight whitespace-nowrap",
                            isPro ? "text-[var(--ink-text)]" : "text-[var(--text-primary)]"
                          )}
                        >
                          {titles.ar}
                        </h3>
                        <BdiCode
                          className={cn(
                            "text-[11px] block mt-0.5",
                            isPro ? "text-[var(--ink-text-muted)]" : "text-[var(--text-muted)]"
                          )}
                        >
                          {titles.en}
                        </BdiCode>
                      </div>

                      {isPro ? (
                        <span className="px-2.5 py-1 rounded-[var(--radius-sm)] bg-[var(--ink-accent-subtle)] text-[var(--ink-accent)] border border-[var(--ink-accent)] text-[11px] font-semibold whitespace-nowrap">
                          الأكثر اختياراً
                        </span>
                      ) : info.badgeAr ? (
                        <Badge tone="neutral">{info.badgeAr}</Badge>
                      ) : null}
                    </div>

                    <p
                      className={cn(
                        "text-[13px] leading-relaxed min-h-[40px]",
                        isPro ? "text-[var(--ink-text-muted)]" : "text-[var(--text-secondary)]"
                      )}
                    >
                      {info.taglineAr}
                    </p>

                    {/* Price: Big Number + Small "ج.م / شهرياً" on the SAME Line */}
                    <div
                      className={cn(
                        "mt-5 pb-5 border-b",
                        isPro ? "border-[var(--ink-border)]" : "border-[var(--border)]"
                      )}
                    >
                      <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                        <span
                          className={cn(
                            "text-[34px] font-bold leading-none",
                            isPro ? "text-[var(--ink-text)]" : "text-[var(--text-primary)]"
                          )}
                        >
                          {isFree ? (
                            "مجاناً"
                          ) : (
                            <CountUp
                              value={displayPrice}
                              duration={MOTION.durations.countPrice}
                              triggerOnView={false}
                              active={true}
                            />
                          )}
                        </span>
                        {!isFree && (
                          <span
                            className={cn(
                              "text-[13px]",
                              isPro ? "text-[var(--ink-text-muted)]" : "text-[var(--text-secondary)]"
                            )}
                          >
                            ج.م / شهرياً
                          </span>
                        )}
                      </div>
                      <div
                        className={cn(
                          "text-[12px] mt-1.5",
                          isPro ? "text-[var(--ink-text-muted)]" : "text-[var(--text-secondary)]"
                        )}
                      >
                        {isFree
                          ? "مجانية بدون مدة انتهاء"
                          : billingCycle === "annual"
                          ? `فوترة سنوية ${formatNumber(plan.priceAnnual)} ج.م بعد 14 يوم تجربة`
                          : "تجربة مجانية 14 يوماً قبل بدء الفوترة"}
                      </div>
                    </div>

                    {/* Limits Strip */}
                    <div className="grid grid-cols-3 gap-2 my-4 text-center">
                      {[
                        { label: "مستخدم", val: formatNumber(plan.maxUsers) },
                        { label: "فروع", val: formatNumber(plan.maxBranches) },
                        {
                          label: "فاتورة/شهر",
                          val:
                            plan.maxMonthlyInvoices >= 1000
                              ? `${plan.maxMonthlyInvoices / 1000}K`
                              : String(plan.maxMonthlyInvoices),
                        },
                      ].map((stat) => (
                        <div
                          key={stat.label}
                          className={cn(
                            "p-2 rounded-[var(--radius-sm)]",
                            isPro
                              ? "bg-[var(--ink-surface)] border border-[var(--ink-border)]"
                              : "bg-[var(--bg-subtle)]"
                          )}
                        >
                          <div
                            className={cn(
                              "text-[13px] font-semibold",
                              isPro ? "text-[var(--ink-text)]" : "text-[var(--text-primary)]"
                            )}
                          >
                            <BdiCode>{stat.val}</BdiCode>
                          </div>
                          <div
                            className={cn(
                              "text-[11px]",
                              isPro ? "text-[var(--ink-text-muted)]" : "text-[var(--text-secondary)]"
                            )}
                          >
                            {stat.label}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Max 5 Features */}
                    <ul className="space-y-2.5 mb-7">
                      {topFeatures.map((feat, i) => (
                        <li
                          key={i}
                          className={cn(
                            "flex items-start gap-2 text-[13px]",
                            isPro ? "text-[var(--ink-text-muted)]" : "text-[var(--text-secondary)]"
                          )}
                        >
                          <Check
                            size={15}
                            weight="bold"
                            className={cn(
                              "shrink-0 mt-0.5",
                              isPro ? "text-[var(--ink-accent)]" : "text-[var(--positive)]"
                            )}
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Card CTA */}
                  <Link href={`/signup?plan=${code}&cycle=${billingCycle}&trial=${isFree ? "0" : "1"}`}>
                    {isPro ? (
                      <button
                        type="button"
                        className="mk-cta-btn w-full h-10 px-4 rounded-[var(--radius-md)] bg-[var(--ink-accent)] hover:bg-[var(--ink-accent-hover)] text-[var(--ink-accent-on)] font-semibold text-[13px] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        <span>{info.ctaAr}</span>
                        <ArrowLeft size={15} weight="bold" className="mk-cta-arrow" />
                      </button>
                    ) : (
                      <Button variant="secondary" className="mk-cta-btn w-full h-10">
                        <span>{info.ctaAr}</span>
                        <ArrowLeft size={14} weight="regular" className="mk-cta-arrow" />
                      </Button>
                    )}
                  </Link>
                </div>
              </Reveal>
            );
          })}
        </div>

        {/* Expandable Full Comparison Table Toggle */}
        <div className="space-y-4">
          <div className="flex justify-center">
            <button
              type="button"
              aria-expanded={compareOpen}
              onClick={() => setCompareOpen((v) => !v)}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] text-[13px] font-semibold text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <span>{compareOpen ? "إخفاء جدول المقارنة" : "قارن كل المزايا"}</span>
              <CaretDown
                size={15}
                weight="bold"
                style={{
                  transform: compareOpen ? "rotate(180deg)" : "rotate(0deg)",
                  transition: reduced
                    ? "none"
                    : `transform ${MOTION.durations.state}ms ${MOTION.easing.state}`,
                }}
                className="text-[var(--brand)]"
              />
            </button>
          </div>

          <div className="mk-accordion-body" data-open={compareOpen ? "true" : "false"}>
            <div className="mk-accordion-inner">
              <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-lg)] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[13px] min-w-[560px]">
                    <thead>
                      <tr className="h-11 bg-[var(--bg-subtle)] border-b border-[var(--border)] text-[var(--text-secondary)]">
                        <th className="px-4 text-start font-semibold text-[var(--text-primary)]">
                          الميزة / السعة
                        </th>
                        <th className="px-4 text-center font-semibold">مجانية</th>
                        <th className="px-4 text-center font-bold text-[var(--brand)] bg-[var(--brand-subtle)]">
                          الأعمال
                        </th>
                        <th className="px-4 text-center font-semibold">المؤسسات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {COMPARISON_ROWS.map((row) => (
                        <tr key={row.label} className="h-10 hover:bg-[var(--bg-subtle)]/50">
                          <td className="px-4 text-[var(--text-primary)] font-medium">
                            {row.label}
                          </td>
                          <td className="px-4 text-center">
                            <ComparisonCell value={row.free} />
                          </td>
                          <td className="px-4 text-center bg-[var(--brand-subtle)]/40">
                            <ComparisonCell value={row.pro} highlight />
                          </td>
                          <td className="px-4 text-center">
                            <ComparisonCell value={row.enterprise} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
