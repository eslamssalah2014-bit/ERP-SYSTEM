"use client";

import React from "react";
import Link from "next/link";
import { Reveal } from "@/components/marketing/motion/Reveal";
import { Button } from "@/components/ui/primitives/Button";
import { getWhatsAppUrl } from "@/lib/marketing-config";
import {
  ArrowLeft,
  PlayCircle,
  CheckCircle,
  WhatsappLogo,
} from "@phosphor-icons/react";

export function MarketingFinalCta() {
  return (
    <section
      aria-label="ابدأ مجاناً مع مخالصة"
      className="relative w-full overflow-hidden border-t border-[var(--ink-border)] bg-[var(--mkt-navy)] text-[var(--cta-band-text)]"
    >
      {/* Real Commercial Photography Background */}
      <img
        src="/marketing/benefit-warehouse-stock.webp"
        alt="صاحب نشاط يراجع المخزون والمبيعات على التابلت"
        width={1600}
        height={1067}
        loading="lazy"
        decoding="async"
        className="absolute inset-0 w-full h-full object-cover"
      />

      {/* Flat Deep Navy Overlay — zero gradients, zero blur */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[var(--mkt-overlay)]"
      />

      <div className="relative z-10 max-w-5xl mx-auto px-5 sm:px-8 py-20 lg:py-28 text-center">
        <Reveal className="space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--ink-surface)] border border-[var(--ink-border)] text-[12.5px] font-semibold text-[var(--cta-band-text)]">
            <CheckCircle size={16} weight="duotone" className="text-[var(--ink-accent)]" />
            <span>تجربة مجانية 14 يوم · بدون بطاقة دفع</span>
          </div>

          <h2 className="text-[32px] sm:text-[44px] font-bold text-[var(--cta-band-text)] leading-[1.18] tracking-tight max-w-3xl mx-auto">
            جاهز ترتّب شغلك وتعرف مكسبك يوم بيوم؟
          </h2>

          <p className="text-[16.5px] sm:text-[18px] text-[var(--cta-band-muted)] leading-relaxed max-w-2xl mx-auto">
            سجّل نشاطك في أقل من دقيقة، وارفع أصنافك أو ابدأ بيع فوراً — وفريقنا معاك على واتساب لو احتجت أي مساعدة.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
            <Link href="/signup">
              <Button
                variant="primary"
                size="md"
                className="h-12 px-7 text-[15px] font-bold mk-cta-btn"
              >
                <span>ابدأ مجاناً 14 يوم</span>
                <ArrowLeft size={17} weight="bold" className="mk-cta-arrow" />
              </Button>
            </Link>

            <Link
              href="/demo"
              className="h-12 px-6 rounded-[10px] bg-[var(--ink-surface)] hover:bg-[var(--ink-bg)] border border-[var(--ink-border)] text-[var(--cta-band-text)] text-[14.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors focus:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <PlayCircle size={19} weight="duotone" className="text-[var(--ink-accent)]" />
              <span>جرّب النظام لايف</span>
            </Link>

            <a
              href={getWhatsAppUrl("أهلاً، عايز أبدأ تجربة مخالصة لنشاطي")}
              target="_blank"
              rel="noopener noreferrer"
              className="h-12 px-5 rounded-[10px] border border-[var(--ink-border)] hover:border-[var(--cta-band-text)] text-[var(--cta-band-text)] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <WhatsappLogo size={18} weight="duotone" />
              <span>تواصل واتساب</span>
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
