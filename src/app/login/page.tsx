"use client";

import React, { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useERP } from "@/context/erp-context";
import {
  ShieldCheck,
  Lock,
  Mail,
  ArrowLeft,
  AlertTriangle,
} from "lucide-react";

const PLATFORM_STAFF_ROLES = new Set([
  "super_admin",
  "platform_admin",
  "support_admin",
  "billing_admin",
]);

function CentralLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "";
  const { refreshData } = useERP();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const resolveDestination = (platformRole: string) => {
    const isPlatformAdmin = PLATFORM_STAFF_ROLES.has(platformRole);
    if (isPlatformAdmin) {
      if (nextPath && nextPath.startsWith("/super-admin")) return nextPath;
      return "/super-admin";
    }
    if (
      nextPath &&
      nextPath.startsWith("/") &&
      !nextPath.startsWith("//") &&
      !nextPath.startsWith("/login") &&
      !nextPath.startsWith("/super-admin")
    ) {
      return nextPath;
    }
    return "/";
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

      const destination = resolveDestination(data.user?.platformRole || "standard_user");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("sanad_company_switched"));
      }
      await refreshData();
      router.replace(destination);
    } catch {
      setError("حدث خطأ في الاتصال بالخادم المركزي.");
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md bg-slate-900/95 border border-slate-800 rounded-3xl p-8 shadow-2xl space-y-6">
      <div className="flex flex-col items-center text-center border-b border-slate-800 pb-6 space-y-3">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-emerald-950/60">
          <ShieldCheck className="w-7 h-7 text-white" />
        </div>
        <div>
          <h1 className="text-xl font-black text-white">
            سند ERP السحابي – تسجيل الدخول
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            أدخل بيانات حسابك للوصول إلى لوحة التحكم المركزية أو نظام شركتك
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleLogin} className="space-y-4">
        <div>
          <label className="block text-xs font-bold text-slate-300 mb-1.5">
            البريد الإلكتروني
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
            كلمة المرور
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

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 px-5 bg-gradient-to-r from-emerald-600 to-teal-500 hover:opacity-95 text-white font-bold text-xs rounded-xl shadow-lg shadow-emerald-950/60 flex items-center justify-center gap-2 cursor-pointer mt-2"
        >
          <span>{loading ? "جاري تسجيل الدخول..." : "تسجيل الدخول"}</span>
          <ArrowLeft className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}

export default function CentralLoginPage() {
  return (
    <Suspense fallback={<div className="text-slate-300 text-xs font-bold">جاري تحميل صفحة تسجيل الدخول...</div>}>
      <CentralLoginContent />
    </Suspense>
  );
}
