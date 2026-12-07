"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useERP } from "@/context/erp-context";
import BrandLogo from "@/components/layout/BrandLogo";
import { Button } from "@/components/ui/primitives/Button";
import { getWhatsAppUrl } from "@/lib/marketing-config";
import { cn } from "@/lib/utils";
import {
  CaretDown,
  Storefront,
  Package,
  Wallet,
  ChartLineUp,
  UsersThree,
  Buildings,
  ArrowLeft,
  WhatsappLogo,
  List,
  X,
  Sun,
  Moon,
  PlayCircle,
} from "@phosphor-icons/react";

const MEGA_MODULES = [
  {
    title: "المبيعات والكاشير",
    desc: "بيع سريع بالباركود وفواتير جاهزة في ثانية",
    href: "/welcome#benefit-sales",
    icon: Storefront,
  },
  {
    title: "المخزون والمستودعات",
    desc: "جرد لحظي وتنبيهات قبل ما الصنف يخلص",
    href: "/welcome#benefit-stock",
    icon: Package,
  },
  {
    title: "الخزنة والبنوك والشيكات",
    desc: "كل جنيه داخل وطالع ومواعيد شيكاتك قدامك",
    href: "/welcome#benefit-money",
    icon: Wallet,
  },
  {
    title: "الضرايب والتقارير",
    desc: "مكسبك وضريبتك وقوائمك المالية جاهزة يوم بيوم",
    href: "/welcome#benefit-reports",
    icon: ChartLineUp,
  },
  {
    title: "العملاء والموردين",
    desc: "كشف حساب فوري يوضحلك ليك كام وعليك كام",
    href: "/welcome#benefit-money",
    icon: UsersThree,
  },
  {
    title: "الأصول ومراكز التكلفة",
    desc: "تابع مصاريف وإهلاك كل فرع أو مشروع لوحده",
    href: "/welcome#benefit-reports",
    icon: Buildings,
  },
];

