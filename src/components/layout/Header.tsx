"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useERP } from "@/context/erp-context";
import { cn } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import { Button } from "@/components/ui/primitives/Button";
import { Input, FieldLabel } from "@/components/ui/primitives/Input";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import {
  MagnifyingGlass,
  Sun,
  Moon,
  Buildings,
  CalendarBlank,
  CaretDown,
  Check,
  SignOut,
  Key,
  Bell,
  Stack,
} from "@phosphor-icons/react";

const FISCAL_PERIODS = [
  { value: "2026", labelAr: "السنة المالية 2026", labelEn: "FY 2026" },
  { value: "2025", labelAr: "السنة المالية 2025", labelEn: "FY 2025" },
  { value: "2024", labelAr: "السنة المالية 2024", labelEn: "FY 2024" },
];

export default function Header({ onOpenSearch }: { onOpenSearch?: () => void }) {
  const router = useRouter();
  const {
    organization,
    branches,
    activeBranchId,
    setActiveBranchId,
    currentUser,
    isPlatformAdmin,
    locale,
    setLocale,
    theme,
    setTheme,
    fiscalPeriod,
    setFiscalPeriod,
    notifications,
    markNotificationRead,
    refreshData,
    isDbConnected,
    isLoadingData,
  } = useERP();

  const [openMenu, setOpenMenu] = useState<
    "company" | "branch" | "period" | "notif" | "user" | null
  >(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pwForm, setPwForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [pwStatus, setPwStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

  const [tenantAuthInfo, setTenantAuthInfo] = useState<{
    activeCompany?: {
      id: string;
      companyCode: string;
      companyName: string;
      companySlug: string;
    };
    memberships?: Array<{
      companyId: string;
      companyCode: string;
      companyName: string;
      companySlug: string;
      companyStatus: string;
      roleCode: string;
    }>;
    user?: { fullName: string; email: string; platformRole: string };
  } | null>(null);

  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    const syncAuth = () => {
      fetch("/api/saas/auth", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.authenticated) setTenantAuthInfo(data);
        })
        .catch(() => {});
    };
    syncAuth();
    window.addEventListener("sanad_company_switched", syncAuth);
    return () => window.removeEventListener("sanad_company_switched", syncAuth);
  }, []);

  const isAr = locale === "ar";
  const unreadNotifs = notifications.filter((n) => !n.read);
  const activeBranch = branches.find((b) => b.id === activeBranchId) || branches[0];
  const isSuperAdmin =
    isPlatformAdmin ||
    tenantAuthInfo?.user?.platformRole === "super_admin" ||
    tenantAuthInfo?.user?.platformRole === "platform_admin";
  const canSwitchCompanies =
    isSuperAdmin || (tenantAuthInfo?.memberships?.length || 0) > 1;
  const companyLabel =
    (isAr ? organization?.nameAr : organization?.nameEn) ||
    tenantAuthInfo?.activeCompany?.companyName ||
    (isLoadingData ? "..." : "—");

  const formatUserRoleLabel = (role: string) => {
    if (isSuperAdmin) return isAr ? "مدير المنصة" : "Platform Admin";
    const labels: Record<string, { ar: string; en: string }> = {
      tenant_admin: { ar: "مدير الشركة", en: "Company Admin" },
      company_admin: { ar: "مدير الشركة", en: "Company Admin" },
      accountant: { ar: "محاسب مالي", en: "Accountant" },
      inventory_manager: { ar: "أمين مستودع", en: "Storekeeper" },
      sales_rep: { ar: "مندوب مبيعات", en: "Sales Rep" },
      cashier: { ar: "كاشير", en: "Cashier" },
      viewer: { ar: "مراقب", en: "Viewer" },
    };
    const match = labels[role];
    return match ? (isAr ? match.ar : match.en) : role.replace("_", " ");
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/saas/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } catch {}
    setOpenMenu(null);
    router.replace("/login");
  };

  const handleSwitchCompany = async (companyId: string) => {
    try {
      const res = await fetch("/api/saas/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "switch_company", companyId }),
      });
      const data = await res.json();
      if (data.success) {
        setOpenMenu(null);
        const refreshed = await fetch("/api/saas/auth", { cache: "no-store" }).then((r) =>
          r.json()
        );
        if (refreshed?.authenticated) setTenantAuthInfo(refreshed);
        await refreshData(true);
      }
    } catch {}
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwStatus(null);
    if (pwForm.newPassword.length < 8) {
      setPwStatus({
        type: "error",
        text: isAr
          ? "كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف"
          : "New password must be at least 8 characters",
      });
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwStatus({
        type: "error",
        text: isAr ? "كلمة المرور وتأكيدها غير متطابقتين" : "Passwords do not match",
      });
      return;
    }
    setPwSaving(true);
    try {
      const res = await fetch("/api/saas/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_password",
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setPwStatus({
          type: "success",
          text: isAr ? "تم تحديث كلمة المرور" : "Password updated",
        });
        setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
        setTimeout(() => {
          setShowPasswordModal(false);
          setPwStatus(null);
        }, 900);
      } else {
        setPwStatus({
          type: "error",
          text: data.error || (isAr ? "تعذر تغيير كلمة المرور" : "Failed"),
        });
      }
    } catch {
      setPwStatus({ type: "error", text: isAr ? "تعذر الاتصال بالخادم" : "Network error" });
    } finally {
      setPwSaving(false);
    }
  };

  const activePeriodObj =
    FISCAL_PERIODS.find((p) => p.value === fiscalPeriod) || FISCAL_PERIODS[0];

  return (
    <>
      <header
        ref={headerRef}
        className="h-[var(--topbar-height)] bg-[var(--bg-surface)] border-b border-[var(--border)] px-4 flex items-center justify-between gap-3 sticky top-0 z-30 shrink-0"
      >
        {/* Start Controls: Global Search + Company/Branch + Fiscal Period */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className="h-8 w-52 sm:w-64 px-2.5 bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] border border-[var(--border)] rounded-[var(--radius-sm)] flex items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)] transition-colors duration-[120ms] cursor-pointer"
          >
            <span className="flex items-center gap-1.5 truncate">
              <MagnifyingGlass size={15} weight="regular" className="shrink-0" />
              <span className="truncate">
                {isAr ? "بحث سريع في الفواتير والأصناف..." : "Search invoices, SKUs..."}
              </span>
            </span>
            <BdiCode className="text-[10px] px-1 py-0.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border)] text-[var(--text-secondary)] shrink-0">
              Ctrl+K
            </BdiCode>
          </button>

          {/* Company Display / Multi-Company Switcher (ONLY in Top Bar) */}
          {canSwitchCompanies ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "company" ? null : "company")}
                className="h-8 px-2.5 bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-primary)] cursor-pointer transition-colors duration-[120ms]"
              >
                <Stack size={15} weight="regular" className="text-[var(--brand)] shrink-0" />
                <span className="max-w-[160px] truncate">{companyLabel}</span>
                <CaretDown size={12} weight="regular" className="text-[var(--text-secondary)]" />
              </button>

              {openMenu === "company" && (
                <div className="absolute start-0 mt-1.5 w-64 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] shadow-[var(--shadow-pop)] py-1 z-50">
                  <div className="px-3 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] border-b border-[var(--border)]">
                    {isAr ? "تبديل الشركة النشطة" : "Switch Company"}
                  </div>
                  <div className="max-h-60 overflow-y-auto py-1">
                    {(tenantAuthInfo?.memberships || []).map((m) => {
                      const active = m.companyId === tenantAuthInfo?.activeCompany?.id;
                      return (
                        <button
                          key={m.companyId}
                          type="button"
                          onClick={() => handleSwitchCompany(m.companyId)}
                          className={cn(
                            "w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[13px] text-start transition-colors cursor-pointer",
                            active
                              ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium"
                              : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          )}
                        >
                          <span className="truncate">{m.companyName}</span>
                          {active && <Check size={14} weight="bold" className="shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-1.5 h-8 px-2.5 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] text-[12px] font-medium text-[var(--text-primary)] max-w-[180px]">
              <Buildings size={14} weight="regular" className="text-[var(--text-secondary)] shrink-0" />
              <span className="truncate">{companyLabel}</span>
            </div>
          )}

          {/* Branch Selector */}
          {branches.length > 0 && (
            <div className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "branch" ? null : "branch")}
                className="h-8 px-2.5 bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-[120ms]"
              >
                <Buildings size={15} weight="regular" className="shrink-0" />
                <span className="max-w-[120px] truncate">
                  {activeBranch ? (isAr ? activeBranch.nameAr : activeBranch.nameEn) : "—"}
                </span>
                <CaretDown size={12} weight="regular" />
              </button>

              {openMenu === "branch" && (
                <div className="absolute start-0 mt-1.5 w-52 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] shadow-[var(--shadow-pop)] py-1 z-50">
                  {branches.map((b) => {
                    const active = b.id === activeBranchId;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setActiveBranchId(b.id);
                          setOpenMenu(null);
                        }}
                        className={cn(
                          "w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[13px] text-start cursor-pointer",
                          active
                            ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium"
                            : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        )}
                      >
                        <span className="truncate">{isAr ? b.nameAr : b.nameEn}</span>
                        {active && <Check size={14} weight="bold" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Fiscal Period Selector */}
          <div className="relative hidden lg:block">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === "period" ? null : "period")}
              className="h-8 px-2.5 bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-[120ms]"
            >
              <CalendarBlank size={15} weight="regular" className="shrink-0" />
              <BdiCode>{isAr ? activePeriodObj.labelAr : activePeriodObj.labelEn}</BdiCode>
              <CaretDown size={12} weight="regular" />
            </button>

            {openMenu === "period" && (
              <div className="absolute start-0 mt-1.5 w-44 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] shadow-[var(--shadow-pop)] py-1 z-50">
                {FISCAL_PERIODS.map((p) => {
                  const active = p.value === fiscalPeriod;
                  return (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => {
                        setFiscalPeriod(p.value);
                        setOpenMenu(null);
                      }}
                      className={cn(
                        "w-full px-3 py-1.5 flex items-center justify-between text-[12px] cursor-pointer",
                        active
                          ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-medium"
                          : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                      )}
                    >
                      <BdiCode>{isAr ? p.labelAr : p.labelEn}</BdiCode>
                      {active && <Check size={14} weight="bold" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* End Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div
            title={
              isDbConnected
                ? isAr
                  ? "قاعدة البيانات متصلة"
                  : "Database connected"
                : isAr
                ? "جاري الاتصال"
                : "Connecting"
            }
            className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg-surface)]"
          >
            <span
              className={cn(
                "w-2 h-2 rounded-full",
                isDbConnected ? "bg-[var(--positive)]" : "bg-[var(--warning)]"
              )}
            />
          </div>

          <button
            type="button"
            onClick={() => setLocale(isAr ? "en" : "ar")}
            className="h-8 px-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[12px] font-mono font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-[120ms]"
          >
            {isAr ? "EN" : "عربي"}
          </button>

          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            title={
              theme === "dark"
                ? isAr
                  ? "الوضع النهاري"
                  : "Light mode"
                : isAr
                ? "الوضع الليلي"
                : "Dark mode"
            }
            className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-[120ms]"
          >
            {theme === "dark" ? (
              <Sun size={16} weight="regular" />
            ) : (
              <Moon size={16} weight="regular" />
            )}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === "notif" ? null : "notif")}
              aria-label={isAr ? "التنبيهات" : "Notifications"}
              className="relative h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-[120ms]"
            >
              <Bell size={16} weight="regular" />
              {unreadNotifs.length > 0 && (
                <span className="absolute top-1.5 end-1.5 w-1.5 h-1.5 rounded-full bg-[var(--negative)]" />
              )}
            </button>

            {openMenu === "notif" && (
              <div className="absolute end-0 mt-1.5 w-72 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] shadow-[var(--shadow-pop)] overflow-hidden z-50">
                <div className="px-3 py-2 border-b border-[var(--border)] text-[12px] font-semibold text-[var(--text-primary)]">
                  {isAr ? "التنبيهات" : "Notifications"} (<BdiCode>{unreadNotifs.length}</BdiCode>)
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-[var(--border)]">
                  {notifications.length === 0 ? (
                    <div className="p-4 text-center text-[12px] text-[var(--text-secondary)]">
                      {isAr ? "لا توجد تنبيهات" : "No notifications"}
                    </div>
                  ) : (
                    notifications.slice(0, 8).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => markNotificationRead(n.id)}
                        className="w-full px-3 py-2 text-start hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                      >
                        <div className="text-[12px] font-medium text-[var(--text-primary)]">
                          {n.titleAr || n.titleEn}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                          {n.messageAr || n.messageEn}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === "user" ? null : "user")}
              className="h-8 ps-1.5 pe-2.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] flex items-center gap-2 cursor-pointer transition-colors duration-[120ms]"
            >
              <span className="w-5 h-5 rounded-[var(--radius-sm)] bg-[var(--brand-subtle)] text-[var(--brand)] text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                {(currentUser?.name || "U").charAt(0)}
              </span>
              <span className="hidden sm:inline text-[12px] font-medium text-[var(--text-primary)] max-w-[110px] truncate">
                {currentUser?.name || "..."}
              </span>
              <CaretDown size={12} weight="regular" className="text-[var(--text-secondary)]" />
            </button>

            {openMenu === "user" && (
              <div className="absolute end-0 mt-1.5 w-56 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] shadow-[var(--shadow-pop)] py-1 z-50">
                <div className="px-3 py-2 border-b border-[var(--border)]">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                    {currentUser?.name}
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)] truncate">
                    {formatUserRoleLabel(currentUser?.role || "")}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setShowPasswordModal(true);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2 text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <Key size={15} weight="regular" className="text-[var(--text-secondary)]" />
                  <span>{isAr ? "تغيير كلمة المرور" : "Change Password"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full px-3 py-2 flex items-center gap-2 text-[13px] text-[var(--negative)] hover:bg-[var(--negative-subtle)] cursor-pointer border-t border-[var(--border)]"
                >
                  <SignOut size={15} weight="regular" className="icon-directional" />
                  <span>{isAr ? "تسجيل الخروج" : "Sign Out"}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <Modal
        isOpen={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
        title={isAr ? "تغيير كلمة المرور" : "Change Password"}
        maxWidth="sm"
      >
        <form onSubmit={handleChangePassword} className="space-y-3">
          {pwStatus && (
            <div
              className={cn(
                "px-3 py-2 rounded-[var(--radius-sm)] text-[12px]",
                pwStatus.type === "success"
                  ? "bg-[var(--positive-subtle)] text-[var(--positive)]"
                  : "bg-[var(--negative-subtle)] text-[var(--negative)]"
              )}
            >
              {pwStatus.text}
            </div>
          )}
          <div>
            <FieldLabel required>{isAr ? "كلمة المرور الحالية" : "Current Password"}</FieldLabel>
            <Input
              type="password"
              required
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
            />
          </div>
          <div>
            <FieldLabel required>{isAr ? "كلمة المرور الجديدة" : "New Password"}</FieldLabel>
            <Input
              type="password"
              required
              minLength={8}
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
            />
          </div>
          <div>
            <FieldLabel required>{isAr ? "تأكيد كلمة المرور" : "Confirm Password"}</FieldLabel>
            <Input
              type="password"
              required
              minLength={8}
              value={pwForm.confirmPassword}
              onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <Button variant="secondary" onClick={() => setShowPasswordModal(false)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button variant="primary" type="submit" loading={pwSaving}>
              {isAr ? "حفظ" : "Save"}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
