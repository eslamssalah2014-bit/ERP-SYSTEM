"use client";

import React, { useState, useMemo } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import { computeTreasuryStatement } from "@/lib/accounting-engine";
import TableSkeleton from "@/components/ui/TableSkeleton";
import {
  FileXls as FileSpreadsheet,
  MagnifyingGlass as Search,
  Funnel as Filter,
  Printer,
  DownloadSimple as Download,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarBlank as Calendar,
  Buildings as Building2,
  CheckCircle as CheckCircle2,
} from "@phosphor-icons/react";

export default function TreasuryStatementPage() {
  const {
    treasuryAccounts, cashReceipts, cashPayments, accounts,
    journalEntries, organization, locale, isLoadingData
  } = useERP();

  const isAr = locale === "ar";

  // Filter state
  const [selectedTreasuryId, setSelectedTreasuryId] = useState<string>("all");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");

  const { statementResult, rows } = useMemo(() => {
    const res = computeTreasuryStatement(
      selectedTreasuryId,
      startDate,
      endDate,
      treasuryAccounts,
      cashReceipts,
      cashPayments,
      [],
      [],
      [],
      journalEntries,
      accounts
    );
    return { statementResult: res, rows: res.rows };
  }, [selectedTreasuryId, startDate, endDate, treasuryAccounts, cashReceipts, cashPayments, journalEntries, accounts]);

  const openingRow = rows.find(r => r.type === "opening");
  const transactionRows = rows.filter(r => r.type !== "opening");

  const totalInflow = transactionRows.reduce((sum, r) => sum + (r.inflow || r.debit || 0), 0);
  const totalOutflow = transactionRows.reduce((sum, r) => sum + (r.outflow || r.credit || 0), 0);
  const finalBalance = statementResult.closingBalance;
  const initialBalance = statementResult.openingBalance;

  const currentTreasuryObj = treasuryAccounts.find(t => t.id === selectedTreasuryId);

  const exportToExcel = () => {
    const headers = [
      isAr ? "التاريخ" : "Date",
      isAr ? "رقم السند / المرجع" : "Ref #",
      isAr ? "نوع الحركة" : "Type",
      isAr ? "البيان / الجهة" : "Description",
      isAr ? "وارد (قبض)" : "Inflow",
      isAr ? "صادر (صرف)" : "Outflow",
      isAr ? "الرصيد التراكمي" : "Running Balance"
    ];

    const csvRows = rows.map(r => {
      let typeLabel = isAr ? "حركة" : "Tx";
      if (r.type === "opening") typeLabel = isAr ? "رصيد افتتاحي" : "Opening Balance";
      else if (r.type === "receipt") typeLabel = isAr ? "سند قبض" : "Receipt";
      else if (r.type === "payment") typeLabel = isAr ? "سند صرف" : "Payment";

      return [
        r.date,
        r.referenceNumber,
        typeLabel,
        `"${(r.description || "").replace(/"/g, '""')}"`,
        r.inflow || 0,
        r.outflow || 0,
        r.balance
      ].join(",");
    });

    const csvContent = "\uFEFF" + [headers.join(","), ...csvRows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `treasury_statement_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[var(--bg-surface)] p-5 rounded-[var(--radius-md)] border border-[var(--border)] print:hidden">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-[var(--positive-subtle)] text-[var(--positive)] rounded-[var(--radius-sm)] border border-[var(--border-strong)]">
            <Wallet className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[var(--text-primary)] tracking-tight">
              {isAr ? "كشف حساب الخزينة النقدية" : "Treasury Account Statement"}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {isAr ? "كشف حساب تفصيلي بحركات الوارد والصادر والرصيد الافتتاحي والتراكمي" : "Detailed ledger statement of inflows, outflows, opening balance, and running balance"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={exportToExcel}
            className="flex items-center gap-2 px-3.5 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-[var(--radius-sm)] text-xs font-medium border border-[var(--border-strong)] transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>{isAr ? "تصدير إلى Excel" : "Export Excel"}</span>
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] rounded-[var(--radius-sm)] text-xs font-medium transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? "طباعة الكشف" : "Print Statement"}</span>
          </button>
        </div>
      </div>

      {/* Filter Panel */}
      <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)] flex flex-wrap items-center gap-3 print:hidden">
        <div className="flex items-center gap-2">
          <span className="text-xs text-[var(--text-secondary)] font-medium">{isAr ? "الخزينة:" : "Treasury:"}</span>
          <select
            value={selectedTreasuryId}
            onChange={e => setSelectedTreasuryId(e.target.value)}
            className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
          >
            <option value="all">{isAr ? "جميع الخزائن" : "All Treasuries"}</option>
            {treasuryAccounts.map(t => (
              <option key={t.id} value={t.id}>
                {isAr ? t.nameAr : t.nameEn} ({formatCurrency(t.balance, organization.currency, locale)})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-[var(--text-secondary)] font-medium">{isAr ? "من تاريخ:" : "From:"}</span>
          <input
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-[var(--text-secondary)] font-medium">{isAr ? "إلى تاريخ:" : "To:"}</span>
          <input
            type="date"
            value={endDate}
            onChange={e => setEndDate(e.target.value)}
            className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>

        {(selectedTreasuryId !== "all" || startDate || endDate) && (
          <button
            onClick={() => {
              setSelectedTreasuryId("all");
              setStartDate("");
              setEndDate("");
            }}
            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2.5 py-1.5 bg-[var(--bg-subtle)] rounded-lg"
          >
            {isAr ? "إعادة ضبط" : "Reset"}
          </button>
        )}
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 print:hidden">
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block">{isAr ? "الرصيد الافتتاحي" : "Opening Balance"}</span>
          <div className="text-lg font-bold font-mono text-[var(--text-primary)] mt-1">
            {formatCurrency(initialBalance, organization.currency, locale)}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block">{isAr ? "إجمالي المقبوضات (وارد)" : "Total Inflow"}</span>
          <div className="text-lg font-bold font-mono text-[var(--positive)] mt-1">
            {formatCurrency(totalInflow, organization.currency, locale)}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block">{isAr ? "إجمالي المدفوعات (صادر)" : "Total Outflow"}</span>
          <div className="text-lg font-bold font-mono text-[var(--warning)] mt-1">
            {formatCurrency(totalOutflow, organization.currency, locale)}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)]">
          <span className="text-xs text-[var(--text-secondary)] block">{isAr ? "الرصيد الختامي الحالي" : "Closing Balance"}</span>
          <div className={`text-lg font-bold font-mono mt-1 ${finalBalance >= 0 ? "text-[var(--positive)]" : "text-[var(--negative)]"}`}>
            {formatCurrency(finalBalance, organization.currency, locale)}
          </div>
        </div>
      </div>

      {/* Printable Report Header */}
      <div className="hidden print:block space-y-4 text-[var(--text-primary)] pb-4 border-b border-[var(--border-strong)]">
        <div className="flex justify-between items-start">
          <div>
            <h2 className="text-xl font-bold">{organization.nameAr}</h2>
            <p className="text-xs">{organization.nameEn}</p>
            <p className="text-xs mt-1">{isAr ? "الرقم الضريبي: " : "Tax No: "} {organization.taxNumber}</p>
          </div>
          <div className="text-left">
            <h3 className="text-lg font-bold">{isAr ? "كشف حساب الخزينة" : "Treasury Statement"}</h3>
            <p className="text-xs font-semibold">
              {selectedTreasuryId === "all" ? (isAr ? "جميع الخزائن" : "All Treasuries") : (isAr ? currentTreasuryObj?.nameAr : currentTreasuryObj?.nameEn)}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] mt-1">
              {startDate ? `${isAr ? "من" : "From"}: ${startDate}` : ""} {endDate ? `${isAr ? "إلى" : "To"}: ${endDate}` : ""}
            </p>
          </div>
        </div>
      </div>

      {/* Statement Table */}
      <div className="bg-[var(--bg-surface)] rounded-[var(--radius-md)] border border-[var(--border)] overflow-hidden print:border-none print:bg-[var(--bg-surface)] print:text-[var(--text-primary)]">
        {isLoadingData ? (
          <div className="p-6">
            <TableSkeleton rows={6} columns={7} />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center text-[var(--text-secondary)] space-y-3">
            <Wallet className="w-10 h-10 mx-auto text-[var(--text-secondary)]" />
            <p className="text-sm font-medium">
              {isAr ? "لا توجد حركات مسجلة للخزينة في هذه الفترة" : "No transactions found"}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)] font-semibold print:bg-[var(--bg-subtle)] print:text-[var(--text-primary)]">
                <tr>
                  <th className="p-3.5">{isAr ? "التاريخ" : "Date"}</th>
                  <th className="p-3.5">{isAr ? "رقم السند / المرجع" : "Ref #"}</th>
                  <th className="p-3.5">{isAr ? "نوع الحركة" : "Type"}</th>
                  <th className="p-3.5">{isAr ? "البيان / تفاصيل الحركة" : "Description / Details"}</th>
                  <th className="p-3.5 text-left">{isAr ? "وارد (قبض)" : "Inflow (Dr)"}</th>
                  <th className="p-3.5 text-left">{isAr ? "صادر (صرف)" : "Outflow (Cr)"}</th>
                  <th className="p-3.5 text-left">{isAr ? "الرصيد التراكمي" : "Running Balance"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] print:divide-[var(--border)]">
                {rows.map((r, idx) => {
                  const isOpening = r.type === "opening";
                  const inflowVal = Number(r.inflow ?? r.debit ?? 0);
                  const outflowVal = Number(r.outflow ?? r.credit ?? 0);
                  const balanceVal = Number(r.balance ?? r.runningBalance ?? 0);

                  return (
                    <tr
                      key={idx}
                      className={
                        isOpening
                          ? "bg-[var(--bg-subtle)] font-semibold text-[var(--positive)] border-b border-[var(--border-strong)]"
                          : "hover:bg-[var(--bg-subtle)] transition-colors text-[var(--text-primary)]"
                      }
                    >
                      <td className="p-3.5 font-mono text-[var(--text-primary)] print:text-[var(--text-primary)]">
                        {r.date}
                      </td>
                      <td className="p-3.5 font-mono font-bold text-[var(--text-primary)] print:text-[var(--text-primary)]">
                        {r.referenceNumber}
                      </td>
                      <td className="p-3.5">
                        {isOpening ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)]">
                            {isAr ? "رصيد افتتاحي" : "Opening"}
                          </span>
                        ) : r.type === "receipt" ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)] inline-flex items-center gap-1">
                            <ArrowDownLeft className="w-3 h-3" />
                            {isAr ? "قبض نقدي" : "Receipt"}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)] inline-flex items-center gap-1">
                            <ArrowUpRight className="w-3 h-3" />
                            {isAr ? "صرف نقدي" : "Payment"}
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 font-medium max-w-xs truncate print:text-[var(--text-primary)]">
                        {r.description}
                      </td>
                      <td className="p-3.5 text-left font-mono font-bold text-[var(--positive)]">
                        {inflowVal > 0 ? formatCurrency(inflowVal, organization.currency, locale) : "-"}
                      </td>
                      <td className="p-3.5 text-left font-mono font-bold text-[var(--warning)]">
                        {outflowVal > 0 ? formatCurrency(outflowVal, organization.currency, locale) : "-"}
                      </td>
                      <td className="p-3.5 text-left font-mono font-bold text-[var(--text-primary)] text-sm print:text-[var(--text-primary)]">
                        {formatCurrency(balanceVal, organization.currency, locale)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold border-t-2 border-[var(--border-strong)] print:bg-[var(--bg-subtle)] print:text-[var(--text-primary)]">
                <tr>
                  <td colSpan={4} className="p-3.5 text-right">
                    {isAr ? "الإجماليات والحركة الصافية:" : "Totals & Net Movement:"}
                  </td>
                  <td className="p-3.5 text-left font-mono text-[var(--positive)]">
                    {formatCurrency(totalInflow, organization.currency, locale)}
                  </td>
                  <td className="p-3.5 text-left font-mono text-[var(--warning)]">
                    {formatCurrency(totalOutflow, organization.currency, locale)}
                  </td>
                  <td className="p-3.5 text-left font-mono text-[var(--text-primary)] text-sm print:text-[var(--text-primary)]">
                    {formatCurrency(finalBalance, organization.currency, locale)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
