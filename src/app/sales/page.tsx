"use client";

import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useERP } from "@/context/erp-context";
import {
  cn,
  formatCurrency,
  formatDate,
  formatNumber,
  generateId,
  getCurrencyLabel,
} from "@/lib/utils";
import ZatcaInvoiceModal from "@/components/ui/ZatcaInvoiceModal";
import SearchableSelect, { SearchableOption } from "@/components/ui/SearchableSelect";
import { Button } from "@/components/ui/primitives/Button";
import { Input, Select, FieldLabel, FieldError } from "@/components/ui/primitives/Input";
import { Badge } from "@/components/ui/primitives/Badge";
import { DataTable, DataTableColumn } from "@/components/ui/primitives/DataTable";
import { Drawer } from "@/components/ui/primitives/Drawer";
import { ConfirmDialog } from "@/components/ui/primitives/ConfirmDialog";
import { Amount, BdiCode, DateInput } from "@/components/ui/primitives/Numeric";
import { DateRangePicker } from "@/components/ui/primitives/DateRangePicker";
import {
  PageHeader,
  CopyableCode,
  ChangedNumber,
} from "@/components/ui/primitives/BrandMotifs";
import {
  SummaryStrip,
  DistributionBar,
  SmartViews,
  DetailDrawer,
  PaymentProgress,
} from "@/components/ui/primitives/InsightPrimitives";
import {
  daysBetween,
  formatRelativeDate,
  getDateGroupBucket,
  getDateGroupTitle,
} from "@/lib/format-human";
import { SalesInvoice, SalesInvoiceItem, InvoiceStatus } from "@/types/erp";
import {
  Plus,
  MagnifyingGlass,
  Eye,
  Printer,
  PencilSimple,
  Trash,
  X,
  CheckCircle,
  CaretDown,
  ListBullets,
  CalendarBlank,
} from "@phosphor-icons/react";

type StatusFilter = "all" | "due_today" | "overdue" | "unpaid" | "paid";

