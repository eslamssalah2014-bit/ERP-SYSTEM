"use client";

import React, { useState } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import TableSkeleton from "@/components/ui/TableSkeleton";
import {
  FileXls as FileSpreadsheet,
  MagnifyingGlass as Search,
  Funnel as Filter,
  Printer,
  DownloadSimple as Download,
  CheckSquare,
  CalendarBlank as Calendar,
  Buildings as Building2,
  User,
} from "@phosphor-icons/react";
import { CheckRecord, CheckStatus } from "@/types/erp";

export default function ReceivableChecksReportPage() {
  const { checks, customers, treasuryAccounts, organization, locale, isLoadingData } = useERP();
  const isAr = locale === "ar";

  // Filter state
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [bankFilter, setBankFilter] = useState("all");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [dueStart, setDueStart] = useState("");
  const [dueEnd, setDueEnd] = useState("");
  const [dueChequesOnly, setDueChequesOnly] = useState(false);
  const [dueChequesDate, setDueChequesDate] = useState(new Date().toISOString().split("T")[0]);

  const incomingChecks = checks.filter(c => c.type === "incoming");

  const filteredChecks = incomingChecks.filter(c => {
    const matchesSearch =
      c.checkNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.partyName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (c.draweeBank && c.draweeBank.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (c.bankName && c.bankName.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (c.collectionBank && c.collectionBank.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesStatus = statusFilter === "all" || c.status === statusFilter;
    const matchesBank = bankFilter === "all" || (c.draweeBank || c.bankName) === bankFilter;
    const matchesCust = customerFilter === "all" || c.customerId === customerFilter;
    const matchesStart = !dueStart || c.dueDate >= dueStart;
    const matchesEnd = !dueEnd || c.dueDate <= dueEnd;

    // Requirement 10: Due Cheques filter (Due Date <= Selected Date AND status !== 'collected')
    const matchesDueCheques = !dueChequesOnly || (c.dueDate <= dueChequesDate && c.status !== "collected");

    return matchesSearch && matchesStatus && matchesBank && matchesCust && matchesStart && matchesEnd && matchesDueCheques;
  });

  const totalAmount = filteredChecks.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const inTreasuryTotal = filteredChecks.filter(c => c.status === "in_treasury").reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const underCollTotal = filteredChecks.filter(c => c.status === "under_collection").reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const collectedTotal = filteredChecks.filter(c => c.status === "collected").reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const bouncedTotal = filteredChecks.filter(c => c.status === "bounced" || c.status === "returned").reduce((s, c) => s + (Number(c.amount) || 0), 0);

  // Unique banks
  const banksList = Array.from(new Set(incomingChecks.map(c => c.draweeBank || c.bankName).filter(Boolean)));

  const getStatusBadge = (status: CheckStatus) => {
    switch (status) {
      case "in_treasury":
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)]">{isAr ? "في الخزينة" : "In Treasury"}</span>;
      case "under_collection":
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)]">{isAr ? "برسم التحصيل" : "Under Collection"}</span>;
      case "collected":
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]">{isAr ? "تم التحصيل" : "Collected"}</span>;
      case "bounced":
      case "returned":
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--negative-subtle)] text-[var(--negative)] border border-[var(--negative)]">{isAr ? "مرتد / مرفوض" : "Bounced"}</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--bg-subtle)] text-[var(--text-secondary)]">{status}</span>;
    }
  };

  const exportToExcel = () => {
    const headers = [
      isAr ? "رقم الشيك" : "Check #",
      isAr ? "الساحب / العميل" : "Drawer / Customer",
      isAr ? "البنك المسحوب عليه" : "Drawee Bank",
      isAr ? "تاريخ التحرير" : "Issue Date",
      isAr ? "تاريخ الاستحقاق" : "Due Date",
      isAr ? "الحالة" : "Status",
      isAr ? "بنك التحصيل" : "Collection Bank",
      isAr ? "المبلغ" : "Amount",
      isAr ? "البيان" : "Notes"
    ];

    const rows = filteredChecks.map(c => {
      const collBank = c.collectionBank || (c.targetTreasuryId ? treasuryAccounts.find(t => t.id === c.targetTreasuryId)?.nameAr : "") || "";
      return [
        c.checkNumber,
        c.partyName,
        c.draweeBank || c.bankName,
        c.issueDate,
        c.dueDate,
        c.status,
        collBank,
        c.amount,
        `"${(c.notes || "").replace(/"/g, '""')}"`
      ].join(",");
    });

    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `receivable_checks_report_${new Date().toISOString().split("T")[0]}.csv`);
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
            <CheckSquare className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[var(--text-primary)] tracking-tight">
              {isAr ? "تقرير أوراق القبض (سند استلام أ.ق)" : "Receivable Notes Report (أ.ق)"}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {isAr ? "تقرير تحليلي شامل لمتابعة شيكات القبض ومواعيد الاستحقاق وحالات التحصيل والارتداد" : "Comprehensive analytical report for tracking notes receivable, due dates, and collection statuses"}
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
            <span>{isAr ? "طباعة التقرير" : "Print Report"}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 print:hidden">
        <div className="bg-[var(--bg-surface)] p-3.5 rounded-[var(--radius-sm)] border border-[var(--border)]">
          <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "إجمالي المحفظة" : "Total Portfolio"}</span>
          <div className="text-base font-bold font-mono text-[var(--text-primary)] mt-1">
            {formatCurrency(totalAmount, organization.currency, locale)}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] p-3.5 rounded-[var(--radius-sm)] border border-[var(--border)]">
          <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "في الخزينة" : "In Treasury"}</span>
          <div className="text-base font-bold font-mono text-[var(--brand)] mt-1">
            {formatCurrency(inTreasuryTotal, organization.currency, locale)}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] p-3.5 rounded-[var(--radius-sm)] border border-[var(--border)]">
          <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "برسم التحصيل" : "Under Collection"}</span>
          <div className="text-base font-bold font-mono text-[var(--warning)] mt-1">
            {formatCurrency(underCollTotal, organization.currency, locale)}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] p-3.5 rounded-[var(--radius-sm)] border border-[var(--border)]">
          <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "تم تحصيلها" : "Collected"}</span>
          <div className="text-base font-bold font-mono text-[var(--positive)] mt-1">
            {formatCurrency(collectedTotal, organization.currency, locale)}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] p-3.5 rounded-[var(--radius-sm)] border border-[var(--border)]">
          <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "مرتد / مرفوض" : "Bounced"}</span>
          <div className="text-base font-bold font-mono text-[var(--negative)] mt-1">
            {formatCurrency(bouncedTotal, organization.currency, locale)}
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)] flex flex-wrap items-center gap-3 print:hidden">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute right-3 top-3 text-[var(--text-secondary)]" />
          <input
            type="text"
            placeholder={isAr ? "بحث برقم الشيك، العميل، أو البنك..." : "Search check #, customer, bank..."}
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg pr-9 pl-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
        >
          <option value="all">{isAr ? "جميع الحالات" : "All Statuses"}</option>
          <option value="in_treasury">{isAr ? "في الخزينة" : "In Treasury"}</option>
          <option value="under_collection">{isAr ? "برسم التحصيل" : "Under Collection"}</option>
          <option value="collected">{isAr ? "تم التحصيل" : "Collected"}</option>
          <option value="bounced">{isAr ? "مرتد / مرفوض" : "Bounced"}</option>
        </select>

        <select
          value={bankFilter}
          onChange={e => setBankFilter(e.target.value)}
          className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
        >
          <option value="all">{isAr ? "جميع البنوك المسحوب عليها" : "All Drawee Banks"}</option>
          {banksList.map((b, idx) => (
            <option key={idx} value={b}>{b}</option>
          ))}
        </select>

        <select
          value={customerFilter}
          onChange={e => setCustomerFilter(e.target.value)}
          className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
        >
          <option value="all">{isAr ? "جميع العملاء" : "All Customers"}</option>
          {customers.map(c => (
            <option key={c.id} value={c.id}>{isAr ? c.nameAr : c.nameEn}</option>
          ))}
        </select>

        <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
          <span>{isAr ? "استحقاق من:" : "Due From:"}</span>
          <input
            type="date"
            value={dueStart}
            onChange={e => setDueStart(e.target.value)}
            className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
          />
          <span>{isAr ? "إلى:" : "To:"}</span>
          <input
            type="date"
            value={dueEnd}
            onChange={e => setDueEnd(e.target.value)}
            className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
          />
        </div>

        <div className="flex items-center gap-2 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-lg px-3 py-1.5 text-xs">
          <label className="flex items-center gap-1.5 cursor-pointer text-[var(--warning)] font-semibold select-none">
            <input
              type="checkbox"
              checked={dueChequesOnly}
              onChange={e => setDueChequesOnly(e.target.checked)}
              className="rounded bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--warning)] focus:ring-0"
            />
            <span>{isAr ? "شيكات مستحقة فقط (غير محصلة)" : "Due Cheques Only"}</span>
          </label>
          {dueChequesOnly && (
            <input
              type="date"
              value={dueChequesDate}
              onChange={e => setDueChequesDate(e.target.value)}
              className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded px-2 py-0.5 text-xs text-[var(--text-primary)]"
            />
          )}
        </div>

        {(searchTerm || statusFilter !== "all" || bankFilter !== "all" || customerFilter !== "all" || dueStart || dueEnd || dueChequesOnly) && (
          <button
            onClick={() => {
              setSearchTerm("");
              setStatusFilter("all");
              setBankFilter("all");
              setCustomerFilter("all");
              setDueStart("");
              setDueEnd("");
              setDueChequesOnly(false);
              setDueChequesDate(new Date().toISOString().split("T")[0]);
            }}
            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2.5 py-1.5 bg-[var(--bg-subtle)] rounded-lg"
          >
            {isAr ? "إعادة ضبط" : "Reset"}
          </button>
        )}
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
            <h3 className="text-lg font-bold">{isAr ? "تقرير حافظة شيكات القبض" : "Receivable Checks Report"}</h3>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {isAr ? "تاريخ التقرير: " : "Report Date: "} {new Date().toISOString().split("T")[0]}
            </p>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-[var(--bg-surface)] rounded-[var(--radius-md)] border border-[var(--border)] overflow-hidden print:border-none print:bg-[var(--bg-surface)] print:text-[var(--text-primary)]">
        {isLoadingData ? (
          <div className="p-6">
            <TableSkeleton rows={5} columns={8} />
          </div>
        ) : filteredChecks.length === 0 ? (
          <div className="p-12 text-center text-[var(--text-secondary)] space-y-3">
            <CheckSquare className="w-10 h-10 mx-auto text-[var(--text-secondary)]" />
            <p className="text-sm font-medium">
              {isAr ? "لا توجد شيكات مطابقة لمعايير التقرير" : "No checks found"}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)] font-semibold print:bg-[var(--bg-subtle)] print:text-[var(--text-primary)]">
                <tr>
                  <th className="p-3.5">{isAr ? "رقم الشيك" : "Check #"}</th>
                  <th className="p-3.5">{isAr ? "الساحب / العميل" : "Drawer / Customer"}</th>
                  <th className="p-3.5">{isAr ? "البنك المسحوب عليه" : "Drawee Bank"}</th>
                  <th className="p-3.5">{isAr ? "تاريخ التحرير" : "Issue Date"}</th>
                  <th className="p-3.5">{isAr ? "تاريخ الاستحقاق" : "Due Date"}</th>
                  <th className="p-3.5">{isAr ? "الحالة" : "Status"}</th>
                  <th className="p-3.5">{isAr ? "بنك التحصيل" : "Collection Bank"}</th>
                  <th className="p-3.5 text-left">{isAr ? "المبلغ" : "Amount"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] print:divide-[var(--border)]">
                {filteredChecks.map(chk => (
                  <tr key={chk.id} className="hover:bg-[var(--bg-subtle)] transition-colors text-[var(--text-primary)] print:text-[var(--text-primary)]">
                    <td className="p-3.5 font-mono font-bold text-[var(--warning)] print:text-[var(--text-primary)]">
                      {chk.checkNumber}
                    </td>
                    <td className="p-3.5 font-medium">
                      {chk.partyName}
                    </td>
                    <td className="p-3.5 text-[var(--text-primary)] print:text-[var(--text-primary)]">
                      {chk.draweeBank || chk.bankName}
                    </td>
                    <td className="p-3.5 text-[var(--text-secondary)] font-mono print:text-[var(--text-primary)]">
                      {formatDate(chk.issueDate, locale)}
                    </td>
                    <td className="p-3.5 text-[var(--text-primary)] font-mono font-semibold print:text-[var(--text-primary)]">
                      {formatDate(chk.dueDate, locale)}
                    </td>
                    <td className="p-3.5">
                      {getStatusBadge(chk.status)}
                    </td>
                    <td className="p-3.5 text-[var(--text-primary)] font-medium print:text-[var(--text-primary)]">
                      {chk.collectionBank || (chk.targetTreasuryId ? treasuryAccounts.find(t => t.id === chk.targetTreasuryId)?.nameAr : "") || "---"}
                    </td>
                    <td className="p-3.5 text-left font-mono font-bold text-[var(--positive)] text-sm print:text-[var(--text-primary)]">
                      {formatCurrency(chk.amount, organization.currency, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold border-t-2 border-[var(--border-strong)] print:bg-[var(--bg-subtle)] print:text-[var(--text-primary)]">
                <tr>
                  <td colSpan={7} className="p-3.5 text-right">
                    {isAr ? "الإجمالي الكلي للشيكات المعروضة:" : "Total Portfolio Amount:"}
                  </td>
                  <td className="p-3.5 text-left font-mono text-[var(--positive)] text-sm print:text-[var(--text-primary)]">
                    {formatCurrency(totalAmount, organization.currency, locale)}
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
