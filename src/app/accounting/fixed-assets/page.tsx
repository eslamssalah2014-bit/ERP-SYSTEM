"use client";

import React, { useState, useMemo } from "react";
import { useERP } from "@/context/erp-context";
import { FixedAsset, FixedAssetType, FixedAssetStatus, Account } from "@/types/erp";
import { computeAssetDepreciation } from "@/lib/accounting-engine";
import { formatCurrency, formatDate } from "@/lib/utils";
import { exportTableToExcel } from "@/lib/excel-export";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { ReportPrintHeader } from "@/components/ui/ReportPrintHeader";
import {
  Buildings as Building2,
  Plus,
  MagnifyingGlass as Search,
  Printer,
  DownloadSimple as Download,
  CalendarBlank as Calendar,
  PencilSimple as Edit2,
  Trash as Trash2,
  Eye,
  CheckCircle as CheckCircle2,
  XCircle,
  Funnel as Filter,
  FileXls as FileSpreadsheet,
  Sparkle as Sparkles,
  Truck,
  Monitor,
  Armchair,
  Wrench,
  Bank as Landmark,
  ArrowRight,
  BookOpen,
  Stack as Layers,
} from "@phosphor-icons/react";
import SearchableSelect, { SearchableOption } from "@/components/ui/SearchableSelect";