export default function SalesInvoicesPage() {
  const {
    salesInvoices,
    customers,
    products,
    warehouses,
    users,
    createSalesInvoice,
    updateSalesInvoice,
    deleteSalesInvoice,
    organization,
    activeBranchId,
    currentUser,
    locale,
    showToast,
    isLoadingData,
  } = useERP();

  const isAr = locale === "ar";
  const currLabel = getCurrencyLabel(organization.currency, locale);

  // Filters & URL-synced Smart Views
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [warehouseFilter, setWarehouseFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [groupByDate, setGroupByDate] = useState<boolean>(true);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Modals / Drawer state
  const [drawerInvoice, setDrawerInvoice] = useState<SalesInvoice | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<SalesInvoice | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<SalesInvoice | null>(null);
  const [formDirty, setFormDirty] = useState(false);
  const [pendingSaveConfirm, setPendingSaveConfirm] = useState(false);
  const [deletingInvoice, setDeletingInvoice] = useState<SalesInvoice | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Invoice form state
  const [customerId, setCustomerId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [dueDate, setDueDate] = useState(
    new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split("T")[0]
  );
  const [warehouseId, setWarehouseId] = useState("");
  const [discountType, setDiscountType] = useState<"percentage" | "fixed">("percentage");
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<InvoiceStatus>("unpaid");
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [items, setItems] = useState<Omit<SalesInvoiceItem, "id">[]>([]);

  // Read URL smart view & search query (supports Smart Ctrl+K search intents!)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const st = params.get("status") as StatusFilter | null;
    const q = params.get("q");
    if (st && ["all", "due_today", "overdue", "unpaid", "paid"].includes(st)) {
      setStatusFilter(st);
    }
    if (q) setSearchQuery(q);
  }, []);

  const handleStatusChange = (next: StatusFilter) => {
    setStatusFilter(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "all") url.searchParams.delete("status");
      else url.searchParams.set("status", next);
      window.history.replaceState({}, "", url.toString());
    }
  };

  const customerOptions = useMemo<SearchableOption[]>(
    () =>
      customers.map((c) => ({
        value: c.id,
        label: isAr ? c.nameAr : c.nameEn || c.nameAr,
        code: c.code || undefined,
        subtitle: c.taxNumber
          ? `${isAr ? "ضريبة" : "VAT"}: ${c.taxNumber}`
          : c.mobile || c.email || undefined,
      })),
    [customers, isAr]
  );

  const warehouseOptions = useMemo<SearchableOption[]>(
    () =>
      warehouses.map((w) => ({
        value: w.id,
        label: isAr ? w.nameAr : w.nameEn || w.nameAr,
        code: w.code,
        badge: w.isDefault ? (isAr ? "افتراضي" : "Default") : undefined,
      })),
    [warehouses, isAr]
  );

  const productOptions = useMemo<SearchableOption[]>(
    () =>
      products.map((p) => {
        const stockQty = warehouseId
          ? Number(p.warehouseStock?.[warehouseId] ?? 0)
          : Object.values(p.warehouseStock || {}).reduce((a, b) => a + Number(b || 0), 0);
        return {
          value: p.id,
          label: isAr ? p.nameAr : p.nameEn || p.nameAr,
          code: p.sku,
          subtitle: `${isAr ? "المتاح" : "Stock"}: ${formatNumber(stockQty)}`,
          badge: formatCurrency(p.sellingPrice, organization.currency, locale),
        };
      }),
    [products, warehouseId, organization.currency, locale, isAr]
  );

  const invoicesList = useMemo(
    () => salesInvoices.filter((inv) => (inv.invoiceType || "tax_invoice") !== "quotation"),
    [salesInvoices]
  );

  const todayIso = useMemo(() => new Date().toISOString().split("T")[0], []);

  const isInvoiceOverdue = useCallback(
    (inv: SalesInvoice) =>
      inv.status !== "paid" &&
      (Number(inv.dueAmount) || 0) > 0 &&
      Boolean(inv.dueDate && inv.dueDate < todayIso),
    [todayIso]
  );

  const isInvoiceDueToday = useCallback(
    (inv: SalesInvoice) =>
      inv.status !== "paid" &&
      (Number(inv.dueAmount) || 0) > 0 &&
      inv.dueDate === todayIso,
    [todayIso]
  );

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoicesList.filter((inv) => {
      if (statusFilter === "paid" && inv.status !== "paid") return false;
      if (statusFilter === "unpaid" && inv.status === "paid") return false;
      if (statusFilter === "overdue" && !isInvoiceOverdue(inv)) return false;
      if (statusFilter === "due_today" && !isInvoiceDueToday(inv)) return false;
      if (warehouseFilter !== "all" && inv.warehouseId !== warehouseFilter) return false;
      if (dateFrom && inv.date && inv.date < dateFrom) return false;
      if (dateTo && inv.date && inv.date > dateTo) return false;
      if (q) {
        const matchNo = (inv.invoiceNumber || "").toLowerCase().includes(q);
        const matchCust = (inv.customerName || "").toLowerCase().includes(q);
        const matchTax = (inv.customerTaxNumber || "").toLowerCase().includes(q);
        if (!matchNo && !matchCust && !matchTax) return false;
      }
      return true;
    });
  }, [invoicesList, statusFilter, warehouseFilter, dateFrom, dateTo, searchQuery, isInvoiceOverdue, isInvoiceDueToday]);

  const statusCounts = useMemo(() => {
    const paid = invoicesList.filter((i) => i.status === "paid").length;
    const partial = invoicesList.filter((i) => i.status === "partially_paid").length;
    const overdue = invoicesList.filter((i) => isInvoiceOverdue(i)).length;
    const dueToday = invoicesList.filter((i) => isInvoiceDueToday(i)).length;
    const unpaid = invoicesList.filter((i) => i.status !== "paid").length;
    const totalBilled = invoicesList.reduce((s, i) => s + (Number(i.grandTotal) || 0), 0);
    const totalPaid = invoicesList.reduce((s, i) => s + (Number(i.paidAmount) || 0), 0);
    const totalDue = invoicesList.reduce((s, i) => s + (Number(i.dueAmount) || 0), 0);
    return {
      all: invoicesList.length,
      paid,
      partial,
      overdue,
      dueToday,
      unpaid,
      unpaidNotOverdue: Math.max(0, unpaid - overdue - partial),
      totalBilled,
      totalPaid,
      totalDue,
    };
  }, [invoicesList, isInvoiceOverdue, isInvoiceDueToday]);

  // Date-grouped view ("اليوم / أمس / هذا الأسبوع / أقدم")
  const groupedInvoices = useMemo(() => {
    const order: Array<"today" | "yesterday" | "week" | "older"> = [
      "today",
      "yesterday",
      "week",
      "older",
    ];
    const sorted = [...filteredInvoices].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const map = new Map<string, SalesInvoice[]>();
    sorted.forEach((inv) => {
      const bucket = getDateGroupBucket(inv.date);
      const list = map.get(bucket) || [];
      list.push(inv);
      map.set(bucket, list);
    });
    return order
      .map((bucket) => ({
        bucket,
        title: getDateGroupTitle(bucket, locale),
        rows: map.get(bucket) || [],
        subtotal: (map.get(bucket) || []).reduce((s, r) => s + (Number(r.grandTotal) || 0), 0),
      }))
      .filter((g) => g.rows.length > 0);
  }, [filteredInvoices, locale]);

  const createBlankItem = useCallback(
    (whId?: string): Omit<SalesInvoiceItem, "id"> => ({
      productId: "",
      productName: "",
      warehouseId: whId || warehouseId || warehouses[0]?.id || "",
      quantity: 1,
      unitPrice: 0,
      costPrice: 0,
      discountPercent: 0,
      discountAmount: 0,
      taxRate: organization.defaultVatRate ?? 14,
      taxAmount: 0,
      total: 0,
    }),
    [warehouseId, warehouses, organization.defaultVatRate]
  );

  const handleOpenAddModal = useCallback(() => {
    setFormError(null);
    setFormDirty(false);
    setEditingInvoice(null);
    setPendingSaveConfirm(false);
    const defaultWh = warehouses.find((w) => w.isDefault)?.id || warehouses[0]?.id || "";
    setCustomerId("");
    setWarehouseId(defaultWh);
    setDate(new Date().toISOString().split("T")[0]);
    setDueDate(new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split("T")[0]);
    setDiscountType("percentage");
    setDiscountValue(0);
    setStatus("unpaid");
    setPaidAmount(0);
    setNotes("");
    setItems([createBlankItem(defaultWh)]);
    setIsFormOpen(true);
  }, [warehouses, createBlankItem]);

  const handleOpenEditModal = useCallback(
    (invoice: SalesInvoice) => {
      setFormError(null);
      setFormDirty(false);
      setPendingSaveConfirm(false);
      setEditingInvoice(invoice);
      setCustomerId(invoice.customerId || "");
      setWarehouseId(invoice.warehouseId || warehouses[0]?.id || "");
      setDate(invoice.date || new Date().toISOString().split("T")[0]);
      setDueDate(invoice.dueDate || invoice.date || new Date().toISOString().split("T")[0]);
      setDiscountType(invoice.discountType || "percentage");
      setDiscountValue(invoice.discountValue || 0);
      setStatus(invoice.status || "unpaid");
      setPaidAmount(invoice.paidAmount || 0);
      setNotes(invoice.notes || "");

      const invHasZeroTax = (Number(invoice.taxTotal) || 0) <= 0;
      const mapped = (invoice.items || []).map((it) => {
        const itemTaxAmt = Number(it.taxAmount) || 0;
        const effectiveTaxRate = invHasZeroTax && itemTaxAmt <= 0 ? 0 : Number(it.taxRate ?? 0);
        return {
          productId: it.productId,
          productName: it.productName,
          warehouseId: it.warehouseId || invoice.warehouseId || warehouses[0]?.id || "",
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          costPrice: it.costPrice,
          discountPercent: it.discountPercent || 0,
          discountAmount: it.discountAmount || 0,
          taxRate: effectiveTaxRate,
          taxAmount: effectiveTaxRate === 0 ? 0 : itemTaxAmt,
          total:
            (Number(it.unitPrice) || 0) * (Number(it.quantity) || 1) +
            (effectiveTaxRate === 0 ? 0 : itemTaxAmt),
        };
      });
      setItems(mapped.length > 0 ? mapped : [createBlankItem(invoice.warehouseId)]);
      setIsFormOpen(true);
    },
    [warehouses, createBlankItem]
  );

  const handleAddItem = useCallback(() => {
    setFormDirty(true);
    setItems((prev) => [...prev, createBlankItem()]);
  }, [createBlankItem]);

  useEffect(() => {
    if (!isFormOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        handleAddItem();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFormOpen, handleAddItem]);

  const handleSelectProduct = (index: number, prodId: string) => {
    const prod = products.find((p) => p.id === prodId);
    if (!prod) return;
    setFormDirty(true);

    setItems((prev) => {
      const updated = [...prev];
      const current = { ...updated[index] };
      current.productId = prod.id;
      current.productName = isAr ? prod.nameAr : prod.nameEn || prod.nameAr;
      current.unitPrice = prod.sellingPrice;
      current.costPrice = prod.costPrice;
      current.taxRate =
        prod.taxRate !== undefined && prod.taxRate !== null && !Number.isNaN(Number(prod.taxRate)) && Number(prod.taxRate) > 0
          ? Number(prod.taxRate)
          : organization.defaultVatRate ?? 14;

      const lineSub = current.unitPrice * current.quantity;
      current.taxAmount = (lineSub * current.taxRate) / 100;
      current.total = lineSub + current.taxAmount;
      updated[index] = current;
      return updated;
    });
  };

  const handleUpdateItem = (
    index: number,
    field: "quantity" | "unitPrice" | "taxRate",
    rawVal: string
  ) => {
    setFormDirty(true);
    setItems((prev) => {
      const updated = [...prev];
      const current = { ...updated[index] };

      if (field === "quantity") current.quantity = Math.max(1, parseInt(rawVal, 10) || 1);
      else if (field === "unitPrice") current.unitPrice = Math.max(0, parseFloat(rawVal) || 0);
      else if (field === "taxRate") current.taxRate = Math.max(0, parseFloat(rawVal) || 0);

      const lineSub = current.unitPrice * current.quantity;
      current.taxAmount = (lineSub * current.taxRate) / 100;
      current.total = lineSub + current.taxAmount;
      updated[index] = current;
      return updated;
    });
  };

  const handleRemoveItem = (index: number) => {
    setFormDirty(true);
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : [createBlankItem()]));
  };

  const handleCellKeyDown = (e: React.KeyboardEvent, rowIndex: number) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (rowIndex === items.length - 1) handleAddItem();
    }
  };

  const itemsSubtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [items]
  );

  const calculatedDiscountTotal = useMemo(() => {
    if (discountType === "percentage") {
      const pct = Math.min(100, Math.max(0, Number(discountValue) || 0));
      return (itemsSubtotal * pct) / 100;
    }
    return Math.min(itemsSubtotal, Math.max(0, Number(discountValue) || 0));
  }, [itemsSubtotal, discountType, discountValue]);

  const netSubtotal = Math.max(0, itemsSubtotal - calculatedDiscountTotal);

  const calculatedTaxTotal = useMemo(() => {
    if (itemsSubtotal <= 0) return 0;
    const discountRatio = netSubtotal / itemsSubtotal;
    return items.reduce((sum, item) => {
      const discountedLine = item.unitPrice * item.quantity * discountRatio;
      return sum + (discountedLine * item.taxRate) / 100;
    }, 0);
  }, [items, itemsSubtotal, netSubtotal]);

  const grandTotal = netSubtotal + calculatedTaxTotal;
  const effectivePaidAmount =
    status === "paid"
      ? grandTotal
      : status === "unpaid"
      ? 0
      : Math.min(grandTotal, Math.max(0, Number(paidAmount) || 0));
  const calculatedDueAmount = Math.max(0, grandTotal - effectivePaidAmount);

  const handleValidateBeforeSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cust = customers.find((c) => c.id === customerId);
    if (!cust) {
      setFormError(isAr ? "يرجى اختيار العميل أولاً." : "Please select a customer.");
      return;
    }
    if (items.length === 0 || items.some((it) => !it.productId)) {
      setFormError(
        isAr ? "يرجى تحديد الصنف لكل سطر أو حذف الأسطر الفارغة." : "Select a product for every line."
      );
      return;
    }
    setPendingSaveConfirm(true);
  };

  const handleCommitSave = async () => {
    const cust = customers.find((c) => c.id === customerId);
    if (!cust) return;

    setIsSubmitting(true);
    try {
      const targetWh = warehouseId || warehouses[0]?.id || "";
      if (editingInvoice) {
        await updateSalesInvoice(editingInvoice.id, {
          customerId: cust.id,
          customerName: cust.nameAr,
          customerTaxNumber: cust.taxNumber,
          warehouseId: targetWh,
          date,
          dueDate,
          status,
          items: items.map((item) => ({ ...item, id: generateId() })),
          subtotal: itemsSubtotal,
          discountType,
          discountValue,
          discountTotal: calculatedDiscountTotal,
          taxTotal: calculatedTaxTotal,
          grandTotal,
          paidAmount: effectivePaidAmount,
          dueAmount: calculatedDueAmount,
          notes: notes || (isAr ? "فاتورة مبيعات ضريبية" : "Tax Sales Invoice"),
        });
        setPendingSaveConfirm(false);
        setIsFormOpen(false);
        setFormDirty(false);
        setEditingInvoice(null);
        showToast(
          isAr
            ? `تم تحديث الفاتورة ${editingInvoice.invoiceNumber}`
            : `Updated invoice ${editingInvoice.invoiceNumber}`,
          "success"
        );
      } else {
        const currentYear = new Date().getFullYear();
        const yearPrefix = `INV-${currentYear}-`;
        let maxSeq = 0;
        invoicesList.forEach((inv) => {
          if (inv.invoiceNumber?.startsWith(yearPrefix)) {
            const n = parseInt(inv.invoiceNumber.substring(yearPrefix.length), 10);
            if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
          }
        });
        const invoiceNumber = `${yearPrefix}${String(maxSeq + 1).padStart(4, "0")}`;

        const created = await createSalesInvoice({
          organizationId: organization.id,
          branchId: activeBranchId,
          invoiceType: "tax_invoice",
          invoiceNumber,
          date,
          dueDate,
          customerId: cust.id,
          customerName: cust.nameAr,
          customerTaxNumber: cust.taxNumber,
          salesRepId: users.some((u) => u.id === currentUser.id) ? currentUser.id : undefined,
          salesRepName: currentUser.name,
          warehouseId: targetWh,
          status,
          items: items.map((item) => ({ ...item, id: generateId() })),
          subtotal: itemsSubtotal,
          discountType,
          discountValue,
          discountTotal: calculatedDiscountTotal,
          taxTotal: calculatedTaxTotal,
          grandTotal,
          paidAmount: effectivePaidAmount,
          dueAmount: calculatedDueAmount,
          notes: notes || (isAr ? "فاتورة مبيعات ضريبية" : "Tax Sales Invoice"),
          createdBy: currentUser.name,
        });

        setPendingSaveConfirm(false);
        setIsFormOpen(false);
        setFormDirty(false);
        setSelectedInvoice(created);
        showToast(
          isAr ? `تم إصدار الفاتورة ${invoiceNumber}` : `Issued invoice ${invoiceNumber}`,
          "success"
        );
      }
    } catch (err: any) {
      const msg =
        err?.message || (isAr ? "تعذر حفظ الفاتورة، حاول مرة أخرى." : "Failed to save invoice.");
      setPendingSaveConfirm(false);
      setFormError(msg);
      showToast(msg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingInvoice) return;
    setIsSubmitting(true);
    try {
      await deleteSalesInvoice(deletingInvoice.id);
      setDeletingInvoice(null);
      showToast(
        isAr
          ? `تم حذف الفاتورة ${deletingInvoice.invoiceNumber}`
          : `Deleted invoice ${deletingInvoice.invoiceNumber}`,
        "success"
      );
    } catch (err: any) {
      showToast(
        err?.message || (isAr ? "فشل حذف الفاتورة" : "Failed to delete invoice"),
        "error"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const exportCsv = (rows: SalesInvoice[]) => {
    const headers = [
      "Invoice No",
      "Customer",
      "Date",
      "Due Date",
      "Subtotal",
      "Discount",
      "VAT",
      "Grand Total",
      "Paid",
      "Due",
      "Status",
    ];
    const lines = [
      headers.join(","),
      ...rows.map((r) =>
        [
          r.invoiceNumber,
          `"${(r.customerName || "").replace(/"/g, '""')}"`,
          r.date,
          r.dueDate || "",
          (Number(r.subtotal) || 0).toFixed(2),
          (Number(r.discountTotal) || 0).toFixed(2),
          (Number(r.taxTotal) || 0).toFixed(2),
          (Number(r.grandTotal) || 0).toFixed(2),
          (Number(r.paidAmount) || 0).toFixed(2),
          (Number(r.dueAmount) || 0).toFixed(2),
          r.status,
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sales-invoices-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 7 essential columns by default + 2 extra columns available via Column Picker
  const columns = useMemo<DataTableColumn<SalesInvoice>[]>(
    () => [
      {
        id: "invoiceNumber",
        header: isAr ? "رقم الفاتورة" : "Invoice No.",
        sortable: true,
        sortValue: (r) => r.invoiceNumber || "",
        width: 150,
        minWidth: 125,
        hideable: false,
        cell: (inv) => (
          <CopyableCode
            value={inv.invoiceNumber}
            isAr={isAr}
            className="font-semibold text-[var(--brand)]"
          />
        ),
        footer: (rows) => (
          <span>
            {isAr ? "الإجمالي" : "Total"} (<BdiCode>{formatNumber(rows.length)}</BdiCode>)
          </span>
        ),
      },
      {
        id: "customer",
        header: isAr ? "العميل" : "Customer",
        sortable: true,
        sortValue: (r) => r.customerName || "",
        minWidth: 185,
        hideable: false,
        cell: (inv) => (
          <div className="leading-tight">
            <div className="font-medium text-[var(--text-primary)] truncate max-w-[240px]">
              {inv.customerName}
            </div>
            {inv.customerTaxNumber && (
              <div className="text-[11px] text-[var(--text-muted)]">
                <BdiCode>{inv.customerTaxNumber}</BdiCode>
              </div>
            )}
          </div>
        ),
      },
      {
        id: "date",
        header: isAr ? "تاريخ الإصدار" : "Issue Date",
        sortable: true,
        sortValue: (r) => r.date || "",
        width: 118,
        align: "end",
        cell: (inv) => (
          <span
            title={formatDate(inv.date, locale)}
            className="text-[12.5px] text-[var(--text-secondary)]"
          >
            {formatRelativeDate(inv.date, locale)}
          </span>
        ),
      },
      {
        id: "dueDate",
        header: isAr ? "الاستحقاق" : "Due Date",
        sortable: true,
        sortValue: (r) => r.dueDate || "",
        width: 112,
        numeric: true,
        defaultHidden: true,
        cell: (inv) => (
          <BdiCode className="text-[var(--text-secondary)]">
            {formatDate(inv.dueDate || "", locale)}
          </BdiCode>
        ),
      },
      {
        id: "subtotal",
        header: isAr ? `قبل الضريبة (${currLabel})` : `Subtotal (${currLabel})`,
        sortable: true,
        sortValue: (r) => (Number(r.subtotal) || 0) - (Number(r.discountTotal) || 0),
        numeric: true,
        width: 132,
        defaultHidden: true,
        cell: (inv) => <Amount value={(Number(inv.subtotal) || 0) - (Number(inv.discountTotal) || 0)} />,
        footer: (rows) => (
          <Amount
            value={rows.reduce(
              (s, r) => s + ((Number(r.subtotal) || 0) - (Number(r.discountTotal) || 0)),
              0
            )}
          />
        ),
      },
      {
        id: "taxTotal",
        header: isAr ? `الضريبة (${currLabel})` : `VAT (${currLabel})`,
        sortable: true,
        sortValue: (r) => Number(r.taxTotal) || 0,
        numeric: true,
        width: 118,
        cell: (inv) => <Amount value={Number(inv.taxTotal) || 0} />,
        footer: (rows) => (
          <Amount value={rows.reduce((s, r) => s + (Number(r.taxTotal) || 0), 0)} />
        ),
      },
      {
        id: "grandTotal",
        header: isAr ? `الصافي (${currLabel})` : `Grand Total (${currLabel})`,
        sortable: true,
        sortValue: (r) => Number(r.grandTotal) || 0,
        numeric: true,
        width: 136,
        cell: (inv) => <Amount value={Number(inv.grandTotal) || 0} className="font-semibold" />,
        footer: (rows) => (
          <Amount value={rows.reduce((s, r) => s + (Number(r.grandTotal) || 0), 0)} />
        ),
      },
      {
        id: "dueAmount",
        header: isAr ? `المتبقي (${currLabel})` : `Balance Due (${currLabel})`,
        sortable: true,
        sortValue: (r) => Number(r.dueAmount) || 0,
        numeric: true,
        width: 130,
        cell: (inv) => <Amount value={Number(inv.dueAmount) || 0} />,
        footer: (rows) => (
          <Amount value={rows.reduce((s, r) => s + (Number(r.dueAmount) || 0), 0)} />
        ),
      },
      {
        id: "status",
        header: isAr ? "السداد والحالة" : "Payment",
        align: "start",
        width: 155,
        sortable: true,
        sortValue: (r) => (r.grandTotal > 0 ? (r.paidAmount || 0) / r.grandTotal : 0),
        cell: (inv) => (
          <PaymentProgress
            paid={inv.paidAmount || 0}
            total={inv.grandTotal || 0}
            overdueDays={
              inv.status !== "paid" && inv.dueDate ? Math.max(0, daysBetween(inv.dueDate)) : 0
            }
            isAr={isAr}
          />
        ),
      },
      {
        id: "actions",
        header: "",
        align: "center",
        width: 128,
        resizable: false,
        hideable: false,
        cell: (inv) => (
          <div className="inline-flex items-center justify-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-[150ms]">
            <Button
              variant="ghost"
              size="icon"
              title={isAr ? "معاينة" : "View"}
              onClick={() => setDrawerInvoice(inv)}
            >
              <Eye size={16} weight="regular" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title={isAr ? "طباعة" : "Print"}
              onClick={() => setSelectedInvoice(inv)}
            >
              <Printer size={16} weight="regular" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title={isAr ? "تعديل" : "Edit"}
              onClick={() => handleOpenEditModal(inv)}
            >
              <PencilSimple size={16} weight="regular" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title={isAr ? "حذف" : "Delete"}
              className="hover:text-[var(--negative)] hover:bg-[var(--negative-subtle)]"
              onClick={() => setDeletingInvoice(inv)}
            >
              <Trash size={16} weight="regular" />
            </Button>
          </div>
        ),
      },
    ],
    [isAr, locale, currLabel, handleOpenEditModal]
  );

  // Removable active filter chips
  const activeFilterChips = useMemo(() => {
    const chips: Array<{ id: string; label: string; onRemove: () => void }> = [];
    if (warehouseFilter !== "all") {
      const wh = warehouses.find((w) => w.id === warehouseFilter);
      chips.push({
        id: "wh",
        label: `${isAr ? "المستودع" : "Warehouse"}: ${wh ? (isAr ? wh.nameAr : wh.nameEn) : warehouseFilter}`,
        onRemove: () => setWarehouseFilter("all"),
      });
    }
    if (dateFrom) {
      chips.push({
        id: "from",
        label: `${isAr ? "من" : "From"}: ${formatDate(dateFrom, locale)}`,
        onRemove: () => setDateFrom(""),
      });
    }
    if (dateTo) {
      chips.push({
        id: "to",
        label: `${isAr ? "إلى" : "To"}: ${formatDate(dateTo, locale)}`,
        onRemove: () => setDateTo(""),
      });
    }
    return chips;
  }, [warehouseFilter, dateFrom, dateTo, warehouses, isAr, locale]);

  const selectedCustomerObj = customers.find((c) => c.id === customerId);
  const selectedWarehouseObj = warehouses.find((w) => w.id === warehouseId);
  const totalQuantityInForm = items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);

  return (
    <div className="space-y-4">
      {/* Quiet Boxless Page Header directly on --bg-app, ONE Primary Violet Action */}
      <PageHeader
        title={isAr ? "فواتير المبيعات" : "Sales Invoices"}
        subtitle={
          isAr
            ? "إصدار ومتابعة الفواتير الضريبية مع الترحيل التلقائي للمخزون وحسابات العملاء"
            : "Issue and track tax invoices with automatic inventory and ledger posting"
        }
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => exportCsv(filteredInvoices)}
              disabled={filteredInvoices.length === 0}
            >
              {isAr ? "تصدير CSV" : "Export CSV"}
            </Button>
            <Button variant="primary" onClick={handleOpenAddModal}>
              {isAr ? "فاتورة مبيعات جديدة" : "New Invoice"}
            </Button>
          </>
        }
      />

      {/* Slim Summary Strip + Clickable Status Distribution Bar */}
      <div className="space-y-3">
        <SummaryStrip
          locale={locale}
          metrics={[
            {
              id: "inv-count",
              label: isAr ? "إجمالي الفواتير" : "Invoices",
              value: statusCounts.all,
              caption: isAr ? `${statusCounts.paid} مسددة بالكامل` : `${statusCounts.paid} paid`,
              onClick: () => handleStatusChange("all"),
            },
            {
              id: "inv-billed",
              label: isAr ? "إجمالي المبيعات" : "Total Billed",
              value: statusCounts.totalBilled,
              unitSuffix: currLabel,
            },
            {
              id: "inv-paid",
              label: isAr ? "المحصّل" : "Collected",
              value: statusCounts.totalPaid,
              unitSuffix: currLabel,
              onClick: () => handleStatusChange("paid"),
            },
            {
              id: "inv-due",
              label: isAr ? "المتبقي للتحصيل" : "Outstanding",
              value: statusCounts.totalDue,
              unitSuffix: currLabel,
              caption:
                statusCounts.overdue > 0
                  ? isAr
                    ? `${statusCounts.overdue} متأخرة`
                    : `${statusCounts.overdue} overdue`
                  : undefined,
              onClick: () => handleStatusChange(statusCounts.overdue > 0 ? "overdue" : "unpaid"),
            },
          ]}
        />

        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] px-4 py-3">
          <DistributionBar
            activeId={statusFilter}
            emptyLabel={isAr ? "لا توجد فواتير مبيعات في هذه الفترة لعرض توزيع الحالات" : "No invoices to display status distribution"}
            segments={[
              {
                id: "paid",
                label: isAr ? "مسددة" : "Paid",
                value: statusCounts.paid,
                count: statusCounts.paid,
                tone: "positive",
                onClick: () => handleStatusChange("paid"),
              },
              {
                id: "unpaid",
                label: isAr ? "جزئي / غير مسددة" : "Open",
                value: statusCounts.partial + statusCounts.unpaidNotOverdue,
                count: statusCounts.partial + statusCounts.unpaidNotOverdue,
                tone: "warning",
                onClick: () => handleStatusChange("unpaid"),
              },
              {
                id: "overdue",
                label: isAr ? "متأخرة" : "Overdue",
                value: statusCounts.overdue,
                count: statusCounts.overdue,
                tone: "negative",
                onClick: () => handleStatusChange("overdue"),
              },
            ]}
          />
        </div>
      </div>

      {/* URL-Synced Smart Views + Compact Filter Bar + DateRangePicker + Grouping Toggle */}
      <div className="space-y-3">
        <SmartViews<StatusFilter>
          activeView={statusFilter}
          onChange={handleStatusChange}
          views={[
            { value: "all", label: isAr ? "الكل" : "All", count: statusCounts.all },
            { value: "due_today", label: isAr ? "مستحقة اليوم" : "Due Today", count: statusCounts.dueToday },
            { value: "overdue", label: isAr ? "متأخرة" : "Overdue", count: statusCounts.overdue },
            { value: "unpaid", label: isAr ? "غير مسددة" : "Unpaid", count: statusCounts.unpaid },
            { value: "paid", label: isAr ? "مسددة" : "Paid", count: statusCounts.paid },
          ]}
        />

        {/* Compact Single-Level Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <MagnifyingGlass
                size={16}
                weight="regular"
                className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? "بحث برقم الفاتورة أو اسم العميل..." : "Invoice # or customer..."}
                className="ps-9"
              />
            </div>

            <DateRangePicker
              from={dateFrom}
              to={dateTo}
              onChange={({ from, to }) => {
                setDateFrom(from);
                setDateTo(to);
              }}
              isAr={isAr}
            />

            {warehouses.length > 1 && (
              <Select
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value)}
                className="w-44"
              >
                <option value="all">{isAr ? "كل المستودعات" : "All Warehouses"}</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {isAr ? w.nameAr : w.nameEn}
                  </option>
                ))}
              </Select>
            )}
          </div>

          {/* Grouping Mode Switcher: Date-Grouped vs Flat Table */}
          <div
            role="group"
            aria-label={isAr ? "تجميع القائمة" : "List grouping"}
            className="inline-flex items-center p-0.5 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] text-[12px]"
          >
            <button
              type="button"
              onClick={() => setGroupByDate(true)}
              className={cn(
                "px-2.5 py-1 rounded-[6px] inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-[150ms]",
                groupByDate
                  ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-semibold"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <CalendarBlank size={14} weight={groupByDate ? "duotone" : "regular"} />
              <span>{isAr ? "مجمّع بالتاريخ" : "By Date"}</span>
            </button>
            <button
              type="button"
              onClick={() => setGroupByDate(false)}
              className={cn(
                "px-2.5 py-1 rounded-[6px] inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-[150ms]",
                !groupByDate
                  ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-semibold"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <ListBullets size={14} weight={!groupByDate ? "duotone" : "regular"} />
              <span>{isAr ? "جدول كامل" : "Table"}</span>
            </button>
          </div>
        </div>

        {/* Removable Active Filter Chips */}
        {activeFilterChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activeFilterChips.map((chip) => (
              <span
                key={chip.id}
                className="inline-flex items-center gap-1.5 ps-2.5 pe-1.5 py-1 rounded-[var(--radius-pill)] bg-[var(--brand-subtle)] border border-[var(--brand-subtle-border)] text-[12px] font-medium text-[var(--brand)]"
              >
                <span>{chip.label}</span>
                <button
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={isAr ? "إزالة الفلتر" : "Remove filter"}
                  className="h-4 w-4 rounded-full inline-flex items-center justify-center hover:bg-[var(--brand)] hover:text-[var(--brand-on)] transition-colors cursor-pointer"
                >
                  <X size={11} weight="bold" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setStatusFilter("all");
                setWarehouseFilter("all");
                setDateFrom("");
                setDateTo("");
              }}
              className="text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2 py-0.5 cursor-pointer"
            >
              {isAr ? "مسح الكل" : "Clear all"}
            </button>
          </div>
        )}
      </div>

      {/* Grouped by Date View OR Full DataTable */}
      {groupByDate ? (
        <div className="space-y-3">
          {groupedInvoices.length === 0 ? (
            <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)]">
              <div className="py-12 text-center space-y-2">
                <p className="text-[14px] font-medium text-[var(--text-primary)]">
                  {isAr ? "لا توجد فواتير مبيعات مطابقة" : "No matching sales invoices"}
                </p>
                <Button variant="primary" size="sm" onClick={handleOpenAddModal}>
                  {isAr ? "فاتورة مبيعات جديدة" : "New Invoice"}
                </Button>
              </div>
            </div>
          ) : (
            groupedInvoices.map((grp) => {
              const isCollapsed = Boolean(collapsedGroups[grp.bucket]);
              return (
                <div
                  key={grp.bucket}
                  className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [grp.bucket]: !prev[grp.bucket],
                      }))
                    }
                    className="w-full px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border)] flex items-center justify-between gap-3 cursor-pointer hover:bg-[var(--bg-subtle)]/80 transition-colors"
                  >
                    <span className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
                      <CaretDown
                        size={14}
                        weight="bold"
                        className={cn(
                          "text-[var(--text-muted)] transition-transform duration-[150ms]",
                          isCollapsed && "-rotate-90"
                        )}
                      />
                      <span>{grp.title}</span>
                      <BdiCode className="px-2 py-0.25 rounded-[var(--radius-pill)] bg-[var(--bg-surface)] border border-[var(--border)] text-[11px] font-medium text-[var(--text-secondary)]">
                        {grp.rows.length}
                      </BdiCode>
                    </span>
                    <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      <Amount
                        value={grp.subtotal}
                        currency={organization.currency}
                        locale={locale}
                        showCurrency
                      />
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-[13px]">
                        <tbody className="divide-y divide-[var(--border)]">
                          {grp.rows.map((inv) => (
                            <tr
                              key={inv.id}
                              onClick={() => setDrawerInvoice(inv)}
                              className="group h-11 hover:bg-[var(--bg-subtle)]/60 transition-colors duration-[120ms] cursor-pointer"
                            >
                              <td className="px-4 py-2 w-40 whitespace-nowrap">
                                <CopyableCode
                                  value={inv.invoiceNumber}
                                  isAr={isAr}
                                  className="font-semibold text-[var(--brand)]"
                                />
                              </td>
                              <td className="px-3 py-2 min-w-[180px]">
                                <div className="font-medium text-[var(--text-primary)] truncate max-w-[240px]">
                                  {inv.customerName}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-end whitespace-nowrap w-28">
                                <span
                                  title={formatDate(inv.date, locale)}
                                  className="text-[12px] text-[var(--text-muted)]"
                                >
                                  {formatRelativeDate(inv.date, locale)}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-end whitespace-nowrap w-36 font-semibold">
                                <Amount value={inv.grandTotal} />
                              </td>
                              <td className="px-3 py-2 w-44">
                                <PaymentProgress
                                  paid={inv.paidAmount || 0}
                                  total={inv.grandTotal || 0}
                                  overdueDays={
                                    inv.status !== "paid" && inv.dueDate
                                      ? Math.max(0, daysBetween(inv.dueDate))
                                      : 0
                                  }
                                  isAr={isAr}
                                />
                              </td>
                              <td
                                className="px-3 py-2 text-center w-28"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-[150ms]">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title={isAr ? "طباعة" : "Print"}
                                    onClick={() => setSelectedInvoice(inv)}
                                  >
                                    <Printer size={15} weight="regular" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title={isAr ? "تعديل" : "Edit"}
                                    onClick={() => handleOpenEditModal(inv)}
                                  >
                                    <PencilSimple size={15} weight="regular" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title={isAr ? "حذف" : "Delete"}
                                    className="hover:text-[var(--negative)] hover:bg-[var(--negative-subtle)]"
                                    onClick={() => setDeletingInvoice(inv)}
                                  >
                                    <Trash size={15} weight="regular" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <DataTable
          data={filteredInvoices}
          columns={columns}
          getRowId={(r) => r.id}
          isAr={isAr}
          loading={isLoadingData}
          selectable
          columnPicker
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
          defaultSort={{ columnId: "date", direction: "desc" }}
          defaultPageSize={25}
          onRowDoubleClick={(inv) => setDrawerInvoice(inv)}
          emptyMessage={isAr ? "لا توجد فواتير مبيعات مطابقة" : "No matching sales invoices"}
          emptyDetail={
            isAr
              ? "ابدأ بإصدار فاتورة مبيعات جديدة أو عدّل شروط التصفية."
              : "Create a new invoice or adjust filters."
          }
          emptyActionLabel={isAr ? "فاتورة مبيعات جديدة" : "New Invoice"}
          onEmptyAction={handleOpenAddModal}
          bulkActions={(rows, clear) => (
            <>
              <span className="text-[12px] text-[var(--text-secondary)] me-2">
                {isAr ? "الإجمالي:" : "Sum:"}{" "}
                <Amount
                  value={rows.reduce((s, r) => s + (Number(r.grandTotal) || 0), 0)}
                  currency={organization.currency}
                  locale={locale}
                  showCurrency
                  className="font-semibold"
                />
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  exportCsv(rows);
                  clear();
                }}
              >
                {isAr ? "تصدير المحدد" : "Export Selected"}
              </Button>
            </>
          )}
        />
      )}

      {/* Printed-Invoice-Style Detail Drawer on Row Click */}
      <DetailDrawer
        isOpen={Boolean(drawerInvoice)}
        onClose={() => setDrawerInvoice(null)}
        title={drawerInvoice ? drawerInvoice.customerName : ""}
        code={drawerInvoice?.invoiceNumber}
        status={
          drawerInvoice && (
            <>
              <Badge
                tone={
                  drawerInvoice.status === "paid"
                    ? "success"
                    : drawerInvoice.status === "partially_paid"
                    ? "warning"
                    : "danger"
                }
                dot
              >
                {drawerInvoice.status === "paid"
                  ? isAr ? "مسددة" : "Paid"
                  : drawerInvoice.status === "partially_paid"
                  ? isAr ? "سداد جزئي" : "Partial"
                  : isAr ? "غير مسددة" : "Unpaid"}
              </Badge>
              <CopyableCode
                value={drawerInvoice.invoiceNumber}
                isAr={isAr}
                className="text-[12px] font-semibold text-[var(--brand)]"
              />
            </>
          )
        }
        actions={
          drawerInvoice && (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    const inv = drawerInvoice;
                    setDrawerInvoice(null);
                    handleOpenEditModal(inv);
                  }}
                >
                  {isAr ? "تعديل" : "Edit"}
                </Button>
                <Button
                  variant="ghost"
                  className="text-[var(--negative)] hover:bg-[var(--negative-subtle)]"
                  onClick={() => {
                    const inv = drawerInvoice;
                    setDrawerInvoice(null);
                    setDeletingInvoice(inv);
                  }}
                >
                  {isAr ? "حذف" : "Delete"}
                </Button>
              </div>
              <Button
                variant="primary"
                onClick={() => {
                  const inv = drawerInvoice;
                  setDrawerInvoice(null);
                  setSelectedInvoice(inv);
                }}
              >
                <Printer size={15} weight="regular" />
                <span>{isAr ? "طباعة الفاتورة (QR)" : "Print Invoice"}</span>
              </Button>
            </div>
          )
        }
      >
        {drawerInvoice && (
          <div className="space-y-5">
            {/* Printed-Document-Style Header */}
            <div className="p-4 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg-app)] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[14px] font-bold text-[var(--text-primary)]">
                    {isAr ? organization.nameAr : organization.nameEn}
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                    {isAr ? "العميل:" : "Customer:"} {drawerInvoice.customerName}
                  </div>
                </div>
                <div className="text-end text-[11.5px] text-[var(--text-secondary)] space-y-0.5">
                  <div>
                    {isAr ? "التاريخ:" : "Date:"} <BdiCode>{formatDate(drawerInvoice.date, locale)}</BdiCode>
                  </div>
                  {drawerInvoice.dueDate && (
                    <div>
                      {isAr ? "الاستحقاق:" : "Due:"} <BdiCode>{formatDate(drawerInvoice.dueDate, locale)}</BdiCode>
                    </div>
                  )}
                </div>
              </div>

              <PaymentProgress
                paid={drawerInvoice.paidAmount || 0}
                total={drawerInvoice.grandTotal || 0}
                overdueDays={
                  drawerInvoice.status !== "paid" && drawerInvoice.dueDate
                    ? Math.max(0, daysBetween(drawerInvoice.dueDate))
                    : 0
                }
                isAr={isAr}
              />
            </div>

            {/* Printed-Style Line Items Table */}
            <div className="border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="h-9 bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
                    <th className="px-3 text-start font-medium">{isAr ? "الصنف" : "Item"}</th>
                    <th className="px-3 text-end font-medium">{isAr ? "الكمية" : "Qty"}</th>
                    <th className="px-3 text-end font-medium">{isAr ? "السعر" : "Price"}</th>
                    <th className="px-3 text-end font-medium">{isAr ? "الإجمالي" : "Total"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {(drawerInvoice.items || []).map((it, idx) => (
                    <tr key={it.id || idx} className="h-9">
                      <td className="px-3 font-medium text-[var(--text-primary)]">{it.productName}</td>
                      <td className="px-3 text-end"><BdiCode>{formatNumber(it.quantity)}</BdiCode></td>
                      <td className="px-3 text-end"><Amount value={it.unitPrice} /></td>
                      <td className="px-3 text-end font-semibold"><Amount value={it.total} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Printed Totals Block */}
            <div className="space-y-1.5 text-[13px] pt-2 border-t border-[var(--border)]">
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>{isAr ? "المجموع قبل الضريبة" : "Subtotal"}</span>
                <Amount value={drawerInvoice.subtotal} />
              </div>
              {(Number(drawerInvoice.discountTotal) || 0) > 0 && (
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>{isAr ? "الخصم" : "Discount"}</span>
                  <Amount value={-(Number(drawerInvoice.discountTotal) || 0)} />
                </div>
              )}
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>{isAr ? "ضريبة القيمة المضافة" : "VAT"}</span>
                <Amount value={drawerInvoice.taxTotal} />
              </div>
              <div className="flex justify-between pt-2 border-t border-[var(--border-strong)] text-[15px] font-bold">
                <span>{isAr ? "الإجمالي النهائي" : "Grand Total"}</span>
                <Amount
                  value={drawerInvoice.grandTotal}
                  currency={organization.currency}
                  locale={locale}
                  showCurrency
                  className="text-[var(--brand)]"
                />
              </div>
            </div>
          </div>
        )}
      </DetailDrawer>

      {/* SLIDE-IN DRAWER FOR CREATE / EDIT INVOICE FORM (No Card-Inside-Card) */}
      <Drawer
        isOpen={isFormOpen}
        onClose={() => !isSubmitting && setIsFormOpen(false)}
        title={
          editingInvoice
            ? isAr
              ? `تعديل فاتورة المبيعات (${editingInvoice.invoiceNumber})`
              : `Edit Sales Invoice (${editingInvoice.invoiceNumber})`
            : isAr
            ? "فاتورة مبيعات ضريبية جديدة"
            : "New Sales Invoice"
        }
        subtitle={
          isAr
            ? "استخدم Tab للتنقل بين الخلايا، و Enter في آخر سطر أو Alt+N لإضافة بند"
            : "Use Tab between cells, Enter on last row or Alt+N to add a line"
        }
        unsaved={formDirty}
        unsavedLabel={isAr ? "تغييرات غير محفوظة" : "Unsaved changes"}
        widthClass="max-w-4xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[12px] text-[var(--positive)] font-medium">
              <CheckCircle size={16} weight="duotone" />
              <span>{isAr ? "القيد المحاسبي متزن تلقائياً" : "GL Entry balanced"}</span>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" disabled={isSubmitting} onClick={() => setIsFormOpen(false)}>
                {isAr ? "إلغاء" : "Cancel"}
              </Button>
              <Button
                variant="primary"
                type="submit"
                form="sales-invoice-drawer-form"
                loading={isSubmitting}
              >
                {editingInvoice
                  ? isAr
                    ? "مراجعة وتحديث الفاتورة"
                    : "Review & Update"
                  : isAr
                  ? "مراجعة وإصدار الفاتورة"
                  : "Review & Issue Invoice"}
              </Button>
            </div>
          </div>
        }
      >
        <form id="sales-invoice-drawer-form" onSubmit={handleValidateBeforeSave} className="space-y-6">
          <FieldError message={formError} />

          {/* Section 1: Party & Dates (Flat, Single Container Level) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            <div className="md:col-span-5">
              <FieldLabel required>{isAr ? "العميل" : "Customer"}</FieldLabel>
              <SearchableSelect
                options={customerOptions}
                value={customerId}
                onChange={(v) => {
                  setCustomerId(v);
                  setFormDirty(true);
                }}
                placeholder={isAr ? "اختر العميل..." : "Select customer..."}
                searchPlaceholder={isAr ? "ابحث بالاسم أو الكود أو الرقم الضريبي..." : "Search customer..."}
                isAr={isAr}
                required
                clearable={false}
              />
            </div>

            <div className="md:col-span-3">
              <FieldLabel required>{isAr ? "مستودع الصرف" : "Warehouse"}</FieldLabel>
              <SearchableSelect
                options={warehouseOptions}
                value={warehouseId}
                onChange={(v) => {
                  setWarehouseId(v);
                  setFormDirty(true);
                }}
                placeholder={isAr ? "اختر المستودع..." : "Select warehouse..."}
                searchPlaceholder={isAr ? "ابحث باسم أو كود المستودع..." : "Search warehouse..."}
                isAr={isAr}
                required
                clearable={false}
              />
            </div>

            <div className="md:col-span-2">
              <FieldLabel required>{isAr ? "تاريخ الفاتورة" : "Date"}</FieldLabel>
              <DateInput
                value={date}
                onChange={(v) => {
                  setDate(v);
                  setFormDirty(true);
                }}
                required
              />
            </div>

            <div className="md:col-span-2">
              <FieldLabel required>{isAr ? "الاستحقاق" : "Due Date"}</FieldLabel>
              <DateInput
                value={dueDate}
                onChange={(v) => {
                  setDueDate(v);
                  setFormDirty(true);
                }}
                required
              />
            </div>
          </div>

          {/* Section 2: Line Items Grid */}
          <div className="pt-5 border-t border-[var(--border)] space-y-2.5">
            <div className="sticky top-0 z-20 bg-[var(--bg-surface)] py-2 -mx-1 px-1 border-b border-[var(--border)] flex items-center justify-between">
              <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                {isAr ? "بنود الفاتورة" : "Line Items"}{" "}
                <BdiCode className="text-[12px] text-[var(--text-secondary)] font-normal">
                  ({items.length})
                </BdiCode>
              </div>
              <Button variant="secondary" size="sm" onClick={handleAddItem}>
                <Plus size={14} weight="bold" />
                <span>{isAr ? "إضافة سطر (Alt+N)" : "Add Row (Alt+N)"}</span>
              </Button>
            </div>

            <div className="border border-[var(--border)] rounded-[var(--radius-md)] overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="h-9 bg-[var(--bg-subtle)] text-[12px] font-medium text-[var(--text-secondary)] border-b border-[var(--border)]">
                    <th className="w-9 px-2 text-center border-e border-[var(--border)]">#</th>
                    <th className="px-2.5 text-start min-w-[240px] border-e border-[var(--border)]">
                      {isAr ? "الصنف (SKU / الاسم)" : "Item (SKU / Name)"}
                    </th>
                    <th className="w-22 px-2.5 text-end border-e border-[var(--border)]">
                      {isAr ? "الكمية" : "Qty"}
                    </th>
                    <th className="w-30 px-2.5 text-end border-e border-[var(--border)]">
                      {isAr ? `السعر (${currLabel})` : `Price (${currLabel})`}
                    </th>
                    <th className="w-24 px-2.5 text-end border-e border-[var(--border)]">
                      {isAr ? "الضريبة %" : "VAT %"}
                    </th>
                    <th className="w-32 px-2.5 text-end border-e border-[var(--border)]">
                      {isAr ? `الإجمالي (${currLabel})` : `Total (${currLabel})`}
                    </th>
                    <th className="w-10 px-1 text-center" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {items.map((item, idx) => (
                    <tr key={idx} className="h-10 hover:bg-[var(--bg-subtle)]/60">
                      <td className="px-2 text-center text-[12px] text-[var(--text-secondary)] border-e border-[var(--border)]">
                        <BdiCode>{idx + 1}</BdiCode>
                      </td>
                      <td className="px-1.5 py-1 border-e border-[var(--border)]">
                        <SearchableSelect
                          compact
                          options={productOptions}
                          value={item.productId}
                          onChange={(val) => handleSelectProduct(idx, val)}
                          placeholder={isAr ? "اختر أو ابحث عن الصنف..." : "Select product..."}
                          searchPlaceholder={isAr ? "ابحث بالكود أو الاسم..." : "Search SKU or name..."}
                          isAr={isAr}
                          required
                          clearable={false}
                        />
                      </td>
                      <td className="px-1.5 py-1 border-e border-[var(--border)]">
                        <Input
                          compact
                          numeric
                          type="number"
                          min="1"
                          value={item.quantity}
                          onChange={(e) => handleUpdateItem(idx, "quantity", e.target.value)}
                          onKeyDown={(e) => handleCellKeyDown(e, idx)}
                        />
                      </td>
                      <td className="px-1.5 py-1 border-e border-[var(--border)]">
                        <Input
                          compact
                          numeric
                          type="number"
                          min="0"
                          step="any"
                          value={item.unitPrice}
                          onChange={(e) => handleUpdateItem(idx, "unitPrice", e.target.value)}
                          onKeyDown={(e) => handleCellKeyDown(e, idx)}
                        />
                      </td>
                      <td className="px-1.5 py-1 border-e border-[var(--border)]">
                        <Select
                          compact
                          numeric
                          value={item.taxRate}
                          onChange={(e) => handleUpdateItem(idx, "taxRate", e.target.value)}
                          onKeyDown={(e) => handleCellKeyDown(e, idx)}
                        >
                          <option value={0}>0%</option>
                          <option value={14}>14%</option>
                          <option value={15}>15%</option>
                          <option value={5}>5%</option>
                        </Select>
                      </td>
                      <td className="px-2.5 text-end border-e border-[var(--border)] whitespace-nowrap">
                        <ChangedNumber valueKey={item.total}>
                          <Amount value={item.total} className="font-semibold" />
                        </ChangedNumber>
                      </td>
                      <td className="px-1 text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          title={isAr ? "حذف السطر" : "Remove row"}
                          className="hover:text-[var(--negative)] hover:bg-[var(--negative-subtle)]"
                          onClick={() => handleRemoveItem(idx)}
                        >
                          <Trash size={15} weight="regular" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {/* Always-visible Add Item bar directly below the last item */}
              <div className="px-3 py-2 bg-[var(--bg-subtle)]/70 border-t border-[var(--border)] flex items-center justify-between">
                <Button variant="secondary" size="sm" onClick={handleAddItem}>
                  <Plus size={14} weight="bold" />
                  <span>{isAr ? "إضافة صنف آخر (Alt+N)" : "Add Another Item (Alt+N)"}</span>
                </Button>
                <span className="text-[11.5px] text-[var(--text-muted)]">
                  {isAr ? `عدد البنود: ${items.length}` : `Items: ${items.length}`}
                </span>
              </div>
              {(() => {
                if (organization.allowNegativeStock) return null;
                const shortages = items
                  .filter((it) => it.productId)
                  .map((it) => {
                    const p = products.find((x) => x.id === it.productId);
                    const avail = p?.warehouseStock?.[it.warehouseId || warehouseId] ?? 0;
                    const origQty =
                      editingInvoice?.items
                        ?.filter((oi) => oi.productId === it.productId && oi.warehouseId === (it.warehouseId || warehouseId))
                        .reduce((s, oi) => s + (Number(oi.quantity) || 0), 0) || 0;
                    const effAvail = avail + origQty;
                    return Number(it.quantity) > effAvail
                      ? { name: it.productName || p?.nameAr || "صنف", req: it.quantity, avail: effAvail }
                      : null;
                  })
                  .filter(Boolean) as Array<{ name: string; req: number; avail: number }>;
                if (shortages.length === 0) return null;
                return (
                  <div className="px-3 py-2 bg-[var(--negative-subtle)] border-t border-[var(--border-strong)] text-[12px] text-[var(--negative)] font-medium">
                    {isAr
                      ? `تنبيه: الكمية المطلوبة تتجاوز المتاح بالمستودع (${shortages.map((s) => `${s.name}: مطلوب ${s.req} / متاح ${s.avail}`).join(" · ")})`
                      : `Stock shortage: ${shortages.map((s) => `${s.name}: ${s.req}/${s.avail}`).join(", ")}`}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Section 3: Payment Terms & Live Totals (Single Flat Level, Hairline Divider) */}
          <div className="pt-5 border-t border-[var(--border)] grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <FieldLabel>{isAr ? "حالة السداد" : "Payment Status"}</FieldLabel>
                  <Select
                    value={status}
                    onChange={(e) => {
                      const next = e.target.value as InvoiceStatus;
                      setStatus(next);
                      setFormDirty(true);
                      if (next === "paid") setPaidAmount(grandTotal);
                      else if (next === "unpaid") setPaidAmount(0);
                    }}
                  >
                    <option value="unpaid">{isAr ? "آجلة (غير مسددة)" : "Unpaid (Credit)"}</option>
                    <option value="paid">{isAr ? "مسددة بالكامل" : "Paid in Full"}</option>
                    <option value="partially_paid">{isAr ? "مسددة جزئياً" : "Partially Paid"}</option>
                  </Select>
                </div>

                {status === "partially_paid" ? (
                  <div>
                    <FieldLabel>{isAr ? `المسدد (${currLabel})` : `Paid (${currLabel})`}</FieldLabel>
                    <Input
                      type="number"
                      numeric
                      min="0"
                      max={grandTotal}
                      step="any"
                      value={paidAmount}
                      onChange={(e) => {
                        setPaidAmount(parseFloat(e.target.value) || 0);
                        setFormDirty(true);
                      }}
                    />
                  </div>
                ) : (
                  <div>
                    <FieldLabel>{isAr ? "نوع الخصم" : "Discount Type"}</FieldLabel>
                    <Select
                      value={discountType}
                      onChange={(e) => {
                        setDiscountType(e.target.value as "percentage" | "fixed");
                        setFormDirty(true);
                      }}
                    >
                      <option value="percentage">{isAr ? "نسبة مئوية (%)" : "Percentage (%)"}</option>
                      <option value="fixed">{isAr ? "مبلغ ثابت" : "Fixed Amount"}</option>
                    </Select>
                  </div>
                )}

                <div>
                  <FieldLabel>
                    {isAr
                      ? discountType === "percentage"
                        ? "قيمة الخصم (%)"
                        : `قيمة الخصم (${currLabel})`
                      : "Discount Value"}
                  </FieldLabel>
                  <Input
                    type="number"
                    numeric
                    min="0"
                    step="any"
                    value={discountValue}
                    onChange={(e) => {
                      setDiscountValue(parseFloat(e.target.value) || 0);
                      setFormDirty(true);
                    }}
                  />
                </div>
              </div>

              <div>
                <FieldLabel>{isAr ? "ملاحظات / شروط السداد" : "Notes / Payment Terms"}</FieldLabel>
                <Input
                  type="text"
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    setFormDirty(true);
                  }}
                  placeholder={isAr ? "مثال: السداد خلال 30 يوماً" : "e.g. Net 30 days"}
                />
              </div>
            </div>

            {/* Live Totals Column with 600ms Violet ChangedNumber Flash */}
            <div className="lg:col-span-5 lg:border-s lg:border-[var(--border)] lg:ps-6 flex flex-col justify-between space-y-2.5 text-[13px]">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[var(--text-secondary)]">
                  <span>{isAr ? "مجموع البنود" : "Items Subtotal"}</span>
                  <ChangedNumber valueKey={itemsSubtotal}>
                    <Amount value={itemsSubtotal} currency={organization.currency} locale={locale} showCurrency />
                  </ChangedNumber>
                </div>
                <div className="flex items-center justify-between text-[var(--text-secondary)]">
                  <span>{isAr ? "الخصم التجاري" : "Discount"}</span>
                  <ChangedNumber valueKey={calculatedDiscountTotal}>
                    <Amount
                      value={calculatedDiscountTotal > 0 ? -calculatedDiscountTotal : 0}
                      currency={organization.currency}
                      locale={locale}
                      showCurrency
                    />
                  </ChangedNumber>
                </div>
                <div className="flex items-center justify-between text-[var(--text-secondary)]">
                  <span>{isAr ? "ضريبة القيمة المضافة" : "VAT"}</span>
                  <ChangedNumber valueKey={calculatedTaxTotal}>
                    <Amount value={calculatedTaxTotal} currency={organization.currency} locale={locale} showCurrency />
                  </ChangedNumber>
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--border-strong)] space-y-1.5">
                <div className="flex items-center justify-between text-[16px] font-bold">
                  <span className="text-[var(--text-primary)]">{isAr ? "الإجمالي النهائي" : "Grand Total"}</span>
                  <ChangedNumber valueKey={grandTotal}>
                    <Amount
                      value={grandTotal}
                      currency={organization.currency}
                      locale={locale}
                      showCurrency
                      className="text-[var(--brand)]"
                    />
                  </ChangedNumber>
                </div>
                <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
                  <span>{isAr ? "المسدد / المتبقي" : "Paid / Due"}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Amount value={effectivePaidAmount} className="text-[var(--positive)] font-medium" />
                    <span>/</span>
                    <ChangedNumber valueKey={calculatedDueAmount}>
                      <Amount
                        value={calculatedDueAmount}
                        className={cn(calculatedDueAmount > 0 && "text-[var(--warning)] font-medium")}
                      />
                    </ChangedNumber>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        isOpen={pendingSaveConfirm}
        onClose={() => setPendingSaveConfirm(false)}
        onConfirm={handleCommitSave}
        loading={isSubmitting}
        title={
          editingInvoice
            ? isAr
              ? `تأكيد تعديل الفاتورة (${editingInvoice.invoiceNumber})`
              : "Confirm Invoice Update"
            : isAr
            ? "تأكيد إصدار وترحيل الفاتورة"
            : "Confirm Invoice Posting"
        }
        description={
          isAr
            ? "سيتم ترحيل قيد يومية آلي في الأستاذ العام وخصم الكميات المباعة من المستودع المحدد."
            : "This action will post an automatic journal entry and deduct quantities from stock."
        }
        summaryRows={[
          {
            label: isAr ? "العميل" : "Customer",
            value: selectedCustomerObj
              ? isAr
                ? selectedCustomerObj.nameAr
                : selectedCustomerObj.nameEn
              : "—",
          },
          {
            label: isAr ? "مستودع الصرف" : "Warehouse",
            value: selectedWarehouseObj
              ? isAr
                ? selectedWarehouseObj.nameAr
                : selectedWarehouseObj.nameEn
              : "—",
          },
          {
            label: isAr ? "عدد البنود / إجمالي الكمية" : "Lines / Total Qty",
            value: (
              <BdiCode>
                {formatNumber(items.length)} / {formatNumber(totalQuantityInForm)}
              </BdiCode>
            ),
          },
          {
            label: isAr ? "الإجمالي النهائي" : "Grand Total",
            value: <Amount value={grandTotal} currency={organization.currency} locale={locale} showCurrency />,
            tone: "brand",
          },
          {
            label: isAr ? "المبلغ المسدد" : "Paid Now",
            value: <Amount value={effectivePaidAmount} currency={organization.currency} locale={locale} showCurrency />,
            tone: "success",
          },
          {
            label: isAr ? "الرصيد المستحق" : "Balance Due",
            value: <Amount value={calculatedDueAmount} currency={organization.currency} locale={locale} showCurrency />,
            tone: calculatedDueAmount > 0 ? "warning" : "default",
          },
        ]}
        confirmLabel={editingInvoice ? (isAr ? "تأكيد التحديث" : "Confirm Update") : isAr ? "تأكيد الإصدار" : "Confirm & Post"}
        cancelLabel={isAr ? "تعديل البيانات" : "Back to Edit"}
      />

      <ConfirmDialog
        isOpen={Boolean(deletingInvoice)}
        onClose={() => setDeletingInvoice(null)}
        onConfirm={handleConfirmDelete}
        loading={isSubmitting}
        danger
        title={isAr ? "تأكيد حذف الفاتورة" : "Confirm Invoice Deletion"}
        summaryRows={
          deletingInvoice
            ? [
                {
                  label: isAr ? "رقم الفاتورة" : "Invoice No.",
                  value: <BdiCode>{deletingInvoice.invoiceNumber}</BdiCode>,
                },
                { label: isAr ? "العميل" : "Customer", value: deletingInvoice.customerName },
                {
                  label: isAr ? "الإجمالي" : "Grand Total",
                  value: (
                    <Amount
                      value={deletingInvoice.grandTotal}
                      currency={organization.currency}
                      locale={locale}
                      showCurrency
                    />
                  ),
                  tone: "danger",
                },
              ]
            : undefined
        }
        warningNote={
          isAr
            ? "هذا الإجراء نهائي: سيتم حذف الفاتورة وعكس قيد اليومية وإعادة الكميات المصروفة إلى رصيد المستودع."
            : "Irreversible: deleting this invoice will reverse its GL entry and restore stock."
        }
        confirmLabel={isAr ? "حذف الفاتورة نهائياً" : "Delete Permanently"}
        cancelLabel={isAr ? "إلغاء" : "Cancel"}
      />

      {selectedInvoice && (
        <ZatcaInvoiceModal
          invoice={selectedInvoice}
          isOpen={true}
          onClose={() => setSelectedInvoice(null)}
        />
      )}
    </div>
  );
}
