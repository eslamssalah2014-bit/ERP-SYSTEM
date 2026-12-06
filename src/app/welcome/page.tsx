"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { MotionConfig } from "framer-motion";
import BrandLogo from "@/components/layout/BrandLogo";
import { useERP } from "@/context/erp-context";
import { cn } from "@/lib/utils";
import { MOTION, usePrefersReducedMotion } from "@/lib/motion";
import { DEFAULT_TRIAL_DAYS } from "@/lib/saas/plans-catalog";
import { Button } from "@/components/ui/primitives/Button";
import { Badge } from "@/components/ui/primitives/Badge";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { CountUp } from "@/components/marketing/motion/CountUp";
import { HeroInteractiveMockup } from "@/components/marketing/HeroInteractiveMockup";
import { ExcelToLedgerSection } from "@/components/marketing/ExcelToLedgerSection";
import { InteractiveJournalDemo } from "@/components/marketing/InteractiveJournalDemo";
import { ProductTourSection } from "@/components/marketing/ProductTourSection";
import { ModulesBentoSection } from "@/components/marketing/ModulesBentoSection";
import { SecurityIsolationSection } from "@/components/marketing/SecurityIsolationSection";
import { PricingSection } from "@/components/marketing/PricingSection";
import {
  FaqSection,
  FinalCtaBand,
  WelcomeFooter,
} from "@/components/marketing/FaqCtaFooterSections";
import { ArrowLeft, Sun, Moon } from "@phosphor-icons/react";
import "@/styles/welcome-motion.css";

const HEADLINE_WORDS = ["نظام", "مخالصة", "للمحاسبة", "وإدارة", "المخزون"];

