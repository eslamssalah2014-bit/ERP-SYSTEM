"use client";

import React, { useState } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import VoucherPrintModal, { VoucherPrintData } from "@/components/ui/VoucherPrintModal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { DateRangePicker, DateInput } from "@/components/ui/primitives";
import {
  Wallet,
  Plus,
  ArrowDownLeft,
  MagnifyingGlass as Search,
  Funnel as Filter,
  Printer,
  PencilSimple as Edit2,
  Trash as Trash2,
  CheckCircle as CheckCircle2,
  Buildings as Building2,
  CalendarBlank as Calendar,
  FileText,
  User,
  Stack as Layers,
  ArrowRight,
  CircleNotch as Loader2,
} from "@phosphor-icons/react";
import Link from "next/link";
import { CashReceipt } from "@/types/erp";
import SearchableSelect, { SearchableOption } from "@/components/ui/SearchableSelect";
import {
  getSavedVoucherAllocationsByInvoice,
  getEffectiveMaxAllocationForInvoice,
  validateVoucherAllocationForm,
} from "@/lib/voucher-allocation-edit";

export default function CashReceiptsPage() {
  const {
    treasuryAccounts, cashReceipts, salesInvoices, customers, suppliers, accounts, costCenters,
    createCashReceipt, updateCashReceipt, deleteCashReceipt,
    organization, activeBranchId, currentUser, locale, hasPermission, isLoadingData
  } = useERP();

  const isAr = locale === "ar";
  const canManage = hasPermission(["super_admin", "tenant_admin", "accountant"]);

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedTreasuryFilter, setSelectedTreasuryFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Modal States
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingReceipt, setEditingReceipt] = useState<CashReceipt | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Account Lookup & Party Type States (Requirement 11)
  const [partyType, setPartyType] = useState<"customer" | "supplier" | "account">("customer");
  const [accTypeFilter, setAccTypeFilter] = useState<string>("all");
  const [accSearchQuery, setAccSearchQuery] = useState("");

  // Filtered Accounts from entire Chart of Accounts
  const filteredAccounts = React.useMemo(() => {
    return accounts.filter(acc => {
      const matchesType = accTypeFilter === "all" || acc.type === accTypeFilter;
      const q = accSearchQuery.toLowerCase().trim();
      const matchesQuery = !q ||
        (acc.code && acc.code.toLowerCase().includes(q)) ||
        (acc.nameAr && acc.nameAr.toLowerCase().includes(q)) ||
        (acc.nameEn && acc.nameEn.toLowerCase().includes(q));
      return matchesType && matchesQuery;
    });
  }, [accounts, accTypeFilter, accSearchQuery]);

  // Searchable Options for Treasury, Customers, Suppliers, Accounts, and Cost Centers (Requirement 6)
  const treasuryOptions = React.useMemo<SearchableOption[]>(() => {
    return treasuryAccounts.map(t => ({
      value: t.id,
      label: isAr ? t.nameAr : t.nameEn,
      code: t.code,
      subtitle: `${isAr ? "الرصيد: " : "Balance: "} ${formatCurrency(t.balance, organization.currency, locale)}`
    }));
  }, [treasuryAccounts, isAr, organization.currency, locale]);

  const customerOptions = React.useMemo<SearchableOption[]>(() => {
    return customers.map(c => ({
      value: c.id,
      label: isAr ? c.nameAr : c.nameEn,
      code: c.code,
      subtitle: `${isAr ? "رصيد: " : "Bal: "} ${formatCurrency(c.currentBalance, organization.currency, locale)}`
    }));
  }, [customers, isAr, organization.currency, locale]);

  const supplierOptions = React.useMemo<SearchableOption[]>(() => {
    return suppliers.map(s => ({
      value: s.id,
      label: isAr ? s.nameAr : s.nameEn,
      code: s.code
    }));
  }, [suppliers, isAr]);

  const accountSelectOptions = React.useMemo<SearchableOption[]>(() => {
    return filteredAccounts.map(a => ({
      value: a.id,
      label: isAr ? a.nameAr : a.nameEn,
      code: a.code,
      subtitle: a.type
    }));
  }, [filteredAccounts, isAr]);

  const costCenterOptions = React.useMemo<SearchableOption[]>(() => {
    return costCenters.map(cc => ({
      value: cc.id,
      label: isAr ? cc.nameAr : cc.nameEn,
      code: cc.code,
      subtitle: cc.costCenterType === "revenue" ? (isAr ? "إيرادي" : "Revenue") : (isAr ? "تكاليف" : "Expense")
    }));
  }, [costCenters, isAr]);

  // Print Modal
  const [printData, setPrintData] = useState<VoucherPrintData | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    receiptNumber: "",
    date: new Date().toISOString().split("T")[0],
    treasuryAccountId: "",
    amount: 0,
    currency: organization.currency || "EGP",
    receivedFrom: "",
    customerId: "",
    creditAccountId: "",
    costCenterId: "",
    notes: ""
  });
  const [allocations, setAllocations] = useState<Record<string, number>>({});

  const getNextSeqReceiptNumber = () => {
    const yr = new Date().getFullYear().toString();
    const pfx = `RCP-${yr}-`;
    let maxN = 0;
    for (const r of cashReceipts) {
      if (r.receiptNumber?.startsWith(pfx)) {
        const v = parseInt(r.receiptNumber.slice(pfx.length), 10);
        if (!isNaN(v) && v > maxN) maxN = v;
      }
    }
    return `${pfx}${String(maxN + 1).padStart(4, "0")}`;
  };

  const savedVoucherAllocsByInv = React.useMemo(
    () => getSavedVoucherAllocationsByInvoice(editingReceipt?.invoiceAllocations),
    [editingReceipt]
  );

  const openCustomerInvoices = React.useMemo(() => {
    if (!formData.customerId) return [];
    return salesInvoices.filter(
      (inv) =>
        inv.customerId === formData.customerId &&
        inv.invoiceType !== "quotation" &&
        getEffectiveMaxAllocationForInvoice(inv.dueAmount, savedVoucherAllocsByInv[inv.id] || 0) > 0.01
    );
  }, [salesInvoices, formData.customerId, savedVoucherAllocsByInv]);

  const handleOpenCreateModal = () => {
    setEditingReceipt(null);
    setFormError(null);
    setAccSearchQuery("");
    setAccTypeFilter("all");
    setPartyType("customer");
    setAllocations({});
    const defaultTreasury = treasuryAccounts.find(t => t.isDefault || t.code === "SAFE-MAIN" || t.type === "cash_box")?.id || treasuryAccounts[0]?.id || "";
    const defaultCreditAcc = accounts.find(a => a.code === "1102001" || a.code === "1120")?.id || accounts[0]?.id || "";
    setFormData({
      receiptNumber: "",
      date: new Date().toISOString().split("T")[0],
      treasuryAccountId: defaultTreasury,
      amount: 0,
      currency: organization.currency || "EGP",
      receivedFrom: "",
      customerId: "",
      creditAccountId: defaultCreditAcc,
      costCenterId: "",
      notes: ""
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (rcp: CashReceipt) => {
    setEditingReceipt(rcp);
    setFormError(null);
    const map: Record<string, number> = {};
    (rcp.invoiceAllocations || []).forEach((a) => {
      if (a.invoiceId && a.amount > 0) map[a.invoiceId] = a.amount;
    });
    setAllocations(map);
    setFormData({
      receiptNumber: rcp.receiptNumber,
      date: rcp.date,
      treasuryAccountId: rcp.treasuryAccountId,
      amount: rcp.amount,
      currency: rcp.currency || organization.currency || "EGP",
      receivedFrom: rcp.receivedFrom,
      customerId: rcp.customerId || "",
      creditAccountId: rcp.creditAccountId || "",
      costCenterId: rcp.costCenterId || "",
      notes: rcp.notes || ""
    });
    setIsModalOpen(true);
  };

  const handlePrint = (rcp: CashReceipt) => {
    const tr = treasuryAccounts.find(t => t.id === rcp.treasuryAccountId);
    const acc = accounts.find(a => a.id === rcp.creditAccountId);
    const cc = costCenters.find(c => c.id === rcp.costCenterId);

    const linkedInvoices = (rcp.invoiceAllocations || [])
      .filter((a) => Number(a.amount) > 0)
      .map((a) => {
        const matchedInv = salesInvoices.find((inv) => inv.id === a.invoiceId);
        return {
          invoiceNumber: (a as any).invoiceNumber || matchedInv?.invoiceNumber || a.invoiceId.slice(0, 8),
          amount: Number(a.amount) || 0,
        };
      });

    setPrintData({
      voucherType: "cash_receipt",
      voucherNumber: rcp.receiptNumber,
      date: rcp.date,
      amount: rcp.amount,
      currency: rcp.currency || organization.currency,
      partyName: rcp.receivedFrom,
      treasuryOrBankName: isAr ? tr?.nameAr : tr?.nameEn,
      accountName: isAr ? acc?.nameAr : acc?.nameEn,
      costCenterName: isAr ? cc?.nameAr : cc?.nameEn,
      notes: (rcp.notes || "").replace(/\[ALLOC:\[[^\]]*\]\]/g, "").trim(),
      linkedInvoices,
    });
    setIsPrintModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const invoiceAllocations = Object.entries(allocations)
      .filter(([, amt]) => Number(amt) > 0)
      .map(([invoiceId, amt]) => ({ invoiceId, amount: Math.round(Number(amt) * 100) / 100 }));

    const invoicesById = new Map(salesInvoices.map((inv) => [inv.id, inv]));
    const allocValidation = validateVoucherAllocationForm({
      isAr,
      voucherAmount: Number(formData.amount) || 0,
      allocations: invoiceAllocations,
      invoicesById,
      savedVoucherAllocsByInvoice: savedVoucherAllocsByInv,
    });
    if (!allocValidation.valid) {
      setFormError(allocValidation.errorMessage);
      return;
    }
    if (!formData.treasuryAccountId) {
      setFormError(isAr ? "يرجى اختيار الخزينة المستلمة" : "Please select a treasury account");
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingReceipt) {
        await updateCashReceipt(editingReceipt.id, {
          receiptNumber: formData.receiptNumber,
          date: formData.date,
          treasuryAccountId: formData.treasuryAccountId,
          amount: formData.amount,
          currency: formData.currency,
          receivedFrom: formData.receivedFrom || (customers.find(c => c.id === formData.customerId)?.nameAr || (isAr ? "عميل" : "Customer")),
          customerId: formData.customerId || undefined,
          creditAccountId: formData.creditAccountId || undefined,
          costCenterId: formData.costCenterId || undefined,
          notes: formData.notes,
          invoiceAllocations,
        });
      } else {
        const saved = await createCashReceipt({
          organizationId: organization.id,
          branchId: activeBranchId,
          receiptNumber: formData.receiptNumber,
          date: formData.date,
          treasuryAccountId: formData.treasuryAccountId,
          amount: formData.amount,
          currency: formData.currency,
          receivedFrom: formData.receivedFrom || (customers.find(c => c.id === formData.customerId)?.nameAr || (isAr ? "عميل" : "Customer")),
          customerId: formData.customerId || undefined,
          creditAccountId: formData.creditAccountId,
          costCenterId: formData.costCenterId || undefined,
          notes: formData.notes,
          invoiceAllocations,
          createdBy: currentUser.name
        });

        // Prompt print
        handlePrint(saved);
      }
      setIsModalOpen(false);
    } catch (err: any) {
      console.error("Failed to save cash receipt:", err);
      setFormError(err.message || (isAr ? "فشل حفظ سند القبض" : "Failed to save cash receipt"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(isAr ? "هل أنت متأكد من حذف سند القبض؟" : "Are you sure you want to delete this receipt?")) return;
    try {
      await deleteCashReceipt(id);
    } catch (err: any) {
      console.error(err);
    }
  };

  // Filtered List
  const filteredReceipts = cashReceipts.filter(r => {
    const matchesSearch =
      r.receiptNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.receivedFrom.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (r.notes && r.notes.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesTreasury = selectedTreasuryFilter === "all" || r.treasuryAccountId === selectedTreasuryFilter;
    const matchesStart = !startDate || r.date >= startDate;
    const matchesEnd = !endDate || r.date <= endDate;

    return matchesSearch && matchesTreasury && matchesStart && matchesEnd;
  });

  const totalReceiptsAmount = filteredReceipts.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[var(--bg-surface)] p-5 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-[var(--positive-subtle)] text-[var(--positive)] rounded-[var(--radius-sm)] border border-[var(--border-strong)]">
            <ArrowDownLeft className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[var(--text-primary)] tracking-tight">
              {isAr ? "سندات القبض النقدي" : "Cash Receipt Vouchers"}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {isAr ? "تسجيل وقيد المقبوضات النقدية مع التوجيه المحاسبي ومراكز التكلفة والطباعة" : "Record and post cash inflows with automatic GL journaling and cost center allocation"}
            </p>
          </div>
        </div>

        {canManage && (
          <button
            onClick={handleOpenCreateModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] rounded-[var(--radius-sm)] text-sm font-medium transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? "إنشاء سند قبض جديد" : "New Cash Receipt"}</span>
          </button>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)] flex items-center justify-between">
          <div>
            <span className="text-xs text-[var(--text-secondary)] block">{isAr ? "إجمالي المقبوضات المعروضة" : "Total Receipts Amount"}</span>
            <div className="text-xl font-bold font-mono text-[var(--positive)] mt-1">
              {formatCurrency(totalReceiptsAmount, organization.currency, locale)}
            </div>
          </div>
          <div className="p-2.5 bg-[var(--positive-subtle)] text-[var(--positive)] rounded-lg">
            <ArrowDownLeft className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)] flex items-center justify-between">
          <div>
            <span className="text-xs text-[var(--text-secondary)] block">{isAr ? "عدد السندات المسجلة" : "Vouchers Count"}</span>
            <div className="text-xl font-bold font-mono text-[var(--text-primary)] mt-1">
              {filteredReceipts.length}
            </div>
          </div>
          <div className="p-2.5 bg-[var(--bg-subtle)] text-[var(--text-secondary)] rounded-lg">
            <FileText className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)] flex items-center justify-between">
          <div>
            <span className="text-xs text-[var(--text-secondary)] block">{isAr ? "الخزائن النشطة" : "Active Treasuries"}</span>
            <div className="text-xl font-bold font-mono text-[var(--text-primary)] mt-1">
              {treasuryAccounts.length}
            </div>
          </div>
          <div className="p-2.5 bg-[var(--brand-subtle)] text-[var(--brand)] rounded-lg">
            <Wallet className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)] flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 absolute right-3 top-3 text-[var(--text-secondary)]" />
          <input
            type="text"
            placeholder={isAr ? "بحث برقم السند، المستلم منه، أو البيان..." : "Search by voucher #, payer, notes..."}
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg pr-9 pl-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>

        <select
          value={selectedTreasuryFilter}
          onChange={e => setSelectedTreasuryFilter(e.target.value)}
          className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
        >
          <option value="all">{isAr ? "جميع الخزائن" : "All Treasuries"}</option>
          {treasuryAccounts.map(t => (
            <option key={t.id} value={t.id}>
              {isAr ? t.nameAr : t.nameEn}
            </option>
          ))}
        </select>

        <DateRangePicker
          from={startDate}
          to={endDate}
          onChange={({ from, to }) => {
            setStartDate(from);
            setEndDate(to);
          }}
          isAr={isAr}
        />

        {(searchTerm || selectedTreasuryFilter !== "all" || startDate || endDate) && (
          <button
            onClick={() => {
              setSearchTerm("");
              setSelectedTreasuryFilter("all");
              setStartDate("");
              setEndDate("");
            }}
            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2 py-1 bg-[var(--bg-subtle)] rounded-lg"
          >
            {isAr ? "إعادة ضبط" : "Reset"}
          </button>
        )}
      </div>

      {/* Receipts Table */}
      <div className="bg-[var(--bg-surface)] rounded-[var(--radius-md)] border border-[var(--border)] overflow-hidden">
        {isLoadingData ? (
          <div className="p-6">
            <TableSkeleton rows={5} columns={7} />
          </div>
        ) : filteredReceipts.length === 0 ? (
          <div className="p-12 text-center text-[var(--text-secondary)] space-y-3">
            <ArrowDownLeft className="w-10 h-10 mx-auto text-[var(--text-secondary)]" />
            <p className="text-sm font-medium">
              {isAr ? "لا توجد سندات قبض مسجلة مطابقة للبحث" : "No cash receipt vouchers found"}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)] font-semibold">
                <tr>
                  <th className="p-3.5">{isAr ? "رقم السند" : "Voucher #"}</th>
                  <th className="p-3.5">{isAr ? "التاريخ" : "Date"}</th>
                  <th className="p-3.5">{isAr ? "المستلم منه" : "Received From"}</th>
                  <th className="p-3.5">{isAr ? "الخزينة" : "Treasury"}</th>
                  <th className="p-3.5">{isAr ? "الحساب المقابل" : "Credit Account"}</th>
                  <th className="p-3.5">{isAr ? "مركز التكلفة" : "Cost Center"}</th>
                  <th className="p-3.5 text-left">{isAr ? "المبلغ" : "Amount"}</th>
                  <th className="p-3.5 text-center">{isAr ? "الإجراءات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredReceipts.map(rcp => {
                  const tr = treasuryAccounts.find(t => t.id === rcp.treasuryAccountId);
                  const acc = accounts.find(a => a.id === rcp.creditAccountId);
                  const cc = costCenters.find(c => c.id === rcp.costCenterId);

                  return (
                    <tr key={rcp.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="p-3.5 font-mono font-bold text-[var(--text-primary)]">
                        {rcp.receiptNumber}
                      </td>
                      <td className="p-3.5 text-[var(--text-primary)]">
                        {formatDate(rcp.date, locale)}
                      </td>
                      <td className="p-3.5 font-medium text-[var(--text-primary)]">
                        {rcp.receivedFrom}
                      </td>
                      <td className="p-3.5 text-[var(--text-primary)]">
                        <span className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)]">
                          {isAr ? tr?.nameAr : tr?.nameEn || "---"}
                        </span>
                      </td>
                      <td className="p-3.5 text-[var(--text-primary)]">
                        {isAr ? acc?.nameAr : acc?.nameEn || (isAr ? "حساب العملاء (1102001)" : "AR Account")}
                      </td>
                      <td className="p-3.5">
                        {cc ? (
                          <span className="px-2 py-0.5 rounded bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)] text-[11px]">
                            {isAr ? cc.nameAr : cc.nameEn}
                          </span>
                        ) : (
                          <span className="text-[var(--text-secondary)]">---</span>
                        )}
                      </td>
                      <td className="p-3.5 text-left font-mono font-bold text-[var(--positive)] text-sm">
                        {formatCurrency(rcp.amount, rcp.currency || organization.currency, locale)}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handlePrint(rcp)}
                            title={isAr ? "طباعة السند" : "Print Voucher"}
                            className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--positive)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {canManage && (
                            <>
                              <button
                                onClick={() => handleOpenEditModal(rcp)}
                                title={isAr ? "تعديل السند" : "Edit Voucher"}
                                className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--brand)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDelete(rcp.id)}
                                title={isAr ? "حذف السند" : "Delete Voucher"}
                                className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--negative)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingReceipt ? (isAr ? "تعديل سند قبض" : "Edit Cash Receipt") : (isAr ? "إنشاء سند قبض نقدي جديد" : "New Cash Receipt Voucher")}
        unsaved={Boolean(formData.amount > 0 || formData.receivedFrom)}
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] text-[var(--negative)] rounded-lg">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[var(--text-secondary)] mb-1">{isAr ? "رقم السند:" : "Voucher #:"}</label>
              <input
                type="text"
                value={formData.receiptNumber}
                onChange={e => setFormData({ ...formData, receiptNumber: e.target.value })}
                placeholder={isAr ? "تلقائي عند الحفظ" : "Auto on save"}
                readOnly={!editingReceipt}
                required={Boolean(editingReceipt)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] mb-1">{isAr ? "التاريخ:" : "Date:"}</label>
              <DateInput
                value={formData.date}
                onChange={(val) => setFormData({ ...formData, date: val })}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[var(--text-secondary)] mb-1">{isAr ? "الخزينة المستلمة:" : "Target Treasury:"}</label>
              <SearchableSelect
                options={treasuryOptions}
                value={formData.treasuryAccountId}
                onChange={val => setFormData({ ...formData, treasuryAccountId: val })}
                placeholder={isAr ? "-- اختر الخزينة --" : "-- Select Treasury --"}
                searchPlaceholder={isAr ? "بحث في الخزائن..." : "Search treasuries..."}
                isAr={isAr}
                required
                clearable={false}
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] mb-1">{isAr ? "المبلغ المقبوض:" : "Amount:"}</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={formData.amount || ""}
                onChange={e => setFormData({ ...formData, amount: parseFloat(e.target.value) || 0 })}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-[var(--text-primary)] font-mono font-bold text-sm focus:outline-none focus:border-[var(--brand)]"
                placeholder="0.00"
                required
              />
            </div>
          </div>

          {/* Requirement 11: Party & Account Type Selector */}
          <div className="bg-[var(--bg-subtle)] p-3 rounded-[var(--radius-sm)] border border-[var(--border)] space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-[var(--text-primary)] font-semibold">{isAr ? "نوع الطرف المسدد / الحساب الدائن:" : "Payer Type / Account:"}</label>
              <div className="flex rounded-lg bg-[var(--bg-surface)] p-0.5 border border-[var(--border)] text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setPartyType("customer");
                    const arAcc = accounts.find(a => a.code === "1102001" || a.code === "1120")?.id || accounts[0]?.id || "";
                    setFormData(prev => ({ ...prev, creditAccountId: arAcc }));
                  }}
                  className={`px-2.5 py-1 rounded-md transition-all font-medium ${partyType === "customer" ? "bg-[var(--brand)] text-[var(--brand-on)] shadow" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
                >
                  {isAr ? "عميل" : "Customer"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPartyType("supplier");
                    const apAcc = accounts.find(a => a.code === "2101001" || a.code === "2110")?.id || accounts[0]?.id || "";
                    setFormData(prev => ({ ...prev, customerId: "", creditAccountId: apAcc }));
                  }}
                  className={`px-2.5 py-1 rounded-md transition-all font-medium ${partyType === "supplier" ? "bg-[var(--brand)] text-[var(--brand-on)] shadow" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
                >
                  {isAr ? "مورد (مستردات)" : "Supplier"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPartyType("account");
                    setFormData(prev => ({ ...prev, customerId: "" }));
                  }}
                  className={`px-2.5 py-1 rounded-md transition-all font-medium ${partyType === "account" ? "bg-[var(--brand)] text-[var(--brand-on)] shadow" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
                >
                  {isAr ? "شجرة الحسابات العامة" : "All COA"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {partyType === "customer" && (
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">{isAr ? "اختيار العميل من الدليل:" : "Select Customer:"}</label>
                  <SearchableSelect
                    options={customerOptions}
                    value={formData.customerId}
                    onChange={val => {
                      const c = customers.find(item => item.id === val);
                      setFormData({
                        ...formData,
                        customerId: val,
                        receivedFrom: c ? (isAr ? c.nameAr : c.nameEn) : formData.receivedFrom
                      });
                    }}
                    placeholder={isAr ? "-- اختيار عميل --" : "-- Select Customer --"}
                    searchPlaceholder={isAr ? "بحث بكود أو اسم العميل..." : "Search customers..."}
                    isAr={isAr}
                    clearable
                  />
                </div>
              )}

              {partyType === "supplier" && (
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">{isAr ? "اختيار المورد (مستردات نقدية):" : "Select Supplier:"}</label>
                  <SearchableSelect
                    options={supplierOptions}
                    value={formData.customerId}
                    onChange={val => {
                      const s = suppliers.find(item => item.id === val);
                      setFormData({
                        ...formData,
                        customerId: "",
                        receivedFrom: s ? (isAr ? s.nameAr : s.nameEn) : formData.receivedFrom
                      });
                    }}
                    placeholder={isAr ? "-- اختيار مورد --" : "-- Select Supplier --"}
                    searchPlaceholder={isAr ? "بحث بكود أو اسم المورد..." : "Search suppliers..."}
                    isAr={isAr}
                    clearable
                  />
                </div>
              )}

              <div className={partyType === "account" ? "col-span-2" : ""}>
                <label className="block text-[var(--text-secondary)] mb-1">{isAr ? "المستلم منه (الاسم / الجهة المستلم منها):" : "Received From (Party Name):"}</label>
                <input
                  type="text"
                  value={formData.receivedFrom}
                  onChange={e => setFormData({ ...formData, receivedFrom: e.target.value })}
                  placeholder={isAr ? "اسم العميل أو الجهة المستلم منها النقدية..." : "Payer name..."}
                  className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-lg px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
                  required
                />
              </div>
            </div>

            {partyType === "customer" && openCustomerInvoices.length > 0 && (
              <div className="pt-2 border-t border-[var(--border)] space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                  {isAr ? "ربط بسداد فواتير مبيعات مفتوحة (اختياري):" : "Allocate to Open Sales Invoices (Optional):"}
                </div>
                <div className="max-h-32 overflow-y-auto space-y-1">
                  {openCustomerInvoices.map((inv) => {
                    const isChecked = Object.prototype.hasOwnProperty.call(allocations, inv.id);
                    const allocVal = allocations[inv.id] || 0;
                    const ownSavedAlloc = savedVoucherAllocsByInv[inv.id] || 0;
                    const effectiveMaxDue = getEffectiveMaxAllocationForInvoice(inv.dueAmount, ownSavedAlloc);
                    const exceedsMax = isChecked && allocVal > effectiveMaxDue + 0.005;
                    return (
                      <div key={inv.id} className="px-2 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border)] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2 cursor-pointer flex-1">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                setAllocations((prev) => {
                                  const updated = { ...prev };
                                  if (e.target.checked) {
                                    updated[inv.id] = effectiveMaxDue;
                                  } else {
                                    delete updated[inv.id];
                                  }
                                  const nextSum = Math.round(
                                    Object.values(updated).reduce((s, v) => s + (Number(v) || 0), 0) * 100
                                  ) / 100;
                                  setFormData((fd) => ({ ...fd, amount: nextSum > 0 ? nextSum : fd.amount }));
                                  return updated;
                                });
                              }}
                              className="accent-[var(--brand)]"
                            />
                            <span className="font-mono font-semibold text-[var(--text-primary)]">{inv.invoiceNumber}</span>
                            <span className="text-[var(--text-secondary)]">
                              ({isAr ? "متبقي:" : "Due:"} {formatCurrency(inv.dueAmount, organization.currency, locale)}
                              {ownSavedAlloc > 0
                                ? ` · ${isAr ? "حد السند:" : "Max:"} ${formatCurrency(effectiveMaxDue, organization.currency, locale)}`
                                : ""})
                            </span>
                          </label>
                          {isChecked && (
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={allocVal}
                              onChange={(e) => {
                                const rawVal = e.target.value === "" ? 0 : Math.max(0, Math.round((parseFloat(e.target.value) || 0) * 100) / 100);
                                setAllocations((prev) => {
                                  const updated = { ...prev, [inv.id]: rawVal };
                                  const nextSum = Math.round(
                                    Object.values(updated).reduce((s, v) => s + (Number(v) || 0), 0) * 100
                                  ) / 100;
                                  setFormData((fd) => ({ ...fd, amount: nextSum > 0 ? nextSum : fd.amount }));
                                  return updated;
                                });
                              }}
                              className={`w-24 bg-[var(--bg-subtle)] border rounded px-2 py-1 text-xs font-mono text-end ${exceedsMax ? "border-[var(--negative)] text-[var(--negative)]" : "border-[var(--border-strong)]"}`}
                            />
                          )}
                        </div>
                        {exceedsMax && (
                          <div className="text-[11px] font-semibold text-[var(--negative)]">
                            {isAr
                              ? `المبلغ المخصص (${allocVal.toFixed(2)}) يتجاوز الحد الأقصى المتاح للفاتورة (${effectiveMaxDue.toFixed(2)}).`
                              : `Allocated (${allocVal.toFixed(2)}) exceeds maximum due (${effectiveMaxDue.toFixed(2)}).`}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Full Chart of Accounts Selection with Search & Type Filter */}
          <div className="bg-[var(--bg-subtle)] p-3 rounded-[var(--radius-sm)] border border-[var(--border)] space-y-2">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
              <label className="text-[var(--text-primary)] font-semibold">{isAr ? "الحساب الدائن (المقابل في كامل دليل الحسابات):" : "Credit Account (Full COA):"}</label>

              {/* Account Type Tabs */}
              <div className="flex flex-wrap gap-1 text-[10px]">
                {[
                  { id: "all", name: isAr ? "الكل" : "All" },
                  { id: "assets", name: isAr ? "الأصول" : "Assets" },
                  { id: "liabilities", name: isAr ? "الخصوم" : "Liab" },
                  { id: "equity", name: isAr ? "الملكية" : "Equity" },
                  { id: "revenue", name: isAr ? "الإيرادات" : "Rev" },
                  { id: "expense", name: isAr ? "المصروفات" : "Exp" },
                ].map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAccTypeFilter(tab.id)}
                    className={`px-2 py-0.5 rounded transition-all ${accTypeFilter === tab.id ? "bg-[var(--brand)] text-[var(--brand-on)] font-bold" : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
                  >
                    {tab.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute right-2.5 top-2.5 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={accSearchQuery}
                onChange={e => setAccSearchQuery(e.target.value)}
                placeholder={isAr ? "بحث بالاسم أو الكود في شجرة الحسابات..." : "Search accounts by code or name..."}
                className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-lg pr-8 pl-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <SearchableSelect
              options={accountSelectOptions}
              value={formData.creditAccountId}
              onChange={val => setFormData({ ...formData, creditAccountId: val })}
              placeholder={isAr ? "-- اختر الحساب من الدليل --" : "-- Select Account --"}
              searchPlaceholder={isAr ? "بحث بكود أو اسم الحساب..." : "Search accounts..."}
              isAr={isAr}
              required
              clearable={false}
            />
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-[var(--text-secondary)] mb-1">{isAr ? "مركز التكلفة / المشروع (اختياري):" : "Cost Center (Optional):"}</label>
              <SearchableSelect
                options={costCenterOptions}
                value={formData.costCenterId}
                onChange={val => setFormData({ ...formData, costCenterId: val })}
                placeholder={isAr ? "-- بدون مركز تكلفة --" : "-- None --"}
                searchPlaceholder={isAr ? "بحث بكود أو اسم مركز التكلفة..." : "Search cost centers..."}
                isAr={isAr}
                clearable
              />
            </div>
          </div>

          <div>
            <label className="block text-[var(--text-secondary)] mb-1">{isAr ? "البيان / ملاحظات السند:" : "Notes / Statement:"}</label>
            <textarea
              value={formData.notes}
              onChange={e => setFormData({ ...formData, notes: e.target.value })}
              rows={2}
              placeholder={isAr ? "أدخل تفاصيل وبيان القبض..." : "Enter receipt notes..."}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-lg transition-colors"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-medium rounded-lg transition-all disabled:opacity-50"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{editingReceipt ? (isAr ? "حفظ التعديلات" : "Save Changes") : (isAr ? "حفظ وترحيل السند" : "Save & Post")}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Print Modal */}
      <VoucherPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        voucher={printData}
      />
    </div>
  );
}
