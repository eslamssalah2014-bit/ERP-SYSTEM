"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import VoucherPrintModal, { VoucherPrintData } from "@/components/ui/VoucherPrintModal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import {
  CreditCard,
  Plus,
  ArrowUpRight,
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
  CircleNotch as Loader2,
  Users,
  Truck,
  WarningCircle as AlertCircle,
  Eye,
  CheckSquare,
} from "@phosphor-icons/react";
import { CheckRecord, CheckStatus } from "@/types/erp";
import SearchableSelect, { SearchableOption } from "@/components/ui/SearchableSelect";

interface PayableCheckRowItem {
  id: string;
  checkNumber: string;
  bankName: string; // Bank Drawn On at the individual cheque level (Req 13 B)
  dueDate: string;
  amount: number;
}

interface PayableVoucherSummary {
  voucherNumber: string;
  date: string;
  partyName: string;
  supplierId?: string;
  customerId?: string;
  accountId?: string;
  costCenterId?: string;
  notes?: string;
  totalAmount: number;
  checks: CheckRecord[];
  statuses: CheckStatus[];
}

export default function PayableNotesPage() {
  const {
    checks, suppliers, customers, accounts, costCenters, treasuryAccounts,
    addCheck, addCheckPaymentVoucher, updateCheck, deleteCheck, organization,
    activeBranchId, currentUser, locale, hasPermission, isLoadingData, showToast
  } = useERP();

  const isAr = locale === "ar";
  const canManage = hasPermission(["super_admin", "tenant_admin", "accountant"]);

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedBankFilter, setSelectedBankFilter] = useState("all");
  const [selectedStatusFilter, setSelectedStatusFilter] = useState("all");
  const [selectedSupplierFilter, setSelectedSupplierFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [minAmount, setMinAmount] = useState<string>("");
  const [maxAmount, setMaxAmount] = useState<string>("");

  // Create Modal State (Requirement 13 B & C)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // View Voucher Modal State
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [viewingVoucher, setViewingVoucher] = useState<PayableVoucherSummary | null>(null);

  // Edit Voucher Modal State (Requirement 13 D)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<PayableVoucherSummary | null>(null);
  const [editVoucherDate, setEditVoucherDate] = useState("");
  const [editPartyType, setEditPartyType] = useState<"supplier" | "customer" | "account">("supplier");
  const [editSupplierId, setEditSupplierId] = useState("");
  const [editCustomerId, setEditCustomerId] = useState("");
  const [editAccountId, setEditAccountId] = useState("");
  const [editCostCenterId, setEditCostCenterId] = useState("");
  const [editPartyName, setEditPartyName] = useState("");
  const [editVoucherNotes, setEditVoucherNotes] = useState("");
  const [editCheckItems, setEditCheckItems] = useState<Array<{
    existingId?: string;
    checkNumber: string;
    bankName: string;
    dueDate: string;
    amount: number;
    status: CheckStatus;
  }>>([]);

  // Print Modal
  const [printData, setPrintData] = useState<VoucherPrintData | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  // Form State for Multi-Cheque Payable Voucher Header (NO Bank in Header - Req 13 A)
  const [voucherNumber, setVoucherNumber] = useState("");
  const [voucherDate, setVoucherDate] = useState(new Date().toISOString().split("T")[0]);
  const [partyType, setPartyType] = useState<"supplier" | "customer" | "account">("supplier");
  const [supplierId, setSupplierId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [costCenterId, setCostCenterId] = useState("");
  const [partyName, setPartyName] = useState("");
  const [voucherNotes, setVoucherNotes] = useState("");

  // Available banks from Chart of Accounts & Treasury accounts for cheque-level selection
  const availableBanks = useMemo(() => {
    const set = new Set<string>();
    treasuryAccounts.forEach(t => {
      if (t.bankName && t.bankName.trim()) set.add(t.bankName.trim());
    });
    accounts.forEach(a => {
      if (a.code.startsWith("1101002") || a.code.startsWith("1101") || a.nameAr.includes("بنك") || a.nameEn?.toLowerCase().includes("bank")) {
        const cleanName = a.nameAr.replace(/^(حسابات|حساب|أرصدة)\s*/, "").trim();
        if (cleanName && cleanName.length > 2) set.add(cleanName);
      }
    });
    if (set.size === 0) {
      set.add(isAr ? "البنك الأهلي المصري" : "National Bank");
      set.add(isAr ? "بنك مصر" : "Banque Misr");
    }
    return Array.from(set);
  }, [treasuryAccounts, accounts, isAr]);

  // Cheque lines for Create Modal (Requirement 13 B & C)
  const [checkItems, setCheckItems] = useState<PayableCheckRowItem[]>([
    {
      id: "pchk_1",
      checkNumber: "",
      bankName: "",
      dueDate: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split("T")[0],
      amount: 0
    }
  ]);

  // Reusable Searchable Options (Requirement 6)
  const supplierOptions = useMemo<SearchableOption[]>(() => {
    return (suppliers || []).map(s => ({
      value: s.id,
      label: s.nameAr || s.nameEn,
      code: s.code,
      subtitle: isAr ? `مستحق: ${formatCurrency(s.currentBalance, organization.currency, locale)}` : `Balance: ${formatCurrency(s.currentBalance, organization.currency, locale)}`,
      badge: isAr ? "مورد" : "Supplier",
      badgeColor: "bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)]"
    }));
  }, [suppliers, organization.currency, locale, isAr]);

  const customerOptions = useMemo<SearchableOption[]>(() => {
    return (customers || []).map(c => ({
      value: c.id,
      label: c.nameAr || c.nameEn,
      code: c.code,
      subtitle: isAr ? `رصيد: ${formatCurrency(c.currentBalance, organization.currency, locale)}` : `Balance: ${formatCurrency(c.currentBalance, organization.currency, locale)}`,
      badge: isAr ? "عميل" : "Customer",
      badgeColor: "bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]"
    }));
  }, [customers, organization.currency, locale, isAr]);

  const costCenterOptions = useMemo<SearchableOption[]>(() => {
    return (costCenters || []).map(cc => ({
      value: cc.id,
      label: isAr ? cc.nameAr : (cc.nameEn || cc.nameAr),
      code: cc.code,
      subtitle: isAr ? "مركز تكلفة تحليلي" : "Cost Center",
      badge: isAr ? "مركز تكلفة" : "CC",
      badgeColor: "bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)]"
    }));
  }, [costCenters, isAr]);

  const accountOptions = useMemo<SearchableOption[]>(() => {
    return (accounts || []).map(a => ({
      value: a.id,
      label: isAr ? a.nameAr : (a.nameEn || a.nameAr),
      code: a.code,
      subtitle: a.type,
      badge: a.type,
      badgeColor: "bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)]"
    }));
  }, [accounts, isAr]);

  // Group outgoing checks into Vouchers (Requirement 13 B & D)
  const outgoingChecks = useMemo(() => checks.filter(c => c.type === "outgoing"), [checks]);

  const voucherRegistry = useMemo(() => {
    const map = new Map<string, PayableVoucherSummary>();

    outgoingChecks.forEach(chk => {
      let vNum = chk.voucherNumber || "";
      if (!vNum && chk.notes && chk.notes.includes("[VOUCHER:")) {
        const match = chk.notes.match(/\[VOUCHER:([^\]]+)\]/);
        if (match) vNum = match[1];
      }
      if (!vNum) {
        vNum = `PVR-${chk.checkNumber}`;
      }

      const existing = map.get(vNum) || {
        voucherNumber: vNum,
        date: chk.issueDate || (chk.createdAt ? chk.createdAt.split("T")[0] : ""),
        partyName: chk.partyName,
        supplierId: chk.supplierId,
        customerId: chk.customerId,
        accountId: chk.accountId,
        costCenterId: chk.costCenterId,
        notes: chk.notes || "",
        totalAmount: 0,
        checks: [],
        statuses: []
      };

      existing.totalAmount += Number(chk.amount) || 0;
      existing.checks.push(chk);
      if (!existing.statuses.includes(chk.status)) {
        existing.statuses.push(chk.status);
      }
      if (!existing.partyName && chk.partyName) existing.partyName = chk.partyName;
      if (!existing.supplierId && chk.supplierId) existing.supplierId = chk.supplierId;
      if (!existing.customerId && chk.customerId) existing.customerId = chk.customerId;

      map.set(vNum, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [outgoingChecks]);

  // Filter Vouchers
  const filteredVouchers = useMemo(() => {
    return voucherRegistry.filter(v => {
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const matchVNum = v.voucherNumber.toLowerCase().includes(q);
        const matchParty = v.partyName.toLowerCase().includes(q);
        const matchCheckNum = v.checks.some(c => c.checkNumber.toLowerCase().includes(q));
        const matchBank = v.checks.some(c => (c.bankName || c.draweeBank || "").toLowerCase().includes(q));
        if (!matchVNum && !matchParty && !matchCheckNum && !matchBank) return false;
      }

      if (selectedSupplierFilter !== "all" && v.supplierId !== selectedSupplierFilter) {
        return false;
      }

      if (dateFrom && v.date < dateFrom) return false;
      if (dateTo && v.date > dateTo) return false;

      if (selectedStatusFilter !== "all") {
        const hasStatus = v.checks.some(c => c.status === selectedStatusFilter);
        if (!hasStatus) return false;
      }

      if (selectedBankFilter !== "all") {
        const hasBank = v.checks.some(c => (c.bankName || c.draweeBank) === selectedBankFilter);
        if (!hasBank) return false;
      }

      if (minAmount && v.totalAmount < parseFloat(minAmount)) return false;
      if (maxAmount && v.totalAmount > parseFloat(maxAmount)) return false;

      return true;
    });
  }, [voucherRegistry, searchTerm, selectedSupplierFilter, selectedStatusFilter, selectedBankFilter, dateFrom, dateTo, minAmount, maxAmount]);

  const totalRegistryAmount = useMemo(() => filteredVouchers.reduce((s, v) => s + v.totalAmount, 0), [filteredVouchers]);
  const totalChequesCount = useMemo(() => filteredVouchers.reduce((s, v) => s + v.checks.length, 0), [filteredVouchers]);

  // Open Create Modal
  const handleOpenCreateModal = () => {
    setFormError(null);
    setVoucherNumber("PVR-" + Date.now().toString().slice(-6));
    setVoucherDate(new Date().toISOString().split("T")[0]);
    setPartyType("supplier");
    setSupplierId(suppliers[0]?.id || "");
    setCustomerId("");
    setAccountId(accounts.find(a => a.code === "2101001" || a.code === "2110")?.id || accounts[0]?.id || "");
    setCostCenterId("");
    setPartyName(suppliers[0]?.nameAr || "");
    setVoucherNotes("");
    setCheckItems([
      {
        id: "pchk_1",
        checkNumber: "",
        bankName: availableBanks[0] || "",
        dueDate: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split("T")[0],
        amount: 0
      }
    ]);
    setIsCreateModalOpen(true);
  };

  // Cheque Lines management in Create Modal (Requirement 13 C)
  const handleAddCheckRow = () => {
    setCheckItems(prev => [
      ...prev,
      {
        id: "pchk_" + Date.now() + Math.random(),
        checkNumber: "",
        bankName: availableBanks[0] || "",
        dueDate: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split("T")[0],
        amount: 0
      }
    ]);
  };

  const handleRemoveCheckRow = (id: string) => {
    if (checkItems.length <= 1) return;
    setCheckItems(prev => prev.filter(c => c.id !== id));
  };

  const handleUpdateCheckRow = (id: string, field: keyof PayableCheckRowItem, value: any) => {
    setCheckItems(prev => prev.map(c => c.id === id ? { ...c, [field]: value } : c));
  };

  const totalCreateVoucherAmount = useMemo(() => {
    return checkItems.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  }, [checkItems]);

  // Submit Create Multi-Cheque Voucher (Requirement 13 D & E)
  const handleSubmitVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (partyType === "supplier" && !supplierId) {
      setFormError(isAr ? "يرجى اختيار المورد المستفيد" : "Please select supplier");
      return;
    }
    if (partyType === "customer" && !customerId) {
      setFormError(isAr ? "يرجى اختيار العميل المستفيد" : "Please select customer");
      return;
    }
    if (partyType === "account" && !partyName.trim()) {
      setFormError(isAr ? "يرجى إدخال اسم المستفيد" : "Please enter payee name");
      return;
    }

    if (totalCreateVoucherAmount <= 0) {
      setFormError(isAr ? "يرجى إدخال مبالغ صحيحة للشيكات" : "Please enter valid check amounts");
      return;
    }

    for (const item of checkItems) {
      if (item.amount > 0) {
        if (!item.checkNumber.trim()) {
          setFormError(isAr ? "يرجى إدخال رقم الشيك لكل بند" : "Please enter check number for all checks");
          return;
        }
        if (!item.bankName.trim()) {
          setFormError(isAr ? "يرجى تحديد البنك المسحوب عليه لكل شيك" : "Please select drawee bank for all checks");
          return;
        }
      }
    }

    setIsSubmitting(true);
    try {
      let finalParty = partyName;
      if (partyType === "supplier") {
        finalParty = suppliers.find(s => s.id === supplierId)?.nameAr || partyName || (isAr ? "مورد" : "Supplier");
      } else if (partyType === "customer") {
        finalParty = customers.find(c => c.id === customerId)?.nameAr || partyName || (isAr ? "عميل" : "Customer");
      }

      await addCheckPaymentVoucher({
        voucherNumber,
        voucherDate,
        partyName: finalParty,
        supplierId: partyType === "supplier" ? (supplierId || undefined) : undefined,
        customerId: partyType === "customer" ? (customerId || undefined) : undefined,
        accountId: partyType === "account" ? (accountId || undefined) : undefined,
        costCenterId: costCenterId || undefined,
        notes: voucherNotes,
        checks: checkItems.filter(item => item.amount > 0).map(item => ({
          checkNumber: item.checkNumber,
          bankName: item.bankName,
          draweeBank: item.bankName,
          dueDate: item.dueDate,
          amount: item.amount,
        }))
      });

      setIsCreateModalOpen(false);

      // Trigger Print Modal
      setPrintData({
        voucherType: "check_payment",
        voucherNumber: voucherNumber,
        date: voucherDate,
        amount: totalCreateVoucherAmount,
        currency: organization.currency,
        partyName: finalParty,
        accountName: accounts.find(a => a.id === accountId)?.nameAr,
        costCenterName: costCenters.find(c => c.id === costCenterId)?.nameAr,
        notes: voucherNotes,
        checksList: checkItems.map(c => ({
          checkNumber: c.checkNumber,
          draweeBank: c.bankName,
          dueDate: c.dueDate,
          amount: c.amount,
          partyName: finalParty
        }))
      });
      setIsPrintModalOpen(true);

    } catch (err: any) {
      console.error(err);
      setFormError(err.message || (isAr ? "فشل حفظ سند الصرف" : "Failed to save payable check voucher"));
    } finally {
      setIsSubmitting(false);
    }
  };

  // View Voucher Details
  const handleOpenViewVoucher = (v: PayableVoucherSummary) => {
    setViewingVoucher(v);
    setIsViewModalOpen(true);
  };

  // Edit Voucher (Requirement 13 D)
  const handleOpenEditVoucher = (v: PayableVoucherSummary) => {
    setEditingVoucher(v);
    setEditVoucherDate(v.date);
    const existingSuppId = v.supplierId || (v.checks[0] && v.checks[0].supplierId) || "";
    const existingCustId = v.customerId || (v.checks[0] && v.checks[0].customerId) || "";
    const existingAccId = v.accountId || (v.checks[0] && v.checks[0].accountId) || "";
    const existingCcId = v.costCenterId || (v.checks[0] && v.checks[0].costCenterId) || "";

    setEditSupplierId(existingSuppId);
    setEditCustomerId(existingCustId);
    setEditAccountId(existingAccId);
    setEditCostCenterId(existingCcId);

    if (existingSuppId) setEditPartyType("supplier");
    else if (existingCustId) setEditPartyType("customer");
    else setEditPartyType("account");

    setEditPartyName(v.partyName);
    setEditVoucherNotes(v.notes || "");
    setEditCheckItems(v.checks.map(c => ({
      existingId: c.id,
      checkNumber: c.checkNumber,
      bankName: c.bankName || c.draweeBank || "",
      dueDate: c.dueDate,
      amount: c.amount,
      status: c.status,
    })));
    setIsEditModalOpen(true);
  };

  const handleAddEditCheckRow = () => {
    setEditCheckItems(prev => [
      ...prev,
      {
        checkNumber: "",
        bankName: availableBanks[0] || "",
        dueDate: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split("T")[0],
        amount: 0,
        status: "pending"
      }
    ]);
  };

  const handleRemoveEditCheckRow = (idx: number) => {
    if (editCheckItems.length <= 1) return;
    setEditCheckItems(prev => prev.filter((_, i) => i !== idx));
  };

  const handleSaveEditVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVoucher) return;

    for (const item of editCheckItems) {
      if (!item.checkNumber.trim()) {
        alert(isAr ? "يرجى إدخال رقم الشيك لجميع البنود" : "Please enter check number for all checks");
        return;
      }
      if (!item.bankName.trim()) {
        alert(isAr ? "يرجى تحديد البنك المسحوب عليه لكل شيك" : "Please enter bank for all checks");
        return;
      }
      if (item.amount <= 0) {
        alert(isAr ? "يرجى إدخال مبالغ صحيحة للشيكات" : "Please enter valid amounts for all checks");
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const suppObj = suppliers.find(s => s.id === editSupplierId);
      const custObj = customers.find(c => c.id === editCustomerId);
      const accObj = accounts.find(a => a.id === editAccountId);

      let finalParty = editPartyName;
      if (editPartyType === "supplier") {
        finalParty = suppObj?.nameAr || editPartyName || editingVoucher.partyName;
      } else if (editPartyType === "customer") {
        finalParty = custObj?.nameAr || editPartyName || editingVoucher.partyName;
      } else {
        finalParty = editPartyName || accObj?.nameAr || editingVoucher.partyName;
      }

      // 1. Update existing checks & preserve individual bank info (Req 13 D)
      for (const item of editCheckItems) {
        if (item.existingId) {
          await updateCheck(item.existingId, {
            checkNumber: item.checkNumber,
            bankName: item.bankName,
            draweeBank: item.bankName,
            dueDate: item.dueDate,
            amount: item.amount,
            status: item.status,
            partyName: finalParty,
            supplierId: editPartyType === "supplier" ? (editSupplierId || undefined) : undefined,
            customerId: editPartyType === "customer" ? (editCustomerId || undefined) : undefined,
            accountId: editPartyType === "account" ? (editAccountId || undefined) : undefined,
            costCenterId: editCostCenterId || undefined,
            issueDate: editVoucherDate,
            notes: editVoucherNotes
          });
        } else {
          // New row added in edit mode
          await addCheck({
            organizationId: organization.id,
            branchId: activeBranchId,
            checkNumber: item.checkNumber,
            bankName: item.bankName,
            draweeBank: item.bankName,
            type: "outgoing",
            partyName: finalParty,
            supplierId: editPartyType === "supplier" ? (editSupplierId || undefined) : undefined,
            customerId: editPartyType === "customer" ? (editCustomerId || undefined) : undefined,
            accountId: editPartyType === "account" ? (editAccountId || undefined) : undefined,
            costCenterId: editCostCenterId || undefined,
            amount: item.amount,
            issueDate: editVoucherDate,
            dueDate: item.dueDate,
            status: item.status,
            voucherNumber: editingVoucher.voucherNumber,
            notes: editVoucherNotes,
            createdBy: currentUser.name
          }, true);
        }
      }

      // 2. Remove checks deleted during edit
      const remainingIds = new Set(editCheckItems.filter(i => i.existingId).map(i => i.existingId));
      for (const origChk of editingVoucher.checks) {
        if (!remainingIds.has(origChk.id)) {
          await deleteCheck(origChk.id);
        }
      }

      setIsEditModalOpen(false);
      showToast(isAr ? `تم تعديل بيانات سند الصرف ${editingVoucher.voucherNumber} بنجاح` : `Voucher updated`, "success");
    } catch (err: any) {
      console.error(err);
      alert(err?.message || (isAr ? "فشل تعديل السند" : "Failed to update voucher"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteVoucher = async (v: PayableVoucherSummary) => {
    if (!window.confirm(isAr ? `هل أنت متأكد من حذف سند الصرف رقم ${v.voucherNumber} وجميع شيكاته (${v.checks.length})؟` : `Delete voucher ${v.voucherNumber}?`)) return;
    try {
      for (const chk of v.checks) {
        await deleteCheck(chk.id);
      }
      showToast(isAr ? `تم حذف سند الصرف ${v.voucherNumber} بنجاح` : `Voucher deleted`, "success");
    } catch (err: any) {
      console.error(err);
      alert(err?.message || (isAr ? "فشل حذف السند" : "Failed to delete"));
    }
  };

  const getStatusBadge = (status: CheckStatus) => {
    switch (status) {
      case "pending":
      case "in_treasury":
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)]">{isAr ? "محرر / قيد الصرف" : "Pending"}</span>;
      case "paid":
      case "cleared":
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]">{isAr ? "تم الصرف" : "Paid"}</span>;
      case "bounced":
      case "returned":
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--negative-subtle)] text-[var(--negative)] border border-[var(--negative)]">{isAr ? "مرتجع / ملغي" : "Cancelled"}</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--bg-subtle)] text-[var(--text-secondary)]">{status}</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[var(--bg-surface)] p-5 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-[var(--warning-subtle)] text-[var(--warning)] rounded-[var(--radius-sm)] border border-[var(--warning)]">
            <CreditCard className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] mb-1">
              <Link href="/checks" className="hover:text-[var(--warning)] transition-colors">
                {isAr ? "الشيكات والبنوك" : "Banks & Checks"}
              </Link>
              <span>/</span>
              <span className="text-[var(--warning)] font-bold">{isAr ? "سند صرف أ.د" : "Payable Notes Voucher"}</span>
            </div>
            <h1 className="text-xl font-bold text-[var(--text-primary)] tracking-tight">
              {isAr ? "سند صرف أوراق الدفع (شيكات متعددة)" : "Payable Notes Vouchers (Multi-Cheque)"}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {isAr
                ? "إصدار سندات صرف أوراق الدفع مع دعم شيكات متعددة لكل سند وتحديد بنك الصرف على مستوى كل شيك"
                : "Issue payable note vouchers with multi-cheque support and cheque-level bank assignment"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/checks/reports"
            className="flex items-center gap-2 px-3.5 py-2.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-all cursor-pointer"
          >
            <FileText className="w-4 h-4 text-[var(--warning)]" />
            <span>{isAr ? "تقارير الشيكات والبنوك" : "Cheques Reports"}</span>
          </Link>

          {canManage && (
            <button
              onClick={handleOpenCreateModal}
              className="flex items-center gap-2 px-4 py-2.5 bg-[var(--warning)] hover:opacity-90 text-[var(--brand-on)] rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? "إضافة سند صرف أ.د جديد" : "New Payable Note Voucher"}</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[var(--bg-surface)] p-5 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block">{isAr ? "إجمالي قيمة سندات أوراق الدفع" : "Total Payable Vouchers"}</span>
          <div className="text-2xl font-bold font-mono text-[var(--warning)] mt-1">
            {formatCurrency(totalRegistryAmount, organization.currency, locale)}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] p-5 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block">{isAr ? "إجمالي عدد السندات المسجلة" : "Registered Vouchers"}</span>
          <div className="text-2xl font-bold font-mono text-[var(--text-primary)] mt-1">
            {filteredVouchers.length} {isAr ? "سند" : "vouchers"}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] p-5 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block">{isAr ? "إجمالي عدد الشيكات المصدرة" : "Total Cheque Lines"}</span>
          <div className="text-2xl font-bold font-mono text-[var(--positive)] mt-1">
            {totalChequesCount} {isAr ? "شيك مصدر" : "checks"}
          </div>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)] flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute right-3 top-3 text-[var(--text-secondary)]" />
          <input
            type="text"
            placeholder={isAr ? "بحث برقم السند، رقم الشيك، المستفيد، أو البنك..." : "Search by voucher #, check #, payee, bank..."}
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg pr-9 pl-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>

        <select
          value={selectedSupplierFilter}
          onChange={e => setSelectedSupplierFilter(e.target.value)}
          className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
        >
          <option value="all">{isAr ? "جميع الموردين" : "All Suppliers"}</option>
          {suppliers.map(s => (
            <option key={s.id} value={s.id}>{isAr ? s.nameAr : s.nameEn}</option>
          ))}
        </select>

        <select
          value={selectedBankFilter}
          onChange={e => setSelectedBankFilter(e.target.value)}
          className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
        >
          <option value="all">{isAr ? "جميع البنوك المسحوب منها" : "All Issuing Banks"}</option>
          {availableBanks.map(b => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>

        <select
          value={selectedStatusFilter}
          onChange={e => setSelectedStatusFilter(e.target.value)}
          className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
        >
          <option value="all">{isAr ? "جميع الحالات" : "All Statuses"}</option>
          <option value="pending">{isAr ? "قيد الصرف" : "Pending"}</option>
          <option value="paid">{isAr ? "تم الصرف" : "Paid"}</option>
          <option value="bounced">{isAr ? "مرتجع / ملغي" : "Cancelled"}</option>
        </select>

        <input
          type="date"
          value={dateFrom}
          onChange={e => setDateFrom(e.target.value)}
          className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
        />

        <input
          type="date"
          value={dateTo}
          onChange={e => setDateTo(e.target.value)}
          className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
        />
      </div>

      {/* Vouchers Table */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="p-4 bg-[var(--bg-subtle)] border-b border-[var(--border)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {isAr ? "سجل سندات صرف أوراق الدفع (أ.د)" : "Payable Notes Voucher Registry"}
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)]">
              {filteredVouchers.length} {isAr ? "سند" : "vouchers"}
            </span>
          </div>
          <span className="text-xs font-mono font-bold text-[var(--warning)]">
            {formatCurrency(totalRegistryAmount, organization.currency, locale)}
          </span>
        </div>

        {isLoadingData ? (
          <div className="p-8 text-center text-[var(--text-secondary)]">
            <TableSkeleton rows={5} />
          </div>
        ) : filteredVouchers.length === 0 ? (
          <div className="p-12 text-center text-[var(--text-secondary)]">
            <AlertCircle className="w-10 h-10 mx-auto text-[var(--text-secondary)] mb-2" />
            <p className="text-sm font-semibold">{isAr ? "لا توجد سندات صرف أ.د مسجلة مطابقة لمعايير البحث" : "No payable vouchers found"}</p>
            <p className="text-xs text-[var(--text-secondary)] mt-1">{isAr ? "انقر على زر «إضافة سند صرف أ.د جديد» لإدخال سند جديد" : "Click New Voucher to create one"}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg font-mono">1. {isAr ? "رقم السند" : "Voucher #"}</th>
                  <th className="p-3.5 font-mono">2. {isAr ? "التاريخ" : "Date"}</th>
                  <th className="p-3.5">3. {isAr ? "الجهة المستفيدة" : "Payee / Beneficiary"}</th>
                  <th className="p-3.5 text-center font-mono">4. {isAr ? "عدد الشيكات" : "Checks Count"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--warning)]">5. {isAr ? "إجمالي السند" : "Total Amount"}</th>
                  <th className="p-3.5 text-center">6. {isAr ? "حالة الشيكات" : "Status"}</th>
                  <th className="p-3.5 rounded-l-lg text-center">7. {isAr ? "الإجراءات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] font-mono">
                {filteredVouchers.map(v => (
                  <tr key={v.voucherNumber} className="hover:bg-[var(--bg-subtle)] transition-colors">
                    {/* 1. Voucher Number */}
                    <td className="p-3.5 font-bold text-[var(--text-primary)]">
                      <span className="px-2.5 py-1 rounded-lg bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)]">
                        {v.voucherNumber}
                      </span>
                    </td>

                    {/* 2. Date */}
                    <td className="p-3.5 text-[var(--text-primary)]">
                      {formatDate(v.date, locale)}
                    </td>

                    {/* 3. Beneficiary Name & Cost Center */}
                    <td className="p-3.5 font-sans font-bold text-[var(--text-primary)]">
                      <div className="flex items-center gap-2">
                        <User className="w-3.5 h-3.5 text-[var(--text-secondary)] flex-shrink-0" />
                        <span>{v.partyName}</span>
                      </div>
                      {v.costCenterId && (
                        <div className="mt-1">
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)] font-sans">
                            <Layers className="w-2.5 h-2.5" />
                            <span>{costCenters.find(c => c.id === v.costCenterId)?.nameAr || v.costCenterId}</span>
                          </span>
                        </div>
                      )}
                      {v.notes && (
                        <div className="text-[10px] text-[var(--text-secondary)] font-normal mt-0.5 truncate max-w-xs">
                          {v.notes}
                        </div>
                      )}
                    </td>

                    {/* 4. Number of Cheques */}
                    <td className="p-3.5 text-center text-[var(--text-primary)] font-bold">
                      <span className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)]">
                        {v.checks.length} {isAr ? "شيك" : "checks"}
                      </span>
                    </td>

                    {/* 5. Total Amount */}
                    <td className="p-3.5 text-center text-[var(--warning)] font-black text-sm">
                      {formatCurrency(v.totalAmount, organization.currency, locale)}
                    </td>

                    {/* 6. Checks Status Summary */}
                    <td className="p-3.5 text-center">
                      <div className="flex flex-wrap items-center justify-center gap-1">
                        {v.statuses.map(st => (
                          <span key={st}>{getStatusBadge(st)}</span>
                        ))}
                      </div>
                    </td>

                    {/* 7. Actions */}
                    <td className="p-3.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => handleOpenViewVoucher(v)}
                          title={isAr ? "عرض تفاصيل الشيكات والسند" : "View Details"}
                          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--positive)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {canManage && (
                          <button
                            onClick={() => handleOpenEditVoucher(v)}
                            title={isAr ? "تعديل بنود السند والشيكات" : "Edit Voucher"}
                            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--warning)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                        )}

                        <button
                          onClick={() => {
                            setPrintData({
                              voucherType: "check_payment",
                              voucherNumber: v.voucherNumber,
                              date: v.date,
                              amount: v.totalAmount,
                              currency: organization.currency,
                              partyName: v.partyName,
                              accountName: accounts.find(a => a.id === v.accountId)?.nameAr,
                              costCenterName: costCenters.find(c => c.id === v.costCenterId)?.nameAr,
                              notes: v.notes,
                              checksList: v.checks.map(c => ({
                                checkNumber: c.checkNumber,
                                draweeBank: c.bankName || c.draweeBank || "",
                                dueDate: c.dueDate,
                                amount: c.amount,
                                partyName: v.partyName
                              }))
                            });
                            setIsPrintModalOpen(true);
                          }}
                          title={isAr ? "طباعة السند" : "Print Voucher"}
                          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--brand)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                        >
                          <Printer className="w-4 h-4" />
                        </button>

                        {canManage && (
                          <button
                            onClick={() => handleDeleteVoucher(v)}
                            title={isAr ? "حذف السند" : "Delete Voucher"}
                            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--negative)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* VIEW VOUCHER DETAILS MODAL                                    */}
      {/* ------------------------------------------------------------- */}
      {viewingVoucher && (
        <Modal
          isOpen={isViewModalOpen}
          onClose={() => setIsViewModalOpen(false)}
          title={isAr ? `عرض سند صرف أ.د رقم: ${viewingVoucher.voucherNumber}` : `Voucher Details: ${viewingVoucher.voucherNumber}`}
          size="xl"
        >
          <div className="space-y-6 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
              <div>
                <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "رقم السند:" : "Voucher #:"}</span>
                <span className="text-sm font-mono font-bold text-[var(--warning)] mt-0.5 block">{viewingVoucher.voucherNumber}</span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "تاريخ السند:" : "Voucher Date:"}</span>
                <span className="text-sm font-mono text-[var(--text-primary)] mt-0.5 block">{formatDate(viewingVoucher.date, locale)}</span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "الجهة المستفيدة:" : "Beneficiary / Payee:"}</span>
                <span className="text-sm font-bold text-[var(--text-primary)] mt-0.5 block">{viewingVoucher.partyName}</span>
              </div>
              <div>
                <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "إجمالي السند:" : "Total Amount:"}</span>
                <span className="text-base font-mono font-black text-[var(--warning)] mt-0.5 block">
                  {formatCurrency(viewingVoucher.totalAmount, organization.currency, locale)}
                </span>
              </div>
              {viewingVoucher.costCenterId && (
                <div>
                  <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "مركز التكلفة:" : "Cost Center:"}</span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--warning)] mt-0.5 bg-[var(--warning-subtle)] px-2 py-0.5 rounded border border-[var(--warning)]">
                    <Layers className="w-3 h-3" />
                    {costCenters.find(c => c.id === viewingVoucher.costCenterId)?.nameAr || viewingVoucher.costCenterId}
                  </span>
                </div>
              )}
              {viewingVoucher.notes && (
                <div className="col-span-2 sm:col-span-4 pt-2 border-t border-[var(--border)]">
                  <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "ملاحظات السند:" : "Voucher Notes:"}</span>
                  <p className="text-[var(--text-primary)] mt-0.5 font-sans leading-relaxed">{viewingVoucher.notes}</p>
                </div>
              )}
            </div>

            {/* Cheque Lines with bank per line (Req 13 B) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-[var(--warning)]" />
                  <span>{isAr ? "شيكات أوراق الدفع التابعة للسند (البنك محدد على مستوى كل شيك):" : "Cheque Lines Details:"}</span>
                </h3>
                <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                  {viewingVoucher.checks.length} {isAr ? "شيك" : "checks"}
                </span>
              </div>

              <div className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
                <table className="w-full text-xs text-right border-collapse">
                  <thead>
                    <tr className="bg-[var(--bg-surface)] text-[var(--text-secondary)] font-bold border-b border-[var(--border)]">
                      <th className="p-3 rounded-r-lg font-mono">#</th>
                      <th className="p-3 font-mono">1. {isAr ? "رقم الشيك" : "Cheque Number"}</th>
                      <th className="p-3">2. {isAr ? "البنك المسحوب عليه" : "Bank Drawn On"}</th>
                      <th className="p-3 font-mono text-center">3. {isAr ? "تاريخ الاستحقاق" : "Due Date"}</th>
                      <th className="p-3 font-mono text-center text-[var(--warning)]">4. {isAr ? "المبلغ" : "Amount"}</th>
                      <th className="p-3 text-center rounded-l-lg">5. {isAr ? "الحالة" : "Status"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] font-mono">
                    {viewingVoucher.checks.map((chk, idx) => (
                      <tr key={chk.id} className="hover:bg-[var(--bg-subtle)]">
                        <td className="p-3 text-[var(--text-secondary)]">{idx + 1}</td>
                        <td className="p-3 font-bold text-[var(--text-primary)] text-xs">
                          <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border)] text-[var(--warning)] font-mono font-bold">
                            {chk.checkNumber}
                          </span>
                        </td>
                        <td className="p-3 font-sans font-medium text-[var(--text-primary)]">
                          {chk.bankName || chk.draweeBank}
                        </td>
                        <td className="p-3 text-center text-[var(--text-primary)]">
                          {formatDate(chk.dueDate, locale)}
                        </td>
                        <td className="p-3 text-center font-bold text-[var(--warning)] text-sm">
                          {formatCurrency(chk.amount, organization.currency, locale)}
                        </td>
                        <td className="p-3 text-center">
                          {getStatusBadge(chk.status)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[var(--bg-surface)] font-bold border-t border-[var(--border)] text-[var(--text-primary)] font-mono">
                      <td colSpan={4} className="p-3 font-sans">{isAr ? "إجمالي السند:" : "Grand Total:"}</td>
                      <td className="p-3 text-center text-[var(--warning)] text-sm font-black">
                        {formatCurrency(viewingVoucher.totalAmount, organization.currency, locale)}
                      </td>
                      <td className="p-3 text-center">-</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setIsViewModalOpen(false)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-[var(--radius-sm)] font-bold cursor-pointer"
              >
                {isAr ? "إغلاق" : "Close"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ------------------------------------------------------------- */}
      {/* EDIT VOUCHER MODAL (Requirement 13 B, C, D)                    */}
      {/* ------------------------------------------------------------- */}
      {editingVoucher && (
        <Modal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          title={isAr ? `تعديل سند صرف أ.د رقم: ${editingVoucher.voucherNumber}` : `Edit Voucher: ${editingVoucher.voucherNumber}`}
          size="5xl"
        >
          <form onSubmit={handleSaveEditVoucher} className="space-y-4 text-xs">
            <div className="space-y-3 bg-[var(--bg-subtle)] p-3.5 rounded-[var(--radius-md)] border border-[var(--border)]">
              {/* Row 1: Date & Wide Cost Center (NO Bank in Header - Req 13 A) */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "تاريخ السند:" : "Voucher Date:"}</label>
                  <input
                    type="date"
                    required
                    value={editVoucherDate}
                    onChange={e => setEditVoucherDate(e.target.value)}
                    className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
                  />
                </div>

                <div className="sm:col-span-8">
                  <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "مركز التكلفة (تحليلي):" : "Cost Center:"}</label>
                  <SearchableSelect
                    options={costCenterOptions}
                    value={editCostCenterId}
                    onChange={val => setEditCostCenterId(val)}
                    placeholder={isAr ? "-- اختر مركز التكلفة --" : "-- Select Cost Center --"}
                    searchPlaceholder={isAr ? "بحث بكود أو اسم مركز التكلفة..." : "Search cost centers..."}
                    clearable={true}
                  />
                </div>
              </div>

              {/* Beneficiary Selection */}
              <div className="pt-2 border-t border-[var(--border)] space-y-2">
                <div className="flex items-center gap-3">
                  <span className="text-[var(--text-secondary)] font-semibold">{isAr ? "نوع الجهة المستفيدة:" : "Payee Type:"}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditPartyType("supplier")}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                        editPartyType === "supplier" ? "bg-[var(--warning)] text-[var(--brand-on)] shadow" : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {isAr ? "1. مورد مسجل" : "1. Supplier"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditPartyType("customer")}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                        editPartyType === "customer" ? "bg-[var(--warning)] text-[var(--brand-on)] shadow" : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {isAr ? "2. عميل مسجل" : "2. Customer"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditPartyType("account")}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                        editPartyType === "account" ? "bg-[var(--warning)] text-[var(--brand-on)] shadow" : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {isAr ? "3. شجرة الحسابات" : "3. COA Account"}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {editPartyType === "supplier" && (
                    <div>
                      <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "اختيار المورد:" : "Select Supplier:"}</label>
                      <SearchableSelect
                        options={supplierOptions}
                        value={editSupplierId}
                        onChange={val => {
                          setEditSupplierId(val);
                          const s = suppliers.find(item => item.id === val);
                          if (s) setEditPartyName(s.nameAr);
                        }}
                        placeholder={isAr ? "-- اختر مورد --" : "-- Select Supplier --"}
                        searchPlaceholder={isAr ? "بحث بالاسم، الكود، أو الهاتف..." : "Search suppliers..."}
                        clearable={true}
                      />
                    </div>
                  )}

                  {editPartyType === "customer" && (
                    <div>
                      <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "اختيار العميل:" : "Select Customer:"}</label>
                      <SearchableSelect
                        options={customerOptions}
                        value={editCustomerId}
                        onChange={val => {
                          setEditCustomerId(val);
                          const c = customers.find(item => item.id === val);
                          if (c) setEditPartyName(c.nameAr);
                        }}
                        placeholder={isAr ? "-- اختر عميل --" : "-- Select Customer --"}
                        searchPlaceholder={isAr ? "بحث بالاسم، الكود، أو الهاتف..." : "Search customers..."}
                        clearable={true}
                      />
                    </div>
                  )}

                  {editPartyType === "account" && (
                    <div>
                      <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "الحساب المدين المقابل (دليل الحسابات):" : "Debit Account (COA):"}</label>
                      <SearchableSelect
                        options={accountOptions}
                        value={editAccountId}
                        onChange={val => {
                          setEditAccountId(val);
                          const a = accounts.find(item => item.id === val);
                          if (a && !editPartyName) setEditPartyName(a.nameAr);
                        }}
                        placeholder={isAr ? "-- اختر الحساب المقابل --" : "-- Select Account --"}
                        searchPlaceholder={isAr ? "بحث بكود أو اسم الحساب..." : "Search accounts..."}
                        clearable={true}
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "اسم المستفيد (يظهر على الشيك):" : "Payee Name:"}</label>
                    <input
                      type="text"
                      required
                      value={editPartyName}
                      onChange={e => setEditPartyName(e.target.value)}
                      placeholder={isAr ? "اسم المستفيد أو الجهة المنصرف لها..." : "Payee name..."}
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-semibold focus:outline-none focus:border-[var(--brand)]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "البيان / ملاحظات السند:" : "Voucher Notes:"}</label>
                <input
                  type="text"
                  value={editVoucherNotes}
                  onChange={e => setEditVoucherNotes(e.target.value)}
                  placeholder={isAr ? "بيان السند والغرض من الصرف..." : "Notes..."}
                  className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
            </div>

            {/* Editable Cheque Rows with individual bank assignment (Req 13 B & C) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                  <CheckSquare className="w-4 h-4 text-[var(--warning)]" />
                  <span>{isAr ? "بنود الشيكات (البنك محدد على مستوى كل شيك - قابلة للإضافة والتعديل):" : "Cheque Lines (Bank per line):"}</span>
                </h3>
                <button
                  type="button"
                  onClick={handleAddEditCheckRow}
                  className="flex items-center gap-1 px-3 py-1.5 bg-[var(--warning-subtle)] hover:opacity-90 text-[var(--warning)] hover:text-[var(--text-primary)] rounded-lg text-xs font-bold transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isAr ? "إضافة سطر شيك" : "Add Check Line"}</span>
                </button>
              </div>

              <div className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden p-2 space-y-2">
                {editCheckItems.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 bg-[var(--bg-surface)] p-2.5 rounded-[var(--radius-sm)] border border-[var(--border)] items-center">
                    <div className="col-span-1 text-center font-mono text-[var(--text-secondary)] text-xs">
                      {idx + 1}
                    </div>

                    <div className="col-span-3">
                      <label className="block text-[10px] text-[var(--text-secondary)] mb-0.5">{isAr ? "رقم الشيك:" : "Check #:"}</label>
                      <input
                        type="text"
                        required
                        value={item.checkNumber}
                        onChange={e => {
                          const val = e.target.value;
                          setEditCheckItems(prev => prev.map((c, i) => i === idx ? { ...c, checkNumber: val } : c));
                        }}
                        className="w-full bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-lg px-2.5 py-1.5 text-[var(--text-primary)] font-mono font-bold text-xs"
                      />
                    </div>

                    {/* Bank Drawn On at the Cheque Line Level (Req 13 B) */}
                    <div className="col-span-3">
                      <label className="block text-[10px] text-[var(--text-secondary)] mb-0.5">{isAr ? "البنك المسحوب عليه:" : "Bank Drawn On:"}</label>
                      <input
                        type="text"
                        required
                        list={`payable-banks-edit-${idx}`}
                        value={item.bankName}
                        onChange={e => {
                          const val = e.target.value;
                          setEditCheckItems(prev => prev.map((c, i) => i === idx ? { ...c, bankName: val } : c));
                        }}
                        className="w-full bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-lg px-2.5 py-1.5 text-[var(--text-primary)] text-xs font-semibold"
                      />
                      <datalist id={`payable-banks-edit-${idx}`}>
                        {availableBanks.map(b => <option key={b} value={b} />)}
                      </datalist>
                    </div>

                    <div className="col-span-2">
                      <label className="block text-[10px] text-[var(--text-secondary)] mb-0.5">{isAr ? "تاريخ الاستحقاق:" : "Due Date:"}</label>
                      <input
                        type="date"
                        required
                        value={item.dueDate}
                        onChange={e => {
                          const val = e.target.value;
                          setEditCheckItems(prev => prev.map((c, i) => i === idx ? { ...c, dueDate: val } : c));
                        }}
                        className="w-full bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-lg px-2 py-1.5 text-[var(--text-primary)] font-mono text-xs"
                      />
                    </div>

                    <div className="col-span-2">
                      <label className="block text-[10px] text-[var(--text-secondary)] mb-0.5">{isAr ? "المبلغ:" : "Amount:"}</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={item.amount || ""}
                        onChange={e => {
                          const val = parseFloat(e.target.value) || 0;
                          setEditCheckItems(prev => prev.map((c, i) => i === idx ? { ...c, amount: val } : c));
                        }}
                        className="w-full bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-lg px-2 py-1.5 text-[var(--warning)] font-mono font-bold text-xs"
                      />
                    </div>

                    <div className="col-span-1 flex items-center justify-center pt-3">
                      <button
                        type="button"
                        onClick={() => handleRemoveEditCheckRow(idx)}
                        disabled={editCheckItems.length <= 1}
                        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--negative)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-between items-center p-3 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)] border border-[var(--border)]">
              <span className="font-bold text-[var(--text-primary)]">{isAr ? "إجمالي مبالغ الشيكات بعد التعديل:" : "Total Amount:"}</span>
              <span className="text-base font-black font-mono text-[var(--warning)]">
                {formatCurrency(editCheckItems.reduce((s, c) => s + (Number(c.amount) || 0), 0), organization.currency, locale)}
              </span>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-[var(--radius-sm)] font-bold cursor-pointer"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex items-center gap-2 px-5 py-2 bg-[var(--warning)] hover:opacity-90 text-[var(--brand-on)] rounded-[var(--radius-sm)] font-bold disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isAr ? "جاري الحفظ..." : "Saving..."}</span>
                  </>
                ) : (
                  <span>{isAr ? "حفظ التعديلات على السند" : "Save Changes"}</span>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ------------------------------------------------------------- */}
      {/* CREATE MULTI-CHECK PAYABLE VOUCHER MODAL (Requirement 13)     */}
      {/* ------------------------------------------------------------- */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title={isAr ? "إنشاء سند صرف أ.د (شيكات دفع متعددة)" : "New Payable Notes Voucher (أ.د)"}
        size="5xl"
      >
        <form onSubmit={handleSubmitVoucher} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] text-[var(--negative)] rounded-[var(--radius-sm)]">
              {formError}
            </div>
          )}

          <div className="space-y-3 bg-[var(--bg-subtle)] p-3.5 rounded-[var(--radius-md)] border border-[var(--border)]">
            {/* Row 1: Voucher Number, Date, and Wide Cost Center (NO Bank in Header - Req 13 A) */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-3">
                <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "رقم السند *" : "Voucher # *"}</label>
                <input
                  type="text"
                  required
                  value={voucherNumber}
                  onChange={e => setVoucherNumber(e.target.value)}
                  className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "تاريخ السند *" : "Date *"}</label>
                <input
                  type="date"
                  required
                  value={voucherDate}
                  onChange={e => setVoucherDate(e.target.value)}
                  className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div className="sm:col-span-6">
                <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "مركز التكلفة (تحليلي):" : "Cost Center:"}</label>
                <SearchableSelect
                  options={costCenterOptions}
                  value={costCenterId}
                  onChange={val => setCostCenterId(val)}
                  placeholder={isAr ? "-- اختر مركز التكلفة --" : "-- Select Cost Center --"}
                  searchPlaceholder={isAr ? "بحث بكود أو اسم مركز التكلفة..." : "Search cost centers..."}
                  clearable={true}
                />
              </div>
            </div>

            {/* Beneficiary Options */}
            <div className="pt-2 border-t border-[var(--border)] space-y-2">
              <div className="flex items-center gap-3">
                <span className="text-[var(--text-secondary)] font-semibold">{isAr ? "نوع الجهة المستفيدة:" : "Payee Type:"}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPartyType("supplier");
                      const supp = suppliers[0];
                      if (supp) {
                        setSupplierId(supp.id);
                        setPartyName(supp.nameAr);
                      }
                      setCustomerId("");
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                      partyType === "supplier" ? "bg-[var(--warning)] text-[var(--brand-on)] shadow" : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {isAr ? "1. مورد مسجل" : "1. Supplier"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPartyType("customer");
                      const cust = customers[0];
                      if (cust) {
                        setCustomerId(cust.id);
                        setPartyName(cust.nameAr);
                      }
                      setSupplierId("");
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                      partyType === "customer" ? "bg-[var(--warning)] text-[var(--brand-on)] shadow" : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {isAr ? "2. عميل مسجل" : "2. Customer"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPartyType("account");
                      setSupplierId("");
                      setCustomerId("");
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                      partyType === "account" ? "bg-[var(--warning)] text-[var(--brand-on)] shadow" : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {isAr ? "3. شجرة الحسابات" : "3. COA Account"}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {partyType === "supplier" && (
                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "اختيار المورد المستفيد:" : "Select Supplier:"}</label>
                    <SearchableSelect
                      options={supplierOptions}
                      value={supplierId}
                      onChange={val => {
                        setSupplierId(val);
                        const s = suppliers.find(item => item.id === val);
                        if (s) setPartyName(s.nameAr);
                      }}
                      placeholder={isAr ? "-- اختيار مورد --" : "-- Select Supplier --"}
                      searchPlaceholder={isAr ? "بحث بالاسم، الكود، أو الهاتف..." : "Search suppliers..."}
                      clearable={true}
                    />
                  </div>
                )}

                {partyType === "customer" && (
                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "اختيار العميل المستفيد:" : "Select Customer:"}</label>
                    <SearchableSelect
                      options={customerOptions}
                      value={customerId}
                      onChange={val => {
                        setCustomerId(val);
                        const c = customers.find(item => item.id === val);
                        if (c) setPartyName(c.nameAr);
                      }}
                      placeholder={isAr ? "-- اختيار عميل --" : "-- Select Customer --"}
                      searchPlaceholder={isAr ? "بحث بالاسم، الكود، أو الهاتف..." : "Search customers..."}
                      clearable={true}
                    />
                  </div>
                )}

                {partyType === "account" && (
                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "الحساب المدين المقابل (دليل الحسابات):" : "Debit Account (COA):"}</label>
                    <SearchableSelect
                      options={accountOptions}
                      value={accountId}
                      onChange={val => {
                        setAccountId(val);
                        const a = accounts.find(item => item.id === val);
                        if (a && !partyName) setPartyName(a.nameAr);
                      }}
                      placeholder={isAr ? "-- اختر الحساب المقابل --" : "-- Select Debit Account --"}
                      searchPlaceholder={isAr ? "بحث بكود أو اسم الحساب..." : "Search accounts..."}
                      clearable={true}
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "اسم المستفيد (يظهر على الشيك):" : "Payee Name:"}</label>
                  <input
                    type="text"
                    required
                    value={partyName}
                    onChange={e => setPartyName(e.target.value)}
                    placeholder={isAr ? "اسم المستفيد أو الجهة المنصرف لها..." : "Payee name..."}
                    className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-semibold focus:outline-none focus:border-[var(--brand)]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "البيان / ملاحظات السند:" : "Voucher Notes:"}</label>
              <input
                type="text"
                value={voucherNotes}
                onChange={e => setVoucherNotes(e.target.value)}
                placeholder={isAr ? "سداد مستحقات، دفعة مقدمة..." : "Notes..."}
                className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>

          {/* Dynamic Cheque Lines Table with Bank Drawn On per Cheque (Requirement 13 B & C) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                <CheckSquare className="w-4 h-4 text-[var(--warning)]" />
                <span>{isAr ? "شيكات أوراق الدفع التابعة لهذا السند (البنك محدد على مستوى كل شيك):" : "Payable Cheque Lines (Bank per line):"}</span>
              </label>
              <button
                type="button"
                onClick={handleAddCheckRow}
                className="flex items-center gap-1 px-3 py-1.5 bg-[var(--warning-subtle)] hover:opacity-90 text-[var(--warning)] hover:text-[var(--text-primary)] rounded-lg text-xs font-bold transition-all cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? "إضافة شيك آخر" : "Add Check"}</span>
              </button>
            </div>

            <div className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden p-2 space-y-2">
              {checkItems.map((chk, idx) => (
                <div key={chk.id} className="grid grid-cols-12 gap-2 bg-[var(--bg-surface)] p-2.5 rounded-[var(--radius-sm)] border border-[var(--border)] items-center">
                  <div className="col-span-1 text-center font-mono text-[var(--text-secondary)] text-xs">
                    {idx + 1}
                  </div>

                  <div className="col-span-3">
                    <label className="block text-[10px] text-[var(--text-secondary)] mb-0.5">{isAr ? "رقم الشيك *" : "Check # *"}</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 504021"
                      value={chk.checkNumber}
                      onChange={e => handleUpdateCheckRow(chk.id, "checkNumber", e.target.value)}
                      className="w-full bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-lg px-2.5 py-1.5 text-[var(--text-primary)] font-mono font-bold text-xs"
                    />
                  </div>

                  {/* Bank Drawn On at the Individual Cheque Level (Req 13 A & B) */}
                  <div className="col-span-3">
                    <label className="block text-[10px] text-[var(--text-secondary)] mb-0.5">{isAr ? "البنك المسحوب عليه *" : "Bank Drawn On *"}</label>
                    <input
                      type="text"
                      required
                      list={`create-payable-banks-${idx}`}
                      placeholder={isAr ? "اختر أو اكتب اسم البنك..." : "Select or type bank..."}
                      value={chk.bankName}
                      onChange={e => handleUpdateCheckRow(chk.id, "bankName", e.target.value)}
                      className="w-full bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-lg px-2.5 py-1.5 text-[var(--text-primary)] text-xs font-semibold"
                    />
                    <datalist id={`create-payable-banks-${idx}`}>
                      {availableBanks.map(b => <option key={b} value={b} />)}
                    </datalist>
                  </div>

                  <div className="col-span-2">
                    <label className="block text-[10px] text-[var(--text-secondary)] mb-0.5">{isAr ? "تاريخ الاستحقاق *" : "Due Date *"}</label>
                    <input
                      type="date"
                      required
                      value={chk.dueDate}
                      onChange={e => handleUpdateCheckRow(chk.id, "dueDate", e.target.value)}
                      className="w-full bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-lg px-2 py-1.5 text-[var(--text-primary)] font-mono text-xs"
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="block text-[10px] text-[var(--text-secondary)] mb-0.5">{isAr ? "المبلغ *" : "Amount *"}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      placeholder="0.00"
                      value={chk.amount || ""}
                      onChange={e => handleUpdateCheckRow(chk.id, "amount", parseFloat(e.target.value) || 0)}
                      className="w-full bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-lg px-2 py-1.5 text-[var(--warning)] font-mono font-bold text-xs"
                    />
                  </div>

                  <div className="col-span-1 flex items-center justify-center pt-3">
                    <button
                      type="button"
                      onClick={() => handleRemoveCheckRow(chk.id)}
                      disabled={checkItems.length <= 1}
                      className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--negative)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Real-time Total (Requirement 13 C) */}
          <div className="flex justify-between items-center p-3.5 bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)]">
            <div>
              <span className="text-xs text-[var(--text-secondary)] block">{isAr ? "إجمالي مبالغ سند صرف أ.د:" : "Total Payable Voucher Amount:"}</span>
              <span className="text-xs text-[var(--text-secondary)] font-mono">
                {checkItems.filter(c => c.amount > 0).length} {isAr ? "شيكات مدرجة" : "checks"}
              </span>
            </div>
            <div className="text-xl font-black font-mono text-[var(--warning)]">
              {formatCurrency(totalCreateVoucherAmount, organization.currency, locale)}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-[var(--radius-sm)] font-bold cursor-pointer"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2 bg-[var(--warning)] hover:opacity-90 text-[var(--brand-on)] rounded-[var(--radius-sm)] font-bold disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isAr ? "جاري الحفظ والترحيل..." : "Saving & Posting..."}</span>
                </>
              ) : (
                <span>{isAr ? "حفظ سند صرف أ.د وترحيل القيد المحاسبي" : "Save Payable Voucher & Post JE"}</span>
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Print Modal */}
      {printData && (
        <VoucherPrintModal
          isOpen={isPrintModalOpen}
          onClose={() => setIsPrintModalOpen(false)}
          voucher={printData}
        />
      )}
    </div>
  );
}
