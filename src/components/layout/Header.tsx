"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useERP } from "@/context/erp-context";
import { cn } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import { Button } from "@/components/ui/primitives/Button";
import { Input, FieldLabel } from "@/components/ui/primitives/Input";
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
        text: isAr
          ? "كلمة المرور وتأكيدها غير متطابقتين"
          : "Passwords do not match",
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
        className="h-[var(--topbar-height)] bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] px-4 flex items-center justify-between gap-3 sticky top-0 z-30 shrink-0"
      >
        {/* Start Controls: Global Search + Company/Branch/Fiscal Period */}
        <div className="flex items-center gap-2 min-w-0">
          {/* Global Search Trigger */}
          <button
            type="button"
            onClick={onOpenSearch}
            className="h-8 w-56 sm:w-64 px-2.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)] flex items-center justify-between gap-2 text-[12px] text-[var(--fg-muted)] transition-colors duration-[120ms] cursor-pointer"
          >
            <span className="flex items-center gap-1.5 truncate">
              <MagnifyingGlass size={15} weight="regular" className="shrink-0" />
              <span className="truncate">
                {isAr ? "بحث سريع في الفواتير والأصناف..." : "Search invoices, SKUs..."}
              </span>
            </span>
            <kbd className="font-mono text-[10px] px-1 py-0.5 rounded-[3px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--fg-muted)] shrink-0">
              Ctrl+K
            </kbd>
          </button>

          {/* Company Switcher (Only for Platform Admin or multi-company memberships) */}
          {canSwitchCompanies && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "company" ? null : "company")}
                className="h-8 px-2.5 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] flex items-center gap-1.5 text-[12px] font-medium text-[var(--fg-primary)] cursor-pointer transition-colors duration-[120ms]"
              >
                <Stack size={15} weight="regular" className="text-[var(--accent)] shrink-0" />
                <span className="max-w-[140px] truncate">
                  {organization?.nameAr ||
                    tenantAuthInfo?.activeCompany?.companyName ||
                    (isLoadingData ? "..." : "—")}
                </span>
                <CaretDown size={12} weight="regular" className="text-[var(--fg-muted)]" />
              </button>

              {openMenu === "company" && (
                <div className="absolute start-0 mt-1.5 w-64 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] shadow-[var(--shadow-popover)] py-1 z-50">
                  <div className="px-3 py-1.5 text-[11px] font-semibold text-[var(--fg-muted)] border-b border-[var(--border-hairline)]">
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
                            "w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[12px] text-start transition-colors cursor-pointer",
                            active
                              ? "bg-[var(--accent-tint)] text-[var(--accent)] font-semibold"
                              : "text-[var(--fg-primary)] hover:bg-[var(--bg-hover)]"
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
          )}

          {/* Branch Selector */}
          {branches.length > 0 && (
            <div className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "branch" ? null : "branch")}
                className="h-8 px-2.5 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)] flex items-center gap-1.5 text-[12px] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] cursor-pointer transition-colors duration-[120ms]"
              >
                <Buildings size={15} weight="regular" className="shrink-0" />
                <span className="max-w-[110px] truncate">
                  {activeBranch
                    ? isAr
                      ? activeBranch.nameAr
                      : activeBranch.nameEn
                    : "—"}
                </span>
                <CaretDown size={12} weight="regular" className="text-[var(--fg-muted)]" />
              </button>

              {openMenu === "branch" && (
                <div className="absolute start-0 mt-1.5 w-52 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] shadow-[var(--shadow-popover)] py-1 z-50">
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
                          "w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[12px] text-start cursor-pointer",
                          active
                            ? "bg-[var(--accent-tint)] text-[var(--accent)] font-semibold"
                            : "text-[var(--fg-primary)] hover:bg-[var(--bg-hover)]"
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
              className="h-8 px-2.5 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)] flex items-center gap-1.5 text-[12px] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] font-mono tabular-nums cursor-pointer transition-colors duration-[120ms]"
            >
              <CalendarBlank size={15} weight="regular" className="shrink-0" />
              <span>{isAr ? activePeriodObj.labelAr : activePeriodObj.labelEn}</span>
              <CaretDown size={12} weight="regular" className="text-[var(--fg-muted)]" />
            </button>

            {openMenu === "period" && (
              <div className="absolute start-0 mt-1.5 w-44 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] shadow-[var(--shadow-popover)] py-1 z-50">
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
                        "w-full px-3 py-1.5 flex items-center justify-between text-[12px] font-mono tabular-nums cursor-pointer",
                        active
                          ? "bg-[var(--accent-tint)] text-[var(--accent)] font-semibold"
                          : "text-[var(--fg-primary)] hover:bg-[var(--bg-hover)]"
                      )}
                    >
                      <span>{isAr ? p.labelAr : p.labelEn}</span>
                      {active && <Check size={14} weight="bold" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* End Controls: DB Status + Language + Theme + Notifications + User Menu */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* DB Live Status Indicator */}
          <div
            title={
              isDbConnected
                ? isAr
                  ? "قاعدة البيانات متصلة"
                  : "Database connected"
                : isAr
                ? "جاري الاتصال بقاعدة البيانات"
                : "Connecting..."
            }
            className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
          >
            <span
              className={cn(
                "w-2 h-2 rounded-full",
                isDbConnected
                  ? "bg-[var(--semantic-success)]"
                  : "bg-[var(--semantic-warning)]"
              )}
            />
          </div>

          {/* Language Toggle */}
          <button
            type="button"
            onClick={() => setLocale(isAr ? "en" : "ar")}
            className="h-8 px-2 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12px] font-mono font-medium text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] cursor-pointer transition-colors duration-[120ms]"
          >
            {isAr ? "EN" : "عربي"}
          </button>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            title={
              theme === "dark"
                ? isAr
                  ? "التبديل إلى الوضع النهاري"
                  : "Switch to Light Mode"
                : isAr
                ? "التبديل إلى الوضع الليلي"
                : "Switch to Dark Mode"
            }
            className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] cursor-pointer transition-colors duration-[120ms]"
          >
            {theme === "dark" ? (
              <Sun size={16} weight="regular" />
            ) : (
              <Moon size={16} weight="regular" />
            )}
          </button>

          {/* Notifications */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === "notif" ? null : "notif")}
              aria-label={isAr ? "التنبيهات" : "Notifications"}
              className="relative h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] cursor-pointer transition-colors duration-[120ms]"
            >
              <Bell size={16} weight="regular" />
              {unreadNotifs.length > 0 && (
                <span className="absolute top-1.5 end-1.5 w-1.5 h-1.5 rounded-full bg-[var(--semantic-danger)]" />
              )}
            </button>

            {openMenu === "notif" && (
              <div className="absolute end-0 mt-1.5 w-72 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] shadow-[var(--shadow-popover)] overflow-hidden z-50">
                <div className="px-3 py-2 border-b border-[var(--border-hairline)] text-[12px] font-semibold text-[var(--fg-primary)]">
                  {isAr ? "التنبيهات" : "Notifications"} ({unreadNotifs.length})
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-[var(--border-hairline)]">
                  {notifications.length === 0 ? (
                    <div className="p-4 text-center text-[12px] text-[var(--fg-muted)]">
                      {isAr ? "لا توجد تنبيهات" : "No notifications"}
                    </div>
                  ) : (
                    notifications.slice(0, 8).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => markNotificationRead(n.id)}
                        className="w-full px-3 py-2 text-start hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                      >
                        <div className="text-[12px] font-medium text-[var(--fg-primary)]">
                          {n.titleAr || n.titleEn}
                        </div>
                        <div className="text-[11px] text-[var(--fg-muted)] mt-0.5 line-clamp-2">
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
              className="h-8 ps-1.5 pe-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer transition-colors duration-[120ms]"
            >
              <span className="w-5 h-5 rounded-[3px] bg-[var(--accent-tint)] text-[var(--accent)] text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                {(currentUser?.name || "U").charAt(0)}
              </span>
              <div className="hidden sm:block text-start leading-tight">
                <div className="text-[12px] font-medium text-[var(--fg-primary)] max-w-[110px] truncate">
                  {currentUser?.name || "..."}
                </div>
              </div>
              <CaretDown size={12} weight="regular" className="text-[var(--fg-muted)]" />
            </button>

            {openMenu === "user" && (
              <div className="absolute end-0 mt-1.5 w-56 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-lg)] shadow-[var(--shadow-popover)] py-1 z-50">
                <div className="px-3 py-2 border-b border-[var(--border-hairline)]">
                  <div className="text-[13px] font-semibold text-[var(--fg-primary)] truncate">
                    {currentUser?.name}
                  </div>
                  <div className="text-[11px] text-[var(--fg-muted)] truncate">
                    {formatUserRoleLabel(currentUser?.role || "")}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setShowPasswordModal(true);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2 text-[12px] text-[var(--fg-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <Key size={15} weight="regular" className="text-[var(--fg-secondary)]" />
                  <span>{isAr ? "تغيير كلمة المرور" : "Change Password"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full px-3 py-2 flex items-center gap-2 text-[12px] text-[var(--semantic-danger)] hover:bg-[var(--semantic-danger-bg)] cursor-pointer border-t border-[var(--border-hairline)]"
                >
                  <SignOut size={15} weight="regular" className="icon-directional" />
                  <span>{isAr ? "تسجيل الخروج" : "Sign Out"}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Change Password Modal */}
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
                "px-3 py-2 rounded-[var(--radius-sm)] border text-[12px]",
                pwStatus.type === "success"
                  ? "bg-[var(--semantic-success-bg)] border-[var(--semantic-success-border)] text-[var(--semantic-success)]"
                  : "bg-[var(--semantic-danger-bg)] border-[var(--semantic-danger-border)] text-[var(--semantic-danger)]"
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
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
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
