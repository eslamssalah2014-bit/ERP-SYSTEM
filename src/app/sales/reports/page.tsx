"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import { exportTableToExcel } from "@/lib/excel-export";
import { ReportPrintHeader } from "@/components/ui/ReportPrintHeader";
import {
  ShoppingCart,
  FileXls as FileSpreadsheet,
  Printer,
  DownloadSimple as Download,
  Funnel as Filter,
  CalendarBlank as Calendar,
  Users,
  Package,
  Stack as Layers,
  TrendUp as TrendingUp,
  CurrencyDollar as DollarSign,
  FileText,
  MagnifyingGlass as Search,
  ArrowRight,
  ArrowCounterClockwise as RotateCcw,
} from "@phosphor-icons/react";

type ReportType = "monthly" | "product" | "group" | "customer" | "period";

export default function SalesReportsPage() {
  const {
    salesInvoices,
    customers,
    products,
    categories,
    organization,
    locale
  } = useERP();

  const isAr = locale === "ar";
  const todayStr = new Date().toISOString().split("T")[0];
  const currentFiscalYear = new Date().getFullYear();
  const defaultFromDate = `${currentFiscalYear}-01-01`;

  // Filters State
  const [activeReport, setActiveReport] = useState<ReportType>("monthly");
  const [dateFrom, setDateFrom] = useState(defaultFromDate);
  const [dateTo, setDateTo] = useState(todayStr);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("all");
  const [selectedProductId, setSelectedProductId] = useState<string>("all");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Filtered Invoices
  const filteredInvoices = useMemo(() => {
    return salesInvoices.filter(inv => {
      // Exclude quotation / cancelled if any
      if (inv.invoiceType === "quotation") return false;
      if (inv.status === "cancelled") return false;

      // Date Range Filter
      if (dateFrom && inv.date < dateFrom) return false;
      if (dateTo && inv.date > dateTo) return false;

      // Customer Filter
      if (selectedCustomerId !== "all" && inv.customerId !== selectedCustomerId) return false;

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
        const matchesCust = inv.customerName.toLowerCase().includes(q);
        if (!matchesNum && !matchesCust) return false;
      }

      return true;
    });
  }, [salesInvoices, dateFrom, dateTo, selectedCustomerId, selectedProductId, selectedGroupId, searchQuery, products]);

  // Filtered Line Items
  const filteredItems = useMemo(() => {
    const list: Array<{
      invoiceId: string;
      invoiceNumber: string;
      invoiceDate: string;
      customerId: string;
      customerName: string;
      productId: string;
      productName: string;
      productSku: string;
      categoryId: string;
      categoryName: string;
      quantity: number;
      unitPrice: number;
      taxRate: number;
      taxAmount: number;
      total: number;
    }> = [];

    filteredInvoices.forEach(inv => {
      inv.items.forEach(item => {
        if (selectedProductId !== "all" && item.productId !== selectedProductId) return;

        const prod = products.find(p => p.id === item.productId);
        const catId = prod?.categoryId || "";
        if (selectedGroupId !== "all" && catId !== selectedGroupId) return;

        const cat = categories.find((c: any) => c.id === catId);

        list.push({
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: inv.date,
          customerId: inv.customerId,
          customerName: inv.customerName,
          productId: item.productId,
          productName: item.productName || prod?.nameAr || item.productId,
          productSku: prod?.sku || "-",
          categoryId: catId,
          categoryName: cat?.nameAr || (isAr ? "عام" : "General"),
          quantity: Number(item.quantity) || 0,
          unitPrice: Number(item.unitPrice) || 0,
          taxRate: Number(item.taxRate) || 0,
          taxAmount: Number(item.taxAmount) || 0,
          total: Number(item.total) || 0,
        });
      });
    });

    return list;
  }, [filteredInvoices, selectedProductId, selectedGroupId, products, categories, isAr]);

  // Overall KPIs
  const totalSalesRevenue = useMemo(() => {
    return filteredInvoices.reduce((s, inv) => s + (Number(inv.grandTotal) || 0), 0);
  }, [filteredInvoices]);

  const totalSalesTax = useMemo(() => {
    return filteredInvoices.reduce((s, inv) => s + (Number(inv.taxTotal) || 0), 0);
  }, [filteredInvoices]);

  const totalInvoicesCount = filteredInvoices.length;

  const totalQuantitySold = useMemo(() => {
    return filteredItems.reduce((s, item) => s + item.quantity, 0);
  }, [filteredItems]);

  const averageInvoiceValue = totalInvoicesCount > 0 ? totalSalesRevenue / totalInvoicesCount : 0;

  // 1. Monthly Sales Report Data
  const monthlyData = useMemo(() => {
    const map = new Map<string, {
      monthKey: string;
      invoicesCount: number;
      subtotal: number;
      taxTotal: number;
      grandTotal: number;
    }>();

    filteredInvoices.forEach(inv => {
      const monthKey = inv.date ? inv.date.slice(0, 7) : "Unknown";
      const existing = map.get(monthKey) || {
        monthKey,
        invoicesCount: 0,
        subtotal: 0,
        taxTotal: 0,
        grandTotal: 0
      };

      existing.invoicesCount += 1;
      existing.subtotal += Number(inv.subtotal) || 0;
      existing.taxTotal += Number(inv.taxTotal) || 0;
      existing.grandTotal += Number(inv.grandTotal) || 0;
      map.set(monthKey, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [filteredInvoices]);

  // 2. Sales by Product Data
  const productData = useMemo(() => {
    const map = new Map<string, {
      productId: string;
      productSku: string;
      productName: string;
      categoryName: string;
      totalQty: number;
      totalRevenue: number;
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
        totalRevenue: 0,
        totalTax: 0,
        invoicesCount: new Set<string>()
      };

      existing.totalQty += item.quantity;
      existing.totalRevenue += item.total;
      existing.totalTax += item.taxAmount;
      existing.invoicesCount.add(item.invoiceId);
      map.set(item.productId, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.totalRevenue - a.totalRevenue);
  }, [filteredItems]);

  // 3. Sales by Product Group Data
  const groupData = useMemo(() => {
    const map = new Map<string, {
      categoryId: string;
      categoryName: string;
      itemsCount: number;
      totalQty: number;
      totalRevenue: number;
      totalTax: number;
    }>();

    filteredItems.forEach(item => {
      const catKey = item.categoryId || "none";
      const existing = map.get(catKey) || {
        categoryId: catKey,
        categoryName: item.categoryName,
        itemsCount: 0,
        totalQty: 0,
        totalRevenue: 0,
        totalTax: 0
      };

      existing.itemsCount += 1;
      existing.totalQty += item.quantity;
      existing.totalRevenue += item.total;
      existing.totalTax += item.taxAmount;
      map.set(catKey, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.totalRevenue - a.totalRevenue);
  }, [filteredItems]);

  // 4. Sales by Customer Data
  const customerData = useMemo(() => {
    const map = new Map<string, {
      customerId: string;
      customerCode: string;
      customerName: string;
      invoicesCount: number;
      subtotal: number;
      taxTotal: number;
      grandTotal: number;
      paidAmount: number;
      dueAmount: number;
    }>();

    filteredInvoices.forEach(inv => {
      const cust = customers.find(c => c.id === inv.customerId);
      const existing = map.get(inv.customerId) || {
        customerId: inv.customerId,
        customerCode: cust?.code || "-",
        customerName: inv.customerName || cust?.nameAr || "-",
        invoicesCount: 0,
        subtotal: 0,
        taxTotal: 0,
        grandTotal: 0,
        paidAmount: 0,
        dueAmount: 0
      };

      existing.invoicesCount += 1;
      existing.subtotal += Number(inv.subtotal) || 0;
      existing.taxTotal += Number(inv.taxTotal) || 0;
      existing.grandTotal += Number(inv.grandTotal) || 0;
      existing.paidAmount += Number(inv.paidAmount) || 0;
      existing.dueAmount += Number(inv.dueAmount) || 0;
      map.set(inv.customerId, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.grandTotal - a.grandTotal);
  }, [filteredInvoices, customers]);

  // Export Excel
  const handleExportExcel = () => {
    const tableId = `sales-report-table-${activeReport}`;
    const filename = `تقرير_المبيعات_${activeReport}_${todayStr}`;
    exportTableToExcel(tableId, filename);
  };

  const handlePrint = () => {
    window.print();
  };

  const resetFilters = () => {
    setDateFrom(defaultFromDate);
    setDateTo(todayStr);
    setSelectedCustomerId("all");
    setSelectedProductId("all");
    setSelectedGroupId("all");
    setSearchQuery("");
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)] print:hidden">
        <div>
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] mb-2 font-medium">
            <Link href="/sales" className="hover:text-[var(--positive)] transition-colors">
              {isAr ? "المبيعات والعملاء" : "Sales & Customers"}
            </Link>
            <span>/</span>
            <span className="text-[var(--positive)] font-bold">{isAr ? "تقارير المبيعات" : "Sales Reports"}</span>
          </div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <ShoppingCart className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "تقارير المبيعات التحليلية والضريبية" : "Sales & Tax Analytical Reports"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? "تحليل مبيعات المنشأة شهرياً، حسب الأصناف والمجموعات والعملاء، مع التصدير والطباعة"
              : "Comprehensive sales intelligence by month, product, category, and customer"}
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
          <span className="text-xs text-[var(--text-secondary)] block font-medium">{isAr ? "إجمالي المبيعات:" : "Total Sales:"}</span>
          <span className="text-lg font-black font-mono text-[var(--positive)] mt-1 block">
            {formatCurrency(totalSalesRevenue, organization.currency, locale)}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block font-medium">{isAr ? "إجمالي الضريبة (VAT):" : "Total VAT:"}</span>
          <span className="text-lg font-black font-mono text-[var(--brand)] mt-1 block">
            {formatCurrency(totalSalesTax, organization.currency, locale)}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block font-medium">{isAr ? "عدد الفواتير:" : "Invoices Count:"}</span>
          <span className="text-lg font-black font-mono text-[var(--text-primary)] mt-1 block">
            {totalInvoicesCount}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block font-medium">{isAr ? "الكميات المباعة:" : "Units Sold:"}</span>
          <span className="text-lg font-black font-mono text-[var(--warning)] mt-1 block">
            {totalQuantitySold}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] col-span-2 sm:col-span-1">
          <span className="text-xs text-[var(--text-secondary)] block font-medium">{isAr ? "متوسط الفاتورة:" : "Avg Invoice:"}</span>
          <span className="text-lg font-black font-mono text-[var(--brand)] mt-1 block">
            {formatCurrency(averageInvoiceValue, organization.currency, locale)}
          </span>
        </div>
      </div>

      {/* Report Tabs Bar */}
      <div className="flex flex-wrap items-center gap-2 bg-[var(--bg-surface)] p-2 rounded-[var(--radius-md)] border border-[var(--border)] print:hidden">
        {[
          { id: "monthly", labelAr: "المبيعات الشهرية", labelEn: "Monthly Sales", icon: Calendar },
          { id: "product", labelAr: "المبيعات حسب الصنف", labelEn: "By Product", icon: Package },
          { id: "group", labelAr: "المبيعات حسب مجموعات الأصناف", labelEn: "By Product Group", icon: Layers },
          { id: "customer", labelAr: "المبيعات حسب العملاء", labelEn: "By Customer", icon: Users },
          { id: "period", labelAr: "المبيعات خلال الفترة المحددة", labelEn: "During Period", icon: FileText },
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
          {/* Date From */}
          <div>
            <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "من تاريخ:" : "From Date:"}</label>
            <input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          {/* Date To */}
          <div>
            <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "إلى تاريخ:" : "To Date:"}</label>
            <input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          {/* Customer */}
          <div>
            <label className="block text-[var(--text-secondary)] mb-1 font-semibold">{isAr ? "العميل:" : "Customer:"}</label>
            <select
              value={selectedCustomerId}
              onChange={e => setSelectedCustomerId(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-semibold focus:outline-none focus:border-[var(--brand)]"
            >
              <option value="all">{isAr ? "-- جميع العملاء --" : "-- All Customers --"}</option>
              {customers.map(c => (
                <option key={c.id} value={c.id}>{isAr ? c.nameAr : c.nameEn}</option>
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
                placeholder={isAr ? "رقم الفاتورة أو العميل..." : "Invoice # or customer..."}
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
          reportTitleAr={`تقرير المبيعات - ${
            activeReport === "monthly" ? "المبيعات الشهرية" :
            activeReport === "product" ? "المبيعات حسب الصنف" :
            activeReport === "group" ? "المبيعات حسب مجموعات الأصناف" :
            activeReport === "customer" ? "المبيعات حسب العملاء" : "المبيعات التفصيلية خلال الفترة"
          }`}
          reportTitleEn="Sales Intelligence Report"
          dateFrom={dateFrom}
          dateTo={dateTo}
          locale={locale}
        />
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 1. Monthly Sales Report Table                                 */}
      {/* ------------------------------------------------------------- */}
      {activeReport === "monthly" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table id="sales-report-table-monthly" className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg">#</th>
                  <th className="p-3.5 font-mono">{isAr ? "الشهر" : "Month"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "عدد الفواتير" : "Invoices Count"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "المبيعات الخاضعة (قبل الضريبة)" : "Taxable Subtotal"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)]">{isAr ? "ضريبة القيمة المضافة" : "VAT Amount"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--positive)] rounded-l-lg">{isAr ? "إجمالي المبيعات (شامل الضريبة)" : "Total Sales (Gross)"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] font-mono">
                {monthlyData.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-[var(--text-secondary)] font-sans">
                      {isAr ? "لا توجد فواتير مبيعات مسجلة تطابق معايير التصفية المحددة." : "No monthly sales data found."}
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
                    <td className="p-3.5 text-center text-[var(--positive)] text-sm font-black">{formatCurrency(totalSalesRevenue, organization.currency, locale)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 2. Sales by Product Table                                     */}
      {/* ------------------------------------------------------------- */}
      {activeReport === "product" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table id="sales-report-table-product" className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg">#</th>
                  <th className="p-3.5 font-mono">{isAr ? "كود الصنف" : "SKU"}</th>
                  <th className="p-3.5">{isAr ? "اسم الصنف" : "Product Name"}</th>
                  <th className="p-3.5">{isAr ? "المجموعة" : "Group"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "الكمية المباعة" : "Qty Sold"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "عدد الفواتير" : "Invoices"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)]">{isAr ? "الضريبة" : "VAT"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--positive)] rounded-l-lg">{isAr ? "إجمالي القيمة" : "Total Sales"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] font-mono">
                {productData.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-[var(--text-secondary)] font-sans">
                      {isAr ? "لا توجد مبيعات أصناف مطابقة للتصفية." : "No product sales found."}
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
                      <td className="p-3.5 text-center text-[var(--positive)] font-black">{formatCurrency(row.totalRevenue, organization.currency, locale)}</td>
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
                    <td className="p-3.5 text-center text-[var(--positive)] text-sm font-black">{formatCurrency(productData.reduce((s, r) => s + r.totalRevenue, 0), organization.currency, locale)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 3. Sales by Product Group Table                               */}
      {/* ------------------------------------------------------------- */}
      {activeReport === "group" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table id="sales-report-table-group" className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg">#</th>
                  <th className="p-3.5">{isAr ? "اسم المجموعة / التصنيف" : "Group Name"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "عدد العمليات" : "Transactions"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "إجمالي الكميات المباعة" : "Qty Sold"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)]">{isAr ? "ضريبة القيمة المضافة" : "VAT Amount"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--positive)]">{isAr ? "إجمالي المبيعات" : "Total Sales"}</th>
                  <th className="p-3.5 text-center font-mono rounded-l-lg">{isAr ? "النسبة من المبيعات" : "% of Sales"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] font-mono">
                {groupData.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-[var(--text-secondary)] font-sans">
                      {isAr ? "لا توجد مبيعات مجموعات أصناف مطابقة." : "No category sales found."}
                    </td>
                  </tr>
                ) : (
                  groupData.map((row, idx) => {
                    const totalGroupSum = groupData.reduce((s, r) => s + r.totalRevenue, 0);
                    const pct = totalGroupSum > 0 ? ((row.totalRevenue / totalGroupSum) * 100).toFixed(1) : "0";
                    return (
                      <tr key={row.categoryId} className="hover:bg-[var(--bg-subtle)] transition-colors">
                        <td className="p-3.5 text-[var(--text-secondary)]">{idx + 1}</td>
                        <td className="p-3.5 font-sans font-bold text-[var(--text-primary)]">{row.categoryName}</td>
                        <td className="p-3.5 text-center text-[var(--text-secondary)]">{row.itemsCount}</td>
                        <td className="p-3.5 text-center font-bold text-[var(--warning)]">{row.totalQty}</td>
                        <td className="p-3.5 text-center text-[var(--brand)] font-semibold">{formatCurrency(row.totalTax, organization.currency, locale)}</td>
                        <td className="p-3.5 text-center text-[var(--positive)] font-black">{formatCurrency(row.totalRevenue, organization.currency, locale)}</td>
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
                    <td className="p-3.5 text-center text-[var(--positive)] text-sm font-black">{formatCurrency(groupData.reduce((s, r) => s + r.totalRevenue, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center">100%</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 4. Sales by Customer Table                                    */}
      {/* ------------------------------------------------------------- */}
      {activeReport === "customer" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table id="sales-report-table-customer" className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg">#</th>
                  <th className="p-3.5 font-mono">{isAr ? "كود العميل" : "Customer Code"}</th>
                  <th className="p-3.5">{isAr ? "اسم العميل" : "Customer Name"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "عدد الفواتير" : "Invoices"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "المبيعات قبل الضريبة" : "Taxable Sales"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)]">{isAr ? "الضريبة" : "VAT"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--positive)]">{isAr ? "إجمالي الفواتير" : "Total Invoices"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)] rounded-l-lg">{isAr ? "المسدد نقداً" : "Paid"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] font-mono">
                {customerData.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-[var(--text-secondary)] font-sans">
                      {isAr ? "لا توجد مبيعات عملاء مطابقة للتصفية." : "No customer sales found."}
                    </td>
                  </tr>
                ) : (
                  customerData.map((row, idx) => (
                    <tr key={row.customerId} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="p-3.5 text-[var(--text-secondary)]">{idx + 1}</td>
                      <td className="p-3.5 font-bold text-[var(--text-primary)]">{row.customerCode}</td>
                      <td className="p-3.5 font-sans font-bold text-[var(--text-primary)]">{row.customerName}</td>
                      <td className="p-3.5 text-center text-[var(--text-secondary)]">{row.invoicesCount}</td>
                      <td className="p-3.5 text-center text-[var(--text-primary)]">{formatCurrency(row.subtotal, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--brand)] font-semibold">{formatCurrency(row.taxTotal, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--positive)] font-black">{formatCurrency(row.grandTotal, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--brand)]">{formatCurrency(row.paidAmount, organization.currency, locale)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {customerData.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-bold border-t border-[var(--border)] text-[var(--text-primary)] font-mono">
                    <td colSpan={3} className="p-3.5 font-sans">{isAr ? "الإجمالي العام:" : "Grand Total:"}</td>
                    <td className="p-3.5 text-center">{customerData.reduce((s, r) => s + r.invoicesCount, 0)}</td>
                    <td className="p-3.5 text-center">{formatCurrency(customerData.reduce((s, r) => s + r.subtotal, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--brand)]">{formatCurrency(customerData.reduce((s, r) => s + r.taxTotal, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--positive)] text-sm font-black">{formatCurrency(customerData.reduce((s, r) => s + r.grandTotal, 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--brand)]">{formatCurrency(customerData.reduce((s, r) => s + r.paidAmount, 0), organization.currency, locale)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 5. Sales during selected period Table                         */}
      {/* ------------------------------------------------------------- */}
      {activeReport === "period" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table id="sales-report-table-period" className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3.5 rounded-r-lg">#</th>
                  <th className="p-3.5 font-mono">{isAr ? "رقم الفاتورة" : "Invoice #"}</th>
                  <th className="p-3.5 font-mono">{isAr ? "التاريخ" : "Date"}</th>
                  <th className="p-3.5">{isAr ? "العميل" : "Customer"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "عدد البنود" : "Items"}</th>
                  <th className="p-3.5 text-center font-mono">{isAr ? "قبل الضريبة" : "Subtotal"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--brand)]">{isAr ? "الضريبة" : "VAT"}</th>
                  <th className="p-3.5 text-center font-mono text-[var(--positive)] rounded-l-lg">{isAr ? "إجمالي الفاتورة" : "Grand Total"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] font-mono">
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-[var(--text-secondary)] font-sans">
                      {isAr ? "لا توجد فواتير مبيعات مسجلة خلال الفترة المحددة." : "No sales invoices during selected period."}
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv, idx) => (
                    <tr key={inv.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="p-3.5 text-[var(--text-secondary)]">{idx + 1}</td>
                      <td className="p-3.5 font-bold text-[var(--text-primary)]">
                        <Link href={`/sales`} className="hover:text-[var(--positive)] transition-colors">
                          {inv.invoiceNumber}
                        </Link>
                      </td>
                      <td className="p-3.5 text-[var(--text-secondary)]">{formatDate(inv.date, locale)}</td>
                      <td className="p-3.5 font-sans font-medium text-[var(--text-primary)]">{inv.customerName}</td>
                      <td className="p-3.5 text-center text-[var(--text-secondary)]">{inv.items?.length || 0}</td>
                      <td className="p-3.5 text-center text-[var(--text-primary)]">{formatCurrency(inv.subtotal, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--brand)] font-semibold">{formatCurrency(inv.taxTotal, organization.currency, locale)}</td>
                      <td className="p-3.5 text-center text-[var(--positive)] font-black">{formatCurrency(inv.grandTotal, organization.currency, locale)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredInvoices.length > 0 && (
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-bold border-t border-[var(--border)] text-[var(--text-primary)] font-mono">
                    <td colSpan={4} className="p-3.5 font-sans">{isAr ? "الإجمالي العام للفترة:" : "Period Total:"}</td>
                    <td className="p-3.5 text-center">{filteredInvoices.reduce((s, inv) => s + (inv.items?.length || 0), 0)}</td>
                    <td className="p-3.5 text-center">{formatCurrency(filteredInvoices.reduce((s, inv) => s + Number(inv.subtotal), 0), organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--brand)]">{formatCurrency(totalSalesTax, organization.currency, locale)}</td>
                    <td className="p-3.5 text-center text-[var(--positive)] text-sm font-black">{formatCurrency(totalSalesRevenue, organization.currency, locale)}</td>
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
