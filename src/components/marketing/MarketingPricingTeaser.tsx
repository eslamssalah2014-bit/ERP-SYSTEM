"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  DEFAULT_TRIAL_DAYS,
  OFFICIAL_SUBSCRIPTION_PLANS,
  PLAN_MARKETING_MAP,
} from "@/lib/saas/plans-catalog";
import { Reveal } from "@/components/marketing/motion/Reveal";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { cn, formatNumber } from "@/lib/utils";
import { CheckCircle, ArrowLeft, Scales } from "@phosphor-icons/react";

type PlanCode = "free" | "professional" | "enterprise";

const OWNER_PLAN_META: Record<
  PlanCode,
  {
    nameAr: string;
    ownerTagline: string;
    features: string[];
    ctaLabel: string;
  }
> = {
  free: {
    nameAr: "الباقة المجانية",
    ownerTagline: "للشغل الصغير اللي لسه بيبدأ وعايز يسيب الورق وإكسيل.",
    features: [
      "حتى 2 مستخدمين وفرع واحد ومخزن واحد",
      "حتى 150 فاتورة بيع وشراء شهرياً",
      "عملاء وموردين وخزنة نقدية",
      "قيود يومية آلية وتقارير أساسية",
      "قاعدة بيانات معزولة ومجانية للأبد",
    ],
    ctaLabel: "ابدأ مجاناً",
  },
  professional: {
    nameAr: "باقة الأعمال",
    ownerTagline: "للمحلات والصيدليات والمخازن اللي فيها كاشير وأكتر من فرع.",
    features: [
      "حتى 15 مستخدماً و5 فروع و10 مخازن",
      "شاشة كاشير POS بالباركود + 15,000 فاتورة/شهر",
      "شيكات وبنوك ومراكز تكلفة وكارت صنف",
      "صلاحيات مفصلة لكل موظف + سجل مراجعة",
      "تجربة مجانية 14 يوم بدون بطاقة دفع",
    ],
    ctaLabel: "ابدأ تجربة 14 يوم",
  },
  enterprise: {
    nameAr: "باقة المؤسسات",
    ownerTagline: "للشركات الكبيرة والمصانع وسلاسل الفروع الكتيرة.",
    features: [
      "حتى 100 مستخدم و25 فرعاً و50 مخزناً",
      "حتى 100,000 فاتورة شهرياً ومساحة 50 GB",
      "إدارة الأصول الثابتة والإهلاك الآلي",
      "كل مزايا الكاشير والشيكات ومراكز التكلفة",
      "أولوية دعم فني وتجهيز مخصص للفريق",
    ],
    ctaLabel: "ابدأ تجربة 14 يوم",
  },
};

export interface MarketingPricingCardsProps {
  compact?: boolean;
}

