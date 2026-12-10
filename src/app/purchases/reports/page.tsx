"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import { exportTableToExcel } from "@/lib/excel-export";
import { ReportPrintHeader } from "@/components/ui/ReportPrintHeader";
import { DateRangePicker } from "@/components/ui/primitives";
import TableSkeleton from "@/components/ui/TableSkeleton";
import {
  ShoppingBag,
  FileXls as FileSpreadsheet,
  Printer,
  DownloadSimple as Download,
  Funnel as Filter,
  CalendarBlank as Calendar,
  Truck,
  Package,
  Stack as Layers,
  TrendDown as TrendingDown,
  CurrencyDollar as DollarSign,
  FileText,
  MagnifyingGlass as Search,
  ArrowRight,
  ArrowCounterClockwise as RotateCcw,
} from "@phosphor-icons/react";

type ReportType = "monthly" | "supplier" | "product" | "group" | "period";

export default function PurchaseReportsPage() {
  const {
    purchaseInvoices,
    suppliers,
    products,
    categories,
    organization,
    locale,
    fiscalPeriod,
  } = useERP();

  const isAr = locale === "ar";
  const [mounted, setMounted] = useState(false);
  const selectedYear = Number(fiscalPeriod) || 2026;
  const defaultFromDate = `${selectedYear}-01-01`;
  const [todayStr, setTodayStr] = useState(`${selectedYear}-12-31`);

  // Filters State (deterministic initial values prevent SSR Hydration mismatch #418)
  const [activeReport, setActiveReport] = useState<ReportType>("monthly");
  const [dateFrom, setDateFrom] = useState(defaultFromDate);
  const [dateTo, setDateTo] = useState(`${selectedYear}-12-31`);

  useEffect(() => {
    setMounted(true);
    const now = new Date();
    const today = now.toISOString().split("T")[0];
    const targetEnd = selectedYear === now.getFullYear() ? today : `${selectedYear}-12-31`;
    setTodayStr(targetEnd);
    setDateFrom(`${selectedYear}-01-01`);
    setDateTo(targetEnd);
  }, [selectedYear]);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>("all");
  const [selectedProductId, setSelectedProductId] = useState<string>("all");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Filtered Purchase Invoices
  const filteredInvoices = useMemo(() => {
    return purchaseInvoices.filter(inv => {
      if (inv.invoiceType === "purchase_order") return false;
      if (inv.status === "cancelled") return false;

      // Date Range Filter
      if (dateFrom && inv.date < dateFrom) return false;
      if (dateTo && inv.date > dateTo) return false;

      // Supplier Filter
      if (selectedSupplierId !== "all" && inv.supplierId !== selectedSupplierId) return false;

      // Product Filter & Group Filter
      if (selectedProductId !== "all" || selectedGroupId !== "all") {
        const hasMatchingItem = inv.items.some(item => {
          if (selectedProductId !== "all" && item.productId !== selectedProductId) return false;
          if (selectedGroupId !== "all") {
            const prod = products.find(p => p.id === item.productId);
            if (!prod || prod.categoryId !== selectedGroupId) return false;
          }
          return true;
        });
        if (!hasMatchingItem) return false;
      }

      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesNum = inv.invoiceNumber.toLowerCase().includes(q);
        const matchesSupp = inv.supplierName.toLowerCase().includes(q);
        if (!matchesNum && !matchesSupp) return false;
      }

      return true;
    });
  }, [purchaseInvoices, dateFrom, dateTo, selectedSupplierId, selectedProductId, selectedGroupId, searchQuery, products]);

  const isItemScoped = selectedProductId !== "all" || selectedGroupId !== "all";

  // Filtered Line Items (accounting proportionally for any invoice-level discount)
  const filteredItems = useMemo(() => {
    const list: Array<{
      invoiceId: string;
      invoiceNumber: string;
      invoiceDate: string;
      supplierId: string;
      supplierName: string;
      productId: string;
      productName: string;
      productSku: string;
      categoryId: string;
      categoryName: string;
      quantity: number;
      unitCost: number;
      subtotal: number;
      taxRate: number;
      taxAmount: number;
      total: number;
    }> = [];

    filteredInvoices.forEach(inv => {
      const invRawSub = Number(inv.subtotal) || 0;
      const invDisc = Number(inv.discountTotal) || 0;
      const discountRatio = invRawSub > 0 && invDisc > 0 ? Math.max(0, (invRawSub - invDisc) / invRawSub) : 1;

      inv.items.forEach(item => {
        if (selectedProductId !== "all" && item.productId !== selectedProductId) return;

        const prod = products.find(p => p.id === item.productId);
        const catId = prod?.categoryId || "";
        if (selectedGroupId !== "all" && catId !== selectedGroupId) return;

        const cat = categories.find((c: any) => c.id === catId);
        const qty = Number(item.quantity) || 0;
        const unitCost = Number(item.unitCost) || 0;
        const rawTax = Number(item.taxAmount) || 0;
        const rawLineSub = Number(item.total) > 0 ? Math.max(0, Number(item.total) - rawTax) : unitCost * qty;
        const netSub = rawLineSub * discountRatio;
        const netTax = rawTax * discountRatio;
        const netTotal = netSub + netTax;

        list.push({
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: inv.date,
          supplierId: inv.supplierId,
          supplierName: inv.supplierName,
          productId: item.productId,
          productName: item.productName || prod?.nameAr || item.productId,
          productSku: prod?.sku || "-",
          categoryId: catId,
          categoryName: cat?.nameAr || (isAr ? "عام" : "General"),
          quantity: qty,
          unitCost,
          subtotal: netSub,
          taxRate: Number(item.taxRate) || 0,
          taxAmount: netTax,
          total: netTotal,
        });
      });
    });

    return list;
  }, [filteredInvoices, selectedProductId, selectedGroupId, products, categories, isAr]);

  // Scoped Invoices: when filtering by product or category, compute ONLY the matching line items' values
  const scopedInvoices = useMemo(() => {
    const itemsByInv = new Map<string, typeof filteredItems>();
    filteredItems.forEach(it => {
      const arr = itemsByInv.get(it.invoiceId) || [];
      arr.push(it);
      itemsByInv.set(it.invoiceId, arr);
    });

    return filteredInvoices.map(inv => {
      const matched = itemsByInv.get(inv.id) || [];
      if (!isItemScoped) {
        return {
          ...inv,
          matchedItemsCount: inv.items?.length || 0,
          scopedSubtotal: Math.max(0, (Number(inv.subtotal) || 0) - (Number(inv.discountTotal) || 0)),
          scopedTax: Number(inv.taxTotal) || 0,
          scopedTotal: Number(inv.grandTotal) || 0,
        };
      }
      const scopedSubtotal = matched.reduce((s, it) => s + it.subtotal, 0);
      const scopedTax = matched.reduce((s, it) => s + it.taxAmount, 0);
      const scopedTotal = matched.reduce((s, it) => s + it.total, 0);
      return {
        ...inv,
        matchedItemsCount: matched.length,
        scopedSubtotal,
        scopedTax,
        scopedTotal,
      };
    });
  }, [filteredInvoices, filteredItems, isItemScoped]);

  // Overall KPIs (strictly matching filtered product/group when scoped)
  const totalPurchasesCost = useMemo(() => {
    return scopedInvoices.reduce((s, inv) => s + inv.scopedTotal, 0);
  }, [scopedInvoices]);

  const totalPurchasesTax = useMemo(() => {
    return scopedInvoices.reduce((s, inv) => s + inv.scopedTax, 0);
  }, [scopedInvoices]);

  const totalInvoicesCount = scopedInvoices.length;

  const totalQuantityPurchased = useMemo(() => {
    return filteredItems.reduce((s, item) => s + item.quantity, 0);
  }, [filteredItems]);

  const averageInvoiceValue = totalInvoicesCount > 0 ? totalPurchasesCost / totalInvoicesCount : 0;

  // 1. Monthly Purchases Report Data
  const monthlyData = useMemo(() => {
    const map = new Map<string, {
      monthKey: string;
      invoicesCount: number;
      subtotal: number;
      taxTotal: number;
      grandTotal: number;
    }>();

    scopedInvoices.forEach(inv => {
      const monthKey = inv.date ? inv.date.slice(0, 7) : "Unknown";
      const existing = map.get(monthKey) || {
        monthKey,
        invoicesCount: 0,
        subtotal: 0,
        taxTotal: 0,
        grandTotal: 0
      };

      existing.invoicesCount += 1;
      existing.subtotal += inv.scopedSubtotal;
      existing.taxTotal += inv.scopedTax;
      existing.grandTotal += inv.scopedTotal;
      map.set(monthKey, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [scopedInvoices]);

  // 2. Purchases by Supplier Data
  const supplierData = useMemo(() => {
    const map = new Map<string, {
      supplierId: string;
      supplierCode: string;
      supplierName: string;
      invoicesCount: number;
      subtotal: number;
      taxTotal: number;
      grandTotal: number;
      paidAmount: number;
      dueAmount: number;
    }>();

    scopedInvoices.forEach(inv => {
      const supp = suppliers.find(s => s.id === inv.supplierId);
      const existing = map.get(inv.supplierId) || {
        supplierId: inv.supplierId,
        supplierCode: supp?.code || "-",
        supplierName: inv.supplierName || supp?.nameAr || "-",
        invoicesCount: 0,
        subtotal: 0,
        taxTotal: 0,
        grandTotal: 0,
        paidAmount: 0,
        dueAmount: 0
      };

      const fullTotal = Number(inv.grandTotal) || 0;
      const shareRatio = isItemScoped && fullTotal > 0 ? Math.min(1, inv.scopedTotal / fullTotal) : 1;

      existing.invoicesCount += 1;
      existing.subtotal += inv.scopedSubtotal;
      existing.taxTotal += inv.scopedTax;
      existing.grandTotal += inv.scopedTotal;
      existing.paidAmount += (Number(inv.paidAmount) || 0) * shareRatio;
      existing.dueAmount += (Number(inv.dueAmount) || 0) * shareRatio;
      map.set(inv.supplierId, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.grandTotal - a.grandTotal);
  }, [scopedInvoices, suppliers, isItemScoped]);

  // 3. Purchases by Product Data
  const productData = useMemo(() => {
    const map = new Map<string, {
      productId: string;
      productSku: string;
      productName: string;
      categoryName: string;
      totalQty: number;
      totalCost: number;
      totalTax: number;
      invoicesCount: Set<string>;
    }>();

    filteredItems.forEach(item => {
      const existing = map.get(item.productId) || {
        productId: item.productId,
        productSku: item.productSku,
        productName: item.productName,
        categoryName: item.categoryName,
        totalQty: 0,
        totalCost: 0,
        totalTax: 0,
        invoicesCount: new Set<string>()
      };

      existing.totalQty += item.quantity;
      existing.totalCost += item.total;
      existing.totalTax += item.taxAmount;
      existing.invoicesCount.add(item.invoiceId);
      map.set(item.productId, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.totalCost - a.totalCost);
  }, [filteredItems]);

  // 4. Purchases by Product Group Data
  const groupData = useMemo(() => {
    const map = new Map<string, {
      categoryId: string;
      categoryName: string;
      itemsCount: number;
      totalQty: number;
      totalCost: number;
      totalTax: number;
    }>();

    filteredItems.forEach(item => {
      const catKey = item.categoryId || "none";
      const existing = map.get(catKey) || {
        categoryId: catKey,
        categoryName: item.categoryName,
        itemsCount: 0,
        totalQty: 0,
        totalCost: 0,
        totalTax: 0
      };

      existing.itemsCount += 1;
      existing.totalQty += item.quantity;
      existing.totalCost += item.total;
      existing.totalTax += item.taxAmount;
      map.set(catKey, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.totalCost - a.totalCost);
  }, [filteredItems]);

  // Export Excel
  const handleExportExcel = () => {
    const tableId = `purchase-report-table-${activeReport}`;
    const filename = `تقرير_المشتريات_${activeReport}_${todayStr}`;
    exportTableToExcel(tableId, filename);
  };

  const handlePrint = () => {
    window.print();
  };

  const resetFilters = () => {
    setDateFrom(defaultFromDate);
    setDateTo(todayStr);
    setSelectedSupplierId("all");
    setSelectedProductId("all");
    setSelectedGroupId("all");
    setSearchQuery("");
  };

  if (!mounted) {
    return <TableSkeleton rows={6} columns={6} summaryCards={5} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)] print:hidden">
        <div>
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] mb-2 font-medium">
            <Link href="/purchases" className="hover:text-[var(--positive)] transition-colors">
              {isAr ? "المشتريات والموردين" : "Purchases & Suppliers"}
            </Link>
            <span>/</span>
            <span className="text-[var(--positive)] font-bold">{isAr ? "تقارير المشتريات" : "Purchase Reports"}</span>
          </div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <ShoppingBag className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "تقارير المشتريات والمدفوعات التحليلية" : "Purchase & AP Analytical Reports"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? "تحليل تكاليف المشتريات شهرياً، حسب الموردين والأصناف والمجموعات مع إمكانيات التصدير والطباعة"
              : "Comprehensive procurement analytics by month, supplier, product, and category"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-2 px-3.5 py-2.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-all cursor-pointer"
          >
            <Download className="w-4 h-4 text-[var(--positive)]" />
            <span>{isAr ? "تصدير إكسيل" : "Excel Export"}</span>
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-2 px-4 py-2.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? "طباعة التقرير" : "Print Report"}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 print:grid-cols-5">
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block font-medium">{isAr ? "إجمالي المشتريات:" : "Total Purchases:"}</span>
          <span className="text-lg font-black font-mono text-[var(--positive)] mt-1 block">
            {formatCurrency(totalPurchasesCost, organization.currency, locale)}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block font-medium">{isAr ? "إجمالي ضريبة المدخلات:" : "Input VAT:"}</span>
          <span className="text-lg font-black font-mono text-[var(--brand)] mt-1 block">
            {formatCurrency(totalPurchasesTax, organization.currency, locale)}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block font-medium">{isAr ? "عدد الفواتير:" : "Bills Count:"}</span>
          <span className="text-lg font-black font-mono text-[var(--text-primary)] mt-1 block">
            {totalInvoicesCount}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block font-medium">{isAr ? "الكميات المشتراة:" : "Units Purchased:"}</span>
          <span className="text-lg font-black font-mono text-[var(--warning)] mt-1 block">
            {totalQuantityPurchased}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] col-span-2 sm:col-span-1">
          <span className="text-xs text-[var(--text-secondary)] block font-medium">{isAr ? "متوسط فاتورة الشراء:" : "Avg Bill Cost:"}</span>
          <span className="text-lg font-black font-mono text-[var(--brand)] mt-1 block">
            {formatCurrency(averageInvoiceValue, organization.currency, locale)}
          </span>
        </div>
      </div>

      {/* Report Tabs Bar */}
      <div className="flex flex-wrap items-center gap-2 bg-[var(--bg-surface)] p-2 rounded-[var(--radius-md)] border border-[var(--border)] print:hidden">
        {[
          { id: "monthly", labelAr: "المشتريات الشهرية", labelEn: "Monthly Purchases", icon: Calendar },
          { id: "supplier", labelAr: "المشتريات حسب الموردين", labelEn: "By Supplier", icon: Truck },
          { id: "product", labelAr: "المشتريات حسب الأصناف", labelEn: "By Product", icon: Package },
          { id: "group", labelAr: "المشتريات حسب مجموعات الأصناف", labelEn: "By Product Group", icon: Layers },
          { id: "period", labelAr: "المشتريات خلال الفترة المحددة", labelEn: "During Period", icon: FileText },
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = activeReport === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveReport(tab.id as ReportType)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-[var(--radius-sm)] text-xs font-bold transition-all cursor-pointer ${
                isActive
                  ? "bg-[var(--brand)] text-[var(--brand-on)]  "
                  : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{isAr ? tab.labelAr : tab.labelEn}</span>
            </button>
          );
        })}
      </div>

      {/* Filters Form */}
      <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] space-y-3 print:hidden">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-[var(--positive)]" />
            <span>{isAr ? "خيارات التصفية والتحديد:" : "Filter Criteria:"}</span>
          </span>
          <button
            onClick={resetFilters}
            className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--negative)] flex items-center gap-1 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{isAr ? "إعادة ضبط التصفية" : "Reset"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          {/* Date Range */}
          <div className="sm:col-span-2">
            <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "الفترة الزمنية:" : "Date Range:"}</label>
            <DateRangePicker
              from={dateFrom}
              to={dateTo}
              onChange={({ from, to }) => {
                setDateFrom(from);
                setDateTo(to);
              }}
              isAr={isAr}
              className="w-full"
            />
          </div>

          {/* Supplier */}
          <div>
            <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "المورد:" : "Supplier:"}</label>
            <select
              value={selectedSupplierId}
              onChange={e => setSelectedSupplierId(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-semibold focus:outline-none focus:border-[var(--brand)]"
            >
              <option value="all">{isAr ? "-- جميع الموردين --" : "-- All Suppliers --"}</option>
              {suppliers.map(s => (
                <option key={s.id} value={s.id}>{isAr ? s.nameAr : s.nameEn}</option>
              ))}
            </select>
          </div>

          {/* Product Group */}
          <div>
            <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "مجموعة الأصناف:" : "Product Group:"}</label>
            <select
              value={selectedGroupId}
              onChange={e => setSelectedGroupId(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-semibold focus:outline-none focus:border-[var(--brand)]"
            >
              <option value="all">{isAr ? "-- جميع المجموعات --" : "-- All Groups --"}</option>
              {categories.map((cat: any) => (
                <option key={cat.id} value={cat.id}>{cat.nameAr}</option>
              ))}
            </select>
          </div>

          {/* Product */}
          <div>
            <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "الصنف:" : "Product:"}</label>
            <select
              value={selectedProductId}
              onChange={e => setSelectedProductId(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-semibold focus:outline-none focus:border-[var(--brand)]"
            >
              <option value="all">{isAr ? "-- جميع الأصناف --" : "-- All Products --"}</option>
              {products.map(p => (
                <option key={p.id} value={p.id}>[{p.sku}] {isAr ? p.nameAr : p.nameEn}</option>
              ))}
            </select>
          </div>

          {/* Search */}
          <div>
            <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "بحث عام:" : "Search:"}</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute right-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={isAr ? "رقم الفاتورة أو المورد..." : "Bill # or supplier..."}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] pr-9 pl-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Printable Header */}
      <div className="hidden print:block mb-4">
        <ReportPrintHeader
          organization={organization}
          reportTitleAr={`تقرير المشتريات - ${
            activeReport === "monthly" ? "المشتريات الشهرية" :
            activeReport === "supplier" ? "المشتريات حسب الموردين" :
            activeReport === "product" ? "المشتريات حسب الأصناف" :
            activeReport === "group" ? "المشتريات حسب مجموعات الأصناف" : "المشتريات التفصيلية خلال الفترة"
          }`}
          reportTitleEn="Procurement Intelligence Report"
          dateFrom={dateFrom}
          dateTo={dateTo}
          locale={locale}
        />
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 1. Monthly Purchases Report Table                             */}
      {/* ------------------------------------------------------------- */}
      {activeReport === "monthly" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table id="purchase-report-table-monthly" className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg">#</th>
                  <th className="p-3.5 font-mono">{isAr ? "الشهر" : "Month"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "عدد الفواتير" : "Bills Count"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "المشتريات قبل الضريبة" : "Taxable Subtotal"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)]">{isAr ? "ضريبة القيمة المضافة" : "VAT Amount"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--positive)] rounded-l-lg">{isAr ? "إجمالي المشتريات (شامل الضريبة)" : "Total Purchases (Gross)"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] font-mono">
                {monthlyData.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-[var(--text-secondary)] font-sans">
                      {isAr ? "لا توجد فواتير مشتريات مسجلة تطابق معايير التصفية المحددة." : "No monthly purchase data found."}
                    </td>
                  </tr>
                ) : (
                  monthlyData.map((row, idx) => (
                    <tr key={row.monthKey} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="p-3.5 text-[var(--text-secondary)]">{idx + 1}</td>
                      <td className="p-3.5 font-bold text-[var(--text-primary)]">{row.monthKey}</td>
                      <td className="p-3.5 text-center text-[var(--text-primary)]">{row.invoicesCount}</td>
                      <td className="p-3.5 text-center text-[var(--text-primary)]">{formatCurrency(row.subtotal, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--brand)] font-bold">{formatCurrency(row.taxTotal, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--positive)] font-black">{formatCurrency(row.grandTotal, organization.currency, locale)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {monthlyData.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-bold border-t border-[var(--border)] text-[var(--text-primary)] font-mono">
                    <td colSpan={2} className="p-3.5 font-sans">{isAr ? "الإجمالي العام:" : "Grand Total:"}</td>
                    <td className="p-3.5 text-center">{monthlyData.reduce((s, r) => s + r.invoicesCount, 0)}</td>
                    <td className="p-3.5 text-center">{formatCurrency(monthlyData.reduce((s, r) => s + r.subtotal, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--brand)]">{formatCurrency(monthlyData.reduce((s, r) => s + r.taxTotal, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--positive)] text-sm font-black">{formatCurrency(totalPurchasesCost, organization.currency, locale)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 2. Purchases by Supplier Table                                */}
      {/* ------------------------------------------------------------- */}
      {activeReport === "supplier" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table id="purchase-report-table-supplier" className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg">#</th>
                  <th className="p-3.5 font-mono">{isAr ? "كود المورد" : "Supplier Code"}</th>
                  <th className="p-3.5">{isAr ? "اسم المورد" : "Supplier Name"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "عدد الفواتير" : "Bills Count"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "المشتريات قبل الضريبة" : "Taxable Purchases"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)]">{isAr ? "الضريبة" : "VAT"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--positive)]">{isAr ? "إجمالي الفواتير" : "Total Bills"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)] rounded-l-lg">{isAr ? "المسدد نقداً" : "Paid"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] font-mono">
                {supplierData.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-[var(--text-secondary)] font-sans">
                      {isAr ? "لا توجد مشتريات موردين مطابقة للتصفية." : "No supplier purchases found."}
                    </td>
                  </tr>
                ) : (
                  supplierData.map((row, idx) => (
                    <tr key={row.supplierId} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="p-3.5 text-[var(--text-secondary)]">{idx + 1}</td>
                      <td className="p-3.5 font-bold text-[var(--text-primary)]">{row.supplierCode}</td>
                      <td className="p-3.5 font-sans font-bold text-[var(--text-primary)]">{row.supplierName}</td>
                      <td className="p-3.5 text-center text-[var(--text-secondary)]">{row.invoicesCount}</td>
                      <td className="p-3.5 text-center text-[var(--text-primary)]">{formatCurrency(row.subtotal, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--brand)] font-semibold">{formatCurrency(row.taxTotal, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--positive)] font-black">{formatCurrency(row.grandTotal, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--brand)]">{formatCurrency(row.paidAmount, organization.currency, locale)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {supplierData.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-bold border-t border-[var(--border)] text-[var(--text-primary)] font-mono">
                    <td colSpan={3} className="p-3.5 font-sans">{isAr ? "الإجمالي العام:" : "Grand Total:"}</td>
                    <td className="p-3.5 text-center">{supplierData.reduce((s, r) => s + r.invoicesCount, 0)}</td>
                    <td className="p-3.5 text-center">{formatCurrency(supplierData.reduce((s, r) => s + r.subtotal, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--brand)]">{formatCurrency(supplierData.reduce((s, r) => s + r.taxTotal, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--positive)] text-sm font-black">{formatCurrency(supplierData.reduce((s, r) => s + r.grandTotal, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--brand)]">{formatCurrency(supplierData.reduce((s, r) => s + r.paidAmount, 0), organization.currency, locale)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 3. Purchases by Product Table                                 */}
      {/* ------------------------------------------------------------- */}
      {activeReport === "product" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table id="purchase-report-table-product" className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg">#</th>
                  <th className="p-3.5 font-mono">{isAr ? "كود الصنف" : "SKU"}</th>
                  <th className="p-3.5">{isAr ? "اسم الصنف" : "Product Name"}</th>
                  <th className="p-3.5">{isAr ? "المجموعة" : "Group"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "الكمية المشتراة" : "Qty Purchased"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "عدد الفواتير" : "Bills"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)]">{isAr ? "الضريبة" : "VAT"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--positive)] rounded-l-lg">{isAr ? "إجمالي التكلفة" : "Total Cost"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] font-mono">
                {productData.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-[var(--text-secondary)] font-sans">
                      {isAr ? "لا توجد مشتريات أصناف مطابقة للتصفية." : "No product purchases found."}
                    </td>
                  </tr>
                ) : (
                  productData.map((row, idx) => (
                    <tr key={row.productId} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="p-3.5 text-[var(--text-secondary)]">{idx + 1}</td>
                      <td className="p-3.5 font-bold text-[var(--text-primary)]">{row.productSku}</td>
                      <td className="p-3.5 font-sans font-bold text-[var(--text-primary)]">{row.productName}</td>
                      <td className="p-3.5 font-sans text-[var(--text-secondary)]">{row.categoryName}</td>
                      <td className="p-3.5 text-center font-bold text-[var(--warning)]">{row.totalQty}</td>
                      <td className="p-3.5 text-center text-[var(--text-secondary)]">{row.invoicesCount.size}</td>
                      <td className="p-3.5 text-center text-[var(--brand)] font-semibold">{formatCurrency(row.totalTax, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--positive)] font-black">{formatCurrency(row.totalCost, organization.currency, locale)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {productData.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-bold border-t border-[var(--border)] text-[var(--text-primary)] font-mono">
                    <td colSpan={4} className="p-3.5 font-sans">{isAr ? "الإجمالي العام:" : "Grand Total:"}</td>
                    <td className="p-3.5 text-center text-[var(--warning)]">{productData.reduce((s, r) => s + r.totalQty, 0)}</td>
                    <td className="p-3.5 text-center">-</td>
                    <td className="p-3.5 text-center text-[var(--brand)]">{formatCurrency(productData.reduce((s, r) => s + r.totalTax, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--positive)] text-sm font-black">{formatCurrency(productData.reduce((s, r) => s + r.totalCost, 0), organization.currency, locale)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 4. Purchases by Product Group Table                           */}
      {/* ------------------------------------------------------------- */}
      {activeReport === "group" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table id="purchase-report-table-group" className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg">#</th>
                  <th className="p-3.5">{isAr ? "اسم المجموعة / التصنيف" : "Group Name"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "عدد العمليات" : "Transactions"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "إجمالي الكميات المشتراة" : "Qty Purchased"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)]">{isAr ? "ضريبة القيمة المضافة" : "VAT Amount"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--positive)]">{isAr ? "إجمالي التكلفة" : "Total Purchases"}</th>
                  <th className="p-3.5 text-center font-mono rounded-l-lg">{isAr ? "النسبة من المشتريات" : "% of Purchases"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] font-mono">
                {groupData.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-[var(--text-secondary)] font-sans">
                      {isAr ? "لا توجد مشتريات مجموعات أصناف مطابقة." : "No category purchases found."}
                    </td>
                  </tr>
                ) : (
                  groupData.map((row, idx) => {
                    const totalGroupSum = groupData.reduce((s, r) => s + r.totalCost, 0);
                    const pct = totalGroupSum > 0 ? ((row.totalCost / totalGroupSum) * 100).toFixed(1) : "0";
                    return (
                      <tr key={row.categoryId} className="hover:bg-[var(--bg-subtle)] transition-colors">
                        <td className="p-3.5 text-[var(--text-secondary)]">{idx + 1}</td>
                        <td className="p-3.5 font-sans font-bold text-[var(--text-primary)]">{row.categoryName}</td>
                        <td className="p-3.5 text-center text-[var(--text-secondary)]">{row.itemsCount}</td>
                        <td className="p-3.5 text-center font-bold text-[var(--warning)]">{row.totalQty}</td>
                        <td className="p-3.5 text-center text-[var(--brand)] font-semibold">{formatCurrency(row.totalTax, organization.currency, locale)}</td>
                        <td className="p-3.5 text-center text-[var(--positive)] font-black">{formatCurrency(row.totalCost, organization.currency, locale)}</td>
                        <td className="p-3.5 text-center text-[var(--text-primary)] font-bold">%{pct}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {groupData.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-bold border-t border-[var(--border)] text-[var(--text-primary)] font-mono">
                    <td colSpan={2} className="p-3.5 font-sans">{isAr ? "الإجمالي العام:" : "Grand Total:"}</td>
                    <td className="p-3.5 text-center">{groupData.reduce((s, r) => s + r.itemsCount, 0)}</td>
                    <td className="p-3.5 text-center text-[var(--warning)]">{groupData.reduce((s, r) => s + r.totalQty, 0)}</td>
                    <td className="p-3.5 text-center text-[var(--brand)]">{formatCurrency(groupData.reduce((s, r) => s + r.totalTax, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--positive)] text-sm font-black">{formatCurrency(groupData.reduce((s, r) => s + r.totalCost, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center">100%</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 5. Purchases during selected period Table                     */}
      {/* ------------------------------------------------------------- */}
      {activeReport === "period" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table id="purchase-report-table-period" className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg">#</th>
                  <th className="p-3.5 font-mono">{isAr ? "رقم الفاتورة" : "Bill #"}</th>
                  <th className="p-3.5 font-mono">{isAr ? "التاريخ" : "Date"}</th>
                  <th className="p-3.5">{isAr ? "المورد" : "Supplier"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "عدد البنود" : "Items"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "قبل الضريبة" : "Subtotal"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)]">{isAr ? "الضريبة" : "VAT"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--positive)] rounded-l-lg">{isAr ? "إجمالي الفاتورة" : "Grand Total"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] font-mono">
                {scopedInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-[var(--text-secondary)] font-sans">
                      {isAr ? "لا توجد فواتير مشتريات مسجلة خلال الفترة المحددة." : "No purchase invoices during selected period."}
                    </td>
                  </tr>
                ) : (
                  scopedInvoices.map((inv, idx) => (
                    <tr key={inv.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="p-3.5 text-[var(--text-secondary)]">{idx + 1}</td>
                      <td className="p-3.5 font-bold text-[var(--text-primary)]">
                        <Link href={`/purchases`} className="hover:text-[var(--positive)] transition-colors">
                          {inv.invoiceNumber}
                        </Link>
                      </td>
                      <td className="p-3.5 text-[var(--text-secondary)]">{formatDate(inv.date, locale)}</td>
                      <td className="p-3.5 font-sans font-medium text-[var(--text-primary)]">{inv.supplierName}</td>
                      <td className="p-3.5 text-center text-[var(--text-secondary)]">{inv.matchedItemsCount}</td>
                      <td className="p-3.5 text-center text-[var(--text-primary)]">{formatCurrency(inv.scopedSubtotal, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--brand)] font-semibold">{formatCurrency(inv.scopedTax, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--positive)] font-black">{formatCurrency(inv.scopedTotal, organization.currency, locale)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {scopedInvoices.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-bold border-t border-[var(--border)] text-[var(--text-primary)] font-mono">
                    <td colSpan={4} className="p-3.5 font-sans">{isAr ? "الإجمالي العام للفترة:" : "Period Total:"}</td>
                    <td className="p-3.5 text-center">{scopedInvoices.reduce((s, inv) => s + inv.matchedItemsCount, 0)}</td>
                    <td className="p-3.5 text-center">{formatCurrency(scopedInvoices.reduce((s, inv) => s + inv.scopedSubtotal, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--brand)]">{formatCurrency(totalPurchasesTax, organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--positive)] text-sm font-black">{formatCurrency(totalPurchasesCost, organization.currency, locale)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
