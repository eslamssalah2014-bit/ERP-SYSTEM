"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useERP } from "@/context/erp-context";
import { formatCurrency } from "@/lib/utils";
import TableSkeleton from "@/components/ui/TableSkeleton";
import {
  FileXls as FileSpreadsheet,
  DownloadSimple as Download,
  Printer,
  MagnifyingGlass as Search,
  Tag,
  Funnel as Filter,
  Users,
  TrendUp as TrendingUp,
  ArrowUpRight,
  ArrowDownLeft,
  FileText,
  ArrowRight,
} from "@phosphor-icons/react";

export default function CustomerBalancesReportPage() {
  const {
    customers, customerCategories, getCustomerBalancesReport,
    organization, locale, isLoadingData
  } = useERP();

  const isAr = locale === "ar";
  const [fromDate, setFromDate] = useState("2026-01-01");
  const [toDate, setToDate] = useState(new Date().toISOString().split("T")[0]);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const reportData = useMemo(() => {
    return getCustomerBalancesReport(fromDate, toDate, selectedCategory);
  }, [getCustomerBalancesReport, fromDate, toDate, selectedCategory]);

  const filteredData = useMemo(() => {
    if (!searchQuery) return reportData;
    const q = searchQuery.toLowerCase();
    return reportData.filter(r =>
      r.customerName.toLowerCase().includes(q) ||
      (r.categoryName || "").toLowerCase().includes(q)
    );
  }, [reportData, searchQuery]);

  const totalOpening = useMemo(() => filteredData.reduce((s, r) => s + r.openingBalance, 0), [filteredData]);
  const totalDebit = useMemo(() => filteredData.reduce((s, r) => s + r.debitMovements, 0), [filteredData]);
  const totalCredit = useMemo(() => filteredData.reduce((s, r) => s + r.creditMovements, 0), [filteredData]);
  const totalCurrent = useMemo(() => filteredData.reduce((s, r) => s + r.currentBalance, 0), [filteredData]);

  const handlePrint = () => {
    window.print();
  };

  const handleExportCSV = () => {
    let csv = "\uFEFF";
    csv += `${isAr ? "تقرير أرصدة وحركات العملاء" : "Customer Balances Report"}\n`;
    csv += `${isAr ? "الفترة من" : "Period From"}: ${fromDate} ${isAr ? "إلى" : "To"}: ${toDate}\n\n`;
    csv += `${isAr ? "اسم العميل,التصنيف,رصيد أول المدة,حركات مدينة (+),حركات دائنة (-),الرصيد الحالي\n" : "Customer Name,Category,Opening Balance,Debit (+),Credit (-),Current Balance\n"}`;

    filteredData.forEach(r => {
      csv += `"${r.customerName}","${r.categoryName || "-"}","${r.openingBalance}","${r.debitMovements}","${r.creditMovements}","${r.currentBalance}"\n`;
    });

    csv += `\n"${isAr ? "الإجمالي العام" : "Grand Total"}","","${totalOpening}","${totalDebit}","${totalCredit}","${totalCurrent}"\n`;

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Customer_Balances_${fromDate}_${toDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={7} summaryCards={4} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Header - Hidden on Print */}
      <div className="print:hidden space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <a href="/customers" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors flex items-center gap-1 text-xs">
                <Users className="w-3.5 h-3.5" />
                <span>{isAr ? "دليل العملاء" : "Customers"}</span>
              </a>
              <span className="text-[var(--text-secondary)]">/</span>
              <span className="text-[var(--brand)] font-bold text-xs">{isAr ? "تقرير الأرصدة" : "Balances Report"}</span>
            </div>
            <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
              <FileSpreadsheet className="w-6 h-6 text-[var(--brand)]" />
              <span>{isAr ? "تقرير أرصدة ومسحوبات وسدادات العملاء" : "Customer Balances & Movements Report"}</span>
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {isAr ? "كشف تجميعي شامل لأرصدة أول المدة، إجمالي المبيعات، سندات القبض، وصافي الرصيد المستحق لكل عميل" : "Aggregated balances report with opening, debit sales, credit receipts and closing balances"}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCSV}
              className="flex items-center gap-2 px-3.5 py-2.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-all cursor-pointer"
            >
              <Download className="w-4 h-4 text-[var(--brand)]" />
              <span>{isAr ? "تصدير Excel / CSV" : "Export CSV"}</span>
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-2 px-4 py-2.5 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{isAr ? "طباعة التقرير" : "Print Report"}</span>
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <div>
            <label className="block text-[var(--text-secondary)] text-xs font-semibold mb-1">{isAr ? "تصنيف العميل" : "Category"}</label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-xs text-[var(--text-primary)] font-bold focus:outline-none focus:border-[var(--brand)]"
            >
              <option value="all">{isAr ? "جميع التصنيفات" : "All Categories"}</option>
              {customerCategories.map(cat => (
                <option key={cat.id} value={cat.id}>{cat.nameAr}</option>
              ))}
            </select>
          </div>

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
            <label className="block text-[var(--text-secondary)] text-xs font-semibold mb-1">{isAr ? "بحث بالاسم" : "Search Name"}</label>
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--text-secondary)] absolute right-3 top-2.5" />
              <input
                type="text"
                placeholder={isAr ? "اسم العميل..." : "Customer name..."}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] pr-9 pl-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Printable Report Document */}
      <div className="bg-[var(--bg-surface)] print:bg-[var(--bg-surface)] border border-[var(--border)] print:border-none rounded-[var(--radius-md)] p-6 print:p-0 text-xs print:text-[var(--text-primary)] space-y-6">
        {/* Letterhead */}
        <div className="flex justify-between items-start border-b border-[var(--border)] print:border-[var(--border-strong)] pb-4">
          <div>
            <h2 className="text-xl font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{organization.nameAr}</h2>
            <p className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] text-xs">{organization.nameEn}</p>
          </div>
          <div className="text-left print:text-left">
            <span className="px-3 py-1 bg-[var(--brand-subtle)] text-[var(--brand)] print:text-[var(--brand)] font-bold rounded-lg text-xs">
              {isAr ? "تقرير أرصدة ومسحوبات العملاء" : "Customer Balances Summary"}
            </span>
            <p className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] mt-1 font-mono">{fromDate} ➔ {toDate}</p>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border)]">
            <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[11px] mb-1">{isAr ? "إجمالي أرصدة أول المدة" : "Total Opening"}</span>
            <span className="text-base font-black font-mono text-[var(--text-primary)] print:text-[var(--text-primary)]">
              {formatCurrency(totalOpening, organization.currency, locale)}
            </span>
          </div>
          <div className="p-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border)]">
            <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[11px] mb-1">{isAr ? "إجمالي المسحوبات (مدين +)" : "Total Debits"}</span>
            <span className="text-base font-black font-mono text-[var(--negative)] print:text-[var(--negative)]">
              +{formatCurrency(totalDebit, organization.currency, locale)}
            </span>
          </div>
          <div className="p-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border)]">
            <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[11px] mb-1">{isAr ? "إجمالي السدادات (دائن -)" : "Total Credits"}</span>
            <span className="text-base font-black font-mono text-[var(--positive)] print:text-[var(--positive)]">
              -{formatCurrency(totalCredit, organization.currency, locale)}
            </span>
          </div>
          <div className="p-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border)]">
            <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[11px] mb-1">{isAr ? "إجمالي صافي المديونيات" : "Net Receivables"}</span>
            <span className="text-base font-black font-mono text-[var(--warning)] print:text-[var(--warning)]">
              {formatCurrency(totalCurrent, organization.currency, locale)}
            </span>
          </div>
        </div>

        {/* Report Table */}
        <div className="border border-[var(--border)] print:border-[var(--border-strong)] rounded-[var(--radius-md)] overflow-hidden">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] text-[var(--text-primary)] print:text-[var(--text-primary)] font-bold border-b border-[var(--border-strong)] print:border-[var(--border-strong)]">
                <th className="p-3">#</th>
                <th className="p-3">{isAr ? "اسم العميل" : "Customer"}</th>
                <th className="p-3">{isAr ? "التصنيف" : "Category"}</th>
                <th className="p-3 text-center font-mono">{isAr ? "رصيد أول المدة" : "Opening"}</th>
                <th className="p-3 text-center font-mono">{isAr ? "حركات مدينة (مبيعات +)" : "Debit (+)"}</th>
                <th className="p-3 text-center font-mono">{isAr ? "حركات دائنة (سداد -)" : "Credit (-)"}</th>
                <th className="p-3 text-left font-mono font-bold">{isAr ? "الرصيد القائم (مدين)" : "Current Balance"}</th>
                <th className="p-3 text-center print:hidden">{isAr ? "كشف الحساب" : "Statement"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] print:divide-[var(--border)]">
              {filteredData.map((r, idx) => (
                <tr key={r.customerId} className="hover:bg-[var(--bg-subtle)] print:hover:bg-transparent">
                  <td className="p-3 text-[var(--text-secondary)] font-mono">{idx + 1}</td>
                  <td className="p-3 font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{r.customerName}</td>
                  <td className="p-3 text-[var(--text-secondary)] print:text-[var(--text-secondary)]">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[var(--bg-subtle)] text-[var(--text-primary)] print:text-[var(--text-primary)]">
                      {r.categoryName || (isAr ? "عام" : "General")}
                    </span>
                  </td>
                  <td className="p-3 text-center font-mono text-[var(--text-primary)] print:text-[var(--text-primary)]">
                    {formatCurrency(r.openingBalance, organization.currency, locale)}
                  </td>
                  <td className="p-3 text-center font-mono font-bold text-[var(--negative)] print:text-[var(--negative)]">
                    {r.debitMovements > 0 ? formatCurrency(r.debitMovements, organization.currency, locale) : "-"}
                  </td>
                  <td className="p-3 text-center font-mono font-bold text-[var(--positive)] print:text-[var(--positive)]">
                    {r.creditMovements > 0 ? formatCurrency(r.creditMovements, organization.currency, locale) : "-"}
                  </td>
                  <td className="p-3 text-left font-mono font-black text-[var(--warning)] print:text-[var(--warning)]">
                    {formatCurrency(r.currentBalance, organization.currency, locale)}
                  </td>
                  <td className="p-3 text-center print:hidden">
                    <Link
                      href={`/customers/statement?id=${r.customerId}`}
                      className="px-2.5 py-1 bg-[var(--bg-subtle)] hover:bg-[var(--brand-hover)] text-[var(--text-primary)] hover:text-[var(--text-primary)] rounded-lg transition-colors inline-flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                    >
                      <FileText className="w-3 h-3" />
                      <span>{isAr ? "كشف" : "View"}</span>
                    </Link>
                  </td>
                </tr>
              ))}
              {filteredData.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-[var(--text-secondary)] print:text-[var(--text-secondary)]">
                    {isAr ? "لا توجد بيانات مطابقة لمعايير البحث" : "No data matching filters"}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="bg-[var(--bg-subtle)] font-black text-[var(--text-primary)] print:bg-[var(--bg-subtle)] print:text-[var(--text-primary)] border-t-2 border-[var(--border-strong)] print:border-[var(--border-strong)]">
                <td colSpan={3} className="p-3 text-right">{isAr ? "الإجمالي العام لجميع العملاء:" : "Grand Total:"}</td>
                <td className="p-3 text-center font-mono">{formatCurrency(totalOpening, organization.currency, locale)}</td>
                <td className="p-3 text-center font-mono text-[var(--negative)] print:text-[var(--negative)]">{formatCurrency(totalDebit, organization.currency, locale)}</td>
                <td className="p-3 text-center font-mono text-[var(--positive)] print:text-[var(--positive)]">{formatCurrency(totalCredit, organization.currency, locale)}</td>
                <td className="p-3 text-left font-mono text-[var(--warning)] print:text-[var(--warning)]">{formatCurrency(totalCurrent, organization.currency, locale)}</td>
                <td className="print:hidden"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
