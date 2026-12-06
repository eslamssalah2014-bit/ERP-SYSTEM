"use client";

import React, { useState, useMemo } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import TableSkeleton from "@/components/ui/TableSkeleton";
import {
  FileXls as FileSpreadsheet,
  MagnifyingGlass as Search,
  Printer,
  DownloadSimple as Download,
  ArrowRight,
  Funnel as Filter,
  CurrencyDollar as DollarSign,
  ArrowUpRight,
  ArrowDownLeft,
  Buildings as Building2,
  Truck,
  FileText,
} from "@phosphor-icons/react";

export default function SupplierBalancesReportPage() {
  const { suppliers, getSupplierBalancesReport, organization, locale, isLoadingData } = useERP();
  const isAr = locale === "ar";

  const [fromDate, setFromDate] = useState<string>(
    new Date(new Date().getFullYear(), 0, 1).toISOString().split("T")[0]
  );
  const [toDate, setToDate] = useState<string>(
    new Date().toISOString().split("T")[0]
  );
  const [searchQuery, setSearchQuery] = useState("");

  const reportData = useMemo(() => {
    return getSupplierBalancesReport(fromDate, toDate);
  }, [fromDate, toDate, getSupplierBalancesReport]);

  const filteredRows = useMemo(() => {
    if (!searchQuery) return reportData;
    const q = searchQuery.toLowerCase();
    return reportData.filter(r =>
      (r.supplierName || "").toLowerCase().includes(q) ||
      (r.supplierCode || "").toLowerCase().includes(q)
    );
  }, [reportData, searchQuery]);

  const totalOpening = useMemo(() => filteredRows.reduce((s, r) => s + (r.openingBalance || 0), 0), [filteredRows]);
  const totalCredits = useMemo(() => filteredRows.reduce((s, r) => s + (r.creditMovements || 0), 0), [filteredRows]);
  const totalDebits = useMemo(() => filteredRows.reduce((s, r) => s + (r.debitMovements || 0), 0), [filteredRows]);
  const totalClosing = useMemo(() => filteredRows.reduce((s, r) => s + (r.currentBalance || 0), 0), [filteredRows]);

  const handlePrint = () => {
    window.print();
  };

  const handleExportCSV = () => {
    const headers = isAr
      ? ["كود المورد", "اسم المورد", "رصيد أول المدة", "حركات دائنة (مشتريات)", "حركات مدينة (سدادات/مرتجع)", "الرصيد المستحق (دائن)"]
      : ["Supplier Code", "Supplier Name", "Opening Balance", "Credit Movements", "Debit Movements", "Closing Balance"];

    const rows = filteredRows.map(r => [
      r.supplierCode,
      `"${r.supplierName.replace(/"/g, '""')}"`,
      r.openingBalance,
      r.creditMovements,
      r.debitMovements,
      r.currentBalance
    ]);

    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" +
      [headers.join(","), ...rows.map(e => e.join(","))].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `تقرير_ارصدة_الموردين_${fromDate}_${toDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={6} summaryCards={4} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Header - Screen only */}
      <div className="print:hidden flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <a href="/suppliers" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors flex items-center gap-1 text-xs">
              <Truck className="w-3.5 h-3.5" />
              <span>{isAr ? "دليل الموردين" : "Suppliers Directory"}</span>
            </a>
            <span className="text-[var(--text-secondary)]">/</span>
            <span className="text-[var(--positive)] font-bold text-xs">{isAr ? "تقرير أرصدة الموردين" : "Balances Report"}</span>
          </div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <FileSpreadsheet className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "تقرير أرصدة الموردين وحسابات الدائنين" : "Supplier Balances & Payables Report"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr ? "ميزان مراجعة تفصيلي ومجمع لجميع الموردين يوضح الأرصدة الافتتاحية والحركات الجارية وصافي المستحقات" : "Comprehensive accounts payable balance sheet and vendor movement summary"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-[var(--positive)]" />
            <span>{isAr ? "تصدير كملف Excel / CSV" : "Export CSV"}</span>
          </button>

          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-4 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? "طباعة التقرير" : "Print Report"}</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar - Screen only */}
      <div className="print:hidden bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
        <div>
          <label className="block text-[var(--text-secondary)] text-xs font-semibold mb-1">{isAr ? "من تاريخ" : "From Date"}</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>

        <div>
          <label className="block text-[var(--text-secondary)] text-xs font-semibold mb-1">{isAr ? "إلى تاريخ" : "To Date"}</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>

        <div>
          <label className="block text-[var(--text-secondary)] text-xs font-semibold mb-1">{isAr ? "بحث بالمورد أو الكود" : "Search Supplier"}</label>
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute right-3 top-2.5" />
            <input
              type="text"
              placeholder={isAr ? "بحث..." : "Search..."}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] pr-9 pl-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>
        </div>
      </div>

      {/* Report Document Content */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 print:bg-[var(--bg-surface)] print:text-[var(--text-primary)] print:p-0 print:border-0 print:rounded-none space-y-6">
        {/* Letterhead */}
        <div className="flex justify-between items-start border-b border-[var(--border)] pb-6 print:border-[var(--border-strong)]">
          <div>
            <h2 className="text-xl font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{organization.nameAr}</h2>
            <p className="text-xs text-[var(--text-secondary)] print:text-[var(--text-secondary)] mt-1">{organization.nameEn}</p>
            <p className="text-xs text-[var(--text-secondary)] print:text-[var(--text-secondary)]">
              {isAr ? "الرقم الضريبي للمنشأة: " : "Tax ID: "}
              <span className="font-mono">{organization.taxNumber}</span>
            </p>
          </div>

          <div className="text-left rtl:text-left space-y-1">
            <span className="inline-block px-3 py-1 bg-[var(--positive-subtle)] text-[var(--positive)] print:text-[var(--text-primary)] print:border print:border-[var(--border-strong)] rounded-lg text-xs font-bold">
              {isAr ? "تقرير أرصدة الموردين الشامل" : "SUPPLIER BALANCES REPORT"}
            </span>
            <p className="text-xs text-[var(--text-secondary)] print:text-[var(--text-secondary)]">
              {isAr ? "تاريخ التقرير: " : "Report Date: "}
              <span className="font-mono">{formatDate(new Date().toISOString(), locale)}</span>
            </p>
            <p className="text-xs text-[var(--text-secondary)] print:text-[var(--text-secondary)]">
              {isAr ? "الفترة من: " : "Period: "}
              <span className="font-mono">{fromDate}</span> {isAr ? "إلى: " : "to "} <span className="font-mono">{toDate}</span>
            </p>
          </div>
        </div>

        {/* KPI Aggregate Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border-strong)]">
            <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] text-xs block mb-1">{isAr ? "إجمالي الأرصدة الافتتاحية" : "Total Opening Balances"}</span>
            <span className="text-base font-black font-mono text-[var(--text-primary)] print:text-[var(--text-primary)]">
              {formatCurrency(totalOpening, organization.currency, locale)}
            </span>
          </div>

          <div className="p-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border-strong)]">
            <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] text-xs block mb-1">{isAr ? "إجمالي الحركات الدائنة (+ مشتريات)" : "Total Credits (Purchases)"}</span>
            <span className="text-base font-black font-mono text-[var(--brand)] print:text-[var(--text-primary)]">
              {formatCurrency(totalCredits, organization.currency, locale)}
            </span>
          </div>

          <div className="p-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border-strong)]">
            <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] text-xs block mb-1">{isAr ? "إجمالي الحركات المدينة (- سداد/مرتجع)" : "Total Debits (Payments)"}</span>
            <span className="text-base font-black font-mono text-[var(--positive)] print:text-[var(--text-primary)]">
              {formatCurrency(totalDebits, organization.currency, locale)}
            </span>
          </div>

          <div className="p-4 bg-[var(--positive-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border-strong)] print:border-[var(--border-strong)]">
            <span className="text-[var(--positive)] print:text-[var(--text-primary)] text-xs font-bold block mb-1">{isAr ? "صافي الديون المستحقة للموردين" : "Net Outstanding Payables"}</span>
            <span className="text-lg font-black font-mono text-[var(--positive)] print:text-[var(--text-primary)]">
              {formatCurrency(totalClosing, organization.currency, locale)}
            </span>
          </div>
        </div>

        {/* Report Table */}
        <div className="overflow-x-auto border border-[var(--border)] print:border-[var(--border-strong)] rounded-[var(--radius-md)]">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-primary)] print:bg-[var(--bg-subtle)] print:text-[var(--text-primary)] font-bold border-b border-[var(--border-strong)] print:border-[var(--border-strong)]">
                <th className="p-3">#</th>
                <th className="p-3">{isAr ? "كود المورد" : "Supplier Code"}</th>
                <th className="p-3">{isAr ? "اسم المورد" : "Supplier Name"}</th>
                <th className="p-3 text-center font-mono">{isAr ? "رصيد أول المدة" : "Opening Balance"}</th>
                <th className="p-3 text-center font-mono">{isAr ? "حركات دائنة (+)" : "Credits"}</th>
                <th className="p-3 text-center font-mono">{isAr ? "حركات مدينة (-)" : "Debits"}</th>
                <th className="p-3 text-left font-mono">{isAr ? "الرصيد القائم (دائن)" : "Current Due"}</th>
                <th className="p-3 text-center print:hidden">{isAr ? "كشف الحساب" : "Statement"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] print:divide-[var(--border)]">
              {filteredRows.map((row, idx) => (
                <tr key={row.supplierId} className="hover:bg-[var(--bg-subtle)] print:hover:bg-transparent">
                  <td className="p-3 text-[var(--text-secondary)] font-mono">{idx + 1}</td>
                  <td className="p-3 font-mono font-bold text-[var(--brand)] print:text-[var(--text-primary)]">{row.supplierCode}</td>
                  <td className="p-3 font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{row.supplierName}</td>
                  <td className="p-3 text-center font-mono text-[var(--text-primary)] print:text-[var(--text-primary)]">
                    {formatCurrency(row.openingBalance, organization.currency, locale)}
                  </td>
                  <td className="p-3 text-center font-mono text-[var(--brand)] print:text-[var(--text-primary)]">
                    {formatCurrency(row.creditMovements, organization.currency, locale)}
                  </td>
                  <td className="p-3 text-center font-mono text-[var(--positive)] print:text-[var(--text-primary)]">
                    {formatCurrency(row.debitMovements, organization.currency, locale)}
                  </td>
                  <td className="p-3 text-left font-mono font-black text-[var(--negative)] print:text-[var(--text-primary)]">
                    {formatCurrency(row.currentBalance, organization.currency, locale)}
                  </td>
                  <td className="p-3 text-center print:hidden">
                    <a
                      href={`/suppliers/statement?id=${row.supplierId}`}
                      className="px-2.5 py-1 bg-[var(--bg-subtle)] hover:bg-[var(--brand-hover)] hover:text-[var(--text-primary)] text-[var(--brand)] font-bold rounded-lg transition-colors inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FileText className="w-3 h-3" />
                      <span>{isAr ? "كشف" : "Statement"}</span>
                    </a>
                  </td>
                </tr>
              ))}
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-[var(--text-secondary)] print:text-[var(--text-secondary)] font-bold">
                    {isAr ? "لا توجد سجلات موردين مطابقة" : "No suppliers match the filter"}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] font-black border-t-2 border-[var(--border-strong)] print:border-[var(--border-strong)] text-[var(--text-primary)] print:text-[var(--text-primary)]">
                <td colSpan={3} className="p-3 text-left">{isAr ? "المجموع الكلي:" : "Total Summary:"}</td>
                <td className="p-3 text-center font-mono">{formatCurrency(totalOpening, organization.currency, locale)}</td>
                <td className="p-3 text-center font-mono text-[var(--brand)] print:text-[var(--text-primary)]">{formatCurrency(totalCredits, organization.currency, locale)}</td>
                <td className="p-3 text-center font-mono text-[var(--positive)] print:text-[var(--text-primary)]">{formatCurrency(totalDebits, organization.currency, locale)}</td>
                <td className="p-3 text-left font-mono text-[var(--negative)] print:text-[var(--text-primary)]">{formatCurrency(totalClosing, organization.currency, locale)}</td>
                <td className="print:hidden"></td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Signature block for print */}
        <div className="pt-8 border-t border-[var(--border)] print:border-[var(--border-strong)] flex justify-between items-center text-xs text-[var(--text-secondary)] print:text-[var(--text-secondary)]">
          <div>
            <p className="font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{isAr ? "إعداد المحاسب المسؤول:" : "Prepared By:"}</p>
            <p className="mt-6">_______________________</p>
          </div>
          <div>
            <p className="font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{isAr ? "مراجعة رئيس الحسابات:" : "Reviewed By:"}</p>
            <p className="mt-6">_______________________</p>
          </div>
          <div>
            <p className="font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{isAr ? "اعتماد المدير المالي:" : "Approved By CFO:"}</p>
            <p className="mt-6">_______________________</p>
          </div>
        </div>
      </div>
    </div>
  );
}
