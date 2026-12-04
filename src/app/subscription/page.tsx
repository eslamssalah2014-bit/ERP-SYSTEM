"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useERP } from "@/context/erp-context";
import { DEFAULT_TRIAL_DAYS } from "@/lib/saas/plans-catalog";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  History,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  Warehouse,
  Zap,
} from "lucide-react";

interface PlanItem {
  id: string;
  planCode: "free" | "professional" | "enterprise";
  planNameAr: string;
  planNameEn: string;
  priceMonthly: number;
  priceAnnual: number;
  currency: string;
  maxUsers: number;
  maxBranches: number;
  maxWarehouses: number;
  maxMonthlyInvoices: number;
  storageLimitMb: number;
  marketing?: {
    badgeAr?: string;
    badgeEn?: string;
    taglineAr: string;
    taglineEn: string;
    highlighted?: boolean;
    featuresAr: string[];
    featuresEn: string[];
  };
}

interface SubscriptionPayload {
  canManageSubscription: boolean;
  company: {
    id: string;
    companyName: string;
    companyCode: string;
    companySlug: string;
  };
  currentPlan: PlanItem;
  subscription: {
    id: string;
    planId: string;
    status: string;
    billingCycle: "monthly" | "annual" | "custom";
    currentPeriodStart: string;
    currentPeriodEnd: string;
    daysRemaining: number;
    isTrial: boolean;
    isExpired: boolean;
    trialTotalDays: number;
  } | null;
  hasUsedTrial: boolean;
  usage: {
    activeUsers: number;
    branches: number;
    warehouses: number;
    monthlyInvoices: number;
  };
  plans: PlanItem[];
  history: Array<{
    id: string;
    eventType: string;
    newStatus: string;
    notes: string;
    createdAt: string;
  }>;
}

