"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { MotionConfig } from "framer-motion";
import { MarketingNavbar } from "@/components/marketing/MarketingNavbar";
import { HeroInteractiveMockup } from "@/components/marketing/HeroInteractiveMockup";
import { ProductTourSection } from "@/components/marketing/ProductTourSection";
import { ExcelToLedgerSection } from "@/components/marketing/ExcelToLedgerSection";
import { InteractiveJournalDemo } from "@/components/marketing/InteractiveJournalDemo";
import { ModulesBentoSection } from "@/components/marketing/ModulesBentoSection";
import { SecurityIsolationSection } from "@/components/marketing/SecurityIsolationSection";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingWhatsAppFloat } from "@/components/marketing/MarketingWhatsAppFloat";
import { Button } from "@/components/ui/primitives/Button";
import { cn } from "@/lib/utils";
import {
  SquaresFour,
  Storefront,
  Package,
  BookOpenText,
  ChartBar,
  Flask,
  ArrowLeft,
  ArrowRight,
  X,
  CheckCircle,
} from "@phosphor-icons/react";
import "@/styles/welcome-motion.css";

type DemoTabId = "all" | "sales" | "inventory" | "ledger" | "reports";

interface DemoTabConfig {
  id: DemoTabId;
  label: string;
  description: string;
  icon: React.ElementType;
}

const DEMO_TABS: DemoTabConfig[] = [
  {
    id: "all",
    label: "الكل",
    description: "استعراض شامل للمنظومة: لوحة التحكم، المبيعات، المخزون، القيود التلقائية، والتقارير.",
    icon: SquaresFour,
  },
  {
    id: "sales",
    label: "المبيعات",
    description: "شاشات الفواتير، لوحة المبيعات اللحظية، ومسار الفاتورة حتى الترحيل المحاسبي.",
    icon: Storefront,
  },
  {
    id: "inventory",
    label: "المخزون",
    description: "كارت الصنف، المستودعات، المشتريات، الكاشير، وحركة البضاعة الآلية.",
    icon: Package,
  },
  {
    id: "ledger",
    label: "القيود",
    description: "جرّب بناء القيد المزدوج بنفسك وقارن بين شيت Excel الفوضوي والترحيل المتزن.",
    icon: BookOpenText,
  },
  {
    id: "reports",
    label: "التقارير",
    description: "ميزان المراجعة، الأرصدة الفورية، وبنية عزل قواعد البيانات وسجل التدقيق.",
    icon: ChartBar,
  },
];

function isValidDemoTab(val: string | null): val is DemoTabId {
  return (
    val === "all" ||
    val === "sales" ||
    val === "inventory" ||
    val === "ledger" ||
    val === "reports"
  );
}

