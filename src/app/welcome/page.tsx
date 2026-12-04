"use client";

import React, { useState } from "react";
import Link from "next/link";
import BrandLogo from "@/components/layout/BrandLogo";
import { useERP } from "@/context/erp-context";
import { cn, formatNumber } from "@/lib/utils";
import {
  DEFAULT_TRIAL_DAYS,
  OFFICIAL_SUBSCRIPTION_PLANS,
  PLAN_MARKETING_MAP,
} from "@/lib/saas/plans-catalog";
import { Button } from "@/components/ui/primitives/Button";
import { Badge } from "@/components/ui/primitives/Badge";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import {
  ArrowLeft,
  BookOpen,
  Package,
  ShoppingCart,
  Bank,
  Stack,
  ShieldCheck,
  Check,
  CaretDown,
  Sun,
  Moon,
} from "@phosphor-icons/react";

const MODULES = [
  {
    icon: BookOpen,
    title: "الحسابات العامة والأستاذ العام",
    desc: "دليل حسابات هرمي، قيود يومية متزنة تلقائياً، دفتر أستاذ، ميزان مراجعة، قائمة دخل، وميزانية عمومية.",
  },
  {
    icon: Package,
    title: "المخزون والمستودعات وكارت الصنف",
    desc: "متابعة الأرصدة على مستوى كل مستودع وفرع، حركة الصنف التفصيلية (Kardex)، وتقييم المخزون بالتكلفة.",
  },
  {
    icon: ShoppingCart,
    title: "المبيعات والفواتير الضريبية ونقطة البيع",
    desc: "إصدار فواتير ضريبية برمز QR، عروض أسعار، مرتجعات، وشاشة كاشير سريعة مرتبطة مباشرة بالمخزون.",
  },
  {
    icon: Bank,
    title: "الخزينة والشيكات والبنوك",
    desc: "سندات قبض وصرف نقدي، متابعة أوراق القبض والدفع وحالات الشيكات من الاستلام حتى التحصيل.",
  },
  {
    icon: Stack,
    title: "مراكز التكلفة والأصول الثابتة",
    desc: "توزيع الإيرادات والمصروفات على مراكز التكلفة، وإدارة الأصول الثابتة بجدول إهلاك تلقائي.",
  },
  {
    icon: ShieldCheck,
    title: "قاعدة بيانات مستقلة لكل شركة",
    desc: "عزل كامل لبيانات كل منشأة في مخطط قاعدة بيانات مستقل، مع صلاحيات دقيقة للموظفين وسجل تدقيق.",
  },
];

const STEPS = [
  {
    num: "01",
    title: "تسجيل حساب الشركة",
    desc: "أدخل اسم منشأتك وبريدك الإلكتروني أو سجّل عبر Google، واختر الباقة المناسبة.",
  },
  {
    num: "02",
    title: "تأسيس تلقائي لقاعدة البيانات",
    desc: "يُنشئ النظام تلقائياً مخطط قاعدة بيانات معزولاً لشركتك مع دليل الحسابات القياسي والفرع والمستودع.",
  },
  {
    num: "03",
    title: "بدء العمل المحاسبي مباشرة",
    desc: "يفتح حساب شركتك فوراً لإصدار الفواتير وتسجيل القيود وإضافة المستخدمين خلال الفترة التجريبية.",
  },
];

const FAQS = [
  {
    q: "هل تتطلب التجربة المجانية لمدة 14 يوماً بطاقة ائتمان؟",
    a: "لا. يمكنك تجربة الباقة الاحترافية أو باقة المؤسسات مجاناً لمدة 14 يوماً بدون بطاقة دفع، أو العمل على الباقة المجانية.",
  },
  {
    q: "كيف يتم عزل بيانات كل شركة عن الشركات الأخرى؟",
    a: "تحصل كل شركة عند التسجيل على مخطط قاعدة بيانات معزول بالكامل على Supabase مع تشفير مفاتيح الاتصال وصلاحيات وصول منفصلة.",
  },
  {
    q: "هل يمكن الترقية أو التبديل بين الباقات لاحقاً؟",
    a: "نعم، من داخل شاشة الاشتراك والباقات في النظام يمكنك الترقية أو تغيير دورة الفوترة في أي وقت دون أي تأثير على بياناتك.",
  },
  {
    q: "هل يدعم النظام التسجيل بحساب Google؟",
    a: "نعم، يمكنك التسجيل أو تسجيل الدخول مباشرة باستخدام حساب Google الخاص بك.",
  },
];

