"use client";

import React from "react";
import Link from "next/link";
import { MotionConfig } from "framer-motion";
import { MarketingNavbar } from "@/components/marketing/MarketingNavbar";
import { MarketingPricingTeaser } from "@/components/marketing/MarketingPricingTeaser";
import { MarketingFinalCta } from "@/components/marketing/MarketingFinalCta";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingWhatsAppFloat } from "@/components/marketing/MarketingWhatsAppFloat";
import { Reveal } from "@/components/marketing/motion/Reveal";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  Check,
  Minus,
  CheckCircle,
} from "@phosphor-icons/react";
import "@/styles/welcome-motion.css";

interface MatrixRow {
  label: string;
  free: string | boolean;
  pro: string | boolean;
  enterprise: string | boolean;
}

interface MatrixGroup {
  title: string;
  rows: MatrixRow[];
}

const FEATURE_MATRIX: MatrixGroup[] = [
  {
    title: "الحدود والسعة",
    rows: [
      { label: "عدد المستخدمين", free: "2", pro: "15", enterprise: "100" },
      { label: "عدد الفروع", free: "1", pro: "5", enterprise: "25" },
      { label: "عدد المخازن والمستودعات", free: "1", pro: "10", enterprise: "50" },
      { label: "الفواتير الشهرية (بيع وشراء)", free: "150", pro: "15,000", enterprise: "100,000" },
      { label: "مساحة التخزين السحابية", free: "512 MB", pro: "10 GB", enterprise: "50 GB" },
    ],
  },
  {
    title: "المبيعات والمخزون والكاشير",
    rows: [
      { label: "فواتير المبيعات والمشتريات وعروض الأسعار", free: true, pro: true, enterprise: true },
      { label: "طباعة فواتير A4 مع رمز QR وضريبة القيمة المضافة 14%", free: true, pro: true, enterprise: true },
      { label: "شاشة الكاشير السريعة (POS) والباركود وإيصالات 80mm", free: false, pro: true, enterprise: true },
      { label: "كارت الصنف التفصيلي وتنبيهات حد الطلب", free: true, pro: true, enterprise: true },
      { label: "الاستيراد والتصدير لملفات Excel", free: true, pro: true, enterprise: true },
    ],
  },
  {
    title: "الخزنة والبنوك والحسابات الختامية",
    rows: [
      { label: "دليل الحسابات والقيود اليومية المزدوجة الآلية", free: true, pro: true, enterprise: true },
      { label: "الخزينة النقدية وكشوف حساب العملاء والموردين", free: true, pro: true, enterprise: true },
      { label: "الشيكات والبنوك وكشف حساب كل بنك", free: false, pro: true, enterprise: true },
      { label: "مراكز التكلفة وتوزيع المصروفات", free: false, pro: true, enterprise: true },
      { label: "الأصول الثابتة وجدول الإهلاك الآلي", free: false, pro: false, enterprise: true },
      { label: "قائمة الدخل وميزان المراجعة والميزانية العمومية", free: true, pro: true, enterprise: true },
    ],
  },
  {
    title: "الأمان والصلاحيات والدعم الفني",
    rows: [
      { label: "قاعدة بيانات سحابية معزولة تماماً لشركتك", free: true, pro: true, enterprise: true },
      { label: "صلاحيات الموظفين لكل شاشة وسجل التدقيق", free: "أساسي", pro: "متقدم", enterprise: "متقدم + أولوية" },
      { label: "دعم فني مصري بالعربي عبر واتساب", free: true, pro: true, enterprise: true },
      { label: "مساعدة مخصصة في النقل من Excel وتدريب الفريق", free: false, pro: true, enterprise: true },
    ],
  },
];

const BILLING_NOTES = [
  {
    q: "هل فيه أي التزام أو بطاقة دفع وقت التجربة؟",
    a: "لأ. التجربة 14 يوم مجانية بالكامل من غير أي بطاقة، وتقدر تكمل بعدها على الباقة المجانية أو تشترك في الباقة المناسبة.",
  },
  {
    q: "إيه الفرق بين الدفع الشهري والسنوي؟",
    a: "في الاشتراك السنوي بتدفع 10 شهور بس وبتاخد شهرين هدية (توفير ~17%) مع ثبات السعر طول السنة.",
  },
  {
    q: "أقدر أرقّي الباقة لو فتحت فرع جديد؟",
    a: "أيوه، الترقية فورية من جوه النظام وكل فواتيرك وأرصدتك ومخازنك بتفضل زي ما هي بدون أي توقف.",
  },
];

function MatrixCell({
  value,
  highlight = false,
}: {
  value: string | boolean;
  highlight?: boolean;
}) {
  if (typeof value === "boolean") {
    return value ? (
      <span className="inline-flex items-center justify-center">
        <Check
          size={18}
          weight="bold"
          className={highlight ? "text-[var(--brand)]" : "text-[var(--positive)]"}
        />
      </span>
    ) : (
      <span className="inline-flex items-center justify-center text-[var(--text-muted)]">
        <Minus size={15} weight="bold" />
      </span>
    );
  }
  return (
    <span
      className={cn(
        "text-[13px] font-semibold tabular-nums",
        highlight ? "text-[var(--brand)]" : "text-[var(--text-primary)]"
      )}
    >
      <BdiCode>{value}</BdiCode>
    </span>
  );
}

