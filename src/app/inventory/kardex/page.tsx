"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useERP } from "@/context/erp-context";
import { computeStockKardex } from "@/lib/accounting-engine";
import { formatCurrency, formatDate } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { StockCardRecord, StockMovement } from "@/types/erp";
import {
  FileXls as FileSpreadsheet,
  Package,
  Warehouse as WarehouseIcon,
  CalendarBlank as Calendar,
  ArrowDownRight,
  ArrowUpRight,
  Printer,
  DownloadSimple as Download,
  Eye,
  PencilSimple as Edit,
  Trash as Trash2,
  Image as ImageIcon,
  Funnel as Filter,
  CheckCircle as CheckCircle2,
  WarningCircle as AlertCircle,
  Buildings as Building2,
  User,
  CircleNotch as Loader2,
} from "@phosphor-icons/react";

export default function KardexPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} columns={8} summaryCards={4} isAr={true} />}>
      <KardexContent />
    </Suspense>
  );
}

function KardexContent() {
  const searchParams = useSearchParams();
  const urlProductId = searchParams ? searchParams.get("productId") : null;

  const {
    products, warehouses, stockMovements, customers, suppliers,
    updateStockMovement, deleteStockMovement, locale, organization,
    currentUser, hasPermission, showToast, isLoadingData
  } = useERP();

  const isAr = locale === "ar";

  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (urlProductId && products.some(p => p.id === urlProductId)) {
      setSelectedProductId(urlProductId);
    } else if (products.length > 0 && (!selectedProductId || !products.some(p => p.id === selectedProductId))) {
      setSelectedProductId(products[0].id);
    }
  }, [urlProductId, products, selectedProductId]);

  // Modals state
  const [viewRecord, setViewRecord] = useState<StockCardRecord | null>(null);
  const [editRecord, setEditRecord] = useState<StockCardRecord | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Edit Form State
  const [editDate, setEditDate] = useState<string>("");
  const [editQuantity, setEditQuantity] = useState<number>(0);
  const [editUnitCost, setEditUnitCost] = useState<number>(0);
  const [editWarehouseId, setEditWarehouseId] = useState<string>("");
  const [editPartnerName, setEditPartnerName] = useState<string>("");
  const [editNotes, setEditNotes] = useState<string>("");

  const selectedProduct = products.find(p => p.id === selectedProductId) || products[0];

  // Compute all kardex records with opening balance as baseline
  const allKardexRecords = selectedProduct
    ? computeStockKardex(selectedProduct.id, selectedWarehouseId, stockMovements, warehouses, customers, suppliers)
    : [];

  // Filter by date range if provided
  const kardexRecords = allKardexRecords.filter(r => {
    if (dateFrom && r.date < dateFrom) return false;
    if (dateTo && r.date > dateTo) return false;
    return true;
  });

  // Report 18 Item 5: Actual live stock at top of Kardex must strictly match the cumulative Kardex balance at bottom
  const currentTotalStock: number = selectedProduct
    ? (allKardexRecords.length > 0
        ? (Number(allKardexRecords[allKardexRecords.length - 1].runningBalance) || 0)
        : 0)
    : 0;

  const currentValuation = currentTotalStock * (selectedProduct?.costPrice || 0);

  // Open Edit Modal with initialized values
  const handleOpenEdit = (rec: StockCardRecord) => {
    setFormError(null);
    setEditRecord(rec);
    setEditDate(rec.date);
    setEditQuantity(rec.inQuantity > 0 ? rec.inQuantity : rec.outQuantity);
    setEditUnitCost(rec.unitCost);
    setEditWarehouseId(rec.warehouseId || warehouses[0]?.id || "");
    setEditPartnerName(rec.partnerName || "");
    setEditNotes(rec.notes || "");
  };

  // Submit Edit Movement
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRecord?.movementId) return;
    setFormError(null);
    setIsSubmitting(true);

    try {
      const isIncoming = editRecord.inQuantity > 0 || editRecord.movementType === "opening_balance" || editRecord.movementType === "purchase_receipt" || editRecord.movementType === "sales_return";
      const signedQty = isIncoming ? Math.abs(editQuantity) : -Math.abs(editQuantity);

      await updateStockMovement(editRecord.movementId, {
        date: editDate,
        quantity: signedQty,
        unitCost: editUnitCost,
        totalCost: Math.abs(signedQty * editUnitCost),
        warehouseId: editWarehouseId,
        partnerName: editPartnerName,
        notes: editNotes,
      });

      setEditRecord(null);
    } catch (err: any) {
      console.error("Failed to update movement:", err);
      const errMsg = err?.message || (isAr ? "فشل تعديل حركة المخزون" : "Failed to update movement");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Confirm Delete Movement
  const handleConfirmDelete = async () => {
    if (!deleteTargetId) return;
    setIsSubmitting(true);
    try {
      await deleteStockMovement(deleteTargetId);
      setDeleteTargetId(null);
    } catch (err: any) {
      console.error("Failed to delete movement:", err);
      showToast(err?.message || (isAr ? "فشل حذف حركة المخزون" : "Failed to delete movement"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Export Excel / CSV with UTF-8 BOM for perfect Arabic display
  const handleExportExcel = () => {
    if (!selectedProduct) return;

    const headers = [
      isAr ? "التاريخ" : "Date",
      isAr ? "نوع الحركة" : "Movement Type",
      isAr ? "رقم المرجع" : "Ref Number",
      isAr ? "الطرف / العميل / المورد" : "Party / Partner",
      isAr ? "المستودع" : "Warehouse",
      isAr ? "الوارد" : "In Qty",
      isAr ? "المنصرف" : "Out Qty",
      isAr ? "تكلفة الوحدة" : "Unit Cost",
      isAr ? "إجمالي الحركة" : "Total Cost",
      isAr ? "الرصيد التراكمي" : "Running Balance",
      isAr ? "ملاحظات" : "Notes",
    ];

    const rows = kardexRecords.map(r => [
      r.date,
      r.movementType,
      r.referenceNumber,
      `"${(r.partnerName || "").replace(/"/g, '""')}"`,
      `"${(r.warehouseName || "").replace(/"/g, '""')}"`,
      r.inQuantity > 0 ? r.inQuantity : 0,
      r.outQuantity > 0 ? r.outQuantity : 0,
      r.unitCost,
      r.totalCost,
      r.runningBalance,
      `"${(r.notes || "").replace(/"/g, '""')}"`,
    ]);

    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Kardex_${selectedProduct.sku}_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const canManageInventory = hasPermission(["super_admin", "tenant_admin", "inventory_manager"]);

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={8} summaryCards={4} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)] print:hidden">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <FileSpreadsheet className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "كارت الصنف وحركة المخزون (Kardex)" : "Stock Card & Kardex Ledger"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? "سجل تتبعي تفصيلي معتمد يبدأ بالرصيد الافتتاحي ويوثق أطراف المعاملات وإجمالي الرصيد التراكمي"
              : "Comprehensive inventory audit trail starting with opening stock, partner tracking, and running balances"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--positive)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>{isAr ? "تصدير Excel (CSV)" : "Export CSV"}</span>
          </button>

          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-4 py-2 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? "طباعة كارت الصنف (PDF)" : "Print Kardex"}</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] print:hidden">
        <div>
          <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
            {isAr ? "اختر المنتج:" : "Select Product:"}
          </label>
          <select
            value={selectedProductId}
            onChange={(e) => setSelectedProductId(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-bold"
          >
            {products.map(p => (
              <option key={p.id} value={p.id}>
                {p.nameAr} ({p.sku})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
            {isAr ? "المستودع:" : "Warehouse:"}
          </label>
          <select
            value={selectedWarehouseId}
            onChange={(e) => setSelectedWarehouseId(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-semibold"
          >
            <option value="all">{isAr ? "جميع المستودعات (إجمالي)" : "All Warehouses (Consolidated)"}</option>
            {warehouses.map(w => (
              <option key={w.id} value={w.id}>{w.nameAr} ({w.code})</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
            {isAr ? "من تاريخ:" : "Date From:"}
          </label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
            {isAr ? "إلى تاريخ:" : "Date To:"}
          </label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
          />
        </div>
      </div>

      {/* Printable Document Header (Visible only when printing) */}
      <div className="hidden print:block border-b-2 border-[var(--border)] pb-4 mb-4 text-[var(--text-primary)] font-sans">
        <div className="flex justify-between items-start">
          <div>
            <h2 className="text-xl font-black">{organization.nameAr}</h2>
            <div className="text-xs text-[var(--text-secondary)] mt-0.5">{organization.nameEn}</div>
            <div className="text-xs mt-1">الرقم الضريبي: <b>{organization.taxNumber}</b> | س.ت: <b>{organization.commercialRegister || "---"}</b></div>
            <div className="text-xs text-[var(--text-secondary)]">{organization.address}</div>
          </div>
          <div className="text-left text-xs space-y-0.5">
            <div className="text-sm font-bold text-[var(--positive)]">كارت حركة الصنف (Kardex Report)</div>
            <div>المستودع: <b>{selectedWarehouseId === "all" ? "جميع المستودعات" : warehouses.find(w => w.id === selectedWarehouseId)?.nameAr}</b></div>
            <div>تاريخ التقرير: <b>{new Date().toISOString().replace("T", " ").substring(0, 19)}</b></div>
            <div>المطبوع بواسطة: <b>{currentUser.name}</b></div>
          </div>
        </div>
      </div>

      {/* Selected Product Card */}
      {selectedProduct && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {/* Product Image */}
              <div className="w-16 h-16 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] border border-[var(--border)] flex items-center justify-center overflow-hidden shrink-0 shadow-inner">
                {selectedProduct.imageUrl ? (
                  <img
                    src={selectedProduct.imageUrl}
                    alt={selectedProduct.nameAr}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Package className="w-8 h-8 text-[var(--text-secondary)]" />
                )}
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-xs bg-[var(--bg-subtle)] text-[var(--positive)] px-2 py-0.5 rounded-lg border border-[var(--border)]">
                    {selectedProduct.sku}
                  </span>
                  <span className="text-[var(--text-secondary)] font-mono text-xs">{selectedProduct.barcode}</span>
                </div>
                <h2 className="text-base font-bold text-[var(--text-primary)] mt-1">
                  {isAr ? selectedProduct.nameAr : selectedProduct.nameEn}
                </h2>
                <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {isAr ? "سعر البيع: " : "Selling Price: "}
                  <b className="text-[var(--text-primary)] font-mono">{formatCurrency(selectedProduct.sellingPrice, organization.currency, locale)}</b>
                </div>
              </div>
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 w-full md:w-auto">
              <div className="bg-[var(--bg-subtle)] border border-[var(--border)] p-3 rounded-[var(--radius-md)] min-w-[130px]">
                <span className="text-[11px] text-[var(--text-secondary)] font-medium block">{isAr ? "سعر التكلفة" : "Unit Cost"}</span>
                <span className="text-sm font-black font-mono text-[var(--text-primary)] mt-0.5 block">
                  {formatCurrency(selectedProduct.costPrice, organization.currency, locale)}
                </span>
              </div>

              <div className="bg-[var(--bg-subtle)] border border-[var(--border)] p-3 rounded-[var(--radius-md)] min-w-[130px]">
                <span className="text-[11px] text-[var(--text-secondary)] font-medium block">{isAr ? "الرصيد الفعلي الحالي" : "Actual Stock"}</span>
                <span className="text-sm font-black font-mono text-[var(--positive)] mt-0.5 block">
                  {currentTotalStock} {isAr ? "قطعة" : "pcs"}
                </span>
              </div>

              <div className="bg-[var(--bg-subtle)] border border-[var(--border)] p-3 rounded-[var(--radius-md)] min-w-[130px] col-span-2 sm:col-span-1">
                <span className="text-[11px] text-[var(--text-secondary)] font-medium block">{isAr ? "قيمة المخزون بالتكلفة" : "Valuation Value"}</span>
                <span className="text-sm font-black font-mono text-[var(--brand)] mt-0.5 block">
                  {formatCurrency(currentValuation, organization.currency, locale)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Kardex Ledger Table */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse print:text-[var(--text-primary)]">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)] print:bg-[var(--bg-subtle)] print:text-[var(--text-primary)]">
                <th className="p-3.5 rounded-r-lg">{isAr ? "التاريخ" : "Date"}</th>
                <th className="p-3.5">{isAr ? "نوع الحركة" : "Movement Type"}</th>
                <th className="p-3.5 font-mono">{isAr ? "رقم المرجع" : "Ref Number"}</th>
                <th className="p-3.5">{isAr ? "الطرف (العميل / المورد / المصدر)" : "Party / Partner"}</th>
                <th className="p-3.5">{isAr ? "المستودع" : "Warehouse"}</th>
                <th className="p-3.5 text-center text-[var(--positive)] print:text-[var(--text-primary)]">{isAr ? "الوارد (In)" : "In Qty"}</th>
                <th className="p-3.5 text-center text-[var(--negative)] print:text-[var(--text-primary)]">{isAr ? "المنصرف (Out)" : "Out Qty"}</th>
                <th className="p-3.5 text-center font-mono">{isAr ? "تكلفة الوحدة" : "Unit Cost"}</th>
                <th className="p-3.5 text-center font-mono">{isAr ? "إجمالي الحركة" : "Total Cost"}</th>
                <th className="p-3.5 text-center font-mono text-[var(--positive)] print:text-[var(--text-primary)]">{isAr ? "الرصيد التراكمي" : "Running Balance"}</th>
                <th className="p-3.5 rounded-l-lg text-center print:hidden">{isAr ? "إجراءات" : "Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] font-mono print:divide-[var(--border)]">
              {kardexRecords.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-10 text-center text-[var(--text-secondary)] font-sans">
                    {isAr ? "لا توجد حركات مسجلة لهذا الصنف بالفترة والمستودع المحددين" : "No movements found for this selection"}
                  </td>
                </tr>
              ) : (
                kardexRecords.map((r, idx) => (
                  <tr key={idx} className="hover:bg-[var(--bg-subtle)] transition-colors print:hover:bg-transparent">
                    <td className="p-3.5 text-[var(--text-primary)] font-sans print:text-[var(--text-primary)]">{formatDate(r.date, locale)}</td>
                    <td className="p-3.5 font-sans font-bold">
                      {r.movementType === "opening_balance" && (
                        <span className="px-2 py-0.5 rounded-lg bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)] text-[11px]">
                          {isAr ? "رصيد افتتاحي" : "Opening Balance"}
                        </span>
                      )}
                      {r.movementType === "purchase_receipt" && (
                        <span className="px-2 py-0.5 rounded-lg bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)] text-[11px]">
                          {isAr ? "توريد مشتريات" : "Purchase Receipt"}
                        </span>
                      )}
                      {r.movementType === "sales_issue" && (
                        <span className="px-2 py-0.5 rounded-lg bg-[var(--negative-subtle)] text-[var(--negative)] border border-[var(--negative)] text-[11px]">
                          {isAr ? "صرف مبيعات" : "Sales Issue"}
                        </span>
                      )}
                      {r.movementType === "sales_return" && (
                        <span className="px-2 py-0.5 rounded-lg bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)] text-[11px]">
                          {isAr ? "مرتجع مبيعات" : "Sales Return"}
                        </span>
                      )}
                      {r.movementType === "purchase_return" && (
                        <span className="px-2 py-0.5 rounded-lg bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)] text-[11px]">
                          {isAr ? "مرتجع مشتريات" : "Purchase Return"}
                        </span>
                      )}
                      {(r.movementType === "transfer_in" || r.movementType === "transfer_out") && (
                        <span className="px-2 py-0.5 rounded-lg bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)] text-[11px]">
                          {isAr ? "تحويل مستودعي" : "Transfer"}
                        </span>
                      )}
                      {r.movementType === "adjustment" && (
                        <span className="px-2 py-0.5 rounded-lg bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)] text-[11px]">
                          {isAr ? "تسوية جردية" : "Adjustment"}
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 text-[var(--text-primary)] font-bold print:text-[var(--text-primary)]">{r.referenceNumber}</td>
                    <td className="p-3.5 font-sans font-semibold text-[var(--text-primary)] print:text-[var(--text-primary)]">
                      {r.partnerName || "---"}
                    </td>
                    <td className="p-3.5 font-sans text-[var(--text-secondary)] print:text-[var(--text-primary)]">
                      {r.warehouseName || "---"}
                    </td>
                    <td className="p-3.5 text-center font-bold text-[var(--positive)] print:text-[var(--text-primary)]">
                      {r.inQuantity > 0 ? ("+" + r.inQuantity) : "-"}
                    </td>
                    <td className="p-3.5 text-center font-bold text-[var(--negative)] print:text-[var(--text-primary)]">
                      {r.outQuantity > 0 ? ("-" + r.outQuantity) : "-"}
                    </td>
                    <td className="p-3.5 text-center text-[var(--text-primary)] print:text-[var(--text-primary)]">
                      {formatCurrency(r.unitCost, organization.currency, locale)}
                    </td>
                    <td className="p-3.5 text-center text-[var(--text-primary)] print:text-[var(--text-primary)]">
                      {formatCurrency(r.totalCost, organization.currency, locale)}
                    </td>
                    <td className="p-3.5 text-center font-black text-[var(--text-primary)] bg-[var(--bg-subtle)] print:bg-transparent print:text-[var(--text-primary)]">
                      {r.runningBalance}
                    </td>
                    <td className="p-3.5 text-center print:hidden">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setViewRecord(r)}
                          title={isAr ? "عرض تفاصيل الحركة" : "View Transaction"}
                          className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canManageInventory && r.movementId && (
                          <>
                            <button
                              onClick={() => handleOpenEdit(r)}
                              title={isAr ? "تعديل الحركة" : "Edit Transaction"}
                              className="p-1 text-[var(--text-secondary)] hover:text-[var(--positive)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setDeleteTargetId(r.movementId || null)}
                              title={isAr ? "حذف الحركة" : "Delete Transaction"}
                              className="p-1 text-[var(--text-secondary)] hover:text-[var(--negative)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {kardexRecords.length > 0 && (
              <tfoot>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold border-t border-[var(--border-strong)] font-mono print:bg-[var(--bg-subtle)] print:text-[var(--text-primary)]">
                  <td colSpan={5} className="p-3.5 font-sans">
                    {isAr ? "الإجمالي الكلي للحركات المعروضة:" : "Totals:"}
                  </td>
                  <td className="p-3.5 text-center text-[var(--positive)] print:text-[var(--text-primary)] font-bold">
                    +{kardexRecords.reduce((sum, r) => sum + r.inQuantity, 0)}
                  </td>
                  <td className="p-3.5 text-center text-[var(--negative)] print:text-[var(--text-primary)] font-bold">
                    -{kardexRecords.reduce((sum, r) => sum + r.outQuantity, 0)}
                  </td>
                  <td colSpan={2} className="p-3.5 text-center text-[var(--text-secondary)] print:text-[var(--text-primary)]">
                    {formatCurrency(kardexRecords.reduce((sum, r) => sum + r.totalCost, 0), organization.currency, locale)}
                  </td>
                  <td className="p-3.5 text-center text-[var(--positive)] font-black text-sm print:text-[var(--text-primary)]">
                    {kardexRecords[kardexRecords.length - 1]?.runningBalance || 0}
                  </td>
                  <td className="print:hidden"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* View Transaction Modal */}
      <Modal
        isOpen={!!viewRecord}
        onClose={() => setViewRecord(null)}
        title={isAr ? "تفاصيل حركة المخزون (Kardex Entry)" : "Transaction Details"}
        maxWidth="xl"
      >
        {viewRecord && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
              <div>
                <span className="text-[var(--text-secondary)] block text-[11px]">{isAr ? "نوع الحركة:" : "Movement Type:"}</span>
                <span className="font-bold text-[var(--text-primary)] text-sm mt-0.5 block">{viewRecord.movementType}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)] block text-[11px]">{isAr ? "رقم المرجع / الفاتورة:" : "Reference Number:"}</span>
                <span className="font-mono font-bold text-[var(--positive)] text-sm mt-0.5 block">{viewRecord.referenceNumber}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)] block text-[11px]">{isAr ? "التاريخ:" : "Date:"}</span>
                <span className="font-mono text-[var(--text-primary)] mt-0.5 block">{formatDate(viewRecord.date, locale)}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)] block text-[11px]">{isAr ? "المستودع:" : "Warehouse:"}</span>
                <span className="font-semibold text-[var(--text-primary)] mt-0.5 block">{viewRecord.warehouseName || "---"}</span>
              </div>
              <div className="col-span-2">
                <span className="text-[var(--text-secondary)] block text-[11px]">{isAr ? "الطرف / العميل / المورد:" : "Party / Partner:"}</span>
                <span className="font-bold text-[var(--text-primary)] text-sm mt-0.5 block">{viewRecord.partnerName || "---"}</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
              <div>
                <span className="text-[var(--text-secondary)] block text-[11px]">{isAr ? "الكمية:" : "Quantity:"}</span>
                <span className={"font-mono font-bold text-sm mt-0.5 block " + (viewRecord.inQuantity > 0 ? "text-[var(--positive)]" : "text-[var(--negative)]")}>
                  {viewRecord.inQuantity > 0 ? `+${viewRecord.inQuantity}` : `-${viewRecord.outQuantity}`}
                </span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)] block text-[11px]">{isAr ? "تكلفة الوحدة:" : "Unit Cost:"}</span>
                <span className="font-mono font-bold text-[var(--text-primary)] text-sm mt-0.5 block">
                  {formatCurrency(viewRecord.unitCost, organization.currency, locale)}
                </span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)] block text-[11px]">{isAr ? "إجمالي التكلفة:" : "Total Cost:"}</span>
                <span className="font-mono font-bold text-[var(--text-primary)] text-sm mt-0.5 block">
                  {formatCurrency(viewRecord.totalCost, organization.currency, locale)}
                </span>
              </div>
            </div>

            {viewRecord.notes && (
              <div className="bg-[var(--bg-subtle)] p-3 rounded-[var(--radius-sm)] border border-[var(--border)]">
                <span className="text-[var(--text-secondary)] block text-[11px]">{isAr ? "ملاحظات وبيان الحركة:" : "Notes:"}</span>
                <span className="text-[var(--text-primary)] mt-1 block font-sans">{viewRecord.notes}</span>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setViewRecord(null)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-[var(--radius-sm)] font-bold"
              >
                {isAr ? "إغلاق" : "Close"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Transaction Modal */}
      <Modal
        isOpen={!!editRecord}
        onClose={() => !isSubmitting && setEditRecord(null)}
        title={isAr ? "تعديل حركة المخزون وإعادة احتساب الرصيد" : "Edit Stock Movement"}
        maxWidth="lg"
      >
        {editRecord && (
          <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
            {formError && (
              <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{formError}</span>
              </div>
            )}
            <div className="p-3 bg-[var(--warning-subtle)] border border-[var(--warning)] rounded-[var(--radius-md)] flex items-center gap-2 text-[var(--warning)]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                {isAr
                  ? "تعديل كمية أو تكلفة الحركة سيعيد احتساب رصيد المستودع والقيود المحاسبية والأرصدة التراكمية تلقائياً."
                  : "Editing this transaction will automatically recalculate warehouse balances and audit logs."}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "التاريخ *" : "Date *"}</label>
                <input
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "المستودع *" : "Warehouse *"}</label>
                <select
                  value={editWarehouseId}
                  onChange={(e) => setEditWarehouseId(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
                >
                  {warehouses.map(w => (
                    <option key={w.id} value={w.id}>{w.nameAr} ({w.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "الكمية *" : "Quantity *"}</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={editQuantity}
                  onChange={(e) => setEditQuantity(parseInt(e.target.value) || 0)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "تكلفة الوحدة *" : "Unit Cost *"}</label>
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  value={editUnitCost}
                  onChange={(e) => setEditUnitCost(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono font-bold"
                />
              </div>

              <div className="col-span-2">
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم الطرف / العميل / المورد" : "Party Name"}</label>
                <input
                  type="text"
                  value={editPartnerName}
                  onChange={(e) => setEditPartnerName(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
                />
              </div>

              <div className="col-span-2">
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "ملاحظات وبيان التعديل" : "Notes"}</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setEditRecord(null)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-[var(--radius-sm)] font-bold disabled:opacity-50 cursor-pointer"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] rounded-[var(--radius-sm)] font-bold disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isAr ? "جاري الحفظ..." : "Saving..."}</span>
                  </>
                ) : (
                  <span>{isAr ? "حفظ وتحديث الرصيد" : "Save Changes"}</span>
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteTargetId}
        onClose={() => !isSubmitting && setDeleteTargetId(null)}
        title={isAr ? "تأكيد حذف حركة المخزون" : "Delete Stock Movement"}
        maxWidth="sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--text-primary)]">
            {isAr
              ? "هل أنت متأكد من رغبتك في حذف هذه الحركة؟ سيتم عكس تأثير الكمية على رصيد المستودع الحالي وتحديث سجل كارت الصنف."
              : "Are you sure you want to delete this movement? The stock impact will be reversed."}
          </p>

          <div className="flex justify-end gap-3 pt-2 border-t border-[var(--border)]">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setDeleteTargetId(null)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-[var(--radius-sm)] font-bold disabled:opacity-50 cursor-pointer"
            >
              {isAr ? "تراجع" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleConfirmDelete}
              className="flex items-center gap-2 px-5 py-2 bg-[var(--negative)] hover:opacity-90 text-[var(--brand-on)] rounded-[var(--radius-sm)] font-bold disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isAr ? "جاري الحذف..." : "Deleting..."}</span>
                </>
              ) : (
                <span>{isAr ? "تأكيد الحذف" : "Confirm Delete"}</span>
              )}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
