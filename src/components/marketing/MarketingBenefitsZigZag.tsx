"use client";

import React from "react";
import Link from "next/link";
import { Reveal } from "@/components/marketing/motion/Reveal";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { cn } from "@/lib/utils";
import {
  Storefront,
  Package,
  Wallet,
  ChartLineUp,
  CheckCircle,
  ArrowLeft,
  Receipt,
  WarningCircle,
  Bank,
  FileText,
} from "@phosphor-icons/react";

interface BenefitRow {
  id: string;
  eyebrow: string;
  headline: string;
  description: string;
  bullets: string[];
  linkHref: string;
  icon: React.ElementType;
  photoSrc: string;
  photoAlt: string;
  photoPosition?: string;
  surface: "white" | "tint";
  photoOnEnd: boolean;
  floatingCard: React.ReactNode;
}

export function MarketingBenefitsZigZag() {
  const rows: BenefitRow[] = [
    {
      id: "benefit-sales",
      eyebrow: "المبيعات والكاشير",
      headline: "بيع أسرع وفاتورتك تطلع في ثانية",
      description:
        "سواء بتبيع من شاشة كاشير بالباركود أو بتطلع فواتير جملة وعروض أسعار، كله بيخلص في خطوتين من غير طابور.",
      bullets: [
        "شاشة كاشير سريعة شغالة بالباركود على الكمبيوتر أو التابلت.",
        "فواتير بيع، عروض أسعار، ومرتجعات من غير ما تضيع وقتك في الكتابة.",
        "تحصيل كاش أو فيزا أو آجل وحساب العميل يتحدث لوحده فوراً.",
      ],
      linkHref: "/demo?tab=sales",
      icon: Storefront,
      photoSrc: "/marketing/benefit-pos-sales.webp",
      photoAlt: "صاحب محل يستخدم شاشة الكاشير ونقطة البيع لخدمة العملاء بسرعة",
      surface: "white",
      photoOnEnd: true,
      floatingCard: (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[14px] shadow-[var(--shadow-mkt)] p-4 w-[280px] sm:w-[310px] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-primary)]">
              <Receipt size={18} weight="duotone" className="text-[var(--brand)]" />
              <span>
                فاتورة <BdiCode>INV-0148</BdiCode>
              </span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[var(--positive-subtle)] text-[var(--positive)] text-[11px] font-semibold">
              اتدفعت كاش
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 pt-1 border-t border-[var(--border)]">
            <span className="text-[12px] text-[var(--text-secondary)]">سوبر ماركت سفير</span>
            <BdiCode className="text-[16px] font-bold text-[var(--positive)]">+4,115 ج.م</BdiCode>
          </div>
        </div>
      ),
    },
    {
      id: "benefit-stock",
      eyebrow: "المخزون والمستودعات",
      headline: "اعرف إيه اللي خلص قبل ما الزبون يسأل",
      description:
        "مفيش مفاجآت في الجرد ولا بضاعة بتخلص من غير ما تاخد بالك. كل قطعة داخلة أو طالعة متسجلة قدامك لحظة بلحظة.",
      bullets: [
        "كل بيعة أو فاتورة مشتريات تعدّل رصيد المخزن أوتوماتيك في نفس اللحظة.",
        "تنبيه فوري بالأصناف اللي وصلت لحد الطلب عشان تلحق تطلبها بدري.",
        "كارت صنف كامل وتوزيع أرصدة لو عندك أكتر من مخزن أو فرع.",
      ],
      linkHref: "/demo?tab=inventory",
      icon: Package,
      photoSrc: "/marketing/benefit-warehouse-stock.webp",
      photoAlt: "مسؤول مخزن يراجع رصيد البضاعة والأصناف على التابلت وسط الأرفف",
      photoPosition: "object-top",
      surface: "tint",
      photoOnEnd: false,
      floatingCard: (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[14px] shadow-[var(--shadow-mkt)] p-4 w-[280px] sm:w-[310px] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--warning)]">
              <WarningCircle size={17} weight="duotone" />
              <span>تنبيه حد الطلب</span>
            </span>
            <BdiCode className="text-[12px] font-semibold text-[var(--text-primary)]">
              3 من 10
            </BdiCode>
          </div>
          <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
            عسل نحل زهرة البرسيم 500 جم
          </div>
          <div className="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
            <div className="h-full w-[30%] rounded-full bg-[var(--warning)]" />
          </div>
        </div>
      ),
    },
    {
      id: "benefit-money",
      eyebrow: "الفلوس والخزنة والبنوك",
      headline: "خزنة وبنوك وشيكات، كله واضح قدامك",
      description:
        "مش هتلف بين كشاكيل وواتساب عشان تعرف في الخزنة كام أو مين عليه فلوس. السيولة والشيكات وكشوف الحسابات في شاشة واحدة.",
      bullets: [
        "اعرف رصيد الخزنة وكل حساب بنكي دلوقتي من غير ما تستنى آخر الشهر.",
        "متابعة شيكات العملاء والموردين (أوراق قبض ودفع) ومواعيد استحقاقها.",
        "كشف حساب فوري لأي عميل أو مورد يوضحلك ليك كام وعليك كام بالملّي.",
      ],
      linkHref: "/demo?tab=ledger",
      icon: Wallet,
      photoSrc: "/marketing/benefit-cash-money.webp",
      photoAlt: "تحصيل مدفوعات ومتابعة الخزينة والحسابات البنكية للمشروع",
      surface: "white",
      photoOnEnd: true,
      floatingCard: (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[14px] shadow-[var(--shadow-mkt)] p-4 w-[280px] sm:w-[310px] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
              <Bank size={17} weight="duotone" className="text-[var(--brand)]" />
              <span>النقدية بالخزينة والبنوك</span>
            </span>
            <span className="text-[11px] font-semibold text-[var(--brand)]">الآن</span>
          </div>
          <div className="text-[20px] font-bold text-[var(--text-primary)] leading-tight">
            <BdiCode>184,650 ج.م</BdiCode>
          </div>
          <div className="pt-1.5 border-t border-[var(--border)] flex items-center justify-between text-[11.5px] text-[var(--text-secondary)]">
            <span>شيكات تستحق الأسبوع ده</span>
            <BdiCode className="font-semibold text-[var(--text-primary)]">3 شيكات</BdiCode>
          </div>
        </div>
      ),
    },
    {
      id: "benefit-reports",
      eyebrow: "الضرايب والتقارير",
      headline: "ضريبتك محسوبة وتقاريرك جاهزة",
      description:
        "أنت بتشتغل وتبيع، ومخالصة بيحسبلك الضريبة والمكسب ويجهزلك كل التقارير المالية والضريبية في الخلفية من غير أي مجهود زيادة.",
      bullets: [
        "ضريبة القيمة المضافة بتتحسب أوتوماتيك وتقرير الضريبة جاهز في أي وقت.",
        "تقارير مبيعات ومشتريات بالأصناف والمجموعات عشان تعرف إيه اللي بيكسبك أكتر.",
        "قائمة دخل وميزان مراجعة وتصدير مباشر لشيت Excel بضغطة واحدة.",
      ],
      linkHref: "/demo?tab=reports",
      icon: ChartLineUp,
      photoSrc: "/marketing/benefit-reports-tax.webp",
      photoAlt: "تقارير مالية وحسابات الضرائب والأرباح مرتبة وجاهزة على مكتب العمل",
      surface: "tint",
      photoOnEnd: false,
      floatingCard: (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[14px] shadow-[var(--shadow-mkt)] p-4 w-[280px] sm:w-[310px] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
              <FileText size={17} weight="duotone" className="text-[var(--brand)]" />
              <span>صافي ربح الشهر</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[var(--brand-subtle)] text-[var(--brand)] text-[11px] font-semibold">
              جاهز للتصدير
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <BdiCode className="text-[19px] font-bold text-[var(--text-primary)]">
              68,420 ج.م
            </BdiCode>
            <span className="text-[11.5px] font-semibold text-[var(--positive)]">
              ضريبة القيمة المضافة محسوبة
            </span>
          </div>
        </div>
      ),
    },
  ];

  return (
    <div id="benefits">
      {rows.map((row, idx) => {
        const Icon = row.icon;
        const isTint = row.surface === "tint";

        return (
          <section
            key={row.id}
            id={row.id}
            className={cn(
              "w-full border-t border-[var(--border)]",
              isTint ? "bg-[var(--mkt-tint)]" : "bg-[var(--bg-surface)]",
              idx === 0 ? "pt-20 pb-20 lg:pt-24 lg:pb-24" : "py-16 lg:py-24"
            )}
          >
            <div className="max-w-7xl mx-auto px-5 sm:px-8">
              {/* Main Section Heading above Row 1 */}
              {idx === 0 && (
                <Reveal className="max-w-2xl mb-14 lg:mb-16 space-y-3">
                  <span className="inline-block text-[13px] font-semibold text-[var(--brand)]">
                    ليه أصحاب المحلات والمخازن بيختاروا مخالصة؟
                  </span>
                  <h2 className="text-[32px] sm:text-[40px] font-bold text-[var(--text-primary)] leading-[1.2] tracking-tight">
                    اعرف مكان كل جنيه
                  </h2>
                  <p className="text-[16px] text-[var(--text-secondary)] leading-relaxed">
                    من أول فاتورة بتطلع الصبح لحد ما تقفل الخزنة آخر اليوم — كل تفاصيل شغلك منظمة وواضحة قدامك.
                  </p>
                </Reveal>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
                {/* Text Column */}
                <Reveal
                  delayMs={60}
                  className={cn(
                    "lg:col-span-6 space-y-5",
                    row.photoOnEnd ? "lg:order-1" : "lg:order-2"
                  )}
                >
                  {/* 56px rounded-square icon tile + eyebrow */}
                  <div className="flex items-center gap-3.5">
                    <span className="w-14 h-14 rounded-[14px] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] flex items-center justify-center shrink-0">
                      <Icon
                        size={28}
                        weight="duotone"
                        className="text-[var(--brand)]"
                      />
                    </span>
                    <span className="text-[13.5px] font-semibold text-[var(--brand)]">
                      {row.eyebrow}
                    </span>
                  </div>

                  <h3 className="text-[26px] sm:text-[34px] font-bold text-[var(--text-primary)] leading-[1.24] tracking-tight">
                    {row.headline}
                  </h3>

                  <p className="text-[15.5px] text-[var(--text-secondary)] leading-relaxed">
                    {row.description}
                  </p>

                  {/* 3 short bullets with check icons */}
                  <ul className="space-y-3 pt-1">
                    {row.bullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="flex items-start gap-2.5 text-[14.5px] text-[var(--text-primary)] leading-snug"
                      >
                        <CheckCircle
                          size={20}
                          weight="duotone"
                          className="text-[var(--brand)] shrink-0 mt-0.5"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="pt-2">
                    <Link
                      href={row.linkHref}
                      className="inline-flex items-center gap-1.5 text-[14.5px] font-semibold text-[var(--brand)] hover:underline mk-cta-btn"
                    >
                      <span>اعرف أكتر</span>
                      <ArrowLeft size={15} weight="bold" className="mk-cta-arrow" />
                    </Link>
                  </div>
                </Reveal>

                {/* Photo + Floating HTML UI Card Column */}
                <Reveal
                  delayMs={120}
                  className={cn(
                    "lg:col-span-6",
                    row.photoOnEnd ? "lg:order-2" : "lg:order-1"
                  )}
                >
                  <div className="relative pb-8 sm:pb-10">
                    <div className="relative aspect-[4/3] w-full rounded-[16px] overflow-hidden border border-[var(--border)] bg-[var(--bg-subtle)]">
                      <img
                        src={row.photoSrc}
                        alt={row.photoAlt}
                        width={1100}
                        height={825}
                        loading="lazy"
                        decoding="async"
                        className={cn(
                          "w-full h-full object-cover transition-transform duration-[400ms] ease-out hover:scale-[1.03]",
                          row.photoPosition || "object-center"
                        )}
                      />
                      {/* Subtle flat navy scrim at bottom edge for card separation (zero gradient) */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-[var(--mkt-overlay-soft)]"
                      />
                    </div>

                    {/* Floating HTML UI card anchored neatly on top of the photo */}
                    <div
                      className={cn(
                        "absolute bottom-0 z-10",
                        row.photoOnEnd ? "start-4 sm:start-6" : "end-4 sm:end-6"
                      )}
                    >
                      {row.floatingCard}
                    </div>
                  </div>
                </Reveal>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