export default function SubscriptionPage() {
  const { locale, showToast } = useERP();
  const isAr = locale === "ar";

  const [data, setData] = useState<SubscriptionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);

  const loadSubscription = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/saas/subscription", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || (isAr ? "تعذر تحميل بيانات الاشتراك." : "Failed to load subscription."));
      } else {
        setData(json);
        if (json.subscription?.billingCycle === "annual") {
          setBillingCycle("annual");
        }
      }
    } catch {
      setError(isAr ? "خطأ في الاتصال بالخادم." : "Network error.");
    } finally {
      setLoading(false);
    }
  }, [isAr]);

  useEffect(() => {
    loadSubscription();
  }, [loadSubscription]);

  const handlePlanAction = async (
    planCode: "free" | "professional" | "enterprise",
    action: "start_trial" | "subscribe"
  ) => {
    const key = `${planCode}:${action}`;
    setSubmittingKey(key);
    try {
      const res = await fetch("/api/saas/subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planCode,
          action,
          billingCycle,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast(json.error || (isAr ? "فشل تحديث الاشتراك" : "Subscription update failed"), "error");
      } else {
        showToast(json.message || (isAr ? "تم تحديث الباقة بنجاح" : "Plan updated"), "success");
        await loadSubscription();
      }
    } catch {
      showToast(isAr ? "حدث خطأ في الاتصال بالخادم" : "Network error", "error");
    } finally {
      setSubmittingKey(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400 gap-2 text-xs font-bold">
        <Loader2 className="w-5 h-5 animate-spin text-violet-400" />
        <span>{isAr ? "جاري تحميل بيانات الباقة والاشتراك..." : "Loading subscription details..."}</span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 rounded-3xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{error || (isAr ? "تعذر تحميل بيانات الاشتراك." : "Unavailable.")}</span>
        </div>
        <button
          onClick={loadSubscription}
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
        >
          {isAr ? "إعادة المحاولة" : "Retry"}
        </button>
      </div>
    );
  }

  const { currentPlan, subscription, usage, plans, history, canManageSubscription } = data;
  const isTrial = Boolean(subscription?.isTrial);
  const daysRemaining = subscription?.daysRemaining ?? 0;
  const trialTotal = subscription?.trialTotalDays || DEFAULT_TRIAL_DAYS;
  const trialProgress = isTrial
    ? Math.min(100, Math.max(8, Math.round(((trialTotal - daysRemaining) / trialTotal) * 100)))
    : 100;

  const usageMeters = [
    {
      label: isAr ? "المستخدمون النشطون" : "Active Users",
      current: usage.activeUsers,
      max: currentPlan.maxUsers,
      icon: Users,
    },
    {
      label: isAr ? "الفروع المسجلة" : "Branches",
      current: usage.branches,
      max: currentPlan.maxBranches,
      icon: Building2,
    },
    {
      label: isAr ? "المستودعات" : "Warehouses",
      current: usage.warehouses,
      max: currentPlan.maxWarehouses,
      icon: Warehouse,
    },
    {
      label: isAr ? "فواتير هذا الشهر" : "Monthly Invoices",
      current: usage.monthlyInvoices,
      max: currentPlan.maxMonthlyInvoices,
      icon: FileText,
    },
  ];

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner */}
      <div className="hero-banner-card p-6 rounded-3xl bg-gradient-to-l from-[#051329] via-[#130833] to-[#6C00FF]/35 border border-[#6C00FF]/35 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#6C00FF]/20 border border-[#6C00FF]/40 text-violet-300 text-[11px] font-black">
              <CreditCard className="w-3.5 h-3.5" />
              <span>{isAr ? "إدارة الباقة والاشتراك" : "Subscription & Plans"}</span>
            </span>
            {isTrial ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-black">
                <Clock className="w-3.5 h-3.5" />
                <span>
                  {isAr
                    ? `فترة تجربة مجانية — متبقي ${daysRemaining} يوم من ${trialTotal}`
                    : `Free Trial — ${daysRemaining} of ${trialTotal} days left`}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-black">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isAr ? "الاشتراك نشط ومفعّل" : "Active Subscription"}</span>
              </span>
            )}
          </div>

          <h1 className="text-xl sm:text-2xl font-black text-white">
            {isAr ? currentPlan.planNameAr : currentPlan.planNameEn}
          </h1>
          <p className="text-xs text-slate-300">
            {currentPlan.planCode === "free"
              ? isAr
                ? "أنت تستخدم الباقة المجانية للأبد — يمكنك تجربة أي باقة أعلى لمدة 14 يوماً مجاناً في أي وقت."
                : "You are on the Free Plan forever — try any paid plan free for 14 days anytime."
              : isTrial
              ? isAr
                ? `تنتهي الفترة التجريبية المجانية بتاريخ ${subscription?.currentPeriodEnd?.slice(0, 10) || "—"} — فعّل اشتراكك لضمان استمرارية العمل.`
                : `Your 14-day free trial ends on ${subscription?.currentPeriodEnd?.slice(0, 10) || "—"}.`
              : isAr
              ? `تاريخ التجديد القادم: ${subscription?.currentPeriodEnd?.slice(0, 10) || "—"} • دورة الفوترة: ${subscription?.billingCycle === "annual" ? "سنوية" : "شهرية"}`
              : `Next renewal: ${subscription?.currentPeriodEnd?.slice(0, 10) || "—"}`}
          </p>

          {isTrial && (
            <div className="max-w-md pt-1">
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-l from-[#6C00FF] to-amber-400 rounded-full transition-all"
                  style={{ width: `${trialProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={loadSubscription}
          className="self-start lg:self-center px-4 py-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{isAr ? "تحديث البيانات" : "Refresh"}</span>
        </button>
      </div>

      {/* Live Quota Usage Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {usageMeters.map((m, idx) => {
          const Icon = m.icon;
          const pct = m.max > 0 ? Math.min(100, Math.round((m.current / m.max) * 100)) : 0;
          return (
            <div
              key={idx}
              className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400">{m.label}</span>
                <Icon className="w-4 h-4 text-violet-400" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xl font-black text-white">
                  {m.current.toLocaleString("en-US")}
                </span>
                <span className="text-[11px] font-bold text-slate-400">
                  / {m.max.toLocaleString("en-US")}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    pct >= 90 ? "bg-rose-500" : pct >= 70 ? "bg-amber-400" : "bg-[#6C00FF]"
                  }`}
                  style={{ width: `${Math.max(4, pct)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Plans Header + Billing Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
        <div>
          <h2 className="text-lg font-black text-white">
            {isAr ? "اختر أو رقّي باقة شركتك" : "Choose or Upgrade Your Plan"}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {isAr
              ? "يمكنك تجربة أي باقة مدفوعة مجاناً لمدة 14 يوماً أو الاشتراك الشهري/السنوي الفوري."
              : "Try any paid plan free for 14 days or subscribe monthly/annually."}
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-2xl bg-slate-900 border border-slate-800 self-start">
          <button
            type="button"
            onClick={() => setBillingCycle("monthly")}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
              billingCycle === "monthly"
                ? "bg-[#6C00FF] text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            {isAr ? "شهري" : "Monthly"}
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle("annual")}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all flex items-center gap-1.5 ${
              billingCycle === "annual"
                ? "bg-[#6C00FF] text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <span>{isAr ? "سنوي" : "Annual"}</span>
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-black">
              -17%
            </span>
          </button>
        </div>
      </div>

      {!canManageSubscription && (
        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold">
          {isAr
            ? "يمكنك استعراض تفاصيل الاشتراك الحالية؛ تعديل أو ترقية الباقة متاح لمدير الشركة فقط."
            : "Read-only view: only the Company Admin can change or upgrade the plan."}
        </div>
      )}

      {/* 3 Plan Cards (Free + Pro + Enterprise) */}
      <div className="grid lg:grid-cols-3 gap-5 items-stretch">
        {plans.map((plan) => {
          const isCurrent = currentPlan.planCode === plan.planCode;
          const isFree = plan.planCode === "free";
          const displayPrice = isFree
            ? 0
            : billingCycle === "annual"
            ? Math.round(plan.priceAnnual / 12)
            : plan.priceMonthly;
          const features = isAr
            ? plan.marketing?.featuresAr || []
            : plan.marketing?.featuresEn || [];
          const isHighlighted = Boolean(plan.marketing?.highlighted);

          const isSubscribing = submittingKey === `${plan.planCode}:subscribe`;
          const isStartingTrial = submittingKey === `${plan.planCode}:start_trial`;

          return (
            <div
              key={plan.id}
              className={`rounded-3xl p-6 flex flex-col justify-between transition-all ${
                isCurrent
                  ? "bg-slate-900 border-2 border-emerald-500/70 shadow-xl"
                  : isHighlighted
                  ? "bg-slate-900 border-2 border-[#6C00FF] shadow-xl shadow-[#6C00FF]/15"
                  : "bg-slate-900 border border-slate-800"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-base font-black text-white">
                    {isAr ? plan.planNameAr : plan.planNameEn}
                  </h3>
                  {isCurrent ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-black shrink-0">
                      {isTrial
                        ? isAr
                          ? "تجربة حالية"
                          : "Current Trial"
                        : isAr
                        ? "باقتك الحالية"
                        : "Current Plan"}
                    </span>
                  ) : plan.marketing?.badgeAr ? (
                    <span className="px-2.5 py-1 rounded-full bg-[#6C00FF]/15 border border-[#6C00FF]/35 text-violet-300 text-[10px] font-black shrink-0">
                      {isAr ? plan.marketing.badgeAr : plan.marketing.badgeEn}
                    </span>
                  ) : null}
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed min-h-[34px]">
                  {isAr ? plan.marketing?.taglineAr : plan.marketing?.taglineEn}
                </p>

                <div className="mt-5 pb-5 border-b border-slate-800">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-black text-white">
                      {isFree
                        ? isAr
                          ? "مجاناً"
                          : "Free"
                        : displayPrice.toLocaleString("en-US")}
                    </span>
                    {!isFree && (
                      <span className="text-xs text-slate-400 font-bold">
                        {isAr ? "ج.م / شهرياً" : "EGP / mo"}
                      </span>
                    )}
                  </div>
                  {!isFree && billingCycle === "annual" && (
                    <div className="text-[11px] text-emerald-400 font-semibold mt-1">
                      {isAr
                        ? `فوترة سنوية: ${plan.priceAnnual.toLocaleString("en-US")} ج.م / سنة`
                        : `Billed annually: ${plan.priceAnnual.toLocaleString("en-US")} EGP / yr`}
                    </div>
                  )}
                </div>

                <ul className="space-y-2.5 my-5">
                  {features.map((feat, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-slate-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-2">
                {!isFree && (!isCurrent || !isTrial) && (
                  <button
                    type="button"
                    disabled={!canManageSubscription || Boolean(submittingKey)}
                    onClick={() => handlePlanAction(plan.planCode, "start_trial")}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-[#6C00FF]/40 text-violet-300 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
                  >
                    {isStartingTrial ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isAr
                        ? `تجربة مجانية لمدة ${DEFAULT_TRIAL_DAYS} يوم`
                        : `Try Free for ${DEFAULT_TRIAL_DAYS} Days`}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={
                    !canManageSubscription ||
                    Boolean(submittingKey) ||
                    (isCurrent && !isTrial && (isFree || subscription?.billingCycle === billingCycle))
                  }
                  onClick={() => handlePlanAction(plan.planCode, "subscribe")}
                  className={`w-full py-3 px-4 rounded-xl font-black text-xs flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50 ${
                    isHighlighted
                      ? "bg-[#6C00FF] hover:bg-[#5B00D9] text-white shadow-lg shadow-[#6C00FF]/30"
                      : "bg-slate-800 hover:bg-[#6C00FF] text-white border border-slate-700"
                  }`}
                >
                  {isSubscribing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Zap className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isCurrent && !isTrial && (isFree || subscription?.billingCycle === billingCycle)
                      ? isAr
                        ? "الباقة الحالية مفعّلة"
                        : "Active Current Plan"
                      : isFree
                      ? isAr
                        ? "التحويل إلى الباقة المجانية"
                        : "Switch to Free Plan"
                      : isCurrent && isTrial
                      ? isAr
                        ? "تأكيد الاشتراك وتفعيل الباقة"
                        : "Confirm & Activate Paid Plan"
                      : isAr
                      ? "الاشتراك وتفعيل هذه الباقة"
                      : "Subscribe to This Plan"}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Subscription History Log */}
      {history.length > 0 && (
        <div className="rounded-3xl bg-slate-900 border border-slate-800 p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-black text-white">
            <History className="w-4 h-4 text-violet-400" />
            <span>{isAr ? "سجل الاشتراكات والتغييرات" : "Subscription History"}</span>
          </div>
          <div className="divide-y divide-slate-800/80">
            {history.map((item) => (
              <div
                key={item.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="text-slate-200 font-semibold">{item.notes}</div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-violet-300 text-[10px] font-bold">
                    {item.newStatus}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">
                    {new Date(item.createdAt).toLocaleDateString(isAr ? "ar-EG" : "en-US")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