export function MarketingNavbar() {
  const { theme, setTheme } = useERP();
  const isDark = theme === "dark";

  const [scrolled, setScrolled] = useState(false);
  const [megaOpen, setMegaOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileModulesOpen, setMobileModulesOpen] = useState(false);

  const megaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!megaOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (megaRef.current && !megaRef.current.contains(e.target as Node)) {
        setMegaOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMegaOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [megaOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen]);

  const whatsappHref = getWhatsAppUrl();

  return (
    <>
      <header
        className={cn(
          "sticky top-0 z-40 mk-navbar",
          scrolled && "mk-navbar-scrolled"
        )}
      >
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-full flex items-center justify-between gap-4">
          {/* Start: Logo + Desktop Links */}
          <div className="flex items-center gap-7 min-w-0">
            <Link
              href="/welcome"
              aria-label="مخالصة — الصفحة الرئيسية"
              className="shrink-0 focus:outline-none focus-visible:shadow-[var(--focus-ring)] rounded-[var(--radius-sm)]"
            >
              <BrandLogo size="md" />
            </Link>

            <nav
              aria-label="التنقل الرئيسي"
              className="hidden lg:flex items-center gap-6 text-[14px] font-medium text-[var(--text-secondary)]"
            >
              {/* Mega-menu trigger: المنظومات */}
              <div ref={megaRef} className="relative">
                <button
                  type="button"
                  aria-expanded={megaOpen}
                  aria-haspopup="true"
                  onClick={() => setMegaOpen((o) => !o)}
                  className={cn(
                    "inline-flex items-center gap-1.5 py-2 cursor-pointer transition-colors duration-[150ms] focus:outline-none focus-visible:shadow-[var(--focus-ring)] rounded-[var(--radius-sm)]",
                    megaOpen
                      ? "text-[var(--brand)]"
                      : "hover:text-[var(--text-primary)]"
                  )}
                >
                  <span>المنظومات</span>
                  <CaretDown
                    size={14}
                    weight="bold"
                    className={cn(
                      "transition-transform duration-[160ms]",
                      megaOpen && "rotate-180 text-[var(--brand)]"
                    )}
                  />
                </button>

                {megaOpen && (
                  <div
                    role="region"
                    aria-label="قائمة المنظومات"
                    className="absolute start-0 top-full mt-3 w-[640px] bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[14px] shadow-[var(--shadow-mkt)] p-5 z-50"
                  >
                    <div className="grid grid-cols-2 gap-3">
                      {MEGA_MODULES.map((mod) => {
                        const Icon = mod.icon;
                        return (
                          <a
                            key={mod.title}
                            href={mod.href}
                            onClick={() => setMegaOpen(false)}
                            className="group flex items-start gap-3.5 p-3 rounded-[12px] hover:bg-[var(--bg-subtle)] transition-colors duration-[150ms]"
                          >
                            <span className="w-12 h-12 rounded-[12px] bg-[var(--brand-subtle)] flex items-center justify-center shrink-0">
                              <Icon
                                size={24}
                                weight="duotone"
                                className="text-[var(--brand)]"
                              />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[14px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--brand)] transition-colors">
                                {mod.title}
                              </span>
                              <span className="block text-[12px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                                {mod.desc}
                              </span>
                            </span>
                          </a>
                        );
                      })}
                    </div>

                    <div className="mt-4 pt-3.5 border-t border-[var(--border)] flex items-center justify-between gap-4">
                      <span className="text-[12.5px] text-[var(--text-secondary)]">
                        عايز تشوف النظام شغال قدامك قبل ما تسجّل؟
                      </span>
                      <Link
                        href="/demo"
                        onClick={() => setMegaOpen(false)}
                        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--brand)] hover:underline shrink-0"
                      >
                        <PlayCircle size={17} weight="duotone" />
                        <span>جرّب المنظومة لايف</span>
                        <ArrowLeft size={14} weight="bold" />
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              <Link
                href="/welcome#industries"
                className="mk-nav-link hover:text-[var(--text-primary)] transition-colors"
              >
                الحلول حسب النشاط
              </Link>

              <Link
                href="/pricing"
                className="mk-nav-link hover:text-[var(--text-primary)] transition-colors"
              >
                الأسعار
              </Link>

              <Link
                href="/demo"
                className="mk-nav-link inline-flex items-center gap-1.5 text-[var(--brand)] font-semibold hover:opacity-85 transition-opacity"
              >
                <PlayCircle size={16} weight="duotone" />
                <span>جرّب بنفسك</span>
              </Link>
            </nav>
          </div>

          {/* End: Theme toggle + Login + Primary CTA + WhatsApp Secondary CTA + Mobile trigger */}
          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setTheme(isDark ? "light" : "dark")}
              title={isDark ? "الوضع النهاري" : "الوضع الليلي"}
              aria-label={isDark ? "الوضع النهاري" : "الوضع الليلي"}
              className="h-9 w-9 inline-flex items-center justify-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              {isDark ? (
                <Sun size={17} weight="regular" />
              ) : (
                <Moon size={17} weight="regular" />
              )}
            </button>

            <Link
              href="/login"
              className="hidden sm:inline-flex items-center h-9 px-3 text-[13.5px] font-medium text-[var(--text-primary)] hover:text-[var(--brand)] transition-colors"
            >
              تسجيل الدخول
            </Link>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden xl:inline-flex"
            >
              <Button variant="secondary" className="h-9 px-3.5 text-[13px] mk-cta-btn">
                <WhatsappLogo
                  size={17}
                  weight="duotone"
                  className="text-[var(--positive)]"
                />
                <span>كلّمنا واتساب</span>
              </Button>
            </a>

            <Link href="/signup" className="hidden sm:inline-flex">
              <Button variant="primary" className="h-9 px-4 text-[13.5px] mk-cta-btn">
                <span>ابدأ مجاناً</span>
                <ArrowLeft size={14} weight="bold" className="mk-cta-arrow" />
              </Button>
            </Link>

            {/* Mobile menu button */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="فتح القائمة"
              aria-expanded={mobileOpen}
              className="lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <List size={20} weight="bold" />
            </button>
          </div>
        </div>
      </header>

      {/* Full-screen Mobile Menu */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="قائمة الموقع"
          className="fixed inset-0 z-50 lg:hidden bg-[var(--bg-surface)] flex flex-col"
        >
          <div className="h-[72px] px-5 border-b border-[var(--border)] flex items-center justify-between shrink-0">
            <Link href="/welcome" onClick={() => setMobileOpen(false)}>
              <BrandLogo size="md" />
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="إغلاق القائمة"
              className="h-10 w-10 inline-flex items-center justify-center rounded-[var(--radius-md)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <X size={20} weight="bold" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-6 space-y-2">
            {/* Expandable Modules section */}
            <div className="border-b border-[var(--border)] pb-3">
              <button
                type="button"
                onClick={() => setMobileModulesOpen((o) => !o)}
                aria-expanded={mobileModulesOpen}
                className="w-full py-2.5 flex items-center justify-between text-[17px] font-semibold text-[var(--text-primary)] cursor-pointer"
              >
                <span>المنظومات</span>
                <CaretDown
                  size={18}
                  weight="bold"
                  className={cn(
                    "text-[var(--text-secondary)] transition-transform duration-[160ms]",
                    mobileModulesOpen && "rotate-180 text-[var(--brand)]"
                  )}
                />
              </button>

              {mobileModulesOpen && (
                <div className="mt-2 space-y-2 pb-2">
                  {MEGA_MODULES.map((mod) => {
                    const Icon = mod.icon;
                    return (
                      <a
                        key={mod.title}
                        href={mod.href}
                        onClick={() => setMobileOpen(false)}
                        className="flex items-center gap-3 p-2.5 rounded-[12px] bg-[var(--bg-app)]"
                      >
                        <span className="w-10 h-10 rounded-[10px] bg-[var(--brand-subtle)] flex items-center justify-center shrink-0">
                          <Icon size={20} weight="duotone" className="text-[var(--brand)]" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[14px] font-semibold text-[var(--text-primary)]">
                            {mod.title}
                          </span>
                          <span className="block text-[12px] text-[var(--text-secondary)]">
                            {mod.desc}
                          </span>
                        </span>
                      </a>
                    );
                  })}
                </div>
              )}
            </div>

            <Link
              href="/welcome#industries"
              onClick={() => setMobileOpen(false)}
              className="block py-3 text-[17px] font-semibold text-[var(--text-primary)] border-b border-[var(--border)]"
            >
              الحلول حسب النشاط
            </Link>

            <Link
              href="/pricing"
              onClick={() => setMobileOpen(false)}
              className="block py-3 text-[17px] font-semibold text-[var(--text-primary)] border-b border-[var(--border)]"
            >
              الأسعار
            </Link>

            <Link
              href="/demo"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 py-3 text-[17px] font-semibold text-[var(--brand)] border-b border-[var(--border)]"
            >
              <PlayCircle size={20} weight="duotone" />
              <span>جرّب بنفسك</span>
            </Link>

            <Link
              href="/login"
              onClick={() => setMobileOpen(false)}
              className="block py-3 text-[17px] font-medium text-[var(--text-secondary)]"
            >
              تسجيل الدخول
            </Link>
          </div>

          <div className="p-5 border-t border-[var(--border)] space-y-2.5 shrink-0">
            <Link
              href="/signup"
              onClick={() => setMobileOpen(false)}
              className="block"
            >
              <Button variant="primary" className="w-full h-11 text-[15px]">
                <span>ابدأ مجاناً 14 يوم</span>
                <ArrowLeft size={16} weight="bold" />
              </Button>
            </Link>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="block"
            >
              <Button variant="secondary" className="w-full h-11 text-[15px]">
                <WhatsappLogo
                  size={19}
                  weight="duotone"
                  className="text-[var(--positive)]"
                />
                <span>كلّمنا واتساب</span>
              </Button>
            </a>
          </div>
        </div>
      )}
    </>
  );
}