export function MarketingPricingTeaser({ compact = true }: MarketingPricingCardsProps) {
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");

  return (
    <section
      id="pricing"
      className="w-full bg-[var(--bg-app)] py-20 lg:py-24 border-t border-[var(--border)]"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-12">
        {/* Header + Monthly/Yearly Toggle */}
        <Reveal className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <span className="inline-block text-[13px] font-semibold text-[var(--brand)]">
              الأسعار والباقات
            </span>
            <h2 className="text-[32px] sm:text-[40px] font-bold text-[var(--text-primary)] leading-[1.2] tracking-tight">
              أسعار واضحة بالجنيه المصري — من غير مصاريف مخفية
            </h2>
            <p className="text-[16px] text-[var(--text-secondary)] leading-relaxed">
              ابدأ مجاناً على طول أو جرّب أي باقة مدفوعة{" "}
              <strong className="font-bold text-[var(--text-primary)]">
                {DEFAULT_TRIAL_DAYS} يوم مجاناً
              </strong>{" "}
              بدون بطاقة دفع.
            </p>
          </div>

          {/* Monthly / Annual Switch */}
          <div className="flex items-center gap-3 self-start lg:self-auto">
            {billingCycle === "annual" && (
              <span className="mk-badge-slide px-3 py-1 rounded-full bg-[var(--positive-subtle)] border border-[var(--border)] text-[12px] font-bold text-[var(--positive)]">
                وفّر شهرين مجاناً
              </span>
            )}
            <div
              role="group"
              aria-label="دورة الدفع"
              className="inline-flex items-center p-1 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border)]"
            >
              <button
                type="button"
                onClick={() => setBillingCycle("monthly")}
                className={cn(
                  "px-4 py-2 rounded-[8px] text-[13.5px] font-semibold transition-colors cursor-pointer",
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
                  "px-4 py-2 rounded-[8px] text-[13.5px] font-semibold transition-colors cursor-pointer",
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

        {/* 3 Compact Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {OFFICIAL_SUBSCRIPTION_PLANS.map((plan, idx) => {
            const code = plan.planCode as PlanCode;
            const info = PLAN_MARKETING_MAP[code];
            const ownerMeta = OWNER_PLAN_META[code];
            const isFree = code === "free";
            const isPro = Boolean(info.highlighted);

            const monthlyEquivalent = isFree
              ? 0
              : billingCycle === "annual"
              ? Math.round(plan.priceAnnual / 12)
              : plan.priceMonthly;

            return (
              <Reveal key={plan.id} delayMs={idx * 70} className="flex">
                <div
                  className={cn(
                    "w-full rounded-[16px] p-6 sm:p-7 flex flex-col justify-between gap-6 border transition-all duration-[200ms] hover:-translate-y-0.5",
                    isPro
                      ? "bg-[var(--mkt-navy)] text-[var(--cta-band-text)] border-[var(--ink-accent)] shadow-[var(--shadow-mkt)]"
                      : "bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border)] hover:border-[var(--border-strong)]"
                  )}
                >
                  <div className="space-y-5">
                    {/* Top Row: Name + Badge */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h3
                          className={cn(
                            "text-[20px] font-bold",
                            isPro
                              ? "text-[var(--cta-band-text)]"
                              : "text-[var(--text-primary)]"
                          )}
                        >
                          {ownerMeta.nameAr}
                        </h3>
                        <p
                          className={cn(
                            "text-[13.5px] leading-relaxed",
                            isPro
                              ? "text-[var(--cta-band-muted)]"
                              : "text-[var(--text-secondary)]"
                          )}
                        >
                          {ownerMeta.ownerTagline}
                        </p>
                      </div>

                      {info.badgeAr && (
                        <span
                          className={cn(
                            "shrink-0 px-2.5 py-1 rounded-full text-[11.5px] font-bold",
                            isPro
                              ? "bg-[var(--brand)] text-[var(--brand-on)]"
                              : "bg-[var(--brand-subtle)] text-[var(--brand)]"
                          )}
                        >
                          {info.badgeAr}
                        </span>
                      )}
                    </div>

                    {/* Price Block */}
                    <div
                      className={cn(
                        "pb-5 border-b",
                        isPro ? "border-[var(--ink-border)]" : "border-[var(--border)]"
                      )}
                    >
                      <div className="flex items-baseline gap-2">
                        <span
                          className={cn(
                            "text-[36px] font-bold tracking-tight tabular-nums leading-none",
                            isPro
                              ? "text-[var(--cta-band-text)]"
                              : "text-[var(--text-primary)]"
                          )}
                        >
                          {isFree ? "مجاناً" : formatNumber(monthlyEquivalent)}
                        </span>
                        {!isFree && (
                          <span
                            className={cn(
                              "text-[14px] font-semibold",
                              isPro
                                ? "text-[var(--cta-band-muted)]"
                                : "text-[var(--text-secondary)]"
                            )}
                          >
                            ج.م / شهر
                          </span>
                        )}
                      </div>

                      <div
                        className={cn(
                          "mt-2 text-[12px]",
                          isPro
                            ? "text-[var(--ink-text-muted)]"
                            : "text-[var(--text-muted)]"
                        )}
                      >
                        {isFree ? (
                          <span>بدون مدة انتهاء — بدون بطاقة دفع</span>
                        ) : billingCycle === "annual" ? (
                          <span>
                            يُدفع سنوياً:{" "}
                            <BdiCode>{formatNumber(plan.priceAnnual)}</BdiCode> ج.م / سنة
                          </span>
                        ) : (
                          <span>أو وفّر شهرين عند الاشتراك السنوي</span>
                        )}
                      </div>
                    </div>

                    {/* Top 5 Features */}
                    <ul className="space-y-3">
                      {ownerMeta.features.map((feat) => (
                        <li
                          key={feat}
                          className={cn(
                            "flex items-start gap-2.5 text-[14px] leading-snug",
                            isPro
                              ? "text-[var(--cta-band-text)]"
                              : "text-[var(--text-primary)]"
                          )}
                        >
                          <CheckCircle
                            size={18}
                            weight="duotone"
                            className={cn(
                              "shrink-0 mt-0.5",
                              isPro ? "text-[var(--ink-accent)]" : "text-[var(--brand)]"
                            )}
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Card CTA */}
                  <Link
                    href={`/signup?plan=${code}&cycle=${billingCycle}`}
                    className={cn(
                      "w-full h-11 px-5 rounded-[10px] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors mk-cta-btn focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
                      isPro
                        ? "bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)]"
                        : "bg-[var(--bg-subtle)] hover:bg-[var(--border)] text-[var(--text-primary)] border border-[var(--border-strong)]"
                    )}
                  >
                    <span>{ownerMeta.ctaLabel}</span>
                    <ArrowLeft size={15} weight="bold" className="mk-cta-arrow" />
                  </Link>
                </div>
              </Reveal>
            );
          })}
        </div>

        {/* Link to Full Comparison Page (shown on /welcome teaser) */}
        {compact && (
          <Reveal delayMs={180} className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-[var(--border)]">
            <p className="text-[14px] text-[var(--text-secondary)]">
              محتاج تشوف الفروقات بالتفصيل بين الباقات في عدد الفروع، الكاشير، الأصول الثابتة، والصلاحيات؟
            </p>
            <Link
              href="/pricing"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:border-[var(--brand)] text-[14px] font-semibold text-[var(--text-primary)] hover:text-[var(--brand)] transition-colors shrink-0"
            >
              <Scales size={18} weight="duotone" className="text-[var(--brand)]" />
              <span>قارن كل المزايا</span>
              <ArrowLeft size={15} weight="bold" />
            </Link>
          </Reveal>
        )}
      </div>
    </section>
  );
}
