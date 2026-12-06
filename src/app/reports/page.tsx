"use client";

import React, { useState, useMemo } from "react";
import { useERP } from "@/context/erp-context";
import { computeStockBalanceReport, computeIncomeStatement } from "@/lib/accounting-engine";
import { formatDate, getCurrencyLabel } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { Button } from "@/components/ui/primitives/Button";
import { Input, Select, FieldLabel } from "@/components/ui/primitives/Input";
import { Badge } from "@/components/ui/primitives/Badge";
import { Tabs } from "@/components/ui/primitives/Tabs";
import { DataTable, DataTableColumn } from "@/components/ui/primitives/DataTable";
import { Amount, Qty, BdiCode, DateInput } from "@/components/ui/primitives/Numeric";
import { DateRangePicker } from "@/components/ui/primitives/DateRangePicker";
import { PageHeader } from "@/components/ui/primitives/BrandMotifs";
import { Printer, DownloadSimple, MagnifyingGlass, Plus, LockKey } from "@phosphor-icons/react";

type ReportTab = "stock_balance" | "inventory" | "vat" | "change_history" | "period_closing";

export default function ReportsPage() {
  const {
    products,
    categories,
    units,
    warehouses,
    stockMovements,
    productChangeLogs,
    periodClosings,
    createPeriodClosing,
    salesInvoices,
    purchaseInvoices,
    accounts,
    journalEntries,
    organization,
    currentUser,
    locale,
    hasPermission,
    showToast,
    isLoadingData,
  } = useERP();

  const isAr = locale === "ar";
  const currLabel = getCurrencyLabel(organization.currency, locale);

  const [selectedReport, setSelectedReport] = useState<ReportTab>("stock_balance");

  // Stock Balance filters
  const [sbDateFrom, setSbDateFrom] = useState("");
  const [sbDateTo, setSbDateTo] = useState("");
  const [sbWarehouseId, setSbWarehouseId] = useState("all");
  const [sbCategoryId, setSbCategoryId] = useState("all");
  const [sbProductId, setSbProductId] = useState("all");

  // Change History filters
  const [chProductId, setChProductId] = useState("all");
  const [chChangeType, setChChangeType] = useState("all");
  const [chDateFrom, setChDateFrom] = useState("");
  const [chDateTo, setChDateTo] = useState("");

  // Inventory Valuation filters
  const [invSearchQuery, setInvSearchQuery] = useState("");
  const [invWarehouseId, setInvWarehouseId] = useState("all");
  const [invCategoryId, setInvCategoryId] = useState("all");

  // Period Closing modal state
  const [isClosingModalOpen, setIsClosingModalOpen] = useState(false);
  const [closingPeriodType, setClosingPeriodType] = useState<"monthly" | "quarterly" | "yearly">("monthly");
  const [closingPeriodLabel, setClosingPeriodLabel] = useState(
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`
  );
  const [closingDate, setClosingDate] = useState(new Date().toISOString().split("T")[0]);
  const [closingNotes, setClosingNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const stockBalanceRows = useMemo(
    () =>
      computeStockBalanceReport(products, categories, units, warehouses, stockMovements, {
        dateFrom: sbDateFrom || undefined,
        dateTo: sbDateTo || undefined,
        warehouseId: sbWarehouseId,
        categoryId: sbCategoryId,
        productId: sbProductId,
      }),
    [products, categories, units, warehouses, stockMovements, sbDateFrom, sbDateTo, sbWarehouseId, sbCategoryId, sbProductId]
  );

  const sbTotals = useMemo(
    () => ({
      openingQty: stockBalanceRows.reduce((s, r) => s + r.openingQuantity, 0),
      openingVal: stockBalanceRows.reduce((s, r) => s + r.openingValue, 0),
      inQty: stockBalanceRows.reduce((s, r) => s + r.inQuantity, 0),
      inVal: stockBalanceRows.reduce((s, r) => s + r.inValue, 0),
      outQty: stockBalanceRows.reduce((s, r) => s + r.outQuantity, 0),
      outVal: stockBalanceRows.reduce((s, r) => s + r.outValue, 0),
      closingQty: stockBalanceRows.reduce((s, r) => s + r.closingQuantity, 0),
      closingVal: stockBalanceRows.reduce((s, r) => s + r.closingValue, 0),
      expectedSellingVal: stockBalanceRows.reduce((s, r) => s + r.expectedSellingValue, 0),
    }),
    [stockBalanceRows]
  );

  const filteredChangeLogs = useMemo(
    () =>
      productChangeLogs.filter((log) => {
        if (chProductId !== "all" && log.productId !== chProductId) return false;
        if (chChangeType !== "all" && log.changeType !== chChangeType) return false;
        if (chDateFrom && log.createdAt.split(" ")[0] < chDateFrom) return false;
        if (chDateTo && log.createdAt.split(" ")[0] > chDateTo) return false;
        return true;
      }),
    [productChangeLogs, chProductId, chChangeType, chDateFrom, chDateTo]
  );

  const { openingInventoryValue, purchasesValue, closingInventoryValue, periodicCOGS } =
    computeIncomeStatement(accounts, journalEntries, products, purchaseInvoices, stockMovements);

  const totalSalesTaxable = salesInvoices.reduce((sum, inv) => sum + inv.subtotal, 0);
  const totalSalesVat = salesInvoices.reduce((sum, inv) => sum + inv.taxTotal, 0);
  const totalPurchasesTaxable = purchaseInvoices.reduce((sum, inv) => sum + inv.subtotal, 0);
  const totalPurchasesVat = purchaseInvoices.reduce((sum, inv) => sum + inv.taxTotal, 0);
  const netVatPayable = totalSalesVat - totalPurchasesVat;

  const filteredInventoryProducts = useMemo(() => {
    return products
      .filter((p) => {
        if (invCategoryId !== "all" && p.categoryId !== invCategoryId) return false;
        if (invSearchQuery.trim()) {
          const q = invSearchQuery.toLowerCase().trim();
          const matchSku = p.sku.toLowerCase().includes(q);
          const matchName =
            (p.nameAr || "").toLowerCase().includes(q) ||
            (p.nameEn || "").toLowerCase().includes(q);
          if (!matchSku && !matchName) return false;
        }
        return true;
      })
      .map((p) => {
        const qty =
          invWarehouseId === "all"
            ? Object.values(p.warehouseStock || {}).reduce((a, b) => a + b, 0)
            : p.warehouseStock?.[invWarehouseId] || 0;
        return {
          ...p,
          qty,
          costVal: qty * p.costPrice,
          sellVal: qty * p.sellingPrice,
        };
      });
  }, [products, invCategoryId, invWarehouseId, invSearchQuery]);

  const invTotals = useMemo(
    () =>
      filteredInventoryProducts.reduce(
        (acc, p) => ({
          totalQuantity: acc.totalQuantity + p.qty,
          totalCostValue: acc.totalCostValue + p.costVal,
          totalExpectedSalesValue: acc.totalExpectedSalesValue + p.sellVal,
        }),
        { totalQuantity: 0, totalCostValue: 0, totalExpectedSalesValue: 0 }
      ),
    [filteredInventoryProducts]
  );

  const downloadCsv = (filename: string, headers: string[], rows: (string | number)[][]) => {
    const csvContent =
      "\uFEFF" + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportCurrent = () => {
    const stamp = new Date().toISOString().split("T")[0];
    if (selectedReport === "stock_balance") {
      downloadCsv(
        `stock-balance-${stamp}.csv`,
        ["SKU", "Name", "Category", "Unit", "Unit Cost", "Selling Price", "Opening Qty", "In Qty", "Out Qty", "Closing Qty", "Cost Value", "Retail Value"],
        [
          ...stockBalanceRows.map((r) => [
            r.sku,
            `"${r.nameAr.replace(/"/g, '""')}"`,
            `"${r.categoryNameAr.replace(/"/g, '""')}"`,
            `"${r.unitSymbol}"`,
            r.costPrice,
            r.sellingPrice,
            r.openingQuantity,
            r.inQuantity,
            r.outQuantity,
            r.closingQuantity,
            r.closingValue,
            r.expectedSellingValue,
          ]),
          ["TOTAL", "", "", "", "", "", sbTotals.openingQty, sbTotals.inQty, sbTotals.outQty, sbTotals.closingQty, sbTotals.closingVal, sbTotals.expectedSellingVal],
        ]
      );
    } else if (selectedReport === "inventory") {
      downloadCsv(
        `inventory-valuation-${stamp}.csv`,
        ["SKU", "Item", "Qty", "Unit Cost", "Selling Price", "Cost Value", "Retail Value"],
        [
          ...filteredInventoryProducts.map((p) => [
            p.sku,
            `"${(isAr ? p.nameAr : p.nameEn).replace(/"/g, '""')}"`,
            p.qty,
            p.costPrice,
            p.sellingPrice,
            p.costVal,
            p.sellVal,
          ]),
          ["TOTAL", "", invTotals.totalQuantity, "", "", invTotals.totalCostValue, invTotals.totalExpectedSalesValue],
        ]
      );
    } else if (selectedReport === "change_history") {
      downloadCsv(
        `product-audit-${stamp}.csv`,
        ["Date", "SKU", "Item", "User", "Type", "Field", "Old Value", "New Value"],
        filteredChangeLogs.map((l) => [
          l.createdAt,
          l.productSku,
          `"${l.productName.replace(/"/g, '""')}"`,
          `"${l.userName.replace(/"/g, '""')}"`,
          l.changeType,
          `"${l.fieldName.replace(/"/g, '""')}"`,
          `"${l.oldValue.replace(/"/g, '""')}"`,
          `"${l.newValue.replace(/"/g, '""')}"`,
        ])
      );
    }
  };

  const handleExecutePeriodClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setIsSubmitting(true);
    try {
      await createPeriodClosing({
        organizationId: organization.id,
        periodType: closingPeriodType,
        periodLabel: closingPeriodLabel,
        closingDate,
        openingInventoryValue,
        purchasesValue,
        closingInventoryValue,
        cogsValue: periodicCOGS,
        notes: closingNotes,
        createdBy: currentUser.name,
      });
      setIsClosingModalOpen(false);
      setClosingNotes("");
    } catch (err: any) {
      const errMsg =
        err?.message || (isAr ? "فشل إقفال الفترة المالية" : "Failed to execute closing");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const canManageClosing = hasPermission(["super_admin", "tenant_admin", "accountant"]);

  // Stock Balance Columns (currency strictly in headers; ZERO tinted columns; RTL-safe <Amount>/<Qty>)
  const stockBalanceColumns = useMemo<DataTableColumn<(typeof stockBalanceRows)[number]>[]>(
    () => [
      {
        id: "sku",
        header: isAr ? "الكود" : "SKU",
        sortable: true,
        sortValue: (r) => r.sku,
        width: 112,
        cell: (r) => <BdiCode className="text-[var(--text-secondary)]">{r.sku}</BdiCode>,
        footer: () => <span>{isAr ? "الإجمالي" : "Total"}</span>,
      },
      {
        id: "name",
        header: isAr ? "الصنف" : "Item",
        sortable: true,
        sortValue: (r) => (isAr ? r.nameAr : r.nameEn),
        minWidth: 180,
        cell: (r) => (
          <div className="leading-tight">
            <div className="font-medium text-[var(--text-primary)] truncate max-w-[240px]">
              {isAr ? r.nameAr : r.nameEn}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">{r.categoryNameAr}</div>
          </div>
        ),
      },
      {
        id: "costPrice",
        header: isAr ? `التكلفة (${currLabel})` : `Cost (${currLabel})`,
        numeric: true,
        sortable: true,
        sortValue: (r) => r.costPrice,
        width: 118,
        cell: (r) => <Amount value={r.costPrice} />,
      },
      {
        id: "sellingPrice",
        header: isAr ? `سعر البيع (${currLabel})` : `Sell Price (${currLabel})`,
        numeric: true,
        sortable: true,
        sortValue: (r) => r.sellingPrice,
        width: 122,
        cell: (r) => <Amount value={r.sellingPrice} />,
      },
      {
        id: "openingQty",
        header: isAr ? "أول المدة" : "Opening",
        numeric: true,
        sortable: true,
        sortValue: (r) => r.openingQuantity,
        width: 96,
        cell: (r) => <Qty value={r.openingQuantity} />,
        footer: () => <Qty value={sbTotals.openingQty} />,
      },
      {
        id: "inQty",
        header: isAr ? "الوارد" : "In",
        numeric: true,
        sortable: true,
        sortValue: (r) => r.inQuantity,
        width: 92,
        cell: (r) =>
          r.inQuantity > 0 ? <Qty value={r.inQuantity} signed /> : <Qty value={0} />,
        footer: () =>
          sbTotals.inQty > 0 ? <Qty value={sbTotals.inQty} signed /> : <Qty value={0} />,
      },
      {
        id: "outQty",
        header: isAr ? "المنصرف" : "Out",
        numeric: true,
        sortable: true,
        sortValue: (r) => r.outQuantity,
        width: 92,
        cell: (r) =>
          r.outQuantity > 0 ? <Qty value={-r.outQuantity} /> : <Qty value={0} />,
        footer: () =>
          sbTotals.outQty > 0 ? <Qty value={-sbTotals.outQty} /> : <Qty value={0} />,
      },
      {
        id: "closingQty",
        header: isAr ? "الرصيد الحالي" : "Closing Qty",
        numeric: true,
        sortable: true,
        sortValue: (r) => r.closingQuantity,
        width: 108,
        cell: (r) => (
          <Qty
            value={r.closingQuantity}
            className="font-semibold"
          />
        ),
        footer: () => <Qty value={sbTotals.closingQty} />,
      },
      {
        id: "closingVal",
        header: isAr ? `قيمة التكلفة (${currLabel})` : `Cost Value (${currLabel})`,
        numeric: true,
        sortable: true,
        sortValue: (r) => r.closingValue,
        width: 136,
        cell: (r) => <Amount value={r.closingValue} className="font-semibold" />,
        footer: () => <Amount value={sbTotals.closingVal} />,
      },
      {
        id: "expectedSellingVal",
        header: isAr ? `القيمة البيعية (${currLabel})` : `Retail Value (${currLabel})`,
        numeric: true,
        sortable: true,
        sortValue: (r) => r.expectedSellingValue,
        width: 142,
        cell: (r) => <Amount value={r.expectedSellingValue} />,
        footer: () => <Amount value={sbTotals.expectedSellingVal} />,
      },
    ],
    [isAr, currLabel, sbTotals]
  );

  // Inventory Valuation Columns
  const inventoryColumns = useMemo<DataTableColumn<(typeof filteredInventoryProducts)[number]>[]>(
    () => [
      {
        id: "sku",
        header: isAr ? "الكود" : "SKU",
        sortable: true,
        sortValue: (r) => r.sku,
        width: 118,
        cell: (r) => <BdiCode className="text-[var(--text-secondary)]">{r.sku}</BdiCode>,
        footer: () => <span>{isAr ? "الإجمالي" : "Total"}</span>,
      },
      {
        id: "name",
        header: isAr ? "الصنف" : "Item",
        sortable: true,
        sortValue: (r) => (isAr ? r.nameAr : r.nameEn),
        minWidth: 200,
        cell: (r) => (
          <span className="font-medium text-[var(--text-primary)]">
            {isAr ? r.nameAr : r.nameEn}
          </span>
        ),
      },
      {
        id: "qty",
        header: isAr ? "الكمية المتاحة" : "Qty on Hand",
        numeric: true,
        sortable: true,
        sortValue: (r) => r.qty,
        width: 120,
        cell: (r) => <Qty value={r.qty} className="font-semibold" />,
        footer: () => <Qty value={invTotals.totalQuantity} />,
      },
      {
        id: "costPrice",
        header: isAr ? `التكلفة (${currLabel})` : `Unit Cost (${currLabel})`,
        numeric: true,
        sortable: true,
        sortValue: (r) => r.costPrice,
        width: 130,
        cell: (r) => <Amount value={r.costPrice} />,
      },
      {
        id: "sellingPrice",
        header: isAr ? `سعر البيع (${currLabel})` : `Selling Price (${currLabel})`,
        numeric: true,
        sortable: true,
        sortValue: (r) => r.sellingPrice,
        width: 130,
        cell: (r) => <Amount value={r.sellingPrice} />,
      },
      {
        id: "costVal",
        header: isAr ? `قيمة المخزون (${currLabel})` : `Cost Value (${currLabel})`,
        numeric: true,
        sortable: true,
        sortValue: (r) => r.costVal,
        width: 145,
        cell: (r) => <Amount value={r.costVal} className="font-semibold" />,
        footer: () => <Amount value={invTotals.totalCostValue} />,
      },
      {
        id: "sellVal",
        header: isAr ? `القيمة البيعية (${currLabel})` : `Retail Value (${currLabel})`,
        numeric: true,
        sortable: true,
        sortValue: (r) => r.sellVal,
        width: 145,
        cell: (r) => <Amount value={r.sellVal} />,
        footer: () => <Amount value={invTotals.totalExpectedSalesValue} />,
      },
    ],
    [isAr, currLabel, invTotals]
  );

  // Product Change History Columns
  const changeLogColumns = useMemo<DataTableColumn<(typeof filteredChangeLogs)[number]>[]>(
    () => [
      {
        id: "createdAt",
        header: isAr ? "التاريخ" : "Date",
        sortable: true,
        sortValue: (r) => r.createdAt,
        width: 125,
        cell: (r) => (
          <BdiCode className="text-[var(--text-secondary)]">
            {formatDate(r.createdAt, locale)}
          </BdiCode>
        ),
      },
      {
        id: "sku",
        header: isAr ? "الكود" : "SKU",
        width: 110,
        cell: (r) => <BdiCode className="text-[var(--text-secondary)]">{r.productSku}</BdiCode>,
      },
      {
        id: "product",
        header: isAr ? "الصنف" : "Item",
        minWidth: 160,
        cell: (r) => <span className="font-medium text-[var(--text-primary)]">{r.productName}</span>,
      },
      {
        id: "user",
        header: isAr ? "المستخدم" : "User",
        width: 130,
        cell: (r) => <span className="text-[var(--text-secondary)]">{r.userName}</span>,
      },
      {
        id: "field",
        header: isAr ? "الحقل" : "Field",
        width: 130,
        cell: (r) => <Badge tone="neutral">{r.fieldName}</Badge>,
      },
      {
        id: "oldValue",
        header: isAr ? "القيمة السابقة" : "Old Value",
        width: 130,
        cell: (r) => <BdiCode className="text-[var(--text-secondary)]">{r.oldValue}</BdiCode>,
      },
      {
        id: "newValue",
        header: isAr ? "القيمة الجديدة" : "New Value",
        width: 130,
        cell: (r) => <BdiCode className="font-semibold text-[var(--text-primary)]">{r.newValue}</BdiCode>,
      },
    ],
    [isAr, locale]
  );

  if (isLoadingData) {
    return <TableSkeleton rows={7} columns={8} summaryCards={4} isAr={isAr} />;
  }

  return (
    <div className="space-y-5">
      {/* Page Header — Directly on --bg-app, NO Box Around It */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-[20px] font-semibold text-[var(--text-primary)] leading-tight">
            {isAr ? "التقارير المالية والمخزنية" : "Financial & Inventory Reports"}
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            {isAr
              ? "أرصدة وحركة المخزون، تقييم البضاعة، الإقرار الضريبي، وإقفال الفترات المالية"
              : "Stock balance, inventory valuation, VAT return, audit history, and period closings"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedReport === "period_closing" && canManageClosing && (
            <Button variant="primary" onClick={() => setIsClosingModalOpen(true)}>
              <Plus size={16} weight="bold" />
              <span>{isAr ? "إقفال فترة مالية" : "Close Period"}</span>
            </Button>
          )}
          {(selectedReport === "stock_balance" ||
            selectedReport === "inventory" ||
            selectedReport === "change_history") && (
            <Button variant="secondary" onClick={handleExportCurrent}>
              <DownloadSimple size={16} weight="regular" />
              <span>{isAr ? "تصدير CSV" : "Export CSV"}</span>
            </Button>
          )}
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer size={16} weight="regular" />
            <span>{isAr ? "طباعة" : "Print"}</span>
          </Button>
        </div>
      </div>

      {/* Underline Tabs — Flat Surface, 2px --brand Underline */}
      <div className="border-b border-[var(--border)] print:hidden overflow-x-auto">
        <Tabs<ReportTab>
          value={selectedReport}
          onChange={setSelectedReport}
          className="border-b-0"
          options={[
            {
              value: "stock_balance",
              label: isAr ? "أرصدة وحركة المخزون" : "Stock Balance",
              count: stockBalanceRows.length,
            },
            {
              value: "inventory",
              label: isAr ? "تقييم المخزون" : "Inventory Valuation",
              count: filteredInventoryProducts.length,
            },
            {
              value: "vat",
              label: isAr ? "إقرار ضريبة القيمة المضافة" : "VAT Return",
            },
            {
              value: "change_history",
              label: isAr ? "سجل تعديلات الأصناف" : "Item Audit Log",
              count: filteredChangeLogs.length,
            },
            {
              value: "period_closing",
              label: isAr ? "إقفال الفترات المحاسبية" : "Period Closings",
              count: periodClosings.length,
            },
          ]}
        />
      </div>

      {/* ================================================================= */}
      {/* TAB 1: STOCK BALANCE REPORT                                       */}
      {/* ================================================================= */}
      {selectedReport === "stock_balance" && (
        <div className="space-y-4">
          {/* Single Flat Bordered Filter Row with DateRangePicker + Presets */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 print:hidden">
            <div>
              <FieldLabel>{isAr ? "الفترة الزمنية" : "Date Range"}</FieldLabel>
              <DateRangePicker
                from={sbDateFrom}
                to={sbDateTo}
                onChange={({ from, to }) => {
                  setSbDateFrom(from);
                  setSbDateTo(to);
                }}
                isAr={isAr}
                className="w-full"
              />
            </div>
            <div>
              <FieldLabel>{isAr ? "المستودع" : "Warehouse"}</FieldLabel>
              <Select value={sbWarehouseId} onChange={(e) => setSbWarehouseId(e.target.value)}>
                <option value="all">{isAr ? "كل المستودعات" : "All Warehouses"}</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {isAr ? w.nameAr : w.nameEn}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel>{isAr ? "التصنيف" : "Category"}</FieldLabel>
              <Select value={sbCategoryId} onChange={(e) => setSbCategoryId(e.target.value)}>
                <option value="all">{isAr ? "كل التصنيفات" : "All Categories"}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isAr ? c.nameAr : c.nameEn}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel>{isAr ? "الصنف" : "Product"}</FieldLabel>
              <Select value={sbProductId} onChange={(e) => setSbProductId(e.target.value)}>
                <option value="all">{isAr ? "كل الأصناف" : "All Products"}</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {isAr ? p.nameAr : p.nameEn}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* One Flat Bordered KPI Strip Split by Dividers */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-[var(--border)]">
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? "إجمالي الوارد / المنصرف" : "Total In / Out"}
              </div>
              <div className="text-[18px] font-semibold mt-1 flex items-center gap-2">
                <Qty value={sbTotals.inQty} signed />
                <span className="text-[var(--text-muted)]">/</span>
                <Qty value={sbTotals.outQty > 0 ? -sbTotals.outQty : 0} />
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? "إجمالي الكمية الحالية" : "Total Closing Qty"}
              </div>
              <div className="text-[20px] font-semibold text-[var(--text-primary)] mt-1">
                <Qty value={sbTotals.closingQty} />
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? `قيمة المخزون بالتكلفة (${currLabel})` : `Cost Valuation (${currLabel})`}
              </div>
              <div className="text-[20px] font-semibold text-[var(--text-primary)] mt-1">
                <Amount value={sbTotals.closingVal} />
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? `القيمة البيعية المتوقعة (${currLabel})` : `Retail Value (${currLabel})`}
              </div>
              <div className="text-[20px] font-semibold text-[var(--text-primary)] mt-1">
                <Amount value={sbTotals.expectedSellingVal} />
              </div>
            </div>
          </div>

          <DataTable
            data={stockBalanceRows}
            columns={stockBalanceColumns}
            getRowId={(r) => r.productId}
            isAr={isAr}
            defaultSort={{ columnId: "closingVal", direction: "desc" }}
            defaultPageSize={25}
            emptyMessage={isAr ? "لا توجد أصناف مطابقة للتصفية." : "No matching inventory items."}
          />
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: INVENTORY VALUATION                                        */}
      {/* ================================================================= */}
      {selectedReport === "inventory" && (
        <div className="space-y-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 print:hidden">
            <div>
              <FieldLabel>{isAr ? "بحث بالاسم أو الكود" : "Search SKU or Name"}</FieldLabel>
              <div className="relative">
                <MagnifyingGlass
                  size={15}
                  weight="regular"
                  className="absolute start-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] pointer-events-none"
                />
                <Input
                  value={invSearchQuery}
                  onChange={(e) => setInvSearchQuery(e.target.value)}
                  placeholder={isAr ? "كود الصنف أو الاسم..." : "SKU or item name..."}
                  className="ps-8"
                />
              </div>
            </div>
            <div>
              <FieldLabel>{isAr ? "المستودع" : "Warehouse"}</FieldLabel>
              <Select value={invWarehouseId} onChange={(e) => setInvWarehouseId(e.target.value)}>
                <option value="all">{isAr ? "كل المستودعات" : "All Warehouses"}</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {isAr ? w.nameAr : w.nameEn}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel>{isAr ? "التصنيف" : "Category"}</FieldLabel>
              <Select value={invCategoryId} onChange={(e) => setInvCategoryId(e.target.value)}>
                <option value="all">{isAr ? "كل التصنيفات" : "All Categories"}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isAr ? c.nameAr : c.nameEn}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[var(--border)]">
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? "إجمالي الوحدات المتاحة" : "Total Units on Hand"}
              </div>
              <div className="text-[20px] font-semibold mt-1">
                <Qty value={invTotals.totalQuantity} />
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? `إجمالي التكلفة (${currLabel})` : `Total Cost (${currLabel})`}
              </div>
              <div className="text-[20px] font-semibold mt-1">
                <Amount value={invTotals.totalCostValue} />
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? `القيمة البيعية المتوقعة (${currLabel})` : `Expected Retail (${currLabel})`}
              </div>
              <div className="text-[20px] font-semibold mt-1">
                <Amount value={invTotals.totalExpectedSalesValue} />
              </div>
            </div>
          </div>

          <DataTable
            data={filteredInventoryProducts}
            columns={inventoryColumns}
            getRowId={(r) => r.id}
            isAr={isAr}
            defaultSort={{ columnId: "costVal", direction: "desc" }}
            defaultPageSize={25}
          />
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: VAT RETURN                                                 */}
      {/* ================================================================= */}
      {selectedReport === "vat" && (
        <div className="space-y-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[var(--border)]">
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? `ضريبة المخرجات / المبيعات (${currLabel})` : `Output VAT (${currLabel})`}
              </div>
              <div className="text-[20px] font-semibold mt-1">
                <Amount value={totalSalesVat} />
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? `ضريبة المدخلات / المشتريات (${currLabel})` : `Input VAT (${currLabel})`}
              </div>
              <div className="text-[20px] font-semibold mt-1">
                <Amount value={totalPurchasesVat} />
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? `صافي الضريبة المستحقة (${currLabel})` : `Net VAT Payable (${currLabel})`}
              </div>
              <div className="text-[20px] font-semibold mt-1">
                <Amount value={netVatPayable} />
              </div>
            </div>
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="overflow-auto max-h-[60vh]">
              <table className="w-full border-collapse text-[13px]">
                <thead className="sticky top-0 z-20 bg-[var(--bg-subtle)]">
                  <tr className="h-10 border-b border-[var(--border)] text-[12px] font-medium text-[var(--text-secondary)]">
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-4 py-2 text-start">{isAr ? "البند الضريبي" : "VAT Line"}</th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-4 py-2 text-end">
                      {isAr ? `الوعاء الخاضع (${currLabel})` : `Taxable Base (${currLabel})`}
                    </th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-4 py-2 text-end">
                      {isAr ? `قيمة الضريبة (${currLabel})` : `VAT Amount (${currLabel})`}
                    </th>
                  </tr>
                </thead>
              <tbody className="divide-y divide-[var(--border)]">
                <tr className="h-10 hover:bg-[var(--bg-subtle)]">
                  <td className="px-4 py-2 font-medium text-[var(--text-primary)]">
                    {isAr ? "إجمالي المبيعات الخاضعة للضريبة" : "Standard-rated Sales"}
                  </td>
                  <td className="px-4 py-2 text-end">
                    <Amount value={totalSalesTaxable} />
                  </td>
                  <td className="px-4 py-2 text-end">
                    <Amount value={totalSalesVat} />
                  </td>
                </tr>
                <tr className="h-10 hover:bg-[var(--bg-subtle)]">
                  <td className="px-4 py-2 font-medium text-[var(--text-primary)]">
                    {isAr ? "إجمالي المشتريات الخاضعة للضريبة" : "Standard-rated Purchases"}
                  </td>
                  <td className="px-4 py-2 text-end">
                    <Amount value={totalPurchasesTaxable} />
                  </td>
                  <td className="px-4 py-2 text-end">
                    <Amount value={-totalPurchasesVat} />
                  </td>
                </tr>
              </tbody>
              <tfoot className="bg-[var(--bg-subtle)] border-t border-[var(--border-strong)]">
                <tr className="h-10 font-bold">
                  <td className="px-4 py-2 text-[var(--text-primary)]">
                    {isAr ? "صافي الضريبة واجبة السداد / الاسترداد" : "Net VAT Due / Refundable"}
                  </td>
                  <td className="px-4 py-2 text-end">
                    <Amount value={totalSalesTaxable - totalPurchasesTaxable} />
                  </td>
                  <td className="px-4 py-2 text-end">
                    <Amount value={netVatPayable} />
                  </td>
                </tr>
              </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: PRODUCT CHANGE AUDIT LOG                                   */}
      {/* ================================================================= */}
      {selectedReport === "change_history" && (
        <div className="space-y-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 print:hidden">
            <div>
              <FieldLabel>{isAr ? "الصنف" : "Product"}</FieldLabel>
              <Select value={chProductId} onChange={(e) => setChProductId(e.target.value)}>
                <option value="all">{isAr ? "كل الأصناف" : "All Products"}</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {isAr ? p.nameAr : p.nameEn}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel>{isAr ? "نوع التعديل" : "Change Type"}</FieldLabel>
              <Select value={chChangeType} onChange={(e) => setChChangeType(e.target.value)}>
                <option value="all">{isAr ? "كل التعديلات" : "All Types"}</option>
                <option value="price">{isAr ? "السعر" : "Price"}</option>
                <option value="cost">{isAr ? "التكلفة" : "Cost"}</option>
                <option value="stock">{isAr ? "المخزون" : "Stock"}</option>
                <option value="info">{isAr ? "بيانات الصنف" : "Info"}</option>
              </Select>
            </div>
            <div>
              <FieldLabel>{isAr ? "الفترة الزمنية" : "Date Range"}</FieldLabel>
              <DateRangePicker
                from={chDateFrom}
                to={chDateTo}
                onChange={({ from, to }) => {
                  setChDateFrom(from);
                  setChDateTo(to);
                }}
                isAr={isAr}
                className="w-full"
              />
            </div>
          </div>

          <DataTable
            data={filteredChangeLogs}
            columns={changeLogColumns}
            getRowId={(r) => r.id}
            isAr={isAr}
            defaultPageSize={25}
            emptyMessage={isAr ? "لا توجد تعديلات مسجلة على الأصناف." : "No item changes logged."}
          />
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 5: PERIOD CLOSINGS                                            */}
      {/* ================================================================= */}
      {selectedReport === "period_closing" && (
        <div className="space-y-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-[var(--border)]">
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? `مخزون أول المدة (${currLabel})` : `Opening Stock (${currLabel})`}
              </div>
              <div className="text-[20px] font-semibold mt-1">
                <Amount value={openingInventoryValue} />
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? `صافي المشتريات (${currLabel})` : `Net Purchases (${currLabel})`}
              </div>
              <div className="text-[20px] font-semibold mt-1">
                <Amount value={purchasesValue} />
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? `مخزون آخر المدة (${currLabel})` : `Closing Stock (${currLabel})`}
              </div>
              <div className="text-[20px] font-semibold mt-1">
                <Amount value={closingInventoryValue} />
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? `تكلفة البضاعة المباعة (${currLabel})` : `COGS (${currLabel})`}
              </div>
              <div className="text-[20px] font-semibold mt-1">
                <Amount value={periodicCOGS} />
              </div>
            </div>
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="overflow-auto max-h-[60vh]">
              <table className="w-full border-collapse text-[13px]">
                <thead className="sticky top-0 z-20 bg-[var(--bg-subtle)]">
                  <tr className="h-10 border-b border-[var(--border)] text-[12px] font-medium text-[var(--text-secondary)]">
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-start">{isAr ? "الفترة" : "Period"}</th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-start">{isAr ? "النوع" : "Type"}</th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-end">{isAr ? "تاريخ الإقفال" : "Closing Date"}</th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-end">
                      {isAr ? `مخزون آخر المدة (${currLabel})` : `Closing Stock (${currLabel})`}
                    </th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-end">
                      {isAr ? `تكلفة المبيعات (${currLabel})` : `COGS (${currLabel})`}
                    </th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-start">{isAr ? "بواسطة" : "Closed By"}</th>
                  </tr>
                </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {periodClosings.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[13px] text-[var(--text-secondary)]">
                      {isAr ? "لم يتم تنفيذ أي إقفال فترة مالية بعد." : "No period closings recorded yet."}
                    </td>
                  </tr>
                ) : (
                  periodClosings.map((pc) => (
                    <tr key={pc.id} className="h-10 hover:bg-[var(--bg-subtle)]">
                      <td className="px-3 py-2 font-medium text-[var(--text-primary)]">
                        <BdiCode>{pc.periodLabel}</BdiCode>
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone="neutral">{pc.periodType}</Badge>
                      </td>
                      <td className="px-3 py-2 text-end">
                        <BdiCode className="text-[var(--text-secondary)]">
                          {formatDate(pc.closingDate, locale)}
                        </BdiCode>
                      </td>
                      <td className="px-3 py-2 text-end">
                        <Amount value={pc.closingInventoryValue} />
                      </td>
                      <td className="px-3 py-2 text-end">
                        <Amount value={pc.cogsValue} />
                      </td>
                      <td className="px-3 py-2 text-[var(--text-secondary)]">{pc.createdBy}</td>
                    </tr>
                  ))
                )}
              </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Period Closing Modal */}
      <Modal
        isOpen={isClosingModalOpen}
        onClose={() => !isSubmitting && setIsClosingModalOpen(false)}
        title={isAr ? "إقفال فترة مالية جديدة" : "Execute Period Closing"}
        maxWidth="md"
      >
        <form onSubmit={handleExecutePeriodClosing} className="space-y-4">
          {formError && (
            <div className="px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--negative-subtle)] text-[var(--negative)] text-[12px]">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>{isAr ? "نوع الفترة" : "Period Type"}</FieldLabel>
              <Select
                value={closingPeriodType}
                onChange={(e) => setClosingPeriodType(e.target.value as any)}
              >
                <option value="monthly">{isAr ? "شهري" : "Monthly"}</option>
                <option value="quarterly">{isAr ? "ربع سنوي" : "Quarterly"}</option>
                <option value="yearly">{isAr ? "سنوي" : "Yearly"}</option>
              </Select>
            </div>
            <div>
              <FieldLabel required>{isAr ? "رمز الفترة" : "Period Label"}</FieldLabel>
              <Input
                required
                numeric
                value={closingPeriodLabel}
                onChange={(e) => setClosingPeriodLabel(e.target.value)}
              />
            </div>
          </div>
          <div>
            <FieldLabel required>{isAr ? "تاريخ الإقفال" : "Closing Date"}</FieldLabel>
            <DateInput value={closingDate} onChange={setClosingDate} required />
          </div>
          <div>
            <FieldLabel>{isAr ? "ملاحظات" : "Notes"}</FieldLabel>
            <Input value={closingNotes} onChange={(e) => setClosingNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <Button variant="secondary" onClick={() => setIsClosingModalOpen(false)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button variant="primary" type="submit" loading={isSubmitting}>
              <LockKey size={15} weight="regular" />
              <span>{isAr ? "اعتماد الإقفال" : "Confirm Closing"}</span>
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
