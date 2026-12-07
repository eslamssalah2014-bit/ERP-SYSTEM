"use client";

import React, { useState, useMemo } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate, generateId } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { DateInput } from "@/components/ui/primitives";
import SearchableSelect, { SearchableOption } from "@/components/ui/SearchableSelect";
import DocumentPrintViewModal from "@/components/ui/DocumentPrintViewModal";
import { PurchaseInvoice, PurchaseInvoiceItem } from "@/types/erp";
import {
  ShoppingBag,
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
  Buildings as Building2,
  Package,
  CurrencyDollar as DollarSign,
  Tag,
  CalendarBlank as Calendar,
  User,
  Warning as AlertTriangle,
} from "@phosphor-icons/react";

export default function PurchaseOrdersPage() {
  const {
    purchaseInvoices, suppliers, products, warehouses,
    createPurchaseInvoice, updatePurchaseInvoice, deletePurchaseInvoice,
    organization, activeBranchId, currentUser, locale, showToast,
    isLoadingData
  } = useERP();

  const isAr = locale === "ar";
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<PurchaseInvoice | null>(null);
  const [printOrder, setPrintOrder] = useState<PurchaseInvoice | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<PurchaseInvoice | null>(null);
  const [deletingOrder, setDeletingOrder] = useState<PurchaseInvoice | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form State
  const [supplierId, setSupplierId] = useState("");
  const [supplierInvoiceRef, setSupplierInvoiceRef] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 15 * 24 * 3600 * 1000).toISOString().split("T")[0]);
  const [warehouseId, setWarehouseId] = useState("");
  const [discountType, setDiscountType] = useState<"percentage" | "fixed">("percentage");
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<Omit<PurchaseInvoiceItem, "id">[]>([]);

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

  // Filter only purchase orders
  const ordersList = useMemo(() => {
    return purchaseInvoices.filter(inv => inv.invoiceType === "purchase_order");
  }, [purchaseInvoices]);

  // Metrics
  const metrics = useMemo(() => {
    const totalValue = ordersList.reduce((sum, po) => sum + (Number(po.grandTotal) || 0), 0);
    const count = ordersList.length;
    return { totalValue, count };
  }, [ordersList]);

  // Open Create Modal
  const handleOpenAddModal = () => {
    setFormError(null);
    setEditingOrder(null);
    const defaultWh = warehouses.find(w => w.isDefault)?.id || warehouses[0]?.id || "";

    setSupplierId("");
    setWarehouseId(defaultWh);
    setDate(new Date().toISOString().split("T")[0]);
    setDueDate(new Date(Date.now() + 15 * 24 * 3600 * 1000).toISOString().split("T")[0]);
    setSupplierInvoiceRef("");
    setDiscountType("percentage");
    setDiscountValue(0);
    setNotes("");
    setItems([]);
    setIsAddModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEditModal = (order: PurchaseInvoice) => {
    setFormError(null);
    setEditingOrder(order);
    setSupplierId(order.supplierId || "");
    setWarehouseId(order.warehouseId || warehouses[0]?.id || "");
    setDate(order.date || new Date().toISOString().split("T")[0]);
    setDueDate(order.dueDate || order.date || new Date().toISOString().split("T")[0]);
    setSupplierInvoiceRef(order.supplierInvoiceRef || "");
    setDiscountType(order.discountType || "percentage");
    setDiscountValue(order.discountValue || 0);
    setNotes(order.notes || "");

    const orderItems = (order.items || []).map(it => ({
      productId: it.productId,
      productName: it.productName,
      warehouseId: it.warehouseId || order.warehouseId || warehouses[0]?.id || "",
      quantity: it.quantity,
      unitCost: it.unitCost,
      discountPercent: it.discountPercent || 0,
      discountAmount: it.discountAmount || 0,
      taxRate: it.taxRate,
      taxAmount: it.taxAmount,
      total: it.total,
    }));
    setItems(orderItems);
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

  // Handle Save PO
  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const supp = suppliers.find(s => s.id === supplierId);
    if (!supp) {
      setFormError(isAr ? "يرجى اختيار المورد أولاً" : "Please select a supplier first");
      return;
    }

    if (items.length === 0) {
      setFormError(isAr ? "يرجى إضافة صنف واحد على الأقل لأمر الشراء" : "Please add at least one line item");
      return;
    }

    if (items.some(it => !it.productId)) {
      setFormError(isAr ? "يرجى تحديد كافة الأصناف" : "Please select a product for all items");
      return;
    }

    setIsSubmitting(true);

    try {
      if (editingOrder) {
        await updatePurchaseInvoice(editingOrder.id, {
          invoiceType: "purchase_order",
          invoiceNumber: editingOrder.invoiceNumber,
          supplierId: supp.id,
          supplierName: supp.nameAr,
          supplierTaxNumber: supp.taxNumber,
          supplierInvoiceRef: supplierInvoiceRef || undefined,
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
          notes: notes || "أمر شراء وتوريد رسمي",
        });

        setIsAddModalOpen(false);
        setEditingOrder(null);
        showToast(isAr ? `تم تحديث أمر الشراء ${editingOrder.invoiceNumber} بنجاح` : "Purchase order updated successfully", "success");
      } else {
        const poNumber = `PO-${new Date().getFullYear()}-${(ordersList.length + 1).toString().padStart(4, "0")}`;

        const created = await createPurchaseInvoice({
          organizationId: organization.id,
          branchId: activeBranchId,
          invoiceType: "purchase_order",
          invoiceNumber: poNumber,
          supplierInvoiceRef: supplierInvoiceRef || undefined,
          date,
          dueDate,
          supplierId: supp.id,
          supplierName: supp.nameAr,
          supplierTaxNumber: supp.taxNumber,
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
          notes: notes || (isAr ? "أمر شراء وتوريد رسمي" : "Official Purchase Order"),
          createdBy: currentUser.name,
        });

        setIsAddModalOpen(false);
        setSelectedOrder(created);
        showToast(isAr ? `تم إنشاء أمر الشراء (${poNumber}) بنجاح` : "Purchase order created successfully", "success");
      }
    } catch (err: any) {
      console.error("Failed to save purchase order:", err);
      const errMsg = err?.message || (isAr ? "فشل حفظ أمر الشراء" : "Failed to save purchase order");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Delete PO
  const handleConfirmDelete = async () => {
    if (!deletingOrder) return;
    setIsSubmitting(true);
    try {
      await deletePurchaseInvoice(deletingOrder.id);
      setDeletingOrder(null);
      showToast(isAr ? `تم حذف أمر الشراء ${deletingOrder.invoiceNumber}` : "Purchase order deleted", "success");
    } catch (err: any) {
      console.error("Failed to delete purchase order:", err);
      showToast(err?.message || (isAr ? "فشل حذف أمر الشراء" : "Failed to delete"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredOrders = ordersList.filter(po => {
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      return (po.invoiceNumber || "").toLowerCase().includes(query) || (po.supplierName || "").includes(query);
    }
    return true;
  });

  if (isLoadingData) {
    return <TableSkeleton rows={4} columns={7} summaryCards={2} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <ShoppingBag className="w-6 h-6 text-[var(--brand)]" />
            <span>{isAr ? "أوامر الشراء والتوريد (Purchase Orders)" : "Purchase Orders"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr ? "واجهة مخصصة ومستقلة لإنشاء وتتبع أوامر الشراء الصادرة للموردين ومطابقتها قبل إصدار فواتير الشراء" : "Standalone purchase orders workflow without altering stock or accounts payable balances"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleOpenAddModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? "إنشاء أمر شراء جديد" : "New Purchase Order"}</span>
          </button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <div className="text-xs text-[var(--text-secondary)] font-bold mb-1">{isAr ? "إجمالي أوامر الشراء المسجلة" : "Total Purchase Orders"}</div>
          <div className="text-xl font-extrabold text-[var(--text-primary)] font-mono">{metrics.count}</div>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <div className="text-xs text-[var(--text-secondary)] font-bold mb-1">{isAr ? "إجمالي القيمة التقديرية للأوامر" : "Total PO Estimated Value"}</div>
          <div className="text-xl font-extrabold text-[var(--brand)] font-mono">{formatCurrency(metrics.totalValue, organization.currency, locale)}</div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex items-center justify-between gap-3 bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
          <input
            type="text"
            placeholder={isAr ? "بحث برقم أمر الشراء أو اسم المورد..." : "Search PO number or supplier..."}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-3 pr-9 py-2 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                <th className="p-3.5 rounded-r-lg">#</th>
                <th className="p-3.5">{isAr ? "رقم أمر الشراء" : "PO Number"}</th>
                <th className="p-3.5">{isAr ? "المورد" : "Supplier"}</th>
                <th className="p-3.5">{isAr ? "تاريخ الأمر" : "Order Date"}</th>
                <th className="p-3.5">{isAr ? "تاريخ الاستلام المتوقع" : "Expected Delivery"}</th>
                <th className="p-3.5 text-center font-mono">{isAr ? "القيمة الإجمالية" : "Total Amount"}</th>
                <th className="p-3.5 text-center">{isAr ? "الحالة" : "Status"}</th>
                <th className="p-3.5 rounded-l-lg text-center">{isAr ? "الإجراءات" : "Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-12 text-center text-[var(--text-secondary)] font-bold">
                    {isAr ? "لا توجد أوامر شراء مسجلة." : "No purchase orders registered yet."}
                  </td>
                </tr>
              ) : (
                filteredOrders.map((po, idx) => (
                  <tr key={po.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                    <td className="p-3.5 text-[var(--text-secondary)] font-mono">{idx + 1}</td>
                    <td className="p-3.5 font-bold text-[var(--text-primary)] font-mono flex items-center gap-1.5">
                      <ShoppingBag className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
                      <span>{po.invoiceNumber}</span>
                    </td>
                    <td className="p-3.5 text-[var(--text-primary)]">{po.supplierName}</td>
                    <td className="p-3.5 text-[var(--text-secondary)] font-mono">{formatDate(po.date, locale)}</td>
                    <td className="p-3.5 text-[var(--text-secondary)] font-mono">{formatDate(po.dueDate || po.date, locale)}</td>
                    <td className="p-3.5 text-center font-mono font-bold text-[var(--brand)]">
                      {formatCurrency(po.grandTotal, organization.currency, locale)}
                    </td>
                    <td className="p-3.5 text-center">
                      <span className="px-2.5 py-1 bg-[var(--brand-subtle)] text-[var(--brand)] rounded-[var(--radius-sm)] font-bold border border-[var(--border-strong)] text-[11px]">
                        {isAr ? "أمر شراء رسمي" : "Purchase Order"}
                      </span>
                    </td>
                    <td className="p-3.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setSelectedOrder(po)}
                          title={isAr ? "معاينة أمر الشراء" : "View"}
                          className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-lg transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setPrintOrder(po)}
                          title={isAr ? "طباعة أمر الشراء" : "Print"}
                          className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--brand-subtle)] text-[var(--brand)] rounded-lg transition-colors cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleOpenEditModal(po)}
                          title={isAr ? "تعديل أمر الشراء" : "Edit"}
                          className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--brand-subtle)] text-[var(--brand)] rounded-lg transition-colors cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeletingOrder(po)}
                          title={isAr ? "حذف أمر الشراء" : "Delete"}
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

      {/* CREATE & EDIT PURCHASE ORDER MODAL */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmitting && setIsAddModalOpen(false)}
        title={
          editingOrder
            ? (isAr ? `تعديل أمر الشراء (${editingOrder.invoiceNumber})` : `Edit Purchase Order (${editingOrder.invoiceNumber})`)
            : (isAr ? "إنشاء أمر شراء وتوريد جديد" : "New Purchase Order")
        }
        size="6xl"
      >
        <form onSubmit={handleSubmitOrder} className="space-y-4">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                {isAr ? "مستودع الاستلام المتوقع *" : "Warehouse *"}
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
                {isAr ? "تاريخ أمر الشراء" : "Order Date"}
              </label>
              <DateInput
                required
                value={date}
                onChange={setDate}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                {isAr ? "تاريخ التوريد المتوقع" : "Expected Delivery Date"}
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
                <ShoppingBag className="w-4 h-4 text-[var(--brand)]" />
                <span>{isAr ? `بنود أمر الشراء (${items.length})` : `Order Items (${items.length})`}</span>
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
                  {isAr ? "لم يتم إضافة أصناف بعد. اضغط على 'إضافة صنف' لإدراج صنف في أمر الشراء." : "No items added."}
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

          {/* Discount & Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <label className="block text-xs font-bold text-[var(--text-primary)] mb-1">
                    {isAr ? "نوع الخصم المتوقع" : "Discount Type"}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDiscountType("percentage")}
                      className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer ${discountType === "percentage" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                        }`}
                    >
                      % نسبة
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType("fixed")}
                      className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer ${discountType === "fixed" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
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
                  {isAr ? "ملاحظات أمر الشراء" : "Remarks"}
                </label>
                <input
                  type="text"
                  placeholder={isAr ? "تعليمات الشحن والتسليم..." : "Shipping remarks..."}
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
              <div className="flex justify-between py-2 font-bold text-sm text-[var(--brand)]">
                <span>{isAr ? "إجمالي قيمة أمر الشراء:" : "PO Total:"}</span>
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
              <span>{editingOrder ? (isAr ? "تحديث أمر الشراء" : "Update PO") : (isAr ? "حفظ أمر الشراء" : "Save PO")}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* DELETE CONFIRM MODAL */}
      <Modal
        isOpen={!!deletingOrder}
        onClose={() => !isSubmitting && setDeletingOrder(null)}
        title={isAr ? "تأكيد حذف أمر الشراء" : "Confirm Deletion"}
        size="md"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-4 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-md)] text-[var(--negative)]">
            <AlertTriangle className="w-8 h-8 shrink-0" />
            <div className="text-xs">
              <p className="font-bold text-sm mb-0.5">{isAr ? "تأكيد الحذف" : "Confirm Delete"}</p>
              <p>{isAr ? `هل أنت متأكد من حذف أمر الشراء رقم (${deletingOrder?.invoiceNumber})؟` : `Are you sure you want to delete purchase order ${deletingOrder?.invoiceNumber}?`}</p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setDeletingOrder(null)}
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

      {/* VIEW & PRINT DETAILS MODAL */}
      {(selectedOrder || printOrder) && (
        <DocumentPrintViewModal
          documentData={{
            id: (selectedOrder || printOrder)!.id,
            documentNumber: (selectedOrder || printOrder)!.invoiceNumber,
            documentTitleAr: "أمر شراء وتوريد رسمي",
            documentTitleEn: "Purchase Order",
            date: (selectedOrder || printOrder)!.date,
            dueDate: (selectedOrder || printOrder)!.dueDate,
            partyLabelAr: "المورد المستهدف",
            partyLabelEn: "Target Supplier",
            partyId: (selectedOrder || printOrder)!.supplierId,
            partyName: (selectedOrder || printOrder)!.supplierName,
            partyTaxNumber: (selectedOrder || printOrder)!.supplierTaxNumber,
            partyType: "supplier",
            items: (selectedOrder || printOrder)!.items || [],
            subtotal: (selectedOrder || printOrder)!.subtotal,
            discountTotal: (selectedOrder || printOrder)!.discountTotal,
            taxTotal: (selectedOrder || printOrder)!.taxTotal,
            grandTotal: (selectedOrder || printOrder)!.grandTotal,
            notes: (selectedOrder || printOrder)!.notes,
          }}
          isOpen={true}
          onClose={() => {
            setSelectedOrder(null);
            setPrintOrder(null);
          }}
        />
      )}
    </div>
  );
}
