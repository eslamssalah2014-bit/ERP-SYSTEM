"use client";

import React, { useState, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import TableSkeleton from "@/components/ui/TableSkeleton";
import {
  FileText,
  Printer,
  DownloadSimple as Download,
  User,
} from "@phosphor-icons/react";

export function CustomerStatementContent({ paramId }: { paramId?: string }) {
  const { customers, getCustomerStatement, organization, locale, isLoadingData } = useERP();
  const isAr = locale === "ar";
  const searchParams = useSearchParams();

  const queryId = paramId || searchParams.get("id") || searchParams.get("customerId") || searchParams.get("code") || "";
  const [selectedCustomerId, setSelectedCustomerId] = useState(queryId || customers[0]?.id || "");
  const [fromDate, setFromDate] = useState("2026-01-01");
  const [toDate, setToDate] = useState(new Date().toISOString().split("T")[0]);

  React.useEffect(() => {
    if (queryId) {
      setSelectedCustomerId(queryId);
    }
  }, [queryId]);

  const selectedCustomer = useMemo(() => {
    if (!selectedCustomerId || customers.length === 0) return customers[0];
    const target = selectedCustomerId.trim().toLowerCase();
    return customers.find(c =>
      c.id.toLowerCase() === target ||
      c.code.toLowerCase() === target ||
      c.code.toLowerCase() === ("cust-" + target.padStart(4, "0")).toLowerCase() ||
      c.code.replace(/^CUST-/i, "").replace(/^0+/, "") === target.replace(/^CUST-/i, "").replace(/^0+/, "")
    ) || customers[0];
  }, [customers, selectedCustomerId]);

  const statement = useMemo(() => {
    if (!selectedCustomer) return null;
    return getCustomerStatement(selectedCustomer.id, fromDate, toDate);
  }, [selectedCustomer, fromDate, toDate, getCustomerStatement]);

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={7} summaryCards={4} isAr={isAr} />;
  }

  const handlePrint = () => {
    window.print();
  };

  const handleExportCSV = () => {
    if (!statement || !selectedCustomer) return;
    let csv = "\uFEFF";
    csv += `${isAr ? "كشف حساب عميل" : "Customer Account Statement"}: ${selectedCustomer.nameAr} (${selectedCustomer.code})\n`;
    csv += `${isAr ? "الفترة من" : "Period From"}: ${fromDate} ${isAr ? "إلى" : "To"}: ${toDate}\n\n`;
    csv += `${isAr ? "التاريخ,النوع,رقم المرجع,البيان,مدين (+),دائن (-),الرصيد التراكمي\n" : "Date,Type,Ref No,Description,Debit,Credit,Running Balance\n"}`;

    statement.transactions.forEach(t => {
      csv += `"${t.date}","${t.type}","${t.referenceNumber}","${t.description}","${t.debit}","${t.credit}","${t.balance}"\n`;
    });

    csv += `\n"${isAr ? "رصيد أول المدة" : "Opening Balance"}","","","","","","${statement.openingBalance}"\n`;
    csv += `"${isAr ? "إجمالي الحركات المدينة" : "Total Debit"}","","","","${statement.totalDebit}","",""\n`;
    csv += `"${isAr ? "إجمالي الحركات الدائنة" : "Total Credit"}","","","","","${statement.totalCredit}",""\n`;
    csv += `"${isAr ? "الرصيد الختامي المستحق" : "Closing Balance"}","","","","","","${statement.closingBalance}"\n`;

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `customer_statement_${selectedCustomer.code}_${fromDate}_${toDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      <div className="print:hidden space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <a href="/customers" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors flex items-center gap-1 text-xs">
                <User className="w-3.5 h-3.5" />
                <span>{isAr ? "دليل العملاء" : "Customers"}</span>
              </a>
              <span className="text-[var(--text-secondary)]">/</span>
              <span className="text-[var(--positive)] font-bold text-xs">{isAr ? "كشف حساب تفصيلي" : "Statement"}</span>
            </div>
            <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
              <FileText className="w-6 h-6 text-[var(--positive)]" />
              <span>{isAr ? "كشف حساب العميل والعمليات المالية" : "Customer Account Statement"}</span>
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {isAr ? "سجل الحركات المالية المعتمد شاملاً الفواتير، سندات القبض، ومرتجعات المبيعات مع الرصيد التراكمي" : "Detailed customer ledger with invoices, cash receipts, and sales returns"}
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
              <span>{isAr ? "طباعة كشف الحساب" : "Print Statement"}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <div>
            <label className="block text-[var(--text-secondary)] text-xs font-semibold mb-1">{isAr ? "اختيار العميل *" : "Select Customer *"}</label>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-xs text-[var(--text-primary)] font-bold focus:outline-none focus:border-[var(--brand)]"
            >
              {customers.map(c => (
                <option key={c.id} value={c.id}>
                  {c.nameAr} ({c.code}) - {c.categoryName ? `[${c.categoryName}]` : ""}
                </option>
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
        </div>
      </div>

      {selectedCustomer && statement && (
        <div className="bg-[var(--bg-surface)] print:bg-[var(--bg-surface)] border border-[var(--border)] print:border-none rounded-[var(--radius-md)] p-6 print:p-0 text-xs print:text-[var(--text-primary)] space-y-6">
          <div className="flex justify-between items-start border-b border-[var(--border)] print:border-[var(--border-strong)] pb-6">
            <div>
              <h2 className="text-xl font-bold text-[var(--text-primary)] print:text-[var(--text-primary)] mb-1">{organization.nameAr}</h2>
              <p className="text-[var(--text-secondary)] print:text-[var(--text-secondary)]">{organization.nameEn}</p>
              <div className="text-[11px] text-[var(--text-secondary)] print:text-[var(--text-secondary)] mt-2 space-y-0.5 font-mono">
                <p>{isAr ? "الرقم الضريبي للمنشأة:" : "VAT ID:"} {organization.taxNumber}</p>
                <p>{isAr ? "السجل التجاري:" : "CR:"} {organization.commercialRegister}</p>
              </div>
            </div>

            <div className="text-left print:text-left bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border)]">
              <span className="px-2.5 py-1 bg-[var(--positive-subtle)] text-[var(--positive)] print:text-[var(--positive)] font-bold rounded-lg text-[11px]">
                {isAr ? "كشف حساب عميل تفصيلي" : "Customer Ledger"}
              </span>
              <p className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] mt-2 font-mono">{isAr ? "الفترة:" : "Period:"} {fromDate} ➔ {toDate}</p>
              <p className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] font-mono text-[10px]">{isAr ? "تاريخ الطباعة:" : "Printed:"} {new Date().toLocaleDateString("ar-SA")}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border)]">
            <div>
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[10px]">{isAr ? "اسم العميل" : "Customer"}</span>
              <span className="text-sm font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{selectedCustomer.nameAr}</span>
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[10px] font-mono">{selectedCustomer.code}</span>
            </div>
            <div>
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[10px]">{isAr ? "الرقم الضريبي للعميل" : "Tax No"}</span>
              <span className="font-mono text-[var(--text-primary)] print:text-[var(--text-primary)] font-bold">{selectedCustomer.taxNumber || "---"}</span>
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[10px]">{selectedCustomer.mobile || "---"}</span>
            </div>
            <div>
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[10px]">{isAr ? "العنوان والمدينة" : "Address"}</span>
              <span className="text-[var(--text-primary)] print:text-[var(--text-primary)]">{selectedCustomer.city} - {selectedCustomer.address || "---"}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border)]">
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[11px] mb-1">{isAr ? "رصيد أول المدة" : "Opening Balance"}</span>
              <span className="text-base font-black font-mono text-[var(--text-primary)] print:text-[var(--text-primary)]">
                {formatCurrency(statement.openingBalance, organization.currency, locale)}
              </span>
            </div>
            <div className="p-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border)]">
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[11px] mb-1">{isAr ? "إجمالي المسحوبات (مدين +)" : "Total Debit (Sales)"}</span>
              <span className="text-base font-black font-mono text-[var(--negative)] print:text-[var(--negative)]">
                +{formatCurrency(statement.totalDebit, organization.currency, locale)}
              </span>
            </div>
            <div className="p-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border)]">
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[11px] mb-1">{isAr ? "إجمالي السدادات (دائن -)" : "Total Credit (Receipts)"}</span>
              <span className="text-base font-black font-mono text-[var(--positive)] print:text-[var(--positive)]">
                -{formatCurrency(statement.totalCredit, organization.currency, locale)}
              </span>
            </div>
            <div className="p-4 bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] print:border-[var(--border)]">
              <span className="text-[var(--text-secondary)] print:text-[var(--text-secondary)] block text-[11px] mb-1">{isAr ? "الرصيد الختامي المستحق" : "Closing Due"}</span>
              <span className="text-base font-black font-mono text-[var(--warning)] print:text-[var(--warning)]">
                {formatCurrency(statement.closingBalance, organization.currency, locale)}
              </span>
            </div>
          </div>

          <div className="border border-[var(--border)] print:border-[var(--border-strong)] rounded-[var(--radius-md)] overflow-hidden">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] print:bg-[var(--bg-subtle)] text-[var(--text-primary)] print:text-[var(--text-primary)] font-bold border-b border-[var(--border-strong)] print:border-[var(--border-strong)]">
                  <th className="p-3">#</th>
                  <th className="p-3">{isAr ? "التاريخ" : "Date"}</th>
                  <th className="p-3">{isAr ? "النوع" : "Type"}</th>
                  <th className="p-3">{isAr ? "رقم المستند" : "Doc No"}</th>
                  <th className="p-3">{isAr ? "البيان والشرح" : "Description"}</th>
                  <th className="p-3 text-center font-mono">{isAr ? "مدين (مبيعات +)" : "Debit (+)"}</th>
                  <th className="p-3 text-center font-mono">{isAr ? "دائن (سداد/مرتجع -)" : "Credit (-)"}</th>
                  <th className="p-3 text-left font-mono font-bold">{isAr ? "الرصيد التراكمي" : "Running Balance"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] print:divide-[var(--border)]">
                {statement.transactions.map((tx, idx) => (
                  <tr key={tx.id} className="hover:bg-[var(--bg-subtle)] print:hover:bg-transparent">
                    <td className="p-3 text-[var(--text-secondary)] font-mono">{idx + 1}</td>
                    <td className="p-3 font-sans text-[var(--text-primary)] print:text-[var(--text-primary)]">{formatDate(tx.date, locale)}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        tx.type === "invoice" ? "bg-[var(--negative-subtle)] text-[var(--negative)] print:text-[var(--negative)]" :
                        tx.type === "payment" ? "bg-[var(--positive-subtle)] text-[var(--positive)] print:text-[var(--positive)]" :
                        tx.type === "check_receipt" ? "bg-[var(--brand-subtle)] text-[var(--brand)] print:text-[var(--brand)]" :
                        tx.type === "return" ? "bg-[var(--warning-subtle)] text-[var(--warning)] print:text-[var(--warning)]" :
                        "bg-[var(--bg-subtle)] text-[var(--text-primary)] print:text-[var(--text-primary)]"
                      }`}>
                        {tx.type === "invoice" ? (isAr ? "فاتورة مبيعات" : "Invoice") :
                         tx.type === "payment" ? (isAr ? "سند قبض نقدي" : "Cash Receipt") :
                         tx.type === "check_receipt" ? (isAr ? "سند قبض شيكات" : "Check Receipt") :
                         tx.type === "return" ? (isAr ? "مرتجع مبيعات" : "Return") :
                         (isAr ? "رصيد افتتاح" : "Opening")}
                      </span>
                    </td>
                    <td className="p-3 font-mono font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">{tx.referenceNumber}</td>
                    <td className="p-3 text-[var(--text-secondary)] print:text-[var(--text-secondary)]">{tx.description}</td>
                    <td className="p-3 text-center font-mono font-bold text-[var(--negative)] print:text-[var(--negative)]">
                      {tx.debit > 0 ? formatCurrency(tx.debit, organization.currency, locale) : "-"}
                    </td>
                    <td className="p-3 text-center font-mono font-bold text-[var(--positive)] print:text-[var(--positive)]">
                      {tx.credit > 0 ? formatCurrency(tx.credit, organization.currency, locale) : "-"}
                    </td>
                    <td className="p-3 text-left font-mono font-black text-[var(--text-primary)] print:text-[var(--text-primary)]">
                      {formatCurrency(tx.balance, organization.currency, locale)}
                    </td>
                  </tr>
                ))}
                {statement.transactions.length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-[var(--text-secondary)] print:text-[var(--text-secondary)]">
                      {isAr ? "لا توجد حركات مسجلة لهذا العميل خلال الفترة المحددة" : "No transactions found in this date range"}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-[var(--bg-subtle)] font-black text-[var(--text-primary)] print:bg-[var(--bg-subtle)] print:text-[var(--text-primary)] border-t-2 border-[var(--border-strong)] print:border-[var(--border-strong)]">
                  <td colSpan={5} className="p-3 text-right">{isAr ? "إجمالي الحركات والرصيد الختامي المستحق:" : "Totals & Closing Balance:"}</td>
                  <td className="p-3 text-center font-mono text-[var(--negative)] print:text-[var(--negative)]">{formatCurrency(statement.totalDebit, organization.currency, locale)}</td>
                  <td className="p-3 text-center font-mono text-[var(--positive)] print:text-[var(--positive)]">{formatCurrency(statement.totalCredit, organization.currency, locale)}</td>
                  <td className="p-3 text-left font-mono text-[var(--warning)] print:text-[var(--warning)]">{formatCurrency(statement.closingBalance, organization.currency, locale)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="hidden print:grid grid-cols-3 gap-8 pt-8 border-t border-[var(--border-strong)] text-center font-bold text-[var(--text-secondary)] text-xs">
            <div>
              <p>{isAr ? "المحاسب المسؤول" : "Accountant"}</p>
              <div className="mt-8 border-b border-dashed border-[var(--border-strong)] w-32 mx-auto"></div>
            </div>
            <div>
              <p>{isAr ? "المدير المالي" : "Finance Manager"}</p>
              <div className="mt-8 border-b border-dashed border-[var(--border-strong)] w-32 mx-auto"></div>
            </div>
            <div>
              <p>{isAr ? "ختم المنشأة والاعتماد" : "Stamp & Approval"}</p>
              <div className="mt-8 border-b border-dashed border-[var(--border-strong)] w-32 mx-auto"></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

