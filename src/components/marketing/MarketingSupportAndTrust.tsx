"use client";

import React from "react";
import { Reveal } from "@/components/marketing/motion/Reveal";
import { MARKETING_CONFIG, getWhatsAppUrl } from "@/lib/marketing-config";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import {
  WhatsappLogo,
  FileArrowUp,
  VideoCamera,
  Headset,
  Clock,
  Quotes,
} from "@phosphor-icons/react";

export interface MarketingTestimonialItem {
  id: string;
  quote: string;
  authorName: string;
  businessName: string;
  city: string;
}

/**
 * Populate ONLY with real verified customer testimonials,
 * then set MARKETING_CONFIG.showTestimonials = true in src/lib/marketing-config.ts.
 */
const REAL_TESTIMONIALS: MarketingTestimonialItem[] = [];

const SUPPORT_PILLARS = [
  {
    id: "whatsapp",
    title: "رد مباشر على واتساب",
    description:
      "وقفت في فاتورة أو جرد أو إعداد حساب؟ ابعتلنا على واتساب وهيرد عليك حد من فريقنا المصري خطوة بخطوة — مش رد آلي.",
    icon: WhatsappLogo,
  },
  {
    id: "migration",
    title: "نساعدك تنقل شيتاتك من Excel",
    description:
      "مش هتبدأ من الصفر. بنساعدك تجهّز ملفات الأصناف والعملاء والموردين والأرصدة الافتتاحية وتدخلها بسهولة ومن غير أخطاء.",
    icon: FileArrowUp,
  },
  {
    id: "onboarding",
    title: "جلسة تدريب عملية لفريقك",
    description:
      "شرح واضح ومبسط للكاشير وأمين المخزن والمحاسب عشان الكل يشتغل على النظام بثقة وسرعة من أول أسبوع.",
    icon: VideoCamera,
  },
];

export function MarketingSupportAndTrust() {
  const showTestimonials =
    MARKETING_CONFIG.showTestimonials && REAL_TESTIMONIALS.length > 0;

  return (
    <section
      id="support"
      className="w-full bg-[var(--bg-surface)] py-20 lg:py-24 border-t border-[var(--border)]"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-16">
        {/* Flag-Gated Testimonials (strictly hidden until real quotes are supplied) */}
        {showTestimonials && (
          <div className="space-y-10">
            <Reveal className="max-w-2xl mx-auto text-center space-y-3">
              <span className="inline-block text-[13px] font-semibold text-[var(--brand)]">
                آراء عملائنا
              </span>
              <h2 className="text-[32px] sm:text-[40px] font-bold text-[var(--text-primary)] leading-[1.2] tracking-tight">
                أصحاب شغل بيستخدموا مخالصة كل يوم
              </h2>
            </Reveal>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {REAL_TESTIMONIALS.map((item, idx) => (
                <Reveal key={item.id} delayMs={idx * 70}>
                  <figure className="h-full bg-[var(--bg-app)] border border-[var(--border)] rounded-[16px] p-6 flex flex-col justify-between gap-5">
                    <div className="space-y-3">
                      <Quotes
                        size={26}
                        weight="duotone"
                        className="text-[var(--brand)]"
                      />
                      <blockquote className="text-[15px] text-[var(--text-primary)] leading-relaxed">
                        «{item.quote}»
                      </blockquote>
                    </div>
                    <figcaption className="pt-4 border-t border-[var(--border)]">
                      <div className="text-[14px] font-bold text-[var(--text-primary)]">
                        {item.authorName}
                      </div>
                      <div className="text-[12.5px] text-[var(--text-secondary)]">
                        {item.businessName} · {item.city}
                      </div>
                    </figcaption>
                  </figure>
                </Reveal>
              ))}
            </div>
          </div>
        )}

        {/* Active Section: Real Egyptian Support */}
        <div className="space-y-12">
          <Reveal className="max-w-2xl mx-auto text-center space-y-3">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--brand)]">
              <Headset size={17} weight="duotone" />
              <span>دعم فني محلي</span>
            </span>
            <h2 className="text-[32px] sm:text-[40px] font-bold text-[var(--text-primary)] leading-[1.2] tracking-tight">
              دعم مصري حقيقي معاك من أول يوم
            </h2>
            <p className="text-[16px] text-[var(--text-secondary)] leading-relaxed">
              عشان عارفين إن وقت المحل والمخزن مفيهوش تعطيل — فريقنا معاك بالعربي في الإعداد، النقل من إكسيل، وأي سؤال يومي.
            </p>
          </Reveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {SUPPORT_PILLARS.map((pillar, idx) => {
              const Icon = pillar.icon;
              return (
                <Reveal key={pillar.id} delayMs={idx * 70}>
                  <div className="h-full bg-[var(--bg-app)] border border-[var(--border)] rounded-[16px] p-6 flex flex-col gap-4 hover:border-[var(--border-strong)] transition-colors duration-[180ms]">
                    <div className="w-14 h-14 rounded-[14px] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] flex items-center justify-center text-[var(--brand)] shrink-0">
                      <Icon size={28} weight="duotone" />
                    </div>
                    <div className="space-y-2">
                      <h3 className="text-[18px] font-bold text-[var(--text-primary)] leading-snug">
                        {pillar.title}
                      </h3>
                      <p className="text-[14.5px] text-[var(--text-secondary)] leading-relaxed">
                        {pillar.description}
                      </p>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>

          {/* Direct Support Contact Strip */}
          <Reveal delayMs={180}>
            <div className="rounded-[16px] bg-[var(--bg-subtle)] border border-[var(--border)] px-6 py-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-[15px] font-bold text-[var(--text-primary)]">
                  <span>عايز تسأل عن نشاطك أو تطلب عرض سريع؟</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={15} weight="duotone" className="text-[var(--brand)]" />
                    <span>{MARKETING_CONFIG.supportHoursAr}</span>
                  </span>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span>
                    واتساب وهاتف: <BdiCode>{MARKETING_CONFIG.supportPhoneDisplay}</BdiCode>
                  </span>
                </div>
              </div>

              <a
                href={getWhatsAppUrl("أهلاً، عايز أتواصل مع الدعم الفني لمخالصة بخصوص نشاطي")}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-[10px] bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-[14px] font-semibold transition-colors shrink-0 focus:outline-none focus-visible:shadow-[var(--focus-ring)]"
              >
                <WhatsappLogo size={19} weight="duotone" />
                <span>كلّمنا على واتساب</span>
              </a>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
