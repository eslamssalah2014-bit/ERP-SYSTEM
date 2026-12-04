"use client";

import React, { useState, useMemo, useCallback, useEffect } from "react";
import { useERP } from "@/context/erp-context";
import { cn, formatCurrency, formatDate, formatNumber, generateId } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import ZatcaInvoiceModal from "@/components/ui/ZatcaInvoiceModal";
import SearchableSelect, { SearchableOption } from "@/components/ui/SearchableSelect";
import { Button } from "@/components/ui/primitives/Button";
import { Input, Select, FieldLabel } from "@/components/ui/primitives/Input";
import { Badge } from "@/components/ui/primitives/Badge";
import { Tabs } from "@/components/ui/primitives/Tabs";
import { DataTable, DataTableColumn } from "@/components/ui/primitives/DataTable";
import { ConfirmDialog } from "@/components/ui/primitives/ConfirmDialog";
import { SalesInvoice, SalesInvoiceItem, InvoiceStatus } from "@/types/erp";
import {
  Plus,
  MagnifyingGlass,
  Eye,
  Printer,
  PencilSimple,
  Trash,
  DownloadSimple,
  CheckCircle,
  WarningCircle,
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

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [warehouseFilter, setWarehouseFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Modals
  const [selectedInvoice, setSelectedInvoice] = useState<SalesInvoice | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<SalesInvoice | null>(null);
  const [pendingSaveConfirm, setPendingSaveConfirm] = useState(false);
  const [deletingInvoice, setDeletingInvoice] = useState<SalesInvoice | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Invoice Form State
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

  // Options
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

  // Exclude quotations
  const invoicesList = useMemo(
    () => salesInvoices.filter((inv) => (inv.invoiceType || "tax_invoice") !== "quotation"),
    [salesInvoices]
  );

  // Filtered rows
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

  // Summary metrics
  const metrics = useMemo(() => {
    const totalSales = invoicesList.reduce((s, inv) => s + (Number(inv.grandTotal) || 0), 0);
    const totalPaid = invoicesList.reduce((s, inv) => s + (Number(inv.paidAmount) || 0), 0);
    const totalDue = invoicesList.reduce((s, inv) => s + (Number(inv.dueAmount) || 0), 0);
    return { count: invoicesList.length, totalSales, totalPaid, totalDue };
  }, [invoicesList]);

  const statusCounts = useMemo(
    () => ({
      all: invoicesList.length,
      paid: invoicesList.filter((i) => i.status === "paid").length,
      partially_paid: invoicesList.filter((i) => i.status === "partially_paid").length,
      unpaid: invoicesList.filter((i) => i.status === "unpaid").length,
    }),
    [invoicesList]
  );

  // Build blank line item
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
    // Start with 1 ready spreadsheet row immediately
    setItems([createBlankItem(defaultWh)]);
    setIsFormOpen(true);
  }, [warehouses, createBlankItem]);

  const handleOpenEditModal = useCallback(
    (invoice: SalesInvoice) => {
      setFormError(null);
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
        const effectiveTaxRate =
          invHasZeroTax && itemTaxAmt <= 0 ? 0 : Number(it.taxRate ?? 0);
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
    setItems((prev) => [...prev, createBlankItem()]);
  }, [createBlankItem]);

  // Keyboard shortcut Alt+N inside open invoice form to append a new row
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

  const handleUpdateItem = (index: number, field: "quantity" | "unitPrice" | "taxRate", rawVal: string) => {
    setItems((prev) => {
      const updated = [...prev];
      const current = { ...updated[index] };

      if (field === "quantity") {
        current.quantity = Math.max(1, parseInt(rawVal, 10) || 1);
      } else if (field === "unitPrice") {
        current.unitPrice = Math.max(0, parseFloat(rawVal) || 0);
      } else if (field === "taxRate") {
        current.taxRate = Math.max(0, parseFloat(rawVal) || 0);
      }

      const lineSub = current.unitPrice * current.quantity;
      current.taxAmount = (lineSub * current.taxRate) / 100;
      current.total = lineSub + current.taxAmount;
      updated[index] = current;
      return updated;
    });
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : [createBlankItem()]));
  };

  // Spreadsheet Enter key in last row appends next line
  const handleCellKeyDown = (e: React.KeyboardEvent, rowIndex: number) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (rowIndex === items.length - 1) {
        handleAddItem();
      }
    }
  };

  // Live totals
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

  // Keep paidAmount synchronized when status is explicitly 'paid' or 'unpaid'
  const effectivePaidAmount =
    status === "paid" ? grandTotal : status === "unpaid" ? 0 : Math.min(grandTotal, Math.max(0, Number(paidAmount) || 0));
  const calculatedDueAmount = Math.max(0, grandTotal - effectivePaidAmount);

  // Step 1 of Save: Validate then open confirmation dialog with financial & stock summary
  const handleValidateBeforeSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cust = customers.find((c) => c.id === customerId);
    if (!cust) {
      setFormError(isAr ? "يرجى اختيار العميل أولاً." : "Please select a customer.");
      return;
    }

    const validItems = items.filter((it) => it.productId);
    if (validItems.length === 0) {
      setFormError(isAr ? "يرجى إضافة صنف واحد على الأقل للفاتورة." : "Add at least one item.");
      return;
    }

    if (items.some((it) => !it.productId)) {
      setFormError(
        isAr
          ? "يوجد سطر بدون صنف محدد؛ اختر الصنف أو احذف السطر الفارغ."
          : "Remove empty rows or select a product for every row."
      );
      return;
    }

    setPendingSaveConfirm(true);
  };

  // Step 2 of Save: Execute after confirmation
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

  // CSV Export (all filtered or selected rows)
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

  // Table Columns
  const columns = useMemo<DataTableColumn<SalesInvoice>[]>(
    () => [
      {
        id: "invoiceNumber",
        header: isAr ? "رقم الفاتورة" : "Invoice No.",
        sortable: true,
        sortValue: (r) => r.invoiceNumber || "",
        width: 145,
        minWidth: 120,
        cell: (inv) => (
          <button
            type="button"
            onClick={() => setSelectedInvoice(inv)}
            className="font-mono tabular-nums font-semibold text-[var(--accent)] hover:underline cursor-pointer"
          >
            {inv.invoiceNumber}
          </button>
        ),
        footer: (rows) => (
          <span className="text-[var(--fg-secondary)]">
            {isAr ? `الإجمالي (${formatNumber(rows.length)})` : `Total (${formatNumber(rows.length)})`}
          </span>
        ),
      },
      {
        id: "customer",
        header: isAr ? "العميل" : "Customer",
        sortable: true,
        sortValue: (r) => r.customerName || "",
        minWidth: 180,
        cell: (inv) => (
          <div className="leading-tight">
            <div className="font-medium text-[var(--fg-primary)] truncate max-w-[240px]">
              {inv.customerName}
            </div>
            {inv.customerTaxNumber && (
              <div className="text-[11px] text-[var(--fg-muted)] font-mono tabular-nums">
                {inv.customerTaxNumber}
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
          <span className="text-[var(--fg-secondary)]">{formatDate(inv.date, locale)}</span>
        ),
      },
      {
        id: "dueDate",
        header: isAr ? "الاستحقاق" : "Due Date",
        sortable: true,
        sortValue: (r) => r.dueDate || "",
        width: 112,
        numeric: true,
        cell: (inv) => (
          <span className="text-[var(--fg-muted)]">{formatDate(inv.dueDate || "", locale)}</span>
        ),
      },
      {
        id: "subtotal",
        header: isAr ? "قبل الضريبة" : "Net Subtotal",
        sortable: true,
        sortValue: (r) => (Number(r.subtotal) || 0) - (Number(r.discountTotal) || 0),
        numeric: true,
        width: 132,
        cell: (inv) =>
          formatCurrency(
            (Number(inv.subtotal) || 0) - (Number(inv.discountTotal) || 0),
            organization.currency,
            locale
          ),
        footer: (rows) =>
          formatCurrency(
            rows.reduce((s, r) => s + ((Number(r.subtotal) || 0) - (Number(r.discountTotal) || 0)), 0),
            organization.currency,
            locale
          ),
      },
      {
        id: "taxTotal",
        header: isAr ? "الضريبة" : "VAT",
        sortable: true,
        sortValue: (r) => Number(r.taxTotal) || 0,
        numeric: true,
        width: 115,
        cell: (inv) => (
          <span className="text-[var(--fg-secondary)]">
            {formatCurrency(Number(inv.taxTotal) || 0, organization.currency, locale)}
          </span>
        ),
        footer: (rows) =>
          formatCurrency(
            rows.reduce((s, r) => s + (Number(r.taxTotal) || 0), 0),
            organization.currency,
            locale
          ),
      },
      {
        id: "grandTotal",
        header: isAr ? "الصافي" : "Grand Total",
        sortable: true,
        sortValue: (r) => Number(r.grandTotal) || 0,
        numeric: true,
        width: 138,
        cell: (inv) => (
          <span className="font-semibold text-[var(--fg-primary)]">
            {formatCurrency(Number(inv.grandTotal) || 0, organization.currency, locale)}
          </span>
        ),
        footer: (rows) => (
          <span className="text-[var(--accent)]">
            {formatCurrency(
              rows.reduce((s, r) => s + (Number(r.grandTotal) || 0), 0),
              organization.currency,
              locale
            )}
          </span>
        ),
      },
      {
        id: "dueAmount",
        header: isAr ? "المتبقي" : "Balance Due",
        sortable: true,
        sortValue: (r) => Number(r.dueAmount) || 0,
        numeric: true,
        width: 128,
        cell: (inv) => {
          const due = Number(inv.dueAmount) || 0;
          return (
            <span
              className={
                due > 0
                  ? "text-[var(--semantic-warning)] font-medium"
                  : "text-[var(--fg-muted)]"
              }
            >
              {formatCurrency(due, organization.currency, locale)}
            </span>
          );
        },
        footer: (rows) => (
          <span className="text-[var(--semantic-warning)]">
            {formatCurrency(
              rows.reduce((s, r) => s + (Number(r.dueAmount) || 0), 0),
              organization.currency,
              locale
            )}
          </span>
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
                {isAr ? "مسددة جزئياً" : "Partial"}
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
        header: isAr ? "إجراءات" : "Actions",
        align: "center",
        width: 126,
        resizable: false,
        cell: (inv) => (
          <div className="inline-flex items-center justify-center gap-0.5">
            <Button
              variant="ghost"
              size="icon"
              title={isAr ? "معاينة الفاتورة" : "View"}
              onClick={() => setSelectedInvoice(inv)}
            >
              <Eye size={16} weight="regular" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title={isAr ? "طباعة الفاتورة" : "Print"}
              onClick={() => setSelectedInvoice(inv)}
            >
              <Printer size={16} weight="regular" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title={isAr ? "تعديل الفاتورة" : "Edit"}
              onClick={() => handleOpenEditModal(inv)}
            >
              <PencilSimple size={16} weight="regular" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title={isAr ? "حذف الفاتورة" : "Delete"}
              className="hover:text-[var(--semantic-danger)] hover:bg-[var(--semantic-danger-bg)]"
              onClick={() => setDeletingInvoice(inv)}
            >
              <Trash size={16} weight="regular" />
            </Button>
          </div>
        ),
      },
    ],
    [isAr, locale, organization.currency, handleOpenEditModal]
  );

  const selectedCustomerObj = customers.find((c) => c.id === customerId);
  const selectedWarehouseObj = warehouses.find((w) => w.id === warehouseId);
  const totalQuantityInForm = items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);

  return (
    <div className="space-y-4">
      {/* Page Header — Crisp, Quiet, Zero Decorative Icons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-[var(--fg-primary)] leading-tight">
            {isAr ? "فواتير المبيعات" : "Sales Invoices"}
          </h1>
          <p className="text-[12px] text-[var(--fg-muted)] mt-0.5">
            {isAr
              ? "إصدار ومتابعة الفواتير الضريبية مع الترحيل التلقائي للمخزون وحسابات العملاء"
              : "Issue and track tax invoices with automatic inventory and general ledger posting"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => exportCsv(filteredInvoices)}
            disabled={filteredInvoices.length === 0}
          >
            <DownloadSimple size={16} weight="regular" />
            <span>{isAr ? "تصدير CSV" : "Export CSV"}</span>
          </Button>
          <Button variant="primary" onClick={handleOpenAddModal}>
            <Plus size={16} weight="bold" />
            <span>{isAr ? "فاتورة مبيعات جديدة" : "New Invoice"}</span>
          </Button>
        </div>
      </div>

      {/* Compact Financial KPI Strip — Single Flat Bar, Hairline Dividers, Tabular Figures */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-[var(--border-hairline)]">
        <div className="px-4 py-3">
          <div className="text-[12px] text-[var(--fg-muted)]">
            {isAr ? "عدد الفواتير الصادرة" : "Issued Invoices"}
          </div>
          <div className="text-[20px] font-semibold font-mono tabular-nums text-[var(--fg-primary)] mt-0.5">
            {formatNumber(metrics.count)}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[12px] text-[var(--fg-muted)]">
            {isAr ? "إجمالي المبيعات" : "Total Billed"}
          </div>
          <div className="text-[20px] font-semibold font-mono tabular-nums text-[var(--fg-primary)] mt-0.5">
            {formatCurrency(metrics.totalSales, organization.currency, locale)}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[12px] text-[var(--fg-muted)]">
            {isAr ? "المبالغ المحصلة" : "Collected"}
          </div>
          <div className="text-[20px] font-semibold font-mono tabular-nums text-[var(--semantic-success)] mt-0.5">
            {formatCurrency(metrics.totalPaid, organization.currency, locale)}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[12px] text-[var(--fg-muted)]">
            {isAr ? "المستحق لدى العملاء" : "Outstanding Due"}
          </div>
          <div
            className={cn(
              "text-[20px] font-semibold font-mono tabular-nums mt-0.5",
              metrics.totalDue > 0 ? "text-[var(--semantic-warning)]" : "text-[var(--fg-primary)]"
            )}
          >
            {formatCurrency(metrics.totalDue, organization.currency, locale)}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] px-3 pt-1 pb-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs<StatusFilter>
            value={statusFilter}
            onChange={(v) => setStatusFilter(v)}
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

          <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-0">
            <div className="relative w-60">
              <MagnifyingGlass
                size={15}
                weight="regular"
                className="absolute start-2.5 top-1/2 -translate-y-1/2 text-[var(--fg-muted)] pointer-events-none"
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? "رقم الفاتورة أو العميل..." : "Invoice # or customer..."}
                className="ps-8"
              />
            </div>

            {warehouses.length > 1 && (
              <Select
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value)}
                className="w-40"
              >
                <option value="all">{isAr ? "كل المستودعات" : "All Warehouses"}</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {isAr ? w.nameAr : w.nameEn}
                  </option>
                ))}
              </Select>
            )}

            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title={isAr ? "من تاريخ" : "From date"}
              className="w-36 font-mono tabular-nums"
            />
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title={isAr ? "إلى تاريخ" : "To date"}
              className="w-36 font-mono tabular-nums"
            />

            {(searchQuery || statusFilter !== "all" || warehouseFilter !== "all" || dateFrom || dateTo) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                  setWarehouseFilter("all");
                  setDateFrom("");
                  setDateTo("");
                }}
              >
                {isAr ? "إعادة ضبط" : "Reset"}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Main Enterprise DataTable */}
      <DataTable
        data={filteredInvoices}
        columns={columns}
        getRowId={(r) => r.id}
        isAr={isAr}
        loading={isLoadingData}
        selectable
        selectedIds={selectedIds}
        onSelectedIdsChange={setSelectedIds}
        defaultSort={{ columnId: "date", direction: "desc" }}
        defaultPageSize={25}
        onRowDoubleClick={(inv) => setSelectedInvoice(inv)}
        emptyMessage={
          isAr ? "لا توجد فواتير مبيعات مطابقة." : "No matching sales invoices."
        }
        emptyDetail={
          isAr
            ? "ابدأ بإصدار فاتورة مبيعات جديدة أو عدّل شروط التصفية."
            : "Create a new invoice or adjust your filters."
        }
        emptyActionLabel={isAr ? "إصدار فاتورة مبيعات" : "New Sales Invoice"}
        onEmptyAction={handleOpenAddModal}
        bulkActions={(rows, clear) => (
          <>
            <span className="text-[12px] font-mono tabular-nums text-[var(--fg-secondary)] me-2">
              {isAr ? "الإجمالي:" : "Sum:"}{" "}
              <strong className="text-[var(--fg-primary)]">
                {formatCurrency(
                  rows.reduce((s, r) => s + (Number(r.grandTotal) || 0), 0),
                  organization.currency,
                  locale
                )}
              </strong>
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                exportCsv(rows);
                clear();
              }}
            >
              <DownloadSimple size={14} weight="regular" />
              <span>{isAr ? "تصدير المحدد" : "Export Selected"}</span>
            </Button>
          </>
        )}
      />

      {/* ================================================================= */}
      {/* CREATE / EDIT INVOICE FORM MODAL (SPREADSHEET-LIKE LINE ENTRY)    */}
      {/* ================================================================= */}
      <Modal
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
            ? "استخدم Tab للتنقل بين الخلايا، و Enter في آخر سطر أو Alt+N لإضافة بند جديد"
            : "Use Tab to move across cells, Enter on last row or Alt+N to add a line"
        }
        size="6xl"
      >
        <form onSubmit={handleValidateBeforeSave} className="space-y-4">
          {formError && (
            <div className="px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--semantic-danger-bg)] border border-[var(--semantic-danger-border)] text-[var(--semantic-danger)] text-[12px] flex items-center gap-2">
              <WarningCircle size={16} weight="regular" className="shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Header Metadata Grid */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
            <div className="md:col-span-4">
              <FieldLabel required>{isAr ? "العميل" : "Customer"}</FieldLabel>
              <SearchableSelect
                options={customerOptions}
                value={customerId}
                onChange={setCustomerId}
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
                onChange={setWarehouseId}
                placeholder={isAr ? "اختر المستودع..." : "Select warehouse..."}
                isAr={isAr}
                required
                clearable={false}
              />
            </div>

            <div className="md:col-span-2">
              <FieldLabel required>{isAr ? "تاريخ الفاتورة" : "Invoice Date"}</FieldLabel>
              <Input
                type="date"
                required
                numeric
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            <div className="md:col-span-3">
              <FieldLabel required>{isAr ? "تاريخ الاستحقاق" : "Due Date"}</FieldLabel>
              <Input
                type="date"
                required
                numeric
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>

          {/* Spreadsheet Line Items Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-[13px] font-semibold text-[var(--fg-primary)]">
                {isAr ? "بنود الفاتورة" : "Line Items"}{" "}
                <span className="font-mono tabular-nums text-[12px] text-[var(--fg-muted)] font-normal">
                  ({items.length})
                </span>
              </div>
              <Button variant="secondary" size="sm" onClick={handleAddItem}>
                <Plus size={14} weight="bold" />
                <span>{isAr ? "إضافة سطر (Alt+N)" : "Add Row (Alt+N)"}</span>
              </Button>
            </div>

            <div className="border border-[var(--border-strong)] rounded-[var(--radius-md)] overflow-x-auto bg-[var(--bg-surface)]">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="h-8 bg-[var(--bg-subtle)] text-[12px] font-semibold text-[var(--fg-secondary)] border-b border-[var(--border-strong)]">
                    <th className="w-9 px-2 text-center border-e border-[var(--border-hairline)]">#</th>
                    <th className="px-2.5 text-start min-w-[270px] border-e border-[var(--border-hairline)]">
                      {isAr ? "الصنف (SKU / الاسم)" : "Item (SKU / Name)"}
                    </th>
                    <th className="w-24 px-2.5 text-end border-e border-[var(--border-hairline)]">
                      {isAr ? "الكمية" : "Qty"}
                    </th>
                    <th className="w-32 px-2.5 text-end border-e border-[var(--border-hairline)]">
                      {isAr ? "سعر الوحدة" : "Unit Price"}
                    </th>
                    <th className="w-28 px-2.5 text-end border-e border-[var(--border-hairline)]">
                      {isAr ? "الضريبة %" : "VAT %"}
                    </th>
                    <th className="w-36 px-2.5 text-end border-e border-[var(--border-hairline)]">
                      {isAr ? "الإجمالي" : "Line Total"}
                    </th>
                    <th className="w-10 px-1 text-center" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {items.map((item, idx) => (
                    <tr key={idx} className="h-10 hover:bg-[var(--bg-hover)]/60">
                      <td className="px-2 text-center font-mono tabular-nums text-[12px] text-[var(--fg-muted)] border-e border-[var(--border-hairline)]">
                        {idx + 1}
                      </td>
                      <td className="px-1.5 py-1 border-e border-[var(--border-hairline)]">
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
                      <td className="px-1.5 py-1 border-e border-[var(--border-hairline)]">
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
                      <td className="px-1.5 py-1 border-e border-[var(--border-hairline)]">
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
                      <td className="px-1.5 py-1 border-e border-[var(--border-hairline)]">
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
                      <td className="px-2.5 text-end font-mono tabular-nums font-semibold text-[var(--fg-primary)] border-e border-[var(--border-hairline)] whitespace-nowrap">
                        {formatCurrency(item.total, organization.currency, locale)}
                      </td>
                      <td className="px-1 text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          title={isAr ? "حذف السطر" : "Remove row"}
                          className="hover:text-[var(--semantic-danger)] hover:bg-[var(--semantic-danger-bg)]"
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

          {/* Bottom Split: Payment / Discount / GL Preview vs Live Totals */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
            {/* Payment & Discount & Balanced Accounting Indicator */}
            <div className="lg:col-span-7 space-y-3 p-3.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <FieldLabel>{isAr ? "حالة السداد" : "Payment Status"}</FieldLabel>
                  <Select
                    value={status}
                    onChange={(e) => {
                      const next = e.target.value as InvoiceStatus;
                      setStatus(next);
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
                    <FieldLabel>{isAr ? "المبلغ المسدد" : "Paid Amount"}</FieldLabel>
                    <Input
                      type="number"
                      numeric
                      min="0"
                      max={grandTotal}
                      step="any"
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(parseFloat(e.target.value) || 0)}
                    />
                  </div>
                ) : (
                  <div>
                    <FieldLabel>{isAr ? "نوع الخصم" : "Discount Type"}</FieldLabel>
                    <Select
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as "percentage" | "fixed")}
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
                        : "قيمة الخصم"
                      : "Discount Value"}
                  </FieldLabel>
                  <Input
                    type="number"
                    numeric
                    min="0"
                    step="any"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(parseFloat(e.target.value) || 0)}
                  />
                </div>
              </div>

              <div>
                <FieldLabel>{isAr ? "ملاحظات / شروط السداد" : "Notes / Payment Terms"}</FieldLabel>
                <Input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isAr ? "مثال: السداد خلال 30 يوماً من تاريخ الإصدار" : "e.g. Net 30 days"}
                />
              </div>

              {/* Live Balanced GL Entry Indicator */}
              <div className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)] flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--semantic-success)]">
                  <CheckCircle size={15} weight="regular" />
                  <span>{isAr ? "القيد المحاسبي متزن (مدين = دائن)" : "GL Entry Balanced (Dr = Cr)"}</span>
                </span>
                <div className="flex items-center gap-3 font-mono tabular-nums text-[var(--fg-secondary)]">
                  <span>
                    {isAr ? "مدين:" : "Dr:"}{" "}
                    <strong className="text-[var(--fg-primary)]">
                      {formatCurrency(grandTotal, organization.currency, locale)}
                    </strong>
                  </span>
                  <span>
                    {isAr ? "دائن:" : "Cr:"}{" "}
                    <strong className="text-[var(--fg-primary)]">
                      {formatCurrency(netSubtotal + calculatedTaxTotal, organization.currency, locale)}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Live Totals Breakdown */}
            <div className="lg:col-span-5 p-3.5 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-md)] flex flex-col justify-between space-y-2 text-[13px]">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[var(--fg-secondary)]">
                  <span>{isAr ? "مجموع البنود" : "Items Subtotal"}</span>
                  <span className="font-mono tabular-nums text-[var(--fg-primary)]">
                    {formatCurrency(itemsSubtotal, organization.currency, locale)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[var(--fg-secondary)]">
                  <span>{isAr ? "الخصم التجاري" : "Discount"}</span>
                  <span
                    className={cn(
                      "font-mono tabular-nums",
                      calculatedDiscountTotal > 0
                        ? "text-[var(--semantic-danger)]"
                        : "text-[var(--fg-muted)]"
                    )}
                  >
                    -{formatCurrency(calculatedDiscountTotal, organization.currency, locale)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[var(--fg-secondary)]">
                  <span>{isAr ? "ضريبة القيمة المضافة" : "VAT"}</span>
                  <span className="font-mono tabular-nums text-[var(--fg-primary)]">
                    +{formatCurrency(calculatedTaxTotal, organization.currency, locale)}
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--border-strong)] space-y-1">
                <div className="flex items-center justify-between text-[15px] font-bold">
                  <span className="text-[var(--fg-primary)]">
                    {isAr ? "الإجمالي النهائي" : "Grand Total"}
                  </span>
                  <span className="font-mono tabular-nums text-[var(--accent)]">
                    {formatCurrency(grandTotal, organization.currency, locale)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[12px] text-[var(--fg-secondary)]">
                  <span>{isAr ? "المسدد / المتبقي" : "Paid / Due"}</span>
                  <span className="font-mono tabular-nums">
                    <span className="text-[var(--semantic-success)]">
                      {formatCurrency(effectivePaidAmount, organization.currency, locale)}
                    </span>
                    {" / "}
                    <span
                      className={
                        calculatedDueAmount > 0
                          ? "text-[var(--semantic-warning)] font-semibold"
                          : "text-[var(--fg-muted)]"
                      }
                    >
                      {formatCurrency(calculatedDueAmount, organization.currency, locale)}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Modal Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-hairline)]">
            <Button
              variant="secondary"
              disabled={isSubmitting}
              onClick={() => setIsFormOpen(false)}
            >
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button variant="primary" type="submit" loading={isSubmitting}>
              {editingInvoice
                ? isAr
                  ? "مراجعة وتحديث الفاتورة"
                  : "Review & Update"
                : isAr
                ? "مراجعة وإصدار الفاتورة"
                : "Review & Issue Invoice"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MANDATORY CONFIRMATION BEFORE SAVING (FINANCIAL & STOCK IMPACT SUMMARY) */}
      <ConfirmDialog
        isOpen={pendingSaveConfirm}
        onClose={() => setPendingSaveConfirm(false)}
        onConfirm={handleCommitSave}
        loading={isSubmitting}
        title={
          editingInvoice
            ? isAr
              ? `تأكيد تعديل الفاتورة (${editingInvoice.invoiceNumber})`
              : `Confirm Invoice Update`
            : isAr
            ? "تأكيد إصدار وترحيل الفاتورة"
            : "Confirm Invoice Posting"
        }
        description={
          isAr
            ? "سيتم ترحيل قيد يومية آلي في الأستاذ العام وخصم الكميات المباعة من رصيد المستودع المحدد."
            : "This action will post an automatic journal entry to the General Ledger and deduct quantities from the selected warehouse."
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
            value: `${formatNumber(items.length)} / ${formatNumber(totalQuantityInForm)}`,
            mono: true,
          },
          {
            label: isAr ? "الإجمالي النهائي" : "Grand Total",
            value: formatCurrency(grandTotal, organization.currency, locale),
            mono: true,
            tone: "brand",
          },
          {
            label: isAr ? "المبلغ المسدد" : "Paid Now",
            value: formatCurrency(effectivePaidAmount, organization.currency, locale),
            mono: true,
            tone: "success",
          },
          {
            label: isAr ? "الرصيد المستحق (آجل)" : "Balance Due",
            value: formatCurrency(calculatedDueAmount, organization.currency, locale),
            mono: true,
            tone: calculatedDueAmount > 0 ? "warning" : "default",
          },
        ]}
        confirmLabel={
          editingInvoice
            ? isAr
              ? "تأكيد التحديث والترحيل"
              : "Confirm Update"
            : isAr
            ? "تأكيد الإصدار والترحيل"
            : "Confirm & Post"
        }
        cancelLabel={isAr ? "تعديل البيانات" : "Back to Edit"}
      />

      {/* MANDATORY CONFIRMATION BEFORE DELETING */}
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
                  value: deletingInvoice.invoiceNumber,
                  mono: true,
                },
                {
                  label: isAr ? "العميل" : "Customer",
                  value: deletingInvoice.customerName,
                },
                {
                  label: isAr ? "القيمة الإجمالية" : "Grand Total",
                  value: formatCurrency(deletingInvoice.grandTotal, organization.currency, locale),
                  mono: true,
                  tone: "danger",
                },
              ]
            : undefined
        }
        warningNote={
          isAr
            ? "هذا الإجراء نهائي: سيتم حذف الفاتورة وعكس قيد اليومية وإعادة الكميات المصروفة إلى رصيد المستودع."
            : "Irreversible: deleting this invoice will reverse its GL entry and restore deducted stock quantities."
        }
        confirmLabel={isAr ? "حذف الفاتورة نهائياً" : "Delete Permanently"}
        cancelLabel={isAr ? "إلغاء" : "Cancel"}
      />

      {/* INVOICE PREVIEW / PRINT MODAL (WITH PRINT-ONLY ARABIC-INDIC TOGGLE) */}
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
