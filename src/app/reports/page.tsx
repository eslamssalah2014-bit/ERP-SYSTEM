"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useERP } from "@/context/erp-context";
import {
  computeStockBalanceReport,
  computeIncomeStatement,
  computeInventoryGLReconciliation,
} from "@/lib/accounting-engine";
import { formatDate, formatNumber, getCurrencyLabel } from "@/lib/utils";
import { formatCompactNumber, formatRelativeDate } from "@/lib/format-human";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { Button } from "@/components/ui/primitives/Button";
import { Input, Select, FieldLabel } from "@/components/ui/primitives/Input";
import { Badge } from "@/components/ui/primitives/Badge";
import { Tabs } from "@/components/ui/primitives/Tabs";
import { DataTable, DataTableColumn } from "@/components/ui/primitives/DataTable";
import { Amount, Qty, BdiCode, DateInput } from "@/components/ui/primitives/Numeric";
import { DateRangePicker } from "@/components/ui/primitives/DateRangePicker";
import { PageHeader, CopyableCode } from "@/components/ui/primitives/BrandMotifs";
import {
  SummaryStrip,
  DistributionBar,
  DistributionSegment,
} from "@/components/ui/primitives/InsightPrimitives";
import {
  TopProductsBarChart,
  ProfitWaterfallChart,
} from "@/components/ui/charts/ErpCharts";
import { MagnifyingGlass, LockKey } from "@phosphor-icons/react";