export default function FullPricingPage() {
  return (
    <MotionConfig reducedMotion="user">
      <div
        dir="rtl"
        className="min-h-screen bg-[var(--bg-surface)] text-[var(--text-primary)]"
      >
        <MarketingNavbar />

        {/* Breadcrumb Header */}
        <div className="bg-[var(--bg-app)] pt-8">
          <div className="max-w-7xl mx-auto px-5 sm:px-8">
            <Link
              href="/welcome"
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-secondary)] hover:text-[var(--brand)] transition-colors"
            >
              <ArrowRight size={15} weight="bold" />
              <span>العودة للرئيسية</span>
            </Link>
          </div>
        </div>

        <main>
          {/* Full 3-Card Pricing Section (compact=false hides the redundant "compare" button) */}
          <MarketingPricingTeaser compact={false} />

          {/* Complete Feature Comparison Table */}
          <section className="w-full bg-[var(--bg-surface)] py-20 lg:py-24 border-t border-[var(--border)]">
            <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-10">
              <Reveal className="max-w-2xl space-y-2.5">
                <span className="inline-block text-[13px] font-semibold text-[var(--brand)]">
                  مقارنة تفصيلية
                </span>
                <h2 className="text-[28px] sm:text-[36px] font-bold text-[var(--text-primary)] leading-[1.2] tracking-tight">
                  قارن كل المزايا بين الباقات
                </h2>
                <p className="text-[15px] text-[var(--text-secondary)]">
                  كل التفاصيل واضحة قدامك عشان تختار الباقة اللي تناسب حجم محلك أو شركتك.
                </p>
              </Reveal>

              <Reveal delayMs={70}>
                <div className="overflow-x-auto rounded-[16px] border border-[var(--border)] bg-[var(--bg-surface)]">
                  <table className="w-full min-w-[680px] text-start border-collapse">
                    <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border)]">
                      <tr>
                        <th className="py-4 px-5 text-start text-[13.5px] font-bold text-[var(--text-primary)] w-[46%]">
                          الميزة
                        </th>
                        <th className="py-4 px-4 text-center text-[13.5px] font-bold text-[var(--text-primary)] w-[18%]">
                          المجانية
                        </th>
                        <th className="py-4 px-4 text-center text-[13.5px] font-bold text-[var(--brand)] bg-[var(--brand-subtle)] w-[18%]">
                          الأعمال (الأكثر اختياراً)
                        </th>
                        <th className="py-4 px-4 text-center text-[13.5px] font-bold text-[var(--text-primary)] w-[18%]">
                          المؤسسات
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-[var(--border)]">
                      {FEATURE_MATRIX.map((group) => (
                        <React.Fragment key={group.title}>
                          <tr className="bg-[var(--bg-app)]">
                            <td
                              colSpan={4}
                              className="py-3 px-5 text-[12.5px] font-bold text-[var(--text-secondary)]"
                            >
                              {group.title}
                            </td>
                          </tr>
                          {group.rows.map((row) => (
                            <tr
                              key={row.label}
                              className="hover:bg-[var(--bg-subtle)] transition-colors"
                            >
                              <td className="py-3.5 px-5 text-[14px] font-medium text-[var(--text-primary)]">
                                {row.label}
                              </td>
                              <td className="py-3.5 px-4 text-center">
                                <MatrixCell value={row.free} />
                              </td>
                              <td className="py-3.5 px-4 text-center bg-[var(--brand-subtle)]/45">
                                <MatrixCell value={row.pro} highlight />
                              </td>
                              <td className="py-3.5 px-4 text-center">
                                <MatrixCell value={row.enterprise} />
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Reveal>

              {/* Quick Billing Clarifications */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-4">
                {BILLING_NOTES.map((note, idx) => (
                  <Reveal key={note.q} delayMs={idx * 60}>
                    <div className="h-full rounded-[14px] bg-[var(--bg-app)] border border-[var(--border)] p-5 space-y-2">
                      <div className="flex items-start gap-2">
                        <CheckCircle
                          size={18}
                          weight="duotone"
                          className="text-[var(--brand)] shrink-0 mt-0.5"
                        />
                        <h3 className="text-[14.5px] font-bold text-[var(--text-primary)]">
                          {note.q}
                        </h3>
                      </div>
                      <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed">
                        {note.a}
                      </p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </section>

          <MarketingFinalCta />
        </main>

        <MarketingFooter />
        <MarketingWhatsAppFloat customMessage="أهلاً، عايز أستفسر عن باقات وأسعار مخالصة" />
      </div>
    </MotionConfig>
  );
}
