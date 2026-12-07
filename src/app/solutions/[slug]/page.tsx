"use client";

import React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { MarketingNavbar } from "@/components/marketing/MarketingNavbar";
import { getIndustryIcon } from "@/components/marketing/MarketingIndustriesSection";
import { MarketingFinalCta } from "@/components/marketing/MarketingFinalCta";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingWhatsAppFloat } from "@/components/marketing/MarketingWhatsAppFloat";
import {
  getIndustryBySlug,
  INDUSTRY_SOLUTIONS,
} from "@/lib/marketing-solutions";
import { DEFAULT_TRIAL_DAYS } from "@/lib/saas/plans-catalog";
import { Button } from "@/components/ui/primitives/Button";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  PlayCircle,
} from "@phosphor-icons/react";
import "@/styles/welcome-motion.css";

export default function SolutionDetailPage() {
  const params = useParams();
  const slug = typeof params?.slug === "string" ? params.slug : "";
  const solution = getIndustryBySlug(slug);

  if (!solution) {
    return (
      <div dir="rtl" className="min-h-screen bg-[var(--bg-surface)] text-[var(--text-primary)]">
        <MarketingNavbar />
        <main className="max-w-3xl mx-auto px-5 py-24 text-center space-y-5">
          <h1 className="text-[32px] font-bold">النشاط غير موجود</h1>
          <p className="text-[15px] text-[var(--text-secondary)]">
            يمكنك استعراض كل الحلول والأنشطة المدعومة من الصفحة الرئيسية.
          </p>
          <Link href="/welcome#industries">
            <Button variant="primary">الرجوع للأنشطة</Button>
          </Link>
        </main>
      </div>
    );
  }

  const Icon = getIndustryIcon(solution.iconKey);
  const otherSolutions = INDUSTRY_SOLUTIONS.filter((s) => s.slug !== solution.slug);

  return (
    <div dir="rtl" className="min-h-screen bg-[var(--bg-surface)] text-[var(--text-primary)]">
      <MarketingNavbar />

      <main>
        {/* Industry Photo Hero with Flat Navy Overlay */}
        <section className="relative w-full min-h-[460px] bg-[var(--mkt-navy)] overflow-hidden flex items-center">
          <img
            src={solution.photoSrc}
            alt={solution.photoAlt}
            width={960}
            height={640}
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[var(--mkt-overlay)]"
          />

          <div className="relative z-10 max-w-6xl mx-auto w-full px-5 sm:px-8 py-16 space-y-6">
            <Link
              href="/welcome#industries"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--cta-band-muted)] hover:text-[var(--cta-band-text)] transition-colors"
            >
              <ArrowRight size={15} weight="bold" />
              <span>كل الأنشطة</span>
            </Link>

            <div className="flex items-center gap-4">
              <span className="w-14 h-14 rounded-[14px] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] flex items-center justify-center shrink-0">
                <Icon size={28} weight="duotone" className="text-[var(--brand)]" />
              </span>
              <span className="text-[14px] font-semibold text-[var(--ink-accent)]">
                حل مخالصة لقطاع {solution.name}
              </span>
            </div>

            <h1 className="text-[34px] sm:text-[46px] font-bold text-[var(--cta-band-text)] leading-[1.2] max-w-3xl">
              {solution.tagline}
            </h1>

            <p className="text-[16.5px] text-[var(--cta-band-muted)] leading-relaxed max-w-2xl">
              {solution.heroSub}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link href="/signup">
                <Button variant="primary" className="h-12 px-6 text-[15px] font-semibold mk-cta-btn">
                  <span>
                    ابدأ مجاناً <BdiCode>{DEFAULT_TRIAL_DAYS}</BdiCode> يوم
                  </span>
                  <ArrowLeft size={16} weight="bold" className="mk-cta-arrow" />
                </Button>
              </Link>
              <Link
                href={`/demo?tab=${solution.demoTab}`}
                className="h-12 px-5 rounded-[var(--radius-md)] border border-[var(--cta-band-border)] bg-[var(--ink-surface)] hover:border-[var(--ink-accent)] text-[var(--cta-band-text)] text-[14.5px] font-medium inline-flex items-center gap-2 transition-colors"
              >
                <PlayCircle size={19} weight="duotone" className="text-[var(--ink-accent)]" />
                <span>جرّب النظام بنفسك</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Key Benefits for This Industry */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-20 space-y-10">
          <div className="space-y-2 max-w-2xl">
            <h2 className="text-[28px] sm:text-[34px] font-bold text-[var(--text-primary)]">
              إزاي مخالصة بيظبط شغل {solution.name}؟
            </h2>
            <p className="text-[15.5px] text-[var(--text-secondary)]">
              كل المميزات اللي بتحتاجها كل يوم في شاشة واحدة بسيطة وبالعربي.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {solution.details.map((detail) => (
              <div
                key={detail.title}
                className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[14px] p-6 space-y-3"
              >
                <CheckCircle size={26} weight="duotone" className="text-[var(--brand)]" />
                <h3 className="text-[17px] font-bold text-[var(--text-primary)]">
                  {detail.title}
                </h3>
                <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                  {detail.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Explore Other Industries */}
        <section className="bg-[var(--mkt-tint)] border-t border-[var(--border)] py-14">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-6">
            <h2 className="text-[22px] font-bold text-[var(--text-primary)]">
              أنشطة تانية شغالة على مخالصة
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {otherSolutions.map((other) => {
                const OtherIcon = getIndustryIcon(other.iconKey);
                return (
                  <Link
                    key={other.slug}
                    href={`/solutions/${other.slug}`}
                    className="bg-[var(--bg-surface)] border border-[var(--border)] hover:border-[var(--brand)] rounded-[12px] p-4 flex items-center gap-3 transition-colors"
                  >
                    <span className="w-10 h-10 rounded-[10px] bg-[var(--brand-subtle)] flex items-center justify-center shrink-0">
                      <OtherIcon size={20} weight="duotone" className="text-[var(--brand)]" />
                    </span>
                    <span className="text-[13px] font-semibold text-[var(--text-primary)] leading-snug">
                      {other.name}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        <MarketingFinalCta />
      </main>

      <MarketingFooter />
      <MarketingWhatsAppFloat
        customMessage={`أهلاً، مهتم باستخدام مخالصة لنشاط: ${solution.name}`}
      />
    </div>
  );
}
