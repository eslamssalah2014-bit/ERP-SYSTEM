"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useERP } from "@/context/erp-context";
import BrandLogo from "@/components/layout/BrandLogo";
import { Button } from "@/components/ui/primitives/Button";
import { Input, FieldLabel } from "@/components/ui/primitives/Input";
import { SlantedDash } from "@/components/ui/primitives/BrandMotifs";
import { WarningCircle, ArrowLeft, Sun, Moon } from "@phosphor-icons/react";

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
  const { refreshData, theme, setTheme } = useERP();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(
    urlError === "google_not_configured"
      ? "تسجيل الدخول عبر Google يتطلب ضبط GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في الخادم. يمكنك الدخول بالبريد وكلمة المرور الآن."
      : ""
  );

  const resolveDestination = (platformRole: string) => {
    if (PLATFORM_STAFF_ROLES.has(platformRole)) {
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
      setError("تعذر الاتصال بالخادم.");
      setLoading(false);
    }
  };

  return (
    <div dir="rtl" className="w-full max-w-md space-y-5">
      <div className="flex items-center justify-between">
        <Link href="/welcome">
          <BrandLogo size="md" />
        </Link>
        <button
          type="button"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          title={theme === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
          className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
        >
          {theme === "dark" ? <Sun size={16} weight="regular" /> : <Moon size={16} weight="regular" />}
        </button>
      </div>

      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-lg)] p-6 space-y-5">
        <div className="space-y-1.5">
          <h1 className="text-[20px] font-semibold text-[var(--text-primary)]">
            تسجيل الدخول
          </h1>
          <div className="flex items-center gap-2">
            <SlantedDash width={24} />
            <p className="text-[13px] text-[var(--text-secondary)]">
              أدخل البريد الإلكتروني وكلمة المرور للوصول إلى حساب شركتك
            </p>
          </div>
        </div>

        {error && (
          <div className="px-3 py-2.5 rounded-[var(--radius-sm)] bg-[var(--negative-subtle)] text-[var(--negative)] text-[12px] flex items-start gap-2">
            <WarningCircle size={16} weight="regular" className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-3.5">
          <div>
            <FieldLabel required>البريد الإلكتروني</FieldLabel>
            <Input
              type="email"
              required
              autoComplete="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="text-start"
            />
          </div>

          <div>
            <FieldLabel required>كلمة المرور</FieldLabel>
            <Input
              type="password"
              required
              autoComplete="current-password"
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="text-start"
            />
          </div>

          <Button type="submit" variant="primary" loading={loading} className="w-full h-9">
            <span>{loading ? "جاري تسجيل الدخول..." : "تسجيل الدخول"}</span>
            {!loading && <ArrowLeft size={15} weight="regular" />}
          </Button>
        </form>

        <div className="flex items-center gap-3 text-[12px] text-[var(--text-muted)]">
          <div className="flex-1 h-px bg-[var(--border)]" />
          <span>أو</span>
          <div className="flex-1 h-px bg-[var(--border)]" />
        </div>

        <a href="/api/saas/auth/google?mode=login" className="block">
          <Button variant="secondary" className="w-full h-9">
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
            </svg>
            <span>المتابعة بحساب Google</span>
          </Button>
        </a>

        <div className="pt-4 border-t border-[var(--border)] flex flex-col items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
          <div>
            ليس لديك حساب شركة بعد؟{" "}
            <Link href="/signup?plan=professional&trial=1" className="text-[var(--brand)] font-semibold hover:underline">
              إنشاء حساب شركة
            </Link>
          </div>
          <Link href="/welcome" className="text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            العودة إلى الصفحة الرئيسية
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-[var(--text-secondary)] text-[13px]">
          جاري التحميل...
        </div>
      }
    >
      <CentralLoginContent />
    </Suspense>
  );
}
