"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useERP } from "@/context/erp-context";
import {
  ShieldCheck,
  Building2,
  Lock,
  Mail,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Layers,
  ShieldAlert,
} from "lucide-react";

interface CompanyMembershipItem {
  companyId: string;
  companyCode: string;
  companyName: string;
  companySlug: string;
  companyStatus: string;
  roleCode: string;
}

function CentralLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/";
  const { refreshData } = useERP();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState<"credentials" | "company_selector">("credentials");
  const [memberships, setMemberships] = useState<CompanyMembershipItem[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [loggedUser, setLoggedUser] = useState<{ fullName: string; email: string; platformRole: string } | null>(null);

  useEffect(() => {
    fetch("/api/saas/auth", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.authenticated && data?.memberships?.length > 0) {
          setLoggedUser(data.user);
          setMemberships(data.memberships);
          setSelectedCompanyId(data.activeCompany?.id || data.memberships[0].companyId);
        }
      })
      .catch(() => {});
  }, []);

  const safeRedirectTarget = (target: string) => {
    if (!target || !target.startsWith("/") || target.startsWith("//") || target.startsWith("/login")) {
      return "/";
    }
    return target;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/saas/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", email: email.trim(), password }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "بيانات الدخول غير صحيحة");
        setLoading(false);
        return;
      }

      setLoggedUser(data.user);
      setMemberships(data.memberships || []);
      setSelectedCompanyId(data.activeCompany?.id || data.memberships?.[0]?.companyId || "");

      if ((data.memberships || []).length > 1) {
        setStep("company_selector");
        setLoading(false);
      } else {
        await refreshData();
        router.replace(safeRedirectTarget(nextPath));
      }
    } catch {
      setError("حدث خطأ في الاتصال بالخادم المركزي.");
      setLoading(false);
    }
  };

  const handleEnterCompany = async (companyId: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/saas/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "switch_company", companyId }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "تعذر الدخول إلى الشركة المحددة.");
        setLoading(false);
        return;
      }
      await refreshData();
      router.replace(safeRedirectTarget(nextPath));
    } catch {
      setError("تعذر تبديل سياق الشركة.");
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-xl bg-slate-900/95 border border-slate-800 rounded-3xl p-8 shadow-2xl space-y-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-5">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-emerald-950/60">
            <ShieldCheck className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-black text-white">
              بوابة المصادقة المركزية – Sanad SaaS Cloud
            </h1>
            <p className="text-xs text-slate-400">
              تسجيل دخول موحد وآمن مع قاعدة بيانات مستقلة ومعزولة لكل شركة
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-mono font-bold">
          v2.5.0 SaaS
        </span>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {step === "credentials" ? (
        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              البريد الإلكتروني (Email)
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute right-3.5 top-3" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-4 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                placeholder="name@company.com"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              كلمة المرور (Password)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute right-3.5 top-3" />
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-4 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                placeholder="••••••••"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 gap-3">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-3 px-5 bg-gradient-to-r from-emerald-600 to-teal-500 hover:opacity-95 text-white font-bold text-xs rounded-xl shadow-lg shadow-emerald-950/60 flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{loading ? "جاري التحقق من الهوية المركزية..." : "تسجيل الدخول"}</span>
              <ArrowLeft className="w-4 h-4" />
            </button>

            {memberships.length > 0 && (
              <button
                type="button"
                onClick={() => setStep("company_selector")}
                className="py-3 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 cursor-pointer"
              >
                اختيار الشركة ({memberships.length})
              </button>
            )}
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-slate-950/80 p-3.5 rounded-2xl border border-slate-800">
            <div>
              <div className="text-xs font-bold text-white">{loggedUser?.fullName}</div>
              <div className="text-[11px] text-slate-400 font-mono">{loggedUser?.email}</div>
            </div>
            <button
              onClick={() => setStep("credentials")}
              className="text-xs text-sky-400 hover:underline font-semibold cursor-pointer"
            >
              تغيير الحساب
            </button>
          </div>

          <div className="text-xs font-bold text-slate-300 flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-400" />
            <span>اختر الشركة للاتصال بقاعدة البيانات المخصصة لها:</span>
          </div>

          <div className="space-y-2.5 max-h-72 overflow-y-auto">
            {memberships.map((m) => {
              const isSuspended = m.companyStatus === "suspended";
              const isSelected = selectedCompanyId === m.companyId;
              return (
                <div
                  key={m.companyId}
                  onClick={() => !isSuspended && setSelectedCompanyId(m.companyId)}
                  className={
                    "p-4 rounded-2xl border transition-all flex items-center justify-between " +
                    (isSuspended
                      ? "bg-slate-950/40 border-rose-900/40 opacity-60 cursor-not-allowed"
                      : isSelected
                      ? "bg-indigo-950/40 border-indigo-500 cursor-pointer"
                      : "bg-slate-950/70 border-slate-800 hover:border-slate-700 cursor-pointer")
                  }
                >
                  <div className="flex items-center gap-3">
                    <Building2 className={isSelected ? "w-5 h-5 text-indigo-400" : "w-5 h-5 text-slate-400"} />
                    <div>
                      <div className="text-xs font-bold text-white">{m.companyName}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {m.companyCode} • Slug: {m.companySlug} • Role: {m.roleCode}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={
                        "px-2 py-0.5 rounded-full text-[10px] font-bold " +
                        (m.companyStatus === "active"
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-rose-500/15 text-rose-400")
                      }
                    >
                      {m.companyStatus === "active" ? "نشطة (Active)" : "موقوفة (Suspended)"}
                    </span>
                    {isSelected && <CheckCircle2 className="w-4 h-4 text-indigo-400" />}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              onClick={() => handleEnterCompany(selectedCompanyId)}
              disabled={loading || !selectedCompanyId}
              className="flex-1 py-3 px-5 bg-gradient-to-r from-indigo-600 to-emerald-600 hover:opacity-95 text-white font-bold text-xs rounded-xl shadow-lg cursor-pointer"
            >
              {loading ? "جاري ربط قاعدة بيانات الشركة..." : "الدخول إلى النظام المحاسبي للشركة المختارة"}
            </button>

            {loggedUser?.platformRole === "super_admin" && (
              <button
                onClick={() => router.push("/super-admin")}
                className="py-3 px-4 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                <span>بوابة إدارة المنصة</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function CentralLoginPage() {
  return (
    <Suspense fallback={<div className="text-slate-300 text-xs font-bold">جاري تحميل بوابة الدخول...</div>}>
      <CentralLoginContent />
    </Suspense>
  );
}
