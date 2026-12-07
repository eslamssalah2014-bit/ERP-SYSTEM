"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/primitives/Button";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { DEFAULT_TRIAL_DAYS } from "@/lib/saas/plans-catalog";
import { usePrefersReducedMotion } from "@/lib/motion";
import {
  ArrowLeft,
  PlayCircle,
  CreditCard,
  ShieldCheck,
  Headset,
  Lightning,
  CheckCircle,
  Package,
  TrendUp,
} from "@phosphor-icons/react";

const LINE1_WORDS = ["حساباتك", "ومخزنك", "وفلوسك"];
const LINE2_WORDS = ["في", "مكان", "واحد،", "وبالعربي"];

const LIVE_FRAMES = [
  {
    invoiceCode: "INV-0148",
    invoiceAmount: "+4,115 ج.م",
    invoiceCustomer: "سوبر ماركت سفير",
    stockName: "عسل نحل 500 جم",
    stockCount: "12 قطعة",
    stockPct: 68,
    stockStatus: "متوفر في المخزن",
    stockWarn: false,
    profitToday: "3,240 ج.م",
    profitDelta: "+14%",
    salesCount: "19 فاتورة النهارده",
  },
  {
    invoiceCode: "INV-0149",
    invoiceAmount: "+1,850 ج.م",
    invoiceCustomer: "صيدلية النور",
    stockName: "طحينة 450 جم",
    stockCount: "4 قطع",
    stockPct: 24,
    stockStatus: "قرّب يخلص — حد الطلب 5",
    stockWarn: true,
    profitToday: "3,890 ج.م",
    profitDelta: "+18%",
    salesCount: "21 فاتورة النهارده",
  },
  {
    invoiceCode: "INV-0150",
    invoiceAmount: "+2,640 ج.م",
    invoiceCustomer: "شركة الهدى للتوزيع",
    stockName: "زيت زيتون بكر 1 لتر",
    stockCount: "18 قطعة",
    stockPct: 82,
    stockStatus: "متوفر في المخزن",
    stockWarn: false,
    profitToday: "4,510 ج.م",
    profitDelta: "+22%",
    salesCount: "23 فاتورة النهارده",
  },
];

const TRUST_FACTS = [
  { label: "بدون بطاقة دفع", icon: CreditCard },
  { label: "بياناتك معزولة", icon: ShieldCheck },
  { label: "دعم بالعربي", icon: Headset },
  { label: "تشتغل في دقيقة", icon: Lightning },
];

