"use client";

import React, { useState } from "react";
import { Reveal } from "@/components/marketing/motion/Reveal";
import { MARKETING_CONFIG, getWhatsAppUrl } from "@/lib/marketing-config";
import { MOTION, usePrefersReducedMotion } from "@/lib/motion";
import {
  CaretDown,
  WhatsappLogo,
  Clock,
  Question,
} from "@phosphor-icons/react";

const OWNER_FAQS = [
  {
    q: "هل التجربة المجانية 14 يوم محتاجة بطاقة دفع أو فيزا؟",
    a: "لأ خالص. بتسجّل باسم شركتك وإيميلك وتشتغل فوراً لمدة 14 يوم على كل المزايا من غير ما تدخل أي بيانات كارت. وبعد الـ 14 يوم تقدر تكمل على الباقة المجانية أو تشترك في الباقة اللي تناسب حجم شغلك.",
  },
  {
    q: "لازم أكون محاسب عشان أقدر أشتغل على مخالصة؟",
    a: "لأ طبعاً. الواجهة مصممة عشان صاحب المحل أو الكاشير أو أمين المخزن يبيع ويجرد ويحصّل بسهولة، والنظام نفسه بيطلع القيود المحاسبية وميزان المراجعة تلقائياً في الخلفية للمحاسب بتاعك.",
  },
  {
    q: "عندي أصناف وعملاء كتير على شيتات Excel — هبدأ من الصفر؟",
    a: "لأ، تقدر ترفع ملفات الأصناف والعملاء والموردين والأرصدة الافتتاحية مباشرة من Excel، وفريق الدعم بتاعنا بيساعدك ترتّب الشيت وتنقله بسلاسة.",
  },
  {
    q: "ينفع أتابع المحل أو المخزن من الموبايل وأنا بره؟",
    a: "أيوه. مخالصة شغال سحابياً من المتصفح على الكمبيوتر، التابلت، والموبايل من غير ما تنزل برامج أو تربط سيرفرات — تقدر تتابع مبيعات اليوم والخزنة والربح من أي مكان.",
  },
  {
    q: "هل بيشتغل مع باركود وطابعة إيصالات الكاشير الحرارية؟",
    a: "أيوه. شاشة الكاشير (POS) بتدعم قارئ الباركود، طباعة إيصالات حرارية 80mm، وفواتير A4 بضغطة واحدة مع رمز QR وحساب ضريبة القيمة المضافة 14% تلقائياً.",
  },
  {
    q: "أقدر أحدد صلاحيات للكاشير وأمين المخزن بحيث مايشوفوش الأرباح؟",
    a: "طبعاً. لكل موظف حساب وصلاحيات محددة على مستوى كل شاشة (عرض، إضافة، تعديل، حذف). يعني الكاشير يبيع بس، أمين المخزن يتابع الكميات بس، وصاحب الشغل أو المحاسب يشوف الأرباح والتقارير، مع سجل مراجعة لكل حركة.",
  },
  {
    q: "بياناتي وحسابات شركتي في أمان ومعزولة عن باقي الشركات؟",
    a: "أيوه، كل شركة بتسجّل على مخالصة بتاخد مساحة قاعدة بيانات معزولة تماماً عن أي شركة تانية، مع تشفير كامل للاتصال ونسخ احتياطي دوري.",
  },
  {
    q: "لو شغلي كبر بعدين، أقدر أزوّد فروع أو أغيّر الباقة؟",
    a: "في أي وقت ومن جوه النظام تقدر ترقّي باقتك أو تبدّل بين الاشتراك الشهري والسنوي من غير ما الشغل يقف ولا ثانية ومن غير ما تفقد أي فاتورة أو بيان قديم.",
  },
];

export function MarketingFaqSection() {
  const reduced = usePrefersReducedMotion();
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="w-full bg-[var(--bg-surface)] py-20 lg:py-24 border-t border-[var(--border)]"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Start Column: Heading + Direct WhatsApp Card */}
          <Reveal className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--brand)]">
                <Question size={17} weight="duotone" />
                <span>الأسئلة الشائعة</span>
              </span>
              <h2 className="text-[32px] sm:text-[38px] font-bold text-[var(--text-primary)] leading-[1.2] tracking-tight">
                أسئلة أصحاب الشغل قبل ما يبدأوا
              </h2>
              <p className="text-[15.5px] text-[var(--text-secondary)] leading-relaxed">
                إجابات واضحة ومباشرة على أكتر الأسئلة اللي بيسألها أصحاب المحلات والمخازن والشركات قبل ما ينقلوا شغلهم على مخالصة.
              </p>
            </div>

            <div className="rounded-[16px] bg-[var(--bg-app)] border border-[var(--border)] p-5 space-y-4">
              <div className="space-y-1.5">
                <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                  لسه عندك سؤال خاص بنشاطك؟
                </h3>
                <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed">
                  ابعتلنا على واتساب وهنرد عليك فوراً ونقولك إزاي تظبّط مخالصة على طريقة شغلك.
                </p>
              </div>

              <a
                href={getWhatsAppUrl("أهلاً، عندي سؤال بخصوص نظام مخالصة قبل ما أبدأ")}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-11 px-4 rounded-[10px] bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <WhatsappLogo size={19} weight="duotone" />
                <span>اسألنا على واتساب</span>
              </a>

              <div className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                <Clock size={14} weight="duotone" />
                <span>{MARKETING_CONFIG.supportHoursAr}</span>
              </div>
            </div>
          </Reveal>

          {/* End Column: Smooth Accordion */}
          <Reveal delayMs={80} className="lg:col-span-7">
            <div className="rounded-[16px] border border-[var(--border)] bg-[var(--bg-surface)] divide-y divide-[var(--border)] overflow-hidden">
              {OWNER_FAQS.map((item, idx) => {
                const isOpen = openIdx === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenIdx(isOpen ? null : idx)}
                      className="w-full px-5 sm:px-6 py-4.5 flex items-center justify-between gap-4 text-start cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors duration-[160ms] focus:outline-none focus-visible:bg-[var(--brand-subtle)]"
                    >
                      <span className="text-[15px] font-bold text-[var(--text-primary)] leading-snug">
                        {item.q}
                      </span>
                      <CaretDown
                        size={18}
                        weight="bold"
                        style={{
                          transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                          transition: reduced
                            ? "none"
                            : `transform ${MOTION.durations.state}ms ${MOTION.easing.state}`,
                        }}
                        className={
                          isOpen
                            ? "text-[var(--brand)] shrink-0"
                            : "text-[var(--text-secondary)] shrink-0"
                        }
                      />
                    </button>

                    <div
                      className="mk-accordion-body"
                      data-open={isOpen ? "true" : "false"}
                    >
                      <div className="mk-accordion-inner">
                        <div className="px-5 sm:px-6 pb-5 text-[14.5px] text-[var(--text-secondary)] leading-relaxed">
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
