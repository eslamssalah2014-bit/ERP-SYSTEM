"use client";

import React from "react";
import Link from "next/link";
import { Reveal } from "@/components/marketing/motion/Reveal";
import { INDUSTRY_SOLUTIONS, IndustrySolution } from "@/lib/marketing-solutions";
import {
  ShoppingCart,
  FirstAidKit,
  Warehouse,
  Coffee,
  Briefcase,
  Factory,
  CheckCircle,
  ArrowLeft,
} from "@phosphor-icons/react";

export function getIndustryIcon(key: IndustrySolution["iconKey"]): React.ElementType {
  switch (key) {
    case "supermarket":
      return ShoppingCart;
    case "pharmacy":
      return FirstAidKit;
    case "warehouse":
      return Warehouse;
    case "restaurant":
      return Coffee;
    case "services":
      return Briefcase;
    case "factory":
      return Factory;
  }
}

export function MarketingIndustriesSection() {
  return (
    <section
      id="industries"
      className="w-full bg-[var(--mkt-navy)] text-[var(--cta-band-text)] py-20 lg:py-24 border-t border-[var(--ink-border)]"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        {/* Header */}
        <Reveal className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
          <div className="max-w-2xl space-y-3">
            <span className="inline-block text-[13px] font-semibold text-[var(--ink-accent)]">
              الحلول حسب النشاط
            </span>
            <h2 className="text-[32px] sm:text-[40px] font-bold leading-[1.2] tracking-tight text-[var(--cta-band-text)]">
              مظبوط على نشاطك
            </h2>
            <p className="text-[16px] text-[var(--cta-band-muted)] leading-relaxed">
              سواء بتدير محل، صيدلية، مخزن توزيع، أو شركة خدمات — مخالصة جاهز يشتغل بنفس طريقة شغلك اليومية.
            </p>
          </div>
          <span className="text-[12.5px] text-[var(--ink-text-muted)] md:hidden">
            اسحب لليسار لاستعراض كل الأنشطة ←
          </span>
        </Reveal>

        {/* Mobile Horizontal Scroll / Desktop 3-Column Grid */}
        <div className="flex md:grid md:grid-cols-2 lg:grid-cols-3 gap-5 overflow-x-auto md:overflow-visible snap-x snap-mandatory pb-3 md:pb-0 -mx-5 px-5 md:mx-0 md:px-0">
          {INDUSTRY_SOLUTIONS.map((ind, idx) => {
            const Icon = getIndustryIcon(ind.iconKey);
            return (
              <Reveal
                key={ind.slug}
                delayMs={idx * 60}
                className="min-w-[290px] sm:min-w-[330px] md:min-w-0 snap-start"
              >
                <Link
                  href={`/solutions/${ind.slug}`}
                  className="group relative block h-full min-h-[340px] rounded-[16px] overflow-hidden border border-[var(--ink-border)] hover:border-[var(--ink-accent)] transition-all duration-[220ms] hover:-translate-y-1 focus:outline-none focus-visible:shadow-[var(--focus-ring)]"
                >
                  {/* Real Background Photo (zooms 1.04 on hover) */}
                  <img
                    src={ind.photoSrc}
                    alt={ind.photoAlt}
                    width={960}
                    height={640}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-[380ms] ease-out group-hover:scale-[1.04]"
                  />

                  {/* Flat Navy Overlay (zero gradients, zero blur) */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-[var(--mkt-overlay)] group-hover:opacity-95 transition-opacity duration-[220ms]"
                  />

                  {/* Card Content */}
                  <div className="relative z-10 h-full p-6 flex flex-col justify-between gap-6">
                    <div className="space-y-4">
                      {/* 56px Rounded-Square Icon Tile */}
                      <span className="w-14 h-14 rounded-[14px] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] flex items-center justify-center transition-transform duration-[220ms] ease-out group-hover:scale-105">
                        <Icon
                          size={28}
                          weight="duotone"
                          className="text-[var(--brand)]"
                        />
                      </span>

                      <h3 className="text-[20px] font-bold text-[var(--cta-band-text)] leading-snug">
                        {ind.name}
                      </h3>

                      <ul className="space-y-2.5">
                        {ind.features.map((feat) => (
                          <li
                            key={feat}
                            className="flex items-start gap-2 text-[13.5px] text-[var(--cta-band-muted)] leading-snug"
                          >
                            <CheckCircle
                              size={16}
                              weight="duotone"
                              className="text-[var(--ink-accent)] shrink-0 mt-0.5"
                            />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-3 border-t border-[var(--cta-band-border)] flex items-center justify-between text-[13.5px] font-semibold text-[var(--ink-accent)]">
                      <span>اعرف إزاي مخالصة يساعدك</span>
                      <ArrowLeft
                        size={15}
                        weight="bold"
                        className="transition-transform duration-[180ms] group-hover:-translate-x-1"
                      />
                    </div>
                  </div>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
