"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Reveal } from "@/components/marketing/motion/Reveal";
import { Button } from "@/components/ui/primitives/Button";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { usePrefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import {
  Storefront,
  ShoppingBag,
  Package,
  Monitor,
  Wallet,
  Bank,
  ChartBar,
  UsersThree,
  ArrowLeft,
  CheckCircle,
  PlayCircle,
} from "@phosphor-icons/react";

interface HubModule {
  id: string;
  title: string;
  shortDesc: string;
  highlights: [string, string];
  demoTab: "sales" | "inventory" | "ledger" | "reports";
  icon: React.ElementType;
  side: "start" | "end";
}

const HUB_MODULES: HubModule[] = [
  {
    id: "sales",
    title: "فواتير المبيعات",
    shortDesc: "طلّع فواتيرك وعروض أسعارك في ثانية وتابع التحصيل والآجل من مكان واحد.",
    highlights: ["عروض أسعار ومرتجعات بدون تعقيد", "متابعة الفواتير المتأخرة تلقائياً"],
    demoTab: "sales",
    icon: Storefront,
    side: "start",
  },
  {
    id: "pos",
    title: "نقطة البيع (الكاشير)",
    shortDesc: "شاشة كاشير سريعة شغالة بالباركود للكمبيوتر والتابلت عشان تخلص الزبون في لحظة.",
    highlights: ["دفع كاش وفيزا وتقسيم دفعات", "طباعة إيصال فوري وخصم مخزون لحظي"],
    demoTab: "sales",
    icon: Monitor,
    side: "start",
  },
  {
    id: "inventory",
    title: "المخزون والمستودعات",
    shortDesc: "راقب كل قطعة في كل مخزن واعرف النواقص قبل ما تقف على طلبية.",
    highlights: ["تنبيهات تلقائية عند حد الطلب", "كارت صنف تفصيلي لكل حركة"],
    demoTab: "inventory",
    icon: Package,
    side: "start",
  },
  {
    id: "purchases",
    title: "المشتريات والموردين",
    shortDesc: "سجّل فواتير الموردين وأوامر الشراء وحدث تكلفة أصنافك تلقائياً.",
    highlights: ["كشف حساب فوري لكل مورد", "حساب متوسط التكلفة وتحديث المخزن"],
    demoTab: "inventory",
    icon: ShoppingBag,
    side: "start",
  },
  {
    id: "treasury",
    title: "الخزنة والنقدية",
    shortDesc: "اعرف اللي في كل خزنة دلوقتي بالملّي وسجّل سندات القبض والصرف بوضوح.",
    highlights: ["جرد يومي للخزائن والعهَد", "حركة نقدية مفصلة لكل يوم"],
    demoTab: "ledger",
    icon: Wallet,
    side: "end",
  },
  {
    id: "banks",
    title: "البنوك والشيكات",
    shortDesc: "تابع شيكات العملاء والموردين ومواعيد التحصيل وكشف حساب كل بنك.",
    highlights: ["تنبيه قبل ميعاد استحقاق الشيك", "كشف حساب بنكي مباشر من القيود"],
    demoTab: "ledger",
    icon: Bank,
    side: "end",
  },
  {
    id: "crm",
    title: "العملاء وكشوف الحساب",
    shortDesc: "اعرف مين ليك عنده فلوس، وبقالها قد إيه، وابعتله كشف حساب جاهز.",
    highlights: ["أرصدة العملاء وأعمار الديون", "تصدير كشف الحساب PDF وExcel"],
    demoTab: "sales",
    icon: UsersThree,
    side: "end",
  },
  {
    id: "reports",
    title: "التقارير والضرايب",
    shortDesc: "مكسبك اليومي والشهري، الضريبة، وميزان المراجعة جاهزين من غير ما تحسب بإيدك.",
    highlights: ["قائمة دخل وتقرير ضريبة القيمة المضافة", "تحليل أكتر الأصناف ربحية"],
    demoTab: "reports",
    icon: ChartBar,
    side: "end",
  },
];

const START_MODULES = HUB_MODULES.filter((m) => m.side === "start");
const END_MODULES = HUB_MODULES.filter((m) => m.side === "end");

// Connector coordinates in a 900x360 SVG overlay behind the desktop hub
const START_LINES = [
  "M 760 44 C 660 44, 620 150, 520 165",
  "M 760 132 C 660 132, 620 170, 520 175",
  "M 760 220 C 660 220, 620 190, 520 185",
  "M 760 308 C 660 308, 620 210, 520 195",
];
const END_LINES = [
  "M 140 44 C 240 44, 280 150, 380 165",
  "M 140 132 C 240 132, 280 170, 380 175",
  "M 140 220 C 240 220, 280 190, 380 185",
  "M 140 308 C 240 308, 280 210, 380 195",
];

export function MarketingProductHub() {
  const reduced = usePrefersReducedMotion();
  const hubRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string>("sales");
  const [linesDrawn, setLinesDrawn] = useState<boolean>(true);

  useEffect(() => {
    const el = hubRef.current;
    if (!el || reduced || typeof IntersectionObserver === "undefined") {
      setLinesDrawn(true);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.top <= window.innerHeight * 0.9) {
      setLinesDrawn(true);
      return;
    }
    setLinesDrawn(false);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setLinesDrawn(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    const safety = window.setTimeout(() => setLinesDrawn(true), 2200);
    return () => {
      observer.disconnect();
      window.clearTimeout(safety);
    };
  }, [reduced]);

  const activeModule =
    HUB_MODULES.find((m) => m.id === activeId) || HUB_MODULES[0];
  const ActiveIcon = activeModule.icon;

  return (
    <section
      id="product-hub"
      className="w-full bg-[var(--bg-surface)] border-t border-[var(--border)] py-20 lg:py-24"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        {/* Heading */}
        <Reveal className="text-center max-w-2xl mx-auto space-y-3 mb-14">
          <span className="inline-block text-[13px] font-semibold text-[var(--brand)]">
            منظومة واحدة مترابطة
          </span>
          <h2 className="text-[32px] sm:text-[40px] font-bold text-[var(--text-primary)] leading-[1.2] tracking-tight">
            كل أدوات شغلك متوصلة ببعضها
          </h2>
          <p className="text-[16px] text-[var(--text-secondary)] leading-relaxed">
            أي حركة في الكاشير أو المخزن بتسمّع فوراً في الخزنة والعملاء والتقارير — اضغط على أي أداة وشوف بتعملك إيه.
          </p>
        </Reveal>

        {/* Interactive Hub: Start Tiles (4) + Center Laptop/Phone Mockup + End Tiles (4) */}
        <div ref={hubRef} className="relative">
          {/* Desktop SVG Connector Lines (draw in on scroll) */}
          <svg
            viewBox="0 0 900 360"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="hidden lg:block pointer-events-none absolute inset-0 w-full h-[380px] z-0"
          >
            {START_LINES.map((d, idx) => {
              const mod = START_MODULES[idx];
              const isAct = activeId === mod.id;
              return (
                <path
                  key={mod.id}
                  d={d}
                  fill="none"
                  stroke={isAct ? "var(--brand)" : "var(--border-strong)"}
                  strokeWidth={isAct ? 2 : 1.25}
                  strokeDasharray={360}
                  strokeDashoffset={linesDrawn ? 0 : 360}
                  style={{
                    transition: reduced
                      ? "none"
                      : `stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1) ${idx * 80}ms, stroke 180ms ease`,
                  }}
                />
              );
            })}
            {END_LINES.map((d, idx) => {
              const mod = END_MODULES[idx];
              const isAct = activeId === mod.id;
              return (
                <path
                  key={mod.id}
                  d={d}
                  fill="none"
                  stroke={isAct ? "var(--brand)" : "var(--border-strong)"}
                  strokeWidth={isAct ? 2 : 1.25}
                  strokeDasharray={360}
                  strokeDashoffset={linesDrawn ? 0 : 360}
                  style={{
                    transition: reduced
                      ? "none"
                      : `stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1) ${(idx + 2) * 80}ms, stroke 180ms ease`,
                  }}
                />
              );
            })}
          </svg>

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Start Column (4 tiles on desktop) */}
            <div className="lg:col-span-3 grid grid-cols-2 lg:grid-cols-1 gap-3">
              {START_MODULES.map((mod) => {
                const Icon = mod.icon;
                const isAct = activeId === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onMouseEnter={() => setActiveId(mod.id)}
                    onClick={() => setActiveId(mod.id)}
                    aria-pressed={isAct}
                    className={cn(
                      "w-full p-3 rounded-[14px] border bg-[var(--bg-surface)] flex items-center gap-3 text-start cursor-pointer transition-all duration-[180ms]",
                      isAct
                        ? "border-[var(--brand)] bg-[var(--brand-subtle)]/55 -translate-y-0.5"
                        : "border-[var(--border)] hover:border-[var(--border-strong)] hover:-translate-y-0.5"
                    )}
                  >
                    <span className="w-12 h-12 rounded-[12px] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] flex items-center justify-center shrink-0">
                      <Icon size={24} weight="duotone" className="text-[var(--brand)]" />
                    </span>
                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)] leading-snug">
                      {mod.title}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Center Column (6 cols): Laptop + Phone HTML Mockup of Mokhalasa Dashboard */}
            <div className="lg:col-span-6 flex items-center justify-center py-4">
              <div className="relative w-full max-w-[490px] pb-8">
                {/* Laptop Frame */}
                <div className="bg-[var(--mkt-navy)] rounded-[14px] p-2.5 border border-[var(--ink-border)] shadow-[var(--shadow-mkt)]">
                  {/* Browser / Window Top Dots */}
                  <div className="flex items-center justify-between px-2 pb-2">
                    <div className="flex items-center gap-1.5" aria-hidden="true">
                      <span className="w-2 h-2 rounded-full bg-[var(--ink-border)]" />
                      <span className="w-2 h-2 rounded-full bg-[var(--ink-border)]" />
                      <span className="w-2 h-2 rounded-full bg-[var(--ink-border)]" />
                    </div>
                    <span className="text-[10.5px] font-medium text-[var(--ink-text-muted)]">
                      لوحة تحكم مخالصة
                    </span>
                  </div>

                  {/* Inside Laptop Screen */}
                  <div className="bg-[var(--bg-app)] rounded-[8px] p-3.5 space-y-3 border border-[var(--border)]">
                    {/* Mini KPI Strip */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[8px] p-2.5">
                        <span className="block text-[10px] text-[var(--text-secondary)]">
                          مبيعات الشهر
                        </span>
                        <BdiCode className="block text-[13.5px] font-bold text-[var(--text-primary)] mt-0.5">
                          248,500
                        </BdiCode>
                      </div>
                      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[8px] p-2.5">
                        <span className="block text-[10px] text-[var(--text-secondary)]">
                          النقدية الآن
                        </span>
                        <BdiCode className="block text-[13.5px] font-bold text-[var(--brand)] mt-0.5">
                          184,650
                        </BdiCode>
                      </div>
                      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[8px] p-2.5">
                        <span className="block text-[10px] text-[var(--text-secondary)]">
                          صافي الربح
                        </span>
                        <BdiCode className="block text-[13.5px] font-bold text-[var(--positive)] mt-0.5">
                          68,420
                        </BdiCode>
                      </div>
                    </div>

                    {/* Mini Bars Chart */}
                    <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[8px] p-3 space-y-2">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="font-semibold text-[var(--text-primary)]">
                          المبيعات مقابل المشتريات
                        </span>
                        <span className="text-[var(--text-muted)]">بيانات توضيحية</span>
                      </div>
                      <div className="h-24 flex items-end justify-between gap-2 pt-2">
                        {[
                          { s: 52, p: 36, m: "يناير" },
                          { s: 64, p: 42, m: "فبراير" },
                          { s: 58, p: 38, m: "مارس" },
                          { s: 76, p: 48, m: "أبريل" },
                          { s: 88, p: 54, m: "مايو" },
                          { s: 94, p: 58, m: "يونيو" },
                        ].map((bar) => (
                          <div
                            key={bar.m}
                            className="flex-1 flex flex-col items-center gap-1 h-full justify-end"
                          >
                            <div className="w-full flex items-end justify-center gap-1 h-full">
                              <span
                                style={{ height: `${bar.s}%` }}
                                className="w-2.5 rounded-t-[3px] bg-[var(--brand)]"
                              />
                              <span
                                style={{ height: `${bar.p}%` }}
                                className="w-2.5 rounded-t-[3px] bg-[var(--border-strong)]"
                              />
                            </div>
                            <span className="text-[9px] text-[var(--text-muted)]">
                              {bar.m}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Overlapping Phone Mockup (end-bottom corner) */}
                <div className="hidden sm:block absolute bottom-0 end-3 w-[148px] bg-[var(--mkt-navy)] rounded-[16px] p-1.5 border border-[var(--ink-border)] shadow-[var(--shadow-mkt)]">
                  <div className="bg-[var(--bg-surface)] rounded-[11px] p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-semibold text-[var(--text-primary)]">
                        ملخص اليوم
                      </span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)]" />
                    </div>
                    <div className="p-2 rounded-[6px] bg-[var(--brand-subtle)]">
                      <span className="block text-[9.5px] text-[var(--text-secondary)]">
                        مكسب النهارده
                      </span>
                      <BdiCode className="block text-[13px] font-bold text-[var(--brand)]">
                        +3,240 ج.م
                      </BdiCode>
                    </div>
                    <div className="space-y-1 text-[9.5px] text-[var(--text-secondary)]">
                      <div className="flex justify-between">
                        <span>فواتير</span>
                        <BdiCode className="font-semibold text-[var(--text-primary)]">19</BdiCode>
                      </div>
                      <div className="flex justify-between">
                        <span>حد الطلب</span>
                        <BdiCode className="font-semibold text-[var(--warning)]">3 أصناف</BdiCode>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* End Column (4 tiles on desktop) */}
            <div className="lg:col-span-3 grid grid-cols-2 lg:grid-cols-1 gap-3">
              {END_MODULES.map((mod) => {
                const Icon = mod.icon;
                const isAct = activeId === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onMouseEnter={() => setActiveId(mod.id)}
                    onClick={() => setActiveId(mod.id)}
                    aria-pressed={isAct}
                    className={cn(
                      "w-full p-3 rounded-[14px] border bg-[var(--bg-surface)] flex items-center gap-3 text-start cursor-pointer transition-all duration-[180ms]",
                      isAct
                        ? "border-[var(--brand)] bg-[var(--brand-subtle)]/55 -translate-y-0.5"
                        : "border-[var(--border)] hover:border-[var(--border-strong)] hover:-translate-y-0.5"
                    )}
                  >
                    <span className="w-12 h-12 rounded-[12px] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] flex items-center justify-center shrink-0">
                      <Icon size={24} weight="duotone" className="text-[var(--brand)]" />
                    </span>
                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)] leading-snug">
                      {mod.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Module Short Description Card */}
          <div className="mt-8 max-w-3xl mx-auto bg-[var(--bg-app)] border border-[var(--border)] rounded-[14px] p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
            <div className="flex items-start gap-4 min-w-0">
              <span className="w-14 h-14 rounded-[14px] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] flex items-center justify-center shrink-0">
                <ActiveIcon size={28} weight="duotone" className="text-[var(--brand)]" />
              </span>
              <div className="space-y-1.5 min-w-0">
                <h3 className="text-[17px] font-bold text-[var(--text-primary)]">
                  {activeModule.title}
                </h3>
                <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                  {activeModule.shortDesc}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
                  {activeModule.highlights.map((h) => (
                    <span
                      key={h}
                      className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-primary)]"
                    >
                      <CheckCircle size={15} weight="duotone" className="text-[var(--brand)] shrink-0" />
                      <span>{h}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <Link
              href={`/demo?tab=${activeModule.demoTab}`}
              className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--brand)] hover:underline shrink-0"
            >
              <span>شوفها لايف</span>
              <ArrowLeft size={14} weight="bold" />
            </Link>
          </div>
        </div>

        {/* Bottom Primary CTA */}
        <div className="mt-10 text-center">
          <Link href="/demo">
            <Button variant="primary" className="h-12 px-7 text-[15px] font-semibold mk-cta-btn">
              <PlayCircle size={19} weight="duotone" />
              <span>جرّب المنظومة كلها لايف</span>
              <ArrowLeft size={16} weight="bold" className="mk-cta-arrow" />
            </Button>
          </Link>
        </div>
      </div>
    </section>
  );
}
