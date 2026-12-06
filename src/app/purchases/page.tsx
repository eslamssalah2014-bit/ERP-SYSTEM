"use client";

import React, { useState, useMemo } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate, generateId } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { PurchaseInvoice, PurchaseInvoiceItem, InvoiceStatus } from "@/types/erp";
import {
  ShoppingBag,
  Plus,
  MagnifyingGlass as Search,
  Funnel as Filter,
  Eye,
  Printer,
  PencilSimple as Edit,
  CheckCircle as CheckCircle2,
  Trash as Trash2,
  Buildings as Building2,
  FileText,
  CalendarBlank as Calendar,
  User,
  Package,
  WarningCircle as AlertCircle,
  CircleNotch as Loader2,
  CurrencyDollar as DollarSign,
  Tag,
  Warning as AlertTriangle,
} from "@phosphor-icons/react";
import SearchableSelect, { SearchableOption } from "@/components/ui/SearchableSelect";
import DocumentPrintViewModal from "@/components/ui/DocumentPrintViewModal";

export default function PurchasesPage() {
  const {
    purchaseInvoices, suppliers, products, warehouses,
    createPurchaseInvoice, updatePurchaseInvoice, deletePurchaseInvoice,
    organization, activeBranchId, currentUser, locale, showToast,
    isLoadingData, hasPermission
  } = useERP();

  const isAr = locale === "ar";
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "paid" | "unpaid" | "partially_paid">("all");
  
  // Modals state
  const [selectedInvoice, setSelectedInvoice] = useState<PurchaseInvoice | null>(null);
  const [printInvoice, setPrintInvoice] = useState<PurchaseInvoice | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<PurchaseInvoice | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState<PurchaseInvoice | null>(null);
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form State (for Create & Edit)
  const [supplierId, setSupplierId] = useState("");
  const [supplierInvoiceRef, setSupplierInvoiceRef] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split("T")[0]);
  const [warehouseId, setWarehouseId] = useState("");
  const [discountType, setDiscountType] = useState<"percentage" | "fixed">("percentage");
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<InvoiceStatus>("unpaid");
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [items, setItems] = useState<Omit<PurchaseInvoiceItem, "id">[]>([]);

  // Searchable Select Options (Requirement 6)
  const supplierOptions = useMemo<SearchableOption[]>(() => {
    return suppliers.map(s => ({
      value: s.id,
      label: s.nameAr,
      code: s.code || (s.taxNumber ? `ضريبة: ${s.taxNumber}` : undefined),
      subtitle: s.mobile || s.email || undefined,
      badge: isAr ? "مورد" : "Supplier",
      badgeColor: "bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)]",
    }));
  }, [suppliers, isAr]);

  const warehouseOptions = useMemo<SearchableOption[]>(() => {
    return warehouses.map(w => ({
      value: w.id,
      label: w.nameAr,
      code: w.code,
      subtitle: isAr ? (w.isDefault ? "المستودع الافتراضي" : "مستودع فرعي") : (w.isDefault ? "Default" : "Secondary"),
      badge: w.isDefault ? (isAr ? "افتراضي" : "Default") : undefined,
      badgeColor: "bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)]",
    }));
  }, [warehouses, isAr]);

  const productOptions = useMemo<SearchableOption[]>(() => {
    return products.map(p => ({
      value: p.id,
      label: isAr ? p.nameAr : (p.nameEn || p.nameAr),
      code: p.sku,
      subtitle: `${p.costPrice} ${organization.currency}`,
      badge: `${p.costPrice} ج.م`,
      badgeColor: "bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)]",
    }));
  }, [products, organization.currency, isAr]);

  // Filter only standard purchase invoices (exclude purchase orders)
  const invoicesList = useMemo(() => {
    return purchaseInvoices.filter(inv => (inv.invoiceType || "purchase_invoice") !== "purchase_order");
  }, [purchaseInvoices]);

  // Metrics
  const metrics = useMemo(() => {
    const totalPurchases = invoicesList.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
    const totalPaid = invoicesList.reduce((sum, inv) => sum + (Number(inv.paidAmount) || 0), 0);
    const totalDue = invoicesList.reduce((sum, inv) => sum + (Number(inv.dueAmount) || 0), 0);
    const count = invoicesList.length;
    return { totalPurchases, totalPaid, totalDue, count };
  }, [invoicesList]);

  // Open Add Modal
  const handleOpenAddModal = () => {
    setFormError(null);
    setEditingInvoice(null);
    const defaultWh = warehouses.find(w => w.isDefault)?.id || warehouses[0]?.id || "";

    setSupplierId("");
    setWarehouseId(defaultWh);
    setDate(new Date().toISOString().split("T")[0]);
    setDueDate(new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split("T")[0]);
    setSupplierInvoiceRef("");
    setDiscountType("percentage");
    setDiscountValue(0);
    setStatus("unpaid");
    setPaidAmount(0);
    setNotes("");
    setItems([]);
    setIsAddModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEditModal = (invoice: PurchaseInvoice) => {
    setFormError(null);
    setEditingInvoice(invoice);
    setSupplierId(invoice.supplierId || "");
    setWarehouseId(invoice.warehouseId || warehouses[0]?.id || "");
    setDate(invoice.date || new Date().toISOString().split("T")[0]);
    setDueDate(invoice.dueDate || invoice.date || new Date().toISOString().split("T")[0]);
    setSupplierInvoiceRef(invoice.supplierInvoiceRef || "");
    setDiscountType(invoice.discountType || "percentage");
    setDiscountValue(invoice.discountValue || 0);
    setStatus(invoice.status || "unpaid");
    setPaidAmount(invoice.paidAmount || 0);
    setNotes(invoice.notes || "");

    const invHasZeroTax = (Number(invoice.taxTotal) || 0) <= 0;
    const invoiceItems = (invoice.items || []).map(it => {
      const itemTaxAmt = Number(it.taxAmount) || 0;
      const effectiveTaxRate = (invHasZeroTax && itemTaxAmt <= 0) ? 0 : Number(it.taxRate ?? 0);
      return {
        productId: it.productId,
        productName: it.productName,
        warehouseId: it.warehouseId || invoice.warehouseId || warehouses[0]?.id || "",
        quantity: it.quantity,
        unitCost: it.unitCost,
        discountPercent: it.discountPercent || 0,
        discountAmount: it.discountAmount || 0,
        taxRate: effectiveTaxRate,
        taxAmount: effectiveTaxRate === 0 ? 0 : itemTaxAmt,
        total: (Number(it.unitCost) || 0) * (Number(it.quantity) || 1) + (effectiveTaxRate === 0 ? 0 : itemTaxAmt),
      };
    });
    setItems(invoiceItems);
    setIsAddModalOpen(true);
  };

  // Add Item Line
  const handleAddItem = () => {
    const currentWh = warehouseId || warehouses[0]?.id || "";
    setItems(prev => [
      ...prev,
      {
        productId: "",
        productName: "",
        warehouseId: currentWh,
        quantity: 1,
        unitCost: 0,
        discountPercent: 0,
        discountAmount: 0,
        taxRate: organization.defaultVatRate,
        taxAmount: 0,
        total: 0,
      }
    ]);
  };

  // Select Product in Line
  const handleSelectProduct = (index: number, prodId: string) => {
    const prod = products.find(p => p.id === prodId);
    if (!prod) return;

    setItems(prev => {
      const updated = [...prev];
      const current = { ...updated[index] };
      current.productId = prod.id;
      current.productName = isAr ? prod.nameAr : prod.nameEn;
      current.unitCost = prod.costPrice || 0;
      current.taxRate = (prod.taxRate !== undefined && prod.taxRate !== null && !isNaN(Number(prod.taxRate)))
        ? Number(prod.taxRate)
        : (organization.defaultVatRate || 0);

      const lineSubtotal = current.unitCost * current.quantity;
      current.taxAmount = (lineSubtotal * current.taxRate) / 100;
      current.total = lineSubtotal + current.taxAmount;

      updated[index] = current;
      return updated;
    });
  };

  // Update Line Item
  const handleUpdateItem = (index: number, field: string, value: any) => {
    setItems(prev => {
      const updated = [...prev];
      const current = { ...updated[index] };

      if (field === "quantity") {
        current.quantity = Math.max(1, parseInt(value) || 1);
      } else if (field === "unitCost") {
        current.unitCost = Math.max(0, parseFloat(value) || 0);
      } else if (field === "taxRate") {
        current.taxRate = Math.max(0, parseFloat(value) || 0);
      }

      const lineSubtotal = current.unitCost * current.quantity;
      current.taxAmount = (lineSubtotal * current.taxRate) / 100;
      current.total = lineSubtotal + current.taxAmount;

      updated[index] = current;
      return updated;
    });
  };

  const handleRemoveItem = (index: number) => {
    setItems(prev => prev.filter((_, i) => i !== index));
  };

  // Live Recalculations
  const itemsSubtotal = useMemo(() => {
    return items.reduce((sum, item) => sum + (item.unitCost * item.quantity), 0);
  }, [items]);

  const calculatedDiscountTotal = useMemo(() => {
    if (discountType === "percentage") {
      const pct = Math.min(100, Math.max(0, Number(discountValue) || 0));
      return (itemsSubtotal * pct) / 100;
    } else {
      return Math.min(itemsSubtotal, Math.max(0, Number(discountValue) || 0));
    }
  }, [itemsSubtotal, discountType, discountValue]);

  const netSubtotal = Math.max(0, itemsSubtotal - calculatedDiscountTotal);

  const calculatedTaxTotal = useMemo(() => {
    if (itemsSubtotal <= 0) return 0;
    const discountRatio = itemsSubtotal > 0 ? netSubtotal / itemsSubtotal : 1;
    return items.reduce((sum, item) => {
      const discountedLine = (item.unitCost * item.quantity) * discountRatio;
      return sum + (discountedLine * item.taxRate) / 100;
    }, 0);
  }, [items, itemsSubtotal, netSubtotal]);

  const grandTotal = netSubtotal + calculatedTaxTotal;
  const calculatedDueAmount = Math.max(0, grandTotal - (Number(paidAmount) || 0));

  // Handle Save / Submit (Create or Edit)
  const handleSubmitInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const supp = suppliers.find(s => s.id === supplierId);
    if (!supp) {
      setFormError(isAr ? "يرجى اختيار المورد أولاً من القائمة" : "Please select a supplier first");
      return;
    }

    if (items.length === 0) {
      setFormError(isAr ? "يرجى إضافة صنف واحد على الأقل للفاتورة" : "Please add at least one line item");
      return;
    }

    if (items.some(it => !it.productId)) {
      setFormError(isAr ? "يرجى تحديد كافة الأصناف في بنود الفاتورة" : "Please select a product for all items");
      return;
    }

    setIsSubmitting(true);

    try {
      if (editingInvoice) {
        // UPDATE MODE
        await updatePurchaseInvoice(editingInvoice.id, {
          supplierId: supp.id,
          supplierName: supp.nameAr,
          supplierTaxNumber: supp.taxNumber,
          supplierInvoiceRef: supplierInvoiceRef || undefined,
          warehouseId: warehouseId || warehouses[0]?.id || "00000000-0000-0000-0000-000000000004",
          date,
          dueDate,
          status,
          items: items.map(item => ({ ...item, id: generateId() })),
          subtotal: itemsSubtotal,
          discountType,
          discountValue,
          discountTotal: calculatedDiscountTotal,
          taxTotal: calculatedTaxTotal,
          grandTotal,
          paidAmount: Number(paidAmount) || 0,
          dueAmount: calculatedDueAmount,
          notes: notes || "فاتورة مشتريات معتمدة",
        });

        setIsAddModalOpen(false);
        setEditingInvoice(null);
        showToast(isAr ? `تم تحديث فاتورة المشتريات ${editingInvoice.invoiceNumber} بنجاح` : "Purchase invoice updated successfully", "success");
      } else {
        // CREATE MODE
        const currentYear = new Date().getFullYear();
        const yearPrefix = `PINV-${currentYear}-`;
        let maxSeq = 0;
        invoicesList.forEach(inv => {
          if (inv.invoiceNumber?.startsWith(yearPrefix)) {
            const n = parseInt(inv.invoiceNumber.substring(yearPrefix.length), 10);
            if (!isNaN(n) && n > maxSeq) maxSeq = n;
          }
        });
        const invoiceNumber = `${yearPrefix}${(maxSeq + 1).toString().padStart(4, "0")}`;

        const created = await createPurchaseInvoice({
          organizationId: organization.id,
          branchId: activeBranchId,
          invoiceType: "purchase_invoice",
          invoiceNumber,
          supplierInvoiceRef: supplierInvoiceRef || undefined,
          date,
          dueDate,
          supplierId: supp.id,
          supplierName: supp.nameAr,
          supplierTaxNumber: supp.taxNumber,
          warehouseId: warehouseId || warehouses[0]?.id || "00000000-0000-0000-0000-000000000004",
          status,
          items: items.map(item => ({ ...item, id: generateId() })),
          subtotal: itemsSubtotal,
          discountType,
          discountValue,
          discountTotal: calculatedDiscountTotal,
          taxTotal: calculatedTaxTotal,
          grandTotal,
          paidAmount: Number(paidAmount) || 0,
          dueAmount: calculatedDueAmount,
          notes: notes || (isAr ? "فاتورة مشتريات واستلام مخزني" : "Standard Purchase Invoice"),
          createdBy: currentUser.name,
        });

        setIsAddModalOpen(false);
        setSelectedInvoice(created);
        showToast(isAr ? `تم تسجيل فاتورة المشتريات (${invoiceNumber}) وتوريد المخزن بنجاح` : "Purchase invoice registered successfully", "success");
      }
    } catch (err: any) {
      console.error("Failed to save purchase invoice:", err);
      const errMsg = err?.message || (isAr ? "فشل حفظ فاتورة المشتريات" : "Failed to save purchase invoice");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Delete Invoice
  const handleConfirmDelete = async () => {
    if (!deletingInvoice) return;
    setIsSubmitting(true);
    try {
      await deletePurchaseInvoice(deletingInvoice.id);
      setDeletingInvoice(null);
      showToast(isAr ? `تم حذف فاتورة المشتريات ${deletingInvoice.invoiceNumber} نهائياً` : "Invoice permanently deleted", "success");
    } catch (err: any) {
      console.error("Failed to delete purchase invoice:", err);
      showToast(err?.message || (isAr ? "فشل حذف الفاتورة" : "Failed to delete"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filtered List
  const filteredInvoices = invoicesList.filter(inv => {
    if (statusFilter !== "all" && inv.status !== statusFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (inv.invoiceNumber || "").toLowerCase().includes(q) || (inv.supplierName || "").includes(q) || (inv.supplierInvoiceRef || "").includes(q);
    }
    return true;
  });

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={8} summaryCards={4} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <ShoppingBag className="w-6 h-6 text-[var(--brand)]" />
            <span>{isAr ? "فواتير المشتريات والتوريد" : "Purchase Invoices"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr ? "تسجيل وإدارة فواتير المشتريات وتوريد المخزون التلقائي وحسابات الموردين" : "Manage vendor purchase invoices with automatic stock increment and AP entries"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleOpenAddModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? "تسجيل فاتورة مشتريات جديدة" : "New Purchase Invoice"}</span>
          </button>
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <div className="text-xs text-[var(--text-secondary)] font-bold mb-1">{isAr ? "إجمالي الفواتير المسجلة" : "Total Invoices"}</div>
          <div className="text-xl font-extrabold text-[var(--text-primary)] font-mono">{metrics.count}</div>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <div className="text-xs text-[var(--text-secondary)] font-bold mb-1">{isAr ? "إجمالي المشتريات" : "Total Purchases"}</div>
          <div className="text-xl font-extrabold text-[var(--brand)] font-mono">{formatCurrency(metrics.totalPurchases, organization.currency, locale)}</div>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <div className="text-xs text-[var(--text-secondary)] font-bold mb-1">{isAr ? "المبالغ المسددة للموردين" : "Total Paid"}</div>
          <div className="text-xl font-extrabold text-[var(--positive)] font-mono">{formatCurrency(metrics.totalPaid, organization.currency, locale)}</div>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <div className="text-xs text-[var(--text-secondary)] font-bold mb-1">{isAr ? "المبالغ المستحقة (المتبقية)" : "Total Due"}</div>
          <div className="text-xl font-extrabold text-[var(--warning)] font-mono">{formatCurrency(metrics.totalDue, organization.currency, locale)}</div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setStatusFilter("all")}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer ${
              statusFilter === "all" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {isAr ? "الكل" : "All"} ({invoicesList.length})
          </button>
          <button
            onClick={() => setStatusFilter("paid")}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer ${
              statusFilter === "paid" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {isAr ? "مسددة" : "Paid"} ({invoicesList.filter(i => i.status === "paid").length})
          </button>
          <button
            onClick={() => setStatusFilter("unpaid")}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer ${
              statusFilter === "unpaid" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {isAr ? "غير مسددة (آجلة)" : "Unpaid"} ({invoicesList.filter(i => i.status === "unpaid").length})
          </button>
          <button
            onClick={() => setStatusFilter("partially_paid")}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer ${
              statusFilter === "partially_paid" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {isAr ? "مسددة جزئياً" : "Partially Paid"} ({invoicesList.filter(i => i.status === "partially_paid").length})
          </button>
        </div>

        <div className="relative min-w-[260px]">
          <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
          <input
            type="text"
            placeholder={isAr ? "بحث برقم الفاتورة أو اسم المورد..." : "Search invoice number or supplier..."}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-3 pr-9 py-2 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                <th className="p-3.5 rounded-r-lg">#</th>
                <th className="p-3.5">{isAr ? "رقم الفاتورة" : "Invoice No"}</th>
                <th className="p-3.5">{isAr ? "المورد" : "Supplier"}</th>
                <th className="p-3.5">{isAr ? "رقم فاتورة المورد" : "Supplier Ref"}</th>
                <th className="p-3.5">{isAr ? "تاريخ الفاتورة" : "Date"}</th>
                <th className="p-3.5 text-center font-mono">{isAr ? "الإجمالي قبل الضريبة" : "Subtotal"}</th>
                <th className="p-3.5 text-center font-mono">{isAr ? "الضريبة (14%)" : "Tax (14%)"}</th>
                <th className="p-3.5 text-center font-mono">{isAr ? "الصافي الإجمالي" : "Grand Total"}</th>
                <th className="p-3.5 text-center">{isAr ? "حالة السداد" : "Status"}</th>
                <th className="p-3.5 rounded-l-lg text-center">{isAr ? "الإجراءات" : "Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-12 text-center text-[var(--text-secondary)] font-bold">
                    {isAr ? "لا توجد فواتير مشتريات مسجلة." : "No purchase invoices found."}
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv, idx) => (
                  <tr key={inv.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                    <td className="p-3.5 text-[var(--text-secondary)] font-mono">{idx + 1}</td>
                    <td className="p-3.5 font-bold text-[var(--text-primary)] font-mono flex items-center gap-1.5">
                      <ShoppingBag className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
                      <span>{inv.invoiceNumber}</span>
                    </td>
                    <td className="p-3.5 text-[var(--text-primary)]">
                      <div className="font-bold">{inv.supplierName}</div>
                      {inv.supplierTaxNumber && (
                        <div className="text-[10px] text-[var(--text-secondary)] font-mono">{inv.supplierTaxNumber}</div>
                      )}
                    </td>
                    <td className="p-3.5 text-[var(--text-secondary)] font-mono">{inv.supplierInvoiceRef || "—"}</td>
                    <td className="p-3.5 text-[var(--text-secondary)] font-mono">{formatDate(inv.date, locale)}</td>
                    <td className="p-3.5 text-center font-mono text-[var(--text-primary)]">
                      {formatCurrency(inv.subtotal - (inv.discountTotal || 0), organization.currency, locale)}
                    </td>
                    <td className="p-3.5 text-center font-mono text-[var(--text-secondary)]">
                      {formatCurrency(inv.taxTotal, organization.currency, locale)}
                    </td>
                    <td className="p-3.5 text-center font-mono font-bold text-[var(--brand)]">
                      {formatCurrency(inv.grandTotal, organization.currency, locale)}
                    </td>
                    <td className="p-3.5 text-center">
                      <span className={`px-2.5 py-1 rounded-[var(--radius-sm)] font-bold border text-[11px] ${
                        inv.status === "paid"
                          ? "bg-[var(--positive-subtle)] text-[var(--positive)] border-[var(--border-strong)]"
                          : inv.status === "partially_paid"
                          ? "bg-[var(--warning-subtle)] text-[var(--warning)] border-[var(--warning)]"
                          : "bg-[var(--negative-subtle)] text-[var(--negative)] border-[var(--negative)]"
                      }`}>
                        {inv.status === "paid" ? (isAr ? "مسددة" : "Paid") : inv.status === "partially_paid" ? (isAr ? "جزئي" : "Partial") : (isAr ? "آجلة / غير مسددة" : "Unpaid")}
                      </span>
                    </td>
                    <td className="p-3.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setSelectedInvoice(inv)}
                          title={isAr ? "معاينة الفاتورة" : "View Details"}
                          className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-lg transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setPrintInvoice(inv)}
                          title={isAr ? "طباعة الفاتورة" : "Print"}
                          className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--brand-subtle)] text-[var(--brand)] rounded-lg transition-colors cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleOpenEditModal(inv)}
                          title={isAr ? "تعديل الفاتورة" : "Edit"}
                          className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--brand-subtle)] text-[var(--brand)] rounded-lg transition-colors cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeletingInvoice(inv)}
                          title={isAr ? "حذف الفاتورة" : "Delete"}
                          className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--negative-subtle)] text-[var(--negative)] rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE & EDIT PURCHASE INVOICE MODAL */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmitting && setIsAddModalOpen(false)}
        title={
          editingInvoice
            ? (isAr ? `تعديل فاتورة المشتريات (${editingInvoice.invoiceNumber})` : `Edit Purchase Invoice (${editingInvoice.invoiceNumber})`)
            : (isAr ? "تسجيل فاتورة مشتريات وتوريد مخزن" : "New Purchase Invoice")
        }
        size="6xl"
      >
        <form onSubmit={handleSubmitInvoice} className="space-y-4">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                {isAr ? "المورد *" : "Supplier *"}
              </label>
              <SearchableSelect
                options={supplierOptions}
                value={supplierId}
                onChange={(val) => setSupplierId(val)}
                placeholder={isAr ? "-- اختر المورد --" : "-- Select Supplier --"}
                searchPlaceholder={isAr ? "ابحث بالاسم، الكود، أو الضريبة..." : "Search supplier..."}
                isAr={isAr}
                required={true}
                clearable={false}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                {isAr ? "مستودع الاستلام *" : "Warehouse *"}
              </label>
              <SearchableSelect
                options={warehouseOptions}
                value={warehouseId}
                onChange={(val) => setWarehouseId(val)}
                placeholder={isAr ? "-- اختر المستودع --" : "-- Select Warehouse --"}
                searchPlaceholder={isAr ? "ابحث باسم أو كود المستودع..." : "Search warehouse..."}
                isAr={isAr}
                required={true}
                clearable={false}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                {isAr ? "رقم فاتورة المورد (اختياري)" : "Supplier Invoice Ref"}
              </label>
              <input
                type="text"
                placeholder={isAr ? "مثال: INV-SUP-901" : "e.g. INV-SUP-901"}
                value={supplierInvoiceRef}
                onChange={(e) => setSupplierInvoiceRef(e.target.value)}
                className="w-full px-3 py-2 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                {isAr ? "تاريخ الفاتورة" : "Invoice Date"}
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                {isAr ? "تاريخ الاستحقاق" : "Due Date"}
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                {isAr ? "حالة السداد" : "Payment Status"}
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full px-3 py-2 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              >
                <option value="unpaid">{isAr ? "غير مسددة (آجلة)" : "Unpaid"}</option>
                <option value="paid">{isAr ? "مسددة بالكامل (نقداً)" : "Paid in Full"}</option>
                <option value="partially_paid">{isAr ? "مسددة جزئياً" : "Partially Paid"}</option>
              </select>
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-[var(--brand)]" />
                <span>{isAr ? "أصناف وبنود التوريد" : "Purchase Items"}</span>
              </h3>
              <button
                type="button"
                onClick={handleAddItem}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--brand-subtle)] text-[var(--brand)] hover:bg-[var(--brand-hover)] rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? "إضافة صنف" : "Add Item"}</span>
              </button>
            </div>

            <div className="border border-[var(--border)] rounded-[var(--radius-md)] overflow-visible bg-[var(--bg-subtle)]">
              {items.length === 0 ? (
                <div className="p-6 text-center text-[var(--text-secondary)] text-xs font-bold">
                  {isAr ? "لم يتم إضافة أصناف بعد. اضغط على 'إضافة صنف' لإدراج صنف في الفاتورة." : "No items added yet."}
                </div>
              ) : (
                <table className="w-full text-xs text-right">
                  <thead>
                    <tr className="bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold border-b border-[var(--border-strong)]">
                      <th className="p-3 w-[44%] min-w-[300px]">{isAr ? "الصنف (ابحث بالاسم أو الكود)" : "Product"}</th>
                      <th className="p-3 text-center w-24">{isAr ? "الكمية" : "Qty"}</th>
                      <th className="p-3 text-center w-32">{isAr ? "سعر الشراء" : "Unit Cost"}</th>
                      <th className="p-3 text-center w-36">{isAr ? "الضريبة %" : "VAT %"}</th>
                      <th className="p-3 text-center w-36">{isAr ? "الإجمالي" : "Total"}</th>
                      <th className="p-3 text-center w-12"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {items.map((item, idx) => (
                      <tr key={idx} className="hover:bg-[var(--bg-subtle)]">
                        <td className="p-2.5">
                          <SearchableSelect
                            options={productOptions}
                            value={item.productId}
                            onChange={(val) => handleSelectProduct(idx, val)}
                            placeholder={isAr ? "-- اختر أو ابحث عن الصنف --" : "-- Select Product --"}
                            searchPlaceholder={isAr ? "ابحث باسم الصنف أو الكود..." : "Search SKU or name..."}
                            isAr={isAr}
                            required={true}
                            clearable={false}
                          />
                        </td>

                        <td className="p-2.5">
                          <input
                            type="number"
                            min="1"
                            placeholder={isAr ? "الكمية" : "Qty"}
                            value={item.quantity}
                            onChange={(e) => handleUpdateItem(idx, "quantity", e.target.value)}
                            className="w-full px-2.5 py-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] font-mono text-center focus:outline-none focus:border-[var(--brand)]"
                          />
                        </td>

                        <td className="p-2.5">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder={isAr ? "سعر الشراء" : "Cost"}
                            value={item.unitCost}
                            onChange={(e) => handleUpdateItem(idx, "unitCost", e.target.value)}
                            className="w-full px-2.5 py-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] font-mono text-center focus:outline-none focus:border-[var(--brand)]"
                          />
                        </td>

                        <td className="p-2.5">
                          <select
                            value={item.taxRate}
                            onChange={(e) => handleUpdateItem(idx, "taxRate", Number(e.target.value))}
                            className="w-full px-2.5 py-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
                          >
                            <option value={0}>{isAr ? "0% بدون ضريبة" : "0% No Tax"}</option>
                            <option value={14}>14% (مصر)</option>
                            <option value={15}>15% (السعودية)</option>
                            <option value={5}>5% (الإمارات)</option>
                          </select>
                        </td>

                        <td className="p-2.5 text-center font-mono font-bold text-[var(--brand)] text-xs whitespace-nowrap">
                          {formatCurrency(item.total, organization.currency, locale)}
                        </td>

                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            className="p-1.5 text-[var(--negative)] hover:bg-[var(--negative-subtle)] rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Discount & Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <label className="block text-xs font-bold text-[var(--text-primary)] mb-1">
                    {isAr ? "نوع الخصم المكتسب" : "Discount Type"}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDiscountType("percentage")}
                      className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer ${
                        discountType === "percentage" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      % نسبة
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType("fixed")}
                      className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer ${
                        discountType === "fixed" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      مبلغ ثابت
                    </button>
                  </div>
                </div>

                <div className="w-32">
                  <label className="block text-xs font-bold text-[var(--text-primary)] mb-1">
                    {isAr ? "قيمة الخصم" : "Discount"}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-1.5 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] font-mono text-center focus:outline-none focus:border-[var(--brand)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-primary)] mb-1">
                  {isAr ? "ملاحظات الفاتورة" : "Notes"}
                </label>
                <input
                  type="text"
                  placeholder={isAr ? "تفاصيل إضافية عن التوريد..." : "Remarks..."}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-1.5 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
            </div>

            <div className="space-y-2 text-xs divide-y divide-[var(--border)]">
              <div className="flex justify-between py-1 text-[var(--text-secondary)]">
                <span>{isAr ? "إجمالي البنود:" : "Items Subtotal:"}</span>
                <span className="font-mono text-[var(--text-primary)]">{formatCurrency(itemsSubtotal, organization.currency, locale)}</span>
              </div>
              <div className="flex justify-between py-1 text-[var(--negative)]">
                <span>{isAr ? "قيمة الخصم المكتسب:" : "Discount Amount:"}</span>
                <span className="font-mono">-{formatCurrency(calculatedDiscountTotal, organization.currency, locale)}</span>
              </div>
              <div className="flex justify-between py-1 text-[var(--text-secondary)]">
                <span>
                  {isAr
                    ? `ضريبة القيمة المضافة (${calculatedTaxTotal <= 0 ? 0 : (items[0]?.taxRate ?? organization.defaultVatRate)}%):`
                    : `VAT (${calculatedTaxTotal <= 0 ? 0 : (items[0]?.taxRate ?? organization.defaultVatRate)}%):`}
                </span>
                <span className="font-mono text-[var(--text-primary)]">+{formatCurrency(calculatedTaxTotal, organization.currency, locale)}</span>
              </div>
              <div className="flex justify-between py-2 font-bold text-sm text-[var(--brand)]">
                <span>{isAr ? "الصافي الإجمالي المستحق:" : "Grand Total:"}</span>
                <span className="font-mono">{formatCurrency(grandTotal, organization.currency, locale)}</span>
              </div>
            </div>
          </div>

          {/* Form Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsAddModalOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-6 py-2 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{editingInvoice ? (isAr ? "تحديث الفاتورة" : "Update Invoice") : (isAr ? "تسجيل وتوريد الفاتورة" : "Register Invoice")}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* DELETE CONFIRM MODAL */}
      <Modal
        isOpen={!!deletingInvoice}
        onClose={() => !isSubmitting && setDeletingInvoice(null)}
        title={isAr ? "تأكيد حذف فاتورة المشتريات" : "Confirm Deletion"}
        size="md"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-4 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-md)] text-[var(--negative)]">
            <AlertTriangle className="w-8 h-8 shrink-0" />
            <div className="text-xs">
              <p className="font-bold text-sm mb-0.5">{isAr ? "تحذير: حذف فاتورة مشتريات" : "Warning: Irreversible action"}</p>
              <p>{isAr ? `سيتم حذف الفاتورة رقم (${deletingInvoice?.invoiceNumber}) وكافة القيود وحركات المخزن المرتبطة بها.` : `Invoice ${deletingInvoice?.invoiceNumber} and all linked records will be deleted.`}</p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setDeletingInvoice(null)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer"
            >
              {isAr ? "تراجع" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleConfirmDelete}
              className="flex items-center gap-2 px-5 py-2 bg-[var(--negative)] hover:opacity-90 text-[var(--brand-on)] rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isAr ? "نعم، حذف الفاتورة" : "Yes, Delete"}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* VIEW & PRINT DETAILS MODAL */}
      {(selectedInvoice || printInvoice) && (
        <DocumentPrintViewModal
          documentData={{
            id: (selectedInvoice || printInvoice)!.id,
            documentNumber: (selectedInvoice || printInvoice)!.invoiceNumber,
            documentTitleAr: "فاتورة مشتريات وتوريد مخزني",
            documentTitleEn: "Purchase Invoice",
            date: (selectedInvoice || printInvoice)!.date,
            dueDate: (selectedInvoice || printInvoice)!.dueDate,
            partyLabelAr: "بيانات المورد",
            partyLabelEn: "Supplier",
            partyId: (selectedInvoice || printInvoice)!.supplierId,
            partyName: (selectedInvoice || printInvoice)!.supplierName,
            partyTaxNumber: (selectedInvoice || printInvoice)!.supplierTaxNumber,
            partyType: "supplier",
            items: (selectedInvoice || printInvoice)!.items || [],
            subtotal: (selectedInvoice || printInvoice)!.subtotal,
            discountTotal: (selectedInvoice || printInvoice)!.discountTotal,
            taxTotal: (selectedInvoice || printInvoice)!.taxTotal,
            grandTotal: (selectedInvoice || printInvoice)!.grandTotal,
            dueAmount: (selectedInvoice || printInvoice)!.dueAmount,
            notes: (selectedInvoice || printInvoice)!.notes,
          }}
          isOpen={true}
          onClose={() => {
            setSelectedInvoice(null);
            setPrintInvoice(null);
          }}
        />
      )}
    </div>
  );
}
