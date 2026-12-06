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
import { Tabs } from "@/components/ui/primitives/Tabs";
import { DataTable, DataTableColumn } from "@/components/ui/primitives/DataTable";
import { Drawer } from "@/components/ui/primitives/Drawer";
import { ConfirmDialog } from "@/components/ui/primitives/ConfirmDialog";
import { Amount, BdiCode, DateInput } from "@/components/ui/primitives/Numeric";
import {
  PageHeader,
  CopyableCode,
  ChangedNumber,
} from "@/components/ui/primitives/BrandMotifs";
import { SalesInvoice, SalesInvoiceItem, InvoiceStatus } from "@/types/erp";
import {
  Plus,
  MagnifyingGlass,
  Eye,
  Printer,
  PencilSimple,
  Trash,
  SlidersHorizontal,
  X,
  CheckCircle,
} from "@phosphor-icons/react";

type StatusFilter = "all" | "paid" | "partially_paid" | "unpaid";

export default function SalesInvoicesPage() {
  const {
    salesInvoices,
    customers,
    products,
    warehouses,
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

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [warehouseFilter, setWarehouseFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const moreFiltersRef = useRef<HTMLDivElement>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Modals / Drawer state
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

  useEffect(() => {
    if (!moreFiltersOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (moreFiltersRef.current && !moreFiltersRef.current.contains(e.target as Node)) {
        setMoreFiltersOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [moreFiltersOpen]);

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

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoicesList.filter((inv) => {
      if (statusFilter !== "all" && inv.status !== statusFilter) return false;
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
  }, [invoicesList, statusFilter, warehouseFilter, dateFrom, dateTo, searchQuery]);

  const statusCounts = useMemo(
    () => ({
      all: invoicesList.length,
      paid: invoicesList.filter((i) => i.status === "paid").length,
      partially_paid: invoicesList.filter((i) => i.status === "partially_paid").length,
      unpaid: invoicesList.filter((i) => i.status === "unpaid").length,
    }),
    [invoicesList]
  );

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
        prod.taxRate !== undefined && prod.taxRate !== null && !Number.isNaN(Number(prod.taxRate))
          ? Number(prod.taxRate)
          : organization.defaultVatRate || 0;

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
      const targetWh = warehouseId || warehouses[0]?.id || "00000000-0000-0000-0000-000000000004";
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
          salesRepId: currentUser.id,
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
        width: 112,
        numeric: true,
        cell: (inv) => (
          <BdiCode className="text-[var(--text-secondary)]">{formatDate(inv.date, locale)}</BdiCode>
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
        header: isAr ? "الحالة" : "Status",
        align: "center",
        width: 112,
        sortable: true,
        sortValue: (r) => r.status,
        cell: (inv) => {
          if (inv.status === "paid") {
            return (
              <Badge tone="success" dot>
                {isAr ? "مسددة" : "Paid"}
              </Badge>
            );
          }
          if (inv.status === "partially_paid") {
            return (
              <Badge tone="warning" dot>
                {isAr ? "جزئي" : "Partial"}
              </Badge>
            );
          }
          return (
            <Badge tone="danger" dot>
              {isAr ? "غير مسددة" : "Unpaid"}
            </Badge>
          );
        },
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
              onClick={() => setSelectedInvoice(inv)}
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

  const extraFilterCount = (dateFrom ? 1 : 0) + (dateTo ? 1 : 0);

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

      {/* Sliding Dash Status Tabs + Compact Filter Bar + Removable Active Filter Chips */}
      <div className="space-y-3">
        <div className="border-b border-[var(--border)]">
          <Tabs<StatusFilter>
            value={statusFilter}
            onChange={(v) => setStatusFilter(v)}
            className="border-b-0"
            options={[
              { value: "all", label: isAr ? "الكل" : "All", count: statusCounts.all },
              { value: "paid", label: isAr ? "مسددة" : "Paid", count: statusCounts.paid },
              {
                value: "partially_paid",
                label: isAr ? "جزئي" : "Partial",
                count: statusCounts.partially_paid,
              },
              { value: "unpaid", label: isAr ? "غير مسددة" : "Unpaid", count: statusCounts.unpaid },
            ]}
          />
        </div>

        {/* Compact Single-Level Filter Bar */}
        <div className="flex flex-wrap items-center gap-2">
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

          {/* "فلاتر إضافية" Popover */}
          <div ref={moreFiltersRef} className="relative">
            <Button
              variant="secondary"
              onClick={() => setMoreFiltersOpen((o) => !o)}
              className={cn(
                (moreFiltersOpen || extraFilterCount > 0) &&
                  "bg-[var(--brand-subtle)] border-[var(--brand-subtle-border)] text-[var(--brand)]"
              )}
            >
              <SlidersHorizontal
                size={15}
                weight={moreFiltersOpen || extraFilterCount > 0 ? "duotone" : "regular"}
              />
              <span>{isAr ? "فلاتر إضافية" : "More filters"}</span>
              {extraFilterCount > 0 && (
                <BdiCode className="px-1.5 py-0.25 rounded-[var(--radius-pill)] bg-[var(--brand)] text-[var(--brand-on)] text-[10.5px]">
                  {extraFilterCount}
                </BdiCode>
              )}
            </Button>

            {moreFiltersOpen && (
              <div className="absolute end-0 mt-1.5 w-72 p-4 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-modal)] shadow-[var(--shadow-pop)] space-y-3 z-40">
                <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  {isAr ? "تصفية حسب التاريخ" : "Filter by date range"}
                </div>
                <div>
                  <FieldLabel>{isAr ? "من تاريخ" : "From date"}</FieldLabel>
                  <DateInput value={dateFrom} onChange={setDateFrom} />
                </div>
                <div>
                  <FieldLabel>{isAr ? "إلى تاريخ" : "To date"}</FieldLabel>
                  <DateInput value={dateTo} onChange={setDateTo} />
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setDateFrom("");
                      setDateTo("");
                    }}
                  >
                    {isAr ? "مسح" : "Clear"}
                  </Button>
                  <Button variant="primary" size="sm" onClick={() => setMoreFiltersOpen(false)}>
                    {isAr ? "تطبيق" : "Apply"}
                  </Button>
                </div>
              </div>
            )}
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

      {/* Main DataTable with Column Picker + Hover Row Actions + Sliding Bulk Bar */}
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
        onRowDoubleClick={(inv) => setSelectedInvoice(inv)}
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
            <div className="flex items-center justify-between">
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
