"use client";

import React, { useState } from "react";
import Link from "next/link";
import BrandLogo from "@/components/layout/BrandLogo";
import { useERP } from "@/context/erp-context";
import {
  DEFAULT_TRIAL_DAYS,
  OFFICIAL_SUBSCRIPTION_PLANS,
  PLAN_MARKETING_MAP,
} from "@/lib/saas/plans-catalog";
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  Database,
  FileSpreadsheet,
  Globe,
  Landmark,
  Layers,
  Lock,
  Moon,
  Package,
  Receipt,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Sun,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";

const MODULES = [
  {
    icon: BookOpen,
    title: "الحسابات العامة وشجرة الحسابات",
    desc: "دليل حسابات هرمي مرن، قيود يومية آلية ومتزنة، ميزان مراجعة، وقوائم دخل وميزانية عمومية لحظية.",
    color: "text-violet-400 bg-violet-500/10 border-violet-500/20",
  },
  {
    icon: Package,
    title: "المخزون والمستودعات وكارت الصنف",
    desc: "إدارة متعددة المستودعات والفروع، تحويلات مخزنية، تتبع حركة الصنف (Kardex)، وتنبيهات حد الطلب.",
    color: "text-sky-400 bg-sky-500/10 border-sky-500/20",
  },
  {
    icon: ShoppingCart,
    title: "المبيعات ونقطة البيع السريعة (POS)",
    desc: "إصدار الفواتير والضرائب والخصومات والمرتجعات خلال ثوانٍ، مع شاشة كاشير سريعة تدعم الباركود.",
    color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  },
  {
    icon: Landmark,
    title: "الخزينة والشيكات والبنوك",
    desc: "إيصالات قبض وصرف نقدي، دورة حياة الشيكات كاملة (تحصيل، تظهير، ارتداد)، ومطابقة الأرصدة.",
    color: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  },
  {
    icon: Layers,
    title: "مراكز التكلفة والأصول الثابتة",
    desc: "تحليل ربحية المشاريع والأقسام بدقة، مع محرك إهلاك آلي للأصول الثابتة وربط مباشر بالقيود.",
    color: "text-fuchsia-400 bg-fuchsia-500/10 border-fuchsia-500/20",
  },
  {
    icon: ShieldCheck,
    title: "عزل كامل لبيانات كل شركة",
    desc: "كل شركة تحصل على قاعدة بيانات سحابية معزولة وتشفير متقدم وصلاحيات مخصصة لكل موظف وسجل تدقيق.",
    color: "text-cyan-400 bg-cyan-500/10 border-cyan-500/20",
  },
];

const STEPS = [
  {
    num: "01",
    title: "سجّل شركتك في 30 ثانية",
    desc: "أدخل اسم شركتك وبياناتك أو سجّل بضغطة واحدة باستخدام حساب Google، واختر الباقة المناسبة لك.",
  },
  {
    num: "02",
    title: "تأسيس سحابي تلقائي فوري",
    desc: "يقوم محرك مخالصة تلقائياً بإنشاء قاعدة بيانات معزولة لشركتك وتجهيز شجرة الحسابات والفرع والمستودع.",
  },
  {
    num: "03",
    title: "انطلق في إدارة أعمالك فوراً",
    desc: "يفتح لك نظامك المحاسبي مباشرةً وجاهزاً لإصدار الفواتير وإضافة فريقك بتجربة مجانية 14 يوماً.",
  },
];

const FAQS = [
  {
    q: "هل أحتاج إلى بطاقة ائتمان لبدء التجربة المجانية لمدة 14 يوم؟",
    a: "لا إطلاقاً. يمكنك تجربة الباقة الاحترافية أو باقة المؤسسات مجاناً بالكامل لمدة 14 يوماً دون إدخال أي بيانات دفع، كما يمكنك البدء أو التحويل إلى الباقة المجانية في أي وقت.",
  },
  {
    q: "كيف يتم حماية بيانات شركتي وعزلها عن الشركات الأخرى؟",
    a: "تعتمد مخالصة على معمارية عزل سحابي حقيقية؛ حيث يُنشأ لكل شركة مخطط قاعدة بيانات مستقل ومعزول بالكامل (Dedicated Isolated Schema) على Supabase مع تشفير بيانات الاتصال وصلاحيات وصول صارمة.",
  },
  {
    q: "هل يمكنني الترقية أو تغيير الباقة لاحقاً من داخل النظام؟",
    a: "نعم، في أي لحظة من داخل صفحة (الاشتراك والباقات) في حسابك، يمكنك تجربة أي باقة أعلى لمدة 14 يوماً أو الترقية أو التبديل بين الباقات دون فقدان أي بيانات.",
  },
  {
    q: "هل يمكنني التسجيل بحساب Google الخاص بي؟",
    a: "نعم، يدعم النظام التسجيل وتسجيل الدخول السريع عبر Google بضغطة زر لإنشاء حساب شركتك والبدء خلال ثوانٍ.",
  },
];