export default function MokhalasaWebsitePage() {
  const { theme, setTheme } = useERP();
  const reduced = usePrefersReducedMotion();

  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 8);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const isDark = theme === "dark";

  return (
    <MotionConfig reducedMotion="user">
      <div dir="rtl" className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* ================================================================= */}
      {/* STICKY NAVBAR (64px -> 56px on scroll > 8px, NO blur)             */}
      {/* ================================================================= */}
      <header className={cn("sticky top-0 z-40 mk-navbar", scrolled && "mk-navbar-scrolled")}>
        <div className="max-w-6xl mx-auto px-5 h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-8">
            <Link href="/welcome">
              <BrandLogo size="md" />
            </Link>
            <nav className="hidden md:flex items-center gap-6 text-[13px] font-medium text-[var(--text-secondary)]">
              <a href="#interactive-demo" className="mk-nav-link hover:text-[var(--text-primary)] transition-colors">
                جرّب بنفسك
              </a>
              <a href="#workflow" className="mk-nav-link hover:text-[var(--text-primary)] transition-colors">
                كيف يعمل
              </a>
              <a href="#modules" className="mk-nav-link hover:text-[var(--text-primary)] transition-colors">
                المنظومات
              </a>
              <a href="#security" className="mk-nav-link hover:text-[var(--text-primary)] transition-colors">
                الأمان
              </a>
              <a href="#pricing" className="mk-nav-link hover:text-[var(--text-primary)] transition-colors">
                الباقات
              </a>
              <a href="#faq" className="mk-nav-link hover:text-[var(--text-primary)] transition-colors">
                الأسئلة
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {/* Rotating + Crossfading Theme Toggle (200ms) */}
            <button
              type="button"
              onClick={() => setTheme(isDark ? "light" : "dark")}
              title={isDark ? "الوضع النهاري" : "الوضع الليلي"}
              aria-label={isDark ? "الوضع النهاري" : "الوضع الليلي"}
              className="relative h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <span
                style={{
                  opacity: isDark ? 1 : 0,
                  transform: isDark ? "rotate(0deg) scale(1)" : "rotate(-90deg) scale(0.75)",
                  transition: reduced
                    ? "none"
                    : `opacity ${MOTION.durations.state}ms ${MOTION.easing.state}, transform ${MOTION.durations.state}ms ${MOTION.easing.state}`,
                }}
                className="absolute inset-0 inline-flex items-center justify-center"
              >
                <Sun size={16} weight="regular" />
              </span>
              <span
                style={{
                  opacity: isDark ? 0 : 1,
                  transform: isDark ? "rotate(90deg) scale(0.75)" : "rotate(0deg) scale(1)",
                  transition: reduced
                    ? "none"
                    : `opacity ${MOTION.durations.state}ms ${MOTION.easing.state}, transform ${MOTION.durations.state}ms ${MOTION.easing.state}`,
                }}
                className="absolute inset-0 inline-flex items-center justify-center"
              >
                <Moon size={16} weight="regular" />
              </span>
            </button>

            <Link href="/login">
              <Button variant="secondary" className="mk-cta-btn">
                تسجيل الدخول
              </Button>
            </Link>

            <Link href="/signup?plan=professional&trial=1">
              <Button variant="primary" className="mk-cta-btn">
                <span>ابدأ التجربة 14 يوم</span>
                <ArrowLeft size={14} weight="regular" className="mk-cta-arrow" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* ================================================================= */}
      {/* HERO SECTION WITH FAINT LEDGER-PAPER GRID + 4-TAB TILTED MOCKUP   */}
      {/* ================================================================= */}
      <section className="relative overflow-hidden py-16 sm:py-24 lg:py-28 border-b border-[var(--border)] bg-[var(--bg-app)]">
        {/* Faint Ledger-Paper Grid (1px --border at ~42% opacity, masked at edges) */}
        <div
          aria-hidden="true"
          className="mk-ledger-grid pointer-events-none absolute -inset-12 z-0"
        />

        <div className="relative z-10 max-w-6xl mx-auto px-5 grid lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          <div className="lg:col-span-5 space-y-5">
            {/* Sequential Word-by-Word Headline + Teal RTL Underline under "مخالصة" */}
            <h1 className="text-[32px] sm:text-[42px] font-bold leading-[1.2] tracking-tight text-[var(--text-primary)] flex flex-wrap gap-x-2.5 gap-y-1">
              {HEADLINE_WORDS.map((word, idx) => {
                const isBrandWord = word === "مخالصة";
                return (
                  <span
                    key={word}
                    style={{ animationDelay: `${idx * MOTION.stagger.headlineWord}ms` }}
                    className={cn(
                      "mk-enter-up inline-block relative",
                      isBrandWord && "text-[var(--brand)] pb-1"
                    )}
                  >
                    {word}
                    {isBrandWord && (
                      <span
                        aria-hidden="true"
                        style={{ animationDelay: `${HEADLINE_WORDS.length * MOTION.stagger.headlineWord + 80}ms` }}
                        className="mk-brand-underline mk-slanted-dash absolute start-0 end-0 bottom-0 h-[3px] bg-[var(--brand)]"
                      />
                    )}
                  </span>
                );
              })}
            </h1>

            {/* Badge fades in cleanly after headline */}
            <div style={{ animationDelay: "460ms" }} className="mk-enter-up">
              <Badge tone="brand">
                تجربة مجانية <BdiCode>{DEFAULT_TRIAL_DAYS}</BdiCode> يوماً لأي باقة — بدون بطاقة دفع
              </Badge>
            </div>

            {/* Paragraph */}
            <p
              style={{ animationDelay: "540ms" }}
              className="mk-enter-up text-[15px] text-[var(--text-secondary)] leading-relaxed"
            >
              منصة محاسبية ومخزنية دقيقة مصممة للمحاسبين وأمناء المستودعات والمديرين الماليين:
              قيود يومية آلية، فواتير ضريبية، جرد متعدد المستودعات، شيكات وخزائن، بقاعدة بيانات
              معزولة تُجهَّز لشركتك تلقائياً فور التسجيل.
            </p>

            {/* Primary & Secondary Buttons */}
            <div
              style={{ animationDelay: "620ms" }}
              className="mk-enter-up flex flex-wrap items-center gap-2.5 pt-1"
            >
              <Link href="/signup?plan=professional&trial=1">
                <Button variant="primary" className="mk-cta-btn h-10 px-5 text-[14px]">
                  <span>إنشاء حساب شركة (تجربة 14 يوم)</span>
                  <ArrowLeft size={16} weight="regular" className="mk-cta-arrow" />
                </Button>
              </Link>

              <a href="/api/saas/auth/google?mode=signup&plan=professional">
                <Button variant="secondary" className="mk-cta-btn h-10 px-4 text-[13px]">
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                  <span>المتابعة بحساب Google</span>
                </Button>
              </a>
            </div>

            {/* Stats Count-Up (900ms, tabular-nums, zero width jump) */}
            <div
              style={{ animationDelay: "700ms" }}
              className="mk-enter-up grid grid-cols-3 gap-4 pt-5 border-t border-[var(--border)]"
            >
              <div>
                <div className="text-[18px] font-bold text-[var(--text-primary)] flex items-baseline gap-1">
                  <CountUp value={14} duration={MOTION.durations.countStat} delayMs={740} triggerOnView={false} active={true} />
                  <span className="text-[14px] font-semibold">يوم</span>
                </div>
                <div className="text-[12px] text-[var(--text-secondary)]">تجربة كاملة مجانية</div>
              </div>
              <div>
                <div className="text-[18px] font-bold text-[var(--text-primary)]">
                  <CountUp value={100} suffix="%" duration={MOTION.durations.countStat} delayMs={800} triggerOnView={false} active={true} />
                </div>
                <div className="text-[12px] text-[var(--text-secondary)]">عزل قواعد البيانات</div>
              </div>
              <div>
                <div className="text-[18px] font-bold text-[var(--text-primary)]">
                  <CountUp value={30} prefix="< " suffix="s" duration={MOTION.durations.countStat} delayMs={860} triggerOnView={false} active={true} />
                </div>
                <div className="text-[12px] text-[var(--text-secondary)]">تأسيس تلقائي فوري</div>
              </div>
            </div>
          </div>

          {/* Larger Perspective-Tilted 4-Tab Interactive Product Mockup */}
          <div className="lg:col-span-7">
            <HeroInteractiveMockup />
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION 2: "من Excel للنظام" — BEFORE / AFTER (--bg-surface)      */}
      {/* ================================================================= */}
      <ExcelToLedgerSection />

      {/* ================================================================= */}
      {/* SECTION 3: INTERACTIVE LIVE JOURNAL DEMO (--bg-app)               */}
      {/* ================================================================= */}
      <InteractiveJournalDemo />

      {/* ================================================================= */}
      {/* SECTION 4: STICKY SCROLLYTELLING PRODUCT TOUR (--bg-surface)      */}
      {/* ================================================================= */}
      <ProductTourSection />

      {/* ================================================================= */}
      {/* SECTION 5: MODULES ASYMMETRIC BENTO GRID (--bg-app)               */}
      {/* ================================================================= */}
      <ModulesBentoSection />

      {/* ================================================================= */}
      {/* SECTION 6: SECURITY & ISOLATION — DEEP NAVY INK (--ink-bg)        */}
      {/* ================================================================= */}
      <SecurityIsolationSection />

      {/* ================================================================= */}
      {/* SECTION 7: PRICING + EXPANDABLE COMPARISON TABLE (--bg-app)       */}
      {/* ================================================================= */}
      <PricingSection />

      {/* ================================================================= */}
      {/* SECTION 8: 2-COLUMN FAQ & CONTACT (--bg-surface)                  */}
      {/* ================================================================= */}
      <FaqSection />

      {/* ================================================================= */}
      {/* SECTION 9: FULL-WIDTH DEEP NAVY FINAL CTA BAND (--cta-band-bg)    */}
      {/* ================================================================= */}
      <FinalCtaBand />

      {/* ================================================================= */}
      {/* SECTION 10: 4-COLUMN FOOTER (--bg-app)                            */}
      {/* ================================================================= */}
      <WelcomeFooter />
      </div>
    </MotionConfig>
  );
}
