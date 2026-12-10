"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate, generateId } from "@/lib/utils";
import { exportTableToExcel } from "@/lib/excel-export";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { DateInput } from "@/components/ui/primitives";
import { JournalEntry, JournalLine, Account, AccountType } from "@/types/erp";
import { buildHierarchicalAccountTree } from "@/lib/accounting-engine";
import {
  Scales as Scale,
  CheckCircle as CheckCircle2,
  Warning as AlertTriangle,
  Printer,
  DownloadSimple as Download,
  FloppyDisk as Save,
  ArrowCounterClockwise as RotateCcw,
  Lock,
  LockOpen as Unlock,
  MagnifyingGlass as Search,
  Stack as Layers,
  FileXls as FileSpreadsheet,
  Building,
  CalendarBlank as Calendar,
  ShieldCheck,
  Check,
  Info,
  FileText,
  CaretDown as ChevronDown,
  CaretRight as ChevronRight,
} from "@phosphor-icons/react";

export default function OpeningBalancePage() {
  const {
    accounts,
    journalEntries,
    postOpeningEntry,
    organization,
    activeBranchId,
    currentUser,
    locale,
    showToast,
    isLoadingData,
  } = useERP();

  const isAr = locale === "ar";
  const currentYear = new Date().getFullYear().toString();

  // State
  const [selectedYear, setSelectedYear] = useState<string>(currentYear);
  const [entryDate, setEntryDate] = useState<string>(`${currentYear}-01-01`);
  const [description, setDescription] = useState<string>(
    isAr ? `القيد الافتتاحي وإثبات أرصدة أول المدة للسنة المالية ${currentYear}` : `Opening Balance Entry for Fiscal Year ${currentYear}`
  );
  const [selectedTypeTab, setSelectedTypeTab] = useState<AccountType | "all">("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState<boolean>(false);
  const [isPosting, setIsPosting] = useState<boolean>(false);
  const [isUnlockedForEdit, setIsUnlockedForEdit] = useState<boolean>(false);
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState<boolean>(false);

  // Form balance state per account code: { [code: string]: { debit: number; credit: number; note: string } }
  const [balances, setBalances] = useState<{ [code: string]: { debit: number; credit: number; note: string } }>({});

  // 1. Detect existing Opening Entry for selected fiscal year
  const existingOpeningEntry = useMemo(() => {
    return journalEntries.find(
      (e) =>
        (e.referenceType === "opening_entry" ||
          e.entryNumber?.startsWith(`OPENING-${selectedYear}`) ||
          e.entryNumber?.startsWith(`JV-OPENING-${selectedYear}`)) &&
        e.date.startsWith(selectedYear)
    );
  }, [journalEntries, selectedYear]);

  const isPosted = Boolean(existingOpeningEntry) && !isUnlockedForEdit;

  // 2. Initialize balances from existing posted entry or accounts
  useEffect(() => {
    const newBalances: { [code: string]: { debit: number; credit: number; note: string } } = {};

    if (existingOpeningEntry) {
      existingOpeningEntry.lines.forEach((l) => {
        newBalances[l.accountCode] = {
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
          note: l.description || "",
        };
      });
      setEntryDate(existingOpeningEntry.date);
      setDescription(existingOpeningEntry.description);
    } else {
      // Initialize with 0 for all leaf accounts
      accounts.forEach((acc) => {
        if (acc.level === 4 || !accounts.some((sub) => sub.parentId === acc.id)) {
          newBalances[acc.code] = { debit: 0, credit: 0, note: "" };
        }
      });
    }

    setBalances(newBalances);
  }, [existingOpeningEntry, accounts, selectedYear]);

  // Handle balance change
  const handleBalanceChange = (code: string, field: "debit" | "credit", val: string) => {
    if (isPosted) return;
    const num = Math.max(0, parseFloat(val) || 0);

    setBalances((prev) => {
      const current = prev[code] || { debit: 0, credit: 0, note: "" };
      const updated = { ...current };

      if (field === "debit") {
        updated.debit = num;
        if (num > 0) updated.credit = 0; // mutually exclusive on leaf level
      } else {
        updated.credit = num;
        if (num > 0) updated.debit = 0;
      }

      return { ...prev, [code]: updated };
    });
  };

  const handleNoteChange = (code: string, val: string) => {
    if (isPosted) return;
    setBalances((prev) => ({
      ...prev,
      [code]: { ...(prev[code] || { debit: 0, credit: 0, note: "" }), note: val },
    }));
  };

  // Compute live totals across all leaf accounts
  const { totalDebit, totalCredit, difference, isBalanced, hasAmounts, isUnbalanced, nonZeroCount } = useMemo(() => {
    let totDr = 0;
    let totCr = 0;
    let count = 0;

    Object.entries(balances).forEach(([code, b]) => {
      const dr = Number(b.debit) || 0;
      const cr = Number(b.credit) || 0;
      totDr += dr;
      totCr += cr;
      if (dr > 0 || cr > 0) count++;
    });

    const diff = Math.abs(totDr - totCr);
    const hasAmt = totDr > 0 || totCr > 0;
    const balanced = diff < 0.01 && totDr > 0;
    const unbalanced = hasAmt && diff >= 0.01;

    return {
      totalDebit: totDr,
      totalCredit: totCr,
      difference: diff,
      isBalanced: balanced,
      hasAmounts: hasAmt,
      isUnbalanced: unbalanced,
      nonZeroCount: count,
    };
  }, [balances]);

  // Post Opening Entry
  const handlePost = async () => {
    if (!isBalanced) {
      showToast(isAr ? "القيد الافتتاحي غير متزن! يجب أن يتساوى المدين مع الدائن." : "Opening entry is not balanced!", "error");
      return;
    }

    setIsPosting(true);
    try {
      const activeLines: JournalLine[] = [];

      // Build journal lines only for accounts with non-zero balances
      accounts.forEach((acc) => {
        const b = balances[acc.code];
        if (b && (b.debit > 0 || b.credit > 0)) {
          activeLines.push({
            id: generateId(),
            accountId: acc.id,
            accountCode: acc.code,
            accountName: isAr ? acc.nameAr : acc.nameEn,
            debit: b.debit,
            credit: b.credit,
            description: b.note || (isAr ? `رصيد افتتاحي أول المدة - ${acc.nameAr}` : `Opening balance - ${acc.nameEn}`),
          });
        }
      });

      const entryNumber = `OPENING-${selectedYear}`;

      await postOpeningEntry({
        organizationId: organization.id,
        branchId: activeBranchId,
        entryNumber,
        date: entryDate,
        referenceType: "opening_entry",
        description: description || `القيد الافتتاحي للسنة المالية ${selectedYear}`,
        lines: activeLines,
        totalDebit,
        totalCredit,
        isBalanced: true,
        status: "posted",
        createdBy: currentUser.name,
      });

      setIsConfirmModalOpen(false);
      setIsUnlockedForEdit(false);
    } catch (err: any) {
      console.error("Failed to post opening entry:", err);
      showToast(err?.message || (isAr ? "فشل ترحيل القيد الافتتاحي" : "Failed to post opening entry"), "error");
    } finally {
      setIsPosting(false);
    }
  };

  // Export Opening Entry as a structured Financial Statement Excel (.xlsx)
  const handleExportCSV = () => {
    const typeLabelMap: Record<AccountType, { ar: string; en: string }> = {
      assets: { ar: "الأصول", en: "Assets" },
      liabilities: { ar: "الالتزامات", en: "Liabilities" },
      equity: { ar: "حقوق الملكية", en: "Equity" },
      revenue: { ar: "الإيرادات", en: "Revenues" },
      expense: { ar: "المصروفات", en: "Expenses" },
    };

    const tree = buildHierarchicalAccountTree(accounts);
    const leafAccounts = tree.filter(
      (a) => a.level === 4 || !accounts.some((sub) => sub.parentId === a.id)
    );

    const activeLeafRows = leafAccounts
      .map((acc) => {
        const b = balances[acc.code] || { debit: 0, credit: 0, note: "" };
        return { acc, debit: Number(b.debit) || 0, credit: Number(b.credit) || 0, note: b.note || "" };
      })
      .filter((r) => r.debit > 0 || r.credit > 0);

    const sourceRows =
      activeLeafRows.length > 0
        ? activeLeafRows
        : leafAccounts.map((acc) => ({ acc, debit: 0, credit: 0, note: "" }));

    const exportData: Record<string, any>[] = sourceRows.map(({ acc, debit, credit, note }) => ({
      code: acc.code,
      statement: isAr ? acc.nameAr : acc.nameEn,
      category: typeLabelMap[acc.type] ? (isAr ? typeLabelMap[acc.type].ar : typeLabelMap[acc.type].en) : acc.type,
      debit: Number(debit.toFixed(2)),
      credit: Number(credit.toFixed(2)),
      note,
    }));

    // Totals row at bottom of the financial statement
    exportData.push({
      code: "",
      statement: isAr ? "الإجمالي العام للقيد الافتتاحي" : "Grand Total (Opening Entry)",
      category: isBalanced
        ? (isAr ? "متزن ✓" : "Balanced")
        : (isAr ? `الفرق: ${difference.toFixed(2)}` : `Diff: ${difference.toFixed(2)}`),
      debit: Number(totalDebit.toFixed(2)),
      credit: Number(totalCredit.toFixed(2)),
      note: description || "",
    });

    exportTableToExcel({
      filename: isAr
        ? `القيد_الافتتاحي_${selectedYear}`
        : `Opening_Balances_${selectedYear}`,
      sheetName: isAr ? `القيد الافتتاحي ${selectedYear}` : `Opening ${selectedYear}`,
      organizationName: isAr ? organization.nameAr : organization.nameEn,
      title: isAr
        ? `قائمة القيد الافتتاحي (الأرصدة الافتتاحية لأول المدة) — السنة المالية ${selectedYear} — تاريخ: ${entryDate}`
        : `Opening Balance Financial Statement — FY ${selectedYear} — Date: ${entryDate}`,
      columns: [
        { header: isAr ? "كود الحساب" : "Account Code", key: "code", width: 14 },
        { header: isAr ? "البيان (اسم الحساب)" : "Statement / Account", key: "statement", width: 38 },
        { header: isAr ? "التصنيف المالي" : "Category", key: "category", width: 18 },
        { header: isAr ? "مدين" : "Debit", key: "debit", width: 16 },
        { header: isAr ? "دائن" : "Credit", key: "credit", width: 16 },
        { header: isAr ? "ملاحظات" : "Notes", key: "note", width: 28 },
      ],
      data: exportData,
    });
  };

  // Filter accounts for UI table (preserving hierarchical depth-first accounting order)
  const filteredAccounts = useMemo(() => {
    const tree = buildHierarchicalAccountTree(accounts);
    return tree.filter((acc) => {
      if (selectedTypeTab !== "all" && acc.type !== selectedTypeTab) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          acc.code.toLowerCase().includes(q) ||
          acc.nameAr.toLowerCase().includes(q) ||
          acc.nameEn.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [accounts, selectedTypeTab, searchQuery]);

  if (isLoadingData) {
    return <TableSkeleton rows={8} columns={6} summaryCards={3} isAr={isAr} />;
  }

  return (
    <div className="space-y-6 pb-24">
      {/* Header Banner */}
      <div className="bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-[var(--radius-md)] bg-[var(--brand)] flex items-center justify-center text-[var(--brand-on)]">
              <Scale className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
                <span>{isAr ? "القيد الافتتاحي (الأرصدة الافتتاحية لأول المدة)" : "Beginning Balances (Opening Entry)"}</span>
              </h1>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {isAr
                  ? "المصدر الوحيد والمعتمد لترحيل أرصدة أول المدة لكافة حسابات الأصول، الخصوم، الملكية، الإيرادات والمصروفات"
                  : "The official single source of truth for opening general ledger balances across all account classes"}
              </p>
            </div>
          </div>
        </div>

        {/* Year Selector & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-1.5 text-xs text-[var(--text-primary)]">
            <Calendar className="w-4 h-4 text-[var(--positive)] mr-2 ml-1" />
            <span className="text-[var(--text-secondary)] mr-1">{isAr ? "السنة المالية:" : "Fiscal Year:"}</span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="bg-transparent text-[var(--text-primary)] font-bold font-mono focus:outline-none cursor-pointer"
            >
              <option value="2026" className="bg-[var(--bg-surface)]">2026</option>
              <option value="2025" className="bg-[var(--bg-surface)]">2025</option>
              <option value="2024" className="bg-[var(--bg-surface)]">2024</option>
            </select>
          </div>

          <button
            onClick={() => setIsPrintPreviewOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? "معاينة وطباعة السند" : "Print Voucher"}</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>{isAr ? "تصدير Excel" : "Export CSV"}</span>
          </button>
        </div>
      </div>

      {/* Status & Control Banner */}
      {isPosted ? (
        <div className="bg-[var(--positive-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-[var(--radius-sm)] bg-[var(--positive-subtle)] text-[var(--positive)] flex items-center justify-center font-bold">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-[var(--positive)] text-sm">
                  {isAr ? "القيد الافتتاحي مرحل ومقفل رسمياً" : "Opening Entry Officially Posted & Locked"}
                </span>
                <span className="px-2 py-0.5 bg-[var(--positive-subtle)] text-[var(--positive)] font-mono text-[10px] rounded-md font-bold">
                  {existingOpeningEntry?.entryNumber}
                </span>
              </div>
              <p className="text-[var(--text-secondary)] text-[11px] mt-0.5">
                {isAr ? `تاريخ القيد: ${formatDate(existingOpeningEntry?.date || "", locale)} — بواسطة: ${existingOpeningEntry?.createdBy || "المشرف"}` : `Date: ${existingOpeningEntry?.date}`}
              </p>
            </div>
          </div>

          <button
            onClick={() => setIsUnlockedForEdit(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-[var(--warning-subtle)] hover:opacity-90 text-[var(--warning)] border border-[var(--warning)] rounded-[var(--radius-sm)] font-bold transition-colors cursor-pointer"
          >
            <Unlock className="w-4 h-4" />
            <span>{isAr ? "فك القفل لتعديل الأرصدة" : "Unlock & Edit"}</span>
          </button>
        </div>
      ) : (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1 w-full text-xs">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                {isAr ? "تاريخ القيد الافتتاحي *" : "Entry Date *"}
              </label>
              <DateInput
                value={entryDate}
                onChange={setEntryDate}
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                {isAr ? "شرح / بيان القيد الافتتاحي *" : "Entry Description *"}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={isAr ? "بيان القيد الافتتاحي..." : "Description..."}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
              />
            </div>
          </div>

          <button
            onClick={() => setIsConfirmModalOpen(true)}
            disabled={!isBalanced || isPosting}
            className="flex items-center gap-2 px-6 py-3 bg-[var(--brand)] hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all cursor-pointer shrink-0"
          >
            <Save className="w-4 h-4" />
            <span>{isAr ? "اعتماد وترحيل القيد الافتتاحي" : "Post Opening Entry"}</span>
          </button>
        </div>
      )}

      {/* Live Dual Balancing Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-[var(--text-secondary)] text-xs block mb-1">{isAr ? "إجمالي الأرصدة المدينة:" : "Total Opening Debit:"}</span>
          <span className="text-xl font-black font-mono text-[var(--positive)] block">
            {formatCurrency(totalDebit, organization.currency, locale)}
          </span>
        </div>

        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-[var(--text-secondary)] text-xs block mb-1">{isAr ? "إجمالي الأرصدة الدائنة:" : "Total Opening Credit:"}</span>
          <span className="text-xl font-black font-mono text-[var(--brand)] block">
            {formatCurrency(totalCredit, organization.currency, locale)}
          </span>
        </div>

        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-[var(--text-secondary)] text-xs block mb-1">{isAr ? "الفرق (مدين - دائن):" : "Difference (Dr - Cr):"}</span>
          <span className={"text-xl font-black font-mono block " + (difference === 0 ? "text-[var(--text-secondary)]" : "text-[var(--negative)]")}>
            {formatCurrency(difference, organization.currency, locale)}
          </span>
        </div>

        <div className={"p-4 rounded-[var(--radius-md)] border flex flex-col justify-center " + (
          !hasAmounts
            ? "bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--text-secondary)]"
            : isBalanced
              ? "bg-[var(--positive-subtle)] border-[var(--border-strong)] text-[var(--positive)]"
              : "bg-[var(--negative-subtle)] border-[var(--negative)] text-[var(--negative)]"
        )}>
          <div className="flex items-center gap-2">
            {!hasAmounts ? (
              <Info className="w-5 h-5 flex-shrink-0 text-[var(--text-muted)]" />
            ) : isBalanced ? (
              <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
            )}
            <span className="font-bold text-xs">
              {!hasAmounts
                ? (isAr ? "لا توجد أرصدة مسجلة بعد" : "No balances entered yet")
                : isBalanced
                  ? (isAr ? "✓ القيد متزن محاسبياً تماماً" : "✓ Perfectly Balanced")
                  : (isAr ? "⚠️ القيد غير متزن" : "⚠️ Not Balanced")}
            </span>
          </div>
          <span className="text-[10px] text-[var(--text-secondary)] mt-1">
            {isAr ? `(${nonZeroCount}) حسابات تحتوي على أرصدة` : `${nonZeroCount} accounts active`}
          </span>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Type Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 custom-scrollbar">
          {[
            { id: "all", labelAr: "كافة الحسابات (76)", labelEn: "All" },
            { id: "assets", labelAr: "1. الأصول", labelEn: "Assets" },
            { id: "liabilities", labelAr: "2. الخصوم", labelEn: "Liabilities" },
            { id: "equity", labelAr: "3. الملكية", labelEn: "Equity" },
            { id: "revenue", labelAr: "4. الإيرادات", labelEn: "Revenue" },
            { id: "expense", labelAr: "5. المصروفات", labelEn: "Expenses" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedTypeTab(tab.id as any)}
              className={"px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer " + (
                selectedTypeTab === tab.id
                  ? "bg-[var(--brand)] text-[var(--brand-on)] shadow"
                  : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              )}
            >
              {isAr ? tab.labelAr : tab.labelEn}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute right-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isAr ? "بحث بكود أو اسم الحساب..." : "Search accounts..."}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] pr-9 pl-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>
      </div>

      {/* Accounts Input Table */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold border-b border-[var(--border-strong)]">
                <th className="p-3.5 rounded-r-lg font-mono w-28">{isAr ? "كود الحساب" : "Code"}</th>
                <th className="p-3.5">{isAr ? "اسم الحساب الدفتري" : "Account Name"}</th>
                <th className="p-3.5 text-center w-20">{isAr ? "المستوى" : "Level"}</th>
                <th className="p-3.5 text-center w-24">{isAr ? "طبيعة الحساب" : "Nature"}</th>
                <th className="p-3.5 text-center font-mono w-44 text-[var(--positive)]">{isAr ? "مدين افتتاحي (Debit)" : "Opening Debit"}</th>
                <th className="p-3.5 text-center font-mono w-44 text-[var(--brand)]">{isAr ? "دائن افتتاحي (Credit)" : "Opening Credit"}</th>
                <th className="p-3.5 rounded-l-lg w-56">{isAr ? "بيان / ملاحظة" : "Note"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] font-mono">
              {filteredAccounts.map((acc) => {
                const isLeaf = acc.level === 4 || !accounts.some((sub) => sub.parentId === acc.id);
                const b = balances[acc.code] || { debit: 0, credit: 0, note: "" };

                if (!isLeaf) {
                  // Parent Account Summary Row
                  const descendants = accounts.filter(
                    (a) => a.code.startsWith(acc.code) && (a.level === 4 || !accounts.some((sub) => sub.parentId === a.id))
                  );
                  let subDr = 0;
                  let subCr = 0;
                  descendants.forEach((d) => {
                    const db = balances[d.code];
                    if (db) {
                      subDr += Number(db.debit) || 0;
                      subCr += Number(db.credit) || 0;
                    }
                  });

                  return (
                    <tr
                      key={acc.id}
                      className={
                        acc.level === 1
                          ? "bg-[var(--bg-subtle)] font-black text-[var(--positive)] border-t-2 border-[var(--border)]"
                          : acc.level === 2
                          ? "bg-[var(--bg-surface)] font-bold text-[var(--text-primary)]"
                          : "bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)]"
                      }
                    >
                      <td className="p-3 font-bold text-[var(--text-primary)]">{acc.code}</td>
                      <td className="p-3 font-sans" style={{ paddingRight: `${acc.level * 14}px` }}>
                        <span className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)]"></span>
                          <span>{isAr ? acc.nameAr : acc.nameEn}</span>
                        </span>
                      </td>
                      <td className="p-3 text-center text-[var(--text-secondary)] text-[10px]">مستوى {acc.level}</td>
                      <td className="p-3 text-center text-[var(--text-secondary)] text-[10px]">
                        {acc.nature === "debit" ? (isAr ? "مدين بطبيعته" : "Debit") : (isAr ? "دائن بطبيعته" : "Credit")}
                      </td>
                      <td className="p-3 text-center text-[var(--positive)]/80 font-bold bg-[var(--positive-subtle)]">
                        {subDr > 0 ? formatCurrency(subDr, organization.currency, locale) : "-"}
                      </td>
                      <td className="p-3 text-center text-[var(--brand)]/80 font-bold bg-[var(--brand-subtle)]">
                        {subCr > 0 ? formatCurrency(subCr, organization.currency, locale) : "-"}
                      </td>
                      <td className="p-3 text-[var(--text-secondary)] text-[10px] font-sans">
                        {isAr ? `(تجميعي: ${descendants.length} حسابات)` : `Summary`}
                      </td>
                    </tr>
                  );
                }

                // Leaf / Postable Account Row
                return (
                  <tr key={acc.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                    <td className="p-2.5 font-bold text-[var(--text-secondary)]">{acc.code}</td>
                    <td className="p-2.5 font-sans font-semibold text-[var(--text-primary)]" style={{ paddingRight: "48px" }}>
                      {isAr ? acc.nameAr : acc.nameEn}
                    </td>
                    <td className="p-2.5 text-center text-[var(--text-secondary)] text-[10px]">مستوى 4</td>
                    <td className="p-2.5 text-center text-[var(--text-secondary)] text-[10px]">
                      {acc.nature === "debit" ? (
                        <span className="px-1.5 py-0.5 bg-[var(--positive-subtle)] text-[var(--positive)] rounded">مدين</span>
                      ) : (
                        <span className="px-1.5 py-0.5 bg-[var(--brand-subtle)] text-[var(--brand)] rounded">دائن</span>
                      )}
                    </td>
                    <td className="p-2 text-center">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        disabled={isPosted}
                        value={b.debit === 0 ? "" : b.debit}
                        onChange={(e) => handleBalanceChange(acc.code, "debit", e.target.value)}
                        placeholder="0.00"
                        className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] focus:border-[var(--brand)] rounded-lg px-2.5 py-1.5 text-center font-bold text-[var(--positive)] disabled:opacity-60 disabled:cursor-not-allowed"
                      />
                    </td>
                    <td className="p-2 text-center">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        disabled={isPosted}
                        value={b.credit === 0 ? "" : b.credit}
                        onChange={(e) => handleBalanceChange(acc.code, "credit", e.target.value)}
                        placeholder="0.00"
                        className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] focus:border-[var(--brand)] rounded-lg px-2.5 py-1.5 text-center font-bold text-[var(--brand)] disabled:opacity-60 disabled:cursor-not-allowed"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        disabled={isPosted}
                        value={b.note}
                        onChange={(e) => handleNoteChange(acc.code, e.target.value)}
                        placeholder={isAr ? "ملاحظة اختيارية..." : "Note"}
                        className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] focus:border-[var(--brand)] rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)] disabled:opacity-60 font-sans"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[var(--bg-subtle)] font-mono font-black text-sm text-[var(--text-primary)] border-t-2 border-[var(--border-strong)]">
                <td colSpan={4} className="p-4 font-sans text-right">
                  {isAr ? "الإجمالي الكلي للأرصدة الافتتاحية (Grand Totals):" : "Grand Totals:"}
                </td>
                <td className="p-4 text-center text-[var(--positive)] font-bold">
                  {formatCurrency(totalDebit, organization.currency, locale)}
                </td>
                <td className="p-4 text-center text-[var(--brand)] font-bold">
                  {formatCurrency(totalCredit, organization.currency, locale)}
                </td>
                <td className="p-4 text-center">
                  {!hasAmounts ? (
                    <span className="text-[var(--text-muted)] font-normal">—</span>
                  ) : isBalanced ? (
                    <span className="text-[var(--positive)] font-bold flex items-center justify-center gap-1">
                      <Check className="w-4 h-4" />
                      <span>{isAr ? "متزن" : "Balanced"}</span>
                    </span>
                  ) : (
                    <span className="text-[var(--negative)] font-bold">
                      {isAr ? `فرق: ${formatCurrency(difference, organization.currency, locale)}` : "Diff"}
                    </span>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Confirmation Modal */}
      <Modal
        isOpen={isConfirmModalOpen}
        onClose={() => !isPosting && setIsConfirmModalOpen(false)}
        title={isAr ? "تأكيد ترحيل القيد الافتتاحي" : "Confirm Opening Entry Posting"}
        maxWidth="md"
      >
        <div className="space-y-4 text-xs">
          <div className="p-4 bg-[var(--positive-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] text-[var(--text-primary)] space-y-2">
            <div className="flex items-center gap-2 text-[var(--positive)] font-bold text-sm">
              <ShieldCheck className="w-5 h-5" />
              <span>{isAr ? "التحقق المحاسبي المسبق: القيد متزن تماماً" : "Pre-posting Accounting Validation"}</span>
            </div>
            <p className="text-[var(--text-primary)]">
              {isAr
                ? `سيتم ترحيل القيد الافتتاحي الرسمي للسنة المالية ${selectedYear} بإجمالي مدين ودائن ${formatCurrency(totalDebit, organization.currency, locale)} لجميع حسابات الأستاذ العام وميزان المراجعة.`
                : `This will post the opening entry for fiscal year ${selectedYear}.`}
            </p>
          </div>

          <div className="bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)] space-y-2 font-mono">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">{isAr ? "رقم القيد:" : "Entry No:"}</span>
              <span className="text-[var(--text-primary)] font-bold">OPENING-{selectedYear}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">{isAr ? "التاريخ:" : "Date:"}</span>
              <span className="text-[var(--text-primary)]">{entryDate}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">{isAr ? "عدد الحسابات المفعلة:" : "Active Accounts:"}</span>
              <span className="text-[var(--text-primary)] font-bold">{nonZeroCount}</span>
            </div>
            <div className="flex justify-between border-t border-[var(--border)] pt-2 font-bold">
              <span className="text-[var(--text-primary)]">{isAr ? "الإجمالي المتزن:" : "Total Balanced:"}</span>
              <span className="text-[var(--positive)]">{formatCurrency(totalDebit, organization.currency, locale)}</span>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              disabled={isPosting}
              onClick={() => setIsConfirmModalOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={isPosting}
              onClick={handlePost}
              className="flex items-center gap-2 px-6 py-2.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
            >
              {isPosting ? (
                <span>{isAr ? "جاري الترحيل..." : "Posting..."}</span>
              ) : (
                <span>{isAr ? "تأكيد الترحيل النهائي" : "Confirm & Post"}</span>
              )}
            </button>
          </div>
        </div>
      </Modal>

      {/* Print Preview Modal */}
      <Modal
        isOpen={isPrintPreviewOpen}
        onClose={() => setIsPrintPreviewOpen(false)}
        title={isAr ? "سند القيد الافتتاحي الرسمي" : "Official Opening Voucher"}
        maxWidth="4xl"
      >
        <div className="space-y-6 text-xs bg-[var(--bg-surface)] text-[var(--text-primary)] p-6 rounded-[var(--radius-md)] print:p-0">
          {/* Voucher Header */}
          <div className="flex justify-between items-start border-b pb-4 border-[var(--border)]">
            <div>
              <h2 className="text-lg font-black text-[var(--text-primary)]">{organization.nameAr}</h2>
              <p className="text-[var(--text-secondary)] text-[11px]">{organization.nameEn}</p>
              <p className="text-[var(--text-secondary)] text-[11px] mt-1">الرقم الضريبي: {organization.taxNumber}</p>
            </div>
            <div className="text-left font-mono">
              <span className="inline-block px-3 py-1 bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-lg font-bold text-sm mb-1">
                سند قيد افتتاحي
              </span>
              <p className="text-[var(--text-secondary)] text-[11px]">رقم القيد: OPENING-{selectedYear}</p>
              <p className="text-[var(--text-secondary)] text-[11px]">التاريخ: {entryDate}</p>
            </div>
          </div>

          <p className="text-[var(--text-secondary)] font-semibold bg-[var(--bg-subtle)] p-2.5 rounded-lg border border-[var(--border)]">
            البيان: {description}
          </p>

          {/* Lines Table */}
          <table className="w-full text-right text-xs border-collapse border border-[var(--border-strong)]">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold border-b border-[var(--border-strong)]">
                <th className="p-2 border-l border-[var(--border-strong)]">كود الحساب</th>
                <th className="p-2 border-l border-[var(--border-strong)]">اسم الحساب الدفتري</th>
                <th className="p-2 text-center border-l border-[var(--border-strong)] w-32">مدين</th>
                <th className="p-2 text-center border-l border-[var(--border-strong)] w-32">دائن</th>
                <th className="p-2">البيان</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] font-mono">
              {accounts
                .filter((a) => a.level === 4 || !accounts.some((sub) => sub.parentId === a.id))
                .filter((a) => (balances[a.code]?.debit || 0) > 0 || (balances[a.code]?.credit || 0) > 0)
                .map((acc) => {
                  const b = balances[acc.code];
                  return (
                    <tr key={acc.id}>
                      <td className="p-2 font-bold border-l border-[var(--border-strong)]">{acc.code}</td>
                      <td className="p-2 font-sans font-semibold border-l border-[var(--border-strong)]">{acc.nameAr}</td>
                      <td className="p-2 text-center font-bold border-l border-[var(--border-strong)]">
                        {b.debit > 0 ? formatCurrency(b.debit, organization.currency, locale) : "-"}
                      </td>
                      <td className="p-2 text-center font-bold border-l border-[var(--border-strong)]">
                        {b.credit > 0 ? formatCurrency(b.credit, organization.currency, locale) : "-"}
                      </td>
                      <td className="p-2 font-sans text-[var(--text-secondary)]">{b.note || "رصيد أول المدة"}</td>
                    </tr>
                  );
                })}
            </tbody>
            <tfoot>
              <tr className="bg-[var(--bg-subtle)] font-mono font-bold text-[var(--text-primary)] border-t-2 border-[var(--border-strong)]">
                <td colSpan={2} className="p-2.5 font-sans">الإجمالي الكلي:</td>
                <td className="p-2.5 text-center font-bold">{formatCurrency(totalDebit, organization.currency, locale)}</td>
                <td className="p-2.5 text-center font-bold">{formatCurrency(totalCredit, organization.currency, locale)}</td>
                <td className="p-2.5 text-center text-[var(--positive)] font-sans">متزن تماماً</td>
              </tr>
            </tfoot>
          </table>

          {/* Signatures */}
          <div className="grid grid-cols-3 gap-6 pt-10 text-center font-bold text-[var(--text-primary)]">
            <div className="border-t border-[var(--border-strong)] pt-2">
              <p>إعداد / المحاسب المسؤول</p>
              <p className="font-mono text-[var(--text-secondary)] font-normal mt-1">{currentUser.name}</p>
            </div>
            <div className="border-t border-[var(--border-strong)] pt-2">
              <p>مراجعة / رئيس الحسابات</p>
            </div>
            <div className="border-t border-[var(--border-strong)] pt-2">
              <p>اعتماد / المدير المالي</p>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[var(--border)] print:hidden">
            <button
              onClick={() => window.print()}
              className="px-5 py-2.5 bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-[var(--radius-sm)] font-bold flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة السند</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
