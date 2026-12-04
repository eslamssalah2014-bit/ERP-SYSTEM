"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useERP } from "@/context/erp-context";
import BrandLogo from "@/components/layout/BrandLogo";
import {
  DEFAULT_TRIAL_DAYS,
  OFFICIAL_SUBSCRIPTION_PLANS,
  PLAN_MARKETING_MAP,
} from "@/lib/saas/plans-catalog";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  Database,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_not_configured:
    "تسجيل الدخول عبر Google يحتاج أولاً إلى إضافة متغيرات GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في إعدادات الخادم (Render). يمكنك التسجيل بالبريد الإلكتروني الآن مباشرةً.",
  google_cancelled: "تم إلغاء عملية تسجيل الدخول عبر Google.",
  google_state_invalid: "انتهت صلاحية جلسة التحقق من Google. يرجى المحاولة مرة أخرى.",
  google_token_failed: "تعذر إتمام التحقق مع Google. تأكد من صحة Redirect URI في Google Cloud Console.",
  google_no_email: "لم يتمكن النظام من قراءة البريد الإلكتروني من حساب Google.",
  google_callback_error: "حدث خطأ غير متوقع أثناء الربط مع Google. يرجى المحاولة مرة أخرى.",
};

function SignupFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshData } = useERP();

  const initialPlanParam = (searchParams.get("plan") || "professional").toLowerCase();
  const validInitialPlan =
    initialPlanParam === "free" ||
    initialPlanParam === "professional" ||
    initialPlanParam === "enterprise"
      ? initialPlanParam
      : "professional";

  const initialCycle = searchParams.get("cycle") === "annual" ? "annual" : "monthly";
  const urlError = searchParams.get("error") || "";

  const [selectedPlanCode, setSelectedPlanCode] = useState<"free" | "professional" | "enterprise">(
    validInitialPlan
  );
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">(initialCycle);

  const [companyName, setCompanyName] = useState("");
  const [companyPhone, setCompanyPhone] = useState("");
  const [currency, setCurrency] = useState("EGP");
  const [adminFullName, setAdminFullName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");

  const [googleProfile, setGoogleProfile] = useState<{
    email: string;
    fullName: string;
    avatarUrl?: string;
  } | null>(null);

  const [loading, setLoading] = useState(false);
  const [provisioningStep, setProvisioningStep] = useState(0);
  const [error, setError] = useState(GOOGLE_ERROR_MESSAGES[urlError] || "");

  // Detect verified Google OAuth return
  useEffect(() => {
    let active = true;
    fetch("/api/saas/auth/google/pending")
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (data?.hasGoogleProfile && data.profile) {
          setGoogleProfile(data.profile);
          setAdminEmail(data.profile.email || "");
          setAdminFullName((prev) => prev || data.profile.fullName || "");
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const clearGoogleProfile = async () => {
    await fetch("/api/saas/auth/google/pending", { method: "DELETE" }).catch(() => {});
    setGoogleProfile(null);
    setAdminEmail("");
  };

  const selectedPlan =
    OFFICIAL_SUBSCRIPTION_PLANS.find((p) => p.planCode === selectedPlanCode) ||
    OFFICIAL_SUBSCRIPTION_PLANS[1];
  const isFreePlan = selectedPlanCode === "free";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    setProvisioningStep(1);

    const stepTimer1 = setTimeout(() => setProvisioningStep(2), 1200);
    const stepTimer2 = setTimeout(() => setProvisioningStep(3), 2600);

    try {
      const res = await fetch("/api/saas/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: companyName.trim(),
          companyPhone: companyPhone.trim(),
          currency,
          adminFullName: adminFullName.trim(),
          adminEmail: adminEmail.trim(),
          adminPassword,
          useGoogleIdentity: Boolean(googleProfile),
          planCode: selectedPlanCode,
          billingCycle,
          startTrial: !isFreePlan,
        }),
      });
      const data = await res.json();
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);

      if (!res.ok || !data.success) {
        setError(data.error || "تعذر إنشاء حساب الشركة حالياً.");
        setLoading(false);
        setProvisioningStep(0);
        return;
      }

      setProvisioningStep(4);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("sanad_company_switched"));
      }
      await refreshData(true);
      router.replace("/");
    } catch {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setError("حدث خطأ في الاتصال بالخادم أثناء تأسيس شركتك. يرجى المحاولة مرة أخرى.");
      setLoading(false);
      setProvisioningStep(0);
    }
  };

  const googleSignupHref = `/api/saas/auth/google?mode=signup&plan=${selectedPlanCode}&cycle=${billingCycle}`;

  return (
    <div dir="rtl" className="w-full max-w-5xl mx-auto">
      {/* Top Bar */}
      <div className="flex items-center justify-between mb-6 px-1">
        <Link href="/welcome" className="flex items-center gap-2.5">
          <BrandLogo size="md" />
        </Link>
        <div className="flex items-center gap-3 text-xs">
          <Link href="/welcome" className="text-slate-400 hover:text-white font-bold">
            الرئيسية
          </Link>
          <span className="text-slate-700">|</span>
          <Link href="/login" className="text-violet-400 hover:text-violet-300 font-bold">
            لديك حساب؟ تسجيل الدخول
          </Link>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Right Column: Plan Selector & Trial Benefits */}
        <div className="lg:col-span-5 bg-slate-900/95 border border-slate-800 rounded-3xl p-6 space-y-5 shadow-xl">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#6C00FF]/15 border border-[#6C00FF]/35 text-violet-300 text-[11px] font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>تجربة مجانية {DEFAULT_TRIAL_DAYS} يوماً لأي باقة مدفوعة</span>
            </div>
            <h2 className="text-base font-black text-white pt-1">اختر باقة شركتك</h2>
            <p className="text-[11px] text-slate-400">
              يمكنك تغيير الباقة أو الترقية في أي وقت لاحقاً من داخل النظام.
            </p>
          </div>

          {/* Billing Cycle Toggle */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800">
            <button
              type="button"
              onClick={() => setBillingCycle("monthly")}
              className={`py-2 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                billingCycle === "monthly"
                  ? "bg-[#6C00FF] text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              دفع شهري
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle("annual")}
              className={`py-2 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                billingCycle === "annual"
                  ? "bg-[#6C00FF] text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              دفع سنوي (وفر 17%)
            </button>
          </div>

          {/* 3 Plan Radio Cards */}
          <div className="space-y-2.5">
            {OFFICIAL_SUBSCRIPTION_PLANS.map((plan) => {
              const code = plan.planCode as "free" | "professional" | "enterprise";
              const info = PLAN_MARKETING_MAP[code];
              const isSelected = selectedPlanCode === code;
              const isFree = code === "free";
              const price = isFree
                ? 0
                : billingCycle === "annual"
                ? Math.round(plan.priceAnnual / 12)
                : plan.priceMonthly;

              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlanCode(code)}
                  className={`w-full text-right p-4 rounded-2xl border transition-all cursor-pointer ${
                    isSelected
                      ? "bg-[#6C00FF]/12 border-[#6C00FF] shadow-lg shadow-[#6C00FF]/15"
                      : "bg-slate-950/70 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          isSelected ? "border-[#6C00FF] bg-[#6C00FF]" : "border-slate-600"
                        }`}
                      >
                        {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </span>
                      <span className="text-xs font-black text-white">{plan.planNameAr}</span>
                    </div>
                    <span className="text-xs font-black text-violet-300">
                      {isFree ? "مجاناً" : `${price.toLocaleString("en-US")} ج.م/شهر`}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-400 pr-6">
                    <span>حتى {plan.maxUsers} مستخدم</span>
                    <span>•</span>
                    <span>{plan.maxBranches} فروع</span>
                    <span>•</span>
                    {isFree ? (
                      <span className="text-emerald-400 font-bold">مجانية للأبد</span>
                    ) : (
                      <span className="text-emerald-400 font-bold">
                        تجربة مجانية {DEFAULT_TRIAL_DAYS} يوم
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Automatic Supabase Isolation Trust Box */}
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-2.5 text-[11px]">
            <div className="flex items-center gap-2 font-black text-white">
              <Database className="w-4 h-4 text-violet-400 shrink-0" />
              <span>ماذا يحدث تلقائياً عند الضغط على إنشاء الشركة؟</span>
            </div>
            <ul className="space-y-1.5 text-slate-400">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>إنشاء قاعدة بيانات سحابية معزولة لشركتك على Supabase</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>تجهيز شجرة الحسابات والفرع الرئيسي والمستودع والخزينة</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>دخول فوري مباشر إلى نظام شركتك دون انتظار</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Left Column: Signup Form + Google OAuth */}
        <div className="lg:col-span-7 bg-slate-900/95 border border-[#6C00FF]/30 rounded-3xl p-6 sm:p-8 shadow-2xl shadow-[#6C00FF]/15 space-y-5">
          <div className="space-y-1">
            <h1 className="text-xl font-black text-white">إنشاء حساب شركة جديدة في مخالصة</h1>
            <p className="text-xs text-slate-400">
              {isFreePlan
                ? "الباقة المختارة: الباقة المجانية — 0 ج.م بدون بطاقة ائتمان"
                : `الباقة المختارة: ${selectedPlan.planNameAr} — تجربة مجانية ${DEFAULT_TRIAL_DAYS} يوماً (0 ج.م اليوم)`}
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {/* Verified Google Banner OR Continue with Google Button */}
          {googleProfile ? (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {googleProfile.avatarUrl ? (
                  <img
                    src={googleProfile.avatarUrl}
                    alt={googleProfile.fullName}
                    className="w-10 h-10 rounded-full border border-emerald-400/50 object-cover"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-emerald-600 text-white font-black flex items-center justify-center">
                    {googleProfile.fullName.charAt(0)}
                  </div>
                )}
                <div>
                  <div className="text-xs font-black text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>تم التحقق من هويتك عبر Google</span>
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    {googleProfile.fullName} ({googleProfile.email})
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={clearGoogleProfile}
                className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer shrink-0"
              >
                تغيير الحساب
              </button>
            </div>
          ) : (
            <>
              <a
                href={googleSignupHref}
                className="w-full py-3 px-4 rounded-2xl bg-slate-950 hover:bg-slate-800 border border-slate-700 hover:border-violet-500/60 text-white font-bold text-xs flex items-center justify-center gap-3 transition-all"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.28v3.09A12 12 0 0 0 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.63H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.37l4-3.09Z" />
                  <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.63l4 3.09C6.23 6.88 8.88 4.77 12 4.77Z" />
                </svg>
                <span>التسجيل السريع باستخدام حساب Google</span>
              </a>

              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <div className="flex-1 h-px bg-slate-800" />
                <span>أو سجّل بالبريد الإلكتروني</span>
                <div className="flex-1 h-px bg-slate-800" />
              </div>
            </>
          )}

          {/* Live Provisioning Progress Banner */}
          {loading && (
            <div className="p-4 rounded-2xl bg-[#6C00FF]/12 border border-[#6C00FF]/40 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 font-black text-white">
                <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
                <span>جاري التأسيس التلقائي لشركتك على السحابة...</span>
              </div>
              <div className="space-y-1.5 text-[11px] text-slate-300 pr-6">
                <div className={provisioningStep >= 1 ? "text-emerald-400 font-bold" : "text-slate-500"}>
                  1. إنشاء قاعدة بيانات سحابية معزولة للشركة على Supabase
                </div>
                <div className={provisioningStep >= 2 ? "text-emerald-400 font-bold" : "text-slate-500"}>
                  2. تهيئة شجرة الحسابات والفرع الرئيسي والمستودع والخزينة
                </div>
                <div className={provisioningStep >= 3 ? "text-emerald-400 font-bold" : "text-slate-500"}>
                  3. تفعيل حساب المدير وفترة الاشتراك ({isFreePlan ? "الباقة المجانية" : "تجربة 14 يوم"})
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  اسم الشركة أو النشاط التجاري *
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-violet-400/80 absolute right-3.5 top-3" />
                  <input
                    type="text"
                    required
                    disabled={loading}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="مثال: شركة النور للتجارة والتوريدات"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#7C22FF]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  اسم مسؤول الحساب (المدير) *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-violet-400/80 absolute right-3.5 top-3" />
                  <input
                    type="text"
                    required
                    disabled={loading}
                    value={adminFullName}
                    onChange={(e) => setAdminFullName(e.target.value)}
                    placeholder="الاسم بالكامل"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#7C22FF]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  رقم الهاتف (اختياري)
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-violet-400/80 absolute right-3.5 top-3" />
                  <input
                    type="tel"
                    disabled={loading}
                    value={companyPhone}
                    onChange={(e) => setCompanyPhone(e.target.value)}
                    placeholder="+20 100 000 0000"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#7C22FF]"
                  />
                </div>
              </div>

              <div className={googleProfile ? "sm:col-span-2" : ""}>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  البريد الإلكتروني للدخول *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-violet-400/80 absolute right-3.5 top-3" />
                  <input
                    type="email"
                    required
                    disabled={loading || Boolean(googleProfile)}
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="owner@company.com"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#7C22FF] disabled:opacity-75"
                  />
                </div>
              </div>

              {!googleProfile && (
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    كلمة المرور *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-violet-400/80 absolute right-3.5 top-3" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      disabled={loading}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="6 أحرف على الأقل"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#7C22FF]"
                    />
                  </div>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  العملة الأساسية للنظام المحاسبي
                </label>
                <select
                  value={currency}
                  disabled={loading}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#7C22FF] cursor-pointer"
                >
                  <option value="EGP">جنيه مصري (EGP)</option>
                  <option value="SAR">ريال سعودي (SAR)</option>
                  <option value="AED">درهم إماراتي (AED)</option>
                  <option value="KWD">دينار كويتي (KWD)</option>
                  <option value="USD">دولار أمريكي (USD)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-6 rounded-2xl bg-[#6C00FF] hover:bg-[#5B00D9] text-white font-black text-xs shadow-xl shadow-[#6C00FF]/35 flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري إنشاء شركتك وتجهيز قاعدة البيانات...</span>
                </>
              ) : (
                <>
                  <span>
                    {isFreePlan
                      ? "إنشاء شركتي على الباقة المجانية الآن"
                      : `إنشاء شركتي وبدء التجربة المجانية (${DEFAULT_TRIAL_DAYS} يوم)`}
                  </span>
                  <ArrowLeft className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400 pt-1">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              <span>لا يتطلب بطاقة ائتمان • تفعيل فوري خلال ثوانٍ</span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-slate-400 text-xs">جاري تحميل صفحة التسجيل...</div>
      }
    >
      <SignupFormContent />
    </Suspense>
  );
}
