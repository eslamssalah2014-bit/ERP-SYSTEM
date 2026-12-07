"use client";

import React from "react";
import { MotionConfig } from "framer-motion";
import { MarketingNavbar } from "@/components/marketing/MarketingNavbar";
import { MarketingHero } from "@/components/marketing/MarketingHero";
import { MarketingBenefitsZigZag } from "@/components/marketing/MarketingBenefitsZigZag";
import { MarketingProductHub } from "@/components/marketing/MarketingProductHub";
import { MarketingIndustriesSection } from "@/components/marketing/MarketingIndustriesSection";
import { MarketingStepsSection } from "@/components/marketing/MarketingStepsSection";
import { MarketingDemoTeaser } from "@/components/marketing/MarketingDemoTeaser";
import { MarketingSupportAndTrust } from "@/components/marketing/MarketingSupportAndTrust";
import { MarketingPricingTeaser } from "@/components/marketing/MarketingPricingTeaser";
import { MarketingFaqSection } from "@/components/marketing/MarketingFaqSection";
import { MarketingFinalCta } from "@/components/marketing/MarketingFinalCta";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingWhatsAppFloat } from "@/components/marketing/MarketingWhatsAppFloat";
import "@/styles/welcome-motion.css";

/**
 * Mokhalasa Marketing Homepage (/welcome)
 * Phase 1: Sticky Navbar, Full-Width Photo Hero, and "اعرف مكان كل جنيه" Zig-Zag Benefits.
 * Phase 2: Product Hub, "مظبوط على نشاطك" Industries Navy Band, "تبدأ في 3 خطوات", and Demo Teaser Band.
 * Phase 3: Real Egyptian Support (+ flag-gated Testimonials), Pricing Teaser, FAQ, Final Photo CTA, Footer & Floating WhatsApp.
 */
export default function MokhalasaWebsitePage() {
  return (
    <MotionConfig reducedMotion="user">
      <div
        dir="rtl"
        className="min-h-screen bg-[var(--bg-surface)] text-[var(--text-primary)]"
      >
        {/* 1. Sticky Shrinking Marketing Navbar */}
        <MarketingNavbar />

        <main>
          {/* 2. Full-Width Hero with Real Photography, Flat Navy Overlay & Live Floating Cards */}
          <MarketingHero />

          {/* 3. "اعرف مكان كل جنيه" — 4 Zig-Zag Benefit Rows */}
          <MarketingBenefitsZigZag />

          {/* 4. Product Hub — Center Dashboard + 8 Connected Module Tiles */}
          <MarketingProductHub />

          {/* 5. "مظبوط على نشاطك" — 6 Industry Photo Cards on Navy Band */}
          <MarketingIndustriesSection />

          {/* 6. "تبدأ في 3 خطوات" — Onboarding Steps with Animated Connector */}
          <MarketingStepsSection />

          {/* 7. "جرّب قبل ما تسجّل" — Soft Violet Demo Teaser Band */}
          <MarketingDemoTeaser />

          {/* 8. Real Egyptian Support (+ Flag-Gated Testimonials) */}
          <MarketingSupportAndTrust />

          {/* 9. Pricing Teaser — 3 Compact Cards + Monthly/Yearly Toggle + /pricing link */}
          <MarketingPricingTeaser compact />

          {/* 10. "أسئلة أصحاب الشغل قبل ما يبدأوا" — FAQ Accordion */}
          <MarketingFaqSection />

          {/* 11. Final Photo CTA Band with Flat Navy Overlay */}
          <MarketingFinalCta />
        </main>

        {/* 12. 4-Column Marketing Footer */}
        <MarketingFooter />

        {/* Floating WhatsApp / Help Button */}
        <MarketingWhatsAppFloat />
      </div>
    </MotionConfig>
  );
}