export default function InteractiveDemoPage() {
  const [activeTab, setActiveTab] = useState<DemoTabId>("all");
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [stickyDismissed, setStickyDismissed] = useState(false);

  // Sync initial tab from ?tab= query parameter without needing Suspense boundaries
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    if (isValidDemoTab(tabParam)) {
      setActiveTab(tabParam);
    }
  }, []);

  // Show sticky bottom CTA bar once user scrolls into the demos
  useEffect(() => {
    const onScroll = () => {
      setShowStickyBar(window.scrollY > 260);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleTabChange = (tabId: DemoTabId) => {
    setActiveTab(tabId);
    const url = new URL(window.location.href);
    if (tabId === "all") {
      url.searchParams.delete("tab");
    } else {
      url.searchParams.set("tab", tabId);
    }
    window.history.replaceState(null, "", url.pathname + url.search);
  };

  const currentTabConfig =
    DEMO_TABS.find((t) => t.id === activeTab) ?? DEMO_TABS[0];

  return (
    <MotionConfig reducedMotion="user">
      <div
        dir="rtl"
        className="min-h-screen bg-[var(--bg-surface)] text-[var(--text-primary)]"
      >
        {/* Top Marketing Navigation */}
        <MarketingNavbar />

        {/* Short Intro + Tab Navigation */}
        <header className="bg-[var(--bg-app)] border-b border-[var(--border)] pt-10 pb-8">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-6">
            {/* Breadcrumb & Sample Data Badge */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link
                href="/welcome"
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-secondary)] hover:text-[var(--brand)] transition-colors"
              >
                <ArrowRight size={15} weight="bold" />
                <span>العودة للرئيسية</span>
              </Link>

              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--warning-subtle)] border border-[var(--border)] text-[12px] font-bold text-[var(--warning)]">
                <Flask size={15} weight="duotone" />
                <span>بيانات تجريبية — جرّب بحرية بدون تسجيل</span>
              </span>
            </div>

            {/* Title & Subtitle */}
            <div className="max-w-3xl space-y-3">
              <h1 className="text-[32px] sm:text-[42px] font-bold text-[var(--text-primary)] leading-[1.18] tracking-tight">
                جرّب بنفسك
              </h1>
              <p className="text-[16px] text-[var(--text-secondary)] leading-relaxed">
                هنا تقدر تشوف شاشات مخالصة الفعلية وتختبر المبيعات، المخزون، القيود المحاسبية التلقائية، والتقارير المالية. كل الأرقام المعروضة{" "}
                <strong className="font-bold text-[var(--text-primary)]">
                  بيانات تجريبية
                </strong>{" "}
                تقدر تعدّل فيها وتجربها زي ما تحب.
              </p>
            </div>

            {/* Tab Navigation Bar */}
            <div className="pt-2 space-y-3">
              <div
                role="tablist"
                aria-label="أقسام التجربة التفاعلية"
                className="flex flex-wrap items-center gap-2"
              >
                {DEMO_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const isSelected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => handleTabChange(tab.id)}
                      className={cn(
                        "inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] text-[13.5px] font-semibold border transition-colors duration-[160ms] cursor-pointer focus:outline-none focus-visible:shadow-[var(--focus-ring)]",
                        isSelected
                          ? "bg-[var(--brand)] text-[var(--brand-on)] border-[var(--brand)]"
                          : "bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                      )}
                    >
                      <Icon size={17} weight="duotone" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <p className="text-[13.5px] text-[var(--text-secondary)]">
                {currentTabConfig.description}
              </p>
            </div>
          </div>
        </header>

        {/* Interactive Demo Sections */}
        <main className="pb-28">
          {/* Interactive App Mockup (Sales, Dashboard, Kardex, Trial Balance) */}
          {(activeTab === "all" || activeTab === "sales" || activeTab === "reports") && (
            <section className="py-12 lg:py-16 bg-[var(--bg-surface)] border-b border-[var(--border)]">
              <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-[12px] font-semibold text-[var(--brand)]">
                      شاشة النظام الحية · بيانات تجريبية
                    </span>
                    <h2 className="text-[22px] sm:text-[26px] font-bold text-[var(--text-primary)] mt-0.5">
                      {activeTab === "reports"
                        ? "لوحة المتابعة وميزان المراجعة الفوري"
                        : "المبيعات، الفاتورة، وكارت الصنف في شاشة واحدة"}
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border)] text-[12px] font-semibold text-[var(--text-secondary)]">
                    <CheckCircle size={14} weight="duotone" className="text-[var(--positive)]" />
                    قلّب بين التبويبات داخل الشاشة
                  </span>
                </div>

                <HeroInteractiveMockup />
              </div>
            </section>
          )}

          {/* Interactive Journal Entry Builder */}
          {(activeTab === "all" || activeTab === "ledger") && (
            <div className="relative">
              <InteractiveJournalDemo />
            </div>
          )}

          {/* End-to-End Workflow Product Tour */}
          {(activeTab === "all" || activeTab === "sales" || activeTab === "inventory") && (
            <ProductTourSection />
          )}

          {/* Excel Chaos vs Automated Balanced Ledger */}
          {(activeTab === "all" || activeTab === "ledger") && (
            <ExcelToLedgerSection />
          )}

          {/* Live Mini-UI Modules Bento */}
          {(activeTab === "all" || activeTab === "inventory") && (
            <ModulesBentoSection />
          )}

          {/* Isolated Database & Audit Trail Architecture */}
          {(activeTab === "all" || activeTab === "reports") && (
            <SecurityIsolationSection />
          )}
        </main>

        <MarketingFooter />
        <MarketingWhatsAppFloat
          elevated={showStickyBar && !stickyDismissed}
          customMessage="أهلاً، جرّبت معاينة مخالصة وعايز أستفسر عن تطبيقه على نشاطي"
        />

        {/* Sticky Bottom CTA Bar (appears smoothly on scroll) */}
        {showStickyBar && !stickyDismissed && (
          <div
            role="region"
            aria-label="بدء التجربة المجانية"
            className="fixed bottom-0 inset-x-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-strong)] shadow-[var(--shadow-mkt)]"
          >
            <div className="max-w-7xl mx-auto px-5 sm:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-[10px] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] text-[var(--brand)] shrink-0">
                  <CheckCircle size={20} weight="duotone" />
                </span>
                <div className="min-w-0">
                  <p className="text-[14.5px] sm:text-[15.5px] font-bold text-[var(--text-primary)] truncate">
                    عجبك؟ ابدأ مجاناً 14 يوم
                  </p>
                  <p className="text-[12px] text-[var(--text-secondary)] hidden sm:block">
                    بدون بطاقة دفع · قاعدة بيانات معزولة لنشاطك جاهزة في أقل من دقيقة
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <Link href="/signup">
                  <Button variant="primary" size="md" className="mk-cta-btn">
                    <span>ابدأ مجاناً 14 يوم</span>
                    <ArrowLeft size={15} weight="bold" className="mk-cta-arrow" />
                  </Button>
                </Link>
                <button
                  type="button"
                  onClick={() => setStickyDismissed(true)}
                  aria-label="إغلاق الشريط"
                  className="w-9 h-9 rounded-[8px] border border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X size={16} weight="bold" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
