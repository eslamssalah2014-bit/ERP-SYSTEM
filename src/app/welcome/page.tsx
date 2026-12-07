"use client";

import React from "react";
import { MotionConfig } from "framer-motion";
import { MarketingNavbar } from "@/components/marketing/MarketingNavbar";
import { MarketingHero } from "@/components/marketing/MarketingHero";
import { MarketingBenefitsZigZag } from "@/components/marketing/MarketingBenefitsZigZag";
import "@/styles/welcome-motion.css";

/**
 * Mokhalasa Marketing Homepage (/welcome)
 * Phase 1: Sticky Navbar (with Mega-Menu + Mobile Full-Screen Menu),
 *          Full-Width Photo Hero with Live Floating HTML UI Cards,
 *          and "اعرف مكان كل جنيه" 4-row Zig-Zag Benefits.
 *
 * Phase 2 & Phase 3 sections will be appended right after user approval of Phase 1.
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
        </main>
      </div>
    </MotionConfig>
  );
}
