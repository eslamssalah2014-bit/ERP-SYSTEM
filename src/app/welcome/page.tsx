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
import "@/styles/welcome-motion.css";

/**
 * Mokhalasa Marketing Homepage (/welcome)
 * Phase 1: Sticky Navbar, Full-Width Photo Hero, and "اعرف مكان كل جنيه" Zig-Zag Benefits.
 * Phase 2: Product Hub, "مظبوط على نشاطك" Industries Navy Band, "تبدأ في 3 خطوات", and Demo Teaser Band.
 * Phase 3: Support/Testimonials, Pricing Teaser, FAQ, Final CTA, Footer & Floating WhatsApp (pending approval).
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
        </main>
      </div>
    </MotionConfig>
  );
}
