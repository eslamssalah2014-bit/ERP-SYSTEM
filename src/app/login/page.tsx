"use client";

import React, { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useERP } from "@/context/erp-context";
import BrandLogo from "@/components/layout/BrandLogo";
import {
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
      await refreshData(true);
      router.replace(destination);
    } catch {
      setError("حدث خطأ في الاتصال بالخادم المركزي.");
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md bg-slate-900/95 border border-[#6C00FF]/30 rounded-3xl p-8 shadow-2xl shadow-[#6C00FF]/15 space-y-6">
      <div className="flex flex-col items-center text-center border-b border-slate-800 pb-6 space-y-3">
        <BrandLogo size="lg" className="px-4 py-2" />
        <div>
          <h1 className="text-lg font-black text-white">
            تسجيل الدخول – مخالصة السحابية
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
            <Mail className="w-4 h-4 text-violet-400/80 absolute right-3.5 top-3" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#7C22FF]"
              placeholder="name@company.com"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-300 mb-1.5">
            كلمة المرور
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-violet-400/80 absolute right-3.5 top-3" />
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#7C22FF]"
              placeholder="••••••••"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 px-5 bg-[#6C00FF] hover:bg-[#5B00D9] text-white font-bold text-xs rounded-xl shadow-lg shadow-[#6C00FF]/30 flex items-center justify-center gap-2 cursor-pointer mt-2 transition-all"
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
