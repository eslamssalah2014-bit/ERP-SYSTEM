"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { MotionConfig } from "framer-motion";
import BrandLogo from "@/components/layout/BrandLogo";
import { useERP } from "@/context/erp-context";
import { cn, formatNumber } from "@/lib/utils";
import { MOTION, useInViewOnce, usePrefersReducedMotion } from "@/lib/motion";
import {
  DEFAULT_TRIAL_DAYS,
  OFFICIAL_SUBSCRIPTION_PLANS,
  PLAN_MARKETING_MAP,
} from "@/lib/saas/plans-catalog";
import { Button } from "@/components/ui/primitives/Button";
import { Badge } from "@/components/ui/primitives/Badge";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { CountUp } from "@/components/marketing/motion/CountUp";
import { Reveal } from "@/components/marketing/motion/Reveal";
import { AnimatedIcon, AnimatedIconName } from "@/components/marketing/motion/AnimatedIcon";
import { HeroInteractiveMockup } from "@/components/marketing/HeroInteractiveMockup";
import { InteractiveJournalDemo } from "@/components/marketing/InteractiveJournalDemo";
import { AccountingFlowSection } from "@/components/marketing/AccountingFlowSection";
import { ArrowLeft, Check, CaretDown, Sun, Moon } from "@phosphor-icons/react";
import "@/styles/welcome-motion.css";

interface ModuleItem {
  icon: AnimatedIconName;
  title: string;
  desc: string;
}

const MODULES: ModuleItem[] = [
  {
    icon: "ledger",
    title: "الحسابات العامة والأستاذ العام",
    desc: "دليل حسابات هرمي، قيود يومية متزنة تلقائياً، دفتر أستاذ، ميزان مراجعة، قائمة دخل، وميزانية عمومية.",
  },
  {
    icon: "sales",
    title: "المبيعات والفواتير ونقطة البيع",
    desc: "إصدار فواتير ضريبية، عروض أسعار، مرتجعات، وشاشة كاشير سريعة مرتبطة مباشرة بالمخزون والعملاء.",
  },
  {
    icon: "inventory",
    title: "المخزون والأصناف والتقييم",
    desc: "تتبع كميات وتكلفة كل صنف بدقة، تنبيهات حد الطلب، وكارت الصنف التفصيلي (Kardex).",
  },
  {
    icon: "warehouses",
    title: "المستودعات والتحويلات المخزنية",
    desc: "إدارة متعددة الفروع والمستودعات مع تحويلات مخزنية موثقة وجرد فعلي مطابق للأستاذ العام.",
  },
  {
    icon: "cheques",
    title: "الخزينة والشيكات والبنوك",
    desc: "سندات قبض وصرف نقدي، ومتابعة دورة حياة أوراق القبض والدفع من الاستلام حتى التحصيل أو التظهير.",
  },
  {
    icon: "reports",
    title: "التقارير التحليلية ومراكز التكلفة",
    desc: "قوائم مالية فورية وتقارير ربحية ومراكز تكلفة وإهلاك الأصول الثابتة وتصدير فوري لـ CSV.",
  },
  {
    icon: "taxes",
    title: "الفوترة الضريبية ورمز QR",
    desc: "حساب ضريبة القيمة المضافة آلياً، إقرار ضريبي جاهز، ورمز QR متوافق مع متطلبات الفوترة الإلكترونية.",
  },
];

const FAQS = [
  {
    q: "هل تتطلب التجربة المجانية لمدة 14 يوماً بطاقة ائتمان؟",
    a: "لا. يمكنك تجربة الباقة الاحترافية أو باقة المؤسسات مجاناً لمدة 14 يوماً بدون بطاقة دفع، أو العمل على الباقة المجانية.",
  },
  {
    q: "كيف يتم عزل بيانات كل شركة عن الشركات الأخرى؟",
    a: "تحصل كل شركة عند التسجيل على مخطط قاعدة بيانات معزول بالكامل على Supabase مع تشفير مفاتيح الاتصال وصلاحيات وصول منفصلة.",
  },
  {
    q: "هل يمكن الترقية أو التبديل بين الباقات لاحقاً؟",
    a: "نعم، من داخل شاشة الاشتراك والباقات في النظام يمكنك الترقية أو تغيير دورة الفوترة في أي وقت دون أي تأثير على بياناتك.",
  },
  {
    q: "هل يدعم النظام التسجيل بحساب Google؟",
    a: "نعم، يمكنك التسجيل أو تسجيل الدخول مباشرة باستخدام حساب Google الخاص بك.",
  },
];

const HEADLINE_WORDS = ["نظام", "مخالصة", "للمحاسبة", "وإدارة", "المخزون"];

