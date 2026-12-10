"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useERP } from "@/context/erp-context";
import {
  ShieldWarning as ShieldAlert,
  Buildings as Building2,
  Database,
  Users,
  GitBranch,
  HardDrive,
  Pulse as Activity,
  Plus,
  CheckCircle as CheckCircle2,
  PauseCircle,
  PlayCircle,
  ArrowsClockwise as RefreshCw,
  Stack as Layers,
  Lock,
  FileCode as FileCode2,
  Archive,
  Sparkle as Sparkles,
  Eye,
  ArrowSquareOut as ExternalLink,
  Warning as AlertTriangle,
} from "@phosphor-icons/react";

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
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>("");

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
    companyId: "",
    roleCode: "company_admin",
    membershipStatus: "active",
  });

  // New Release Form
  const [releaseForm, setReleaseForm] = useState({
    versionNumber: "2.5.1",
    releaseTitle: "",
    releaseNotes: "",
    requiredSchemaVersion: "00011",
    minCompatibleSchemaVersion: "00011",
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
      <div className="p-8 text-center text-[var(--text-primary)] text-sm font-bold">
        جاري تحميل المستوى المركزي لإدارة المنصة (Mokhalasa SaaS Control Plane)...
      </div>
    );
  }

  if (!cpData) {
    return null;
  }

  const metrics = cpData?.metrics || {};
  const latestSchemaVersion = metrics.latestSchemaVersion || "00011";
  const behindMigrationCompanies = (cpData?.companies || []).filter(
    (c: any) =>
      c.isBehindLatestMigration ||
      (c.pendingMigrationsCount || 0) > 0 ||
      (c.database?.schemaVersion || "00001") < latestSchemaVersion
  );
  const failedMigrationCompanies = (cpData?.companies || []).filter(
    (c: any) => c.database?.lastMigrationStatus === "failed"
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header Banner */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-md)] p-6 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-[var(--radius-md)] bg-[var(--warning)] flex items-center justify-center">
            <ShieldAlert className="w-7 h-7 text-[var(--text-primary)]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black text-[var(--text-primary)]">
                بوابة الإدارة المركزية للمنصة – مخالصة (Mokhalasa SaaS)
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--positive-subtle)] border border-[var(--border-strong)] text-[var(--positive)] text-[11px] font-mono font-bold">
                App v{metrics.currentAppVersion || "2.5.0"} • Schema v{metrics.latestSchemaVersion || "00011"}
              </span>
              {cpData?.storageDiagnostics && (
                <span
                  className={
                    "px-2.5 py-0.5 rounded-full border text-[11px] font-bold " +
                    (cpData.storageDiagnostics.mode === "central_supabase"
                      ? "bg-[var(--brand-subtle)] border-[var(--border-strong)] text-[var(--brand)]"
                      : "bg-[var(--warning-subtle)] border-[var(--warning)] text-[var(--warning)]")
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
            <p className="text-xs text-[var(--text-primary)] mt-1">
              معمارية قاعدة بيانات مستقلة لكل شركة (Database-per-Tenant) • تشفير مفاتيح الاتصال AES-256-GCM • تحديثات وترقيات مركزية آمنة
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setActiveTab("provisioning")}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>تأسيس شركة جديدة (9-Step Wizard)</span>
          </button>
          <button
            onClick={loadControlPlane}
            className="flex items-center gap-1.5 px-3.5 py-2.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] cursor-pointer"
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
            "p-4 rounded-[var(--radius-md)] border text-xs font-bold flex items-center justify-between " +
            (bannerMsg.type === "success"
              ? "bg-[var(--positive-subtle)] border-[var(--border-strong)] text-[var(--positive)]"
              : "bg-[var(--negative-subtle)] border-[var(--negative)] text-[var(--negative)]")
          }
        >
          <div className="flex items-center gap-2">
            {bannerMsg.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-[var(--positive)]" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-[var(--negative)]" />
            )}
            <span>{bannerMsg.text}</span>
          </div>
          <button onClick={() => setBannerMsg(null)} className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            ✕
          </button>
        </div>
      )}

      {/* Failed Migration Alert Banner with Retry */}
      {failedMigrationCompanies.length > 0 && (
        <div className="p-4 rounded-[var(--radius-md)] border border-[var(--negative)] bg-[var(--negative-subtle)] text-[var(--text-primary)] space-y-2.5">
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-5 h-5 text-[var(--negative)] shrink-0 mt-0.5" />
            <div className="font-bold text-[var(--negative)]">
              فشل تلقائي في ترقية قاعدة البيانات لـ {failedMigrationCompanies.length} شركة — يرجى المراجعة وإعادة المحاولة
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {failedMigrationCompanies.map((c: any) => (
              <div
                key={c.id}
                className="flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border)] text-xs"
              >
                <span className="font-bold text-[var(--text-primary)]">{c.companyName}</span>
                <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                  (v{c.database?.schemaVersion || "00001"})
                </span>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    executeControlAction("run_migration", {
                      companyId: c.id,
                      executionMode: "production",
                    })
                  }
                  className="px-2.5 py-1 rounded-[var(--radius-sm)] bg-[var(--negative)] text-[var(--brand-on)] text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  إعادة المحاولة (Retry)
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Behind-Latest-Migration Alert Banner */}
      {behindMigrationCompanies.length > 0 && (
        <div className="p-4 rounded-[var(--radius-md)] border border-[var(--warning)] bg-[var(--warning-subtle)] text-[var(--text-primary)] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-5 h-5 text-[var(--warning)] shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-[var(--warning)]">
                تنبيه: توجد {behindMigrationCompanies.length} شركة متأخرة عن أحدث ترقية لقاعدة البيانات (v{latestSchemaVersion})
              </div>
              <div className="text-[var(--text-secondary)] mt-1">
                {behindMigrationCompanies
                  .map((c: any) => `${c.companyName} (v${c.database?.schemaVersion || "00001"} • متأخر بـ ${c.pendingMigrationsCount || 1})`)
                  .join(" • ")}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => executeControlAction("run_all_pending_migrations", {})}
              className="px-3.5 py-2 rounded-[var(--radius-sm)] bg-[var(--warning)] text-[var(--text-primary)] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              ترقية الكل الآن
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("migrations")}
              className="px-3.5 py-2 rounded-[var(--radius-sm)] bg-[var(--brand)] text-[var(--brand-on)] text-xs font-bold cursor-pointer"
            >
              إدارة الترقيات ({behindMigrationCompanies.length})
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-[var(--bg-surface)] p-2 rounded-[var(--radius-md)] border border-[var(--border)]">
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
                "flex items-center gap-2 px-3.5 py-2 rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer " +
                (active
                  ? "bg-[var(--brand)] text-[var(--brand-on)] "
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]")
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
          <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-md)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-[var(--text-primary)] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[var(--brand)]" />
                <span>الدخول السريع لأي شركة (Quick Company Launcher)</span>
              </h2>
              <span className="text-[11px] text-[var(--text-secondary)]">
                اضغط على أي شركة للدخول الفوري إلى نظامها المحاسبي المعزول
              </span>
            </div>
            {(cpData?.companies || []).length === 0 ? (
              <div className="p-6 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] border border-[var(--border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-bold text-[var(--text-primary)]">
                    لا توجد شركات مسجلة على المنصة بعد
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-1">
                    المنصة جاهزة للعمل. يمكنك تأسيس أول شركة مباشرة أو دعوة العملاء للتسجيل عبر صفحة الاشتراك.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("provisioning")}
                  className="px-4 py-2 rounded-[var(--radius-sm)] bg-[var(--brand)] text-[var(--brand-on)] text-xs font-bold shrink-0 cursor-pointer"
                >
                  تأسيس أول شركة الآن
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(cpData?.companies || []).map((c: any) => (
                <div
                  key={c.id}
                  className="p-4 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] border border-[var(--border)] border-[var(--border-strong)] transition-all flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[var(--brand-subtle)] text-[var(--brand)] font-bold">
                        {c.companyCode}
                      </span>
                      <span
                        className={
                          "text-[10px] px-2 py-0.5 rounded-full font-bold " +
                          (c.companyStatus === "active"
                            ? "bg-[var(--positive-subtle)] text-[var(--positive)]"
                            : "bg-[var(--negative-subtle)] text-[var(--negative)]")
                        }
                      >
                        {c.companyStatus === "active" ? "نشطة" : "موقوفة"}
                      </span>
                    </div>
                    <div className="text-xs font-black text-[var(--text-primary)] mt-1.5 truncate">{c.companyName}</div>
                    <div className="text-[10px] text-[var(--text-secondary)] font-mono truncate mt-0.5">
                      {c.database?.connectionMode === "schema_per_tenant"
                        ? `Schema: ${c.database?.schemaName}`
                        : `DB: ${c.database?.supabaseProjectReference}`}
                    </div>
                  </div>
                  {c.companyStatus === "active" && (
                    <button
                      disabled={actionBusy}
                      onClick={() => handleSwitchIntoCompany(c.id)}
                      className="shrink-0 px-3.5 py-2 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] flex items-center gap-1.5 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>دخول</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {[
              { label: "إجمالي الشركات", val: metrics.totalCompanies, color: "text-[var(--text-primary)]" },
              { label: "شركات نشطة", val: metrics.activeCompanies, color: "text-[var(--positive)]" },
              { label: "شركات موقوفة", val: metrics.suspendedCompanies, color: "text-[var(--negative)]" },
              { label: "قيد التجهيز", val: metrics.pendingSetupCompanies, color: "text-[var(--warning)]" },
              { label: "المستخدمون المركزيون", val: metrics.totalPlatformUsers, color: "text-[var(--brand)]" },
              { label: "قواعد بيانات سليمة", val: metrics.healthyDatabases, color: "text-[var(--positive)]" },
              { label: "ترقيات معلقة", val: metrics.pendingMigrationsTotal, color: "text-[var(--warning)]" },
              { label: "نسخ احتياطية موثقة", val: metrics.totalVerifiedBackups, color: "text-[var(--brand)]" },
            ].map((k, idx) => (
              <div key={idx} className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4">
                <div className="text-[11px] text-[var(--text-secondary)] font-semibold">{k.label}</div>
                <div className={`text-2xl font-black font-mono mt-1 ${k.color}`}>{k.val ?? 0}</div>
              </div>
            ))}
          </div>

          {/* Companies Health Matrix */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Database className="w-4 h-4 text-[var(--positive)]" />
                <span>حالة قواعد البيانات المعزولة للشركات المسجلة (Database-per-Tenant Matrix)</span>
              </h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs border-collapse">
                <thead>
                  <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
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
                <tbody className="divide-y divide-[var(--border)]">
                  {(cpData?.companies || []).map((c: any) => (
                    <tr key={c.id} className="hover:bg-[var(--bg-subtle)]">
                      <td className="p-3 font-mono font-bold text-[var(--brand)]">{c.companyCode}</td>
                      <td className="p-3 font-bold text-[var(--text-primary)]">
                        {c.companyName}
                        {c.isPrimaryProductionTenant && (
                          <span className="mr-2 px-2 py-0.5 bg-[var(--positive-subtle)] text-[var(--positive)] rounded text-[10px]">
                            قاعدة الإنتاج الأساسية
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <span
                          className={
                            "px-2.5 py-0.5 rounded-full text-[10px] font-bold " +
                            (c.companyStatus === "active"
                              ? "bg-[var(--positive-subtle)] text-[var(--positive)]"
                              : "bg-[var(--negative-subtle)] text-[var(--negative)]")
                          }
                        >
                          {c.companyStatus === "active" ? "نشطة (Active)" : "موقوفة (Suspended)"}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-[var(--text-primary)]">
                        {c.database?.supabaseProjectReference} ({c.database?.connectionMode})
                      </td>
                      <td className="p-3 font-mono text-[var(--positive)] font-bold">
                        v{c.database?.schemaVersion}
                      </td>
                      <td className="p-3 font-mono">
                        {c.pendingMigrationsCount > 0 ? (
                          <span className="text-[var(--warning)] font-bold">{c.pendingMigrationsCount} متاح</span>
                        ) : (
                          <span className="text-[var(--text-secondary)]">محدث بالكامل</span>
                        )}
                      </td>
                      <td className="p-3 font-mono">{c.members?.length || 0}</td>
                      <td className="p-3 flex items-center gap-2">
                        <button
                          onClick={() => {
                            setSelectedCompanyId(c.id);
                            setActiveTab("companies");
                          }}
                          className="px-2.5 py-1 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>تفاصيل (10 أقسام)</span>
                        </button>
                        {c.companyStatus === "active" && (
                          <button
                            onClick={() => handleSwitchIntoCompany(c.id)}
                            className="px-2.5 py-1 bg-[var(--brand-subtle)] hover:bg-[var(--brand-hover)] border border-[var(--border-strong)] text-[var(--brand)] rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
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
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 space-y-2">
            <div className="text-xs font-bold text-[var(--text-secondary)] px-2 pb-2 border-b border-[var(--border)]">
              قائمة الشركات المسجلة ({cpData?.companies?.length || 0})
            </div>
            {(cpData?.companies || []).map((c: any) => (
              <button
                key={c.id}
                onClick={() => setSelectedCompanyId(c.id)}
                className={
                  "w-full text-right p-3 rounded-[var(--radius-md)] border transition-all cursor-pointer " +
                  (c.id === selectedCompany.id
                    ? "bg-[var(--brand-subtle)] border-[var(--border-strong)] text-[var(--text-primary)]"
                    : "bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--border-strong)]")
                }
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-[var(--brand)] font-bold">{c.companyCode}</span>
                  <span
                    className={
                      "text-[10px] px-2 py-0.5 rounded-full font-bold " +
                      (c.companyStatus === "active"
                        ? "bg-[var(--positive-subtle)] text-[var(--positive)]"
                        : "bg-[var(--negative-subtle)] text-[var(--negative)]")
                    }
                  >
                    {c.companyStatus}
                  </span>
                </div>
                <div className="text-xs font-bold mt-1 truncate">{c.companyName}</div>
                <div className="text-[10px] text-[var(--text-secondary)] font-mono mt-0.5">
                  Schema: v{c.database?.schemaVersion} • DB: {c.database?.supabaseProjectReference}
                </div>
              </button>
            ))}
          </div>

          {/* Right 10-Section Comprehensive Company Details */}
          <div className="lg:col-span-3 space-y-4">
            {/* Section 1 & 10: Company Overview & Lifecycle Controls */}
            <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 bg-[var(--brand-subtle)] text-[var(--brand)] rounded-lg font-mono text-xs font-bold">
                      {selectedCompany.companyCode}
                    </span>
                    <h2 className="text-lg font-black text-[var(--text-primary)]">{selectedCompany.companyName}</h2>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-1 font-mono">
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
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--negative-subtle)] hover:opacity-90 border border-[var(--negative)] text-[var(--negative)] rounded-[var(--radius-sm)] text-xs font-bold cursor-pointer"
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
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--positive-subtle)] hover:bg-[var(--brand-hover)] border border-[var(--border-strong)] text-[var(--positive)] rounded-[var(--radius-sm)] text-xs font-bold cursor-pointer"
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
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] rounded-[var(--radius-sm)] text-xs font-bold cursor-pointer"
                  >
                    <Archive className="w-4 h-4 text-[var(--brand)]" />
                    <span>نسخة احتياطية فورية</span>
                  </button>

                  {selectedCompany.companyStatus === "active" && (
                    <button
                      onClick={() => handleSwitchIntoCompany(selectedCompany.id)}
                      className="flex items-center gap-1.5 px-4 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] rounded-[var(--radius-sm)] text-xs font-bold cursor-pointer"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>الدخول لنظام الشركة</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 10 Sections Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] space-y-1.5">
                  <div className="text-[var(--text-secondary)] font-bold">1 & 2. البيانات القانونية والاشتراك</div>
                  <div>الاسم القانوني: <span className="text-[var(--text-primary)] font-bold">{selectedCompany.legalName}</span></div>
                  <div>الباقة: <span className="text-[var(--positive)] font-bold">{selectedCompany.plan?.planNameAr}</span></div>
                  <div>صلاحية الاشتراك: <span className="font-mono text-[var(--text-primary)]">{selectedCompany.subscriptionEndDate?.slice(0, 10)}</span></div>
                  <div>العملة والمنطقة: <span className="font-mono text-[var(--text-primary)]">{selectedCompany.currency} ({selectedCompany.timezone})</span></div>
                </div>

                <div className="bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] space-y-1.5">
                  <div className="text-[var(--text-secondary)] font-bold">3 & 4. صحة قاعدة البيانات وإصدار المخطط</div>
                  <div>المرجع: <span className="font-mono text-[var(--brand)] font-bold">{selectedCompany.database?.supabaseProjectReference}</span></div>
                  <div>الوضع: <span className="font-mono text-[var(--text-primary)]">{selectedCompany.database?.connectionMode}</span></div>
                  <div>إصدار المخطط: <span className="font-mono text-[var(--positive)] font-bold">v{selectedCompany.database?.schemaVersion}</span></div>
                  <div>التشفير الأمني: <span className="font-mono text-[var(--warning)]">AES-256-GCM Vault (No Plaintext Keys)</span></div>
                </div>

                <div className="bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] space-y-1.5">
                  <div className="text-[var(--text-secondary)] font-bold">7 & 9. عزل التخزين والنسخ الاحتياطي</div>
                  <div>نطاق التخزين المعزول: <span className="font-mono text-[var(--brand)]">{selectedCompany.database?.storageBucketPrefix}/*</span></div>
                  <div>عدد النسخ الاحتياطية الموثقة: <span className="font-mono text-[var(--text-primary)] font-bold">{selectedCompany.backupsCount}</span></div>
                  <div>آخر نسخة احتياطية: <span className="font-mono text-[var(--positive)]">{selectedCompany.latestBackup?.createdAt?.slice(0, 19) || "---"}</span></div>
                </div>
              </div>

              {/* Section 6: Company Members & Roles */}
              <div className="pt-2">
                <h3 className="text-xs font-bold text-[var(--text-primary)] mb-2">
                  6. المستخدمون والصلاحيات المرتبطون بهذه الشركة ({selectedCompany.members?.length || 0})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(selectedCompany.members || []).map((m: any) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)] flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-[var(--text-primary)]">{m.userFullName}</div>
                        <div className="text-[11px] text-[var(--text-secondary)] font-mono">{m.userEmail}</div>
                      </div>
                      <div className="text-left">
                        <span className="px-2 py-0.5 rounded bg-[var(--brand-subtle)] text-[var(--brand)] font-mono text-[10px] font-bold">
                          {m.roleCode}
                        </span>
                        <div className="text-[10px] text-[var(--positive)] mt-0.5">{m.membershipStatus}</div>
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
            className="lg:col-span-2 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4 text-xs"
          >
            <h2 className="text-base font-black text-[var(--text-primary)] flex items-center gap-2 border-b border-[var(--border)] pb-3">
              <Sparkles className="w-5 h-5 text-[var(--positive)]" />
              <span>معالج تأسيس وتجهيز شركة جديدة (9-Step Automated Tenant Provisioning)</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[var(--text-primary)] font-bold mb-1">اسم الشركة (Company Name) *</label>
                <input
                  required
                  value={provForm.companyName}
                  onChange={(e) => setProvForm({ ...provForm, companyName: e.target.value })}
                  placeholder="مثال: شركة النور للتجارة والتوريدات"
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[var(--text-primary)] font-bold mb-1">المعرف المختصر الفريد (Unique Slug) *</label>
                <input
                  required
                  value={provForm.companySlug}
                  onChange={(e) => setProvForm({ ...provForm, companySlug: e.target.value })}
                  placeholder="el-nour-trading"
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono"
                />
              </div>
              <div>
                <label className="block text-[var(--text-primary)] font-bold mb-1">الاسم القانوني (Legal Name)</label>
                <input
                  value={provForm.legalName}
                  onChange={(e) => setProvForm({ ...provForm, legalName: e.target.value })}
                  placeholder="شركة النور للتجارة ش.م.م"
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[var(--text-primary)] font-bold mb-1">الرقم الضريبي (Tax Number)</label>
                <input
                  value={provForm.taxNumber}
                  onChange={(e) => setProvForm({ ...provForm, taxNumber: e.target.value })}
                  placeholder="400-500-600"
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono"
                />
              </div>
              <div>
                <label className="block text-[var(--text-primary)] font-bold mb-1">البريد الرسمي للشركة *</label>
                <input
                  type="email"
                  required
                  value={provForm.companyEmail}
                  onChange={(e) => setProvForm({ ...provForm, companyEmail: e.target.value })}
                  placeholder="info@elnour.com"
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[var(--text-primary)] font-bold mb-1">باقة الاشتراك (Subscription Plan)</label>
                <select
                  value={provForm.subscriptionPlanId}
                  onChange={(e) => setProvForm({ ...provForm, subscriptionPlanId: e.target.value })}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-bold"
                >
                  {(cpData?.plans || []).map((p: any) => (
                    <option key={p.id} value={p.id}>
                      {p.planNameAr} ({p.priceAnnual} {p.currency}/سنوياً)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="border-t border-[var(--border)] pt-4 space-y-3">
              <div className="font-bold text-[var(--brand)]">إعدادات قاعدة البيانات المخصصة للشركة (Dedicated Tenant Database):</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[var(--text-primary)] font-bold mb-1">نمط ربط قاعدة البيانات</label>
                  <select
                    value={provForm.connectionMode}
                    onChange={(e) =>
                      setProvForm({
                        ...provForm,
                        connectionMode: e.target.value as "schema_per_tenant" | "dedicated_supabase" | "isolated_tenant_partition",
                      })
                    }
                    className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-bold"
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
                  <label className="block text-[var(--text-primary)] font-bold mb-1">منطقة قاعدة البيانات (Region)</label>
                  <input
                    value={provForm.databaseRegion}
                    onChange={(e) => setProvForm({ ...provForm, databaseRegion: e.target.value })}
                    className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono"
                  />
                </div>
              </div>

              {provForm.connectionMode === "schema_per_tenant" && (
                <div className="p-4 rounded-[var(--radius-md)] bg-[var(--positive-subtle)] border border-[var(--border-strong)] text-[var(--positive)] space-y-1.5">
                  <div className="font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[var(--positive)]" />
                    <span>تجهيز تلقائي بالكامل بدون الحاجة لإنشاء مشروع Supabase جديد ($0 تكلفة إضافية)</span>
                  </div>
                  <div className="text-[11px] text-[var(--text-primary)]">
                    سيقوم النظام بإنشاء مخطط PostgreSQL معزول بالكامل باسم{" "}
                    <span className="font-mono font-bold text-[var(--positive)]">
                      tenant_{(provForm.companySlug || "company_slug").trim().toLowerCase().replace(/[^a-z0-9]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "") || "new_company"}
                    </span>{" "}
                    بـ 29 جدول مستقل، وتهيئة الفرع والمستودع وشجرة الحسابات وحساب المدير في ثوانٍ بضغطة زر واحدة.
                  </div>
                </div>
              )}

              {provForm.connectionMode === "dedicated_supabase" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border-strong)]">
                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1">Supabase URL *</label>
                    <input
                      required
                      value={provForm.supabaseUrl}
                      onChange={(e) => setProvForm({ ...provForm, supabaseUrl: e.target.value })}
                      placeholder="https://xxxx.supabase.co"
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-[var(--text-primary)] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1">Anon Key *</label>
                    <input
                      required
                      type="password"
                      value={provForm.anonKey}
                      onChange={(e) => setProvForm({ ...provForm, anonKey: e.target.value })}
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-[var(--text-primary)] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1">Service Role Key (Encrypted AES-256) *</label>
                    <input
                      required
                      type="password"
                      value={provForm.serviceRoleKey}
                      onChange={(e) => setProvForm({ ...provForm, serviceRoleKey: e.target.value })}
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-[var(--text-primary)] font-mono"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-[var(--border)] pt-4 space-y-3">
              <div className="font-bold text-[var(--positive)]">حساب المدير الأول للشركة (Initial Company Admin):</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[var(--text-primary)] font-bold mb-1">اسم مدير الشركة *</label>
                  <input
                    required
                    value={provForm.adminFullName}
                    onChange={(e) => setProvForm({ ...provForm, adminFullName: e.target.value })}
                    placeholder="أحمد محمود"
                    className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-primary)] font-bold mb-1">البريد الإلكتروني للمدير *</label>
                  <input
                    type="email"
                    required
                    value={provForm.adminEmail}
                    onChange={(e) => setProvForm({ ...provForm, adminEmail: e.target.value })}
                    placeholder="ceo@elnour.com"
                    className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-primary)] font-bold mb-1">كلمة المرور المبدئية *</label>
                  <input
                    type="text"
                    required
                    value={provForm.adminPassword}
                    onChange={(e) => setProvForm({ ...provForm, adminPassword: e.target.value })}
                    className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={actionBusy}
              className="w-full py-3 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] font-black rounded-[var(--radius-sm)] cursor-pointer"
            >
              {actionBusy ? "جاري تنفيذ خطوات التجهيز الـ 9..." : "بدء التجهيز الآلي وتفعيل الشركة (Execute 9-Step Provisioning)"}
            </button>
          </form>

          {/* Right 9-Step Workflow Status Panel */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-3 text-xs">
            <h3 className="font-bold text-[var(--text-primary)] border-b border-[var(--border)] pb-2">
              خطوات التجهيز القياسية المعزولة (Idempotent 9-Step Pipeline)
            </h3>
            {(lastProvisionedJob?.stepsLog || cpData?.provisioningJobs?.[0]?.stepsLog || []).map(
              (s: any) => (
                <div
                  key={s.stepNumber}
                  className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)] flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-[var(--positive-subtle)] text-[var(--positive)] font-mono text-[10px] font-bold flex items-center justify-center">
                      {s.stepNumber}
                    </span>
                    <span className="text-[var(--text-primary)] font-semibold">{s.stepTitle}</span>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-[var(--positive)] shrink-0" />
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
            className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4"
          >
            <h3 className="text-sm font-black text-[var(--text-primary)] border-b border-[var(--border)] pb-3">
              ربط مستخدم بشركة أو تعديل صلاحياته (Multi-Company Access)
            </h3>
            <div>
              <label className="block text-[var(--text-primary)] font-bold mb-1">الشركة المستهدفة *</label>
              <select
                value={memberForm.companyId}
                onChange={(e) => setMemberForm({ ...memberForm, companyId: e.target.value })}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-bold"
              >
                {(cpData?.companies || []).map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName} ({c.companyCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[var(--text-primary)] font-bold mb-1">البريد الإلكتروني للمستخدم *</label>
              <input
                type="email"
                required
                value={memberForm.email}
                onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                placeholder="user@company.com"
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--text-primary)] font-bold mb-1">الاسم الكامل *</label>
              <input
                required
                value={memberForm.fullName}
                onChange={(e) => setMemberForm({ ...memberForm, fullName: e.target.value })}
                placeholder="اسم المستخدم"
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-[var(--text-primary)] font-bold mb-1">الدور داخل الشركة (Tenant Role)</label>
              <select
                value={memberForm.roleCode}
                onChange={(e) => setMemberForm({ ...memberForm, roleCode: e.target.value })}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-bold"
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
              <label className="block text-[var(--text-primary)] font-bold mb-1">حالة العضوية</label>
              <select
                value={memberForm.membershipStatus}
                onChange={(e) => setMemberForm({ ...memberForm, membershipStatus: e.target.value })}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-bold"
              >
                <option value="active">نشطة (Active)</option>
                <option value="suspended">موقوفة مؤقتاً (Suspended)</option>
                <option value="revoked">ملغاة (Revoked)</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={actionBusy}
              className="w-full py-2.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] cursor-pointer"
            >
              حفظ العضوية والصلاحية
            </button>
          </form>

          <div className="lg:col-span-2 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4">
            <h3 className="text-sm font-black text-[var(--text-primary)]">
              سجل العضويات عبر الشركات (Multi-Company Memberships Matrix)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
                    <th className="p-2.5">المستخدم</th>
                    <th className="p-2.5">البريد الإلكتروني</th>
                    <th className="p-2.5">الشركة</th>
                    <th className="p-2.5">الدور في الشركة</th>
                    <th className="p-2.5">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {(cpData?.companies || []).flatMap((c: any) =>
                    (c.members || []).map((m: any) => (
                      <tr key={m.id}>
                        <td className="p-2.5 font-bold text-[var(--text-primary)]">{m.userFullName}</td>
                        <td className="p-2.5 font-mono text-[var(--text-primary)]">{m.userEmail}</td>
                        <td className="p-2.5 text-[var(--brand)] font-bold">{c.companyName}</td>
                        <td className="p-2.5 font-mono text-[var(--positive)]">{m.roleCode}</td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded bg-[var(--positive-subtle)] text-[var(--positive)] text-[10px] font-bold">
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
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-black text-[var(--text-primary)] flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-[var(--positive)]" />
                  <span>نظام إدارة ترقيات قواعد البيانات المركزي (Central Tenant Migration Runner)</span>
                </h2>
                <p className="text-[var(--text-secondary)] mt-0.5">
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
                  className="px-3.5 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--warning)] font-bold rounded-[var(--radius-sm)] cursor-pointer"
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
                  className="px-4 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] cursor-pointer"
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
                  className="p-4 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] border border-[var(--border)] flex items-center justify-between"
                >
                  <div>
                    <div className="font-bold text-[var(--text-primary)]">{c.companyName}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] font-mono mt-0.5">
                      الإصدار الحالي: <span className="text-[var(--positive)] font-bold">v{c.database?.schemaVersion}</span> • ترقيات معلقة:{" "}
                      <span className="text-[var(--warning)] font-bold">{c.pendingMigrationsCount}</span>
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
                      className="px-2.5 py-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-lg font-bold cursor-pointer"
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
                      className="px-3 py-1.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] rounded-lg font-bold cursor-pointer"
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
                  <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
                    <th className="p-2.5">رقم الإصدار</th>
                    <th className="p-2.5">اسم الترقية</th>
                    <th className="p-2.5">ملف SQL</th>
                    <th className="p-2.5">بصمة التحقق (SHA-256)</th>
                    <th className="p-2.5">التوافق العكسي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {(cpData?.migrationRegistry || []).map((m: any) => (
                    <tr key={m.id}>
                      <td className="p-2.5 font-mono font-bold text-[var(--brand)]">v{m.versionNumber}</td>
                      <td className="p-2.5 font-bold text-[var(--text-primary)]">{m.migrationName}</td>
                      <td className="p-2.5 font-mono text-[var(--text-secondary)]">{m.sqlFilename}</td>
                      <td className="p-2.5 font-mono text-[var(--text-secondary)]">{m.checksumSha256?.slice(0, 16)}...</td>
                      <td className="p-2.5">
                        <span className="px-2 py-0.5 rounded bg-[var(--positive-subtle)] text-[var(--positive)] text-[10px] font-bold">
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
            className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4"
          >
            <h3 className="text-sm font-black text-[var(--text-primary)]">إصدار تحديث مركزي جديد للتطبيق</h3>
            <div>
              <label className="block text-[var(--text-primary)] font-bold mb-1">رقم الإصدار (Version) *</label>
              <input
                required
                value={releaseForm.versionNumber}
                onChange={(e) => setReleaseForm({ ...releaseForm, versionNumber: e.target.value })}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--text-primary)] font-bold mb-1">عنوان الإصدار *</label>
              <input
                required
                value={releaseForm.releaseTitle}
                onChange={(e) => setReleaseForm({ ...releaseForm, releaseTitle: e.target.value })}
                placeholder="تحسينات التقارير المالية والمخزون"
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-[var(--text-primary)] font-bold mb-1">أدنى إصدار مخطط متوافق</label>
              <input
                value={releaseForm.minCompatibleSchemaVersion}
                onChange={(e) =>
                  setReleaseForm({ ...releaseForm, minCompatibleSchemaVersion: e.target.value })
                }
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={actionBusy}
              className="w-full py-2.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] cursor-pointer"
            >
              نشر الإصدار لجميع الشركات
            </button>
          </form>

          <div className="lg:col-span-2 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-3">
            <h3 className="text-sm font-black text-[var(--text-primary)]">سجل إصدارات تطبيق مخالصة (Mokhalasa ERP) الموحد</h3>
            {(cpData?.applicationVersions || []).map((v: any) => (
              <div
                key={v.id}
                className="p-4 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] border border-[var(--border)] flex items-center justify-between"
              >
                <div>
                  <div className="font-bold text-[var(--text-primary)]">
                    v{v.versionNumber} — {v.releaseTitle}
                  </div>
                  <div className="text-[var(--text-secondary)] mt-1">{v.releaseNotes}</div>
                  <div className="text-[11px] font-mono text-[var(--text-secondary)] mt-1">
                    Required Schema: v{v.requiredSchemaVersion} (Min: v{v.minCompatibleSchemaVersion})
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[var(--positive-subtle)] text-[var(--positive)] font-bold text-[10px]">
                  {v.releaseStatus}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: VERIFIED BACKUPS & CONTROL TOTALS */}
      {activeTab === "backups" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4 text-xs">
          <h2 className="text-sm font-black text-[var(--text-primary)]">
            سجل النسخ الاحتياطية الموثقة ومجاميع الرقابة المحاسبية (Verified Backups & Financial Control Totals)
          </h2>
          <div className="space-y-3">
            {(cpData?.backups || []).map((b: any) => (
              <div key={b.id} className="p-4 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] border border-[var(--border)] space-y-2">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-[var(--text-primary)] font-mono">
                    {b.backupPath} ({b.backupType})
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--positive-subtle)] text-[var(--positive)] font-bold">
                    {b.verificationStatus} • Schema v{b.schemaVersion}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-mono text-[var(--text-primary)] bg-[var(--bg-surface)] p-3 rounded-[var(--radius-sm)]">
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
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4 text-xs">
          <h2 className="text-sm font-black text-[var(--text-primary)]">
            سجل التدقيق الأمني المركزي للمنصة (Platform Security & Operations Audit Trail)
          </h2>
          <div className="space-y-2">
            {(cpData?.auditLogs || []).map((log: any) => (
              <div
                key={log.id}
                className="p-3.5 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] border border-[var(--border)] flex items-center justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[var(--brand-subtle)] text-[var(--brand)] font-mono text-[10px] font-bold">
                      {log.actionType}
                    </span>
                    <span className="text-[var(--text-primary)] font-bold">{log.description}</span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] font-mono mt-1">
                    Actor: {log.actorEmail} ({log.actorRole}) • Category: {log.actionCategory}
                  </div>
                </div>
                <div className="text-[11px] font-mono text-[var(--text-secondary)]">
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