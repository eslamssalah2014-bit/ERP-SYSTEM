"use client";

import React from "react";
import Link from "next/link";
import BrandLogo from "@/components/layout/BrandLogo";
import { INDUSTRY_SOLUTIONS } from "@/lib/marketing-solutions";
import { MARKETING_CONFIG, getWhatsAppUrl } from "@/lib/marketing-config";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { WhatsappLogo, Clock } from "@phosphor-icons/react";

const MODULE_LINKS = [
  { label: "المبيعات والكاشير", href: "/welcome#benefit-sales" },
  { label: "المخزون والمستودعات", href: "/welcome#benefit-stock" },
  { label: "الخزنة والبنوك والشيكات", href: "/welcome#benefit-money" },
  { label: "التقارير والضرايب", href: "/welcome#benefit-reports" },
  { label: "جرّب المنظومة لايف", href: "/demo" },
];

const COMPANY_LINKS = [
  { label: "الأسعار والباقات", href: "/pricing" },
  { label: "الأسئلة الشائعة", href: "/welcome#faq" },
  { label: "ابدأ مجاناً 14 يوم", href: "/signup" },
  { label: "تسجيل الدخول", href: "/login" },
];

export function MarketingFooter() {
  return (
    <footer className="w-full bg-[var(--bg-app)] text-[var(--text-primary)] border-t border-[var(--border)]">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 lg:py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8">
          {/* Column 1: Brand & Contact */}
          <div className="lg:col-span-4 space-y-4">
            <Link
              href="/welcome"
              aria-label="مخالصة — الصفحة الرئيسية"
              className="inline-block focus:outline-none focus-visible:shadow-[var(--focus-ring)] rounded-[var(--radius-sm)]"
            >
              <BrandLogo size="md" />
            </Link>

            <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed max-w-sm">
              نظام عربي سحابي لإدارة المبيعات والكاشير، المخزون والمستودعات، الخزنة والبنوك، والحسابات الختامية لأصحاب الأعمال في مصر.
            </p>

            <div className="pt-1 space-y-2 text-[13px] text-[var(--text-secondary)]">
              <a
                href={getWhatsAppUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)] hover:text-[var(--brand)] transition-colors"
              >
                <WhatsappLogo
                  size={18}
                  weight="duotone"
                  className="text-[var(--brand)]"
                />
                <span>
                  واتساب الدعم: <BdiCode>{MARKETING_CONFIG.supportPhoneDisplay}</BdiCode>
                </span>
              </a>
              <div className="flex items-center gap-2 text-[12.5px] text-[var(--text-muted)]">
                <Clock size={15} weight="duotone" />
                <span>{MARKETING_CONFIG.supportHoursAr}</span>
              </div>
            </div>
          </div>

          {/* Column 2: المنظومات */}
          <div className="lg:col-span-3 space-y-3.5">
            <h3 className="text-[14px] font-bold text-[var(--text-primary)]">
              المنظومات
            </h3>
            <ul className="space-y-2.5 text-[13.5px] text-[var(--text-secondary)]">
              {MODULE_LINKS.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="hover:text-[var(--brand)] transition-colors"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: الحلول حسب النشاط */}
          <div className="lg:col-span-3 space-y-3.5">
            <h3 className="text-[14px] font-bold text-[var(--text-primary)]">
              الحلول حسب النشاط
            </h3>
            <ul className="space-y-2.5 text-[13.5px] text-[var(--text-secondary)]">
              {INDUSTRY_SOLUTIONS.map((ind) => (
                <li key={ind.slug}>
                  <Link
                    href={`/solutions/${ind.slug}`}
                    className="hover:text-[var(--brand)] transition-colors"
                  >
                    {ind.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: الشركة والبدء السريع */}
          <div className="lg:col-span-2 space-y-3.5">
            <h3 className="text-[14px] font-bold text-[var(--text-primary)]">
              روابط سريعة
            </h3>
            <ul className="space-y-2.5 text-[13.5px] text-[var(--text-secondary)]">
              {COMPANY_LINKS.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="hover:text-[var(--brand)] transition-colors"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom Copyright Row */}
        <div className="mt-12 pt-6 border-t border-[var(--border)] flex flex-col sm:flex-row items-center justify-between gap-3 text-[12.5px] text-[var(--text-muted)]">
          <p>© {new Date().getFullYear()} مخالصة (Mokhalasa). جميع الحقوق محفوظة.</p>
          <p>مصمم لإدارة المبيعات والمخزون والحسابات في مصر</p>
        </div>
      </div>
    </footer>
  );
}
