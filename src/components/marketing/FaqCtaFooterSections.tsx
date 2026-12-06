"use client";

import React, { useState } from "react";
import Link from "next/link";
import BrandLogo from "@/components/layout/BrandLogo";
import { MOTION, useInViewOnce, usePrefersReducedMotion } from "@/lib/motion";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { Reveal } from "./motion/Reveal";
import { DrawPath } from "./motion/DrawPath";
import {
  ArrowLeft,
  CaretDown,
  EnvelopeSimple,
  WhatsappLogo,
} from "@phosphor-icons/react";

const FAQS = [
  {
    q: "هل تتطلب التجربة المجانية لمدة 14 يوماً بطاقة ائتمان؟",
    a: "لا. يمكنك تجربة باقة الأعمال أو باقة المؤسسات مجاناً بالكامل لمدة 14 يوماً بدون إدخال أي بطاقة دفع، أو الاستمرار على الباقة المجانية.",
  },
  {
    q: "كيف يتم عزل بيانات كل شركة عن الشركات الأخرى؟",
    a: "تحصل كل شركة فور التسجيل على مخطط قاعدة بيانات معزول بالكامل على Supabase مع تشفير مفاتيح الاتصال وصلاحيات وصول منفصلة تماماً.",
  },
  {
    q: "هل يدعم النظام الفوترة الضريبية الإلكترونية ورمز QR؟",
    a: "نعم. يحسب النظام ضريبة القيمة المضافة آلياً على كل بند، ويولّد رمز QR متوافقاً مع متطلبات الفوترة الضريبية، مع إقرار ضريبي جاهز للفترة.",
  },
  {
    q: "هل يمكن نقل الأصناف والعملاء والأرصدة الافتتاحية من Excel؟",
    a: "نعم. يمكنك استيراد دليل الأصناف وقوائم العملاء والموردين والأرصدة الافتتاحية من ملفات Excel/CSV مباشرة لتبدأ العمل بدون إعادة إدخال يدوي.",
  },
  {
    q: "كيف تعمل صلاحيات المستخدمين والمحاسبين داخل الشركة؟",
    a: "تحدد إدارة الشركة صلاحيات دقيقة لكل موظف (محاسب، أمين مخزن، كاشير، مدير مالي) على مستوى كل شاشة وإجراء (عرض، إضافة، تعديل، اعتماد، حذف) مع سجل تدقيق كامل.",
  },
  {
    q: "هل يدعم النظام طباعة الفواتير والإيصالات الحرارية والكشوف؟",
    a: "نعم. تتوفر قوالب طباعة جاهزة لفواتير A4، إيصالات الكاشير الحرارية 80mm، كشوف حساب العملاء والموردين، وكارت الصنف والتقارير المالية، مع خيار طباعة الأرقام الهندية أو الغربية.",
  },
  {
    q: "كيف يعمل الدعم الفني عند بدء التشغيل؟",
    a: "فريق الدعم الفني يرافقك في إعداد دليل الحسابات والمستودعات واستيراد الأرصدة الافتتاحية، مع أولوية استجابة مخصصة لباقتي الأعمال والمؤسسات.",
  },
  {
    q: "هل يمكن الترقية أو التبديل بين الباقات لاحقاً؟",
    a: "نعم، من داخل شاشة الاشتراك والباقات في النظام يمكنك الترقية أو تغيير دورة الفوترة في أي وقت دون توقف أو فقدان لأي بيانات.",
  },
  {
    q: "هل يدعم النظام التسجيل والدخول بحساب Google؟",
    a: "نعم، يمكنك إنشاء حساب شركتك أو تسجيل الدخول مباشرة بضغطة واحدة باستخدام حساب Google الخاص بك.",
  },
];

/* ============================================================================
 * SECTION 8: 2-COLUMN FAQ (Left: Title + Contact | Right: Accordion)
 * ========================================================================== */
