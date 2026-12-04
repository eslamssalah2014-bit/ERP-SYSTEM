"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useERP } from "@/context/erp-context";
import {
  ShieldAlert,
  Building2,
  Database,
  Users,
  GitBranch,
  HardDrive,
  Activity,
  Plus,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Layers,
  Lock,
  FileCode2,
  Archive,
  Sparkles,
  Eye,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";

type SuperAdminTab =
  | "dashboard"
  | "companies"
  | "provisioning"
  | "memberships"
  | "migrations"
  | "releases"
  | "backups"
  | "audit";

export default function SuperAdminPortalPage() {
  const router = useRouter();
  const { refreshData } = useERP();

  const [activeTab, setActiveTab] = useState<SuperAdminTab>("dashboard");
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [cpData, setCpData] = useState<any>(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>("00000000-0000-0000-0000-000000000001");

  // Provisioning Wizard State
  const [provForm, setProvForm] = useState({
    companyName: "",
    companySlug: "",
    legalName: "",
    taxNumber: "",
    commercialRegister: "",
    companyEmail: "",
    companyPhone: "",
    companyAddress: "القاهرة، مصر",
    currency: "EGP",
    timezone: "Africa/Cairo",
    fiscalYearStart: "01-01",
    language: "ar",
    subscriptionPlanId: "10000000-0000-0000-0000-000000000001",
    connectionMode: "schema_per_tenant" as "schema_per_tenant" | "dedicated_supabase" | "isolated_tenant_partition",
    supabaseProjectReference: "",
    supabaseUrl: "",
    anonKey: "",
    serviceRoleKey: "",
    databaseRegion: "eu-central-1 (Frankfurt)",
    adminFullName: "",
    adminEmail: "",
    adminPassword: "Sanad@2026",
  });
  const [lastProvisionedJob, setLastProvisionedJob] = useState<any>(null);

  // Membership Assignment Form
  const [memberForm, setMemberForm] = useState({
    email: "",
    fullName: "",
    password: "Sanad@2026",
    companyId: "00000000-0000-0000-0000-000000000001",
    roleCode: "company_admin",
    membershipStatus: "active",
  });

  // New Release Form
  const [releaseForm, setReleaseForm] = useState({
    versionNumber: "2.5.1",
    releaseTitle: "",
    releaseNotes: "",
    requiredSchemaVersion: "00010",
    minCompatibleSchemaVersion: "00009",
  });

  const loadControlPlane = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/saas/control-plane", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/");
        return;
      }
      const data = await res.json();
      if (data.success) {
        setCpData(data);
      } else {
        router.replace("/");
      }
    } catch {
      setBannerMsg({ type: "error", text: "خطأ في الاتصال بخادم المستوى المركزي" });
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadControlPlane();
  }, [loadControlPlane]);

  const executeControlAction = async (action: string, payload: any) => {
    setActionBusy(true);
    setBannerMsg(null);
    try {
      const res = await fetch("/api/saas/control-plane", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, payload }),
      });
      const data = await res.json();
      if (!data.success) {
        setBannerMsg({ type: "error", text: data.error || "فشلت العملية" });
        return null;
      }
      setBannerMsg({ type: "success", text: data.message || "تم تنفيذ العملية بنجاح" });
      await loadControlPlane();
      return data;
    } catch {
      setBannerMsg({ type: "error", text: "حدث خطأ أثناء تنفيذ العملية" });
      return null;
    } finally {
      setActionBusy(false);
    }
  };

  const handleSwitchIntoCompany = async (companyId: string) => {
    setActionBusy(true);
    try {
      const res = await fetch("/api/saas/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "switch_company", companyId }),
      });
      const data = await res.json();
      if (data.success) {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("sanad_company_switched"));
        }
        await refreshData(true);
        router.push("/");
      } else {
        setBannerMsg({ type: "error", text: data.error || "تعذر التبديل إلى الشركة" });
      }
    } finally {
      setActionBusy(false);
    }
  };

  const selectedCompany = (cpData?.companies || []).find((c: any) => c.id === selectedCompanyId) || cpData?.companies?.[0];

  if (loading && !cpData) {
    return (
      <div className="p-8 text-center text-slate-300 text-sm font-bold">
        جاري تحميل المستوى المركزي لإدارة المنصة (Mokhalasa SaaS Control Plane)...
      </div>
    );
  }

  if (!cpData) {
    return null;
  }

  const metrics = cpData?.metrics || {};

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950/80 to-slate-900 border border-indigo-500/30 rounded-3xl p-6 shadow-xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-500 to-indigo-600 flex items-center justify-center shadow-lg">
            <ShieldAlert className="w-7 h-7 text-white" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black text-white">
                بوابة الإدارة المركزية للمنصة – مخالصة (Mokhalasa SaaS)
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono font-bold">
                App v{metrics.currentAppVersion || "2.5.0"} • Schema v{metrics.latestSchemaVersion || "00010"}
              </span>
              {cpData?.storageDiagnostics && (
                <span
                  className={
                    "px-2.5 py-0.5 rounded-full border text-[11px] font-bold " +
                    (cpData.storageDiagnostics.mode === "central_supabase"
                      ? "bg-sky-500/15 border-sky-500/40 text-sky-300"
                      : "bg-amber-500/15 border-amber-500/40 text-amber-300")
                  }
                >
                  {cpData.storageDiagnostics.mode === "central_supabase"
                    ? "Control Plane: Central Supabase Cloud ✓"
                    : cpData.storageDiagnostics.mode === "local_file"
                    ? "Control Plane: Local Registry (أضف CENTRAL_SUPABASE_URL للسحابة)"
                    : "Control Plane: Vercel Safe Mode (أضف CENTRAL_SUPABASE_URL للحفظ الدائم)"}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 mt-1">
              معمارية قاعدة بيانات مستقلة لكل شركة (Database-per-Tenant) • تشفير مفاتيح الاتصال AES-256-GCM • تحديثات وترقيات مركزية آمنة
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setActiveTab("provisioning")}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-500 hover:opacity-95 text-white text-xs font-bold rounded-xl shadow-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>تأسيس شركة جديدة (9-Step Wizard)</span>
          </button>
          <button
            onClick={loadControlPlane}
            className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
          >
            <RefreshCw className={"w-4 h-4 " + (loading ? "animate-spin" : "")} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {/* Status Notification Banner */}
      {bannerMsg && (
        <div
          className={
            "p-4 rounded-2xl border text-xs font-bold flex items-center justify-between " +
            (bannerMsg.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-rose-500/10 border-rose-500/30 text-rose-300")
          }
        >
          <div className="flex items-center gap-2">
            {bannerMsg.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-400" />
            )}
            <span>{bannerMsg.text}</span>
          </div>
          <button onClick={() => setBannerMsg(null)} className="text-slate-400 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-900/90 p-2 rounded-2xl border border-slate-800">
        {[
          { id: "dashboard", label: "لوحة المؤشرات المركزية", icon: Activity },
          { id: "companies", label: `إدارة الشركات (${metrics.totalCompanies || 0})`, icon: Building2 },
          { id: "provisioning", label: "معالج تأسيس شركة (9 خطوات)", icon: Sparkles },
          { id: "memberships", label: `الهوية المركزية والعضويات (${metrics.totalActiveMemberships || 0})`, icon: Users },
          { id: "migrations", label: "إدارة ترقيات قواعد البيانات", icon: GitBranch },
          { id: "releases", label: "سجل إصدارات النظام", icon: FileCode2 },
          { id: "backups", label: `النسخ الاحتياطي والرقابة (${metrics.totalVerifiedBackups || 0})`, icon: HardDrive },
          { id: "audit", label: "سجل التدقيق الأمني", icon: Lock },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as SuperAdminTab)}
              className={
                "flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer " +
                (active
                  ? "bg-indigo-600 text-white shadow-md"
                  : "text-slate-400 hover:text-white hover:bg-slate-800")
              }
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: SUPER ADMIN DASHBOARD */}
      {activeTab === "dashboard" && (
        <div className="space-y-6">
          {/* Quick 1-Click Company Launcher Cards */}
          <div className="bg-slate-900 border border-indigo-500/30 rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-indigo-400" />
                <span>الدخول السريع لأي شركة (Quick Company Launcher)</span>
              </h2>
              <span className="text-[11px] text-slate-400">
                اضغط على أي شركة للدخول الفوري إلى نظامها المحاسبي المعزول
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(cpData?.companies || []).map((c: any) => (
                <div
                  key={c.id}
                  className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 hover:border-indigo-500/50 transition-all flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-bold">
                        {c.companyCode}
                      </span>
                      <span
                        className={
                          "text-[10px] px-2 py-0.5 rounded-full font-bold " +
                          (c.companyStatus === "active"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : "bg-rose-500/15 text-rose-400")
                        }
                      >
                        {c.companyStatus === "active" ? "نشطة" : "موقوفة"}
                      </span>
                    </div>
                    <div className="text-xs font-black text-white mt-1.5 truncate">{c.companyName}</div>
                    <div className="text-[10px] text-slate-400 font-mono truncate mt-0.5">
                      {c.database?.connectionMode === "schema_per_tenant"
                        ? `Schema: ${c.database?.schemaName}`
                        : `DB: ${c.database?.supabaseProjectReference}`}
                    </div>
                  </div>
                  {c.companyStatus === "active" && (
                    <button
                      disabled={actionBusy}
                      onClick={() => handleSwitchIntoCompany(c.id)}
                      className="shrink-0 px-3.5 py-2 bg-gradient-to-r from-indigo-600 to-emerald-600 hover:opacity-95 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-md cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>دخول</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {[
              { label: "إجمالي الشركات", val: metrics.totalCompanies, color: "text-white" },
              { label: "شركات نشطة", val: metrics.activeCompanies, color: "text-emerald-400" },
              { label: "شركات موقوفة", val: metrics.suspendedCompanies, color: "text-rose-400" },
              { label: "قيد التجهيز", val: metrics.pendingSetupCompanies, color: "text-amber-400" },
              { label: "المستخدمون المركزيون", val: metrics.totalPlatformUsers, color: "text-sky-400" },
              { label: "قواعد بيانات سليمة", val: metrics.healthyDatabases, color: "text-emerald-400" },
              { label: "ترقيات معلقة", val: metrics.pendingMigrationsTotal, color: "text-amber-400" },
              { label: "نسخ احتياطية موثقة", val: metrics.totalVerifiedBackups, color: "text-indigo-400" },
            ].map((k, idx) => (
              <div key={idx} className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 font-semibold">{k.label}</div>
                <div className={`text-2xl font-black font-mono mt-1 ${k.color}`}>{k.val ?? 0}</div>
              </div>
            ))}
          </div>

          {/* Companies Health Matrix */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-400" />
                <span>حالة قواعد البيانات المعزولة للشركات المسجلة (Database-per-Tenant Matrix)</span>
              </h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <th className="p-3">كود الشركة</th>
                    <th className="p-3">اسم الشركة</th>
                    <th className="p-3">الحالة</th>
                    <th className="p-3">مرجع قاعدة البيانات</th>
                    <th className="p-3">إصدار المخطط</th>
                    <th className="p-3">ترقيات معلقة</th>
                    <th className="p-3">الأعضاء النشطون</th>
                    <th className="p-3">إجراءات سريعة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {(cpData?.companies || []).map((c: any) => (
                    <tr key={c.id} className="hover:bg-slate-800/40">
                      <td className="p-3 font-mono font-bold text-indigo-400">{c.companyCode}</td>
                      <td className="p-3 font-bold text-white">
                        {c.companyName}
                        {c.isPrimaryProductionTenant && (
                          <span className="mr-2 px-2 py-0.5 bg-emerald-500/15 text-emerald-400 rounded text-[10px]">
                            قاعدة الإنتاج الأساسية
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <span
                          className={
                            "px-2.5 py-0.5 rounded-full text-[10px] font-bold " +
                            (c.companyStatus === "active"
                              ? "bg-emerald-500/15 text-emerald-400"
                              : "bg-rose-500/15 text-rose-400")
                          }
                        >
                          {c.companyStatus === "active" ? "نشطة (Active)" : "موقوفة (Suspended)"}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-slate-300">
                        {c.database?.supabaseProjectReference} ({c.database?.connectionMode})
                      </td>
                      <td className="p-3 font-mono text-emerald-400 font-bold">
                        v{c.database?.schemaVersion}
                      </td>
                      <td className="p-3 font-mono">
                        {c.pendingMigrationsCount > 0 ? (
                          <span className="text-amber-400 font-bold">{c.pendingMigrationsCount} متاح</span>
                        ) : (
                          <span className="text-slate-500">محدث بالكامل</span>
                        )}
                      </td>
                      <td className="p-3 font-mono">{c.members?.length || 0}</td>
                      <td className="p-3 flex items-center gap-2">
                        <button
                          onClick={() => {
                            setSelectedCompanyId(c.id);
                            setActiveTab("companies");
                          }}
                          className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>تفاصيل (10 أقسام)</span>
                        </button>
                        {c.companyStatus === "active" && (
                          <button
                            onClick={() => handleSwitchIntoCompany(c.id)}
                            className="px-2.5 py-1 bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-500/40 text-indigo-200 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>فتح النظام</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: COMPANIES MANAGEMENT & 10-SECTION DETAILS VIEW */}
      {activeTab === "companies" && selectedCompany && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Left Selector List */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 space-y-2">
            <div className="text-xs font-bold text-slate-400 px-2 pb-2 border-b border-slate-800">
              قائمة الشركات المسجلة ({cpData?.companies?.length || 0})
            </div>
            {(cpData?.companies || []).map((c: any) => (
              <button
                key={c.id}
                onClick={() => setSelectedCompanyId(c.id)}
                className={
                  "w-full text-right p-3 rounded-2xl border transition-all cursor-pointer " +
                  (c.id === selectedCompany.id
                    ? "bg-indigo-950/60 border-indigo-500 text-white"
                    : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700")
                }
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-indigo-400 font-bold">{c.companyCode}</span>
                  <span
                    className={
                      "text-[10px] px-2 py-0.5 rounded-full font-bold " +
                      (c.companyStatus === "active"
                        ? "bg-emerald-500/15 text-emerald-400"
                        : "bg-rose-500/15 text-rose-400")
                    }
                  >
                    {c.companyStatus}
                  </span>
                </div>
                <div className="text-xs font-bold mt-1 truncate">{c.companyName}</div>
                <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                  Schema: v{c.database?.schemaVersion} • DB: {c.database?.supabaseProjectReference}
                </div>
              </button>
            ))}
          </div>

          {/* Right 10-Section Comprehensive Company Details */}
          <div className="lg:col-span-3 space-y-4">
            {/* Section 1 & 10: Company Overview & Lifecycle Controls */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 bg-indigo-500/20 text-indigo-300 rounded-lg font-mono text-xs font-bold">
                      {selectedCompany.companyCode}
                    </span>
                    <h2 className="text-lg font-black text-white">{selectedCompany.companyName}</h2>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 font-mono">
                    UUID: {selectedCompany.id} • Slug: {selectedCompany.companySlug} • Tax ID: {selectedCompany.taxNumber || "---"}
                  </p>
                </div>

                {/* Support & Lifecycle Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  {selectedCompany.companyStatus === "active" ? (
                    <button
                      disabled={actionBusy}
                      onClick={() =>
                        executeControlAction("update_company_status", {
                          companyId: selectedCompany.id,
                          newStatus: "suspended",
                          reason: "إيقاف إداري مؤقت من بوابة المنصة (بيانات الشركة محفوظة بالكامل)",
                        })
                      }
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      <PauseCircle className="w-4 h-4" />
                      <span>إيقاف مؤقت للشركة (Suspend)</span>
                    </button>
                  ) : (
                    <button
                      disabled={actionBusy}
                      onClick={() =>
                        executeControlAction("update_company_status", {
                          companyId: selectedCompany.id,
                          newStatus: "active",
                          reason: "إعادة تفعيل حساب الشركة",
                        })
                      }
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      <PlayCircle className="w-4 h-4" />
                      <span>إعادة تفعيل الشركة (Reactivate)</span>
                    </button>
                  )}

                  <button
                    disabled={actionBusy}
                    onClick={() =>
                      executeControlAction("create_backup", {
                        companyId: selectedCompany.id,
                        backupType: "manual",
                      })
                    }
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    <Archive className="w-4 h-4 text-sky-400" />
                    <span>نسخة احتياطية فورية</span>
                  </button>

                  {selectedCompany.companyStatus === "active" && (
                    <button
                      onClick={() => handleSwitchIntoCompany(selectedCompany.id)}
                      className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold cursor-pointer"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>الدخول لنظام الشركة</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 10 Sections Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="bg-slate-950/80 p-4 rounded-2xl border border-slate-800 space-y-1.5">
                  <div className="text-slate-400 font-bold">1 & 2. البيانات القانونية والاشتراك</div>
                  <div>الاسم القانوني: <span className="text-white font-bold">{selectedCompany.legalName}</span></div>
                  <div>الباقة: <span className="text-emerald-400 font-bold">{selectedCompany.plan?.planNameAr}</span></div>
                  <div>صلاحية الاشتراك: <span className="font-mono text-slate-300">{selectedCompany.subscriptionEndDate?.slice(0, 10)}</span></div>
                  <div>العملة والمنطقة: <span className="font-mono text-slate-300">{selectedCompany.currency} ({selectedCompany.timezone})</span></div>
                </div>

                <div className="bg-slate-950/80 p-4 rounded-2xl border border-slate-800 space-y-1.5">
                  <div className="text-slate-400 font-bold">3 & 4. صحة قاعدة البيانات وإصدار المخطط</div>
                  <div>المرجع: <span className="font-mono text-indigo-400 font-bold">{selectedCompany.database?.supabaseProjectReference}</span></div>
                  <div>الوضع: <span className="font-mono text-slate-200">{selectedCompany.database?.connectionMode}</span></div>
                  <div>إصدار المخطط: <span className="font-mono text-emerald-400 font-bold">v{selectedCompany.database?.schemaVersion}</span></div>
                  <div>التشفير الأمني: <span className="font-mono text-amber-400">AES-256-GCM Vault (No Plaintext Keys)</span></div>
                </div>

                <div className="bg-slate-950/80 p-4 rounded-2xl border border-slate-800 space-y-1.5">
                  <div className="text-slate-400 font-bold">7 & 9. عزل التخزين والنسخ الاحتياطي</div>
                  <div>نطاق التخزين المعزول: <span className="font-mono text-sky-400">{selectedCompany.database?.storageBucketPrefix}/*</span></div>
                  <div>عدد النسخ الاحتياطية الموثقة: <span className="font-mono text-white font-bold">{selectedCompany.backupsCount}</span></div>
                  <div>آخر نسخة احتياطية: <span className="font-mono text-emerald-400">{selectedCompany.latestBackup?.createdAt?.slice(0, 19) || "---"}</span></div>
                </div>
              </div>

              {/* Section 6: Company Members & Roles */}
              <div className="pt-2">
                <h3 className="text-xs font-bold text-slate-300 mb-2">
                  6. المستخدمون والصلاحيات المرتبطون بهذه الشركة ({selectedCompany.members?.length || 0})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(selectedCompany.members || []).map((m: any) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-white">{m.userFullName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{m.userEmail}</div>
                      </div>
                      <div className="text-left">
                        <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-mono text-[10px] font-bold">
                          {m.roleCode}
                        </span>
                        <div className="text-[10px] text-emerald-400 mt-0.5">{m.membershipStatus}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: 9-STEP IDEMPOTENT COMPANY PROVISIONING WIZARD */}
      {activeTab === "provisioning" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await executeControlAction("provision_company", provForm);
              if (res?.data?.provisioningJob) {
                setLastProvisionedJob(res.data.provisioningJob);
              }
            }}
            className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 text-xs"
          >
            <h2 className="text-base font-black text-white flex items-center gap-2 border-b border-slate-800 pb-3">
              <Sparkles className="w-5 h-5 text-emerald-400" />
              <span>معالج تأسيس وتجهيز شركة جديدة (9-Step Automated Tenant Provisioning)</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-300 font-bold mb-1">اسم الشركة (Company Name) *</label>
                <input
                  required
                  value={provForm.companyName}
                  onChange={(e) => setProvForm({ ...provForm, companyName: e.target.value })}
                  placeholder="مثال: شركة النور للتجارة والتوريدات"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">المعرف المختصر الفريد (Unique Slug) *</label>
                <input
                  required
                  value={provForm.companySlug}
                  onChange={(e) => setProvForm({ ...provForm, companySlug: e.target.value })}
                  placeholder="el-nour-trading"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">الاسم القانوني (Legal Name)</label>
                <input
                  value={provForm.legalName}
                  onChange={(e) => setProvForm({ ...provForm, legalName: e.target.value })}
                  placeholder="شركة النور للتجارة ش.م.م"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">الرقم الضريبي (Tax Number)</label>
                <input
                  value={provForm.taxNumber}
                  onChange={(e) => setProvForm({ ...provForm, taxNumber: e.target.value })}
                  placeholder="400-500-600"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">البريد الرسمي للشركة *</label>
                <input
                  type="email"
                  required
                  value={provForm.companyEmail}
                  onChange={(e) => setProvForm({ ...provForm, companyEmail: e.target.value })}
                  placeholder="info@elnour.com"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">باقة الاشتراك (Subscription Plan)</label>
                <select
                  value={provForm.subscriptionPlanId}
                  onChange={(e) => setProvForm({ ...provForm, subscriptionPlanId: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-bold"
                >
                  {(cpData?.plans || []).map((p: any) => (
                    <option key={p.id} value={p.id}>
                      {p.planNameAr} ({p.priceAnnual} {p.currency}/سنوياً)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 space-y-3">
              <div className="font-bold text-indigo-300">إعدادات قاعدة البيانات المخصصة للشركة (Dedicated Tenant Database):</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">نمط ربط قاعدة البيانات</label>
                  <select
                    value={provForm.connectionMode}
                    onChange={(e) =>
                      setProvForm({
                        ...provForm,
                        connectionMode: e.target.value as "schema_per_tenant" | "dedicated_supabase" | "isolated_tenant_partition",
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-bold"
                  >
                    <option value="schema_per_tenant">
                      إنشاء مخطط معزول تلقائياً بضغطة زر (Schema-per-Tenant – $0 تكلفة إضافية – موصى به)
                    </option>
                    <option value="dedicated_supabase">
                      ربط مشروع Supabase سحابي خارجي مستقل (للشركات الكبرى – Enterprise)
                    </option>
                    <option value="isolated_tenant_partition">
                      قاعدة تجريبية محلية مؤقتة (للاختبار فقط – Demo Only)
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-bold mb-1">منطقة قاعدة البيانات (Region)</label>
                  <input
                    value={provForm.databaseRegion}
                    onChange={(e) => setProvForm({ ...provForm, databaseRegion: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              {provForm.connectionMode === "schema_per_tenant" && (
                <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 text-emerald-200 space-y-1.5">
                  <div className="font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>تجهيز تلقائي بالكامل بدون الحاجة لإنشاء مشروع Supabase جديد ($0 تكلفة إضافية)</span>
                  </div>
                  <div className="text-[11px] text-slate-300">
                    سيقوم النظام بإنشاء مخطط PostgreSQL معزول بالكامل باسم{" "}
                    <span className="font-mono font-bold text-emerald-300">
                      tenant_{(provForm.companySlug || "company_slug").trim().toLowerCase().replace(/[^a-z0-9]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "") || "new_company"}
                    </span>{" "}
                    بـ 29 جدول مستقل، وتهيئة الفرع والمستودع وشجرة الحسابات وحساب المدير في ثوانٍ بضغطة زر واحدة.
                  </div>
                </div>
              )}

              {provForm.connectionMode === "dedicated_supabase" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/90 p-4 rounded-2xl border border-indigo-500/30">
                  <div>
                    <label className="block text-slate-400 mb-1">Supabase URL *</label>
                    <input
                      required
                      value={provForm.supabaseUrl}
                      onChange={(e) => setProvForm({ ...provForm, supabaseUrl: e.target.value })}
                      placeholder="https://xxxx.supabase.co"
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Anon Key *</label>
                    <input
                      required
                      type="password"
                      value={provForm.anonKey}
                      onChange={(e) => setProvForm({ ...provForm, anonKey: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Service Role Key (Encrypted AES-256) *</label>
                    <input
                      required
                      type="password"
                      value={provForm.serviceRoleKey}
                      onChange={(e) => setProvForm({ ...provForm, serviceRoleKey: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-slate-800 pt-4 space-y-3">
              <div className="font-bold text-emerald-300">حساب المدير الأول للشركة (Initial Company Admin):</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">اسم مدير الشركة *</label>
                  <input
                    required
                    value={provForm.adminFullName}
                    onChange={(e) => setProvForm({ ...provForm, adminFullName: e.target.value })}
                    placeholder="أحمد محمود"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-bold mb-1">البريد الإلكتروني للمدير *</label>
                  <input
                    type="email"
                    required
                    value={provForm.adminEmail}
                    onChange={(e) => setProvForm({ ...provForm, adminEmail: e.target.value })}
                    placeholder="ceo@elnour.com"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-bold mb-1">كلمة المرور المبدئية *</label>
                  <input
                    type="text"
                    required
                    value={provForm.adminPassword}
                    onChange={(e) => setProvForm({ ...provForm, adminPassword: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={actionBusy}
              className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-500 hover:opacity-95 text-white font-black rounded-xl shadow-lg cursor-pointer"
            >
              {actionBusy ? "جاري تنفيذ خطوات التجهيز الـ 9..." : "بدء التجهيز الآلي وتفعيل الشركة (Execute 9-Step Provisioning)"}
            </button>
          </form>

          {/* Right 9-Step Workflow Status Panel */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-3 text-xs">
            <h3 className="font-bold text-white border-b border-slate-800 pb-2">
              خطوات التجهيز القياسية المعزولة (Idempotent 9-Step Pipeline)
            </h3>
            {(lastProvisionedJob?.stepsLog || cpData?.provisioningJobs?.[0]?.stepsLog || []).map(
              (s: any) => (
                <div
                  key={s.stepNumber}
                  className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-mono text-[10px] font-bold flex items-center justify-center">
                      {s.stepNumber}
                    </span>
                    <span className="text-slate-200 font-semibold">{s.stepTitle}</span>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* TAB 4: COMPANY ACCESS & MEMBERSHIPS MANAGEMENT */}
      {activeTab === "memberships" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await executeControlAction("upsert_membership", memberForm);
              setMemberForm({ ...memberForm, email: "", fullName: "" });
            }}
            className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4"
          >
            <h3 className="text-sm font-black text-white border-b border-slate-800 pb-3">
              ربط مستخدم بشركة أو تعديل صلاحياته (Multi-Company Access)
            </h3>
            <div>
              <label className="block text-slate-300 font-bold mb-1">الشركة المستهدفة *</label>
              <select
                value={memberForm.companyId}
                onChange={(e) => setMemberForm({ ...memberForm, companyId: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-bold"
              >
                {(cpData?.companies || []).map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName} ({c.companyCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-300 font-bold mb-1">البريد الإلكتروني للمستخدم *</label>
              <input
                type="email"
                required
                value={memberForm.email}
                onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                placeholder="user@company.com"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-bold mb-1">الاسم الكامل *</label>
              <input
                required
                value={memberForm.fullName}
                onChange={(e) => setMemberForm({ ...memberForm, fullName: e.target.value })}
                placeholder="اسم المستخدم"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-bold mb-1">الدور داخل الشركة (Tenant Role)</label>
              <select
                value={memberForm.roleCode}
                onChange={(e) => setMemberForm({ ...memberForm, roleCode: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-bold"
              >
                <option value="company_admin">مدير شركة (Company Admin)</option>
                <option value="accountant">محاسب مالي (Accountant)</option>
                <option value="sales_manager">مدير مبيعات (Sales Manager)</option>
                <option value="inventory_manager">أمين مستودع (Inventory Manager)</option>
                <option value="cashier">أمين خزينة / كاشير (Cashier)</option>
                <option value="viewer">مراقب قراءة فقط (Viewer)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-300 font-bold mb-1">حالة العضوية</label>
              <select
                value={memberForm.membershipStatus}
                onChange={(e) => setMemberForm({ ...memberForm, membershipStatus: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-bold"
              >
                <option value="active">نشطة (Active)</option>
                <option value="suspended">موقوفة مؤقتاً (Suspended)</option>
                <option value="revoked">ملغاة (Revoked)</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={actionBusy}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl cursor-pointer"
            >
              حفظ العضوية والصلاحية
            </button>
          </form>

          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
            <h3 className="text-sm font-black text-white">
              سجل العضويات عبر الشركات (Multi-Company Memberships Matrix)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <th className="p-2.5">المستخدم</th>
                    <th className="p-2.5">البريد الإلكتروني</th>
                    <th className="p-2.5">الشركة</th>
                    <th className="p-2.5">الدور في الشركة</th>
                    <th className="p-2.5">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {(cpData?.companies || []).flatMap((c: any) =>
                    (c.members || []).map((m: any) => (
                      <tr key={m.id}>
                        <td className="p-2.5 font-bold text-white">{m.userFullName}</td>
                        <td className="p-2.5 font-mono text-slate-300">{m.userEmail}</td>
                        <td className="p-2.5 text-indigo-300 font-bold">{c.companyName}</td>
                        <td className="p-2.5 font-mono text-emerald-400">{m.roleCode}</td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-bold">
                            {m.membershipStatus}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: CENTRAL DATABASE MIGRATION MANAGER */}
      {activeTab === "migrations" && (
        <div className="space-y-6 text-xs">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-black text-white flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-emerald-400" />
                  <span>نظام إدارة ترقيات قواعد البيانات المركزي (Central Tenant Migration Runner)</span>
                </h2>
                <p className="text-slate-400 mt-0.5">
                  يتم أخذ نسخة احتياطية موثقة تلقائياً قبل تطبيق أي ترقية إنتاجية، مع منع أي عمليات هدم أو حذف للبيانات.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  disabled={actionBusy}
                  onClick={() =>
                    executeControlAction("run_migration", {
                      companyId: "ALL_ACTIVE",
                      executionMode: "dry_run",
                    })
                  }
                  className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-bold rounded-xl cursor-pointer"
                >
                  فحص تجريبي لجميع الشركات (Dry-Run All)
                </button>
                <button
                  disabled={actionBusy}
                  onClick={() =>
                    executeControlAction("run_migration", {
                      companyId: "ALL_ACTIVE",
                      executionMode: "production",
                    })
                  }
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl cursor-pointer"
                >
                  ترقية جميع الشركات النشطة (Migrate All Active Tenants)
                </button>
              </div>
            </div>

            {/* Per-Company Migration Execution Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(cpData?.companies || []).map((c: any) => (
                <div
                  key={c.id}
                  className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between"
                >
                  <div>
                    <div className="font-bold text-white">{c.companyName}</div>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                      الإصدار الحالي: <span className="text-emerald-400 font-bold">v{c.database?.schemaVersion}</span> • ترقيات معلقة:{" "}
                      <span className="text-amber-400 font-bold">{c.pendingMigrationsCount}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      disabled={actionBusy}
                      onClick={() =>
                        executeControlAction("run_migration", {
                          companyId: c.id,
                          executionMode: "dry_run",
                        })
                      }
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-bold cursor-pointer"
                    >
                      Dry-Run
                    </button>
                    <button
                      disabled={actionBusy}
                      onClick={() =>
                        executeControlAction("run_migration", {
                          companyId: c.id,
                          executionMode: "production",
                        })
                      }
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold cursor-pointer"
                    >
                      تطبيق الترقية
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Registered Versioned Migrations Table */}
            <div className="overflow-x-auto pt-3">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <th className="p-2.5">رقم الإصدار</th>
                    <th className="p-2.5">اسم الترقية</th>
                    <th className="p-2.5">ملف SQL</th>
                    <th className="p-2.5">بصمة التحقق (SHA-256)</th>
                    <th className="p-2.5">التوافق العكسي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {(cpData?.migrationRegistry || []).map((m: any) => (
                    <tr key={m.id}>
                      <td className="p-2.5 font-mono font-bold text-indigo-400">v{m.versionNumber}</td>
                      <td className="p-2.5 font-bold text-white">{m.migrationName}</td>
                      <td className="p-2.5 font-mono text-slate-400">{m.sqlFilename}</td>
                      <td className="p-2.5 font-mono text-slate-500">{m.checksumSha256?.slice(0, 16)}...</td>
                      <td className="p-2.5">
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-bold">
                          آمنة وغير هادمة (Non-Destructive)
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: APPLICATION RELEASES */}
      {activeTab === "releases" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await executeControlAction("register_release", releaseForm);
              setReleaseForm({ ...releaseForm, releaseTitle: "", releaseNotes: "" });
            }}
            className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4"
          >
            <h3 className="text-sm font-black text-white">إصدار تحديث مركزي جديد للتطبيق</h3>
            <div>
              <label className="block text-slate-300 font-bold mb-1">رقم الإصدار (Version) *</label>
              <input
                required
                value={releaseForm.versionNumber}
                onChange={(e) => setReleaseForm({ ...releaseForm, versionNumber: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-bold mb-1">عنوان الإصدار *</label>
              <input
                required
                value={releaseForm.releaseTitle}
                onChange={(e) => setReleaseForm({ ...releaseForm, releaseTitle: e.target.value })}
                placeholder="تحسينات التقارير المالية والمخزون"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-bold mb-1">أدنى إصدار مخطط متوافق</label>
              <input
                value={releaseForm.minCompatibleSchemaVersion}
                onChange={(e) =>
                  setReleaseForm({ ...releaseForm, minCompatibleSchemaVersion: e.target.value })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={actionBusy}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl cursor-pointer"
            >
              نشر الإصدار لجميع الشركات
            </button>
          </form>

          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-3">
            <h3 className="text-sm font-black text-white">سجل إصدارات تطبيق مخالصة (Mokhalasa ERP) الموحد</h3>
            {(cpData?.applicationVersions || []).map((v: any) => (
              <div
                key={v.id}
                className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between"
              >
                <div>
                  <div className="font-bold text-white">
                    v{v.versionNumber} — {v.releaseTitle}
                  </div>
                  <div className="text-slate-400 mt-1">{v.releaseNotes}</div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    Required Schema: v{v.requiredSchemaVersion} (Min: v{v.minCompatibleSchemaVersion})
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 font-bold text-[10px]">
                  {v.releaseStatus}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: VERIFIED BACKUPS & CONTROL TOTALS */}
      {activeTab === "backups" && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 text-xs">
          <h2 className="text-sm font-black text-white">
            سجل النسخ الاحتياطية الموثقة ومجاميع الرقابة المحاسبية (Verified Backups & Financial Control Totals)
          </h2>
          <div className="space-y-3">
            {(cpData?.backups || []).map((b: any) => (
              <div key={b.id} className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-white font-mono">
                    {b.backupPath} ({b.backupType})
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-bold">
                    {b.verificationStatus} • Schema v{b.schemaVersion}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-mono text-slate-300 bg-slate-900 p-3 rounded-xl">
                  <div>العملاء: {b.controlTotals?.totalCustomers}</div>
                  <div>الموردون: {b.controlTotals?.totalSuppliers}</div>
                  <div>الأصناف: {b.controlTotals?.totalProducts}</div>
                  <div>فواتير المبيعات: {b.controlTotals?.totalSalesInvoices}</div>
                  <div>فواتير المشتريات: {b.controlTotals?.totalPurchaseInvoices}</div>
                  <div>قيود اليومية: {b.controlTotals?.totalJournalEntries}</div>
                  <div>إجمالي المدين: {b.controlTotals?.totalJournalDebit}</div>
                  <div>إجمالي الدائن: {b.controlTotals?.totalJournalCredit}</div>
                  <div>إجمالي المخزون: {b.controlTotals?.totalStockQuantity}</div>
                  <div>رصيد الخزينة والبنوك: {b.controlTotals?.totalTreasuryBalance}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 8: PLATFORM AUDIT LOGS */}
      {activeTab === "audit" && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 text-xs">
          <h2 className="text-sm font-black text-white">
            سجل التدقيق الأمني المركزي للمنصة (Platform Security & Operations Audit Trail)
          </h2>
          <div className="space-y-2">
            {(cpData?.auditLogs || []).map((log: any) => (
              <div
                key={log.id}
                className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-mono text-[10px] font-bold">
                      {log.actionType}
                    </span>
                    <span className="text-white font-bold">{log.description}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono mt-1">
                    Actor: {log.actorEmail} ({log.actorRole}) • Category: {log.actionCategory}
                  </div>
                </div>
                <div className="text-[11px] font-mono text-slate-400">
                  {log.createdAt?.slice(0, 19).replace("T", " ")}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}