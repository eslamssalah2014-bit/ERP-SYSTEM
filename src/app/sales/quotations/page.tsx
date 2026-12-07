"use client";

import React, { useState, useMemo } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate, generateId } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { DateInput } from "@/components/ui/primitives";
import ZatcaInvoiceModal from "@/components/ui/ZatcaInvoiceModal";
import SearchableSelect, { SearchableOption } from "@/components/ui/SearchableSelect";
import { SalesInvoice, SalesInvoiceItem } from "@/types/erp";
import {
  FileText,
  Plus,
  MagnifyingGlass as Search,
  Eye,
  Printer,
  PencilSimple as Edit,
  Trash as Trash2,
  CheckCircle as CheckCircle2,
  WarningCircle as AlertCircle,
  Clock,
  CircleNotch as Loader2,
  CurrencyDollar as DollarSign,
  Tag,
  CalendarBlank as Calendar,
  User,
  Building,
  Warning as AlertTriangle,
  PaperPlaneTilt as Send,
  Check,
} from "@phosphor-icons/react";

export default function SalesQuotationsPage() {
  const {
    salesInvoices, customers, products, warehouses,
    createSalesInvoice, updateSalesInvoice, deleteSalesInvoice,
    organization, activeBranchId, currentUser, locale, showToast,
    isLoadingData
  } = useERP();

  const isAr = locale === "ar";
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedQuote, setSelectedQuote] = useState<SalesInvoice | null>(null);
  const [printQuote, setPrintQuote] = useState<SalesInvoice | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<SalesInvoice | null>(null);
  const [deletingQuote, setDeletingQuote] = useState<SalesInvoice | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form State
  const [customerId, setCustomerId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 15 * 24 * 3600 * 1000).toISOString().split("T")[0]);
  const [warehouseId, setWarehouseId] = useState("");
  const [discountType, setDiscountType] = useState<"percentage" | "fixed">("percentage");
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<Omit<SalesInvoiceItem, "id">[]>([]);

  const customerOptions = useMemo<SearchableOption[]>(() => {
    return customers.map(c => ({
      value: c.id,
      label: c.nameAr,
      code: c.code || (c.taxNumber ? `ضريبة: ${c.taxNumber}` : undefined),
      subtitle: c.mobile || c.city || undefined,
      badge: isAr ? "عميل" : "Customer",
      badgeColor: "bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]",
    }));
  }, [customers, isAr]);

  const warehouseOptions = useMemo<SearchableOption[]>(() => {
    return warehouses.map(w => ({
      value: w.id,
      label: w.nameAr,
      code: w.code,
      subtitle: isAr ? (w.isDefault ? "المستودع الافتراضي" : "مستودع فرعي") : (w.isDefault ? "Default" : "Secondary"),
    }));
  }, [warehouses, isAr]);

  const productOptions = useMemo<SearchableOption[]>(() => {
    return products.map(p => ({
      value: p.id,
      label: isAr ? p.nameAr : (p.nameEn || p.nameAr),
      code: p.sku,
      subtitle: `${p.sellingPrice} ${organization.currency}`,
      badge: `${p.sellingPrice} ج.م`,
      badgeColor: "bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]",
    }));
  }, [products, organization.currency, isAr]);

  // Filter only quotations
  const quotationsList = useMemo(() => {
    return salesInvoices.filter(inv => inv.invoiceType === "quotation");
  }, [salesInvoices]);

  // Metrics
  const metrics = useMemo(() => {
    const totalValue = quotationsList.reduce((sum, q) => sum + (Number(q.grandTotal) || 0), 0);
    const count = quotationsList.length;
    return { totalValue, count };
  }, [quotationsList]);

  // Open Create Modal
  const handleOpenAddModal = () => {
    setFormError(null);
    setEditingQuote(null);
    const defaultWh = warehouses.find(w => w.isDefault)?.id || warehouses[0]?.id || "";

    setCustomerId("");
    setWarehouseId(defaultWh);
    setDate(new Date().toISOString().split("T")[0]);
    setDueDate(new Date(Date.now() + 15 * 24 * 3600 * 1000).toISOString().split("T")[0]);
    setDiscountType("percentage");
    setDiscountValue(0);
    setNotes("");
    setItems([]);
    setIsAddModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEditModal = (quote: SalesInvoice) => {
    setFormError(null);
    setEditingQuote(quote);
    setCustomerId(quote.customerId || "");
    setWarehouseId(quote.warehouseId || warehouses[0]?.id || "");
    setDate(quote.date || new Date().toISOString().split("T")[0]);
    setDueDate(quote.dueDate || quote.date || new Date().toISOString().split("T")[0]);
    setDiscountType(quote.discountType || "percentage");
    setDiscountValue(quote.discountValue || 0);
    setNotes(quote.notes || "");

    const quoteItems = (quote.items || []).map(it => ({
      productId: it.productId,
      productName: it.productName,
      warehouseId: it.warehouseId || quote.warehouseId || warehouses[0]?.id || "",
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      costPrice: it.costPrice,
      discountPercent: it.discountPercent || 0,
      discountAmount: it.discountAmount || 0,
      taxRate: it.taxRate,
      taxAmount: it.taxAmount,
      total: it.total,
    }));
    setItems(quoteItems);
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
        unitPrice: 0,
        costPrice: 0,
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
      current.unitPrice = prod.sellingPrice;
      current.costPrice = prod.costPrice;
      current.taxRate = (prod.taxRate !== undefined && prod.taxRate !== null && !isNaN(Number(prod.taxRate)))
        ? Number(prod.taxRate)
        : (organization.defaultVatRate || 0);

      const lineSubtotal = current.unitPrice * current.quantity;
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
      } else if (field === "unitPrice") {
        current.unitPrice = Math.max(0, parseFloat(value) || 0);
      } else if (field === "taxRate") {
        current.taxRate = Math.max(0, parseFloat(value) || 0);
      }

      const lineSubtotal = current.unitPrice * current.quantity;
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
    return items.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0);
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
      const discountedLine = (item.unitPrice * item.quantity) * discountRatio;
      return sum + (discountedLine * item.taxRate) / 100;
    }, 0);
  }, [items, itemsSubtotal, netSubtotal]);

  const grandTotal = netSubtotal + calculatedTaxTotal;

  // Handle Save Quote
  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cust = customers.find(c => c.id === customerId);
    if (!cust) {
      setFormError(isAr ? "يرجى اختيار العميل أولاً" : "Please select a customer first");
      return;
    }

    if (items.length === 0) {
      setFormError(isAr ? "يرجى إضافة صنف واحد على الأقل لعرض السعر" : "Please add at least one line item");
      return;
    }

    if (items.some(it => !it.productId)) {
      setFormError(isAr ? "يرجى تحديد كافة الأصناف" : "Please select a product for all items");
      return;
    }

    setIsSubmitting(true);

    try {
      if (editingQuote) {
        await updateSalesInvoice(editingQuote.id, {
          invoiceType: "quotation",
          invoiceNumber: editingQuote.invoiceNumber,
          customerId: cust.id,
          customerName: cust.nameAr,
          customerTaxNumber: cust.taxNumber,
          warehouseId: warehouseId || warehouses[0]?.id || "00000000-0000-0000-0000-000000000004",
          date,
          dueDate,
          items: items.map(item => ({ ...item, id: generateId() })),
          subtotal: itemsSubtotal,
          discountType,
          discountValue,
          discountTotal: calculatedDiscountTotal,
          taxTotal: calculatedTaxTotal,
          grandTotal,
          paidAmount: 0,
          dueAmount: grandTotal,
          notes: notes || "عرض أسعار رسمي معتمد",
        });

        setIsAddModalOpen(false);
        setEditingQuote(null);
        showToast(isAr ? `تم تحديث عرض السعر ${editingQuote.invoiceNumber} بنجاح` : "Quotation updated successfully", "success");
      } else {
        const quoteNumber = `QUOT-${new Date().getFullYear()}-${(quotationsList.length + 1).toString().padStart(4, "0")}`;

        const created = await createSalesInvoice({
          organizationId: organization.id,
          branchId: activeBranchId,
          invoiceType: "quotation",
          invoiceNumber: quoteNumber,
          date,
          dueDate,
          customerId: cust.id,
          customerName: cust.nameAr,
          customerTaxNumber: cust.taxNumber,
          salesRepId: currentUser.id,
          salesRepName: currentUser.name,
          warehouseId: warehouseId || warehouses[0]?.id || "00000000-0000-0000-0000-000000000004",
          status: "unpaid",
          items: items.map(item => ({ ...item, id: generateId() })),
          subtotal: itemsSubtotal,
          discountType,
          discountValue,
          discountTotal: calculatedDiscountTotal,
          taxTotal: calculatedTaxTotal,
          grandTotal,
          paidAmount: 0,
          dueAmount: grandTotal,
          notes: notes || (isAr ? "عرض أسعار رسمي معتمد" : "Official Sales Quotation"),
          createdBy: currentUser.name,
        });

        setIsAddModalOpen(false);
        setSelectedQuote(created);
        showToast(isAr ? `تم إنشاء عرض السعر (${quoteNumber}) بنجاح` : "Quotation created successfully", "success");
      }
    } catch (err: any) {
      console.error("Failed to save quotation:", err);
      const errMsg = err?.message || (isAr ? "فشل حفظ عرض السعر" : "Failed to save quotation");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Delete Quote
  const handleConfirmDelete = async () => {
    if (!deletingQuote) return;
    setIsSubmitting(true);
    try {
      await deleteSalesInvoice(deletingQuote.id);
      setDeletingQuote(null);
      showToast(isAr ? `تم حذف عرض السعر ${deletingQuote.invoiceNumber}` : "Quotation deleted", "success");
    } catch (err: any) {
      console.error("Failed to delete quotation:", err);
      showToast(err?.message || (isAr ? "فشل حذف عرض السعر" : "Failed to delete"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredQuotes = quotationsList.filter(q => {
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      return (q.invoiceNumber || "").toLowerCase().includes(query) || (q.customerName || "").includes(query);
    }
    return true;
  });

  if (isLoadingData) {
    return <TableSkeleton rows={5} columns={7} summaryCards={2} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <FileText className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "عروض الأسعار والصفقات (Quotations)" : "Sales Quotations"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr ? "واجهة مخصصة ومستقلة لإنشاء وإدارة عروض الأسعار الرسمية دون التأثير على المخزون أو القيود المحاسبية" : "Standalone quotations workflow without altering stock or GL balances"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleOpenAddModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? "إنشاء عرض سعر جديد" : "New Quotation"}</span>
          </button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <div className="text-xs text-[var(--text-secondary)] font-bold mb-1">{isAr ? "إجمالي عروض الأسعار المسجلة" : "Total Quotations"}</div>
          <div className="text-xl font-extrabold text-[var(--text-primary)] font-mono">{metrics.count}</div>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <div className="text-xs text-[var(--text-secondary)] font-bold mb-1">{isAr ? "إجمالي القيمة التقديرية للعروض" : "Total Quotations Value"}</div>
          <div className="text-xl font-extrabold text-[var(--positive)] font-mono">{formatCurrency(metrics.totalValue, organization.currency, locale)}</div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex items-center justify-between gap-3 bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
          <input
            type="text"
            placeholder={isAr ? "بحث برقم عرض السعر أو اسم العميل..." : "Search quote number or customer..."}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-3 pr-9 py-2 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>
      </div>

      {/* Quotations Table */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                <th className="p-3.5 rounded-r-lg">#</th>
                <th className="p-3.5">{isAr ? "رقم العرض" : "Quote No"}</th>
                <th className="p-3.5">{isAr ? "العميل" : "Customer"}</th>
                <th className="p-3.5">{isAr ? "تاريخ العرض" : "Quote Date"}</th>
                <th className="p-3.5">{isAr ? "ساري حتى" : "Valid Until"}</th>
                <th className="p-3.5 text-center font-mono">{isAr ? "القيمة الإجمالية" : "Total Amount"}</th>
                <th className="p-3.5 text-center">{isAr ? "الحالة" : "Status"}</th>
                <th className="p-3.5 rounded-l-lg text-center">{isAr ? "الإجراءات" : "Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredQuotes.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-12 text-center text-[var(--text-secondary)] font-bold">
                    {isAr ? "لا توجد عروض أسعار مسجلة." : "No quotations registered yet."}
                  </td>
                </tr>
              ) : (
                filteredQuotes.map((q, idx) => (
                  <tr key={q.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                    <td className="p-3.5 text-[var(--text-secondary)] font-mono">{idx + 1}</td>
                    <td className="p-3.5 font-bold text-[var(--text-primary)] font-mono flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
                      <span>{q.invoiceNumber}</span>
                    </td>
                    <td className="p-3.5 text-[var(--text-primary)]">{q.customerName}</td>
                    <td className="p-3.5 text-[var(--text-secondary)] font-mono">{formatDate(q.date, locale)}</td>
                    <td className="p-3.5 text-[var(--text-secondary)] font-mono">{formatDate(q.dueDate || q.date, locale)}</td>
                    <td className="p-3.5 text-center font-mono font-bold text-[var(--positive)]">
                      {formatCurrency(q.grandTotal, organization.currency, locale)}
                    </td>
                    <td className="p-3.5 text-center">
                      <span className="px-2.5 py-1 bg-[var(--brand-subtle)] text-[var(--brand)] rounded-[var(--radius-sm)] font-bold border border-[var(--border-strong)] text-[11px]">
                        {isAr ? "عرض سعر رسمي" : "Quotation"}
                      </span>
                    </td>
                    <td className="p-3.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setSelectedQuote(q)}
                          title={isAr ? "معاينة العرض" : "View"}
                          className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-lg transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setPrintQuote(q)}
                          title={isAr ? "طباعة عرض السعر" : "Print"}
                          className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--positive-subtle)] text-[var(--positive)] rounded-lg transition-colors cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleOpenEditModal(q)}
                          title={isAr ? "تعديل عرض السعر" : "Edit"}
                          className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--brand-subtle)] text-[var(--brand)] rounded-lg transition-colors cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeletingQuote(q)}
                          title={isAr ? "حذف عرض السعر" : "Delete"}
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

      {/* CREATE & EDIT QUOTATION MODAL */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmitting && setIsAddModalOpen(false)}
        title={
          editingQuote
            ? (isAr ? `تعديل عرض السعر (${editingQuote.invoiceNumber})` : `Edit Quotation (${editingQuote.invoiceNumber})`)
            : (isAr ? "إنشاء عرض سعر جديد" : "New Sales Quotation")
        }
        size="6xl"
      >
        <form onSubmit={handleSubmitQuote} className="space-y-4">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                {isAr ? "العميل *" : "Customer *"}
              </label>
              <SearchableSelect
                options={customerOptions}
                value={customerId}
                onChange={(val) => setCustomerId(val)}
                placeholder={isAr ? "-- اختر العميل --" : "-- Select Customer --"}
                searchPlaceholder={isAr ? "ابحث بالاسم، الكود، أو الضريبة..." : "Search customer..."}
                isAr={isAr}
                required={true}
                clearable={false}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                {isAr ? "المستودع المرجعي *" : "Warehouse *"}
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                {isAr ? "تاريخ العرض" : "Quote Date"}
              </label>
              <DateInput
                required
                value={date}
                onChange={setDate}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                {isAr ? "صلاحية العرض حتى" : "Valid Until"}
              </label>
              <DateInput
                required
                value={dueDate}
                onChange={setDueDate}
              />
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-3 pt-2">
            <div className="sticky top-0 z-20 bg-[var(--bg-surface)] py-2 border-b border-[var(--border)] flex items-center justify-between">
              <h3 className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                <FileText className="w-4 h-4 text-[var(--positive)]" />
                <span>{isAr ? `بنود عرض السعر (${items.length})` : `Quote Items (${items.length})`}</span>
              </h3>
              <button
                type="button"
                onClick={handleAddItem}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--brand-subtle)] text-[var(--brand)] hover:bg-[var(--brand)] hover:text-[var(--brand-on)] rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? "إضافة صنف" : "Add Item"}</span>
              </button>
            </div>

            <div className="border border-[var(--border)] rounded-[var(--radius-md)] overflow-visible bg-[var(--bg-subtle)]">
              {items.length === 0 ? (
                <div className="p-6 text-center text-[var(--text-secondary)] text-xs font-bold">
                  {isAr ? "لم يتم إضافة أصناف بعد. اضغط على 'إضافة بند' لإدراج صنف في عرض السعر." : "No items added."}
                </div>
              ) : (
                <table className="w-full text-xs text-right">
                  <thead>
                    <tr className="bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold border-b border-[var(--border-strong)]">
                      <th className="p-3 w-[44%] min-w-[300px]">{isAr ? "الصنف (ابحث بالاسم أو الكود)" : "Product"}</th>
                      <th className="p-3 text-center w-24">{isAr ? "الكمية" : "Qty"}</th>
                      <th className="p-3 text-center w-32">{isAr ? "السعر" : "Unit Price"}</th>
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
                            placeholder={isAr ? "السعر" : "Price"}
                            value={item.unitPrice}
                            onChange={(e) => handleUpdateItem(idx, "unitPrice", e.target.value)}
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

                        <td className="p-2.5 text-center font-mono font-bold text-[var(--positive)] text-xs whitespace-nowrap">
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
              {/* Always-visible Add Item bar directly below the last item */}
              <div className="px-3 py-2 bg-[var(--bg-surface)] border-t border-[var(--border)] flex items-center justify-between rounded-b-[var(--radius-md)]">
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--brand-subtle)] text-[var(--brand)] hover:bg-[var(--brand)] hover:text-[var(--brand-on)] rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isAr ? "إضافة صنف آخر" : "Add Another Item"}</span>
                </button>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {isAr ? `إجمالي البنود: ${items.length}` : `Total items: ${items.length}`}
                </span>
              </div>
            </div>
          </div>

          {/* Discount & Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <label className="block text-xs font-bold text-[var(--text-primary)] mb-1">
                    {isAr ? "نوع الخصم" : "Discount Type"}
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
                  {isAr ? "ملاحظات وشروط العرض" : "Remarks"}
                </label>
                <input
                  type="text"
                  placeholder={isAr ? "مدة التسليم، شروط التوريد..." : "Terms & Conditions..."}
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
                <span>{isAr ? "قيمة الخصم:" : "Discount Amount:"}</span>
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
              <div className="flex justify-between py-2 font-bold text-sm text-[var(--positive)]">
                <span>{isAr ? "إجمالي قيمة العرض:" : "Quotation Total:"}</span>
                <span className="font-mono">{formatCurrency(grandTotal, organization.currency, locale)}</span>
              </div>
            </div>
          </div>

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
              <span>{editingQuote ? (isAr ? "تحديث العرض" : "Update Quote") : (isAr ? "حفظ عرض السعر" : "Save Quote")}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* DELETE CONFIRM MODAL */}
      <Modal
        isOpen={!!deletingQuote}
        onClose={() => !isSubmitting && setDeletingQuote(null)}
        title={isAr ? "تأكيد حذف عرض السعر" : "Confirm Deletion"}
        size="md"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-4 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-md)] text-[var(--negative)]">
            <AlertTriangle className="w-8 h-8 shrink-0" />
            <div className="text-xs">
              <p className="font-bold text-sm mb-0.5">{isAr ? "تأكيد الحذف" : "Confirm Delete"}</p>
              <p>{isAr ? `هل أنت متأكد من حذف عرض السعر رقم (${deletingQuote?.invoiceNumber})؟` : `Are you sure you want to delete quotation ${deletingQuote?.invoiceNumber}?`}</p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setDeletingQuote(null)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleConfirmDelete}
              className="flex items-center gap-2 px-5 py-2 bg-[var(--negative)] hover:opacity-90 text-[var(--brand-on)] rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isAr ? "نعم، حذف" : "Yes, Delete"}</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* PRINT / VIEW MODAL */}
      {(selectedQuote || printQuote) && (
        <ZatcaInvoiceModal
          invoice={(selectedQuote || printQuote)!}
          isOpen={true}
          onClose={() => {
            setSelectedQuote(null);
            setPrintQuote(null);
          }}
        />
      )}
    </div>
  );
}
