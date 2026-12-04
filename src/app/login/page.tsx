"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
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
  const urlError = searchParams.get("error") || "";
  const { refreshData } = useERP();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(
    urlError === "google_not_configured"
      ? "تسجيل الدخول عبر Google يحتاج إلى إضافة GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في إعدادات الخادم (Render). يمكنك الدخول بالبريد وكلمة المرور الآن."
      : ""
  );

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
            أدخل بيانات حسابك للوصول إلى النظام المحاسبي وإدارة الأعمال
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

      <div className="flex items-center gap-3 text-[11px] text-slate-500">
        <div className="flex-1 h-px bg-slate-800" />
        <span>أو</span>
        <div className="flex-1 h-px bg-slate-800" />
      </div>

      <a
        href="/api/saas/auth/google?mode=login"
        className="w-full py-2.5 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 hover:border-violet-500/60 text-white font-bold text-xs flex items-center justify-center gap-2.5 transition-all"
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.28v3.09A12 12 0 0 0 12 24Z" />
          <path fill="#FBBC05" d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.63H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.37l4-3.09Z" />
          <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.63l4 3.09C6.23 6.88 8.88 4.77 12 4.77Z" />
        </svg>
        <span>المتابعة بحساب Google</span>
      </a>

      <div className="pt-4 border-t border-slate-800 flex flex-col items-center gap-2 text-xs text-slate-400">
        <div>
          ليس لديك حساب شركة بعد؟{" "}
          <Link href="/signup?plan=professional&trial=1" className="text-violet-400 hover:text-violet-300 font-black">
            أنشئ شركتك وجرّب 14 يوم مجاناً
          </Link>
        </div>
        <Link href="/welcome" className="text-[11px] text-slate-500 hover:text-slate-300">
          ← العودة إلى الموقع الرسمي لمخالصة
        </Link>
      </div>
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