export default function FixedAssetsRegisterPage() {
  const {
    fixedAssets,
    addFixedAsset,
    updateFixedAsset,
    deleteFixedAsset,
    accounts,
    costCenters,
    organization,
    activeBranchId,
    locale,
    showToast,
    isLoadingData
  } = useERP();

  const isAr = locale === "ar";
  const todayStr = new Date().toISOString().split("T")[0];
  const currentFiscalYear = new Date().getFullYear();
  const defaultFiscalStart = `${currentFiscalYear}-01-01`;

  // Views: "register" (سجل الأصول الرئيسي) | "balances_report" (تقرير أرصدة الأصول)
  const [activeTab, setActiveTab] = useState<"register" | "balances_report">("register");

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [accountFilter, setAccountFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [reportDateFrom, setReportDateFrom] = useState(defaultFiscalStart);
  const [reportDateTo, setReportDateTo] = useState(todayStr);

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<FixedAsset | null>(null);
  const [viewingAsset, setViewingAsset] = useState<FixedAsset | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form Fields
  const [formCode, setFormCode] = useState("");
  const [formName, setFormName] = useState("");
  const [formAccountId, setFormAccountId] = useState("");
  const [formPurchaseDate, setFormPurchaseDate] = useState(todayStr);
  const [formPurchaseValue, setFormPurchaseValue] = useState<number | "">("");
  const [formBeginningDeprec, setFormBeginningDeprec] = useState<number | "">("");
  const [formDeprecRate, setFormDeprecRate] = useState<number | "">("");
  const [formStatus, setFormStatus] = useState<FixedAssetStatus>("active");
  const [formCostCenterId, setFormCostCenterId] = useState("");
  const [formNotes, setFormNotes] = useState("");

  // Filter COA for Fixed Asset parent / main accounts (Code 12 or 1201 or names)
  const fixedAssetAccounts = useMemo(() => {
    return accounts.filter(acc => {
      const code = acc.code || "";
      const isFixedCode = code.startsWith("12") || code.startsWith("1201");
      const isFixedName =
        acc.nameAr.includes("أصول ثابتة") ||
        acc.nameAr.includes("أراضي") ||
        acc.nameAr.includes("مباني") ||
        acc.nameAr.includes("سيارات") ||
        acc.nameAr.includes("آلات") ||
        acc.nameAr.includes("معدات") ||
        acc.nameAr.includes("أجهزة") ||
        acc.nameAr.includes("حاسب") ||
        acc.nameAr.includes("أثاث");
      return (isFixedCode || isFixedName) && acc.nature === "debit";
    }).sort((a, b) => (a.code || "").localeCompare(b.code || ""));
  }, [accounts]);

  // Asset-related Cost Centers (Requirement 11)
  const assetCostCenters = useMemo(() => {
    return costCenters.filter(cc => {
      const code = (cc.code || "").toUpperCase();
      const name = cc.nameAr || "";
      const isAssetCode = code.startsWith("A") || code.startsWith("AST") || code.startsWith("FA");
      const isAssetName =
        name.includes("سيار") ||
        name.includes("مبن") ||
        name.includes("أرض") ||
        name.includes("ارض") ||
        name.includes("اثاث") ||
        name.includes("أثاث") ||
        name.includes("كمبيوتر") ||
        name.includes("حاسب") ||
        name.includes("مكتب") ||
        name.includes("أصل") ||
        name.includes("تجهيز");
      const parent = costCenters.find(p => p.id === cc.parentId);
      const isParentAsset = parent && (
        (parent.code || "").toUpperCase().startsWith("A") ||
        parent.nameAr?.includes("أصل") ||
        parent.nameAr?.includes("مبان") ||
        parent.nameAr?.includes("سيار") ||
        parent.nameAr?.includes("اثاث")
      );
      return isAssetCode || isAssetName || isParentAsset;
    });
  }, [costCenters]);

  // Searchable Select Options for Form (Requirement 6)
  const accountSelectOptions = useMemo<SearchableOption[]>(() => {
    return fixedAssetAccounts.map(acc => ({
      value: acc.id,
      label: isAr ? acc.nameAr : (acc.nameEn || acc.nameAr),
      code: acc.code,
      subtitle: `${isAr ? "المستوى" : "Level"} ${acc.level}`,
      badge: isAr ? "حساب أصل" : "Asset GL",
      badgeColor: "bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]"
    }));
  }, [fixedAssetAccounts, isAr]);

  const costCenterSelectOptions = useMemo<SearchableOption[]>(() => {
    return costCenters.map(cc => {
      const isAsset = assetCostCenters.some(a => a.id === cc.id);
      return {
        value: cc.id,
        label: isAr ? cc.nameAr : (cc.nameEn || cc.nameAr),
        code: cc.code,
        subtitle: isAsset ? (isAr ? "مركز تكلفة أصل ثابت" : "Fixed Asset CC") : (isAr ? "مركز تكلفة تشغيلي" : "Operational CC"),
        badge: isAsset ? (isAr ? "أصل" : "Asset") : undefined,
        badgeColor: isAsset ? "bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)]" : undefined
      };
    });
  }, [costCenters, assetCostCenters, isAr]);

  // Asset type icons helper
  const getAssetIcon = (accCode?: string, name?: string) => {
    const text = (accCode || "") + " " + (name || "");
    if (text.includes("سيار") || text.includes("1201003")) return <Truck className="w-4 h-4 text-[var(--warning)]" />;
    if (text.includes("حاسب") || text.includes("كمبيوتر") || text.includes("1201005")) return <Monitor className="w-4 h-4 text-[var(--brand)]" />;
    if (text.includes("مبان") || text.includes("عقار") || text.includes("1201002")) return <Building2 className="w-4 h-4 text-[var(--positive)]" />;
    if (text.includes("أثاث") || text.includes("فرش") || text.includes("1201006")) return <Armchair className="w-4 h-4 text-[var(--brand)]" />;
    if (text.includes("آلات") || text.includes("معدات") || text.includes("1201004")) return <Wrench className="w-4 h-4 text-[var(--warning)]" />;
    return <Landmark className="w-4 h-4 text-[var(--brand)]" />;
  };

  // Asset Master Data Calculations (Requirement 3: Natural sort by Asset Code ascending)
  const assetMasterRows = useMemo(() => {
    return fixedAssets
      .map(asset => {
        const parentAcc = accounts.find(a => a.id === asset.accountId);
        const calc = computeAssetDepreciation(asset, todayStr);
        const currentBookValue = calc.currentAssetValue;
        const currentDeprec = calc.currentPeriodDepreciation;
        const totalAccumDeprec = calc.accumulatedDepreciation;

        return {
          ...asset,
          accountCode: parentAcc?.code || "",
          accountNameAr: parentAcc?.nameAr || "",
          accountNameEn: parentAcc?.nameEn || "",
          openingAssetValue: calc.openingAssetValue,
          currentDepreciation: currentDeprec,
          accumulatedDepreciation: totalAccumDeprec,
          currentBookValue: currentBookValue,
        };
      })
      .sort((a, b) => (a.code || "").localeCompare(b.code || "", undefined, { numeric: true, sensitivity: "base" }));
  }, [fixedAssets, accounts, todayStr]);

  // Filtered Assets for Master Register (Requirement 3: Natural sort by Asset Code ascending)
  const filteredMasterAssets = useMemo(() => {
    return assetMasterRows
      .filter(a => {
        if (statusFilter !== "all" && a.status !== statusFilter) return false;
        if (accountFilter !== "all" && a.accountId !== accountFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchCode = a.code?.toLowerCase().includes(q);
          const matchName = a.name?.toLowerCase().includes(q);
          const matchAcc = a.accountNameAr?.toLowerCase().includes(q) || a.accountCode?.includes(q);
          if (!matchCode && !matchName && !matchAcc) return false;
        }
        return true;
      })
      .sort((a, b) => (a.code || "").localeCompare(b.code || "", undefined, { numeric: true, sensitivity: "base" }));
  }, [assetMasterRows, statusFilter, accountFilter, searchQuery]);

  // Asset Balances Report Rows (Requirement 3: Natural sort by Asset Code ascending; Requirement 2: Opening Asset Value)
  const assetBalancesReportRows = useMemo(() => {
    return fixedAssets
      .filter(a => {
        if (accountFilter !== "all" && a.accountId !== accountFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchCode = a.code?.toLowerCase().includes(q);
          const matchName = a.name?.toLowerCase().includes(q);
          if (!matchCode && !matchName) return false;
        }
        return true;
      })
      .map(asset => {
        const parentAcc = accounts.find(a => a.id === asset.accountId);
        // Calculate depreciation within selected date range
        const calc = computeAssetDepreciation(asset, reportDateTo, reportDateFrom, reportDateTo);
        const purchaseVal = Number(asset.purchaseValue) || 0;
        const openingDeprec = Number(asset.beginningDepreciation) || 0;
        const currentPeriodDeprec = calc.currentPeriodDepreciation;
        const totalAccumDeprec = calc.accumulatedDepreciation;
        const endingBookVal = calc.currentAssetValue;

        return {
          id: asset.id,
          assetName: asset.name,
          assetCode: asset.code,
          accountName: parentAcc ? `${parentAcc.code} - ${parentAcc.nameAr}` : (isAr ? "غير محدد" : "Unspecified"),
          purchaseDate: asset.purchaseDate,
          purchaseValue: purchaseVal,
          openingAssetValue: calc.openingAssetValue,
          openingDepreciation: openingDeprec,
          currentPeriodDepreciation: currentPeriodDeprec,
          accumulatedDepreciation: totalAccumDeprec,
          endingBookValue: endingBookVal,
          status: asset.status
        };
      })
      .sort((a, b) => (a.assetCode || "").localeCompare(b.assetCode || "", undefined, { numeric: true, sensitivity: "base" }));
  }, [fixedAssets, accounts, accountFilter, searchQuery, reportDateFrom, reportDateTo, isAr]);

  // Register KPI Totals (Requirement 11)
  const totalPurchaseValue = useMemo(() => filteredMasterAssets.reduce((s, a) => s + (Number(a.purchaseValue) || 0), 0), [filteredMasterAssets]);
  const totalOpeningAssetValue = useMemo(() => filteredMasterAssets.reduce((s, a) => s + (Number(a.openingAssetValue) || 0), 0), [filteredMasterAssets]);
  const totalOpeningDeprec = useMemo(() => filteredMasterAssets.reduce((s, a) => s + (Number(a.beginningDepreciation) || 0), 0), [filteredMasterAssets]);
  const totalPeriodDeprec = useMemo(() => filteredMasterAssets.reduce((s, a) => s + (Number(a.currentDepreciation) || 0), 0), [filteredMasterAssets]);
  const totalAccumulatedDeprec = useMemo(() => filteredMasterAssets.reduce((s, a) => s + (Number(a.accumulatedDepreciation) || 0), 0), [filteredMasterAssets]);
  const totalCurrentBookValue = useMemo(() => filteredMasterAssets.reduce((s, a) => s + (Number(a.currentBookValue) || 0), 0), [filteredMasterAssets]);

  // Asset Balances Report Totals (Requirement 11)
  const reportTotals = useMemo(() => {
    return assetBalancesReportRows.reduce(
      (acc, row) => ({
        purchaseValue: acc.purchaseValue + row.purchaseValue,
        openingAssetValue: acc.openingAssetValue + row.openingAssetValue,
        openingDepreciation: acc.openingDepreciation + row.openingDepreciation,
        currentPeriodDepreciation: acc.currentPeriodDepreciation + row.currentPeriodDepreciation,
        accumulatedDepreciation: acc.accumulatedDepreciation + row.accumulatedDepreciation,
        endingBookValue: acc.endingBookValue + row.endingBookValue,
      }),
      {
        purchaseValue: 0,
        openingAssetValue: 0,
        openingDepreciation: 0,
        currentPeriodDepreciation: 0,
        accumulatedDepreciation: 0,
        endingBookValue: 0,
      }
    );
  }, [assetBalancesReportRows]);

  // Open Form Modal (Add / Edit)
  const handleOpenAddModal = () => {
    setEditingAsset(null);
    setFormError(null);
    const generatedCode = `AST-${String(fixedAssets.length + 1).padStart(4, "0")}`;
    setFormCode(generatedCode);
    setFormName("");
    setFormAccountId(fixedAssetAccounts[0]?.id || "");
    setFormPurchaseDate(todayStr);
    setFormPurchaseValue("");
    setFormBeginningDeprec(0);
    setFormDeprecRate(10);
    setFormStatus("active");
    setFormCostCenterId("");
    setFormNotes("");
    setIsFormModalOpen(true);
  };

  const handleOpenEditModal = (asset: FixedAsset) => {
    setEditingAsset(asset);
    setFormError(null);
    setFormCode(asset.code || "");
    setFormName(asset.name || "");
    setFormAccountId(asset.accountId || "");
    setFormPurchaseDate(asset.purchaseDate || todayStr);
    setFormPurchaseValue(asset.purchaseValue || 0);
    setFormBeginningDeprec(asset.beginningDepreciation || 0);
    setFormDeprecRate(asset.depreciationRate || 10);
    setFormStatus(asset.status || "active");
    setFormCostCenterId(asset.costCenterId || "");
    setFormNotes(asset.notes || "");
    setIsFormModalOpen(true);
  };

  // Requirement 11: Auto-populate Asset Name & Code from Cost Centers
  const handleSelectCostCenter = (costCenterId: string) => {
    if (!costCenterId) return;
    const cc = costCenters.find(c => c.id === costCenterId);
    if (!cc) return;
    setFormCode(cc.code || "");
    setFormName(cc.nameAr || "");
    setFormCostCenterId(cc.id);

    const code = (cc.code || "").toUpperCase();
    const name = cc.nameAr || "";
    let matchingAcc: Account | undefined;
    if (code.startsWith("ACA") || name.includes("سيار")) {
      matchingAcc = fixedAssetAccounts.find(a => (a.code || "").includes("1201003") || a.nameAr.includes("سيارات"));
    } else if (code.startsWith("ABU") || name.includes("مبن")) {
      matchingAcc = fixedAssetAccounts.find(a => (a.code || "").includes("1201002") || a.nameAr.includes("مباني"));
    } else if (code.startsWith("ALA") || name.includes("أرض") || name.includes("ارض")) {
      matchingAcc = fixedAssetAccounts.find(a => (a.code || "").includes("1201001") || a.nameAr.includes("أراضي"));
    } else if (code.startsWith("AFU") || name.includes("اثاث") || name.includes("أثاث") || name.includes("تجهيز") || name.includes("مكتب")) {
      matchingAcc = fixedAssetAccounts.find(a => (a.code || "").includes("1201006") || a.nameAr.includes("أثاث"));
    } else if (code.startsWith("ACO") || name.includes("كمبيوتر") || name.includes("حاسب")) {
      matchingAcc = fixedAssetAccounts.find(a => (a.code || "").includes("1201005") || a.nameAr.includes("حاسب"));
    }
    if (matchingAcc) {
      setFormAccountId(matchingAcc.id);
    }
    showToast(isAr ? `تم استرجاع اسم وكود الأصل من مركز التكلفة [${cc.code}]` : `Loaded from Cost Center [${cc.code}]`, "success");
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formCode.trim()) {
      setFormError(isAr ? "يرجى إدخال كود الأصل" : "Please enter asset code");
      return;
    }
    if (!formName.trim()) {
      setFormError(isAr ? "يرجى إدخال اسم الأصل" : "Please enter asset name");
      return;
    }
    if (!formAccountId) {
      setFormError(isAr ? "يرجى اختيار حساب الأصل الرئيسي" : "Please select main asset account");
      return;
    }
    if (formPurchaseValue === "" || Number(formPurchaseValue) < 0) {
      setFormError(isAr ? "يرجى إدخال قيمة شراء صحيحة" : "Please enter valid purchase value");
      return;
    }

    setIsSubmitting(true);
    try {
      // Strict preservation: Opening asset never automatically degrades to purchased (Requirement 1)
      const isOpening = Boolean(
        editingAsset && (
          editingAsset.assetType === "opening" ||
          (editingAsset.code && editingAsset.code.startsWith("AST-OP"))
        )
      );
      const resolvedType: FixedAssetType = isOpening ? "opening" : (editingAsset?.assetType || "purchased");

      const assetData = {
        organizationId: organization.id,
        branchId: activeBranchId,
        code: formCode.trim(),
        name: formName.trim(),
        assetType: resolvedType,
        accountId: formAccountId,
        purchaseDate: formPurchaseDate,
        purchaseValue: Number(formPurchaseValue) || 0,
        beginningDepreciation: Number(formBeginningDeprec) || 0,
        depreciationRate: Number(formDeprecRate) || 0,
        status: formStatus,
        costCenterId: formCostCenterId || undefined,
        notes: formNotes.trim() || undefined,
      };

      if (editingAsset) {
        await updateFixedAsset(editingAsset.id, assetData);
        showToast(isAr ? "تم تحديث بيانات الأصل بنجاح" : "Asset updated successfully", "success");
      } else {
        await addFixedAsset(assetData);
        showToast(isAr ? "تم تسجيل الأصل الثابت بنجاح" : "Asset created successfully", "success");
      }
      setIsFormModalOpen(false);
    } catch (err: any) {
      console.error("Save asset error:", err);
      setFormError(err?.message || (isAr ? "حدث خطأ أثناء حفظ الأصل" : "Failed to save asset"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (confirm(isAr ? `هل أنت متأكد من حذف الأصل (${name})؟` : `Are you sure you want to delete ${name}?`)) {
      try {
        await deleteFixedAsset(id);
        showToast(isAr ? "تم حذف الأصل بنجاح" : "Asset deleted", "success");
      } catch (err: any) {
        showToast(err?.message || (isAr ? "فشل حذف الأصل" : "Failed to delete asset"), "error");
      }
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleExportExcel = () => {
    const tableId = activeTab === "register" ? "fixed-assets-master-table" : "fixed-assets-balances-table";
    const filename = activeTab === "register" ? "سجل_الاصول_الثابتة" : "تقرير_ارصدة_الاصول_الثابتة";
    exportTableToExcel(tableId, filename);
  };

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={8} summaryCards={3} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Print Header */}
      <div className="hidden print:block">
        <ReportPrintHeader
          organization={organization}
          reportTitleAr={activeTab === "register" ? "سجل الأصول الثابتة (بيانات رئيسية)" : "تقرير أرصدة الأصول الثابتة"}
          reportTitleEn={activeTab === "register" ? "Fixed Assets Master Register" : "Fixed Asset Balances Report"}
          dateFrom={activeTab === "balances_report" ? reportDateFrom : undefined}
          dateTo={activeTab === "balances_report" ? reportDateTo : todayStr}
          locale={locale}
        />
      </div>

      {/* Main Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)] print:hidden">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <Building2 className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "سجل الأصول الثابتة (Fixed Assets Register)" : "Fixed Assets Register"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? "إدارة الأصول الثابتة، تكلفة الشراء، الإهلاك المتراكم، والقيمة الدفترية الحالية منفصلة تماماً عن مجمع الإهلاك"
              : "Comprehensive Fixed Asset Master Data with acquisition cost, accumulated depreciation, and book value"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-2 px-3.5 py-2.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-all"
          >
            <Download className="w-4 h-4 text-[var(--positive)]" />
            <span>{isAr ? "تصدير Excel" : "Excel"}</span>
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-2 px-3.5 py-2.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-all"
          >
            <Printer className="w-4 h-4 text-[var(--brand)]" />
            <span>{isAr ? "طباعة" : "Print"}</span>
          </button>
          <button
            onClick={handleOpenAddModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? "إضافة أصل جديد" : "Add Asset"}</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 bg-[var(--bg-surface)] p-2 rounded-[var(--radius-md)] border border-[var(--border)] print:hidden">
        <button
          onClick={() => setActiveTab("register")}
          className={`px-4 py-2.5 rounded-[var(--radius-sm)] text-xs font-bold flex items-center gap-2 transition-all ${
            activeTab === "register"
              ? "bg-[var(--brand)] text-[var(--brand-on)]  "
              : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>{isAr ? "سجل الأصول (بيانات رئيسية)" : "Asset Master Register"}</span>
        </button>
        <button
          onClick={() => setActiveTab("balances_report")}
          className={`px-4 py-2.5 rounded-[var(--radius-sm)] text-xs font-bold flex items-center gap-2 transition-all ${
            activeTab === "balances_report"
              ? "bg-[var(--brand)] text-[var(--brand-on)]  "
              : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>{isAr ? "تقرير أرصدة الأصول الثابتة" : "Asset Balances Report"}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 print:hidden">
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4">
          <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "عدد الأصول الثابتة" : "Total Assets"}</span>
          <span className="text-xl font-bold font-mono text-[var(--text-primary)] mt-1 block">{filteredMasterAssets.length}</span>
        </div>
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4">
          <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "إجمالي قيمة الشراء (التكلفة التاريخية)" : "Historical Cost"}</span>
          <span className="text-xl font-bold font-mono text-[var(--positive)] mt-1 block">
            {formatCurrency(totalPurchaseValue, organization.currency, locale)}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4">
          <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "إجمالي مجمع الإهلاك" : "Total Depreciation"}</span>
          <span className="text-xl font-bold font-mono text-[var(--warning)] mt-1 block">
            {formatCurrency(totalAccumulatedDeprec, organization.currency, locale)}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4">
          <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "صافي القيمة الدفترية الحالية" : "Net Book Value"}</span>
          <span className="text-xl font-bold font-mono text-[var(--brand)] mt-1 block">
            {formatCurrency(totalCurrentBookValue, organization.currency, locale)}
          </span>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] print:hidden">
        {/* Search */}
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute top-3 right-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isAr ? "بحث بكود الأصل، اسم الأصل، أو اسم الحساب..." : "Search by asset code, name, or account..."}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] pr-9 pl-3 py-2.5 rounded-[var(--radius-sm)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>

        {/* Main Asset Account Filter */}
        <div>
          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] rounded-[var(--radius-sm)] px-3 py-2.5 focus:outline-none focus:border-[var(--brand)]"
          >
            <option value="all">{isAr ? "جميع حسابات الأصول" : "All Asset Accounts"}</option>
            {fixedAssetAccounts.map(acc => (
              <option key={acc.id} value={acc.id}>
                {acc.code} - {acc.nameAr}
              </option>
            ))}
          </select>
        </div>

        {/* Status Filter (Register View) OR Date Filter (Report View) */}
        {activeTab === "register" ? (
          <div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] rounded-[var(--radius-sm)] px-3 py-2.5 focus:outline-none focus:border-[var(--brand)]"
            >
              <option value="all">{isAr ? "جميع الحالات" : "All Statuses"}</option>
              <option value="active">{isAr ? "نشط (قيد الاستخدام)" : "Active"}</option>
              <option value="inactive">{isAr ? "معطل / موقوف" : "Inactive"}</option>
            </select>
          </div>
        ) : (
          <div className="flex gap-2">
            <input
              type="date"
              value={reportDateFrom}
              onChange={(e) => setReportDateFrom(e.target.value)}
              className="w-1/2 bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] rounded-[var(--radius-sm)] px-2 py-2 focus:outline-none focus:border-[var(--brand)]"
              title={isAr ? "من تاريخ" : "From Date"}
            />
            <input
              type="date"
              value={reportDateTo}
              onChange={(e) => setReportDateTo(e.target.value)}
              className="w-1/2 bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] rounded-[var(--radius-sm)] px-2 py-2 focus:outline-none focus:border-[var(--brand)]"
              title={isAr ? "إلى تاريخ" : "To Date"}
            />
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* TAB 1: MASTER ASSETS REGISTER TABLE (Requirement 2 & 11) */}
      {/* ------------------------------------------------------------- */}
      {activeTab === "register" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table id="fixed-assets-master-table" className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg">#</th>
                  <th className="p-3.5 font-mono">{isAr ? "كود الأصل" : "Asset Code"}</th>
                  <th className="p-3.5">{isAr ? "اسم الأصل الفرعي" : "Sub Asset Name"}</th>
                  <th className="p-3.5">{isAr ? "الحساب الرئيسي للأصل" : "Main Asset Account"}</th>
                  <th className="p-3.5">{isAr ? "تاريخ الشراء" : "Purchase Date"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "إجمالي التكلفة التاريخية" : "Historical Cost"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)]">{isAr ? "قيمة الأصل الافتتاحية" : "Opening Asset Value"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "إهلاك أول المدة" : "Opening Deprec"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "إهلاك الفترة" : "Period Deprec"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "مجمع الإهلاك" : "Accumulated"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--positive)]">{isAr ? "القيمة الدفترية" : "Book Value"}</th>
                  <th className="p-3.5 text-center">{isAr ? "الحالة" : "Status"}</th>
                  <th className="p-3.5">{isAr ? "ملاحظات" : "Notes"}</th>
                  <th className="p-3.5 rounded-l-lg text-center print:hidden">{isAr ? "الإجراءات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredMasterAssets.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="p-8 text-center text-[var(--text-secondary)] font-sans">
                      {isAr ? "لا توجد أصول ثابتة مسجلة مطابقة لمعايير البحث" : "No fixed assets match the criteria"}
                    </td>
                  </tr>
                ) : (
                  filteredMasterAssets.map((asset, idx) => (
                    <tr key={asset.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="p-3.5 text-[var(--text-secondary)] font-mono">{idx + 1}</td>
                      <td className="p-3.5 font-mono font-bold text-[var(--text-primary)]">{asset.code}</td>
                      <td className="p-3.5 font-bold text-[var(--text-primary)]">
                        <div className="flex items-center gap-2">
                          {getAssetIcon(asset.accountCode, asset.name)}
                          <span>{asset.name}</span>
                        </div>
                      </td>
                      <td className="p-3.5 text-[var(--text-primary)] font-medium">
                        {asset.accountCode} - {asset.accountNameAr || asset.accountNameEn}
                      </td>
                      <td className="p-3.5 text-[var(--text-secondary)] font-sans">{formatDate(asset.purchaseDate, locale)}</td>
                      <td className="p-3.5 text-center font-mono font-semibold text-[var(--text-primary)]">
                        {formatCurrency(asset.purchaseValue, organization.currency, locale)}
                      </td>
                      <td className="p-3.5 text-center font-mono font-bold text-[var(--brand)]">
                        {formatCurrency(asset.openingAssetValue || 0, organization.currency, locale)}
                      </td>
                      <td className="p-3.5 text-center font-mono text-[var(--text-secondary)]">
                        {formatCurrency(asset.beginningDepreciation || 0, organization.currency, locale)}
                      </td>
                      <td className="p-3.5 text-center font-mono text-[var(--warning)]">
                        {formatCurrency(asset.currentDepreciation || 0, organization.currency, locale)}
                      </td>
                      <td className="p-3.5 text-center font-mono text-[var(--negative)] font-semibold">
                        {formatCurrency(asset.accumulatedDepreciation || 0, organization.currency, locale)}
                      </td>
                      <td className="p-3.5 text-center font-mono font-black text-[var(--positive)]">
                        {formatCurrency(asset.currentBookValue || 0, organization.currency, locale)}
                      </td>
                      <td className="p-3.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          asset.status === "active"
                            ? "bg-[var(--positive-subtle)] text-[var(--positive)] border-[var(--border-strong)]"
                            : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-strong)]"
                        }`}>
                          {asset.status === "active" ? (isAr ? "نشط" : "Active") : (isAr ? "موقوف" : "Inactive")}
                        </span>
                      </td>
                      <td className="p-3.5 text-[var(--text-secondary)] text-[11px] max-w-[150px] truncate">
                        {asset.notes || "-"}
                      </td>
                      <td className="p-3.5 text-center print:hidden">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => setViewingAsset(asset)}
                            title={isAr ? "عرض بطاقة الأصل" : "View"}
                            className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-lg transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleOpenEditModal(asset)}
                            title={isAr ? "تعديل الأصل" : "Edit"}
                            className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--brand)] rounded-lg transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(asset.id, asset.name)}
                            title={isAr ? "حذف الأصل" : "Delete"}
                            className="p-1.5 bg-[var(--negative-subtle)] hover:opacity-90 text-[var(--negative)] hover:text-[var(--text-primary)] rounded-lg transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredMasterAssets.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--text-primary)] border-t-2 border-[var(--border-strong)]">
                    <td colSpan={5} className="p-3.5 text-right">{isAr ? "الإجمالي الكلي للأصول:" : "Total Assets Summary:"}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--text-primary)]">{formatCurrency(totalPurchaseValue, organization.currency, locale)}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--brand)]">{formatCurrency(totalOpeningAssetValue, organization.currency, locale)}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--text-primary)]">{formatCurrency(totalOpeningDeprec, organization.currency, locale)}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--warning)]">{formatCurrency(totalPeriodDeprec, organization.currency, locale)}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--negative)]">{formatCurrency(totalAccumulatedDeprec, organization.currency, locale)}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--positive)]">{formatCurrency(totalCurrentBookValue, organization.currency, locale)}</td>
                    <td colSpan={3} className="p-3.5 text-center font-mono text-[var(--text-secondary)]">-</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 2: ASSET BALANCES REPORT (Requirement 2, 3, 11) */}
      {/* ------------------------------------------------------------- */}
      {activeTab === "balances_report" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table id="fixed-assets-balances-table" className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg">#</th>
                  <th className="p-3.5 font-mono">{isAr ? "كود الأصل" : "Asset Code"}</th>
                  <th className="p-3.5">{isAr ? "اسم الأصل الفرعي" : "Sub Asset Name"}</th>
                  <th className="p-3.5">{isAr ? "الحساب الرئيسي للأصل" : "Main Asset Account"}</th>
                  <th className="p-3.5">{isAr ? "تاريخ الشراء" : "Purchase Date"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "إجمالي التكلفة التاريخية" : "Historical Cost"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)]">{isAr ? "قيمة الأصل الافتتاحية" : "Opening Asset Value"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "إهلاك أول المدة" : "Opening Deprec"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--warning)]">{isAr ? "إهلاك الفترة الحالية" : "Current Period Deprec"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--negative)]">{isAr ? "مجمع الإهلاك" : "Accumulated Deprec"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--positive)] font-black rounded-l-lg">{isAr ? "صافي القيمة الدفترية" : "Ending Book Value"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {assetBalancesReportRows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="p-8 text-center text-[var(--text-secondary)] font-sans">
                      {isAr ? "لا توجد بيانات متاحة للعرض في هذا التقرير" : "No asset data available for report"}
                    </td>
                  </tr>
                ) : (
                  assetBalancesReportRows.map((row, idx) => (
                    <tr key={row.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="p-3.5 text-[var(--text-secondary)] font-mono">{idx + 1}</td>
                      <td className="p-3.5 font-mono font-bold text-[var(--text-primary)]">{row.assetCode}</td>
                      <td className="p-3.5 font-bold text-[var(--text-primary)]">{row.assetName}</td>
                      <td className="p-3.5 text-[var(--text-secondary)]">{row.accountName}</td>
                      <td className="p-3.5 text-[var(--text-secondary)] font-sans">{formatDate(row.purchaseDate, locale)}</td>
                      <td className="p-3.5 text-center font-mono font-semibold text-[var(--text-primary)]">
                        {formatCurrency(row.purchaseValue, organization.currency, locale)}
                      </td>
                      <td className="p-3.5 text-center font-mono font-bold text-[var(--brand)]">
                        {formatCurrency(row.openingAssetValue, organization.currency, locale)}
                      </td>
                      <td className="p-3.5 text-center font-mono text-[var(--text-secondary)]">
                        {formatCurrency(row.openingDepreciation, organization.currency, locale)}
                      </td>
                      <td className="p-3.5 text-center font-mono font-bold text-[var(--warning)]">
                        {formatCurrency(row.currentPeriodDepreciation, organization.currency, locale)}
                      </td>
                      <td className="p-3.5 text-center font-mono font-bold text-[var(--negative)]">
                        {formatCurrency(row.accumulatedDepreciation, organization.currency, locale)}
                      </td>
                      <td className="p-3.5 text-center font-mono font-black text-[var(--positive)] text-sm">
                        {formatCurrency(row.endingBookValue, organization.currency, locale)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {assetBalancesReportRows.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--text-primary)] border-t-2 border-[var(--border-strong)]">
                    <td colSpan={5} className="p-3.5 text-right">{isAr ? "الإجمالي الكلي:" : "Total Summary:"}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--text-primary)]">{formatCurrency(reportTotals.purchaseValue, organization.currency, locale)}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--brand)]">{formatCurrency(reportTotals.openingAssetValue, organization.currency, locale)}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--text-primary)]">{formatCurrency(reportTotals.openingDepreciation, organization.currency, locale)}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--warning)]">{formatCurrency(reportTotals.currentPeriodDepreciation, organization.currency, locale)}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--negative)]">{formatCurrency(reportTotals.accumulatedDepreciation, organization.currency, locale)}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--positive)]">{formatCurrency(reportTotals.endingBookValue, organization.currency, locale)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: ADD / EDIT ASSET (Master Data) */}
      {/* ------------------------------------------------------------- */}
      {isFormModalOpen && (
        <Modal
          isOpen={isFormModalOpen}
          onClose={() => setIsFormModalOpen(false)}
          title={editingAsset ? (isAr ? "تعديل بيانات الأصل الثابت" : "Edit Fixed Asset") : (isAr ? "إضافة أصل ثابت جديد" : "Add Fixed Asset")}
          size="lg"
        >
          <form onSubmit={handleSaveAsset} className="space-y-4">
            {formError && (
              <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] text-[var(--negative)] text-xs rounded-[var(--radius-sm)]">
                {formError}
              </div>
            )}
            {/* Requirement 6 & 11: Auto-populate from Cost Centers using SearchableSelect */}
            <div className="p-3 bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border-strong)]">
              <label className="text-xs text-[var(--positive)] block mb-1 font-bold flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[var(--positive)]" />
                  {isAr ? "اختيار الأصل من مراكز التكلفة (Cost Centers)" : "Select Asset from Cost Centers"}
                </span>
                <span className="text-[10px] text-[var(--text-secondary)] font-normal">
                  {isAr ? "تحميل اسم الأصل وكوده تلقائياً" : "Auto-populate Asset Name & Code"}
                </span>
              </label>
              <SearchableSelect
                options={costCenterSelectOptions}
                value={formCostCenterId}
                onChange={(val) => handleSelectCostCenter(val)}
                placeholder={isAr ? "-- اختر الأصل من مراكز التكلفة للتحميل التلقائي --" : "-- Select from Cost Centers --"}
                searchPlaceholder={isAr ? "ابحث بالاسم أو الكود..." : "Search by code or name..."}
                isAr={isAr}
                clearable={true}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Asset Code */}
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1 font-bold">
                  {isAr ? "كود الأصل *" : "Asset Code *"}
                </label>
                <input
                  type="text"
                  required
                  value={formCode}
                  onChange={(e) => setFormCode(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] px-3 py-2 rounded-[var(--radius-sm)] focus:border-[var(--brand)] font-mono"
                  placeholder="AST-0001"
                />
              </div>

              {/* Asset Name */}
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1 font-bold">
                  {isAr ? "اسم الأصل *" : "Asset Name *"}
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] px-3 py-2 rounded-[var(--radius-sm)] focus:border-[var(--brand)]"
                  placeholder={isAr ? "مثال: سيارة تويوتا كورولا 2024" : "e.g., Toyota Corolla 2024"}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Main Asset Account (Requirement 6) */}
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1 font-bold">
                  {isAr ? "الحساب الرئيسي للأصل *" : "Main Asset Account *"}
                </label>
                <SearchableSelect
                  options={accountSelectOptions}
                  value={formAccountId}
                  onChange={(val) => setFormAccountId(val)}
                  placeholder={isAr ? "-- اختر الحساب من شجرة الحسابات --" : "-- Select Account --"}
                  searchPlaceholder={isAr ? "ابحث بكود أو اسم الحساب..." : "Search account by code or name..."}
                  isAr={isAr}
                  required={true}
                  clearable={false}
                />
              </div>

              {/* Purchase Date */}
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1 font-bold">
                  {isAr ? "تاريخ الشراء *" : "Purchase Date *"}
                </label>
                <input
                  type="date"
                  required
                  value={formPurchaseDate}
                  onChange={(e) => setFormPurchaseDate(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] px-3 py-2 rounded-[var(--radius-sm)] focus:border-[var(--brand)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Purchase Value */}
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1 font-bold">
                  {isAr ? "قيمة الشراء (التكلفة) *" : "Purchase Value *"}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={formPurchaseValue}
                  onChange={(e) => setFormPurchaseValue(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] px-3 py-2 rounded-[var(--radius-sm)] focus:border-[var(--brand)] font-mono"
                  placeholder="0.00"
                />
              </div>

              {/* Opening Accumulated Depreciation */}
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1 font-bold">
                  {isAr ? "مجمع إهلاك أول المدة" : "Opening Depreciation"}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={formBeginningDeprec}
                  onChange={(e) => setFormBeginningDeprec(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] px-3 py-2 rounded-[var(--radius-sm)] focus:border-[var(--brand)] font-mono"
                  placeholder="0.00"
                />
              </div>

              {/* Annual Depreciation Rate % */}
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1 font-bold">
                  {isAr ? "نسبة الإهلاك السنوي (%)" : "Annual Deprec Rate %"}
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={formDeprecRate}
                  onChange={(e) => setFormDeprecRate(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] px-3 py-2 rounded-[var(--radius-sm)] focus:border-[var(--brand)] font-mono"
                  placeholder="10.00"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Status */}
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1 font-bold">
                  {isAr ? "حالة الأصل" : "Status"}
                </label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as any)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] px-3 py-2 rounded-[var(--radius-sm)] focus:border-[var(--brand)]"
                >
                  <option value="active">{isAr ? "نشط (قيد الاستخدام والإهلاك)" : "Active"}</option>
                  <option value="inactive">{isAr ? "موقوف (إيقاف احتساب الإهلاك)" : "Inactive"}</option>
                </select>
              </div>

              {/* Cost Center */}
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1 font-bold">
                  {isAr ? "مركز التكلفة (اختياري)" : "Cost Center (Optional)"}
                </label>
                <select
                  value={formCostCenterId}
                  onChange={(e) => setFormCostCenterId(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] px-3 py-2 rounded-[var(--radius-sm)] focus:border-[var(--brand)]"
                >
                  <option value="">{isAr ? "-- بدون مركز تكلفة --" : "-- None --"}</option>
                  {costCenters.map(cc => (
                    <option key={cc.id} value={cc.id}>
                      {cc.code} - {cc.nameAr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1 font-bold">
                {isAr ? "ملاحظات إضافية" : "Notes"}
              </label>
              <textarea
                rows={2}
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] text-xs text-[var(--text-primary)] px-3 py-2 rounded-[var(--radius-sm)] focus:border-[var(--brand)]"
                placeholder={isAr ? "رقم الشاسيه، اللوحة، موقع الأصل، أو أي بيانات تعريفية..." : "Serial number, chassis, location..."}
              />
            </div>

            {/* Buttons */}
            <div className="flex justify-end gap-2 pt-4 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setIsFormModalOpen(false)}
                className="px-4 py-2 bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)]"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-6 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all disabled:opacity-50"
              >
                {isSubmitting ? (isAr ? "جاري الحفظ..." : "Saving...") : (isAr ? "حفظ الأصل" : "Save Asset")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: VIEW ASSET DETAILS */}
      {/* ------------------------------------------------------------- */}
      {viewingAsset && (
        <Modal
          isOpen={!!viewingAsset}
          onClose={() => setViewingAsset(null)}
          title={isAr ? "بطاقة الأصل الثابت" : "Asset Details Card"}
          size="md"
        >
          <div className="space-y-4">
            <div className="p-4 bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-[var(--border)]">
                <span className="text-xs text-[var(--text-secondary)]">{isAr ? "كود الأصل:" : "Asset Code:"}</span>
                <span className="font-mono font-bold text-[var(--text-primary)] text-sm">{viewingAsset.code}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[var(--border)]">
                <span className="text-xs text-[var(--text-secondary)]">{isAr ? "اسم الأصل:" : "Asset Name:"}</span>
                <span className="font-bold text-[var(--text-primary)] text-sm">{viewingAsset.name}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[var(--border)]">
                <span className="text-xs text-[var(--text-secondary)]">{isAr ? "الحساب الرئيسي:" : "Main Account:"}</span>
                <span className="text-[var(--text-primary)] text-xs">
                  {accounts.find(a => a.id === viewingAsset.accountId)?.nameAr || "-"}
                </span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[var(--border)]">
                <span className="text-xs text-[var(--text-secondary)]">{isAr ? "تاريخ الشراء:" : "Purchase Date:"}</span>
                <span className="text-[var(--text-primary)] text-xs">{formatDate(viewingAsset.purchaseDate, locale)}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[var(--border)]">
                <span className="text-xs text-[var(--text-secondary)]">{isAr ? "قيمة الشراء التاريخية:" : "Purchase Value:"}</span>
                <span className="font-mono font-bold text-[var(--text-primary)]">
                  {formatCurrency(viewingAsset.purchaseValue, organization.currency, locale)}
                </span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[var(--border)]">
                <span className="text-xs text-[var(--text-secondary)]">{isAr ? "مجمع إهلاك أول المدة:" : "Opening Deprec:"}</span>
                <span className="font-mono font-bold text-[var(--text-secondary)]">
                  {formatCurrency(viewingAsset.beginningDepreciation || 0, organization.currency, locale)}
                </span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[var(--border)]">
                <span className="text-xs text-[var(--text-secondary)]">{isAr ? "معدل الإهلاك السنوي:" : "Annual Rate:"}</span>
                <span className="font-mono font-bold text-[var(--warning)]">{viewingAsset.depreciationRate}%</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs text-[var(--text-secondary)]">{isAr ? "الحالة:" : "Status:"}</span>
                <span className="font-bold text-[var(--positive)]">
                  {viewingAsset.status === "active" ? (isAr ? "نشط" : "Active") : (isAr ? "موقوف" : "Inactive")}
                </span>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setViewingAsset(null)}
                className="px-4 py-2 bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)]"
              >
                {isAr ? "إغلاق" : "Close"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
