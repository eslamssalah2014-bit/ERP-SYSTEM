"use client";

import React from "react";
import { getWhatsAppUrl } from "@/lib/marketing-config";
import { cn } from "@/lib/utils";
import { WhatsappLogo } from "@phosphor-icons/react";

interface MarketingWhatsAppFloatProps {
  /** Lift button higher on pages that also show a bottom sticky bar (e.g. /demo) */
  elevated?: boolean;
  customMessage?: string;
}

export function MarketingWhatsAppFloat({
  elevated = false,
  customMessage,
}: MarketingWhatsAppFloatProps) {
  return (
    <a
      href={getWhatsAppUrl(customMessage)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="تواصل معنا على واتساب للمساعدة"
      className={cn(
        "fixed start-5 z-50 inline-flex items-center gap-2.5 h-12 px-4 rounded-full bg-[var(--mkt-navy)] text-[var(--cta-band-text)] border border-[var(--ink-border)] shadow-[var(--shadow-mkt)] hover:bg-[var(--brand)] hover:border-[var(--brand)] hover:-translate-y-0.5 transition-all duration-[180ms] focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
        elevated ? "bottom-24 sm:bottom-20" : "bottom-5"
      )}
    >
      <WhatsappLogo size={22} weight="duotone" className="shrink-0" />
      <span className="hidden sm:inline text-[13.5px] font-semibold">
        محتاج مساعدة؟
      </span>
    </a>
  );
}
