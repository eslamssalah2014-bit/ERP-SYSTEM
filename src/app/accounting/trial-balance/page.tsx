"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useERP } from "@/context/erp-context";
import { computeTrialBalance } from "@/lib/accounting-engine";
import { formatCurrency } from "@/lib/utils";
import { exportTableToExcel } from "@/lib/excel-export";
import { ReportPrintHeader, ReportPrintFooter } from "@/components/ui/ReportPrintHeader";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { DateRangePicker } from "@/components/ui/primitives";
import {
  Scales as Scale,
  CheckCircle as CheckCircle2,
  Warning as AlertTriangle,
  Printer,
  DownloadSimple as Download,
  Funnel as Filter,
  MagnifyingGlass as Search,
  CalendarBlank as Calendar,
  Stack as Layers,
  CaretDown as ChevronDown,
  Check,
} from "@phosphor-icons/react";

export default function TrialBalancePage() {
  const { accounts, journalEntries, organization, locale, fiscalPeriod, isLoadingData } = useERP();
  const isAr = locale === "ar";
  const fiscalYearStart = `${Number(fiscalPeriod) || new Date().getFullYear()}-01-01`;

  // State
  const [fromDate, setFromDate] = useState<string>(fiscalYearStart);
  const [toDate, setToDate] = useState<string>("");

  useEffect(() => {
    setFromDate(fiscalYearStart);
  }, [fiscalYearStart]);
  const [selectedLevel, setSelectedLevel] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedType, setSelectedType] = useState<string>("all");

  // Compute 6-column Trial Balance
  const tbData = useMemo(() => {
    return computeTrialBalance(accounts, journalEntries, {
      dateFrom: fromDate || undefined,
      dateTo: toDate || undefined,
      level: selectedLevel === "all" ? "all" : parseInt(selectedLevel, 10),
    });
  }, [accounts, journalEntries, fromDate, toDate, selectedLevel]);

  // Filter rows
  const filteredRows = useMemo(() => {
    return tbData.rows.filter((r) => {
      if (selectedType !== "all" && r.accountType !== selectedType) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          r.accountCode.toLowerCase().includes(q) ||
          r.accountNameAr.toLowerCase().includes(q) ||
          r.accountNameEn.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [tbData.rows, selectedType, searchQuery]);

  // Export to genuine Excel XLSX
  const handleExportExcel = () => {
    exportTableToExcel("trial-balance-table", {
      filename: `ميزان_المراجعة_${new Date().toISOString().split("T")[0]}`,
      sheetName: isAr ? "ميزان المراجعة" : "Trial Balance"
    });
  };

  if (isLoadingData) {
    return <TableSkeleton rows={8} columns={8} summaryCards={3} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Printable Report Header */}
      <ReportPrintHeader
        organization={organization}
        reportTitleAr="ميزان المراجعة بالأرصدة والمجاميع (المصفوفة السداسية)"
        reportTitleEn="Trial Balance (6-Column Matrix: Opening, Movements, Closing)"
        dateFrom={fromDate}
        dateTo={toDate}
        locale={locale}
        extraMeta={selectedLevel !== "all" ? `المستوى: L${selectedLevel}` : "كافة المستويات الشجرية"}
      />

      {/* Page Header */}
      <div className="bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-[var(--radius-md)] bg-[var(--brand)] flex items-center justify-center text-[var(--brand-on)]">
              <Scale className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
                <span>{isAr ? "ميزان المراجعة بالأرصدة والمجاميع (Trial Balance)" : "Trial Balance (6 Columns)"}</span>
              </h1>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {isAr
                  ? "المصفوفة السداسية الرسمية: أرصدة افتتاحية + حركات الفترة = أرصدة ختامية مع التحقق التلقائي من التوازن"
                  : "6-Column Matrix: Opening Balances + Period Movements = Closing Balances with automatic equilibrium"}
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? "طباعة الميزان" : "Print"}</span>
          </button>

          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-[var(--positive)]" />
            <span>{isAr ? "تصدير Excel (XLSX)" : "Export Excel"}</span>
          </button>
        </div>
      </div>

      {/* Balanced Indicator Banner */}
      <div
        className={
          "p-4 rounded-[var(--radius-md)] border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs font-bold print:hidden " +
          (tbData.isBalanced
            ? "bg-[var(--positive-subtle)] border-[var(--border-strong)] text-[var(--positive)]"
            : "bg-[var(--negative-subtle)] border-[var(--negative)] text-[var(--negative)]")
        }
      >
        <div className="flex items-center gap-2.5">
          {tbData.isBalanced ? <CheckCircle2 className="w-5 h-5 flex-shrink-0" /> : <AlertTriangle className="w-5 h-5 flex-shrink-0" />}
          <span>
            {tbData.isBalanced
              ? isAr
                ? "✓ ميزان المراجعة متزن محاسبياً تماماً عبر كافة المراحل (افتتاحي = حركات = ختامي)"
                : "Trial Balance is perfectly balanced across all columns"
              : isAr
              ? "⚠️ يوجد عدم تطابق بين إجمالي المدين وإجمالي الدائن"
              : "Imbalance detected"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 font-mono text-xs">
          <div>
            <span className="text-[var(--text-secondary)] ml-1 font-sans">{isAr ? "افتتاحي:" : "Opening:"}</span>
            <span className="text-[var(--text-primary)] font-bold">
              {formatCurrency(tbData.totalOpeningDebit, organization.currency, locale)} = {formatCurrency(tbData.totalOpeningCredit, organization.currency, locale)}
            </span>
          </div>
          <div>
            <span className="text-[var(--text-secondary)] ml-1 font-sans">{isAr ? "حركات:" : "Movements:"}</span>
            <span className="text-[var(--brand)] font-bold">
              {formatCurrency(tbData.totalPeriodDebit, organization.currency, locale)} = {formatCurrency(tbData.totalPeriodCredit, organization.currency, locale)}
            </span>
          </div>
          <div>
            <span className="text-[var(--text-secondary)] ml-1 font-sans">{isAr ? "ختامي (مدين = دائن):" : "Closing (Dr = Cr):"}</span>
            <span className="text-[var(--positive)] font-bold">
              {formatCurrency(tbData.totalEndingDebit, organization.currency, locale)} = {formatCurrency(tbData.totalEndingCredit, organization.currency, locale)}
            </span>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs print:hidden">
        <div>
          <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "المستوى الشجري:" : "Hierarchy Level:"}</label>
          <select
            value={selectedLevel}
            onChange={(e) => setSelectedLevel(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-bold focus:outline-none focus:border-[var(--brand)] cursor-pointer"
          >
            <option value="all">{isAr ? "كافة المستويات (شامل)" : "All Levels"}</option>
            <option value="1">{isAr ? "المستوى 1: الحسابات الرئيسية الكبرى" : "Level 1: Main Groups"}</option>
            <option value="2">{isAr ? "المستوى 2: الحسابات العامة" : "Level 2: Control Accounts"}</option>
            <option value="3">{isAr ? "المستوى 3: الحسابات المساعدة" : "Level 3: Sub-Accounts"}</option>
            <option value="4">{isAr ? "المستوى 4: الحسابات الفرعية التفصيلية" : "Level 4: Detailed Postable"}</option>
          </select>
        </div>

        <div>
          <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "نوع الحساب:" : "Account Class:"}</label>
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-bold focus:outline-none focus:border-[var(--brand)] cursor-pointer"
          >
            <option value="all">{isAr ? "كافة المجموعات" : "All Classes"}</option>
            <option value="assets">{isAr ? "1. الأصول والموجودات" : "Assets"}</option>
            <option value="liabilities">{isAr ? "2. الخصوم والالتزامات" : "Liabilities"}</option>
            <option value="equity">{isAr ? "3. حقوق الملكية" : "Equity"}</option>
            <option value="revenue">{isAr ? "4. الإيرادات والمبيعات" : "Revenues"}</option>
            <option value="expense">{isAr ? "5. المصروفات والأعباء" : "Expenses"}</option>
          </select>
        </div>

        <div className="sm:col-span-2">
          <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "الفترة الزمنية:" : "Date Range:"}</label>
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

      {/* 6-Column Matrix Table */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="overflow-x-auto">
          <table id="trial-balance-table" className="w-full text-xs text-right border-collapse">
            <thead>
              {/* Group Header */}
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border)] text-center">
                <th colSpan={3} className="p-2 border-l border-[var(--border)] text-right pr-4">
                  {isAr ? "بيانات الحساب الدفتري" : "Account Info"}
                </th>
                <th colSpan={2} className="p-2 border-l border-[var(--border)] bg-[var(--positive-subtle)] text-[var(--positive)] font-bold">
                  {isAr ? "الأرصدة الافتتاحية (Opening)" : "Opening Balances"}
                </th>
                <th colSpan={2} className="p-2 border-l border-[var(--border)] bg-[var(--brand-subtle)] text-[var(--brand)] font-bold">
                  {isAr ? "حركات الفترة (Movements)" : "Period Movements"}
                </th>
                <th colSpan={2} className="p-2 bg-[var(--positive-subtle)] text-[var(--positive)] font-bold">
                  {isAr ? "الأرصدة الختامية (Closing)" : "Closing Balances"}
                </th>
              </tr>

              {/* Sub-Column Header */}
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold border-b border-[var(--border-strong)]">
                <th className="p-3.5 rounded-r-lg font-mono w-24">{isAr ? "كود الحساب" : "Code"}</th>
                <th className="p-3.5 min-w-[200px]">{isAr ? "اسم الحساب" : "Account Name"}</th>
                <th className="p-3.5 text-center w-16 border-l border-[var(--border-strong)]">{isAr ? "المستوى" : "Level"}</th>
                <th className="p-3.5 text-center font-mono w-28 text-[var(--positive)] bg-[var(--positive-subtle)]">{isAr ? "مدين" : "Debit"}</th>
                <th className="p-3.5 text-center font-mono w-28 text-[var(--brand)] bg-[var(--positive-subtle)] border-l border-[var(--border-strong)]">{isAr ? "دائن" : "Credit"}</th>
                <th className="p-3.5 text-center font-mono w-28 text-[var(--positive)] bg-[var(--brand-subtle)]">{isAr ? "مدين" : "Debit"}</th>
                <th className="p-3.5 text-center font-mono w-28 text-[var(--brand)] bg-[var(--brand-subtle)] border-l border-[var(--border-strong)]">{isAr ? "دائن" : "Credit"}</th>
                <th className="p-3.5 text-center font-mono w-32 text-[var(--positive)] bg-[var(--bg-subtle)]">{isAr ? "مدين" : "Debit"}</th>
                <th className="p-3.5 rounded-l-lg text-center font-mono w-32 text-[var(--brand)] bg-[var(--bg-subtle)]">{isAr ? "دائن" : "Credit"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] font-mono">
              {filteredRows.map((r) => {
                const isParent = r.isParent;
                return (
                  <tr
                    key={r.accountCode}
                    className={
                      isParent
                        ? r.level === 1
                          ? "bg-[var(--bg-subtle)] font-black text-[var(--positive)] border-t-2 border-[var(--border)]"
                          : "bg-[var(--bg-subtle)] font-bold text-[var(--text-primary)]"
                        : "hover:bg-[var(--bg-subtle)] transition-colors"
                    }
                  >
                    <td className="p-3 text-[var(--text-secondary)] font-bold">{r.accountCode}</td>
                    <td className="p-3 font-sans" style={{ paddingRight: `${r.level * 14}px` }}>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {isAr ? r.accountNameAr : r.accountNameEn}
                      </span>
                    </td>
                    <td className="p-3 text-center text-[var(--text-secondary)] text-[10px] border-l border-[var(--border)]">
                      مستوى {r.level}
                    </td>

                    {/* Opening Balances */}
                    <td className="p-3 text-center text-[var(--positive)] bg-[var(--positive-subtle)]">
                      {r.openingDebit > 0 ? formatCurrency(r.openingDebit, organization.currency, locale) : "-"}
                    </td>
                    <td className="p-3 text-center text-[var(--brand)] bg-[var(--positive-subtle)] border-l border-[var(--border)]">
                      {r.openingCredit > 0 ? formatCurrency(r.openingCredit, organization.currency, locale) : "-"}
                    </td>

                    {/* Period Movements */}
                    <td className="p-3 text-center text-[var(--text-primary)] bg-[var(--brand-subtle)]">
                      {r.periodDebit > 0 ? formatCurrency(r.periodDebit, organization.currency, locale) : "-"}
                    </td>
                    <td className="p-3 text-center text-[var(--text-primary)] bg-[var(--brand-subtle)] border-l border-[var(--border)]">
                      {r.periodCredit > 0 ? formatCurrency(r.periodCredit, organization.currency, locale) : "-"}
                    </td>

                    {/* Closing Balances */}
                    <td className="p-3 text-center font-bold text-[var(--positive)] bg-[var(--bg-subtle)]">
                      {r.endingDebit > 0 ? formatCurrency(r.endingDebit, organization.currency, locale) : "-"}
                    </td>
                    <td className="p-3 text-center font-bold text-[var(--brand)] bg-[var(--bg-subtle)]">
                      {r.endingCredit > 0 ? formatCurrency(r.endingCredit, organization.currency, locale) : "-"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[var(--bg-subtle)] font-mono font-black text-sm text-[var(--text-primary)] border-t-2 border-[var(--border-strong)]">
                <td colSpan={3} className="p-4 font-sans text-right border-l border-[var(--border)]">
                  {isAr ? "الإجمالي الكلي لميزان المراجعة (Grand Totals):" : "Grand Totals:"}
                </td>
                <td className="p-4 text-center text-[var(--positive)] bg-[var(--positive-subtle)]">
                  {formatCurrency(tbData.totalOpeningDebit, organization.currency, locale)}
                </td>
                <td className="p-4 text-center text-[var(--brand)] bg-[var(--positive-subtle)] border-l border-[var(--border)]">
                  {formatCurrency(tbData.totalOpeningCredit, organization.currency, locale)}
                </td>
                <td className="p-4 text-center text-[var(--text-primary)] bg-[var(--brand-subtle)]">
                  {formatCurrency(tbData.totalPeriodDebit, organization.currency, locale)}
                </td>
                <td className="p-4 text-center text-[var(--text-primary)] bg-[var(--brand-subtle)] border-l border-[var(--border)]">
                  {formatCurrency(tbData.totalPeriodCredit, organization.currency, locale)}
                </td>
                <td className="p-4 text-center text-[var(--positive)] bg-[var(--bg-subtle)]">
                  {formatCurrency(tbData.totalEndingDebit, organization.currency, locale)}
                </td>
                <td className="p-4 text-center text-[var(--brand)] bg-[var(--bg-subtle)]">
                  {formatCurrency(tbData.totalEndingCredit, organization.currency, locale)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Printable Report Footer */}
      <ReportPrintFooter organization={organization} />
    </div>
  );
}