// Real SVG chart data for the dashboard preview card (using strict semantic tokens)
const PREVIEW_SERIES = [
  { label: "يوليو", sales: 58, purchases: 36 },
  { label: "أغسطس", sales: 66, purchases: 42 },
  { label: "سبتمبر", sales: 61, purchases: 44 },
  { label: "أكتوبر", sales: 78, purchases: 49 },
  { label: "نوفمبر", sales: 84, purchases: 53 },
  { label: "ديسمبر", sales: 94, purchases: 57 },
];

export default function MokhalasaWebsitePage() {
  const { theme, setTheme } = useERP();
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div dir="rtl" className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Navbar — --bg-surface + 1px bottom border, logo WITHOUT boxed container */}
      <header className="sticky top-0 z-40 bg-[var(--bg-surface)] border-b border-[var(--border)]">
        <div className="max-w-6xl mx-auto px-5 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-8">
            <Link href="/welcome">
              <BrandLogo size="md" />
            </Link>
            <nav className="hidden md:flex items-center gap-6 text-[13px] font-medium text-[var(--text-secondary)]">
              <a href="#modules" className="hover:text-[var(--text-primary)] transition-colors">
                المنظومات
              </a>
              <a href="#workflow" className="hover:text-[var(--text-primary)] transition-colors">
                آلية التشغيل
              </a>
              <a href="#pricing" className="hover:text-[var(--text-primary)] transition-colors">
                الباقات والأسعار
              </a>
              <a href="#faq" className="hover:text-[var(--text-primary)] transition-colors">
                الأسئلة الشائعة
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              title={theme === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
              className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              {theme === "dark" ? <Sun size={16} weight="regular" /> : <Moon size={16} weight="regular" />}
            </button>

            <Link href="/login">
              <Button variant="secondary">تسجيل الدخول</Button>
            </Link>

            <Link href="/signup?plan=professional&trial=1">
              <Button variant="primary">
                <span>ابدأ التجربة 14 يوم</span>
                <ArrowLeft size={14} weight="regular" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section — Clean --bg-app canvas, ZERO glow blobs, ZERO gradients */}
      <section className="py-14 sm:py-20 border-b border-[var(--border)]">
        <div className="max-w-6xl mx-auto px-5 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <Badge tone="brand">
              تجربة مجانية <BdiCode>{DEFAULT_TRIAL_DAYS}</BdiCode> يوماً لأي باقة — بدون بطاقة دفع
            </Badge>

            <h1 className="text-[30px] sm:text-[40px] font-bold leading-[1.22] tracking-tight text-[var(--text-primary)]">
              نظام <span className="text-[var(--brand)]">مخالصة</span> للمحاسبة وإدارة المخزون
            </h1>

            <p className="text-[15px] text-[var(--text-secondary)] leading-relaxed">
              منصة محاسبية ومخزنية دقيقة مصممة للمحاسبين وأمناء المستودعات والمديرين الماليين:
              قيود يومية آلية، فواتير ضريبية، جرد متعدد المستودعات، شيكات وخزائن، بقاعدة بيانات
              معزولة تُجهَّز لشركتك تلقائياً فور التسجيل.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link href="/signup?plan=professional&trial=1">
                <Button variant="primary" className="h-10 px-5 text-[14px]">
                  <span>إنشاء حساب شركة (تجربة 14 يوم)</span>
                  <ArrowLeft size={16} weight="regular" />
                </Button>
              </Link>

              <a href="/api/saas/auth/google?mode=signup&plan=professional">
                <Button variant="secondary" className="h-10 px-4 text-[13px]">
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="currentColor" d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
                  </svg>
                  <span>المتابعة بحساب Google</span>
                </Button>
              </a>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-5 border-t border-[var(--border)]">
              <div>
                <div className="text-[18px] font-bold text-[var(--text-primary)]">
                  <BdiCode>14 يوم</BdiCode>
                </div>
                <div className="text-[12px] text-[var(--text-secondary)]">تجربة كاملة مجانية</div>
              </div>
              <div>
                <div className="text-[18px] font-bold text-[var(--text-primary)]">
                  <BdiCode>100%</BdiCode>
                </div>
                <div className="text-[12px] text-[var(--text-secondary)]">عزل قواعد البيانات</div>
              </div>
              <div>
                <div className="text-[18px] font-bold text-[var(--text-primary)]">
                  <BdiCode>&lt; 30s</BdiCode>
                </div>
                <div className="text-[12px] text-[var(--text-secondary)]">تأسيس تلقائي فوري</div>
              </div>
            </div>
          </div>

          {/* Dashboard Preview Card — Real Rendered SVG Chart with Token Colors */}
          <div className="lg:col-span-6">
            <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-lg)] overflow-hidden">
              {/* Top Mini Bar */}
              <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border)] flex items-center justify-between text-[12px]">
                <span className="font-semibold text-[var(--text-primary)]">
                  لوحة المتابعة المالية — السنة المالية <BdiCode>2026</BdiCode>
                </span>
                <Badge tone="success" dot>
                  متزن محاسبياً
                </Badge>
              </div>

              {/* KPI Strip Inside Preview */}
              <div className="grid grid-cols-3 divide-x divide-x-reverse divide-[var(--border)] border-b border-[var(--border)]">
                <div className="p-3.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">المبيعات (ج.م)</div>
                  <div className="text-[16px] font-semibold text-[var(--text-primary)] mt-0.5">
                    <BdiCode>1,485,200.00</BdiCode>
                  </div>
                  <div className="text-[11px] text-[var(--positive)] mt-0.5">
                    <BdiCode>+14.2%</BdiCode>
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">المشتريات (ج.م)</div>
                  <div className="text-[16px] font-semibold text-[var(--text-primary)] mt-0.5">
                    <BdiCode>892,400.00</BdiCode>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    <BdiCode>42</BdiCode> فاتورة
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">النقدية بالخزينة</div>
                  <div className="text-[16px] font-semibold text-[var(--text-primary)] mt-0.5">
                    <BdiCode>642,950.00</BdiCode>
                  </div>
                  <div className="text-[11px] text-[var(--positive)] mt-0.5">
                    <BdiCode>+8.6%</BdiCode>
                  </div>
                </div>
              </div>

              {/* REAL Rendered SVG Bar + Trend Line Chart */}
              <div className="p-4 space-y-2.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-[var(--text-primary)]">
                    التدفقات الشهرية: المبيعات مقابل المشتريات
                  </span>
                  <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-[var(--brand)]" />
                      المبيعات
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-[var(--border-strong)]" />
                      المشتريات
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-0.5 bg-[var(--positive)]" />
                      صافي الربح
                    </span>
                  </div>
                </div>

                <svg
                  viewBox="0 0 460 165"
                  className="w-full h-44 block"
                  role="img"
                  aria-label="رسم بياني للمبيعات والمشتريات الشهرية"
                >
                  {/* Horizontal Gridlines */}
                  {[20, 55, 90, 125].map((y) => (
                    <line
                      key={y}
                      x1="12"
                      y1={y}
                      x2="448"
                      y2={y}
                      stroke="var(--border)"
                      strokeWidth="1"
                    />
                  ))}

                  {/* Grouped Bars */}
                  {PREVIEW_SERIES.map((item, idx) => {
                    const groupX = 28 + idx * 70;
                    const salesH = item.sales * 1.08;
                    const purchH = item.purchases * 1.08;
                    return (
                      <g key={item.label}>
                        <rect
                          x={groupX}
                          y={125 - salesH}
                          width="18"
                          height={salesH}
                          rx="2"
                          fill="var(--brand)"
                        />
                        <rect
                          x={groupX + 22}
                          y={125 - purchH}
                          width="18"
                          height={purchH}
                          rx="2"
                          fill="var(--border-strong)"
                        />
                        <text
                          x={groupX + 20}
                          y="146"
                          textAnchor="middle"
                          fontSize="11"
                          fill="var(--text-secondary)"
                        >
                          {item.label}
                        </text>
                      </g>
                    );
                  })}

                  {/* Net Margin Trend Polyline */}
                  <polyline
                    fill="none"
                    stroke="var(--positive)"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    points={PREVIEW_SERIES.map((item, idx) => {
                      const cx = 48 + idx * 70;
                      const netY = 125 - (item.sales - item.purchases) * 1.9;
                      return `${cx},${netY}`;
                    }).join(" ")}
                  />
                  {PREVIEW_SERIES.map((item, idx) => {
                    const cx = 48 + idx * 70;
                    const netY = 125 - (item.sales - item.purchases) * 1.9;
                    return (
                      <circle
                        key={`pt-${idx}`}
                        cx={cx}
                        cy={netY}
                        r="3"
                        fill="var(--bg-surface)"
                        stroke="var(--positive)"
                        strokeWidth="2"
                      />
                    );
                  })}
                </svg>
              </div>

              {/* Compact Ledger Preview Row */}
              <div className="border-t border-[var(--border)] px-4 py-2.5 bg-[var(--bg-subtle)] flex items-center justify-between text-[12px]">
                <span className="text-[var(--text-secondary)]">آخر قيد يومية مرحّل</span>
                <div className="flex items-center gap-3">
                  <BdiCode className="text-[var(--brand)] font-medium">INV-2026-0148</BdiCode>
                  <BdiCode className="text-[var(--text-primary)] font-semibold">48,500.00 ج.م</BdiCode>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Modules Grid */}
      <section id="modules" className="py-16 max-w-6xl mx-auto px-5">
        <div className="max-w-2xl space-y-2 mb-10">
          <h2 className="text-[22px] font-bold text-[var(--text-primary)]">
            وحدات محاسبية ومخزنية مترابطة في نظام واحد
          </h2>
          <p className="text-[14px] text-[var(--text-secondary)]">
            كل فاتورة أو حركة مخزن تُنشئ قيدها المحاسبي تلقائياً وتحدّث أرصدة العملاء والموردين
            والمستودعات لحظياً.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {MODULES.map((mod, idx) => {
            const Icon = mod.icon;
            return (
              <div
                key={idx}
                className="p-5 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] space-y-2.5"
              >
                <Icon size={20} weight="regular" className="text-[var(--brand)]" />
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  {mod.title}
                </h3>
                <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                  {mod.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Workflow Steps */}
      <section id="workflow" className="py-14 bg-[var(--bg-surface)] border-y border-[var(--border)]">
        <div className="max-w-6xl mx-auto px-5">
          <h2 className="text-[20px] font-bold text-[var(--text-primary)] mb-8">
            آلية التأسيس والتشغيل الفوري
          </h2>
          <div className="grid md:grid-cols-3 gap-5">
            {STEPS.map((s) => (
              <div
                key={s.num}
                className="p-5 bg-[var(--bg-app)] border border-[var(--border)] rounded-[var(--radius-md)] space-y-2"
              >
                <BdiCode className="text-[13px] font-semibold text-[var(--brand)]">{s.num}</BdiCode>
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">{s.title}</h3>
                <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="py-16 max-w-6xl mx-auto px-5">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
          <div className="space-y-1.5">
            <h2 className="text-[22px] font-bold text-[var(--text-primary)]">
              الباقات والاشتراكات
            </h2>
            <p className="text-[14px] text-[var(--text-secondary)]">
              الباقة المجانية للبدء الفوري، وخطتان للأعمال والمؤسسات مع تجربة مجانية{" "}
              <BdiCode>{DEFAULT_TRIAL_DAYS}</BdiCode> يوماً.
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)]">
            <button
              type="button"
              onClick={() => setBillingCycle("monthly")}
              className={cn(
                "px-3.5 py-1.5 rounded-[var(--radius-sm)] text-[13px] font-medium cursor-pointer transition-colors",
                billingCycle === "monthly"
                  ? "bg-[var(--brand)] text-[var(--brand-on)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              شهري
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle("annual")}
              className={cn(
                "px-3.5 py-1.5 rounded-[var(--radius-sm)] text-[13px] font-medium cursor-pointer transition-colors",
                billingCycle === "annual"
                  ? "bg-[var(--brand)] text-[var(--brand-on)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              سنوي (وفر <BdiCode>17%</BdiCode>)
            </button>
          </div>
        </div>

        <div className="grid lg:grid-cols-3 gap-5 items-stretch">
          {OFFICIAL_SUBSCRIPTION_PLANS.map((plan) => {
            const code = plan.planCode as "free" | "professional" | "enterprise";
            const info = PLAN_MARKETING_MAP[code];
            const isFree = code === "free";
            const displayPrice = isFree
              ? 0
              : billingCycle === "annual"
              ? Math.round(plan.priceAnnual / 12)
              : plan.priceMonthly;

            return (
              <div
                key={plan.id}
                className={cn(
                  "p-6 bg-[var(--bg-surface)] rounded-[var(--radius-md)] flex flex-col justify-between border",
                  info.highlighted
                    ? "border-[var(--brand)]"
                    : "border-[var(--border)]"
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
                      {plan.planNameAr}
                    </h3>
                    {info.badgeAr && (
                      <Badge tone={info.highlighted ? "brand" : "neutral"}>{info.badgeAr}</Badge>
                    )}
                  </div>

                  <p className="text-[13px] text-[var(--text-secondary)] min-h-[40px]">
                    {info.taglineAr}
                  </p>

                  <div className="mt-5 pb-5 border-b border-[var(--border)]">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[28px] font-bold text-[var(--text-primary)]">
                        {isFree ? "مجاناً" : <BdiCode>{formatNumber(displayPrice)}</BdiCode>}
                      </span>
                      {!isFree && (
                        <span className="text-[13px] text-[var(--text-secondary)]">ج.م / شهرياً</span>
                      )}
                    </div>
                    <div className="text-[12px] text-[var(--text-secondary)] mt-1">
                      {isFree
                        ? "مجانية بدون مدة انتهاء"
                        : billingCycle === "annual"
                        ? `فوترة سنوية ${formatNumber(plan.priceAnnual)} ج.م بعد 14 يوم تجربة`
                        : "تجربة مجانية 14 يوماً قبل بدء الفوترة"}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 my-4 text-center">
                    <div className="p-2 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)]">
                      <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                        <BdiCode>{formatNumber(plan.maxUsers)}</BdiCode>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">مستخدم</div>
                    </div>
                    <div className="p-2 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)]">
                      <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                        <BdiCode>{formatNumber(plan.maxBranches)}</BdiCode>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">فروع</div>
                    </div>
                    <div className="p-2 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)]">
                      <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                        <BdiCode>
                          {plan.maxMonthlyInvoices >= 1000
                            ? `${plan.maxMonthlyInvoices / 1000}K`
                            : plan.maxMonthlyInvoices}
                        </BdiCode>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">فاتورة/شهر</div>
                    </div>
                  </div>

                  <ul className="space-y-2 mb-6">
                    {info.featuresAr.map((feat, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-[13px] text-[var(--text-secondary)]"
                      >
                        <Check
                          size={15}
                          weight="bold"
                          className="text-[var(--positive)] shrink-0 mt-0.5"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link href={`/signup?plan=${code}&cycle=${billingCycle}&trial=${isFree ? "0" : "1"}`}>
                  <Button
                    variant={info.highlighted ? "primary" : "secondary"}
                    className="w-full h-9"
                  >
                    <span>{info.ctaAr}</span>
                    <ArrowLeft size={14} weight="regular" />
                  </Button>
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-14 bg-[var(--bg-surface)] border-t border-[var(--border)]">
        <div className="max-w-3xl mx-auto px-5">
          <h2 className="text-[20px] font-bold text-[var(--text-primary)] mb-6">
            الأسئلة الشائعة
          </h2>
          <div className="border border-[var(--border)] rounded-[var(--radius-md)] divide-y divide-[var(--border)] bg-[var(--bg-surface)]">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-4 text-start cursor-pointer hover:bg-[var(--bg-subtle)]"
                  >
                    <span className="text-[14px] font-medium text-[var(--text-primary)]">
                      {item.q}
                    </span>
                    <CaretDown
                      size={15}
                      weight="regular"
                      className={cn(
                        "text-[var(--text-secondary)] shrink-0 transition-transform",
                        isOpen && "rotate-180"
                      )}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 text-[13px] text-[var(--text-secondary)] leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[var(--border)] py-8 bg-[var(--bg-app)]">
        <div className="max-w-6xl mx-auto px-5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <BrandLogo size="sm" />
            <span className="text-[12px] text-[var(--text-secondary)]">
              نظام المحاسبة وإدارة المخزون والمستودعات
            </span>
          </div>
          <div className="flex items-center gap-5 text-[12px] text-[var(--text-secondary)]">
            <a href="#modules" className="hover:text-[var(--text-primary)]">المنظومات</a>
            <a href="#pricing" className="hover:text-[var(--text-primary)]">الباقات</a>
            <Link href="/signup" className="hover:text-[var(--text-primary)]">إنشاء شركة</Link>
            <Link href="/login" className="hover:text-[var(--text-primary)]">تسجيل الدخول</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
