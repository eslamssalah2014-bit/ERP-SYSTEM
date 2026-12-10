"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { DateRangePicker } from "@/components/ui/primitives";
import {
  FileText,
  MagnifyingGlass as Search,
  Printer,
  DownloadSimple as Download,
  ArrowRight,
  Buildings as Building2,
  CalendarBlank as Calendar,
  Funnel as Filter,
  User,
  CurrencyDollar as DollarSign,
  ArrowUpRight,
  ArrowDownLeft,
  Truck,
} from "@phosphor-icons/react";

function formatSupplierTxType(type: string, isAr: boolean): string {
  switch (type) {
    case "invoice":
      return isAr ? "فاتورة شراء" : "Purchase Invoice";
    case "payment":
      return isAr ? "سند صرف" : "Cash Payment";
    case "return":
      return isAr ? "مرتجع مشتريات" : "Purchase Return";
    case "check_payment":
    case "check":
      return isAr ? "شيك صادر" : "Outgoing Check";
    case "opening":
      return isAr ? "رصيد افتتاحي" : "Opening Balance";
    default:
      return type || "—";
  }
}

export default function SupplierStatementPage() {
  const { suppliers, getSupplierStatement, organization, locale, fiscalPeriod, isLoadingData } = useERP();
  const isAr = locale === "ar";
  const fiscalYearNum = Number(fiscalPeriod) || new Date().getFullYear();

  // Selected Supplier & Dates
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>("");
  const [fromDate, setFromDate] = useState<string>(`${fiscalYearNum}-01-01`);
  const [toDate, setToDate] = useState<string>(
    new Date().toISOString().split("T")[0]
  );

  useEffect(() => {
    setFromDate(`${fiscalYearNum}-01-01`);
  }, [fiscalYearNum]);

  // Auto select from URL search params if present
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const suppId = params.get("id");
      if (suppId && suppliers.some(s => s.id === suppId)) {
        setSelectedSupplierId(suppId);
      } else if (suppliers.length > 0 && !selectedSupplierId) {
        setSelectedSupplierId(suppliers[0].id);
      }
    }
  }, [suppliers]);

  const selectedSupplier = useMemo(() => {
    return suppliers.find(s => s.id === selectedSupplierId) || suppliers[0];
  }, [suppliers, selectedSupplierId]);

  const statement = useMemo(() => {
    if (!selectedSupplier) {
      return {
        partnerId: "",
        partnerName: "",
        openingBalance: 0,
        transactions: [],
        totalDebit: 0,
        totalCredit: 0,
        closingBalance: 0,
      };
    }
    return getSupplierStatement(selectedSupplier.id, fromDate, toDate);
  }, [selectedSupplier, fromDate, toDate, getSupplierStatement]);

  const handlePrint = () => {
    window.print();
  };

  const handleExportCSV = () => {
    if (!selectedSupplier || statement.transactions.length === 0) return;

    const headers = isAr
      ? ["التاريخ", "رقم المستند", "نوع الحركة", "البيان", "مدين (دفعات/مرتجع)", "دائن (مشتريات)", "الرصيد التراكمي (دائن)"]
      : ["Date", "Doc No", "Type", "Description", "Debit (Payments/Returns)", "Credit (Purchases)", "Running Balance"];

    const rows = statement.transactions.map(tx => [
      tx.date,
      tx.referenceNumber,
      formatSupplierTxType(tx.type, isAr),
      `"${tx.description.replace(/"/g, '""')}"`,
      tx.debit,
      tx.credit,
      tx.balance
    ]);

    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" +
      [headers.join(","), ...rows.map(e => e.join(","))].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `كشف_حساب_مورد_${selectedSupplier?.nameAr || "مورد"}_${fromDate}_${toDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={7} summaryCards={4} isAr={isAr} />;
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
            <span className="text-[var(--brand)] font-bold text-xs">{isAr ? "كشف الحساب التفصيلي" : "Account Statement"}</span>
          </div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <FileText className="w-6 h-6 text-[var(--brand)]" />
            <span>{isAr ? "كشف حساب مورد تفصيلي (أستاذ المساعد)" : "Supplier Detailed Account Statement"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr ? "عرض الحركات المالية للمورد من فواتير مشتريات وسندات صرف ومرتجعات مشتريات والرصيد التراكمي" : "Comprehensive chronological vendor ledger and balances"}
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
            <span>{isAr ? "طباعة كشف الحساب" : "Print Statement"}</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar - Screen only */}
      <div className="print:hidden bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
        <div className="sm:col-span-2">
          <label className="block text-[var(--text-secondary)] text-xs font-semibold mb-1">{isAr ? "المورد المستهدف *" : "Select Supplier *"}</label>
          <select
            value={selectedSupplierId}
            onChange={(e) => setSelectedSupplierId(e.target.value)}
            className="w-full h-8.5 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-bold"
          >
            {suppliers.map(s => (
              <option key={s.id} value={s.id}>
                {s.nameAr} ({s.code}) - {isAr ? "الرصيد المستحق: " : "Balance: "} {formatCurrency(s.currentBalance, organization.currency, locale)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[var(--text-secondary)] text-xs font-semibold mb-1">{isAr ? "الفترة الزمنية" : "Date Range"}</label>
          <DateRangePicker
            from={fromDate}
            to={toDate}
            onChange={({ from, to }) => {
              setFromDate(from);
              setToDate(to);
            }}
            isAr={isAr}
            className="w-full"
          />
        </div>
      </div>

      {/* Printable Statement Document */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 print:bg-[var(--bg-surface)] print:text-[var(--text-primary)] print:p-0 print:border-0 print:rounded-none space-y-6">
        {/* Document Letterhead */}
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
            <span className="inline-block px-3 py-1 bg-[var(--brand-subtle)] text-[var(--brand)] print:text-[var(--text-primary)] print:border print:border-[var(--border-strong)] rounded-lg text-xs font-bold font-mono">
              {isAr ? "كشف حساب مورد معتمد" : "SUPPLIER STATEMENT"}
            </span>
            <p className="text-xs text-[var(--text-secondary)] print:text-[var(--text-secondary)]">
              {isAr ? "تاريخ الإصدار: " : "Issued At: "}
              <span className="font-mono">{formatDate(new Date().toISOString(), locale)}</span>
            </p>
            <p className="text-xs text-[var(--text-secondary)] print:text-[var(--text-secondary)]">
              {isAr ? "الفترة من: " : "Period: "}
              <span className="font-mono">{fromDate}</span> {isAr ? "إلى: " : "to "} <span className="font-mono">{toDate}</span>
            </p>
          </div>
        </div>

        {/* Supplier Profile Information Card */}
        {selectedSupplier && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border)] text-xs">
            <div>
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block">{isAr ? "اسم المورد:" : "Supplier Name:"}</span>
              <span className="font-bold text-[var(--text-primary)] print:text-[var(--text-primary)] text-sm">{selectedSupplier.nameAr}</span>
              <span className="block text-[10px] text-[var(--text-secondary)] print:text-[var(--text-secondary)]">{selectedSupplier.nameEn}</span>
            </div>
            <div>
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block">{isAr ? "كود المورد:" : "Supplier Code:"}</span>
              <span className="font-mono font-bold text-[var(--brand)] print:text-[var(--text-primary)]">{selectedSupplier.code}</span>
            </div>
            <div>
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block">{isAr ? "الرقم الضريبي:" : "Tax ID:"}</span>
              <span className="font-mono text-[var(--text-primary)] print:text-[var(--text-primary)]">{selectedSupplier.taxNumber || "—"}</span>
            </div>
            <div>
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block">{isAr ? "رقم الهاتف / التواصل:" : "Phone:"}</span>
              <span className="font-mono text-[var(--text-primary)] print:text-[var(--text-primary)]">{selectedSupplier.mobile || "—"}</span>
            </div>
          </div>
        )}

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border-strong)]">
            <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] text-[11px] block mb-1">{isAr ? "الرصيد الافتتاحي (دائن)" : "Opening Balance"}</span>
            <span className="text-sm font-black font-mono text-[var(--text-primary)] print:text-[var(--text-primary)]">
              {formatCurrency(statement.openingBalance, organization.currency, locale)}
            </span>
          </div>

          <div className="p-3.5 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border-strong)]">
            <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] text-[11px] block mb-1">{isAr ? "+ إجمالي المشتريات (دائن)" : "+ Purchases (Credit)"}</span>
            <span className="text-sm font-black font-mono text-[var(--brand)] print:text-[var(--text-primary)]">
              {formatCurrency(statement.totalCredit, organization.currency, locale)}
            </span>
          </div>

          <div className="p-3.5 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border-strong)]">
            <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] text-[11px] block mb-1">{isAr ? "- إجمالي السداد والمرتجعات (مدين)" : "- Payments & Returns (Debit)"}</span>
            <span className="text-sm font-black font-mono text-[var(--positive)] print:text-[var(--text-primary)]">
              {formatCurrency(statement.totalDebit, organization.currency, locale)}
            </span>
          </div>

          <div className="p-3.5 bg-[var(--brand-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border-strong)] print:border-[var(--border-strong)]">
            <span className="text-[var(--brand)] print:text-[var(--text-primary)] text-[11px] font-bold block mb-1">{isAr ? "الرصيد المستحق النهائي للمورد" : "Closing Due Balance"}</span>
            <span
              className={`text-base font-black font-mono print:text-[var(--text-primary)] ${
                Math.abs(statement.closingBalance) <= 0.005 ? "text-[var(--text-muted)]" : "text-[var(--text-primary)]"
              }`}
            >
              {formatCurrency(statement.closingBalance, organization.currency, locale)}
            </span>
          </div>
        </div>

        {/* Chronological Statement Ledger Table */}
        <div className="overflow-x-auto border border-[var(--border)] print:border-[var(--border-strong)] rounded-[var(--radius-md)]">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-primary)] print:bg-[var(--bg-subtle)] print:text-[var(--text-primary)] font-bold border-b border-[var(--border-strong)] print:border-[var(--border-strong)]">
                <th className="p-3">{isAr ? "التاريخ" : "Date"}</th>
                <th className="p-3">{isAr ? "رقم المرجع" : "Ref No"}</th>
                <th className="p-3">{isAr ? "نوع الحركة" : "Doc Type"}</th>
                <th className="p-3">{isAr ? "البيان / الشرح" : "Description"}</th>
                <th className="p-3 text-center font-mono">{isAr ? "مدين (سداد/مرتجع)" : "Debit"}</th>
                <th className="p-3 text-center font-mono">{isAr ? "دائن (شراء/استحقاق)" : "Credit"}</th>
                <th className="p-3 text-left font-mono">{isAr ? "الرصيد التراكمي (دائن)" : "Running Balance"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] print:divide-[var(--border)]">
              {statement.transactions.map((tx, idx) => (
                <tr key={idx} className="hover:bg-[var(--bg-subtle)] print:hover:bg-transparent">
                  <td className="p-3 font-mono text-[var(--text-secondary)] print:text-[var(--text-secondary)]">{tx.date}</td>
                  <td className="p-3 font-mono font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{tx.referenceNumber}</td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] text-[var(--text-primary)] print:text-[var(--text-primary)] border border-[var(--border-strong)] print:border-[var(--border-strong)]">
                      {formatSupplierTxType(tx.type, isAr)}
                    </span>
                  </td>
                  <td className="p-3 text-[var(--text-primary)] print:text-[var(--text-primary)] font-medium">{tx.description}</td>
                  <td className="p-3 text-center font-mono font-bold text-[var(--positive)] print:text-[var(--text-primary)]">
                    {tx.debit > 0 ? formatCurrency(tx.debit, organization.currency, locale) : "-"}
                  </td>
                  <td className="p-3 text-center font-mono font-bold text-[var(--brand)] print:text-[var(--text-primary)]">
                    {tx.credit > 0 ? formatCurrency(tx.credit, organization.currency, locale) : "-"}
                  </td>
                  <td className="p-3 text-left font-mono font-black text-[var(--negative)] print:text-[var(--text-primary)]">
                    {formatCurrency(tx.balance, organization.currency, locale)}
                  </td>
                </tr>
              ))}
              {statement.transactions.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-[var(--text-secondary)] print:text-[var(--text-secondary)] font-bold">
                    {isAr ? "لا توجد حركات مالية مسجلة لهذا المورد في الفترة المحددة" : "No transactions found for this period"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer & Signature Section for Print */}
        <div className="pt-8 border-t border-[var(--border)] print:border-[var(--border-strong)] flex justify-between items-center text-xs text-[var(--text-secondary)] print:text-[var(--text-secondary)]">
          <div>
            <p className="font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{isAr ? "توقيع المحاسب المسؤول:" : "Accountant Signature:"}</p>
            <p className="mt-6">_______________________</p>
          </div>
          <div>
            <p className="font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{isAr ? "توقيع المدير المالي / الاعتماد:" : "Financial Controller Signature:"}</p>
            <p className="mt-6">_______________________</p>
          </div>
          <div>
            <p className="font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{isAr ? "توقيع واستلام مندوب المورد:" : "Supplier Representative Signature:"}</p>
            <p className="mt-6">_______________________</p>
          </div>
        </div>
      </div>
    </div>
  );
}