export function MarketingHero() {
  const reduced = usePrefersReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const [frameIdx, setFrameIdx] = useState(0);
  const [inView, setInView] = useState(true);

  // Pause live ticker & background zoom when hero is off-screen
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(entries.some((e) => e.isIntersecting));
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Rotate live floating UI card numbers every 4.2s while visible & tab active
  useEffect(() => {
    if (reduced || !inView) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setFrameIdx((prev) => (prev + 1) % LIVE_FRAMES.length);
      }
    }, 4200);
    return () => window.clearInterval(timer);
  }, [reduced, inView]);

  const frame = LIVE_FRAMES[frameIdx];

  return (
    <section
      ref={sectionRef}
      aria-labelledby="hero-heading"
      className="relative w-full min-h-[640px] lg:min-h-[680px] overflow-hidden bg-[var(--mkt-navy)] flex items-center"
    >
      {/* Full-bleed real photography with 20s slow zoom + flat navy overlay */}
      <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
        <picture>
          <source
            media="(max-width: 767px)"
            srcSet="/marketing/hero-shop-owner-sm.webp"
            type="image/webp"
          />
          <img
            src="/marketing/hero-shop-owner.webp"
            alt=""
            width={1600}
            height={1067}
            loading="eager"
            fetchPriority="high"
            decoding="async"
            style={{
              animationPlayState: inView && !reduced ? "running" : "paused",
            }}
            className="w-full h-full object-cover object-center mk-hero-photo"
          />
        </picture>

        {/* Flat navy overlay — zero gradients, zero blur */}
        <div className="absolute inset-0 bg-[var(--mkt-overlay)]" />
      </div>

      {/* Foreground Content */}
      <div className="relative z-10 max-w-7xl mx-auto w-full px-5 sm:px-8 py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Start Column (7 cols): Big 2-line Headline + Sub + CTAs + Trust Row */}
          <div className="lg:col-span-7 space-y-6 text-start">
            <h1
              id="hero-heading"
              className="text-[36px] sm:text-[46px] lg:text-[54px] font-bold leading-[1.18] tracking-tight text-[var(--cta-band-text)]"
            >
              <span className="block">
                {LINE1_WORDS.map((word, idx) => (
                  <span
                    key={word}
                    style={{ animationDelay: `${idx * 70}ms` }}
                    className="mk-hero-word me-2.5"
                  >
                    {word}
                  </span>
                ))}
              </span>
              <span className="block mt-1 text-[var(--ink-accent)]">
                {LINE2_WORDS.map((word, idx) => (
                  <span
                    key={word}
                    style={{ animationDelay: `${(LINE1_WORDS.length + idx) * 70}ms` }}
                    className="mk-hero-word me-2.5"
                  >
                    {word}
                  </span>
                ))}
              </span>
            </h1>

            <p className="text-[16px] sm:text-[18px] leading-relaxed text-[var(--cta-band-muted)] max-w-xl">
              بيع أسرع من الكاشير، اعرف مخزنك فيه إيه بالظبط، واقفل يومك وأنت شايف مكسبك الحقيقي — من غير تعقيد ولا خبرة محاسبة.
            </p>

            {/* Primary & Secondary CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/signup">
                <Button
                  variant="primary"
                  className="h-12 px-6 text-[15px] font-semibold mk-cta-btn"
                >
                  <span>
                    ابدأ مجاناً <BdiCode>{DEFAULT_TRIAL_DAYS}</BdiCode> يوم
                  </span>
                  <ArrowLeft size={16} weight="bold" className="mk-cta-arrow" />
                </Button>
              </Link>

              <Link
                href="/demo"
                className="h-12 px-5 rounded-[var(--radius-md)] border border-[var(--cta-band-border)] bg-[var(--ink-surface)] hover:border-[var(--ink-accent)] text-[var(--cta-band-text)] text-[14.5px] font-medium inline-flex items-center gap-2 transition-colors duration-[150ms] mk-cta-btn"
              >
                <PlayCircle size={19} weight="duotone" className="text-[var(--ink-accent)]" />
                <span>شوف السيستم شغال</span>
              </Link>
            </div>

            {/* Honest Trust Row */}
            <ul className="pt-3 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[13px] text-[var(--cta-band-muted)]">
              {TRUST_FACTS.map((fact) => {
                const Icon = fact.icon;
                return (
                  <li key={fact.label} className="inline-flex items-center gap-2">
                    <Icon
                      size={16}
                      weight="duotone"
                      className="text-[var(--ink-accent)] shrink-0"
                    />
                    <span>{fact.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* End Column (5 cols): 3 Live Floating HTML UI Cards over the Hero */}
          <div className="lg:col-span-5 space-y-3.5 max-w-md lg:max-w-none mx-auto lg:mx-0 w-full">
            {/* Floating Card 1: Invoice Paid */}
            <div
              style={{ animationDelay: "120ms" }}
              className="mk-float-card bg-[var(--bg-surface)] border border-[var(--border)] rounded-[14px] shadow-[var(--shadow-mkt)] p-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-11 h-11 rounded-[12px] bg-[var(--positive-subtle)] flex items-center justify-center shrink-0">
                  <CheckCircle size={22} weight="duotone" className="text-[var(--positive)]" />
                </span>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                    فاتورة <BdiCode>{frame.invoiceCode}</BdiCode> اتدفعت
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)] truncate">
                    {frame.invoiceCustomer} · كاش فوري
                  </div>
                </div>
              </div>
              <BdiCode className="text-[15px] font-bold text-[var(--positive)] shrink-0">
                {frame.invoiceAmount}
              </BdiCode>
            </div>

            {/* Floating Card 2: Stock Gauge */}
            <div
              style={{ animationDelay: "260ms" }}
              className="mk-float-card lg:-translate-x-5 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[14px] shadow-[var(--shadow-mkt)] p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-11 h-11 rounded-[12px] bg-[var(--brand-subtle)] flex items-center justify-center shrink-0">
                    <Package size={22} weight="duotone" className="text-[var(--brand)]" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                      رصيد {frame.stockName}
                    </div>
                    <div
                      className={
                        frame.stockWarn
                          ? "text-[12px] text-[var(--warning)] font-medium"
                          : "text-[12px] text-[var(--text-secondary)]"
                      }
                    >
                      {frame.stockStatus}
                    </div>
                  </div>
                </div>
                <BdiCode className="text-[14px] font-bold text-[var(--text-primary)] shrink-0">
                  {frame.stockCount}
                </BdiCode>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div
                  style={{ width: `${frame.stockPct}%` }}
                  className={
                    frame.stockWarn
                      ? "h-full rounded-full bg-[var(--warning)] transition-[width] duration-[400ms]"
                      : "h-full rounded-full bg-[var(--brand)] transition-[width] duration-[400ms]"
                  }
                />
              </div>
            </div>

            {/* Floating Card 3: Daily Profit */}
            <div
              style={{ animationDelay: "400ms" }}
              className="mk-float-card bg-[var(--bg-surface)] border border-[var(--border)] rounded-[14px] shadow-[var(--shadow-mkt)] p-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-11 h-11 rounded-[12px] bg-[var(--brand-subtle)] flex items-center justify-center shrink-0">
                  <TrendUp size={22} weight="duotone" className="text-[var(--brand)]" />
                </span>
                <div className="min-w-0">
                  <div className="text-[12.5px] text-[var(--text-secondary)]">
                    مكسب النهارده
                  </div>
                  <div className="text-[20px] font-bold text-[var(--text-primary)] leading-tight mt-0.5">
                    <BdiCode>{frame.profitToday}</BdiCode>
                  </div>
                </div>
              </div>

              <div className="text-end shrink-0">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[var(--positive-subtle)] text-[var(--positive)] text-[12px] font-semibold">
                  <BdiCode>{frame.profitDelta}</BdiCode>
                </span>
                <div className="text-[11px] text-[var(--text-muted)] mt-1">
                  {frame.salesCount}
                </div>
              </div>
            </div>

            {/* Subtle transparent note */}
            <div className="flex items-center justify-between px-1 text-[11.5px] text-[var(--cta-band-muted)]">
              <span>أرقام توضيحية لطريقة عرض شغلك في مخالصة</span>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {LIVE_FRAMES.map((_, idx) => (
                  <span
                    key={idx}
                    className={
                      idx === frameIdx
                        ? "w-4 h-1.5 rounded-full bg-[var(--ink-accent)] transition-all duration-[200ms]"
                        : "w-1.5 h-1.5 rounded-full bg-[var(--cta-band-border)] transition-all duration-[200ms]"
                    }
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
