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
import SearchableSelect, { SearchableOption } from "@/components/ui/SearchableSelect";
import {
  Building,
  Buildings as Building2,
  Plus,
  MagnifyingGlass as Search,
  Printer,
  DownloadSimple as Download,
  CalendarBlank as Calendar,
  Stack as Layers,
  Calculator,
  ShieldCheck,
  Power,
  PencilSimple as Edit2,
  Trash as Trash2,
  Sparkle as Sparkles,
  TrendDown as TrendingDown,
  CheckCircle as CheckCircle2,
  WarningCircle as AlertCircle,
  FileXls as FileSpreadsheet,
  ClockCounterClockwise as History,
  Truck,
  Monitor,
  Armchair,
  Wrench,
  Bank as Landmark,
  ArrowRight,
  Funnel as Filter,
  Check,
  Question as HelpCircle,
  Hash,
} from "@phosphor-icons/react";

export default function FixedAssetDepreciationPage() {
  const {
    fixedAssets,
    addFixedAsset,
    updateFixedAsset,
    deleteFixedAsset,
    postAssetDepreciation,
    postAllActiveAssetsDepreciation,
    accounts,
    costCenters,
    organization,
    activeBranchId,
    currentUser,
    locale,
    showToast,
    isLoadingData,
    auditLogs,
    journalEntries,
    purchaseInvoices,
    depreciationSettings,
    getAccountDepreciationRate,
  } = useERP();

  const isAr = locale === "ar";
  const currentFiscalYear = new Date().getFullYear();
  const defaultFiscalStart = `${currentFiscalYear}-01-01`;
  const todayStr = new Date().toISOString().split("T")[0];

  // Active Tab: 
  // - purchased: Card 1 (إضافة وعرض أصول مشتراة)
  // - opening: Card 2 (إثبات أصول أول المدة)
  // - report: Card 3 (تقرير أرصدة الأصول)
  // - audit: سجل التدقيق والمراجعة
  const [activeTab, setActiveTab] = useState<"purchased" | "opening" | "report" | "audit">("purchased");

  // Filter & Search State
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [reportAssetFilter, setReportAssetFilter] = useState<string>("all");
  const [reportFromDate, setReportFromDate] = useState<string>(defaultFiscalStart);
  const [reportToDate, setReportToDate] = useState<string>(todayStr);

  // Modal State: Create / Edit Purchased Asset & Opening Asset
  const [isPurchasedModalOpen, setIsPurchasedModalOpen] = useState(false);
  const [isOpeningModalOpen, setIsOpeningModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<FixedAsset | null>(null);

  // Review Screen & Confirmation Dialog State (Sections 6 & 7)
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [isClosingConfirmDialogOpen, setIsClosingConfirmDialogOpen] = useState(false);
  const [reviewPeriodEndDate, setReviewPeriodEndDate] = useState(todayStr);
  const [selectedAssetForReview, setSelectedAssetForReview] = useState<FixedAsset | null>(null);

  // Form Fields - Strictly following Section 1 & Section 4 order:
  // Field 1: Main Asset Account
  // Field 2: Asset Name
  // Field 3: Asset Code
  const [formAccountId, setFormAccountId] = useState("");
  const [formName, setFormName] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formPurchaseValue, setFormPurchaseValue] = useState<number | "">("");
  const [formBeginningDeprec, setFormBeginningDeprec] = useState<number | "">("");
  const [formPurchaseDate, setFormPurchaseDate] = useState(todayStr);
  const [formRate, setFormRate] = useState<number | "">("");
  const [formStatus, setFormStatus] = useState<FixedAssetStatus>("active");
  const [formCostCenterId, setFormCostCenterId] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Posting state
  const [isPostingAll, setIsPostingAll] = useState(false);

  // -------------------------------------------------------------
  // Filter Fixed Asset Accounts strictly from Chart of Accounts
  // Examples: Land (1201001), Buildings (1201002), Vehicles (1201003),
  // Equipment (1201004), Computers (1201005), Furniture (1201006)
  // -------------------------------------------------------------
  const fixedAssetAccounts = useMemo(() => {
    return accounts.filter(acc => {
      const c = acc.code || "";
      const isCodeMatch = c.startsWith("1201") || c.startsWith("120");
      const isNameMatch =
        acc.nameAr.includes("أصول ثابتة") ||
        acc.nameAr.includes("أراضي") ||
        acc.nameAr.includes("مباني") ||
        acc.nameAr.includes("سيارات") ||
        acc.nameAr.includes("آلات") ||
        acc.nameAr.includes("معدات") ||
        acc.nameAr.includes("أجهزة") ||
        acc.nameAr.includes("حاسب") ||
        acc.nameAr.includes("أثاث");
      // Include parent asset accounts or leaf accounts with debit nature
      return (isCodeMatch || isNameMatch) && acc.level >= 3 && acc.nature === "debit";
    }).sort((a, b) => (a.code || "").localeCompare(b.code || ""));
  }, [accounts]);

  // Account icon selector
  const getAccountIcon = (code?: string, name?: string) => {
    const text = (code || "") + " " + (name || "");
    if (text.includes("سيارات") || text.includes("1201003")) return <Truck className="w-4 h-4 text-[var(--warning)]" />;
    if (text.includes("حاسب") || text.includes("1201005")) return <Monitor className="w-4 h-4 text-[var(--brand)]" />;
    if (text.includes("مباني") || text.includes("1201002")) return <Building2 className="w-4 h-4 text-[var(--positive)]" />;
    if (text.includes("أثاث") || text.includes("1201006")) return <Armchair className="w-4 h-4 text-[var(--brand)]" />;
    if (text.includes("آلات") || text.includes("معدات") || text.includes("1201004")) return <Wrench className="w-4 h-4 text-[var(--warning)]" />;
    return <Landmark className="w-4 h-4 text-[var(--brand)]" />;
  };

  // -------------------------------------------------------------
  // Automatic Asset Data Discovery (Section 2 & Section 4)
  // When Main Asset Account is selected, scans Journal Entries,
  // General Ledger, Trial Balance, and Purchase Invoices
  // to present candidate assets that can be auto-loaded!
  // -------------------------------------------------------------
  const discoveredAccountingAssets = useMemo(() => {
    if (!formAccountId) return [];
    const selectedAcc = accounts.find(a => a.id === formAccountId);
    if (!selectedAcc) return [];

    const candidates: Array<{
      id: string;
      code: string;
      name: string;
      purchaseValue: number;
      beginningDepreciation: number;
      purchaseDate: string;
      source: string;
      reference: string;
    }> = [];

    const matchingAccountIds = new Set<string>([selectedAcc.id]);
    accounts.forEach(a => {
      if (a.parentId === selectedAcc.id || (selectedAcc.code && a.code.startsWith(selectedAcc.code))) {
        matchingAccountIds.add(a.id);
      }
    });

    let seq = 1;
    // 1. Scan Journal Entries & Lines
    journalEntries.forEach(je => {
      je.lines.forEach(line => {
        if (matchingAccountIds.has(line.accountId) && line.debit > 0) {
          const isOpening = je.referenceType === "opening" || je.entryNumber?.startsWith("OPENING");
          let begDeprec = 0;
          if (isOpening) {
            const contraLine = je.lines.find(l => l.accountCode.startsWith("1202") && l.credit > 0);
            if (contraLine) begDeprec = contraLine.credit;
          }

          const baseCode = `AST-${selectedAcc.code}-${String(seq).padStart(2, "0")}`;
          candidates.push({
            id: `je-${je.id}-${line.id}`,
            code: baseCode,
            name: line.description || `${selectedAcc.nameAr} - ${je.entryNumber}`,
            purchaseValue: line.debit,
            beginningDepreciation: begDeprec,
            purchaseDate: isOpening ? defaultFiscalStart : (je.date || todayStr),
            source: isOpening ? (isAr ? "القيد الافتتاحي" : "Opening Entry") : (isAr ? `قيد يومية ${je.entryNumber}` : `Journal ${je.entryNumber}`),
            reference: je.entryNumber,
          });
          seq++;
        }
      });
    });

    // 2. Scan Purchase Invoices
    purchaseInvoices.forEach(inv => {
      inv.items?.forEach(item => {
        const keywords = [selectedAcc.nameAr, selectedAcc.nameEn || "", "سيار", "معد", "أثاث", "حاسب", "كمبيوتر", "مبنى", "أصل"].filter(Boolean);
        const isMatch = keywords.some(k => k && (item.productName?.includes(k) || inv.notes?.includes(k)));
        if (isMatch) {
          const baseCode = `AST-${selectedAcc.code}-${String(seq).padStart(2, "0")}`;
          candidates.push({
            id: `pinv-${inv.id}-${item.id}`,
            code: baseCode,
            name: item.productName || `${selectedAcc.nameAr} - ${inv.invoiceNumber}`,
            purchaseValue: item.total || (item.quantity * item.unitCost),
            beginningDepreciation: 0,
            purchaseDate: inv.date || todayStr,
            source: isAr ? `فاتورة مشتريات ${inv.invoiceNumber}` : `Purchase ${inv.invoiceNumber}`,
            reference: inv.invoiceNumber,
          });
          seq++;
        }
      });
    });

    return candidates;
  }, [formAccountId, accounts, journalEntries, purchaseInvoices, todayStr, defaultFiscalStart, isAr]);

  // Handle selecting an auto-loaded discovered asset
  const handleSelectDiscoveredAsset = (cand: typeof discoveredAccountingAssets[0]) => {
    setFormName(cand.name);
    setFormCode(cand.code);
    setFormPurchaseValue(cand.purchaseValue);
    setFormPurchaseDate(cand.purchaseDate);
    if (cand.beginningDepreciation > 0) {
      setFormBeginningDeprec(cand.beginningDepreciation);
    }
    // Auto-load parent depreciation rate if configured
    if (formAccountId) {
      const rate = getAccountDepreciationRate(formAccountId);
      if (rate > 0) setFormRate(rate);
    }
    showToast(isAr ? `تم تحميل بيانات الأصل تلقائياً من [${cand.source}]` : `Asset data auto-loaded from [${cand.source}]`, "info");
  };

  // -------------------------------------------------------------
  // Calculate Live Depreciation and Valuations for all assets
  // -------------------------------------------------------------
  const calculatedAssets = useMemo(() => {
    return fixedAssets.map(asset => {
      const calc = computeAssetDepreciation(asset, todayStr);
      const mainAcc = accounts.find(a => a.id === asset.accountId);
      const safeCode = asset.code || `AST-${String(asset.id).slice(0, 8).toUpperCase()}`;
      return {
        ...asset,
        code: safeCode,
        calc,
        mainAccount: mainAcc,
      };
    });
  }, [fixedAssets, accounts, todayStr]);

  // KPIs
  const kpis = useMemo(() => {
    const totalCount = fixedAssets.length;
    const activeCount = fixedAssets.filter(a => a.status === "active").length;
    const totalPurchaseValue = calculatedAssets.reduce((sum, a) => sum + (Number(a.purchaseValue) || 0), 0);
    const totalAccumulatedDeprec = calculatedAssets.reduce((sum, a) => sum + (Number(a.calc.accumulatedDepreciation) || 0), 0);
    const totalCurrentValue = calculatedAssets.reduce((sum, a) => sum + (Number(a.calc.currentAssetValue) || 0), 0);
    const currentPeriodDeprec = calculatedAssets.reduce((sum, a) => sum + (Number(a.calc.currentPeriodDepreciation) || 0), 0);

    return {
      totalCount,
      activeCount,
      totalPurchaseValue,
      totalAccumulatedDeprec,
      totalCurrentValue,
      currentPeriodDeprec,
    };
  }, [fixedAssets, calculatedAssets]);

  // Filtered lists with Asset Code treated as primary identifier (Requirement 3: Natural sort ascending)
  const purchasedAssetsList = useMemo(() => {
    return calculatedAssets
      .filter(a => {
        if (a.assetType === "opening") return false;
        if (statusFilter !== "all" && a.status !== statusFilter) return false;
        if (searchQuery) {
          const q = searchQuery.toLowerCase();
          const matchCode = (a.code || "").toLowerCase().includes(q);
          const matchName = a.name.toLowerCase().includes(q);
          const matchAcc = (a.mainAccount?.nameAr || "").toLowerCase().includes(q) || (a.mainAccount?.code || "").includes(q);
          if (!matchCode && !matchName && !matchAcc) return false;
        }
        return true;
      })
      .sort((a, b) => (a.code || "").localeCompare(b.code || "", undefined, { numeric: true, sensitivity: "base" }));
  }, [calculatedAssets, statusFilter, searchQuery]);

  const openingAssetsList = useMemo(() => {
    return calculatedAssets
      .filter(a => {
        if (a.assetType !== "opening") return false;
        if (statusFilter !== "all" && a.status !== statusFilter) return false;
        if (searchQuery) {
          const q = searchQuery.toLowerCase();
          const matchCode = (a.code || "").toLowerCase().includes(q);
          const matchName = a.name.toLowerCase().includes(q);
          const matchAcc = (a.mainAccount?.nameAr || "").toLowerCase().includes(q) || (a.mainAccount?.code || "").includes(q);
          if (!matchCode && !matchName && !matchAcc) return false;
        }
        return true;
      })
      .sort((a, b) => (a.code || "").localeCompare(b.code || "", undefined, { numeric: true, sensitivity: "base" }));
  }, [calculatedAssets, statusFilter, searchQuery]);

  // Report Rows Calculation with Asset Code (Section 10)
  const reportRows = useMemo(() => {
    return calculatedAssets
      .filter(a => {
        if (reportAssetFilter !== "all" && a.id !== reportAssetFilter) return false;
        if (searchQuery) {
          const q = searchQuery.toLowerCase();
          const matchCode = (a.code || "").toLowerCase().includes(q);
          const matchName = a.name.toLowerCase().includes(q);
          const matchAcc = (a.mainAccount?.nameAr || "").toLowerCase().includes(q) || (a.mainAccount?.code || "").includes(q);
          if (!matchCode && !matchName && !matchAcc) return false;
        }
        return true;
      })
      .map(a => {
        const periodCalc = computeAssetDepreciation(a, undefined, reportFromDate, reportToDate);
        return {
          id: a.id,
          code: a.code,
          name: a.name,
          mainAccountCode: a.mainAccount?.code || "-",
          mainAccountName: a.mainAccount ? (isAr ? a.mainAccount.nameAr : a.mainAccount.nameEn) : (isAr ? "أصول ثابتة" : "Fixed Assets"),
          purchaseDate: a.purchaseDate,
          purchaseValue: Number(a.purchaseValue) || 0,
          beginningDepreciation: Number(a.beginningDepreciation) || 0,
          openingAssetValue: periodCalc.openingAssetValue,
          currentPeriodDepreciation: periodCalc.currentPeriodDepreciation,
          accumulatedDepreciation: periodCalc.accumulatedDepreciation,
          closingAssetValue: periodCalc.currentAssetValue,
          status: a.status,
          depreciationRate: a.depreciationRate,
        };
      })
      .sort((a, b) => (a.code || "").localeCompare(b.code || "", undefined, { numeric: true, sensitivity: "base" }));
  }, [calculatedAssets, reportAssetFilter, reportFromDate, reportToDate, searchQuery, isAr]);

  // Report Totals (Requirement 11)
  const reportTotals = useMemo(() => {
    return reportRows.reduce(
      (acc, r) => ({
        purchaseValue: acc.purchaseValue + r.purchaseValue,
        beginningDepreciation: acc.beginningDepreciation + r.beginningDepreciation,
        openingAssetValue: acc.openingAssetValue + r.openingAssetValue,
        currentPeriodDepreciation: acc.currentPeriodDepreciation + r.currentPeriodDepreciation,
        accumulatedDepreciation: acc.accumulatedDepreciation + r.accumulatedDepreciation,
        closingAssetValue: acc.closingAssetValue + r.closingAssetValue,
      }),
      {
        purchaseValue: 0,
        beginningDepreciation: 0,
        openingAssetValue: 0,
        currentPeriodDepreciation: 0,
        accumulatedDepreciation: 0,
        closingAssetValue: 0,
      }
    );
  }, [reportRows]);

  // Purchased Assets Totals (Requirement 11)
  const purchasedTotals = useMemo(() => {
    return purchasedAssetsList.reduce(
      (acc, a) => ({
        beginningDepreciation: acc.beginningDepreciation + (Number(a.beginningDepreciation) || 0),
        purchaseValue: acc.purchaseValue + (Number(a.purchaseValue) || 0),
        openingAssetValue: acc.openingAssetValue + (Number(a.calc.openingAssetValue) || 0),
        currentPeriodDepreciation: acc.currentPeriodDepreciation + (Number(a.calc.currentPeriodDepreciation) || 0),
        accumulatedDepreciation: acc.accumulatedDepreciation + (Number(a.calc.accumulatedDepreciation) || 0),
        currentAssetValue: acc.currentAssetValue + (Number(a.calc.currentAssetValue) || 0),
      }),
      {
        beginningDepreciation: 0,
        purchaseValue: 0,
        openingAssetValue: 0,
        currentPeriodDepreciation: 0,
        accumulatedDepreciation: 0,
        currentAssetValue: 0,
      }
    );
  }, [purchasedAssetsList]);

  // Opening Assets Totals (Requirement 11)
  const openingTotals = useMemo(() => {
    return openingAssetsList.reduce(
      (acc, a) => ({
        purchaseValue: acc.purchaseValue + (Number(a.purchaseValue) || 0),
        beginningDepreciation: acc.beginningDepreciation + (Number(a.beginningDepreciation) || 0),
        openingAssetValue: acc.openingAssetValue + (Number(a.calc.openingAssetValue) || 0),
        currentPeriodDepreciation: acc.currentPeriodDepreciation + (Number(a.calc.currentPeriodDepreciation) || 0),
        currentAssetValue: acc.currentAssetValue + (Number(a.calc.currentAssetValue) || 0),
      }),
      {
        purchaseValue: 0,
        beginningDepreciation: 0,
        openingAssetValue: 0,
        currentPeriodDepreciation: 0,
        currentAssetValue: 0,
      }
    );
  }, [openingAssetsList]);

  // -------------------------------------------------------------
  // Review Rows Calculation for Closing Review Screen (Section 6)
  // -------------------------------------------------------------
  const closingReviewRows = useMemo(() => {
    const listToReview = selectedAssetForReview
      ? calculatedAssets.filter(a => a.id === selectedAssetForReview.id)
      : calculatedAssets.filter(a => a.status === "active");

    return listToReview.map(asset => {
      const calc = computeAssetDepreciation(asset, reviewPeriodEndDate);
      return {
        id: asset.id,
        code: asset.code,
        name: asset.name,
        mainAccountCode: asset.mainAccount?.code || "-",
        mainAccountName: asset.mainAccount ? (isAr ? asset.mainAccount.nameAr : asset.mainAccount.nameEn) : (isAr ? "أصول ثابتة" : "Fixed Assets"),
        openingDepreciation: Number(asset.beginningDepreciation) || 0,
        originalCost: Number(asset.purchaseValue) || 0,
        currentPeriodDepreciation: calc.currentPeriodDepreciation,
        accumulatedDepreciation: calc.accumulatedDepreciation,
        closingAssetValue: calc.currentAssetValue,
        status: asset.status,
      };
    });
  }, [calculatedAssets, selectedAssetForReview, reviewPeriodEndDate, isAr]);

  const closingReviewTotals = useMemo(() => {
    return closingReviewRows.reduce(
      (acc, r) => ({
        originalCost: acc.originalCost + r.originalCost,
        openingDepreciation: acc.openingDepreciation + r.openingDepreciation,
        currentPeriodDepreciation: acc.currentPeriodDepreciation + r.currentPeriodDepreciation,
        accumulatedDepreciation: acc.accumulatedDepreciation + r.accumulatedDepreciation,
        closingAssetValue: acc.closingAssetValue + r.closingAssetValue,
      }),
      {
        originalCost: 0,
        openingDepreciation: 0,
        currentPeriodDepreciation: 0,
        accumulatedDepreciation: 0,
        closingAssetValue: 0,
      }
    );
  }, [closingReviewRows]);

  // -------------------------------------------------------------
  // Form Openers
  // -------------------------------------------------------------
  const openAddPurchasedModal = () => {
    setEditingAsset(null);
    const initialAccId = fixedAssetAccounts[0]?.id || "";
    setFormAccountId(initialAccId);
    setFormName("");
    const initialAcc = fixedAssetAccounts.find(a => a.id === initialAccId);
    const initialCode = `AST-${initialAcc ? initialAcc.code : "1201"}-${String(fixedAssets.length + 1).padStart(2, "0")}`;
    setFormCode(initialCode);
    setFormPurchaseValue("");
    setFormBeginningDeprec(0);
    setFormPurchaseDate(todayStr);
    const inheritedRate = getAccountDepreciationRate(initialAccId);
    setFormRate(inheritedRate > 0 ? inheritedRate : 10);
    setFormStatus("active");
    setFormCostCenterId("");
    setFormNotes("");
    setFormError(null);
    setIsPurchasedModalOpen(true);
  };

  const openAddOpeningModal = () => {
    setEditingAsset(null);
    const initialAccId = fixedAssetAccounts[0]?.id || "";
    setFormAccountId(initialAccId);
    setFormName("");
    const initialAcc = fixedAssetAccounts.find(a => a.id === initialAccId);
    const initialCode = `AST-OP-${initialAcc ? initialAcc.code : "1201"}-${String(fixedAssets.length + 1).padStart(2, "0")}`;
    setFormCode(initialCode);
    setFormPurchaseValue("");
    setFormBeginningDeprec("");
    setFormPurchaseDate(defaultFiscalStart); // Auto-assigns 01/01/Current Fiscal Year
    const inheritedRate = getAccountDepreciationRate(initialAccId);
    setFormRate(inheritedRate > 0 ? inheritedRate : 10);
    setFormStatus("active");
    setFormCostCenterId("");
    setFormNotes("");
    setFormError(null);
    setIsOpeningModalOpen(true);
  };

  const openEditModal = (asset: FixedAsset) => {
    setEditingAsset(asset);
    setFormAccountId(asset.accountId || "");
    setFormName(asset.name);
    setFormCode(asset.code || `AST-${String(asset.id).slice(0, 8).toUpperCase()}`);
    setFormPurchaseValue(asset.purchaseValue);
    setFormBeginningDeprec(asset.beginningDepreciation);
    setFormPurchaseDate(asset.purchaseDate);
    setFormRate(asset.depreciationRate);
    setFormStatus(asset.status);
    setFormCostCenterId(asset.costCenterId || "");
    setFormNotes(asset.notes || "");
    setFormError(null);

    if (asset.assetType === "opening") {
      setIsOpeningModalOpen(true);
    } else {
      setIsPurchasedModalOpen(true);
    }
  };

  // When account changes in form, update code and inherited rate
  const handleAccountChange = (accId: string) => {
    setFormAccountId(accId);
    const acc = fixedAssetAccounts.find(a => a.id === accId);
    if (acc) {
      if (!formCode || formCode.startsWith("AST-")) {
        const prefix = editingAsset?.assetType === "opening" ? "AST-OP" : "AST";
        setFormCode(`${prefix}-${acc.code}-${String(fixedAssets.length + 1).padStart(2, "0")}`);
      }
      const inheritedRate = getAccountDepreciationRate(accId);
      if (inheritedRate > 0) {
        setFormRate(inheritedRate);
      }
    }
  };

  // -------------------------------------------------------------
  // Filter Fixed Asset Cost Centers (Requirement 11)
  // Sourced from Cost Centers using previously created asset-related cost centers
  // -------------------------------------------------------------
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

  // Requirement 11: Load Asset Name & Code directly from Cost Centers (NOT Fixed Assets Register)
  const handleSelectCostCenterAsset = (costCenterId: string) => {
    if (!costCenterId) return;
    const cc = costCenters.find(c => c.id === costCenterId);
    if (!cc) return;

    setFormCode(cc.code || "");
    setFormName(cc.nameAr || "");
    setFormCostCenterId(cc.id);

    // Smartly suggest or pre-select corresponding Main Asset Account if found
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
      const rate = getAccountDepreciationRate(matchingAcc.id);
      if (rate > 0) setFormRate(rate);
    }

    showToast(
      isAr
        ? `تم استرجاع اسم وكود الأصل من مركز التكلفة [${cc.code} - ${cc.nameAr}]`
        : `Loaded asset name & code from Cost Center [${cc.code}]`,
      "success"
    );
  };

  // Reusable SearchableSelect Options for Cost Centers & Accounts (Requirement 6)
  const costCenterOptions = useMemo<SearchableOption[]>(() => {
    return costCenters.map(cc => {
      const isAsset = assetCostCenters.some(a => a.id === cc.id);
      return {
        value: cc.id,
        label: isAr ? cc.nameAr : (cc.nameEn || cc.nameAr),
        code: cc.code,
        badge: isAsset ? (isAr ? "مركز أصل ثابت" : "Asset CC") : undefined,
        badgeColor: isAsset ? "bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]" : undefined,
      };
    });
  }, [costCenters, assetCostCenters, isAr]);

  const accountOptions = useMemo<SearchableOption[]>(() => {
    return fixedAssetAccounts.map(acc => ({
      value: acc.id,
      label: isAr ? acc.nameAr : (acc.nameEn || acc.nameAr),
      code: acc.code,
      subtitle: acc.type
    }));
  }, [fixedAssetAccounts, isAr]);

  // -------------------------------------------------------------
  // Form Submit Handler (Sections 3 & 5)
  // -------------------------------------------------------------
  const handleSaveAsset = async (type: FixedAssetType) => {
    if (!formAccountId) {
      setFormError(isAr ? "يرجى تحديد الحساب الرئيسي للأصل من شجرة الحسابات" : "Main asset account is required");
      return;
    }
    if (!formName.trim()) {
      setFormError(isAr ? "يرجى إدخال أو اختيار اسم الأصل" : "Asset name is required");
      return;
    }
    if (!formCode.trim()) {
      setFormError(isAr ? "كود الأصل إلزامي - يرجى إدخال كود الأصل" : "Asset Code is mandatory");
      return;
    }
    const pVal = Number(formPurchaseValue);
    if (isNaN(pVal) || pVal <= 0) {
      setFormError(isAr ? "يرجى إدخال قيمة شراء صحيحة أكبر من صفر" : "Valid purchase value required");
      return;
    }
    const bDep = Number(formBeginningDeprec) || 0;
    if (bDep < 0 || bDep > pVal) {
      setFormError(isAr ? "إهلاك أول المدة يجب ألا يتجاوز قيمة الشراء" : "Beginning depreciation cannot exceed purchase value");
      return;
    }
    const rate = Number(formRate);
    if (isNaN(rate) || rate < 0 || rate > 100) {
      setFormError(isAr ? "يرجى إدخال نسبة إهلاك بين 0% و 100%" : "Rate must be between 0% and 100%");
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      if (editingAsset) {
        // Strict preservation: Editing an opening asset must never convert it into a purchased asset (Requirement 1)
        const isOpening = editingAsset.assetType === "opening" || type === "opening" || (editingAsset.code && editingAsset.code.startsWith("AST-OP"));
        const finalAssetType: FixedAssetType = isOpening ? "opening" : (editingAsset.assetType || type);

        await updateFixedAsset(editingAsset.id, {
          code: formCode.trim(),
          name: formName.trim(),
          assetType: finalAssetType,
          accountId: formAccountId || undefined,
          purchaseValue: pVal,
          beginningDepreciation: bDep,
          purchaseDate: finalAssetType === "opening" ? defaultFiscalStart : formPurchaseDate,
          depreciationRate: rate,
          status: formStatus,
          costCenterId: formCostCenterId || undefined,
          notes: formNotes,
        });
      } else {
        await addFixedAsset({
          organizationId: organization.id,
          branchId: activeBranchId,
          code: formCode.trim(),
          name: formName.trim(),
          assetType: type,
          accountId: formAccountId || fixedAssetAccounts[0]?.id,
          purchaseDate: type === "opening" ? defaultFiscalStart : formPurchaseDate,
          purchaseValue: pVal,
          beginningDepreciation: bDep,
          depreciationRate: rate,
          status: formStatus,
          costCenterId: formCostCenterId || undefined,
          notes: formNotes,
          createdBy: currentUser.name,
        });
      }

      setIsPurchasedModalOpen(false);
      setIsOpeningModalOpen(false);
      setEditingAsset(null);
    } catch (err: any) {
      setFormError(err.message || (isAr ? "حدث خطأ أثناء الحفظ في قاعدة البيانات" : "Save failed"));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Status toggle handler
  const handleToggleStatus = async (asset: FixedAsset) => {
    const nextStatus: FixedAssetStatus = asset.status === "active" ? "inactive" : "active";
    try {
      await updateFixedAsset(asset.id, { status: nextStatus });
    } catch (err: any) {
      showToast(err.message || (isAr ? "فشل تعديل حالة الأصل" : "Status update failed"), "error");
    }
  };

  // Delete handler
  const handleDeleteAsset = async (asset: FixedAsset) => {
    const confirmMsg = isAr
      ? `هل أنت متأكد من حذف الأصل [${asset.code}] «${asset.name}»؟ لا يمكن التراجع عن هذه العملية.`
      : `Are you sure you want to delete asset [${asset.code}] ${asset.name}?`;
    if (!window.confirm(confirmMsg)) return;

    try {
      await deleteFixedAsset(asset.id);
    } catch (err: any) {
      showToast(err.message || (isAr ? "فشل حذف الأصل" : "Delete failed"), "error");
    }
  };

  // -------------------------------------------------------------
  // Period Closing Workflow (Sections 6 & 7)
  // Step 1: Open Review Screen
  // Step 2: User confirms review -> Open confirmation dialog
  // Step 3: User confirms dialog -> Post depreciation
  // -------------------------------------------------------------
  const handleOpenClosingReview = (singleAsset?: FixedAsset) => {
    setSelectedAssetForReview(singleAsset || null);
    setReviewPeriodEndDate(todayStr);
    setIsReviewModalOpen(true);
  };

  const handlePromptClosingConfirmation = () => {
    setIsClosingConfirmDialogOpen(true);
  };

  const handleExecuteConfirmedPosting = async () => {
    setIsPostingAll(true);
    try {
      if (selectedAssetForReview) {
        await postAssetDepreciation(selectedAssetForReview.id, reviewPeriodEndDate);
      } else {
        await postAllActiveAssetsDepreciation(reviewPeriodEndDate);
      }
      setIsClosingConfirmDialogOpen(false);
      setIsReviewModalOpen(false);
      setSelectedAssetForReview(null);
    } catch (err: any) {
      showToast(err.message || (isAr ? "فشل ترحيل قيد الإهلاك" : "Posting failed"), "error");
    } finally {
      setIsPostingAll(false);
    }
  };

  // -------------------------------------------------------------
  // Excel Export Handler (Section 10)
  // -------------------------------------------------------------
  const handleExportExcel = () => {
    exportTableToExcel({
      filename: `تقرير_أرصدة_الأصول_الثابتة_${reportFromDate}_إلى_${reportToDate}`,
      sheetName: isAr ? "أرصدة الأصول" : "Fixed Assets",
      title: isAr ? "تقرير أرصدة وإهلاك الأصول" : "Asset Balances & Depreciation Report",
      organizationName: isAr ? organization.nameAr : organization.nameEn,
      columns: [
        { header: isAr ? "كود الأصل" : "Asset Code", key: "code", width: 16 },
        { header: isAr ? "اسم الأصل الفرعي" : "Sub Asset Name", key: "name", width: 25 },
        { header: isAr ? "الحساب الرئيسي للأصل" : "Main Asset Account", key: "account", width: 22 },
        { header: isAr ? "تاريخ الشراء" : "Purchase Date", key: "purchaseDate", width: 14 },
        { header: isAr ? "إجمالي التكلفة التاريخية للأصل" : "Total Historical Asset Cost", key: "purchaseValue", width: 16 },
        { header: isAr ? "قيمة الأصل الافتتاحية" : "Opening Asset Value", key: "openingValue", width: 16 },
        { header: isAr ? "إهلاك أول المدة" : "Beg. Depreciation", key: "beginningDeprec", width: 15 },
        { header: isAr ? "معدل الإهلاك %" : "Deprec Rate %", key: "rate", width: 12 },
        { header: isAr ? "إهلاك الفترة" : "Period Deprec.", key: "periodDeprec", width: 15 },
        { header: isAr ? "مجمع الإهلاك" : "Accum. Deprec.", key: "accumDeprec", width: 15 },
        { header: isAr ? "صافي القيمة الدفترية" : "Closing Value", key: "closingValue", width: 18 },
        { header: isAr ? "الحالة" : "Status", key: "status", width: 12 },
      ],
      data: reportRows.map(r => ({
        code: r.code,
        name: r.name,
        account: `${r.mainAccountCode} - ${r.mainAccountName}`,
        purchaseDate: r.purchaseDate,
        purchaseValue: r.purchaseValue,
        openingValue: r.openingAssetValue,
        beginningDeprec: r.beginningDepreciation,
        rate: `${r.depreciationRate}%`,
        periodDeprec: r.currentPeriodDepreciation,
        accumDeprec: r.accumulatedDepreciation,
        closingValue: r.closingAssetValue,
        status: r.status === "active" ? (isAr ? "نشط" : "Active") : (isAr ? "غير نشط" : "Inactive"),
      }))
    });
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16 print:p-0 print:m-0 print:max-w-none">
      {/* -------------------------------------------------------------
          MODULE HEADER & ACTIONS
      ------------------------------------------------------------- */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-[var(--positive-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] text-[var(--positive)]">
              <Calculator className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-black text-[var(--text-primary)] flex items-center gap-2">
                {isAr ? "الأصول والإهلاكات" : "Fixed Assets & Depreciation"}
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]">
                  {isAr ? "تقرير 16 المطور" : "Report 16 Enhanced"}
                </span>
              </h1>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {isAr
                  ? "تسجيل الأصول، ربطها بدليل الحسابات، التحميل التلقائي من القيود، شاشة مراجعة الإقفال، والتأثير الفوري على القوائم المالية"
                  : "Fixed asset entry, automated COA linking, period closing review screen & real-time GL integration"}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={openAddPurchasedModal}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {isAr ? "إضافة أصل مشتراة" : "Add Purchased Asset"}
          </button>

          <button
            onClick={openAddOpeningModal}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
          >
            <History className="w-4 h-4" />
            {isAr ? "إثبات أصل أول المدة" : "Add Opening Asset"}
          </button>

          <button
            onClick={() => handleOpenClosingReview()}
            disabled={isPostingAll || kpis.activeCount === 0}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-50 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
            title={isAr ? "عرض شاشة مراجعة إقفال فترة الإهلاك قبل الترحيل المحاسبي" : "Open Depreciation Period Closing Review Screen"}
          >
            <Sparkles className={`w-4 h-4 ${isPostingAll ? "animate-spin" : ""}`} />
            {isPostingAll ? (isAr ? "جاري الترحيل..." : "Posting...") : (isAr ? "إقفال وترحيل إهلاك الفترة" : "Review & Close Period")}
          </button>
        </div>
      </div>

      {/* -------------------------------------------------------------
          SUMMARY KPIS
      ------------------------------------------------------------- */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 print:hidden">
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 relative overflow-hidden">
          <div className="flex items-center justify-between text-[var(--text-secondary)] text-xs font-bold mb-2">
            <span>{isAr ? "إجمالي الأصول" : "Total Assets"}</span>
            <Building className="w-4 h-4 text-[var(--positive)]" />
          </div>
          <div className="text-xl font-black text-[var(--text-primary)] font-mono">{kpis.totalCount}</div>
          <div className="text-[11px] text-[var(--positive)] font-semibold mt-1">
            {kpis.activeCount} {isAr ? "أصل نشط قيد الإهلاك" : "active assets depreciating"}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 relative overflow-hidden">
          <div className="flex items-center justify-between text-[var(--text-secondary)] text-xs font-bold mb-2">
            <span>{isAr ? "التكلفة التاريخية للشراء" : "Total Purchase Cost"}</span>
            <Landmark className="w-4 h-4 text-[var(--brand)]" />
          </div>
          <div className="text-xl font-black text-[var(--text-primary)] font-mono">
            {formatCurrency(kpis.totalPurchaseValue, organization.currency, locale)}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] font-semibold mt-1">
            {isAr ? "إجمالي قيمة اقتناء الأصول" : "Gross capital acquisition cost"}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 relative overflow-hidden">
          <div className="flex items-center justify-between text-[var(--text-secondary)] text-xs font-bold mb-2">
            <span>{isAr ? "مجمع الإهلاك التراكمي" : "Accumulated Depreciation"}</span>
            <TrendingDown className="w-4 h-4 text-[var(--warning)]" />
          </div>
          <div className="text-xl font-black text-[var(--warning)] font-mono">
            {formatCurrency(kpis.totalAccumulatedDeprec, organization.currency, locale)}
          </div>
          <div className="text-[11px] text-[var(--warning)]/80 font-semibold mt-1">
            {isAr ? `منها إهلاك الفترة الحالية: ${formatCurrency(kpis.currentPeriodDeprec, organization.currency, locale)}` : `Period: ${formatCurrency(kpis.currentPeriodDeprec, organization.currency, locale)}`}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 relative overflow-hidden">
          <div className="flex items-center justify-between text-[var(--text-secondary)] text-xs font-bold mb-2">
            <span>{isAr ? "صافي القيمة الدفترية" : "Net Book Value"}</span>
            <CheckCircle2 className="w-4 h-4 text-[var(--brand)]" />
          </div>
          <div className="text-xl font-black text-[var(--brand)] font-mono">
            {formatCurrency(kpis.totalCurrentValue, organization.currency, locale)}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] font-semibold mt-1">
            {isAr ? "التكلفة − مجمع الإهلاك (المركز المالي)" : "Cost − Accum Deprec (Balance Sheet)"}
          </div>
        </div>
      </div>

      {/* -------------------------------------------------------------
          MAIN NAVIGATION TABS (THE 3 CORE REPORT 10 CARDS)
      ------------------------------------------------------------- */}
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-3 gap-2 flex-wrap print:hidden">
        <div className="flex items-center gap-1.5 bg-[var(--bg-surface)] p-1 rounded-[var(--radius-md)] border border-[var(--border)]">
          <button
            onClick={() => setActiveTab("purchased")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer ${
              activeTab === "purchased"
                ? "bg-[var(--brand)] text-[var(--brand-on)]  "
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? "1. أصول مشتراة" : "1. Purchased Assets"}</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[var(--bg-subtle)] text-[var(--positive)] font-mono">
              {purchasedAssetsList.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("opening")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer ${
              activeTab === "opening"
                ? "bg-[var(--brand)] text-[var(--brand-on)]  "
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <History className="w-4 h-4" />
            <span>{isAr ? "2. أصول أول المدة" : "2. Opening Assets"}</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[var(--bg-subtle)] text-[var(--brand)] font-mono">
              {openingAssetsList.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("report")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer ${
              activeTab === "report"
                ? "bg-[var(--brand)] text-[var(--brand-on)]  "
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{isAr ? "3. تقرير أرصدة الأصول" : "3. Asset Balances Report"}</span>
          </button>

          <button
            onClick={() => setActiveTab("audit")}
            className={`flex items-center gap-2 px-3 py-2 rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer ${
              activeTab === "audit"
                ? "bg-[var(--bg-subtle)] text-[var(--text-primary)] "
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{isAr ? "سجل المراجعة" : "Audit Trail"}</span>
          </button>
        </div>

        {/* Filter / Search Bar (Primary Identifier: Asset Code & Name) */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className={`w-3.5 h-3.5 text-[var(--text-secondary)] absolute top-1/2 -translate-y-1/2 ${isAr ? "right-3" : "left-3"}`} />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={isAr ? "بحث بكود الأصل، الاسم، الحساب..." : "Search by asset code, name, account..."}
              className={`bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] py-1.5 focus:outline-none focus:border-[var(--brand)] w-52 sm:w-72 ${
                isAr ? "pr-8 pl-3" : "pl-8 pr-3"
              }`}
            />
          </div>

          {(activeTab === "purchased" || activeTab === "opening") && (
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as any)}
              className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] px-3 py-1.5 focus:outline-none focus:border-[var(--brand)]"
            >
              <option value="all">{isAr ? "كافة الحالات" : "All Status"}</option>
              <option value="active">{isAr ? "نشط" : "Active"}</option>
              <option value="inactive">{isAr ? "غير نشط" : "Inactive"}</option>
            </select>
          )}
        </div>
      </div>

      {/* -------------------------------------------------------------
          CARD 1: إضافة أصول مشتراة (PURCHASED ASSETS GRID)
          Includes Asset Code as primary identifier (Section 10)
      ------------------------------------------------------------- */}
      {activeTab === "purchased" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border)] flex-wrap gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Plus className="w-4 h-4 text-[var(--positive)]" />
                {isAr ? "الأصول المشتراة خلال الفترة التشغيلية" : "Purchased Fixed Assets in Period"}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {isAr
                  ? "الأصول المقتناة بموجب مدفوعات الخزينة، فواتير الأصول، أو أوراق الدفع مع التوريث التلقائي لنسب الإهلاك"
                  : "Fixed assets acquired from treasury payments, asset invoices or notes payable with inherited depreciation"}
              </p>
            </div>
            <button
              onClick={openAddPurchasedModal}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--positive-subtle)] text-[var(--positive)] hover:bg-[var(--brand-hover)] hover:text-[var(--text-primary)] border border-[var(--border-strong)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {isAr ? "إضافة أصل مشتراة جديد" : "New Purchased Asset"}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--text-secondary)] font-bold bg-[var(--bg-subtle)]">
                  <th className="p-3 text-right">1. {isAr ? "كود الأصل" : "Asset Code"}</th>
                  <th className="p-3 text-right">2. {isAr ? "اسم الأصل الفرعي" : "Sub Asset Name"}</th>
                  <th className="p-3 text-right">3. {isAr ? "الحساب الرئيسي للأصل" : "Main Asset Account"}</th>
                  <th className="p-3 text-center">4. {isAr ? "تاريخ الشراء" : "Purchase Date"}</th>
                  <th className="p-3 text-center">5. {isAr ? "إجمالي التكلفة التاريخية" : "Historical Cost"}</th>
                  <th className="p-3 text-center text-[var(--brand)]">6. {isAr ? "قيمة الأصل الافتتاحية" : "Opening Asset Value"}</th>
                  <th className="p-3 text-center">7. {isAr ? "إهلاك أول المدة" : "Beg. Deprec."}</th>
                  <th className="p-3 text-center">8. {isAr ? "النسبة %" : "Rate %"}</th>
                  <th className="p-3 text-center">9. {isAr ? "الحالة" : "Status"}</th>
                  <th className="p-3 text-center text-[var(--warning)] font-mono">10. {isAr ? "إهلاك الفترة" : "Period Deprec."}</th>
                  <th className="p-3 text-center text-[var(--warning)] font-mono">11. {isAr ? "مجمع الإهلاك" : "Accum. Deprec."}</th>
                  <th className="p-3 text-center text-[var(--brand)] font-mono">12. {isAr ? "صافي القيمة الدفترية" : "Current Value"}</th>
                  <th className="p-3 text-center">{isAr ? "إجراءات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {isLoadingData ? (
                  <tr>
                    <td colSpan={13} className="p-8 text-center text-[var(--text-secondary)]">
                      <TableSkeleton rows={4} />
                    </td>
                  </tr>
                ) : purchasedAssetsList.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="p-8 text-center text-[var(--text-secondary)]">
                      {isAr ? "لا توجد أصول مشتراة مسجلة حتى الآن. انقر على «إضافة أصل مشتراة» لإضافة أصل جديد." : "No purchased assets recorded."}
                    </td>
                  </tr>
                ) : (
                  purchasedAssetsList.map(asset => (
                    <tr key={asset.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      {/* 1. Asset Code (Primary Identifier) */}
                      <td className="p-3 font-mono font-bold text-[var(--positive)]">
                        <span className="px-2 py-0.5 rounded-lg bg-[var(--positive-subtle)] border border-[var(--border-strong)]">
                          {asset.code}
                        </span>
                      </td>

                      {/* 2. Asset Name */}
                      <td className="p-3 font-bold text-[var(--text-primary)]">
                        <div className="flex items-center gap-2">
                          <div className="p-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
                            {getAccountIcon(asset.mainAccount?.code, asset.name)}
                          </div>
                          <div>
                            <div>{asset.name}</div>
                            {asset.notes && <div className="text-[10px] text-[var(--text-secondary)] font-normal">{asset.notes}</div>}
                          </div>
                        </div>
                      </td>

                      {/* 3. Main Account */}
                      <td className="p-3">
                        <div className="flex items-center gap-1.5 font-mono text-[11px]">
                          <span className="text-[var(--text-secondary)]">[{asset.mainAccount?.code || "1201"}]</span>
                          <span className="text-[var(--text-primary)]">{asset.mainAccount?.nameAr || asset.mainAccount?.nameEn || (isAr ? "أصل ثابت" : "Fixed Asset")}</span>
                        </div>
                      </td>

                      {/* 4. Purchase Date */}
                      <td className="p-3 text-center font-mono text-[var(--text-secondary)]">
                        {asset.purchaseDate}
                      </td>

                      {/* 5. Historical Cost (Purchase Value) */}
                      <td className="p-3 text-center font-mono font-bold text-[var(--text-primary)]">
                        {formatCurrency(asset.purchaseValue, organization.currency, locale)}
                      </td>

                      {/* 6. Opening Asset Value (Requirement 2) */}
                      <td className="p-3 text-center font-mono font-bold text-[var(--brand)]">
                        {formatCurrency(asset.calc.openingAssetValue, organization.currency, locale)}
                      </td>

                      {/* 7. Beginning Depreciation */}
                      <td className="p-3 text-center font-mono text-[var(--text-secondary)]">
                        {formatCurrency(asset.beginningDepreciation, organization.currency, locale)}
                      </td>

                      {/* 8. Rate */}
                      <td className="p-3 text-center font-mono text-[var(--positive)] font-bold">
                        {asset.depreciationRate}%
                      </td>

                      {/* 9. Status */}
                      <td className="p-3 text-center">
                        <button
                          onClick={() => handleToggleStatus(asset)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                            asset.status === "active"
                              ? "bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)] hover:bg-[var(--brand-hover)]"
                              : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                          }`}
                        >
                          {asset.status === "active" ? (isAr ? "نشط" : "Active") : (isAr ? "متوقف" : "Inactive")}
                        </button>
                      </td>

                      {/* 10. Current Period Depreciation */}
                      <td className="p-3 text-center font-mono font-bold text-[var(--warning)]">
                        {formatCurrency(asset.calc.currentPeriodDepreciation, organization.currency, locale)}
                      </td>

                      {/* 11. Accumulated Depreciation */}
                      <td className="p-3 text-center font-mono font-bold text-[var(--warning)]">
                        {formatCurrency(asset.calc.accumulatedDepreciation, organization.currency, locale)}
                      </td>

                      {/* 12. Current Value */}
                      <td className="p-3 text-center font-mono font-bold text-[var(--brand)]">
                        {formatCurrency(asset.calc.currentAssetValue, organization.currency, locale)}
                      </td>

                      {/* Actions */}
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {asset.status === "active" && (
                            <button
                              onClick={() => handleOpenClosingReview(asset)}
                              className="p-1.5 rounded-lg bg-[var(--brand-subtle)] text-[var(--brand)] hover:bg-[var(--brand-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                              title={isAr ? "مراجعة وترحيل إهلاك هذا الأصل" : "Review & post depreciation"}
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => openEditModal(asset)}
                            className="p-1.5 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                            title={isAr ? "تعديل" : "Edit"}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteAsset(asset)}
                            className="p-1.5 rounded-lg bg-[var(--negative-subtle)] text-[var(--negative)] hover:opacity-90 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                            title={isAr ? "حذف" : "Delete"}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {purchasedAssetsList.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--text-primary)] border-t-2 border-[var(--border-strong)]">
                    <td colSpan={4} className="p-3 text-right">{isAr ? "إجمالي الأصول المشتراة:" : "Total Purchased Assets:"}</td>
                    <td className="p-3 text-center font-mono text-[var(--text-primary)]">{formatCurrency(purchasedTotals.purchaseValue, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--brand)]">{formatCurrency(purchasedTotals.openingAssetValue, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--text-primary)]">{formatCurrency(purchasedTotals.beginningDepreciation, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--text-secondary)]">-</td>
                    <td className="p-3 text-center font-mono text-[var(--text-secondary)]">-</td>
                    <td className="p-3 text-center font-mono text-[var(--warning)]">{formatCurrency(purchasedTotals.currentPeriodDepreciation, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--warning)]">{formatCurrency(purchasedTotals.accumulatedDepreciation, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--brand)]">{formatCurrency(purchasedTotals.currentAssetValue, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--text-secondary)]">-</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------
          CARD 2: إثبات أصول أول المدة (OPENING FIXED ASSETS)
          Includes Asset Code as primary identifier (Section 10)
      ------------------------------------------------------------- */}
      {activeTab === "opening" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border)] flex-wrap gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <History className="w-4 h-4 text-[var(--brand)]" />
                {isAr ? "أصول أول المدة (الأصول الموجودة قبل تطبيق النظام)" : "Opening Fixed Assets"}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {isAr
                  ? `يتم إثبات الأصول التاريخية مع كود الأصل وتثبيت تاريخ بدء الإهلاك تلقائياً على أول يوم في السنة المالية (${defaultFiscalStart})`
                  : `Historical assets with asset code locked to the first day of current fiscal year (${defaultFiscalStart})`}
              </p>
            </div>
            <button
              onClick={openAddOpeningModal}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--brand-subtle)] text-[var(--brand)] hover:bg-[var(--brand-hover)] hover:text-[var(--text-primary)] border border-[var(--border-strong)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {isAr ? "إثبات أصل أول المدة" : "Register Opening Asset"}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--text-secondary)] font-bold bg-[var(--bg-subtle)]">
                  <th className="p-3 text-right">1. {isAr ? "كود الأصل" : "Asset Code"}</th>
                  <th className="p-3 text-right">2. {isAr ? "اسم الأصل الفرعي" : "Sub Asset Name"}</th>
                  <th className="p-3 text-right">3. {isAr ? "الحساب الرئيسي للأصل" : "Main Asset Account"}</th>
                  <th className="p-3 text-center">4. {isAr ? "تاريخ بداية السنة" : "Fiscal Start"}</th>
                  <th className="p-3 text-center">5. {isAr ? "إجمالي التكلفة التاريخية" : "Historical Cost"}</th>
                  <th className="p-3 text-center text-[var(--brand)]">6. {isAr ? "قيمة الأصل الافتتاحية" : "Opening Asset Value"}</th>
                  <th className="p-3 text-center text-[var(--warning)]">7. {isAr ? "مجمع إهلاك أول المدة" : "Beg. Accum. Deprec."}</th>
                  <th className="p-3 text-center">8. {isAr ? "النسبة %" : "Rate %"}</th>
                  <th className="p-3 text-center">9. {isAr ? "الحالة" : "Status"}</th>
                  <th className="p-3 text-center text-[var(--warning)] font-mono">10. {isAr ? "إهلاك الفترة" : "Period Deprec."}</th>
                  <th className="p-3 text-center text-[var(--brand)] font-mono">11. {isAr ? "صافي القيمة الحالية" : "Current Net Value"}</th>
                  <th className="p-3 text-center">{isAr ? "إجراءات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {isLoadingData ? (
                  <tr>
                    <td colSpan={12} className="p-8 text-center text-[var(--text-secondary)]">
                      <TableSkeleton rows={3} />
                    </td>
                  </tr>
                ) : openingAssetsList.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="p-8 text-center text-[var(--text-secondary)]">
                      {isAr ? "لا توجد أصول أول مدة مسجلة. انقر على «إثبات أصل أول المدة» لإدخال الأرصدة التاريخية للأصول." : "No opening assets recorded."}
                    </td>
                  </tr>
                ) : (
                  openingAssetsList.map(asset => (
                    <tr key={asset.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      {/* 1. Asset Code */}
                      <td className="p-3 font-mono font-bold text-[var(--brand)]">
                        <span className="px-2 py-0.5 rounded-lg bg-[var(--brand-subtle)] border border-[var(--border-strong)]">
                          {asset.code}
                        </span>
                      </td>

                      {/* 2. Asset Name */}
                      <td className="p-3 font-bold text-[var(--text-primary)]">
                        <div className="flex items-center gap-2">
                          <div className="p-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
                            {getAccountIcon(asset.mainAccount?.code, asset.name)}
                          </div>
                          <div>
                            <div>{asset.name}</div>
                            {asset.notes && <div className="text-[10px] text-[var(--text-secondary)] font-normal">{asset.notes}</div>}
                          </div>
                        </div>
                      </td>

                      {/* 3. Main Account */}
                      <td className="p-3">
                        <div className="flex items-center gap-1.5 font-mono text-[11px]">
                          <span className="text-[var(--text-secondary)]">[{asset.mainAccount?.code || "1201"}]</span>
                          <span className="text-[var(--text-primary)]">{asset.mainAccount?.nameAr || asset.mainAccount?.nameEn}</span>
                        </div>
                      </td>

                      {/* 4. Fiscal Start */}
                      <td className="p-3 text-center font-mono text-[var(--brand)]">
                        {asset.purchaseDate}
                      </td>

                      {/* 5. Historical Cost */}
                      <td className="p-3 text-center font-mono font-bold text-[var(--text-primary)]">
                        {formatCurrency(asset.purchaseValue, organization.currency, locale)}
                      </td>

                      {/* 6. Opening Asset Value (Requirement 2: immediately after Historical Cost) */}
                      <td className="p-3 text-center font-mono font-bold text-[var(--brand)]">
                        {formatCurrency(asset.calc.openingAssetValue, organization.currency, locale)}
                      </td>

                      {/* 7. Beginning Accumulated Depreciation */}
                      <td className="p-3 text-center font-mono text-[var(--warning)] font-bold">
                        {formatCurrency(asset.beginningDepreciation, organization.currency, locale)}
                      </td>

                      {/* 8. Rate */}
                      <td className="p-3 text-center font-mono text-[var(--positive)] font-bold">
                        {asset.depreciationRate}%
                      </td>

                      {/* 9. Status */}
                      <td className="p-3 text-center">
                        <button
                          onClick={() => handleToggleStatus(asset)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                            asset.status === "active"
                              ? "bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)] hover:bg-[var(--brand-hover)]"
                              : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                          }`}
                        >
                          {asset.status === "active" ? (isAr ? "نشط" : "Active") : (isAr ? "متوقف" : "Inactive")}
                        </button>
                      </td>

                      {/* 10. Period Depreciation */}
                      <td className="p-3 text-center font-mono font-bold text-[var(--warning)]">
                        {formatCurrency(asset.calc.currentPeriodDepreciation, organization.currency, locale)}
                      </td>

                      {/* 11. Net Current Value */}
                      <td className="p-3 text-center font-mono font-bold text-[var(--brand)]">
                        {formatCurrency(asset.calc.currentAssetValue, organization.currency, locale)}
                      </td>

                      {/* Actions */}
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {asset.status === "active" && (
                            <button
                              onClick={() => handleOpenClosingReview(asset)}
                              className="p-1.5 rounded-lg bg-[var(--brand-subtle)] text-[var(--brand)] hover:bg-[var(--brand-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                              title={isAr ? "مراجعة وترحيل إهلاك هذا الأصل" : "Review & post depreciation"}
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => openEditModal(asset)}
                            className="p-1.5 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                            title={isAr ? "تعديل" : "Edit"}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteAsset(asset)}
                            className="p-1.5 rounded-lg bg-[var(--negative-subtle)] text-[var(--negative)] hover:opacity-90 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                            title={isAr ? "حذف" : "Delete"}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {openingAssetsList.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--text-primary)] border-t-2 border-[var(--border-strong)]">
                    <td colSpan={4} className="p-3 text-right">{isAr ? "إجمالي أصول أول المدة:" : "Total Opening Assets:"}</td>
                    <td className="p-3 text-center font-mono text-[var(--text-primary)]">{formatCurrency(openingTotals.purchaseValue, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--brand)]">{formatCurrency(openingTotals.openingAssetValue, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--warning)]">{formatCurrency(openingTotals.beginningDepreciation, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--text-secondary)]">-</td>
                    <td className="p-3 text-center font-mono text-[var(--text-secondary)]">-</td>
                    <td className="p-3 text-center font-mono text-[var(--warning)]">{formatCurrency(openingTotals.currentPeriodDepreciation, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--brand)]">{formatCurrency(openingTotals.currentAssetValue, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--text-secondary)]">-</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------
          CARD 3: تقرير أرصدة وإهلاك الأصول (REPORT & EXPORT)
          Includes Asset Code as primary identifier (Section 10)
      ------------------------------------------------------------- */}
      {activeTab === "report" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 space-y-4">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 pb-4 border-b border-[var(--border)] print:hidden">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[var(--text-secondary)] font-semibold">{isAr ? "الأصل:" : "Asset:"}</span>
                <select
                  value={reportAssetFilter}
                  onChange={e => setReportAssetFilter(e.target.value)}
                  className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
                >
                  <option value="all">{isAr ? "كافة الأصول الثابتة" : "All Fixed Assets"}</option>
                  {fixedAssets.map(a => (
                    <option key={a.id} value={a.id}>
                      [{a.code || "AST"}] {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[var(--text-secondary)] font-semibold">{isAr ? "من:" : "From:"}</span>
                <input
                  type="date"
                  value={reportFromDate}
                  onChange={e => setReportFromDate(e.target.value)}
                  className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[var(--text-secondary)] font-semibold">{isAr ? "إلى:" : "To:"}</span>
                <input
                  type="date"
                  value={reportToDate}
                  onChange={e => setReportToDate(e.target.value)}
                  className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handlePrint}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                {isAr ? "طباعة / PDF" : "Print / PDF"}
              </button>

              <button
                onClick={handleExportExcel}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {isAr ? "تصدير إكسيل (XLSX)" : "Export Excel"}
              </button>
            </div>
          </div>

          <div className="hidden print:block mb-4">
            <ReportPrintHeader
              organization={organization}
              reportTitleAr="تقرير أرصدة وإهلاك الأصول الثابتة"
              reportTitleEn="Fixed Asset Balances & Depreciation Report"
              dateFrom={reportFromDate}
              dateTo={reportToDate}
              locale={locale}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--text-secondary)] font-bold bg-[var(--bg-subtle)]">
                  <th className="p-3 text-right">1. {isAr ? "كود الأصل" : "Asset Code"}</th>
                  <th className="p-3 text-right">2. {isAr ? "اسم الأصل الفرعي" : "Sub Asset Name"}</th>
                  <th className="p-3 text-right">3. {isAr ? "الحساب الرئيسي للأصل" : "Main Asset Account"}</th>
                  <th className="p-3 text-center">4. {isAr ? "تاريخ الشراء" : "Purchase Date"}</th>
                  <th className="p-3 text-center">5. {isAr ? "إجمالي التكلفة التاريخية" : "Historical Cost"}</th>
                  <th className="p-3 text-center text-[var(--brand)]">6. {isAr ? "قيمة الأصل الافتتاحية" : "Opening Asset Value"}</th>
                  <th className="p-3 text-center">7. {isAr ? "إهلاك أول المدة" : "Beg. Deprec."}</th>
                  <th className="p-3 text-center">8. {isAr ? "النسبة %" : "Rate %"}</th>
                  <th className="p-3 text-center text-[var(--warning)] font-mono">9. {isAr ? "إهلاك الفترة" : "Period Deprec."}</th>
                  <th className="p-3 text-center text-[var(--warning)] font-mono">10. {isAr ? "مجمع الإهلاك" : "Accum. Deprec."}</th>
                  <th className="p-3 text-center text-[var(--brand)] font-mono">11. {isAr ? "صافي القيمة الدفترية" : "Current Book Value"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {reportRows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="p-8 text-center text-[var(--text-secondary)]">
                      {isAr ? "لا توجد بيانات أصول تطابق معايير التقرير المختارة." : "No asset data found."}
                    </td>
                  </tr>
                ) : (
                  reportRows.map(row => (
                    <tr key={row.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="p-3 font-mono font-bold text-[var(--brand)]">
                        <span className="px-2 py-0.5 rounded-lg bg-[var(--brand-subtle)] border border-[var(--border-strong)]">
                          {row.code}
                        </span>
                      </td>
                      <td className="p-3 font-bold text-[var(--text-primary)]">{row.name}</td>
                      <td className="p-3 font-mono text-[11px] text-[var(--text-primary)]">[{row.mainAccountCode}] {row.mainAccountName}</td>
                      <td className="p-3 text-center font-mono text-[var(--text-secondary)]">{row.purchaseDate}</td>
                      <td className="p-3 text-center font-mono font-bold text-[var(--text-primary)]">{formatCurrency(row.purchaseValue, organization.currency, locale)}</td>
                      <td className="p-3 text-center font-mono text-[var(--brand)] font-bold">{formatCurrency(row.openingAssetValue, organization.currency, locale)}</td>
                      <td className="p-3 text-center font-mono text-[var(--text-secondary)]">{formatCurrency(row.beginningDepreciation, organization.currency, locale)}</td>
                      <td className="p-3 text-center font-mono text-[var(--positive)] font-bold">{row.depreciationRate}%</td>
                      <td className="p-3 text-center font-mono font-bold text-[var(--warning)]">{formatCurrency(row.currentPeriodDepreciation, organization.currency, locale)}</td>
                      <td className="p-3 text-center font-mono font-bold text-[var(--warning)]">{formatCurrency(row.accumulatedDepreciation, organization.currency, locale)}</td>
                      <td className="p-3 text-center font-mono font-bold text-[var(--brand)]">{formatCurrency(row.closingAssetValue, organization.currency, locale)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {reportRows.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--text-primary)] border-t-2 border-[var(--border-strong)]">
                    <td colSpan={4} className="p-3 text-right">{isAr ? "الإجماليات الكلية للأصول:" : "Total Assets Summary:"}</td>
                    <td className="p-3 text-center font-mono text-[var(--text-primary)]">{formatCurrency(reportTotals.purchaseValue, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--brand)]">{formatCurrency(reportTotals.openingAssetValue, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--text-primary)]">{formatCurrency(reportTotals.beginningDepreciation, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--text-secondary)]">-</td>
                    <td className="p-3 text-center font-mono text-[var(--warning)]">{formatCurrency(reportTotals.currentPeriodDepreciation, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--warning)]">{formatCurrency(reportTotals.accumulatedDepreciation, organization.currency, locale)}</td>
                    <td className="p-3 text-center font-mono text-[var(--brand)]">{formatCurrency(reportTotals.closingAssetValue, organization.currency, locale)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------
          CARD 4: سجل التدقيق والمراجعة
      ------------------------------------------------------------- */}
      {activeTab === "audit" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
            <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--positive)]" />
              {isAr ? "سجل التدقيق والمراجعة لحركات الأصول الثابتة" : "Fixed Assets Audit Trail Log"}
            </h2>
            <span className="text-xs text-[var(--text-secondary)]">
              {isAr ? "تتبع عمليات الإضافة، التعديل، التنشيط، الإيقاف، وترحيل الإهلاك" : "Track all asset lifecycle events"}
            </span>
          </div>

          <div className="space-y-2">
            {auditLogs
              .filter(l => l.entityType === "FixedAsset" || l.entityType === "AssetDepreciation" || l.entityType === "DepreciationSetting" || l.details?.includes("أصل"))
              .slice(0, 50)
              .map(log => (
                <div key={log.id} className="p-3 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-md)] flex items-start justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        log.action === "create" ? "bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]" :
                        log.action === "update" ? "bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)]" :
                        log.action === "status_change" ? "bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)]" :
                        "bg-[var(--negative-subtle)] text-[var(--negative)] border border-[var(--negative)]"
                      }`}>
                        {log.action}
                      </span>
                      <span className="font-semibold text-[var(--text-primary)]">{log.details}</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] font-mono">
                      {isAr ? "المستخدم المسؤول: " : "User: "}
                      <span className="text-[var(--text-primary)]">{log.userName || "المشرف العام"}</span>
                    </div>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] font-mono whitespace-nowrap">
                    {formatDate(log.createdAt, locale)}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------
          MODAL 1: ADD / EDIT PURCHASED ASSET (SECTION 1 & 2)
          Strict Order Required:
          Field 1: Main Asset Account
          Field 2: Asset Name (Searchable from COA & accounting records)
          Field 3: Asset Code (Mandatory, visible, stored)
          Auto-loaded: Purchase Value, Purchase Date, Depreciation Rate
      ------------------------------------------------------------- */}
      <Modal
        isOpen={isPurchasedModalOpen}
        onClose={() => {
          setIsPurchasedModalOpen(false);
          setEditingAsset(null);
        }}
        title={editingAsset ? (isAr ? "تعديل أصل مشتراة" : "Edit Purchased Asset") : (isAr ? "إضافة أصل مشتراة جديد" : "Add Purchased Asset")}
        size="lg"
      >
        <form onSubmit={e => { e.preventDefault(); handleSaveAsset("purchased"); }} className="space-y-4">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-xs text-[var(--negative)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[var(--negative)] flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            {/* Requirement 11: Sourced directly from Cost Centers (not from Fixed Assets Register) */}
            <div className="sm:col-span-2 space-y-1.5 p-3.5 bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border-strong)]">
              <label className="text-[var(--positive)] font-bold flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[var(--positive)]" />
                  {isAr ? "اختيار الأصل من مراكز التكلفة (Cost Centers) *" : "Select from Cost Centers *"}
                </span>
                <span className="text-[10px] text-[var(--text-secondary)] font-sans">
                  {isAr ? "تحميل اسم الأصل وكوده تلقائياً من مراكز تكلفة الأصول" : "Auto-populate Asset Name & Code from Cost Centers"}
                </span>
              </label>
              <SearchableSelect
                options={costCenterOptions}
                value={formCostCenterId}
                onChange={val => handleSelectCostCenterAsset(val)}
                placeholder={isAr ? "-- اختر الأصل من مراكز التكلفة للتحميل التلقائي --" : "-- Select from Cost Centers --"}
                searchPlaceholder={isAr ? "بحث بكود أو اسم مركز التكلفة..." : "Search cost centers..."}
                isAr={isAr}
                clearable
              />
            </div>

            {/* FIELD 1: Main Asset Account (Must be selected first) */}
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[var(--positive)] font-bold flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-[var(--positive-subtle)] text-[var(--positive)] flex items-center justify-center text-[10px]">1</span>
                {isAr ? "الحساب الرئيسي للأصل (شجرة الحسابات) *" : "Main Asset Account (Chart of Accounts) *"}
              </label>
              <SearchableSelect
                options={accountOptions}
                value={formAccountId}
                onChange={val => handleAccountChange(val)}
                placeholder={isAr ? "-- اختر الحساب الرئيسي للأصل --" : "-- Select Main Account --"}
                searchPlaceholder={isAr ? "بحث بكود أو اسم الحساب..." : "Search accounts..."}
                isAr={isAr}
                required
                clearable={false}
              />
              <span className="text-[10px] text-[var(--text-secondary)] block">
                {isAr
                  ? "اختر الحساب الرئيسي أولاً (مباني، سيارات، آلات ومعدات، أثاث، حاسبات) لتطبيق قواعد الإهلاك واسترجاع الحركات"
                  : "Select the parent asset account first (Buildings, Vehicles, Equipment, Furniture, Computers)"}
              </span>
            </div>

            {/* Auto-discovered candidate suggestions from accounting records (Section 2) */}
            {discoveredAccountingAssets.length > 0 && !editingAsset && (
              <div className="sm:col-span-2 p-3 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[var(--positive)] font-bold">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    {isAr ? "أصول مكتشفة تلقائياً من القيود المحاسبية والدفاتر:" : "Auto-discovered Assets in Accounting Records:"}
                  </span>
                  <span className="text-[10px] text-[var(--text-secondary)]">
                    {isAr ? "انقر لتحميل الكود والقيمة والتاريخ تلقائياً" : "Click to auto-load code, value & date"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto pr-1">
                  {discoveredAccountingAssets.map(cand => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => handleSelectDiscoveredAsset(cand)}
                      className="px-2.5 py-1.5 bg-[var(--bg-surface)] hover:bg-[var(--positive-subtle)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-[var(--radius-sm)] text-right text-[11px] text-[var(--text-primary)] transition-colors cursor-pointer flex items-center gap-2"
                    >
                      <span className="font-mono text-[var(--positive)] font-bold">{cand.code}</span>
                      <span className="font-medium text-[var(--text-primary)]">{cand.name}</span>
                      <span className="font-mono text-[var(--brand)]">({formatCurrency(cand.purchaseValue, organization.currency, locale)})</span>
                      <span className="text-[9px] text-[var(--text-secondary)] bg-[var(--bg-subtle)] px-1 py-0.5 rounded">{cand.source}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* FIELD 2: Asset Name (Searchable from COA & accounting records) */}
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[var(--positive)] font-bold flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-[var(--positive-subtle)] text-[var(--positive)] flex items-center justify-center text-[10px]">2</span>
                {isAr ? "اسم الأصل *" : "Asset Name *"}
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={e => setFormName(e.target.value)}
                placeholder={isAr ? "مثال: سيارة توزيع تويوتا هايس 2026 أو اختر من القائمة أعلاه" : "e.g. Toyota Distribution Van 2026"}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            {/* FIELD 3: Asset Code (Mandatory, visible, stored - Section 1 & Section 10) */}
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[var(--positive)] font-bold flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-[var(--positive-subtle)] text-[var(--positive)] flex items-center justify-center text-[10px]">3</span>
                  {isAr ? "كود الأصل (إلزامي كمعرف رئيسي) *" : "Asset Code (Mandatory Primary Identifier) *"}
                </span>
                <span className="text-[10px] text-[var(--text-secondary)] font-mono font-normal">
                  {isAr ? "يخزن ويظهر في كافة السجلات والتقارير" : "Stored & visible in all reports"}
                </span>
              </label>
              <div className="relative">
                <Hash className={`w-3.5 h-3.5 text-[var(--text-secondary)] absolute top-1/2 -translate-y-1/2 ${isAr ? "right-3" : "left-3"}`} />
                <input
                  type="text"
                  required
                  value={formCode}
                  onChange={e => setFormCode(e.target.value)}
                  placeholder="AST-1201003-01"
                  className={`w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono font-bold ${
                    isAr ? "pr-8 pl-3" : "pl-8 pr-3"
                  }`}
                />
              </div>
            </div>

            {/* Purchase Value (Auto-loaded or manual) */}
            <div className="space-y-1">
              <label className="text-[var(--text-secondary)] font-semibold">{isAr ? "تكلفة الشراء الأصلية *" : "Purchase Value / Cost *"}</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={formPurchaseValue}
                onChange={e => setFormPurchaseValue(e.target.value === "" ? "" : Number(e.target.value))}
                placeholder="0.00"
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono"
              />
            </div>

            {/* Purchase Date */}
            <div className="space-y-1">
              <label className="text-[var(--text-secondary)] font-semibold">{isAr ? "تاريخ الشراء *" : "Purchase Date *"}</label>
              <input
                type="date"
                required
                value={formPurchaseDate}
                onChange={e => setFormPurchaseDate(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono"
              />
            </div>

            {/* Depreciation Rate (Inherited or manual - Sections 8 & 9) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[var(--text-secondary)] font-semibold">{isAr ? "معدل الإهلاك السنوي (%) *" : "Depreciation Rate (%) *"}</label>
                {formAccountId && getAccountDepreciationRate(formAccountId) > 0 && (
                  <span className="text-[10px] text-[var(--positive)] font-bold">
                    {isAr ? "موروث تلقائياً من إعدادات الحساب" : "Auto-inherited from account rules"}
                  </span>
                )}
              </div>
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                required
                value={formRate}
                onChange={e => setFormRate(e.target.value === "" ? "" : Number(e.target.value))}
                placeholder="10"
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono"
              />
            </div>

            {/* Status (Active / Inactive) */}
            <div className="space-y-1">
              <label className="text-[var(--text-secondary)] font-semibold">{isAr ? "الحالة *" : "Status *"}</label>
              <select
                value={formStatus}
                onChange={e => setFormStatus(e.target.value as FixedAssetStatus)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              >
                <option value="active">{isAr ? "نشط (يحسب الإهلاك آلياً)" : "Active (Auto Depreciating)"}</option>
                <option value="inactive">{isAr ? "غير نشط (يتوقف الإهلاك)" : "Inactive (Depreciation Stopped)"}</option>
              </select>
            </div>

            {/* Cost Center */}
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[var(--text-secondary)] font-semibold">{isAr ? "مركز التكلفة (اختياري)" : "Cost Center (Optional)"}</label>
              <select
                value={formCostCenterId}
                onChange={e => setFormCostCenterId(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              >
                <option value="">{isAr ? "-- بدون مركز تكلفة --" : "-- None --"}</option>
                {costCenters.map(cc => (
                  <option key={cc.id} value={cc.id}>
                    [{cc.code}] {cc.nameAr}
                  </option>
                ))}
              </select>
            </div>

            {/* Notes */}
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[var(--text-secondary)] font-semibold">{isAr ? "ملاحظات وتفاصيل الأصل" : "Notes"}</label>
              <textarea
                rows={2}
                value={formNotes}
                onChange={e => setFormNotes(e.target.value)}
                placeholder={isAr ? "الرقم التسلسلي، المورد، رقم لوحة السيارة، مكان التواجد..." : "Serial number, supplier, location..."}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => setIsPurchasedModalOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] text-xs transition-colors cursor-pointer"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-50 text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] text-xs transition-colors cursor-pointer"
            >
              {isSubmitting ? (isAr ? "جاري الحفظ في قاعدة البيانات..." : "Saving to database...") : (isAr ? "حفظ وتثبيت الأصل" : "Save Asset")}
            </button>
          </div>
        </form>
      </Modal>

      {/* -------------------------------------------------------------
          MODAL 2: ADD / EDIT OPENING ASSET (SECTION 4 & 5)
          Strict Order Required:
          Field 1: Main Asset Account
          Field 2: Asset Name (Searchable from COA & opening balances)
          Field 3: Asset Code (Mandatory, visible, stored)
          Auto-loaded: Purchase Value, Beginning Depreciation, Fiscal Start
      ------------------------------------------------------------- */}
      <Modal
        isOpen={isOpeningModalOpen}
        onClose={() => {
          setIsOpeningModalOpen(false);
          setEditingAsset(null);
        }}
        title={editingAsset ? (isAr ? "تعديل أصل أول المدة" : "Edit Opening Asset") : (isAr ? "إثبات أصول أول المدة" : "Register Opening Asset")}
        size="lg"
      >
        <form onSubmit={e => { e.preventDefault(); handleSaveAsset("opening"); }} className="space-y-4">
          <div className="p-3 bg-[var(--brand-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--brand)] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[var(--brand)] flex-shrink-0" />
              <span>
                {isAr
                  ? `يتم تثبيت تاريخ بدء الإهلاك تلقائياً على أول يوم في السنة المالية الحالية: (${defaultFiscalStart})`
                  : `Purchase Date is automatically assigned to the first day of current fiscal year: (${defaultFiscalStart})`}
              </span>
            </div>
            <span className="font-mono font-bold text-[var(--brand)]">{defaultFiscalStart}</span>
          </div>

          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-xs text-[var(--negative)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[var(--negative)] flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            {/* Requirement 11: Sourced directly from Cost Centers for Opening Assets */}
            <div className="sm:col-span-2 space-y-1.5 p-3.5 bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border-strong)]">
              <label className="text-[var(--brand)] font-bold flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[var(--brand)]" />
                  {isAr ? "اختيار الأصل من مراكز التكلفة (Cost Centers) *" : "Select from Cost Centers *"}
                </span>
                <span className="text-[10px] text-[var(--text-secondary)] font-sans">
                  {isAr ? "تحميل اسم الأصل وكوده تلقائياً من مراكز تكلفة الأصول" : "Auto-populate Asset Name & Code from Cost Centers"}
                </span>
              </label>
              <SearchableSelect
                options={costCenterOptions}
                value={formCostCenterId}
                onChange={val => handleSelectCostCenterAsset(val)}
                placeholder={isAr ? "-- اختر الأصل من مراكز التكلفة للتحميل التلقائي --" : "-- Select from Cost Centers --"}
                searchPlaceholder={isAr ? "بحث بكود أو اسم مركز التكلفة..." : "Search cost centers..."}
                isAr={isAr}
                clearable
              />
            </div>

            {/* FIELD 1: Main Asset Account */}
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[var(--brand)] font-bold flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-[var(--brand-subtle)] text-[var(--brand)] flex items-center justify-center text-[10px]">1</span>
                {isAr ? "الحساب الرئيسي للأصل (شجرة الحسابات) *" : "Main Asset Account (Chart of Accounts) *"}
              </label>
              <SearchableSelect
                options={accountOptions}
                value={formAccountId}
                onChange={val => handleAccountChange(val)}
                placeholder={isAr ? "-- اختر الحساب الرئيسي للأصل --" : "-- Select Main Account --"}
                searchPlaceholder={isAr ? "بحث بكود أو اسم الحساب..." : "Search accounts..."}
                isAr={isAr}
                required
                clearable={false}
              />
            </div>

            {/* Discovered opening candidate suggestions */}
            {discoveredAccountingAssets.length > 0 && !editingAsset && (
              <div className="sm:col-span-2 p-3 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[var(--brand)] font-bold">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    {isAr ? "أرصدة افتتاحية مسجلة بالدفاتر:" : "Discovered Opening Records:"}
                  </span>
                  <span className="text-[10px] text-[var(--text-secondary)]">
                    {isAr ? "انقر للتحميل التلقائي" : "Click to auto-load"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto pr-1">
                  {discoveredAccountingAssets.map(cand => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => handleSelectDiscoveredAsset(cand)}
                      className="px-2.5 py-1.5 bg-[var(--bg-surface)] hover:bg-[var(--brand-subtle)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-[var(--radius-sm)] text-right text-[11px] text-[var(--text-primary)] transition-colors cursor-pointer flex items-center gap-2"
                    >
                      <span className="font-mono text-[var(--brand)] font-bold">{cand.code}</span>
                      <span className="font-medium text-[var(--text-primary)]">{cand.name}</span>
                      <span className="font-mono text-[var(--brand)]">({formatCurrency(cand.purchaseValue, organization.currency, locale)})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* FIELD 2: Asset Name */}
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[var(--brand)] font-bold flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-[var(--brand-subtle)] text-[var(--brand)] flex items-center justify-center text-[10px]">2</span>
                {isAr ? "اسم الأصل *" : "Asset Name *"}
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={e => setFormName(e.target.value)}
                placeholder={isAr ? "مثال: سيرفرات ومعدات شبكات الإدارة" : "e.g. Headquarter Network Servers"}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            {/* FIELD 3: Asset Code (Section 4 & 10) */}
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[var(--brand)] font-bold flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-[var(--brand-subtle)] text-[var(--brand)] flex items-center justify-center text-[10px]">3</span>
                  {isAr ? "كود الأصل (إلزامي كمعرف رئيسي) *" : "Asset Code (Mandatory Primary Identifier) *"}
                </span>
                <span className="text-[10px] text-[var(--text-secondary)] font-mono font-normal">
                  {isAr ? "يخزن ويظهر في كافة السجلات والتقارير" : "Stored & visible in all reports"}
                </span>
              </label>
              <div className="relative">
                <Hash className={`w-3.5 h-3.5 text-[var(--text-secondary)] absolute top-1/2 -translate-y-1/2 ${isAr ? "right-3" : "left-3"}`} />
                <input
                  type="text"
                  required
                  value={formCode}
                  onChange={e => setFormCode(e.target.value)}
                  placeholder="AST-OP-1201005-01"
                  className={`w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono font-bold ${
                    isAr ? "pr-8 pl-3" : "pl-8 pr-3"
                  }`}
                />
              </div>
            </div>

            {/* Purchase Value */}
            <div className="space-y-1">
              <label className="text-[var(--text-secondary)] font-semibold">{isAr ? "تكلفة الشراء التاريخية *" : "Purchase Value *"}</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={formPurchaseValue}
                onChange={e => setFormPurchaseValue(e.target.value === "" ? "" : Number(e.target.value))}
                placeholder="0.00"
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono"
              />
            </div>

            {/* Beginning Depreciation */}
            <div className="space-y-1">
              <label className="text-[var(--text-secondary)] font-semibold">{isAr ? "مجمع إهلاك أول المدة (السابق) *" : "Beginning Depreciation *"}</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={formBeginningDeprec}
                onChange={e => setFormBeginningDeprec(e.target.value === "" ? "" : Number(e.target.value))}
                placeholder="0.00"
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono"
              />
            </div>

            {/* Depreciation Rate */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[var(--text-secondary)] font-semibold">{isAr ? "معدل الإهلاك السنوي (%) *" : "Depreciation Rate (%) *"}</label>
                {formAccountId && getAccountDepreciationRate(formAccountId) > 0 && (
                  <span className="text-[10px] text-[var(--brand)] font-bold">
                    {isAr ? "موروث تلقائياً من إعدادات الحساب" : "Auto-inherited"}
                  </span>
                )}
              </div>
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                required
                value={formRate}
                onChange={e => setFormRate(e.target.value === "" ? "" : Number(e.target.value))}
                placeholder="10"
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono"
              />
            </div>

            {/* Status */}
            <div className="space-y-1">
              <label className="text-[var(--text-secondary)] font-semibold">{isAr ? "الحالة *" : "Status *"}</label>
              <select
                value={formStatus}
                onChange={e => setFormStatus(e.target.value as FixedAssetStatus)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              >
                <option value="active">{isAr ? "نشط (يحسب الإهلاك آلياً)" : "Active (Auto Depreciating)"}</option>
                <option value="inactive">{isAr ? "غير نشط (يتوقف الإهلاك)" : "Inactive (Depreciation Stopped)"}</option>
              </select>
            </div>

            {/* Cost Center */}
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[var(--text-secondary)] font-semibold">{isAr ? "مركز التكلفة (اختياري)" : "Cost Center (Optional)"}</label>
              <select
                value={formCostCenterId}
                onChange={e => setFormCostCenterId(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              >
                <option value="">{isAr ? "-- بدون مركز تكلفة --" : "-- None --"}</option>
                {costCenters.map(cc => (
                  <option key={cc.id} value={cc.id}>
                    [{cc.code}] {cc.nameAr}
                  </option>
                ))}
              </select>
            </div>

            {/* Notes */}
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[var(--text-secondary)] font-semibold">{isAr ? "ملاحظات" : "Notes"}</label>
              <textarea
                rows={2}
                value={formNotes}
                onChange={e => setFormNotes(e.target.value)}
                placeholder={isAr ? "سندات القيد الافتتاحي أو تفاصيل الأصل التاريخي..." : "Opening asset details..."}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => setIsOpeningModalOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] text-xs transition-colors cursor-pointer"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-50 text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] text-xs transition-colors cursor-pointer"
            >
              {isSubmitting ? (isAr ? "جاري الحفظ في قاعدة البيانات..." : "Saving to database...") : (isAr ? "حفظ وتثبيت أصل أول المدة" : "Save Opening Asset")}
            </button>
          </div>
        </form>
      </Modal>

      {/* -------------------------------------------------------------
          MODAL 3: DEPRECIATION PERIOD CLOSING REVIEW SCREEN (SECTION 6 & 7)
          Displays complete review report showing:
          - Asset Code
          - Asset Name
          - Main Account
          - Opening Depreciation
          - Original Asset Cost
          - Current Period Depreciation
          - Accumulated Depreciation
          - Closing Asset Value
          No posting should occur before displaying this review screen!
      ------------------------------------------------------------- */}
      <Modal
        isOpen={isReviewModalOpen}
        onClose={() => setIsReviewModalOpen(false)}
        title={isAr ? "تقرير مراجعة إقفال فترة الإهلاك المحاسبية (Review Screen)" : "Depreciation Period Closing Review"}
        size="xl"
      >
        <div className="space-y-4 text-xs">
          {/* Review Header & Period Selector */}
          <div className="p-4 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-md)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Calculator className="w-4 h-4 text-[var(--brand)]" />
                <span>{isAr ? "تقرير التدقيق والمطابقة قبل الترحيل والإقفال" : "Pre-Posting Audit & Verification Report"}</span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {isAr
                  ? "مراجعة احتساب أقساط الإهلاك للأصول المؤهلة والتأكد من صحة الحسابات ومجمعات الإهلاك قبل تنفيذ الترحيل النهائي"
                  : "Verify calculated depreciation for eligible assets before generating journal entries"}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[var(--text-secondary)] font-semibold">{isAr ? "تاريخ إقفال الفترة:" : "Period End Date:"}</span>
              <input
                type="date"
                value={reviewPeriodEndDate}
                onChange={e => setReviewPeriodEndDate(e.target.value)}
                className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 py-1.5 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>

          {/* Quick Review Summary Totals */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)]">
              <div className="text-[var(--text-secondary)] text-[10px]">{isAr ? "عدد الأصول الخاضعة للإقفال" : "Assets to Depreciate"}</div>
              <div className="text-base font-black text-[var(--text-primary)] font-mono mt-0.5">{closingReviewRows.length}</div>
            </div>
            <div className="p-3 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)]">
              <div className="text-[var(--text-secondary)] text-[10px]">{isAr ? "إجمالي التكلفة التاريخية" : "Total Original Cost"}</div>
              <div className="text-base font-black text-[var(--text-primary)] font-mono mt-0.5">
                {formatCurrency(closingReviewTotals.originalCost, organization.currency, locale)}
              </div>
            </div>
            <div className="p-3 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)]">
              <div className="text-[var(--warning)] text-[10px] font-bold">{isAr ? "إجمالي إهلاك الفترة المستحق" : "Period Depreciation Due"}</div>
              <div className="text-base font-black text-[var(--warning)] font-mono mt-0.5">
                {formatCurrency(closingReviewTotals.currentPeriodDepreciation, organization.currency, locale)}
              </div>
            </div>
            <div className="p-3 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)]">
              <div className="text-[var(--brand)] text-[10px] font-bold">{isAr ? "صافي القيمة الدفترية الختامية" : "Closing Net Book Value"}</div>
              <div className="text-base font-black text-[var(--brand)] font-mono mt-0.5">
                {formatCurrency(closingReviewTotals.closingAssetValue, organization.currency, locale)}
              </div>
            </div>
          </div>

          {/* Complete 8-Column Review Table (Section 6) */}
          <div className="overflow-x-auto max-h-80 border border-[var(--border)] rounded-[var(--radius-md)]">
            <table className="w-full text-xs text-right">
              <thead className="sticky top-0 bg-[var(--bg-subtle)] border-b border-[var(--border)] text-[var(--text-primary)] font-bold z-10">
                <tr>
                  <th className="p-2.5 text-right">1. {isAr ? "كود الأصل" : "Asset Code"}</th>
                  <th className="p-2.5 text-right">2. {isAr ? "اسم الأصل" : "Asset Name"}</th>
                  <th className="p-2.5 text-right">3. {isAr ? "الحساب الرئيسي" : "Main Account"}</th>
                  <th className="p-2.5 text-center">4. {isAr ? "إهلاك أول المدة" : "Opening Deprec."}</th>
                  <th className="p-2.5 text-center">5. {isAr ? "تكلفة الأصل الأصلية" : "Original Cost"}</th>
                  <th className="p-2.5 text-center text-[var(--warning)] font-mono">6. {isAr ? "إهلاك الفترة الحالية" : "Current Deprec."}</th>
                  <th className="p-2.5 text-center text-[var(--warning)] font-mono">7. {isAr ? "مجمع الإهلاك" : "Accum. Deprec."}</th>
                  <th className="p-2.5 text-center text-[var(--brand)] font-mono">8. {isAr ? "القيمة الدفترية الختامية" : "Closing Asset Value"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] bg-[var(--bg-surface)]">
                {closingReviewRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-[var(--text-secondary)]">
                      {isAr ? "لا توجد أصول نشطة مؤهلة لاحتساب الإهلاك." : "No active assets to depreciate."}
                    </td>
                  </tr>
                ) : (
                  closingReviewRows.map(row => (
                    <tr key={row.id} className="hover:bg-[var(--bg-subtle)]">
                      <td className="p-2.5 font-mono font-bold text-[var(--positive)]">{row.code}</td>
                      <td className="p-2.5 font-bold text-[var(--text-primary)]">{row.name}</td>
                      <td className="p-2.5 font-mono text-[11px] text-[var(--text-primary)]">[{row.mainAccountCode}] {row.mainAccountName}</td>
                      <td className="p-2.5 text-center font-mono text-[var(--text-secondary)]">{formatCurrency(row.openingDepreciation, organization.currency, locale)}</td>
                      <td className="p-2.5 text-center font-mono font-bold text-[var(--text-primary)]">{formatCurrency(row.originalCost, organization.currency, locale)}</td>
                      <td className="p-2.5 text-center font-mono font-bold text-[var(--warning)]">{formatCurrency(row.currentPeriodDepreciation, organization.currency, locale)}</td>
                      <td className="p-2.5 text-center font-mono font-bold text-[var(--warning)]">{formatCurrency(row.accumulatedDepreciation, organization.currency, locale)}</td>
                      <td className="p-2.5 text-center font-mono font-bold text-[var(--brand)]">{formatCurrency(row.closingAssetValue, organization.currency, locale)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {closingReviewRows.length > 0 && (
                <tfoot className="sticky bottom-0 bg-[var(--bg-subtle)] border-t-2 border-[var(--border-strong)] font-bold text-[var(--text-primary)]">
                  <tr>
                    <td colSpan={3} className="p-2.5 text-right">{isAr ? "المجموع الكلي:" : "Total:"}</td>
                    <td className="p-2.5 text-center font-mono text-[var(--text-secondary)]">{formatCurrency(closingReviewTotals.openingDepreciation, organization.currency, locale)}</td>
                    <td className="p-2.5 text-center font-mono text-[var(--text-primary)]">{formatCurrency(closingReviewTotals.originalCost, organization.currency, locale)}</td>
                    <td className="p-2.5 text-center font-mono text-[var(--warning)]">{formatCurrency(closingReviewTotals.currentPeriodDepreciation, organization.currency, locale)}</td>
                    <td className="p-2.5 text-center font-mono text-[var(--warning)]">{formatCurrency(closingReviewTotals.accumulatedDepreciation, organization.currency, locale)}</td>
                    <td className="p-2.5 text-center font-mono text-[var(--brand)]">{formatCurrency(closingReviewTotals.closingAssetValue, organization.currency, locale)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* SECTION 7: Close Depreciation Period Prompt */}
          <div className="p-4 bg-[var(--brand-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <div className="font-black text-[var(--text-primary)] text-sm">
                {isAr ? "إقفال فترة الإهلاك؟" : "Close Depreciation Period?"}
              </div>
              <p className="text-[11px] text-[var(--brand)]/80 mt-0.5">
                {isAr
                  ? "هل ترغب في اعتماد مبالغ الإهلاك ومتابعة الإجراء لترحيل القيود وتوليد أثرها في دفتر الأستاذ والقوائم المالية؟"
                  : "Approve calculated depreciation and proceed to generate balanced journal entries"}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsReviewModalOpen(false)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] text-xs transition-colors cursor-pointer"
              >
                {isAr ? "لا" : "No"}
              </button>

              <button
                type="button"
                disabled={closingReviewRows.length === 0}
                onClick={handlePromptClosingConfirmation}
                className="px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-50 text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] text-xs transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                {isAr ? "نعم" : "Yes"}
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {/* -------------------------------------------------------------
          MODAL 4: DEPRECIATION CLOSING CONFIRMATION DIALOG (SECTION 7)
          Question: "Are you sure you want to close the depreciation period?"
          Options: Confirm, Cancel
          No posting occurs without confirmation!
      ------------------------------------------------------------- */}
      <Modal
        isOpen={isClosingConfirmDialogOpen}
        onClose={() => setIsClosingConfirmDialogOpen(false)}
        title={isAr ? "تأكيد نهائي: إقفال فترة الإهلاك" : "Confirm Depreciation Period Closing"}
        size="md"
      >
        <div className="space-y-4 text-xs">
          <div className="p-4 bg-[var(--warning-subtle)] border border-[var(--warning)] rounded-[var(--radius-md)] flex items-start gap-3 text-[var(--warning)]">
            <AlertCircle className="w-5 h-5 text-[var(--warning)] flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-sm text-[var(--text-primary)]">
                {isAr ? "هل أنت متأكد من رغبتك في إقفال فترة الإهلاك؟" : "Are you sure you want to close the depreciation period?"}
              </div>
              <p className="text-[11px] text-[var(--text-primary)] leading-relaxed">
                {isAr
                  ? `سيقوم النظام بإنشاء وترحيل قيود الإهلاك لعدد (${closingReviewRows.length}) أصل بمبلغ إجمالي (${formatCurrency(closingReviewTotals.currentPeriodDepreciation, organization.currency, locale)})، وتحديث مجمعات الإهلاك وتغذية ميزان المراجعة وقائمة الدخل تلقائياً.`
                  : `The system will post depreciation journal entries for ${closingReviewRows.length} assets with total amount of ${formatCurrency(closingReviewTotals.currentPeriodDepreciation, organization.currency, locale)}.`}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isPostingAll}
              onClick={() => setIsClosingConfirmDialogOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] text-xs transition-colors cursor-pointer"
            >
              {isAr ? "إلغاء (Cancel)" : "Cancel"}
            </button>

            <button
              type="button"
              disabled={isPostingAll}
              onClick={handleExecuteConfirmedPosting}
              className="px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-50 text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] text-xs transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              {isPostingAll ? (isAr ? "جاري الترحيل..." : "Posting...") : (isAr ? "تأكيد (Confirm)" : "Confirm")}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