type ReportTab = "stock_balance" | "inventory" | "reconciliation" | "vat" | "change_history" | "period_closing";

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
    fiscalPeriod,
    hasPermission,
    showToast,
    isLoadingData,
  } = useERP();

  const isAr = locale === "ar";
  const fiscalYearStart = `${Number(fiscalPeriod) || new Date().getFullYear()}-01-01`;
  const currLabel = getCurrencyLabel(organization.currency, locale);

  const [selectedReport, setSelectedReport] = useState<ReportTab>("stock_balance");

  // Stock Balance filters
  const [sbDateFrom, setSbDateFrom] = useState(fiscalYearStart);
  const [sbDateTo, setSbDateTo] = useState("");
  const [sbWarehouseId, setSbWarehouseId] = useState("all");
  const [sbCategoryId, setSbCategoryId] = useState("all");
  const [sbProductId, setSbProductId] = useState("all");

  // Change History filters
  const [chProductId, setChProductId] = useState("all");
  const [chChangeType, setChChangeType] = useState("all");
  const [chDateFrom, setChDateFrom] = useState(fiscalYearStart);
  const [chDateTo, setChDateTo] = useState("");

  useEffect(() => {
    setSbDateFrom(fiscalYearStart);
    setChDateFrom(fiscalYearStart);
  }, [fiscalYearStart]);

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

  // Category Value Horizontal 100% Bar (replaces pie chart per Section 3)
  const categoryValuationSegments = useMemo<DistributionSegment[]>(() => {
    const map = new Map<string, number>();
    stockBalanceRows.forEach((r) => {
      const cat = r.categoryNameAr || (isAr ? "عام" : "General");
      map.set(cat, (map.get(cat) || 0) + Math.max(0, r.closingValue));
    });
    const tones: DistributionSegment["tone"][] = ["brand", "positive", "warning", "muted"];
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([label, value], idx) => ({
        id: label,
        label,
        value,
        count: Math.round(value),
        tone: tones[idx % tones.length],
      }));
  }, [stockBalanceRows, isAr]);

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

  const postedSalesInvoices = useMemo(
    () => salesInvoices.filter((inv) => inv.invoiceType !== "quotation"),
    [salesInvoices]
  );
  const postedPurchaseInvoices = useMemo(
    () => purchaseInvoices.filter((inv) => inv.invoiceType !== "purchase_order"),
    [purchaseInvoices]
  );

  const incomeData = useMemo(
    () => computeIncomeStatement(accounts, journalEntries, products, postedPurchaseInvoices, stockMovements),
    [accounts, journalEntries, products, postedPurchaseInvoices, stockMovements]
  );

  const { openingInventoryValue, purchasesValue, closingInventoryValue, periodicCOGS } = incomeData;
  const totalSalesRevenue = useMemo(
    () => postedSalesInvoices.reduce((s, inv) => s + (Number(inv.subtotal) || 0), 0),
    [postedSalesInvoices]
  );
  const operatingExpenses = Math.max(0, Number(incomeData.totalExpenses) || 0);

  const totalSalesTaxable = postedSalesInvoices.reduce((sum, inv) => sum + inv.subtotal, 0);
  const totalSalesVat = postedSalesInvoices.reduce((sum, inv) => sum + inv.taxTotal, 0);
  const totalPurchasesTaxable = postedPurchaseInvoices.reduce((sum, inv) => sum + inv.subtotal, 0);
  const totalPurchasesVat = postedPurchaseInvoices.reduce((sum, inv) => sum + inv.taxTotal, 0);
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

  const topStockValueItems = useMemo(
    () =>
      [...filteredInventoryProducts]
        .filter((p) => p.costVal > 0)
        .sort((a, b) => b.costVal - a.costVal)
        .slice(0, 6)
        .map((p) => ({
          id: p.id,
          label: isAr ? p.nameAr : p.nameEn,
          value: p.costVal,
        })),
    [filteredInventoryProducts, isAr]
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

  const invReconciliation = useMemo(
    () =>
      computeInventoryGLReconciliation({
        products,
        accounts,
        journalEntries,
        categories,
      }),
    [products, accounts, journalEntries, categories]
  );

  const canManageClosing = hasPermission(["super_admin", "tenant_admin", "accountant"]);

  // Inventory Valuation Columns
  const inventoryColumns = useMemo<DataTableColumn<(typeof filteredInventoryProducts)[number]>[]>(
    () => [
      {
        id: "sku",
        header: isAr ? "الكود" : "SKU",
        sortable: true,
        sortValue: (r) => r.sku,
        width: 118,
        cell: (r) => <CopyableCode value={r.sku} isAr={isAr} className="text-[var(--text-secondary)]" />,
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
        header: isAr ? `قيمة التكلفة (${currLabel})` : `Cost Value (${currLabel})`,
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
        width: 135,
        cell: (r) => (
          <span title={formatDate(r.createdAt, locale)} className="text-[var(--text-secondary)]">
            {formatRelativeDate(r.createdAt, locale)}
          </span>
        ),
      },
      {
        id: "sku",
        header: isAr ? "الكود" : "SKU",
        width: 110,
        cell: (r) => <CopyableCode value={r.productSku} isAr={isAr} className="text-[var(--text-secondary)]" />,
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
    <div className="space-y-4">
      <div className="print:hidden">
        <PageHeader
          title={isAr ? "التقارير المالية والمخزنية" : "Financial & Inventory Reports"}
          subtitle={
            isAr
              ? "النتيجة الرئيسية أولاً مع التوزيع البصري ثم الجداول التفصيلية"
              : "Headline insight and chart first, followed by detailed ledger tables"
          }
          actions={
            <>
              {(selectedReport === "stock_balance" ||
                selectedReport === "inventory" ||
                selectedReport === "change_history") && (
                  <Button variant="secondary" onClick={handleExportCurrent}>
                    {isAr ? "تصدير CSV" : "Export CSV"}
                  </Button>
                )}
              <Button variant="secondary" onClick={() => window.print()}>
                {isAr ? "طباعة" : "Print"}
              </Button>
              {selectedReport === "period_closing" && canManageClosing && (
                <Button variant="primary" onClick={() => setIsClosingModalOpen(true)}>
                  {isAr ? "إقفال فترة مالية" : "Close Period"}
                </Button>
              )}
            </>
          }
        />
      </div>

      {/* Sliding Dash Report Tabs */}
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
              value: "reconciliation",
              label: isAr ? "مطابقة المخزون بالأستاذ العام" : "Inventory vs GL",
            },
            { value: "vat", label: isAr ? "إقرار ضريبة القيمة المضافة" : "VAT Return" },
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
      {/* TAB 1: STOCK BALANCE — HEADLINE + CATEGORY BAR + GROUPED HEADERS  */}
      {/* ================================================================= */}
      {selectedReport === "stock_balance" && (
        <div className="space-y-4">
          {/* Compact Filter Row */}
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

          {/* Headline Result + Horizontal 100% Category Valuation Bar */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-5 space-y-1">
              <span className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? "إجمالي قيمة المخزون بالتكلفة" : "Total Stock Cost Valuation"}
              </span>
              <div className="flex items-baseline gap-2">
                <span
                  title={`${formatNumber(sbTotals.closingVal, 2)} ${currLabel}`}
                  className="text-[28px] font-semibold text-[var(--text-primary)] leading-tight"
                >
                  <BdiCode>{formatCompactNumber(sbTotals.closingVal, locale)}</BdiCode>
                </span>
                <span className="text-[13px] text-[var(--text-muted)]">{currLabel}</span>
              </div>
              <div className="text-[12px] text-[var(--text-secondary)] flex items-center gap-3 pt-1">
                <span>
                  {isAr ? "القيمة البيعية:" : "Retail:"}{" "}
                  <BdiCode className="font-semibold text-[var(--text-primary)]">
                    {formatCompactNumber(sbTotals.expectedSellingVal, locale)}
                  </BdiCode>
                </span>
                <span>·</span>
                <span>
                  {isAr ? "وارد:" : "In:"} <Qty value={sbTotals.inQty} signed />
                </span>
                <span>
                  {isAr ? "منصرف:" : "Out:"} <Qty value={sbTotals.outQty > 0 ? -sbTotals.outQty : 0} />
                </span>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-2 lg:border-s lg:border-[var(--border)] lg:ps-6">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? "توزيع قيمة المخزون حسب التصنيف" : "Inventory value by category"}
              </div>
              <DistributionBar segments={categoryValuationSegments} />
            </div>
          </div>

          {/* Grouped Sticky-Header Table (الحركة: وارد / منصرف | القيمة: تكلفة / بيعية) */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="overflow-auto max-h-[62vh] custom-scrollbar">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  {/* Group Row */}
                  <tr className="h-8 bg-[var(--bg-subtle)] text-[11px] font-medium text-[var(--text-muted)] border-b border-[var(--border)]">
                    <th colSpan={2} className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 text-start border-e border-[var(--border)]">
                      {isAr ? "الصنف" : "Item"}
                    </th>
                    <th colSpan={4} className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 text-center border-e border-[var(--border)]">
                      {isAr ? "الحركة المخزنية" : "Stock Movement"}
                    </th>
                    <th colSpan={2} className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 text-center">
                      {isAr ? `القيمة (${currLabel})` : `Valuation (${currLabel})`}
                    </th>
                  </tr>
                  {/* Column Labels Row */}
                  <tr className="h-9 bg-[var(--bg-subtle)] text-[12px] font-medium text-[var(--text-secondary)] border-b border-[var(--border)]">
                    <th className="sticky top-8 z-20 bg-[var(--bg-subtle)] px-3 text-start whitespace-nowrap">
                      {isAr ? "الكود" : "SKU"}
                    </th>
                    <th className="sticky top-8 z-20 bg-[var(--bg-subtle)] px-3 text-start whitespace-nowrap border-e border-[var(--border)]">
                      {isAr ? "اسم الصنف" : "Name"}
                    </th>
                    <th className="sticky top-8 z-20 bg-[var(--bg-subtle)] px-3 text-end whitespace-nowrap">
                      {isAr ? "أول المدة" : "Opening"}
                    </th>
                    <th className="sticky top-8 z-20 bg-[var(--bg-subtle)] px-3 text-end whitespace-nowrap">
                      {isAr ? "وارد" : "In"}
                    </th>
                    <th className="sticky top-8 z-20 bg-[var(--bg-subtle)] px-3 text-end whitespace-nowrap">
                      {isAr ? "منصرف" : "Out"}
                    </th>
                    <th className="sticky top-8 z-20 bg-[var(--bg-subtle)] px-3 text-end whitespace-nowrap border-e border-[var(--border)]">
                      {isAr ? "الرصيد" : "Closing"}
                    </th>
                    <th className="sticky top-8 z-20 bg-[var(--bg-subtle)] px-3 text-end whitespace-nowrap">
                      {isAr ? "تكلفة" : "Cost"}
                    </th>
                    <th className="sticky top-8 z-20 bg-[var(--bg-subtle)] px-3 text-end whitespace-nowrap">
                      {isAr ? "بيعية" : "Retail"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {stockBalanceRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-[13px] text-[var(--text-secondary)]">
                        {isAr ? "لا توجد أصناف مطابقة للتصفية." : "No matching inventory items."}
                      </td>
                    </tr>
                  ) : (
                    stockBalanceRows.map((r) => (
                      <tr key={r.productId} className="h-10 hover:bg-[var(--bg-subtle)]/60 transition-colors duration-[120ms]">
                        <td className="px-3 whitespace-nowrap">
                          <CopyableCode value={r.sku} isAr={isAr} className="text-[12px] text-[var(--text-secondary)]" />
                        </td>
                        <td className="px-3 border-e border-[var(--border)]">
                          <div className="font-medium text-[var(--text-primary)] truncate max-w-[240px]">
                            {isAr ? r.nameAr : r.nameEn}
                          </div>
                        </td>
                        <td className="px-3 text-end whitespace-nowrap"><Qty value={r.openingQuantity} /></td>
                        <td className="px-3 text-end whitespace-nowrap">
                          {r.inQuantity > 0 ? <Qty value={r.inQuantity} signed /> : <Qty value={0} />}
                        </td>
                        <td className="px-3 text-end whitespace-nowrap">
                          {r.outQuantity > 0 ? <Qty value={-r.outQuantity} /> : <Qty value={0} />}
                        </td>
                        <td className="px-3 text-end whitespace-nowrap font-semibold border-e border-[var(--border)]">
                          <Qty value={r.closingQuantity} />
                        </td>
                        <td className="px-3 text-end whitespace-nowrap font-semibold">
                          <Amount value={r.closingValue} />
                        </td>
                        <td className="px-3 text-end whitespace-nowrap">
                          <Amount value={r.expectedSellingValue} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {stockBalanceRows.length > 0 && (
                  <tfoot className="sticky bottom-0 z-10 bg-[var(--bg-subtle)] border-t border-[var(--border-strong)] font-semibold">
                    <tr className="h-10">
                      <td colSpan={2} className="px-3 text-[var(--text-primary)] border-e border-[var(--border)]">
                        {isAr ? "الإجمالي العام" : "Grand Total"} (<BdiCode>{formatNumber(stockBalanceRows.length)}</BdiCode>)
                      </td>
                      <td className="px-3 text-end"><Qty value={sbTotals.openingQty} /></td>
                      <td className="px-3 text-end">
                        {sbTotals.inQty > 0 ? <Qty value={sbTotals.inQty} signed /> : <Qty value={0} />}
                      </td>
                      <td className="px-3 text-end">
                        {sbTotals.outQty > 0 ? <Qty value={-sbTotals.outQty} /> : <Qty value={0} />}
                      </td>
                      <td className="px-3 text-end border-e border-[var(--border)]"><Qty value={sbTotals.closingQty} /></td>
                      <td className="px-3 text-end"><Amount value={sbTotals.closingVal} /></td>
                      <td className="px-3 text-end"><Amount value={sbTotals.expectedSellingVal} /></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: INVENTORY VALUATION — HEADLINE + TOP VALUE BARS + TABLE    */}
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
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                />
                <Input
                  value={invSearchQuery}
                  onChange={(e) => setInvSearchQuery(e.target.value)}
                  placeholder={isAr ? "كود الصنف أو الاسم..." : "SKU or item name..."}
                  className="ps-9"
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

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1">
                <span className="text-[12px] text-[var(--text-secondary)]">
                  {isAr ? "القيمة البيعية المتوقعة للمخزون" : "Expected Retail Valuation"}
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="text-[28px] font-semibold text-[var(--text-primary)]">
                    <BdiCode>{formatCompactNumber(invTotals.totalExpectedSalesValue, locale)}</BdiCode>
                  </span>
                  <span className="text-[13px] text-[var(--text-muted)]">{currLabel}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[var(--border)] text-[12.5px]">
                <div>
                  <div className="text-[var(--text-secondary)]">{isAr ? "إجمالي التكلفة" : "Cost Value"}</div>
                  <Amount value={invTotals.totalCostValue} className="font-semibold text-[15px] mt-0.5" />
                </div>
                <div>
                  <div className="text-[var(--text-secondary)]">{isAr ? "إجمالي الوحدات" : "Units"}</div>
                  <Qty value={invTotals.totalQuantity} className="font-semibold text-[15px] mt-0.5" />
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 space-y-3">
              <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                {isAr ? "أعلى الأصناف من حيث قيمة المخزون" : "Top Items by Stock Value"}
              </div>
              <TopProductsBarChart
                items={topStockValueItems}
                currencyLabel={currLabel}
                locale={locale}
              />
            </div>
          </div>

          <DataTable
            data={filteredInventoryProducts}
            columns={inventoryColumns}
            getRowId={(r) => r.id}
            isAr={isAr}
            columnPicker
            defaultSort={{ columnId: "costVal", direction: "desc" }}
            defaultPageSize={25}
          />
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: VAT RETURN — HEADLINE + OUTPUT/INPUT DISTRIBUTION + TABLE  */}
      {/* ================================================================= */}
      {selectedReport === "vat" && (
        <div className="space-y-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-5 space-y-1">
              <span className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? "صافي ضريبة القيمة المضافة المستحقة" : "Net VAT Payable"}
              </span>
              <div className="flex items-baseline gap-2">
                <Amount value={netVatPayable} className="text-[28px] font-semibold" />
                <span className="text-[13px] text-[var(--text-muted)]">{currLabel}</span>
              </div>
            </div>
            <div className="lg:col-span-7 lg:border-s lg:border-[var(--border)] lg:ps-6">
              <DistributionBar
                segments={[
                  {
                    id: "output",
                    label: isAr ? "ضريبة المخرجات (المبيعات)" : "Output VAT",
                    value: Math.max(0, totalSalesVat),
                    count: Math.round(totalSalesVat),
                    tone: "brand",
                  },
                  {
                    id: "input",
                    label: isAr ? "ضريبة المدخلات (المشتريات)" : "Input VAT",
                    value: Math.max(0, totalPurchasesVat),
                    count: Math.round(totalPurchasesVat),
                    tone: "positive",
                  },
                ]}
              />
            </div>
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="overflow-auto max-h-[60vh]">
              <table className="w-full border-collapse text-[13px]">
                <thead className="sticky top-0 z-20 bg-[var(--bg-subtle)]">
                  <tr className="h-10 border-b border-[var(--border)] text-[12px] font-medium text-[var(--text-secondary)]">
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-4 py-2 text-start">
                      {isAr ? "البند الضريبي" : "VAT Line"}
                    </th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-4 py-2 text-end">
                      {isAr ? `الوعاء الخاضع (${currLabel})` : `Taxable Base (${currLabel})`}
                    </th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-4 py-2 text-end">
                      {isAr ? `قيمة الضريبة (${currLabel})` : `VAT Amount (${currLabel})`}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  <tr className="h-10 hover:bg-[var(--bg-subtle)]/60">
                    <td className="px-4 py-2 font-medium text-[var(--text-primary)]">
                      {isAr ? "إجمالي المبيعات الخاضعة للضريبة" : "Standard-rated Sales"}
                    </td>
                    <td className="px-4 py-2 text-end"><Amount value={totalSalesTaxable} /></td>
                    <td className="px-4 py-2 text-end"><Amount value={totalSalesVat} /></td>
                  </tr>
                  <tr className="h-10 hover:bg-[var(--bg-subtle)]/60">
                    <td className="px-4 py-2 font-medium text-[var(--text-primary)]">
                      {isAr ? "إجمالي المشتريات الخاضعة للضريبة" : "Standard-rated Purchases"}
                    </td>
                    <td className="px-4 py-2 text-end"><Amount value={totalPurchasesTaxable} /></td>
                    <td className="px-4 py-2 text-end"><Amount value={-totalPurchasesVat} /></td>
                  </tr>
                </tbody>
                <tfoot className="bg-[var(--bg-subtle)] border-t border-[var(--border-strong)]">
                  <tr className="h-10 font-semibold">
                    <td className="px-4 py-2 text-[var(--text-primary)]">
                      {isAr ? "صافي الضريبة واجبة السداد / الاسترداد" : "Net VAT Due / Refundable"}
                    </td>
                    <td className="px-4 py-2 text-end">
                      <Amount value={totalSalesTaxable - totalPurchasesTaxable} />
                    </td>
                    <td className="px-4 py-2 text-end"><Amount value={netVatPayable} /></td>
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
      {/* TAB 5: PERIOD CLOSINGS — PROFIT WATERFALL CHART + TABLE           */}
      {/* ================================================================= */}
      {selectedReport === "period_closing" && (
        <div className="space-y-4">
          <SummaryStrip
            locale={locale}
            metrics={[
              { id: "open", label: isAr ? "مخزون أول المدة" : "Opening Stock", value: openingInventoryValue, unitSuffix: currLabel },
              { id: "purch", label: isAr ? "صافي المشتريات" : "Net Purchases", value: purchasesValue, unitSuffix: currLabel },
              { id: "close", label: isAr ? "مخزون آخر المدة" : "Closing Stock", value: closingInventoryValue, unitSuffix: currLabel },
              { id: "cogs", label: isAr ? "تكلفة البضاعة المباعة" : "COGS", value: periodicCOGS, unitSuffix: currLabel },
            ]}
          />

          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                {isAr ? "تدرّج الربحية (المبيعات ← التكلفة ← المصروفات ← الصافي)" : "Profitability Waterfall"}
              </h2>
              <span className="text-[12px] text-[var(--text-muted)]">{currLabel}</span>
            </div>
            <ProfitWaterfallChart
              sales={totalSalesRevenue}
              cogs={periodicCOGS}
              expenses={operatingExpenses}
              locale={locale}
              currencyLabel={currLabel}
            />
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
                      <tr key={pc.id} className="h-10 hover:bg-[var(--bg-subtle)]/60">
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
                        <td className="px-3 py-2 text-end"><Amount value={pc.closingInventoryValue} /></td>
                        <td className="px-3 py-2 text-end"><Amount value={pc.cogsValue} /></td>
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

      {/* ================================================================= */}
      {/* TAB: INVENTORY VS GL RECONCILIATION                               */}
      {/* ================================================================= */}
      {selectedReport === "reconciliation" && (
        <div className="space-y-4">
          <SummaryStrip
            locale={locale}
            metrics={[
              {
                id: "item-stock-val",
                label: isAr ? "تقييم المخزون (الأصناف)" : "Item Stock Valuation",
                value: invReconciliation.totalItemValue,
                unitSuffix: currLabel,
              },
              {
                id: "gl-inv-bal",
                label: isAr
                  ? `رصيد الأستاذ العام (${invReconciliation.inventoryAccountCode})`
                  : `GL Balance (${invReconciliation.inventoryAccountCode})`,
                value: invReconciliation.glInventoryBalance,
                unitSuffix: currLabel,
              },
              {
                id: "inv-gl-diff",
                label: isAr ? "الفرق بين المخزون والدفاتر" : "Difference",
                value: invReconciliation.difference,
                unitSuffix: currLabel,
                caption:
                  Math.abs(invReconciliation.difference) < 0.01
                    ? (isAr ? "متطابق تماماً ✓" : "Reconciled ✓")
                    : (isAr ? "يوجد فرق يحتاج مراجعة" : "Mismatch detected"),
              },
            ]}
          />

          {invReconciliation.unlinkedManualLines.length > 0 && (
            <div className="bg-[var(--warning-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] p-4 space-y-2">
              <div className="text-[13px] font-semibold text-[var(--warning)]">
                {isAr
                  ? `تنبيه: يوجد (${invReconciliation.unlinkedManualLines.length}) سطور قيود على حساب المخزون (${invReconciliation.inventoryAccountCode}) غير مرتبطة بأصناف:`
                  : `Warning: ${invReconciliation.unlinkedManualLines.length} unlinked GL lines on Inventory (${invReconciliation.inventoryAccountCode}):`}
              </div>
              <div className="space-y-1 text-[12px] text-[var(--text-primary)]">
                {invReconciliation.unlinkedManualLines.map((u, idx) => (
                  <div key={`${u.entryId}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)]/60 pt-1">
                    <span>
                      <BdiCode className="font-semibold">{u.entryNumber}</BdiCode> ({formatDate(u.date, locale)}) — {u.description}
                    </span>
                    <span className="font-mono">
                      {u.debit > 0 ? `+${formatNumber(u.debit, 2)}` : `-${formatNumber(u.credit, 2)}`} {currLabel}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="overflow-auto max-h-[60vh]">
              <table className="w-full border-collapse text-[13px]">
                <thead className="sticky top-0 z-20 bg-[var(--bg-subtle)]">
                  <tr className="h-10 border-b border-[var(--border)] text-[12px] font-medium text-[var(--text-secondary)]">
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-start">{isAr ? "الكود" : "SKU"}</th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-start">{isAr ? "الصنف" : "Product"}</th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-start">{isAr ? "التصنيف" : "Category"}</th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-end">{isAr ? "الكمية" : "Qty"}</th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-end">{isAr ? `متوسط التكلفة (${currLabel})` : `Unit Cost (${currLabel})`}</th>
                    <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-end">{isAr ? `إجمالي القيمة (${currLabel})` : `Total Value (${currLabel})`}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {invReconciliation.items.map((row) => (
                    <tr key={row.productId} className="h-10 hover:bg-[var(--bg-subtle)]/60">
                      <td className="px-3 py-2 text-[var(--text-secondary)]"><BdiCode>{row.sku}</BdiCode></td>
                      <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{isAr ? row.nameAr : row.nameEn}</td>
                      <td className="px-3 py-2 text-[var(--text-secondary)]">{row.categoryNameAr}</td>
                      <td className="px-3 py-2 text-end"><Qty value={row.quantity} /></td>
                      <td className="px-3 py-2 text-end"><Amount value={row.costPrice} /></td>
                      <td className="px-3 py-2 text-end font-semibold"><Amount value={row.totalValue} /></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="h-11 bg-[var(--bg-subtle)] border-t-2 border-[var(--border-strong)] font-semibold text-[var(--text-primary)]">
                    <td colSpan={3} className="px-3 py-2">{isAr ? "إجمالي تقييم الأصناف" : "Total Item Valuation"}</td>
                    <td className="px-3 py-2 text-end"><Qty value={invReconciliation.totalItemQuantity} /></td>
                    <td className="px-3 py-2 text-end text-[var(--text-muted)]">—</td>
                    <td className="px-3 py-2 text-end"><Amount value={invReconciliation.totalItemValue} /></td>
                  </tr>
                </tfoot>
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
            <div className="px-3 py-2 rounded-[var(--radius-md)] bg-[var(--negative-subtle)] text-[var(--negative)] text-[12px]">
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
