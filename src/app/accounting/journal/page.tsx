"use client";

import React, { useState, useMemo } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate, generateId } from "@/lib/utils";
import { computeMonthlyJournalNumbers } from "@/lib/accounting-engine";
import Modal from "@/components/ui/Modal";
import JournalVoucherPrintModal from "@/components/ui/JournalVoucherPrintModal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { DateInput } from "@/components/ui/primitives";
import { JournalLine, JournalEntry } from "@/types/erp";
import SearchableSelect, { SearchableOption } from "@/components/ui/SearchableSelect";
import {
  FileText,
  Plus,
  MagnifyingGlass as Search,
  CheckCircle as CheckCircle2,
  Warning as AlertTriangle,
  Trash as Trash2,
  Scales as Scale,
  CircleNotch as Loader2,
  WarningCircle as AlertCircle,
  Printer,
  Clock,
  ShieldCheck,
} from "@phosphor-icons/react";

export default function JournalPage() {
  const {
    journalEntries,
    accounts,
    customers,
    suppliers,
    treasuryAccounts,
    fixedAssets,
    costCenters,
    addJournalEntry,
    organization,
    activeBranchId,
    currentUser,
    locale,
    showToast,
    isLoadingData
  } = useERP();
  const isAr = locale === "ar";

  const monthlyNumbers = useMemo(() => computeMonthlyJournalNumbers(journalEntries), [journalEntries]);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedPrintEntry, setSelectedPrintEntry] = useState<JournalEntry | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lines, setLines] = useState<Omit<JournalLine, "id">[]>([
    { accountId: accounts[0]?.id || "", accountCode: accounts[0]?.code || "", accountName: accounts[0]?.nameAr || "", debit: 1000, credit: 0, description: "" },
    { accountId: accounts[1]?.id || "", accountCode: accounts[1]?.code || "", accountName: accounts[1]?.nameAr || "", debit: 0, credit: 1000, description: "" },
  ]);

  // Main Ledger Account Options (Requirement 6 & 7)
  const accountOptions = useMemo<SearchableOption[]>(() => {
    return accounts.map(a => ({
      value: a.id,
      label: isAr ? a.nameAr : a.nameEn,
      code: a.code,
      subtitle: `${isAr ? "طبيعة الحساب: " : "Nature: "}${a.nature === "debit" ? (isAr ? "مدين" : "Debit") : (isAr ? "دائن" : "Credit")}`,
      badge: isAr ? (a.nature === "debit" ? "مدين" : "دائن") : a.nature,
      badgeColor: a.nature === "debit" ? "bg-[var(--positive-subtle)] text-[var(--positive)]" : "bg-[var(--brand-subtle)] text-[var(--brand)]"
    }));
  }, [accounts, isAr]);

  // Dynamic Subaccount Options based on Main Account (Requirement 7)
  const getSubaccountOptionsForLine = (accountId: string): SearchableOption[] => {
    if (!accountId) return [];
    const acc = accounts.find(a => a.id === accountId);
    if (!acc) return [];

    const code = acc.code || "";
    const name = acc.nameAr || "";

    // 1. Customers / Debtors (Accounts Receivable)
    if (code.startsWith("1102") || name.includes("عملاء") || name.includes("مدينون")) {
      return (customers || []).map(c => ({
        value: `cust_${c.id}`,
        label: isAr ? c.nameAr : (c.nameEn || c.nameAr),
        code: c.code || "CUST",
        subtitle: isAr ? `حساب عميل فرعي (${c.mobile || c.taxNumber || ""})` : "Customer Subsidiary Ledger",
        badge: isAr ? "عميل" : "Customer",
        badgeColor: "bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)]",
      }));
    }

    // 2. Suppliers / Creditors (Accounts Payable)
    if (code.startsWith("2101") || name.includes("مورد") || name.includes("دائنون")) {
      return (suppliers || []).map(s => ({
        value: `supp_${s.id}`,
        label: isAr ? s.nameAr : (s.nameEn || s.nameAr),
        code: s.code || "SUPP",
        subtitle: isAr ? `حساب مورد فرعي (${s.mobile || ""})` : "Supplier Subsidiary Ledger",
        badge: isAr ? "مورد" : "Supplier",
        badgeColor: "bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)]",
      }));
    }

    // 3. Cash / Treasuries
    if (code === "1101001" || name.includes("خزينة") || name.includes("صندوق")) {
      return (treasuryAccounts || [])
        .filter(t => t.type === "cash_box")
        .map(t => ({
          value: `cash_${t.id}`,
          label: t.nameAr,
          code: t.code,
          subtitle: isAr ? "خزينة نقدية فرعية" : "Cashbox Treasury",
          badge: isAr ? "خزينة" : "Cashbox",
          badgeColor: "bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]",
        }));
    }

    // 4. Banks
    if (code === "1101002" || name.includes("بنك") || name.includes("بنوك")) {
      return (treasuryAccounts || [])
        .filter(t => t.type === "bank_account")
        .map(t => ({
          value: `bank_${t.id}`,
          label: t.nameAr,
          code: t.code,
          subtitle: isAr ? "حساب بنكي فرعي" : "Bank Account",
          badge: isAr ? "بنك" : "Bank",
          badgeColor: "bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)]",
        }));
    }

    // 5. Fixed Assets
    if (code.startsWith("12") || name.includes("أصول") || name.includes("أصل")) {
      return (fixedAssets || []).map(fa => ({
        value: `fa_${fa.id}`,
        label: fa.name,
        code: fa.code,
        subtitle: isAr ? `أصل ثابت فرعي` : "Fixed Asset",
        badge: isAr ? "أصل" : "Asset",
        badgeColor: "bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]",
      }));
    }

    // 6. Child Accounts in Chart of Accounts
    const childAccounts = accounts.filter(a => a.parentId === acc.id);
    if (childAccounts.length > 0) {
      return childAccounts.map(ca => ({
        value: `child_${ca.id}`,
        label: isAr ? ca.nameAr : ca.nameEn,
        code: ca.code,
        subtitle: isAr ? "حساب فرعي من دليل الحسابات" : "Child Account",
        badge: isAr ? "فرعي" : "Sub",
        badgeColor: "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-strong)]",
      }));
    }

    // 7. Cost Centers for Revenue & Expenses
    if (code.startsWith("3") || code.startsWith("4") || name.includes("مصروف") || name.includes("إيراد")) {
      return (costCenters || []).map(cc => ({
        value: `cc_${cc.id}`,
        label: isAr ? cc.nameAr : (cc.nameEn || cc.nameAr),
        code: cc.code,
        subtitle: isAr ? "مركز تكلفة تحليلي" : "Cost Center",
        badge: isAr ? "مركز تكلفة" : "CC",
        badgeColor: "bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)]",
      }));
    }

    return [];
  };

  const handleAddLine = () => {
    const acc = accounts[0];
    setLines(prev => [
      ...prev,
      { accountId: acc?.id || "", accountCode: acc?.code || "", accountName: acc?.nameAr || "", debit: 0, credit: 0, description: "" }
    ]);
  };

  const handleUpdateLine = (index: number, field: string, value: any) => {
    setLines(prev => {
      const updated = [...prev];
      const current = { ...updated[index] };

      if (field === "accountId") {
        const acc = accounts.find(a => a.id === value);
        if (acc) {
          current.accountId = acc.id;
          current.accountCode = acc.code;
          current.accountName = isAr ? acc.nameAr : acc.nameEn;
          // Clear previous incompatible subaccount on main account change (Requirement 7)
          current.subaccountId = undefined;
          current.subaccountName = undefined;
          current.subaccountType = undefined;
          current.costCenterId = undefined;
        }
      } else if (field === "subaccountId") {
        if (!value) {
          current.subaccountId = undefined;
          current.subaccountName = undefined;
          current.subaccountType = undefined;
          current.costCenterId = undefined;
        } else {
          current.subaccountId = value;
          const subOptions = getSubaccountOptionsForLine(current.accountId);
          const selectedSub = subOptions.find(o => o.value === value);
          if (selectedSub) {
            current.subaccountName = selectedSub.label;
            current.subaccountType = selectedSub.badge;
            if (value.startsWith("cc_")) {
              current.costCenterId = value.replace("cc_", "");
            }
            // Auto append subaccount label to line description if empty or concise
            if (!current.description || !current.description.includes(selectedSub.label)) {
              current.description = current.description
                ? `${current.description} [${selectedSub.label}]`
                : selectedSub.label;
            }
          }
        }
      } else if (field === "debit") {
        current.debit = Math.max(0, parseFloat(value) || 0);
        if (current.debit > 0) current.credit = 0;
      } else if (field === "credit") {
        current.credit = Math.max(0, parseFloat(value) || 0);
        if (current.credit > 0) current.debit = 0;
      } else if (field === "description") {
        current.description = value;
      }

      updated[index] = current;
      return updated;
    });
  };

  const handleRemoveLine = (index: number) => {
    setLines(prev => prev.filter((_, i) => i !== index));
  };

  const totalDebit = lines.reduce((sum, l) => sum + l.debit, 0);
  const totalCredit = lines.reduce((sum, l) => sum + l.credit, 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01 && totalDebit > 0;

  const handleCreateJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!isBalanced) {
      setFormError(isAr ? "القيد المحاسبي غير متزن (المدين لا يساوي الدائن)" : "Journal entry is not balanced");
      return;
    }
    if (!description) {
      setFormError(isAr ? "يرجى كتابة شرح القيد المحاسبي" : "Please enter entry description");
      return;
    }

    setIsSubmitting(true);
    try {
      const entryNumber = "JV-" + new Date().getFullYear() + "-" + (journalEntries.length + 1).toString().padStart(4, "0");

      await addJournalEntry({
        organizationId: organization.id,
        branchId: activeBranchId,
        entryNumber,
        date,
        referenceType: "manual_entry",
        description,
        lines: lines.map(l => ({ ...l, id: generateId() })),
        totalDebit,
        totalCredit,
        isBalanced: true,
        status: "posted",
        createdBy: currentUser.name,
      });

      setIsAddModalOpen(false);
      setDescription("");
    } catch (err: any) {
      console.error("Failed to add journal entry:", err);
      const errMsg = err?.message || (isAr ? "فشل حفظ القيد اليومي" : "Failed to post journal entry");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingData) {
    return <TableSkeleton rows={5} columns={6} summaryCards={0} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <FileText className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "دفتر القيود اليومية المحاسبية (Journal Entries)" : "General Journal Entries"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr ? "سجل القيود التلقائية الصادرة عن المبيعات والمشتريات والرواتب بالإضافة للقيود اليدوية والتسويات" : "Automated & manual double-entry journal logs"}
          </p>
        </div>

        <button
          onClick={() => setIsAddModalOpen(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>{isAr ? "تسجيل قيد يومية يدوي" : "Add Manual Journal"}</span>
        </button>
      </div>

      {/* Entries List */}
      <div className="space-y-4">
        {journalEntries.map(entry => (
          <div key={entry.id} className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 space-y-3">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span
                    className="font-mono font-bold text-[var(--positive)] text-xs bg-[var(--positive-subtle)] px-2.5 py-1 rounded-[var(--radius-sm)] border border-[var(--border-strong)]"
                    title={isAr ? "رقم القيد الشهري (الشهر/المسلسل)" : "Monthly Journal Number (Month/Seq)"}
                  >
                    {isAr ? "قيد " : "JV "} {monthlyNumbers[entry.id] || "-"}
                  </span>
                  <span
                    className="font-mono font-bold text-[var(--text-secondary)] text-xs bg-[var(--bg-subtle)] px-2 py-1 rounded-[var(--radius-sm)] border border-[var(--border)]"
                    title={isAr ? "الرقم الدفتري المرجعي" : "System Entry Number"}
                  >
                    {entry.entryNumber}
                  </span>
                </div>
                <span className="text-xs text-[var(--text-secondary)]">{formatDate(entry.date, locale)}</span>
                <span className="text-xs font-semibold text-[var(--text-primary)]">{entry.description}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setSelectedPrintEntry(entry);
                    setIsPrintModalOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-colors cursor-pointer"
                  title={isAr ? "طباعة سند القيد المحاسبي" : "Print Journal Voucher"}
                >
                  <Printer className="w-3.5 h-3.5 text-[var(--positive)]" />
                  <span>{isAr ? "طباعة سند القيد" : "Print Voucher"}</span>
                </button>
                <span className="px-2.5 py-1 bg-[var(--positive-subtle)] text-[var(--positive)] rounded-[var(--radius-sm)] text-[10px] font-bold border border-[var(--border-strong)] flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{isAr ? "قيد مرحل ومتزن" : "Posted & Balanced"}</span>
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right border-collapse">
                <thead>
                  <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-semibold">
                    <th className="p-2 rounded-r-lg font-mono w-28">{isAr ? "كود الحساب" : "Code"}</th>
                    <th className="p-2">{isAr ? "اسم الحساب الدفتري" : "Account Name"}</th>
                    <th className="p-2">{isAr ? "البيان / الشرح" : "Note"}</th>
                    <th className="p-2 text-center font-mono w-32 text-[var(--positive)]">{isAr ? "مدين (Debit)" : "Debit"}</th>
                    <th className="p-2 rounded-l-lg text-center font-mono w-32 text-[var(--brand)]">{isAr ? "دائن (Credit)" : "Credit"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] font-mono">
                  {entry.lines.map((line, idx) => (
                    <tr key={idx} className="hover:bg-[var(--bg-subtle)]">
                      <td className="p-2 text-[var(--text-secondary)] font-bold">{line.accountCode}</td>
                      <td className="p-2 text-[var(--text-primary)] font-sans font-semibold">{line.accountName}</td>
                      <td className="p-2 text-[var(--text-secondary)] font-sans text-[11px]">{line.description || "---"}</td>
                      <td className="p-2 text-center font-bold text-[var(--positive)]">
                        {line.debit > 0 ? formatCurrency(line.debit, organization.currency, locale) : "-"}
                      </td>
                      <td className="p-2 text-center font-bold text-[var(--brand)]">
                        {line.credit > 0 ? formatCurrency(line.credit, organization.currency, locale) : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Audit Trail Stamp (Item 6) */}
            {entry.description?.includes("[تم التعديل") && (
              <div className="p-2.5 bg-[var(--warning-subtle)] border border-[var(--warning)] rounded-[var(--radius-sm)] text-[var(--warning)] text-[11px] font-sans flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-[var(--warning)] flex-shrink-0" />
                  <span className="font-semibold">{entry.description.slice(entry.description.indexOf("[تم التعديل"))}</span>
                </div>
                <span className="text-[10px] text-[var(--warning)]/80 bg-[var(--warning-subtle)] px-2 py-0.5 rounded-md border border-[var(--warning)]">
                  {isAr ? "أثر محاسبي معدل" : "Modified Audit Trail"}
                </span>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Add Entry Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmitting && setIsAddModalOpen(false)}
        title={isAr ? "تسجيل قيد يومية محاسبي جديد" : "New Journal Entry"}
        maxWidth="7xl"
      >
        <form onSubmit={handleCreateJournal} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
            <div className="sm:col-span-3">
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "تاريخ القيد *" : "Date *"}</label>
              <DateInput
                required
                value={date}
                onChange={setDate}
              />
            </div>
            <div className="sm:col-span-9">
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "شرح / بيان القيد العام *" : "General Description *"}</label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={isAr ? "إثبات مصروفات نثرية / تسوية جردية / قيد يومية..." : "Reason for entry..."}
                className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2.5 text-[var(--text-primary)] text-sm"
              />
            </div>
          </div>

          {/* Lines Table - Report 18 Item 9: Wide Account, Subaccount & Description columns */}
          <div className="border border-[var(--border)] rounded-[var(--radius-md)] overflow-visible">
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold">
                  <th className="p-3 w-[25%] min-w-[230px]">{isAr ? "الحساب الرئيسي (Main Account)" : "Main Ledger Account"}</th>
                  <th className="p-3 w-[28%] min-w-[260px]">{isAr ? "الحساب التحليلي / الفرعي (Subaccount)" : "Subaccount"}</th>
                  <th className="p-3 w-[27%] min-w-[240px]">{isAr ? "البيان الفرعي (Line Description)" : "Line Note"}</th>
                  <th className="p-3 text-center w-28 text-[var(--positive)]">{isAr ? "مدين" : "Debit"}</th>
                  <th className="p-3 text-center w-28 text-[var(--brand)]">{isAr ? "دائن" : "Credit"}</th>
                  <th className="p-3 text-center w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] bg-[var(--bg-subtle)]">
                {lines.map((line, idx) => {
                  const subOptions = getSubaccountOptionsForLine(line.accountId);
                  return (
                    <tr key={idx} className="align-top">
                      <td className="p-2.5 min-w-[230px]">
                        <SearchableSelect
                          options={accountOptions}
                          value={line.accountId}
                          onChange={(val) => handleUpdateLine(idx, "accountId", val)}
                          placeholder={isAr ? "-- اختر الحساب الرئيسي --" : "-- Select Main Account --"}
                          searchPlaceholder={isAr ? "ابحث بالكود أو الاسم..." : "Search code or name..."}
                          isAr={isAr}
                          clearable={false}
                        />
                      </td>
                      <td className="p-2.5 min-w-[260px]">
                        <SearchableSelect
                          options={subOptions}
                          value={line.subaccountId || ""}
                          onChange={(val) => handleUpdateLine(idx, "subaccountId", val)}
                          placeholder={
                            subOptions.length > 0
                              ? (isAr ? "-- اختر الحساب الفرعي --" : "-- Select Subaccount --")
                              : (isAr ? "لا يتطلب حساباً فرعياً" : "No subaccount")
                          }
                          searchPlaceholder={isAr ? "ابحث بالاسم أو الكود..." : "Search subaccount..."}
                          disabled={subOptions.length === 0}
                          isAr={isAr}
                          clearable={true}
                        />
                      </td>
                      <td className="p-2.5 min-w-[240px]">
                        <input
                          type="text"
                          value={line.description}
                          onChange={(e) => handleUpdateLine(idx, "description", e.target.value)}
                          placeholder={isAr ? "اكتب البيان التفصيلي للطرف..." : "Line description..."}
                          className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] text-xs h-[42px]"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={line.debit}
                          onChange={(e) => handleUpdateLine(idx, "debit", e.target.value)}
                          className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-sm)] px-2.5 py-2 text-center text-[var(--positive)] font-mono font-bold h-[42px]"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={line.credit}
                          onChange={(e) => handleUpdateLine(idx, "credit", e.target.value)}
                          className="w-full bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-sm)] px-2.5 py-2 text-center text-[var(--brand)] font-mono font-bold h-[42px]"
                        />
                      </td>
                      <td className="p-2.5 text-center pt-4">
                        {lines.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveLine(idx)}
                            className="p-1 text-[var(--text-secondary)] hover:text-[var(--negative)] transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="p-2 bg-[var(--bg-subtle)] flex justify-start">
              <button
                type="button"
                onClick={handleAddLine}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--positive)] font-bold rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? "إضافة طرف للقيد" : "Add Line"}</span>
              </button>
            </div>
          </div>

          {lines.some((l) => {
            const acc = accounts.find((a) => a.id === l.accountId);
            const c = String(acc?.code || l.accountCode || "");
            return (c === "1103001" || c === "1103" || c === "1130") && (l.debit > 0 || l.credit > 0);
          }) && (
            <div className="px-3 py-2.5 rounded-[var(--radius-md)] bg-[var(--warning-subtle)] border border-[var(--border-strong)] text-[var(--warning)] text-xs font-medium">
              {isAr
                ? "تنبيه: لا يُسمح بعمل قيود يدوية مباشرة على حساب مراقبة المخزون (1103001) بدون ربطها بالأصناف. استخدم شاشة المخزون أو التسويات الجردية لضمان مطابقة الأستاذ العام."
                : "Warning: Manual journal entries directly hitting Inventory control account (1103001) without item links are blocked."}
            </div>
          )}

          {/* Balance Validator Box */}
          <div className="bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Scale className={"w-5 h-5 " + (isBalanced ? "text-[var(--positive)]" : "text-[var(--negative)]")} />
              <span className={"font-bold text-xs " + (isBalanced ? "text-[var(--positive)]" : "text-[var(--negative)]")}>
                {isBalanced
                  ? (isAr ? "✓ القيد متزن محاسبياً تماماً" : "✓ Perfectly Balanced")
                  : (isAr ? "⚠️ القيد غير متزن (الفرق: " + formatCurrency(Math.abs(totalDebit - totalCredit), organization.currency, locale) + ")" : "⚠️ Not Balanced")}
              </span>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono font-bold">
              <div>
                <span className="text-[var(--text-secondary)] ml-1">{isAr ? "إجمالي المدين:" : "Debit:"}</span>
                <span className="text-[var(--positive)]">{formatCurrency(totalDebit, organization.currency, locale)}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)] ml-1">{isAr ? "إجمالي الدائن:" : "Credit:"}</span>
                <span className="text-[var(--brand)]">{formatCurrency(totalCredit, organization.currency, locale)}</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsAddModalOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={!isBalanced || isSubmitting}
              className="flex items-center gap-2 px-6 py-2.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-50 disabled:cursor-not-allowed text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isAr ? "جاري الترحيل..." : "Posting..."}</span>
                </>
              ) : (
                <span>{isAr ? "ترحيل القيد لدفتر الأستاذ" : "Post Journal Entry"}</span>
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Journal Voucher Print Modal (Item 7) */}
      <JournalVoucherPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        entry={selectedPrintEntry}
      />
    </div>
  );
}
