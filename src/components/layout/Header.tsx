"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useERP } from "@/context/erp-context";
import {
  Search, Bell, Globe, Sun, Moon, Building2, Check, Database,
  ChevronDown, AlertTriangle, Info, CheckCircle2, ShieldAlert, Layers, LogIn, LogOut, KeyRound, X
} from "lucide-react";

export default function Header({ onOpenSearch }: { onOpenSearch?: () => void }) {
  const router = useRouter();
  const {
    organization, branches, activeBranchId, setActiveBranchId,
    currentUser, isPlatformAdmin, locale, setLocale,
    theme, setTheme, notifications, markNotificationRead, refreshData,
    isDbConnected, isLoadingData
  } = useERP();

  const [showBranchMenu, setShowBranchMenu] = useState(false);
  const [showCompanyMenu, setShowCompanyMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [pwStatus, setPwStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [pwSaving, setPwSaving] = useState(false);
  const [tenantAuthInfo, setTenantAuthInfo] = useState<{
    activeCompany?: { id: string; companyCode: string; companyName: string; companySlug: string; schemaVersion?: string };
    memberships?: Array<{ companyId: string; companyCode: string; companyName: string; companySlug: string; companyStatus: string; roleCode: string }>;
    user?: { fullName: string; email: string; platformRole: string };
  } | null>(null);

  const handleLogout = async () => {
    try {
      await fetch("/api/saas/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } catch {}
    setShowUserMenu(false);
    router.replace("/login");
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwStatus(null);
    if (pwForm.newPassword.length < 8) {
      setPwStatus({ type: "error", text: isAr ? "يجب ألا تقل كلمة المرور الجديدة عن 8 أحرف" : "New password must be at least 8 characters" });
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwStatus({ type: "error", text: isAr ? "كلمة المرور الجديدة وتأكيدها غير متطابقتين" : "Passwords do not match" });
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
        setPwStatus({ type: "success", text: data.message || "تم تغيير كلمة المرور بنجاح" });
        setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
        setTimeout(() => {
          setShowPasswordModal(false);
          setPwStatus(null);
        }, 1200);
      } else {
        setPwStatus({ type: "error", text: data.error || "تعذر تغيير كلمة المرور" });
      }
    } catch {
      setPwStatus({ type: "error", text: "خطأ في الاتصال بالخادم" });
    } finally {
      setPwSaving(false);
    }
  };

  useEffect(() => {
    const syncAuth = () => {
      fetch("/api/saas/auth", { cache: "no-store" })
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (data?.authenticated) setTenantAuthInfo(data);
        })
        .catch(() => {});
    };
    syncAuth();
    window.addEventListener("sanad_company_switched", syncAuth);
    return () => window.removeEventListener("sanad_company_switched", syncAuth);
  }, []);

  const handleSwitchCompany = async (companyId: string) => {
    try {
      const res = await fetch("/api/saas/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "switch_company", companyId }),
      });
      const data = await res.json();
      if (data.success) {
        setShowCompanyMenu(false);
        const refreshed = await fetch("/api/saas/auth", { cache: "no-store" }).then(r => r.json());
        if (refreshed?.authenticated) setTenantAuthInfo(refreshed);
        await refreshData(true);
      } else {
        alert(data.error || "تعذر التبديل إلى الشركة المطلوبة");
      }
    } catch {
      alert("حدث خطأ أثناء تبديل الشركة");
    }
  };

  const isAr = locale === "ar";
  const unreadNotifs = notifications.filter(n => !n.read);
  const activeBranch = branches.find(b => b.id === activeBranchId) || branches[0];
  const isSuperAdmin =
    isPlatformAdmin ||
    tenantAuthInfo?.user?.platformRole === "super_admin" ||
    tenantAuthInfo?.user?.platformRole === "platform_admin";
  const canSwitchCompanies = isSuperAdmin || (tenantAuthInfo?.memberships?.length || 0) > 1;

  const formatUserRoleLabel = (role: string) => {
    if (isSuperAdmin) return isAr ? "مدير المنصة" : "Platform Admin";
    const labels: Record<string, { ar: string; en: string }> = {
      tenant_admin: { ar: "مدير الشركة", en: "Company Admin" },
      company_admin: { ar: "مدير الشركة", en: "Company Admin" },
      accountant: { ar: "محاسب مالي", en: "Accountant" },
      inventory_manager: { ar: "أمين مستودع", en: "Inventory Manager" },
      sales_rep: { ar: "مندوب مبيعات", en: "Sales Rep" },
      cashier: { ar: "كاشير", en: "Cashier" },
      viewer: { ar: "مراقب", en: "Viewer" },
    };
    const match = labels[role];
    return match ? (isAr ? match.ar : match.en) : role.replace("_", " ");
  };

  return (
    <header className="h-16 bg-slate-900/80 backdrop-blur-md border-b border-slate-800 px-6 flex items-center justify-between sticky top-0 z-30">
      {/* Company Switcher (Only for Platform Admins or Multi-Company Users), Branch Selector & Search Trigger */}
      <div className="flex items-center gap-3">
        {canSwitchCompanies && (
        <div className="relative">
          <button
            onClick={() => setShowCompanyMenu(!showCompanyMenu)}
            className="flex items-center gap-2 px-3 py-1.5 bg-indigo-950/70 hover:bg-indigo-900/70 border border-indigo-500/40 text-indigo-200 text-xs font-bold rounded-lg transition-all cursor-pointer"
            title={isAr ? "تبديل الشركة النشطة (Multi-Tenant Switcher)" : "Switch Active Tenant Company"}
          >
            <Layers className="w-4 h-4 text-indigo-400" />
            <span className="max-w-[170px] truncate">
              {organization?.nameAr || tenantAuthInfo?.activeCompany?.companyName || (isLoadingData ? "..." : "")}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-indigo-400" />
          </button>

          {showCompanyMenu && (
            <div className="absolute top-full mt-2 w-72 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-1.5 z-50 animate-in fade-in zoom-in-95">
              <div className="px-3 py-1.5 text-[11px] text-slate-400 font-bold border-b border-slate-800 flex items-center justify-between">
                <span>{isAr ? "الشركات المرتبطة بحسابك" : "Your Tenant Companies"}</span>
                <span className="text-[10px] font-mono text-indigo-400">
                  {tenantAuthInfo?.activeCompany?.companyCode || "company-001"}
                </span>
              </div>
              <div className="max-h-60 overflow-y-auto py-1 space-y-0.5">
                {(tenantAuthInfo?.memberships || []).map((m) => {
                  const isCurrent = m.companyId === tenantAuthInfo?.activeCompany?.id;
                  const isSuspended = m.companyStatus === "suspended";
                  return (
                    <button
                      key={m.companyId}
                      disabled={isSuspended}
                      onClick={() => handleSwitchCompany(m.companyId)}
                      className={
                        "w-full text-right px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors " +
                        (isCurrent
                          ? "bg-indigo-500/20 text-indigo-300 font-bold"
                          : isSuspended
                          ? "opacity-50 cursor-not-allowed text-slate-500"
                          : "text-slate-300 hover:bg-slate-800 cursor-pointer")
                      }
                    >
                      <div className="truncate">
                        <div className="truncate">{m.companyName}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {m.companyCode} • {m.roleCode} {isSuspended ? "• (موقوفة)" : ""}
                        </div>
                      </div>
                      {isCurrent && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
              <div className="pt-1 mt-1 border-t border-slate-800 flex items-center justify-between px-2 py-1">
                <Link
                  href="/login"
                  onClick={() => setShowCompanyMenu(false)}
                  className="text-[11px] text-sky-400 hover:underline flex items-center gap-1 font-semibold"
                >
                  <LogIn className="w-3 h-3" />
                  <span>{isAr ? "بوابة الدخول المركزية" : "Central Login"}</span>
                </Link>
                {isSuperAdmin && (
                  <Link
                    href="/super-admin"
                    onClick={() => setShowCompanyMenu(false)}
                    className="text-[11px] text-amber-400 hover:underline flex items-center gap-1 font-bold"
                  >
                    <ShieldAlert className="w-3 h-3" />
                    <span>{isAr ? "إدارة المنصة" : "Super Admin"}</span>
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
        )}

        {/* Branch Dropdown */}
        <div className="relative">
          <button
            onClick={() => setShowBranchMenu(!showBranchMenu)}
            className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700/80 border border-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition-all"
          >
            <Building2 className="w-4 h-4 text-emerald-400" />
            <span>{(isAr ? activeBranch?.nameAr : activeBranch?.nameEn) || (isLoadingData ? "..." : "")}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {showBranchMenu && (
            <div className="absolute top-full mt-2 w-56 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl p-1 z-50 animate-in fade-in zoom-in-95">
              <div className="px-3 py-1.5 text-xs text-slate-400 font-medium">
                {isAr ? "اختر الفرع الحالي" : "Select Active Branch"}
              </div>
              {branches.map(b => (
                <button
                  key={b.id}
                  onClick={() => {
                    setActiveBranchId(b.id);
                    setShowBranchMenu(false);
                  }}
                  className={"w-full text-right px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between " + (
                    b.id === activeBranchId
                      ? "bg-emerald-500/20 text-emerald-400"
                      : "text-slate-300 hover:bg-slate-700/50"
                  )}
                >
                  <span>{isAr ? b.nameAr : b.nameEn}</span>
                  {b.id === activeBranchId && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Global Search Bar (Ctrl+K) */}
        <button
          onClick={onOpenSearch}
          className="flex items-center gap-3 px-3 py-1.5 bg-slate-950/60 hover:bg-slate-950 border border-slate-800 text-slate-400 text-xs rounded-xl w-64 justify-between transition-all"
        >
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-500" />
            <span>{isAr ? "بحث عام أو أمر سريعة..." : "Search anything..."}</span>
          </div>
          <kbd className="px-1.5 py-0.5 bg-slate-800 text-slate-400 rounded text-[10px] font-mono border border-slate-700">
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-2">
        {/* Database Connection Status Icon (Icon-only with tooltip) */}
        <div
          title={
            isLoadingData
              ? isAr
                ? "جاري مزامنة قاعدة البيانات..."
                : "Syncing Database..."
              : isDbConnected
              ? isAr
                ? "قاعدة البيانات متصلة"
                : "Cloud DB Live"
              : isAr
              ? "قاعدة البيانات غير متصلة"
              : "Offline"
          }
          className="relative p-2 bg-slate-950/80 border border-slate-800 rounded-lg flex items-center justify-center"
        >
          <Database
            className={
              "w-4 h-4 " +
              (isDbConnected
                ? "text-emerald-400"
                : isLoadingData
                ? "text-amber-400 animate-pulse"
                : "text-slate-500")
            }
          />
          <span
            className={
              "w-2 h-2 rounded-full absolute top-1 right-1 " +
              (isDbConnected
                ? "bg-emerald-400"
                : isLoadingData
                ? "bg-amber-400 animate-pulse"
                : "bg-slate-500")
            }
          />
        </div>

        {/* Language Switch */}
        <button
          onClick={() => setLocale(locale === "ar" ? "en" : "ar")}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800 rounded-lg text-xs font-semibold border border-slate-700/50 transition-colors cursor-pointer"
        >
          <Globe className="w-4 h-4 text-emerald-400" />
          <span>{locale === "ar" ? "English" : "العربية"}</span>
        </button>

        {/* Theme Toggle Icon (Icon-only with tooltip) */}
        <button
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          title={
            theme === "dark"
              ? isAr
                ? "تفعيل الوضع النهاري"
                : "Switch to Light Mode"
              : isAr
              ? "تفعيل الوضع الليلي"
              : "Switch to Dark Mode"
          }
          aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          className="p-2 text-slate-300 hover:bg-slate-800 rounded-lg border border-slate-700/50 transition-colors cursor-pointer flex items-center justify-center"
        >
          {theme === "dark" ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-indigo-600" />
          )}
        </button>

        {/* Notifications Popup */}
        <div className="relative">
          <button
            onClick={() => setShowNotifMenu(!showNotifMenu)}
            className="p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-lg relative transition-colors"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifs.length > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-rose-500 rounded-full animate-pulse" />
            )}
          </button>

          {showNotifMenu && (
            <div className="absolute left-0 mt-2 w-80 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl p-2 z-50 animate-in fade-in">
              <div className="flex items-center justify-between px-3 py-2 border-b border-slate-700">
                <span className="text-xs font-bold text-white">
                  {isAr ? "التنبيهات والإشعارات" : "Notifications"}
                </span>
                <span className="text-[10px] px-2 py-0.5 bg-emerald-500/20 text-emerald-400 rounded-full font-bold">
                  {unreadNotifs.length} {isAr ? "جديد" : "new"}
                </span>
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-700/40">
                {notifications.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">
                    {isAr ? "لا توجد تنبيهات" : "No notifications"}
                  </div>
                ) : (
                  notifications.map(n => (
                    <div
                      key={n.id}
                      onClick={() => markNotificationRead(n.id)}
                      className={"p-3 hover:bg-slate-700/50 cursor-pointer flex gap-3 " + (
                        !n.read ? "bg-slate-700/20" : ""
                      )}
                    >
                      {n.type === "warning" && <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />}
                      {n.type === "info" && <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />}
                      {n.type === "success" && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
                      <div className="flex-1">
                        <div className="text-xs font-semibold text-slate-200">
                          {isAr ? n.titleAr : n.titleEn}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                          {isAr ? n.messageAr : n.messageEn}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Dropdown */}
        <div className="relative border-r border-slate-800 pr-3 mr-1">
          <button
            onClick={() => setShowUserMenu(!showUserMenu)}
            className="flex items-center gap-2.5 hover:opacity-90 transition-opacity"
          >
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-slate-700 to-slate-600 flex items-center justify-center text-xs font-bold text-white border border-slate-600">
              {(tenantAuthInfo?.user?.fullName || currentUser.name || "U").charAt(0)}
            </div>
            <div className="text-right hidden sm:block">
              <div className="text-xs font-bold text-slate-200 leading-tight">
                {tenantAuthInfo?.user?.fullName || currentUser.name || "..."}
              </div>
              <div className="text-[10px] text-emerald-400 font-medium">
                {formatUserRoleLabel(currentUser.role || "")}
              </div>
            </div>
          </button>

          {showUserMenu && (
            <div className="absolute left-0 mt-2 w-64 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl p-1.5 z-50 animate-in fade-in">
              <div className="px-3 py-2.5 border-b border-slate-700 text-xs">
                <div className="font-bold text-white">{tenantAuthInfo?.user?.fullName || currentUser.name}</div>
                <div className="text-[11px] text-slate-400 font-mono">{tenantAuthInfo?.user?.email || currentUser.email}</div>
                <div className="text-[10px] text-emerald-400 mt-1 font-semibold">
                  {formatUserRoleLabel(currentUser.role || "")}
                </div>
              </div>
              <div className="py-1 space-y-1">
                <button
                  onClick={() => {
                    setShowUserMenu(false);
                    setShowPasswordModal(true);
                  }}
                  className="w-full text-right px-3 py-2 rounded-lg text-xs text-slate-200 hover:bg-slate-700/60 flex items-center gap-2 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 text-sky-400" />
                  <span>{isAr ? "تغيير كلمة المرور" : "Change Password"}</span>
                </button>
                <button
                  onClick={handleLogout}
                  className="w-full text-right px-3 py-2 rounded-lg text-xs text-rose-300 hover:bg-rose-500/15 flex items-center gap-2 font-bold cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-400" />
                  <span>{isAr ? "تسجيل الخروج" : "Sign Out"}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Secure Change Password Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-sky-400" />
                <span>{isAr ? "تغيير كلمة المرور المركزية" : "Change Central Password"}</span>
              </h3>
              <button onClick={() => setShowPasswordModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {pwStatus && (
              <div
                className={
                  "p-3 rounded-xl border font-bold " +
                  (pwStatus.type === "success"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-300")
                }
              >
                {pwStatus.text}
              </div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  {isAr ? "كلمة المرور الحالية" : "Current Password"}
                </label>
                <input
                  type="password"
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  {isAr ? "كلمة المرور الجديدة (8 أحرف على الأقل)" : "New Password (min 8 chars)"}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  {isAr ? "تأكيد كلمة المرور الجديدة" : "Confirm New Password"}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={pwForm.confirmPassword}
                  onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold cursor-pointer"
                >
                  {isAr ? "إلغاء" : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold cursor-pointer"
                >
                  {pwSaving ? (isAr ? "جاري الحفظ..." : "Saving...") : (isAr ? "حفظ كلمة المرور" : "Update Password")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </header>
  );
}