export default function MokhalasaWebsitePage() {
  const { theme, setTheme } = useERP();
  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div dir="rtl" className="min-h-screen bg-slate-950 text-slate-100">
      {/* ============================================================ */}
      {/* STICKY BRAND NAVBAR */}
      {/* ============================================================ */}
      <header className="sticky top-0 z-40 backdrop-blur-xl bg-slate-900/85 border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-18 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link href="/welcome" className="flex items-center gap-3 shrink-0">
              <BrandLogo size="md" />
            </Link>
            <nav className="hidden md:flex items-center gap-6 text-xs font-bold text-slate-300">
              <a href="#features" className="hover:text-violet-400 transition-colors">
                المنظومات والمميزات
              </a>
              <a href="#how-it-works" className="hover:text-violet-400 transition-colors">
                كيف يعمل النظام
              </a>
              <a href="#pricing" className="hover:text-violet-400 transition-colors">
                الباقات والأسعار
              </a>
              <a href="#faq" className="hover:text-violet-400 transition-colors">
                الأسئلة الشائعة
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
              className="p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 text-slate-300 cursor-pointer transition-colors"
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-[#6C00FF]" />
              )}
            </button>

            <Link
              href="/login"
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-200 bg-slate-800/80 hover:bg-slate-800 border border-slate-700/70 transition-colors"
            >
              تسجيل الدخول
            </Link>

            <Link
              href="/signup?plan=professional&trial=1"
              className="px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black text-white bg-[#6C00FF] hover:bg-[#5B00D9] shadow-lg shadow-[#6C00FF]/30 transition-all flex items-center gap-1.5"
            >
              <span>ابدأ مجاناً 14 يوم</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* ============================================================ */}
      {/* HERO SECTION */}
      {/* ============================================================ */}
      <section className="relative overflow-hidden pt-16 pb-20 sm:pt-24 sm:pb-28 border-b border-slate-800/60">
        {/* Ambient Brand Glows */}
        <div className="pointer-events-none absolute -top-28 right-1/4 w-[520px] h-[520px] rounded-full bg-[#6C00FF]/20 blur-[140px]" />
        <div className="pointer-events-none absolute bottom-0 left-1/4 w-[420px] h-[420px] rounded-full bg-sky-500/10 blur-[130px]" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-12 items-center">
          {/* Right: Copy & CTAs */}
          <div className="lg:col-span-7 space-y-6 text-right">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#6C00FF]/15 border border-[#6C00FF]/35 text-violet-300 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5 text-violet-400" />
              <span>جرّب أي باقة مجاناً لمدة {DEFAULT_TRIAL_DAYS} يوماً — تأسيس فوري بدون بطاقة ائتمان</span>
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-[54px] font-black leading-[1.2] tracking-tight text-white">
              منظومة <span className="text-[#8B3DFF]">مخالصة</span> السحابية
              <br />
              لإدارة حسابات وموارد شركتك بوضوح كامل
            </h1>

            <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-2xl">
              منصة ERP عربية متكاملة تجمع المحاسبة العامة، المخزون والمستودعات، المبيعات ونقاط البيع
              POS، الشيكات والبنوك، مراكز التكلفة، والأصول الثابتة في نظام واحد سريع وآمن — مع قاعدة
              بيانات سحابية معزولة تُنشأ لشركتك تلقائياً بمجرد التسجيل.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/signup?plan=professional&trial=1"
                className="px-7 py-3.5 rounded-2xl bg-[#6C00FF] hover:bg-[#5B00D9] text-white font-black text-sm shadow-xl shadow-[#6C00FF]/35 transition-all flex items-center gap-2"
              >
                <Zap className="w-4 h-4" />
                <span>أنشئ شركتك وجرّب 14 يوم مجاناً</span>
                <ArrowLeft className="w-4 h-4" />
              </Link>

              <Link
                href="/api/saas/auth/google?mode=signup&plan=professional"
                className="px-6 py-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-bold text-sm transition-all flex items-center gap-2.5"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.28v3.09A12 12 0 0 0 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.63H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.37l4-3.09Z" />
                  <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.63l4 3.09C6.23 6.88 8.88 4.77 12 4.77Z" />
                </svg>
                <span>التسجيل السريع بحساب Google</span>
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-6 border-t border-slate-800/80 max-w-xl">
              <div>
                <div className="text-xl sm:text-2xl font-black text-white">14 يوم</div>
                <div className="text-[11px] text-slate-400 font-semibold">تجربة مجانية شاملة</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-white">100%</div>
                <div className="text-[11px] text-slate-400 font-semibold">عزل سحابي لبيانات شركتك</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-white">&lt; 30 ثانية</div>
                <div className="text-[11px] text-slate-400 font-semibold">تأسيس تلقائي وتشغيل فوري</div>
              </div>
            </div>
          </div>

          {/* Left: Interactive Visual Dashboard Mockup Card */}
          <div className="lg:col-span-5">
            <div className="relative rounded-3xl bg-slate-900 border border-[#6C00FF]/35 p-6 shadow-2xl shadow-[#6C00FF]/20 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#6C00FF]/20 border border-[#6C00FF]/40 flex items-center justify-center">
                    <BarChart3 className="w-5 h-5 text-violet-400" />
                  </div>
                  <div>
                    <div className="text-xs font-black text-white">لوحة الرقابة المالية اللحظية</div>
                    <div className="text-[10px] text-slate-400">بيئة سحابية معزولة • تحديث فوري</div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold">
                  متصل وآمن
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800">
                  <div className="text-[11px] text-slate-400 font-semibold">إجمالي المبيعات الشهرية</div>
                  <div className="text-lg font-black text-white mt-1">1,485,200 ج.م</div>
                  <div className="text-[10px] text-emerald-400 font-bold mt-1 flex items-center gap-1">
                    <TrendingUp className="w-3 h-3" />
                    <span>+24.8% عن الشهر السابق</span>
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800">
                  <div className="text-[11px] text-slate-400 font-semibold">السيولة النقدية بالخزائن</div>
                  <div className="text-lg font-black text-white mt-1">642,950 ج.م</div>
                  <div className="text-[10px] text-violet-400 font-bold mt-1 flex items-center gap-1">
                    <Landmark className="w-3 h-3" />
                    <span>مطابقة آلية للبنوك</span>
                  </div>
                </div>
              </div>

              {/* Mini Chart Visual */}
              <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-300">نمو الإيرادات وصافي التدفقات</span>
                  <span className="text-violet-400 font-bold">Q1 – Q4</span>
                </div>
                <div className="flex items-end gap-2 h-24 pt-2">
                  {[38, 52, 46, 68, 61, 82, 76, 94].map((h, i) => (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1">
                      <div
                        style={{ height: `${h}%` }}
                        className={`w-full rounded-t-lg transition-all ${
                          i === 7
                            ? "bg-gradient-to-t from-[#6C00FF] to-violet-400"
                            : "bg-slate-800 border border-[#6C00FF]/25"
                        }`}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#6C00FF]/12 border border-[#6C00FF]/30 text-xs">
                <div className="flex items-center gap-2 font-bold text-white">
                  <Database className="w-4 h-4 text-violet-400" />
                  <span>تأسيس تلقائي لقاعدة بيانات شركتك</span>
                </div>
                <span className="text-[11px] font-black text-violet-300">جاهز فوراً</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* MODULES & IDENTITY SECTION */}
      {/* ============================================================ */}
      <section id="features" className="py-20 sm:py-24 max-w-7xl mx-auto px-4 sm:px-6">
        <div className="text-center max-w-3xl mx-auto space-y-3 mb-14">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-violet-400 text-xs font-bold">
            <Building2 className="w-3.5 h-3.5" />
            <span>منظومة واحدة تدير كل تفاصيل منشأتك</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-white">
            كل ما تحتاجه لإدارة أعمالك بدقة محاسبية واحترافية
          </h2>
          <p className="text-sm text-slate-400">
            صُممت مخالصة لتمنحك سرعة الإنجاز والربط التلقائي بين المبيعات والمخزون والخزينة والحسابات
            الختامية دون أي تعقيد.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {MODULES.map((mod, idx) => {
            const Icon = mod.icon;
            return (
              <div
                key={idx}
                className="p-6 rounded-3xl bg-slate-900 border border-slate-800 hover:border-[#6C00FF]/50 transition-all space-y-3.5"
              >
                <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${mod.color}`}>
                  <Icon className="w-6 h-6" />
                </div>
                <h3 className="text-base font-black text-white">{mod.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{mod.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ============================================================ */}
      {/* HOW IT WORKS (3 STEPS) */}
      {/* ============================================================ */}
      <section id="how-it-works" className="py-20 bg-slate-900/40 border-y border-slate-800/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto space-y-3 mb-14">
            <span className="text-xs font-black text-violet-400">تجهيز تلقائي فوري بدون انتظار</span>
            <h2 className="text-2xl sm:text-4xl font-black text-white">
              كيف تبدأ مع مخالصة في 3 خطوات بسيطة؟
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {STEPS.map((step) => (
              <div
                key={step.num}
                className="p-6 rounded-3xl bg-slate-900 border border-slate-800 relative overflow-hidden space-y-3"
              >
                <div className="text-4xl font-black text-[#6C00FF]/35 font-mono">{step.num}</div>
                <h3 className="text-base font-black text-white">{step.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* PRICING PLANS SECTION (FREE + 2 PAID PLANS + 14-DAY TRIAL) */}
      {/* ============================================================ */}
      <section id="pricing" className="py-20 sm:py-28 max-w-7xl mx-auto px-4 sm:px-6">
        <div className="text-center max-w-3xl mx-auto space-y-4 mb-12">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-xs font-bold">
            <Clock className="w-3.5 h-3.5" />
            <span>تجربة مجانية لمدة {DEFAULT_TRIAL_DAYS} يوماً لأي باقة مدفوعة • بدون بطاقة ائتمان</span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-black text-white">
            باقات شفافة تناسب حجم أعمالك وتنمو معك
          </h2>
          <p className="text-sm text-slate-400">
            ابدأ بالباقة المجانية للأبد أو جرّب إحدى باقات الأعمال المتقدمة لمدة 14 يوماً مجاناً
            واختر الأنسب لشركتك.
          </p>

          {/* Monthly / Annual Billing Toggle */}
          <div className="inline-flex items-center p-1.5 rounded-2xl bg-slate-900 border border-slate-800 mt-4">
            <button
              type="button"
              onClick={() => setBillingCycle("monthly")}
              className={`px-5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                billingCycle === "monthly"
                  ? "bg-[#6C00FF] text-white shadow-md"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              اشتراك شهري
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle("annual")}
              className={`px-5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                billingCycle === "annual"
                  ? "bg-[#6C00FF] text-white shadow-md"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <span>اشتراك سنوي</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-black">
                وفر 17%
              </span>
            </button>
          </div>
        </div>

        <div className="grid lg:grid-cols-3 gap-6 items-stretch">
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
                className={`relative rounded-3xl p-7 flex flex-col justify-between transition-all ${
                  info.highlighted
                    ? "bg-slate-900 border-2 border-[#6C00FF] shadow-2xl shadow-[#6C00FF]/20 scale-[1.01]"
                    : "bg-slate-900 border border-slate-800 hover:border-slate-700"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <h3 className="text-lg font-black text-white">{plan.planNameAr}</h3>
                    {info.badgeAr && (
                      <span
                        className={`px-3 py-1 rounded-full text-[11px] font-black shrink-0 ${
                          info.highlighted
                            ? "bg-[#6C00FF] text-white"
                            : isFree
                            ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                            : "bg-slate-800 text-violet-300 border border-slate-700"
                        }`}
                      >
                        {info.badgeAr}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed min-h-[38px]">
                    {info.taglineAr}
                  </p>

                  <div className="mt-6 pb-6 border-b border-slate-800">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-4xl font-black text-white">
                        {isFree ? "مجاناً" : displayPrice.toLocaleString("en-US")}
                      </span>
                      {!isFree && (
                        <span className="text-xs font-bold text-slate-400">ج.م / شهرياً</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1.5">
                      {isFree
                        ? "مجانية للأبد • يمكنك الترقية أو تجربة الباقات المدفوعة 14 يوم بأي وقت"
                        : billingCycle === "annual"
                        ? `يُفوتر سنوياً (${plan.priceAnnual.toLocaleString("en-US")} ج.م) بعد انتهاء التجربة المجانية 14 يوم`
                        : "0 ج.م اليوم — تجربة مجانية 14 يوماً قبل بدء الفوترة"}
                    </div>
                  </div>

                  {/* Quotas Summary */}
                  <div className="grid grid-cols-3 gap-2 my-5 text-center">
                    <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                      <div className="text-sm font-black text-white">{plan.maxUsers}</div>
                      <div className="text-[10px] text-slate-400">مستخدم</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                      <div className="text-sm font-black text-white">{plan.maxBranches}</div>
                      <div className="text-[10px] text-slate-400">فروع</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                      <div className="text-sm font-black text-white">
                        {plan.maxMonthlyInvoices >= 1000
                          ? `${plan.maxMonthlyInvoices / 1000}K`
                          : plan.maxMonthlyInvoices}
                      </div>
                      <div className="text-[10px] text-slate-400">فاتورة/شهر</div>
                    </div>
                  </div>

                  {/* Feature Checklist */}
                  <ul className="space-y-3 mb-7">
                    {info.featuresAr.map((feat, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-xs text-slate-300">
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            info.highlighted ? "text-violet-400" : "text-emerald-400"
                          }`}
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={`/signup?plan=${code}&cycle=${billingCycle}&trial=${isFree ? "0" : "1"}`}
                  className={`w-full py-3.5 px-5 rounded-2xl text-xs font-black flex items-center justify-center gap-2 transition-all ${
                    info.highlighted
                      ? "bg-[#6C00FF] hover:bg-[#5B00D9] text-white shadow-lg shadow-[#6C00FF]/35"
                      : "bg-slate-800 hover:bg-[#6C00FF] text-white border border-slate-700"
                  }`}
                >
                  <span>{info.ctaAr}</span>
                  <ArrowLeft className="w-4 h-4" />
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      {/* ============================================================ */}
      {/* FAQ SECTION */}
      {/* ============================================================ */}
      <section id="faq" className="py-20 bg-slate-900/40 border-t border-slate-800/70">
        <div className="max-w-3xl mx-auto px-4 sm:px-6">
          <div className="text-center space-y-2 mb-10">
            <h2 className="text-2xl sm:text-3xl font-black text-white">الأسئلة الشائعة</h2>
            <p className="text-xs text-slate-400">إجابات سريعة حول التجربة المجانية والاشتراكات وعزل البيانات</p>
          </div>

          <div className="space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={idx}
                  className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-right cursor-pointer"
                  >
                    <span className="text-xs sm:text-sm font-bold text-white">{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                        isOpen ? "rotate-180 text-violet-400" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs text-slate-400 leading-relaxed border-t border-slate-800/70 pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* FINAL CTA BANNER & FOOTER */}
      {/* ============================================================ */}
      <section className="py-16 max-w-7xl mx-auto px-4 sm:px-6">
        <div className="rounded-3xl bg-gradient-to-l from-[#051329] via-[#1A0847] to-[#6C00FF]/40 border border-[#6C00FF]/40 p-8 sm:p-12 flex flex-col lg:flex-row items-center justify-between gap-6">
          <div className="space-y-2 text-center lg:text-right">
            <h2 className="text-2xl sm:text-3xl font-black text-white">
              جاهز لتنظيم حسابات ومخزون شركتك اليوم؟
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              افتح حساب شركتك الآن، وسيتم تجهيز نظامك وقاعدة بياناتك المعزولة تلقائياً خلال ثوانٍ.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              href="/signup?plan=professional&trial=1"
              className="px-7 py-3.5 rounded-2xl bg-[#6C00FF] hover:bg-[#5B00D9] text-white font-black text-sm shadow-xl shadow-[#6C00FF]/35 flex items-center gap-2"
            >
              <span>ابدأ تجربتك المجانية 14 يوم</span>
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <Link
              href="/login"
              className="px-6 py-3.5 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-white font-bold text-sm"
            >
              لدي حساب بالفعل
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-800/80 py-10 bg-slate-900/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <BrandLogo size="sm" />
            <span className="text-xs text-slate-400">
              مخالصة (Mokhalasa ERP) — المنظومة السحابية المتكاملة لإدارة الموارد والمحاسبة
            </span>
          </div>
          <div className="flex items-center gap-5 text-xs text-slate-400">
            <a href="#features" className="hover:text-white">المميزات</a>
            <a href="#pricing" className="hover:text-white">الباقات</a>
            <Link href="/signup" className="hover:text-white">إنشاء شركة</Link>
            <Link href="/login" className="hover:text-white">تسجيل الدخول</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
