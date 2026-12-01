"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useERP } from "@/context/erp-context";
import {
  Search, Bell, Globe, Sun, Moon, Building2, User, Check,
  ChevronDown, AlertTriangle, Info, CheckCircle2, ShieldAlert, Layers, LogIn
} from "lucide-react";

export default function Header({ onOpenSearch }: { onOpenSearch?: () => void }) {
  const {
    organization, branches, activeBranchId, setActiveBranchId,
    currentUser, users, setCurrentUser, locale, setLocale,
    theme, setTheme, notifications, markNotificationRead, refreshData,
    isDbConnected, isLoadingData
  } = useERP();

  const [showBranchMenu, setShowBranchMenu] = useState(false);
  const [showCompanyMenu, setShowCompanyMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [tenantAuthInfo, setTenantAuthInfo] = useState<{
    activeCompany?: { id: string; companyCode: string; companyName: string; companySlug: string; schemaVersion?: string };
    memberships?: Array<{ companyId: string; companyCode: string; companyName: string; companySlug: string; companyStatus: string; roleCode: string }>;
    user?: { platformRole: string };
  } | null>(null);

  useEffect(() => {
    fetch("/api/saas/auth", { cache: "no-store" })
      .then(r => r.json())
      .then(data => {
        if (data?.authenticated) setTenantAuthInfo(data);
      })
      .catch(() => {});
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
        await refreshData();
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
  const isSuperAdmin = currentUser?.role === "super_admin" || tenantAuthInfo?.user?.platformRole === "super_admin";

  return (
    <header className="h-16 bg-slate-900/80 backdrop-blur-md border-b border-slate-800 px-6 flex items-center justify-between sticky top-0 z-30">
      {/* Company Switcher, Branch Selector & Search Trigger */}
      <div className="flex items-center gap-3">
        {/* Multi-Tenant Company Switcher */}
        <div className="relative">
          <button
            onClick={() => setShowCompanyMenu(!showCompanyMenu)}
            className="flex items-center gap-2 px-3 py-1.5 bg-indigo-950/70 hover:bg-indigo-900/70 border border-indigo-500/40 text-indigo-200 text-xs font-bold rounded-lg transition-all cursor-pointer"
            title={isAr ? "تبديل الشركة النشطة (Multi-Tenant Switcher)" : "Switch Active Tenant Company"}
          >
            <Layers className="w-4 h-4 text-indigo-400" />
            <span className="max-w-[170px] truncate">
              {tenantAuthInfo?.activeCompany?.companyName || organization?.nameAr || "شركة سند القائمة"}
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

        {/* Branch Dropdown */}
        <div className="relative">
          <button
            onClick={() => setShowBranchMenu(!showBranchMenu)}
            className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700/80 border border-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition-all"
          >
            <Building2 className="w-4 h-4 text-emerald-400" />
            <span>{isAr ? activeBranch?.nameAr : activeBranch?.nameEn}</span>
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
        {/* Super Admin Portal Quick Access */}
        {isSuperAdmin && (
          <Link
            href="/super-admin"
            className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-amber-500/20 to-orange-500/20 hover:from-amber-500/30 hover:to-orange-500/30 border border-amber-500/40 text-amber-300 rounded-xl text-xs font-bold transition-all"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
            <span>{isAr ? "إدارة المنصة (SaaS)" : "SaaS Admin"}</span>
          </Link>
        )}

        {/* Database Connection Status Badge */}
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-950/80 border border-slate-800 rounded-xl text-[11px]">
          <span className={"w-2 h-2 rounded-full " + (isDbConnected ? "bg-emerald-400" : isLoadingData ? "bg-amber-400 animate-pulse" : "bg-slate-500")} />
          <span className={isDbConnected ? "text-emerald-400 font-bold" : "text-slate-400"}>
            {isLoadingData ? (isAr ? "مزامنة..." : "Syncing...") : isDbConnected ? (isAr ? "قاعدة البيانات متصلة" : "Cloud DB Live") : (isAr ? "غير متصل" : "Offline")}
          </span>
        </div>

        {/* Language Switch */}
        <button
          onClick={() => setLocale(locale === "ar" ? "en" : "ar")}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800 rounded-lg text-xs font-semibold border border-slate-700/50 transition-colors"
        >
          <Globe className="w-4 h-4 text-emerald-400" />
          <span>{locale === "ar" ? "English" : "العربية"}</span>
        </button>

        {/* Theme Toggle - Report 18 Item 2 */}
        <button
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          title={theme === "dark" ? (isAr ? "تفعيل الوضع النهاري" : "Switch to Light Mode") : (isAr ? "تفعيل الوضع الليلي" : "Switch to Dark Mode")}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800 rounded-lg text-xs font-semibold border border-slate-700/50 transition-colors cursor-pointer"
        >
          {theme === "dark" ? (
            <>
              <Sun className="w-4 h-4 text-amber-400" />
              <span className="hidden md:inline">{isAr ? "الوضع النهاري" : "Light"}</span>
            </>
          ) : (
            <>
              <Moon className="w-4 h-4 text-indigo-600" />
              <span className="hidden md:inline">{isAr ? "الوضع الليلي" : "Dark"}</span>
            </>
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
              {currentUser.name.charAt(0)}
            </div>
            <div className="text-right hidden sm:block">
              <div className="text-xs font-bold text-slate-200 leading-tight">
                {currentUser.name}
              </div>
              <div className="text-[10px] text-emerald-400 font-medium capitalize">
                {currentUser.role.replace("_", " ")}
              </div>
            </div>
          </button>

          {showUserMenu && (
            <div className="absolute left-0 mt-2 w-60 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl p-1 z-50 animate-in fade-in">
              <div className="px-3 py-2 border-b border-slate-700 text-xs">
                <div className="font-bold text-white">{currentUser.name}</div>
                <div className="text-[11px] text-slate-400">{currentUser.email}</div>
              </div>
              <div className="py-1">
                <div className="px-3 py-1 text-[10px] text-slate-400 font-semibold uppercase">
                  {isAr ? "التبديل بين المستخدمين" : "Switch User Persona"}
                </div>
                {users.map(u => (
                  <button
                    key={u.id}
                    onClick={() => {
                      setCurrentUser(u);
                      setShowUserMenu(false);
                    }}
                    className={"w-full text-right px-3 py-1.5 rounded-md text-xs flex items-center justify-between " + (
                      u.id === currentUser.id
                        ? "bg-emerald-500/20 text-emerald-400 font-bold"
                        : "text-slate-300 hover:bg-slate-700/50"
                    )}
                  >
                    <div>
                      <div>{u.name}</div>
                      <div className="text-[10px] text-slate-400 capitalize">{u.role.replace("_", " ")}</div>
                    </div>
                    {u.id === currentUser.id && <Check className="w-3.5 h-3.5" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