export function FaqSection() {
  const reduced = usePrefersReducedMotion();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="py-24 lg:py-36 bg-[var(--bg-surface)] border-b border-[var(--border)]"
    >
      <div className="max-w-6xl mx-auto px-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* LEFT on desktop (lg:order-2 in RTL), TOP on mobile (order-1): Title + Contact */}
          <Reveal className="order-1 lg:order-2 lg:col-span-5 space-y-6 lg:sticky lg:top-24">
            <div className="space-y-2">
              <span className="block text-[12px] font-semibold text-[var(--brand)]">
                الأسئلة الشائعة
              </span>
              <h2 className="text-[32px] sm:text-[40px] font-bold tracking-tight text-[var(--text-primary)] leading-[1.18]">
                إجابات واضحة قبل ما تبدأ
              </h2>
              <p className="text-[15px] text-[var(--text-secondary)] leading-relaxed">
                كل ما تحتاج معرفته حول العزل السحابي، الفوترة الضريبية، النقل من Excel، وخطط
                الاشتراك.
              </p>
            </div>

            {/* Direct Contact Card */}
            <div className="p-5 bg-[var(--bg-app)] border border-[var(--border)] rounded-[var(--radius-lg)] space-y-4">
              <div className="space-y-1">
                <h3 className="text-[15px] font-bold text-[var(--text-primary)]">
                  عندك سؤال خاص بطبيعة نشاطك؟
                </h3>
                <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                  تواصل معنا مباشرة لمساعدتك في تهيئة دليل الحسابات أو نقل بياناتك من الشيتات.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5">
                <a
                  href="https://wa.me/201000000000"
                  target="_blank"
                  rel="noreferrer"
                  className="h-10 px-4 rounded-[var(--radius-md)] bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <WhatsappLogo size={17} weight="regular" />
                  <span>تواصل عبر واتساب</span>
                </a>

                <a
                  href="mailto:support@mokhalasa.com"
                  className="h-10 px-4 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <EnvelopeSimple size={17} weight="regular" />
                  <BdiCode>support@mokhalasa.com</BdiCode>
                </a>
              </div>
            </div>
          </Reveal>

          {/* RIGHT on desktop (lg:order-1 in RTL), BELOW on mobile (order-2): Accordion */}
          <Reveal delayMs={80} className="order-2 lg:order-1 lg:col-span-7">
            <div className="border border-[var(--border)] rounded-[var(--radius-lg)] divide-y divide-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={idx}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-start cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors duration-[160ms]"
                    >
                      <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                        {item.q}
                      </span>
                      <CaretDown
                        size={16}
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
                        <div className="px-5 pb-4 text-[13px] text-[var(--text-secondary)] leading-relaxed">
                          {item.a}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ============================================================================
 * SECTION 9: FULL-WIDTH DEEP NAVY FINAL CTA BAND + ANIMATED LEDGER LINES
 * ========================================================================== */
const LEDGER_BG_LINES = [
  "M 0 48 L 1200 48",
  "M 0 112 L 1200 112",
  "M 0 176 L 1200 176",
  "M 0 240 L 1200 240",
  "M 0 304 L 1200 304",
  "M 220 0 L 220 360",
  "M 460 0 L 460 360",
  "M 740 0 L 740 360",
  "M 980 0 L 980 360",
];

export function FinalCtaBand() {
  const { ref, inView } = useInViewOnce<HTMLElement>(0.2);

  return (
    <section
      ref={ref}
      className="relative overflow-hidden py-24 lg:py-32 bg-[var(--cta-band-bg)] text-[var(--cta-band-text)]"
    >
      {/* Subtle Ledger-Line Pattern (thin 1px lines drawing slowly at 10% opacity) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 360"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-10"
      >
        {LEDGER_BG_LINES.map((d, idx) => (
          <DrawPath
            key={idx}
            d={d}
            active={inView}
            stroke="currentColor"
            strokeWidth={1}
            durationMs={1400}
            delayMs={idx * 90}
          />
        ))}
      </svg>

      <div className="relative z-10 max-w-4xl mx-auto px-5 text-center space-y-6">
        <Reveal className="space-y-3">
          <span className="inline-block text-[12px] font-semibold text-[var(--cta-band-muted)]">
            تجربة مجانية 14 يوماً · تأسيس تلقائي في أقل من 30 ثانية
          </span>
          <h2 className="text-[34px] sm:text-[44px] font-bold tracking-tight leading-[1.18] text-[var(--cta-band-text)]">
            ابدأ تقفل حساباتك صح من النهارده
          </h2>
          <p className="text-[15px] text-[var(--cta-band-muted)] max-w-2xl mx-auto leading-relaxed">
            أنشئ حساب شركتك الآن واحصل فوراً على قاعدة بيانات معزولة ودليل حسابات ومستودعات جاهزة
            للعمل بدون أي تعقيد.
          </p>
        </Reveal>

        <Reveal delayMs={100} className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/signup?plan=professional&trial=1"
            className="mk-cta-btn h-11 px-6 rounded-[var(--radius-md)] bg-[var(--cta-band-surface)] text-[var(--cta-band-surface-on)] hover:bg-[var(--brand-hover)] font-semibold text-[14px] inline-flex items-center justify-center gap-2 transition-colors"
          >
            <span>إنشاء حساب شركة (تجربة 14 يوم)</span>
            <ArrowLeft size={16} weight="bold" className="mk-cta-arrow" />
          </Link>

          <a
            href="/api/saas/auth/google?mode=signup&plan=professional"
            className="mk-cta-btn h-11 px-5 rounded-[var(--radius-md)] border border-[var(--cta-band-border)] bg-transparent hover:bg-[var(--cta-band-border)]/40 text-[var(--cta-band-text)] font-medium text-[13px] inline-flex items-center justify-center gap-2 transition-colors"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            <span>المتابعة بحساب Google</span>
          </a>
        </Reveal>
      </div>
    </section>
  );
}

/* ============================================================================
 * SECTION 10: 4-COLUMN FOOTER (المنتج / المنظومات / الشركة / تواصل)
 * ========================================================================== */
export function WelcomeFooter() {
  return (
    <footer className="bg-[var(--bg-app)] border-t border-[var(--border)] pt-16 pb-10">
      <div className="max-w-6xl mx-auto px-5 space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pb-10 border-b border-[var(--border)]">
          {/* Brand Logo + One-Line Description */}
          <div className="lg:col-span-4 space-y-3">
            <Link href="/welcome" className="inline-block">
              <BrandLogo size="md" />
            </Link>
            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed max-w-sm">
              منصة سحابية متكاملة للمحاسبة وإدارة المخزون والمستودعات بقاعدة بيانات معزولة لكل شركة.
            </p>
          </div>

          {/* 4 Navigation Columns */}
          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-8 text-[13px]">
            {/* Col 1: المنتج */}
            <div className="space-y-3">
              <h3 className="text-[12px] font-bold text-[var(--text-primary)]">المنتج</h3>
              <ul className="space-y-2 text-[var(--text-secondary)]">
                <li>
                  <a href="#before-after" className="mk-nav-link hover:text-[var(--text-primary)]">
                    من Excel للنظام
                  </a>
                </li>
                <li>
                  <a href="#interactive-demo" className="mk-nav-link hover:text-[var(--text-primary)]">
                    جرّب القيد بنفسك
                  </a>
                </li>
                <li>
                  <a href="#workflow" className="mk-nav-link hover:text-[var(--text-primary)]">
                    كيف يعمل
                  </a>
                </li>
                <li>
                  <a href="#pricing" className="mk-nav-link hover:text-[var(--text-primary)]">
                    الباقات والأسعار
                  </a>
                </li>
              </ul>
            </div>

            {/* Col 2: المنظومات */}
            <div className="space-y-3">
              <h3 className="text-[12px] font-bold text-[var(--text-primary)]">المنظومات</h3>
              <ul className="space-y-2 text-[var(--text-secondary)]">
                <li>
                  <a href="#modules" className="mk-nav-link hover:text-[var(--text-primary)]">
                    الأستاذ العام
                  </a>
                </li>
                <li>
                  <a href="#modules" className="mk-nav-link hover:text-[var(--text-primary)]">
                    نقطة البيع POS
                  </a>
                </li>
                <li>
                  <a href="#modules" className="mk-nav-link hover:text-[var(--text-primary)]">
                    المخزون والمستودعات
                  </a>
                </li>
                <li>
                  <a href="#modules" className="mk-nav-link hover:text-[var(--text-primary)]">
                    الشيكات والبنوك
                  </a>
                </li>
                <li>
                  <a href="#modules" className="mk-nav-link hover:text-[var(--text-primary)]">
                    الفوترة الضريبية
                  </a>
                </li>
              </ul>
            </div>

            {/* Col 3: الشركة */}
            <div className="space-y-3">
              <h3 className="text-[12px] font-bold text-[var(--text-primary)]">الشركة</h3>
              <ul className="space-y-2 text-[var(--text-secondary)]">
                <li>
                  <a href="#security" className="mk-nav-link hover:text-[var(--text-primary)]">
                    الأمان وعزل البيانات
                  </a>
                </li>
                <li>
                  <a href="#faq" className="mk-nav-link hover:text-[var(--text-primary)]">
                    الأسئلة الشائعة
                  </a>
                </li>
                <li>
                  <Link href="/signup?plan=professional&trial=1" className="mk-nav-link hover:text-[var(--text-primary)]">
                    إنشاء حساب شركة
                  </Link>
                </li>
                <li>
                  <Link href="/login" className="mk-nav-link hover:text-[var(--text-primary)]">
                    تسجيل الدخول
                  </Link>
                </li>
              </ul>
            </div>

            {/* Col 4: تواصل */}
            <div className="space-y-3">
              <h3 className="text-[12px] font-bold text-[var(--text-primary)]">تواصل</h3>
              <ul className="space-y-2 text-[var(--text-secondary)]">
                <li>
                  <a
                    href="mailto:support@mokhalasa.com"
                    className="mk-nav-link hover:text-[var(--text-primary)] inline-flex items-center gap-1.5"
                  >
                    <EnvelopeSimple size={14} weight="regular" />
                    <BdiCode>support@mokhalasa.com</BdiCode>
                  </a>
                </li>
                <li>
                  <a
                    href="https://wa.me/201000000000"
                    target="_blank"
                    rel="noreferrer"
                    className="mk-nav-link hover:text-[var(--text-primary)] inline-flex items-center gap-1.5"
                  >
                    <WhatsappLogo size={14} weight="regular" />
                    <span>واتساب الدعم والمبيعات</span>
                  </a>
                </li>
                <li className="text-[12px] text-[var(--text-muted)] pt-1">
                  الأحد – الخميس · <BdiCode>09:00–18:00</BdiCode>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-[12px] text-[var(--text-secondary)]">
          <span>
            © <BdiCode>2026</BdiCode> مخالصة (<BdiCode>Mokhalasa ERP</BdiCode>). جميع الحقوق محفوظة.
          </span>
          <div className="flex items-center gap-4">
            <a href="#security" className="hover:text-[var(--text-primary)] transition-colors">
              عزل البيانات والأمان
            </a>
            <Link href="/signup" className="hover:text-[var(--text-primary)] transition-colors">
              ابدأ التجربة 14 يوم
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
