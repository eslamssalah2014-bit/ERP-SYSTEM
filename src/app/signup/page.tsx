"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useERP } from "@/context/erp-context";
import BrandLogo from "@/components/layout/BrandLogo";
import {
  DEFAULT_TRIAL_DAYS,
  OFFICIAL_SUBSCRIPTION_PLANS,
} from "@/lib/saas/plans-catalog";
import { cn, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/primitives/Button";
import { Input, Select, FieldLabel } from "@/components/ui/primitives/Input";
import { Badge } from "@/components/ui/primitives/Badge";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { SlantedDash, TwoDotsLoader } from "@/components/ui/primitives/BrandMotifs";
import {
  WarningCircle,
  ArrowLeft,
  CheckCircle,
  Sun,
  Moon,
} from "@phosphor-icons/react";

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_not_configured:
    "التسجيل عبر Google يتطلب إضافة GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في إعدادات الخادم. يمكنك التسجيل بالبريد الإلكتروني مباشرةً.",
  google_cancelled: "تم إلغاء التسجيل عبر Google.",
  google_state_invalid: "انتهت صلاحية التحقق من Google. حاول مرة أخرى.",
  google_token_failed: "تعذر إتمام التحقق مع Google. تحقق من Redirect URI.",
  google_no_email: "لم يتمكن النظام من قراءة البريد الإلكتروني من حساب Google.",
  google_callback_error: "حدث خطأ أثناء الربط مع Google.",
};

function SignupFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshData, theme, setTheme } = useERP();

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

    const t1 = setTimeout(() => setProvisioningStep(2), 1200);
    const t2 = setTimeout(() => setProvisioningStep(3), 2600);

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
      clearTimeout(t1);
      clearTimeout(t2);

      if (!res.ok || !data.success) {
        setError(data.error || "تعذر إنشاء حساب الشركة.");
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
      clearTimeout(t1);
      clearTimeout(t2);
      setError("حدث خطأ في الاتصال بالخادم أثناء تأسيس الشركة.");
      setLoading(false);
      setProvisioningStep(0);
    }
  };

  const googleSignupHref = `/api/saas/auth/google?mode=signup&plan=${selectedPlanCode}&cycle=${billingCycle}`;

  return (
    <div dir="rtl" className="w-full max-w-4xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <Link href="/welcome">
          <BrandLogo size="md" />
        </Link>
        <div className="flex items-center gap-3 text-[13px]">
          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            title={theme === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
            className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
          >
            {theme === "dark" ? <Sun size={16} weight="regular" /> : <Moon size={16} weight="regular" />}
          </button>
          <Link href="/login" className="text-[var(--brand)] font-medium hover:underline">
            لديك حساب؟ تسجيل الدخول
          </Link>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Plan Selection */}
        <div className="lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-lg)] p-5 space-y-4">
          <div className="space-y-1">
            <Badge tone="brand">
              تجربة مجانية <BdiCode>{DEFAULT_TRIAL_DAYS}</BdiCode> يوماً لأي باقة مدفوعة
            </Badge>
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)] pt-1">
              اختر الباقة
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)]">
            <button
              type="button"
              onClick={() => setBillingCycle("monthly")}
              className={cn(
                "py-1.5 rounded-[var(--radius-sm)] text-[12px] font-medium cursor-pointer transition-colors",
                billingCycle === "monthly"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border)]"
                  : "text-[var(--text-secondary)]"
              )}
            >
              دفع شهري
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle("annual")}
              className={cn(
                "py-1.5 rounded-[var(--radius-sm)] text-[12px] font-medium cursor-pointer transition-colors",
                billingCycle === "annual"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border)]"
                  : "text-[var(--text-secondary)]"
              )}
            >
              سنوي (وفر <BdiCode>17%</BdiCode>)
            </button>
          </div>

          <div className="space-y-2">
            {OFFICIAL_SUBSCRIPTION_PLANS.map((plan) => {
              const code = plan.planCode as "free" | "professional" | "enterprise";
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
                  className={cn(
                    "w-full text-start p-3 rounded-[var(--radius-md)] border transition-colors cursor-pointer",
                    isSelected
                      ? "bg-[var(--brand-subtle)] border-[var(--brand)]"
                      : "bg-[var(--bg-surface)] border-[var(--border)] hover:bg-[var(--bg-subtle)]"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                      {plan.planNameAr}
                    </span>
                    <span className="text-[12px] font-semibold text-[var(--brand)]">
                      {isFree ? "مجاناً" : <BdiCode>{formatNumber(price)} ج.م/شهر</BdiCode>}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                    حتى <BdiCode>{plan.maxUsers}</BdiCode> مستخدم · <BdiCode>{plan.maxBranches}</BdiCode> فروع ·{" "}
                    {isFree ? "مجانية دائماً" : `تجربة ${DEFAULT_TRIAL_DAYS} يوم`}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Registration Form */}
        <div className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-lg)] p-6 space-y-4">
          <div className="space-y-1.5">
            <h1 className="text-[20px] font-semibold text-[var(--text-primary)]">
              إنشاء حساب شركة جديدة
            </h1>
            <div className="flex items-center gap-2">
              <SlantedDash width={24} />
              <p className="text-[13px] text-[var(--text-secondary)]">
                {isFreePlan
                  ? "الباقة المجانية — يتم تجهيز قاعدة بيانات شركتك تلقائياً."
                  : `${selectedPlan.planNameAr} — تجربة مجانية ${DEFAULT_TRIAL_DAYS} يوماً بدون بطاقة دفع.`}
              </p>
            </div>
          </div>

          {error && (
            <div className="px-3 py-2.5 rounded-[var(--radius-sm)] bg-[var(--negative-subtle)] text-[var(--negative)] text-[12px] flex items-start gap-2">
              <WarningCircle size={16} weight="regular" className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {googleProfile ? (
            <div className="p-3 rounded-[var(--radius-md)] bg-[var(--positive-subtle)] flex items-center justify-between gap-3 text-[12px]">
              <div className="flex items-center gap-2 text-[var(--positive)] font-medium">
                <CheckCircle size={16} weight="regular" />
                <span>
                  تم التحقق عبر Google: {googleProfile.fullName} (<BdiCode>{googleProfile.email}</BdiCode>)
                </span>
              </div>
              <button
                type="button"
                onClick={clearGoogleProfile}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline cursor-pointer shrink-0"
              >
                تغيير
              </button>
            </div>
          ) : (
            <>
              <a href={googleSignupHref} className="block">
                <Button variant="secondary" className="w-full h-9">
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="currentColor" d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
                  </svg>
                  <span>التسجيل بحساب Google</span>
                </Button>
              </a>
              <div className="flex items-center gap-3 text-[12px] text-[var(--text-muted)]">
                <div className="flex-1 h-px bg-[var(--border)]" />
                <span>أو بالبريد الإلكتروني</span>
                <div className="flex-1 h-px bg-[var(--border)]" />
              </div>
            </>
          )}

          {loading && (
            <div className="p-3 rounded-[var(--radius-md)] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] text-[12px] space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-[var(--brand)]">
                <TwoDotsLoader size={5} />
                <span>جاري تأسيس قاعدة بيانات شركتك وتجهيز الحساب...</span>
              </div>
              <div className="text-[var(--text-secondary)] ps-6 space-y-0.5">
                <div className={provisioningStep >= 1 ? "text-[var(--positive)] font-medium" : ""}>
                  1. إنشاء مخطط قاعدة البيانات المعزول على Supabase
                </div>
                <div className={provisioningStep >= 2 ? "text-[var(--positive)] font-medium" : ""}>
                  2. تهيئة شجرة الحسابات والفرع والمستودع والخزينة
                </div>
                <div className={provisioningStep >= 3 ? "text-[var(--positive)] font-medium" : ""}>
                  3. تفعيل الحساب والانتقال إلى النظام
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <FieldLabel required>اسم الشركة أو المنشأة</FieldLabel>
                <Input
                  required
                  disabled={loading}
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="مثال: شركة النور للتجارة والتوريدات"
                />
              </div>
              <div>
                <FieldLabel required>اسم مسؤول الحساب</FieldLabel>
                <Input
                  required
                  disabled={loading}
                  value={adminFullName}
                  onChange={(e) => setAdminFullName(e.target.value)}
                  placeholder="الاسم الكامل"
                />
              </div>
              <div>
                <FieldLabel>رقم الهاتف</FieldLabel>
                <Input
                  type="tel"
                  dir="ltr"
                  disabled={loading}
                  value={companyPhone}
                  onChange={(e) => setCompanyPhone(e.target.value)}
                  placeholder="+20 100 000 0000"
                  className="text-start font-mono tabular-nums"
                />
              </div>
              <div className={googleProfile ? "sm:col-span-2" : ""}>
                <FieldLabel required>البريد الإلكتروني</FieldLabel>
                <Input
                  type="email"
                  required
                  dir="ltr"
                  disabled={loading || Boolean(googleProfile)}
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="owner@company.com"
                  className="text-start"
                />
              </div>
              {!googleProfile && (
                <div>
                  <FieldLabel required>كلمة المرور</FieldLabel>
                  <Input
                    type="password"
                    required
                    minLength={6}
                    dir="ltr"
                    disabled={loading}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="6 أحرف على الأقل"
                    className="text-start"
                  />
                </div>
              )}
              <div className="sm:col-span-2">
                <FieldLabel>العملة الأساسية</FieldLabel>
                <Select value={currency} disabled={loading} onChange={(e) => setCurrency(e.target.value)}>
                  <option value="EGP">جنيه مصري (EGP)</option>
                  <option value="SAR">ريال سعودي (SAR)</option>
                  <option value="AED">درهم إماراتي (AED)</option>
                  <option value="USD">دولار أمريكي (USD)</option>
                </Select>
              </div>
            </div>

            <Button type="submit" variant="primary" loading={loading} className="w-full h-10">
              <span>
                {isFreePlan
                  ? "إنشاء الشركة على الباقة المجانية"
                  : `إنشاء الشركة وبدء التجربة (${DEFAULT_TRIAL_DAYS} يوم)`}
              </span>
              {!loading && <ArrowLeft size={15} weight="regular" />}
            </Button>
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
        <div className="p-8 text-center text-[var(--text-secondary)] text-[13px]">
          جاري التحميل...
        </div>
      }
    >
      <SignupFormContent />
    </Suspense>
  );
}