function ModuleCard({ mod, index }: { mod: ModuleItem; index: number }) {
  const { ref, inView } = useInViewOnce<HTMLDivElement>(0.2);
  const [hoverPlayKey, setHoverPlayKey] = useState(0);
  const [hovered, setHovered] = useState(false);

  return (
    <Reveal delayMs={index * MOTION.stagger.children}>
      <div
        ref={ref}
        onMouseEnter={() => {
          setHovered(true);
          setHoverPlayKey((k) => k + 1);
        }}
        onMouseLeave={() => setHovered(false)}
        className="mk-module-card h-full p-5 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] space-y-2.5"
      >
        <AnimatedIcon
          name={mod.icon}
          active={inView || hovered}
          playKey={hoverPlayKey}
          size={22}
          className="text-[var(--brand)]"
        />
        <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">{mod.title}</h3>
        <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">{mod.desc}</p>
      </div>
    </Reveal>
  );
}

export default function MokhalasaWebsitePage() {
  const { theme, setTheme } = useERP();
  const reduced = usePrefersReducedMotion();

  const [scrolled, setScrolled] = useState(false);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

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
              <a href="#modules" className="mk-nav-link hover:text-[var(--text-primary)] transition-colors">
                المنظومات
              </a>
              <a href="#workflow" className="mk-nav-link hover:text-[var(--text-primary)] transition-colors">
                كيف يعمل
              </a>
              <a href="#pricing" className="mk-nav-link hover:text-[var(--text-primary)] transition-colors">
                الباقات والأسعار
              </a>
              <a href="#faq" className="mk-nav-link hover:text-[var(--text-primary)] transition-colors">
                الأسئلة الشائعة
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
                        className="mk-brand-underline absolute start-0 end-0 bottom-0 h-[2.5px] bg-[var(--brand)] rounded-full"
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
      {/* INTERACTIVE LIVE JOURNAL DEMO ("جرّب القيد بنفسك" — --bg-surface) */}
      {/* ================================================================= */}
      <InteractiveJournalDemo />

      {/* ================================================================= */}
      {/* MODULES GRID WITH ANIMATED INLINE SVG ICONS                       */}
      {/* ================================================================= */}
      <section id="modules" className="py-16 max-w-6xl mx-auto px-5">
        <Reveal className="max-w-2xl space-y-2 mb-10">
          <h2 className="text-[22px] font-bold text-[var(--text-primary)]">
            وحدات محاسبية ومخزنية مترابطة في نظام واحد
          </h2>
          <p className="text-[14px] text-[var(--text-secondary)]">
            كل فاتورة أو حركة مخزن تُنشئ قيدها المحاسبي تلقائياً وتحدّث أرصدة العملاء والموردين
            والمستودعات لحظياً.
          </p>
        </Reveal>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {MODULES.map((mod, idx) => (
            <ModuleCard key={mod.icon} mod={mod} index={idx} />
          ))}
        </div>
      </section>

      {/* ================================================================= */}
      {/* MOTION-DRIVEN ACCOUNTING FLOW SECTION (RTL HORIZONTAL / VERTICAL) */}
      {/* ================================================================= */}
      <AccountingFlowSection />

      {/* ================================================================= */}
      {/* PRICING SECTION WITH ANIMATED COUNTING PRICES & SAVINGS BADGE     */}
      {/* ================================================================= */}
      <section id="pricing" className="py-16 max-w-6xl mx-auto px-5">
        <Reveal className="flex flex-wrap items-end justify-between gap-4 mb-10">
          <div className="space-y-1.5">
            <h2 className="text-[22px] font-bold text-[var(--text-primary)]">
              الباقات والاشتراكات
            </h2>
            <p className="text-[14px] text-[var(--text-secondary)]">
              الباقة المجانية للبدء الفوري، وخطتان للأعمال والمؤسسات مع تجربة مجانية{" "}
              <BdiCode>{DEFAULT_TRIAL_DAYS}</BdiCode> يوماً.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {billingCycle === "annual" && (
              <span className="mk-badge-slide">
                <Badge tone="success">وفر 17% سنوياً</Badge>
              </span>
            )}
            <div className="inline-flex items-center p-1 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)]">
              <button
                type="button"
                onClick={() => setBillingCycle("monthly")}
                className={cn(
                  "px-3.5 py-1.5 rounded-[var(--radius-sm)] text-[13px] font-medium cursor-pointer transition-colors duration-[180ms]",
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
                  "px-3.5 py-1.5 rounded-[var(--radius-sm)] text-[13px] font-medium cursor-pointer transition-colors duration-[180ms]",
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

        <div className="grid lg:grid-cols-3 gap-5 items-stretch">
          {OFFICIAL_SUBSCRIPTION_PLANS.map((plan, idx) => {
            const code = plan.planCode as "free" | "professional" | "enterprise";
            const info = PLAN_MARKETING_MAP[code];
            const isFree = code === "free";
            const displayPrice = isFree
              ? 0
              : billingCycle === "annual"
              ? Math.round(plan.priceAnnual / 12)
              : plan.priceMonthly;

            return (
              <Reveal key={plan.id} delayMs={idx * MOTION.stagger.children} className="flex">
                <div
                  className={cn(
                    "mk-module-card w-full p-6 bg-[var(--bg-surface)] rounded-[var(--radius-md)] flex flex-col justify-between border",
                    info.highlighted ? "border-[var(--brand)]" : "border-[var(--border)]"
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
                        {plan.planNameAr}
                      </h3>
                      {info.badgeAr && (
                        <Badge tone={info.highlighted ? "brand" : "neutral"}>{info.badgeAr}</Badge>
                      )}
                    </div>

                    <p className="text-[13px] text-[var(--text-secondary)] min-h-[40px]">
                      {info.taglineAr}
                    </p>

                    <div className="mt-5 pb-5 border-b border-[var(--border)]">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-[28px] font-bold text-[var(--text-primary)]">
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
                          <span className="text-[13px] text-[var(--text-secondary)]">ج.م / شهرياً</span>
                        )}
                      </div>
                      <div className="text-[12px] text-[var(--text-secondary)] mt-1">
                        {isFree
                          ? "مجانية بدون مدة انتهاء"
                          : billingCycle === "annual"
                          ? `فوترة سنوية ${formatNumber(plan.priceAnnual)} ج.م بعد 14 يوم تجربة`
                          : "تجربة مجانية 14 يوماً قبل بدء الفوترة"}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 my-4 text-center">
                      <div className="p-2 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)]">
                        <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                          <BdiCode>{formatNumber(plan.maxUsers)}</BdiCode>
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">مستخدم</div>
                      </div>
                      <div className="p-2 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)]">
                        <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                          <BdiCode>{formatNumber(plan.maxBranches)}</BdiCode>
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">فروع</div>
                      </div>
                      <div className="p-2 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)]">
                        <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                          <BdiCode>
                            {plan.maxMonthlyInvoices >= 1000
                              ? `${plan.maxMonthlyInvoices / 1000}K`
                              : plan.maxMonthlyInvoices}
                          </BdiCode>
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">فاتورة/شهر</div>
                      </div>
                    </div>

                    <ul className="space-y-2 mb-6">
                      {info.featuresAr.map((feat, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 text-[13px] text-[var(--text-secondary)]"
                        >
                          <Check
                            size={15}
                            weight="bold"
                            className="text-[var(--positive)] shrink-0 mt-0.5"
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link href={`/signup?plan=${code}&cycle=${billingCycle}&trial=${isFree ? "0" : "1"}`}>
                    <Button
                      variant={info.highlighted ? "primary" : "secondary"}
                      className="mk-cta-btn w-full h-9"
                    >
                      <span>{info.ctaAr}</span>
                      <ArrowLeft size={14} weight="regular" className="mk-cta-arrow" />
                    </Button>
                  </Link>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* ================================================================= */}
      {/* FAQ WITH SMOOTH HEIGHT TRANSITION & 180deg CHEVRON ROTATION       */}
      {/* ================================================================= */}
      <section id="faq" className="py-14 bg-[var(--bg-surface)] border-t border-[var(--border)]">
        <Reveal className="max-w-3xl mx-auto px-5">
          <h2 className="text-[20px] font-bold text-[var(--text-primary)] mb-6">
            الأسئلة الشائعة
          </h2>
          <div className="border border-[var(--border)] rounded-[var(--radius-md)] divide-y divide-[var(--border)] bg-[var(--bg-surface)]">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-4 text-start cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors duration-[160ms]"
                  >
                    <span className="text-[14px] font-medium text-[var(--text-primary)]">
                      {item.q}
                    </span>
                    <CaretDown
                      size={15}
                      weight="regular"
                      style={{
                        transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                        transition: reduced
                          ? "none"
                          : `transform ${MOTION.durations.state}ms ${MOTION.easing.state}`,
                      }}
                      className="text-[var(--text-secondary)] shrink-0"
                    />
                  </button>
                  <div className="mk-accordion-body" data-open={isOpen ? "true" : "false"}>
                    <div className="mk-accordion-inner">
                      <div className="px-4 pb-4 text-[13px] text-[var(--text-secondary)] leading-relaxed">
                        {item.a}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Reveal>
      </section>

      {/* Footer */}
      <footer className="border-t border-[var(--border)] py-8 bg-[var(--bg-app)]">
        <div className="max-w-6xl mx-auto px-5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <BrandLogo size="sm" />
            <span className="text-[12px] text-[var(--text-secondary)]">
              نظام المحاسبة وإدارة المخزون والمستودعات
            </span>
          </div>
          <div className="flex items-center gap-5 text-[12px] text-[var(--text-secondary)]">
            <a href="#modules" className="mk-nav-link hover:text-[var(--text-primary)]">المنظومات</a>
            <a href="#workflow" className="mk-nav-link hover:text-[var(--text-primary)]">كيف يعمل</a>
            <a href="#pricing" className="mk-nav-link hover:text-[var(--text-primary)]">الباقات</a>
            <Link href="/signup" className="mk-nav-link hover:text-[var(--text-primary)]">إنشاء شركة</Link>
            <Link href="/login" className="mk-nav-link hover:text-[var(--text-primary)]">تسجيل الدخول</Link>
          </div>
        </div>
      </footer>
      </div>
    </MotionConfig>
  );
}
