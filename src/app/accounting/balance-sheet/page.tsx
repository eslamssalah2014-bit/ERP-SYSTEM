"use client";

import React from "react";
import { useERP } from "@/context/erp-context";
import { computeBalanceSheet } from "@/lib/accounting-engine";
import { formatCurrency } from "@/lib/utils";
import { exportTableToExcel } from "@/lib/excel-export";
import { ReportPrintHeader, ReportPrintFooter } from "@/components/ui/ReportPrintHeader";
import TableSkeleton from "@/components/ui/TableSkeleton";
import {
  Scales as Scale,
  Printer,
  CheckCircle as CheckCircle2,
  Warning as AlertTriangle,
  Buildings as Building2,
  Stack as Layers,
  CurrencyDollar as DollarSign,
  DownloadSimple as Download,
} from "@phosphor-icons/react";

export default function BalanceSheetPage() {
  const { accounts, journalEntries, organization, locale, isLoadingData } = useERP();
  const isAr = locale === "ar";

  if (isLoadingData) {
    return <TableSkeleton rows={8} columns={4} summaryCards={3} isAr={isAr} />;
  }

  const {
    currentAssets,
    totalCurrentAssets,
    fixedAssetGroups,
    totalFixedAssetsCost,
    totalAccumulatedDepreciation,
    totalNetFixedAssets,
    otherNonCurrentAssets,
    totalOtherNonCurrentAssets,
    totalAssets,
    currentLiabilities,
    totalCurrentLiabilities,
    nonCurrentLiabilities,
    totalNonCurrentLiabilities,
    totalLiabilities,
    equity,
    totalEquityBeforeProfit,
    netIncome,
    totalEquity,
    totalLiabilitiesAndEquity,
    isBalanced,
  } = computeBalanceSheet(accounts, journalEntries);

  const handleExportExcel = () => {
    exportTableToExcel(
      "balance-sheet-table",
      `الميزانية_العمومية_والمركز_المالي_${new Date().toISOString().split("T")[0]}`
    );
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Printable Report Header */}
      <ReportPrintHeader
        organization={organization}
        reportTitleAr="الميزانية العمومية وقائمة المركز المالي الرسمية"
        reportTitleEn="Official Balance Sheet & Statement of Financial Position"
        locale={locale}
        extraMeta={isBalanced ? "الميزانية متزنة تماماً" : "تنبيه: ميزانية غير متزنة"}
      />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)] print:hidden">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <Scale className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "الميزانية العمومية وقائمة المركز المالي (Balance Sheet)" : "Balance Sheet & Financial Position"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? "المركز المالي الشامل مع خصم مجمع الإهلاك (Contra Asset) من الأصول الثابتة لاحتساب صافي القيمة الدفترية"
              : "Complete balance sheet deducting Contra-Asset Accumulated Depreciation from Fixed Assets to calculate Net Book Value"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-2 px-3.5 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-[var(--positive)]" />
            <span>{isAr ? "تصدير Excel (XLSX)" : "Export Excel"}</span>
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? "طباعة الميزانية" : "Print Balance Sheet"}</span>
          </button>
        </div>
      </div>

      {/* Balancing Status Banner */}
      <div className={"p-4 rounded-[var(--radius-md)] border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs font-bold " + (
        isBalanced
          ? "bg-[var(--positive-subtle)] border-[var(--border-strong)] text-[var(--positive)]"
          : "bg-[var(--negative-subtle)] border-[var(--negative)] text-[var(--negative)]"
      )}>
        <div className="flex items-center gap-2">
          {isBalanced ? <CheckCircle2 className="w-5 h-5 flex-shrink-0" /> : <AlertTriangle className="w-5 h-5 flex-shrink-0" />}
          <div>
            <span className="text-sm block font-black">
              {isBalanced
                ? (isAr ? "✓ معادلة المركز المالي متطابقة تماماً (صافي الأصول = الخصوم + حقوق الملكية)" : "✓ Balance Sheet Equation Holds (Net Assets = Liabilities + Equity)")
                : (isAr ? "⚠️ يوجد عدم اتزان في معادلة المركز المالي" : "⚠️ Balance Sheet Imbalance")}
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] font-normal">
              {isAr
                ? "تم احتساب مجمع الإهلاك كحساب مدين/دائن عكسي مخصوم من تكلفة الأصل"
                : "Accumulated depreciation is correctly deducted as a contra asset from asset cost"}
            </span>
          </div>
        </div>
        <div className="font-mono text-sm sm:text-base font-black bg-[var(--bg-subtle)] px-4 py-2 rounded-[var(--radius-sm)] border border-[var(--border)]">
          <span className="text-[var(--positive)]">{formatCurrency(totalAssets, organization.currency, locale)}</span>
          <span className="text-[var(--text-secondary)] mx-2">=</span>
          <span className="text-[var(--brand)]">{formatCurrency(totalLiabilitiesAndEquity, organization.currency, locale)}</span>
        </div>
      </div>

      {/* KPI Metric Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-[var(--text-secondary)] block text-[11px] font-medium">{isAr ? "الأصول المتداولة:" : "Current Assets:"}</span>
          <span className="text-lg font-black font-mono text-[var(--positive)] mt-1 block">
            {formatCurrency(totalCurrentAssets, organization.currency, locale)}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-[var(--text-secondary)] block text-[11px] font-medium">{isAr ? "صافي الأصول الثابتة:" : "Net Fixed Assets:"}</span>
          <span className="text-lg font-black font-mono text-[var(--positive)] mt-1 block">
            {formatCurrency(totalNetFixedAssets, organization.currency, locale)}
          </span>
          <span className="text-[10px] text-[var(--text-secondary)] block mt-0.5 font-mono">
            {isAr ? `(تكلفة: ${formatCurrency(totalFixedAssetsCost, organization.currency, locale)} - إهلاك: ${formatCurrency(totalAccumulatedDepreciation, organization.currency, locale)})` : `(Cost - Depr)`}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-[var(--text-secondary)] block text-[11px] font-medium">{isAr ? "إجمالي الخصوم والالتزامات:" : "Total Liabilities:"}</span>
          <span className="text-lg font-black font-mono text-[var(--negative)] mt-1 block">
            {formatCurrency(totalLiabilities, organization.currency, locale)}
          </span>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
          <span className="text-[var(--text-secondary)] block text-[11px] font-medium">{isAr ? "إجمالي حقوق الملكية:" : "Total Equity:"}</span>
          <span className="text-lg font-black font-mono text-[var(--brand)] mt-1 block">
            {formatCurrency(totalEquity, organization.currency, locale)}
          </span>
        </div>
      </div>

      {/* Main Two-Column Structure */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ========================================== */}
        {/* ASSETS COLUMN */}
        {/* ========================================== */}
        <div className="space-y-6">
          {/* 1. Current Assets */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h3 className="text-sm font-bold text-[var(--positive)] flex items-center gap-2">
                <Layers className="w-4 h-4" />
                <span>{isAr ? "1. الأصول المتداولة (Current Assets)" : "1. Current Assets"}</span>
              </h3>
              <span className="font-mono text-xs font-bold text-[var(--positive)]">
                {formatCurrency(totalCurrentAssets, organization.currency, locale)}
              </span>
            </div>

            <div className="space-y-1 text-xs">
              {currentAssets.length === 0 ? (
                <div className="p-3 text-center text-[var(--text-secondary)] font-medium">
                  {isAr ? "لا توجد أصول متداولة مسجلة" : "No current assets"}
                </div>
              ) : (
                currentAssets.map(acc => (
                  <div key={acc.id} className="flex justify-between py-1.5 px-2 rounded-lg hover:bg-[var(--bg-subtle)] border-b border-[var(--border)]">
                    <span className="text-[var(--text-primary)]">
                      <span className="font-mono text-[var(--text-secondary)] ml-2">{acc.code}</span>
                      <span>{isAr ? acc.nameAr : acc.nameEn}</span>
                    </span>
                    <span className={"font-mono font-bold " + (acc.balance < 0 ? "text-[var(--negative)]" : "text-[var(--text-primary)]")}>
                      {formatCurrency(acc.balance, organization.currency, locale)}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-between font-bold pt-3 text-[var(--positive)] text-xs border-t border-[var(--border)]">
              <span>{isAr ? "مجموع الأصول المتداولة:" : "Subtotal Current Assets:"}</span>
              <span className="font-mono text-sm">{formatCurrency(totalCurrentAssets, organization.currency, locale)}</span>
            </div>
          </div>

          {/* 2. Fixed Assets & Contra Depreciation Matrix */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--positive)] flex items-center gap-2">
                  <Building2 className="w-4 h-4" />
                  <span>{isAr ? "2. الأصول غير المتداولة والثابتة (Fixed Assets & Depreciation)" : "2. Fixed Assets & Depreciation"}</span>
                </h3>
                <span className="text-[11px] text-[var(--text-secondary)] block mt-0.5">
                  {isAr ? "صافي القيمة الدفترية = تكلفة الأصل التاريخية - مجمع الإهلاك" : "Net Book Value = Asset Cost - Accumulated Depreciation"}
                </span>
              </div>
              <span className="font-mono text-xs font-bold text-[var(--positive)]">
                {formatCurrency(totalNetFixedAssets, organization.currency, locale)}
              </span>
            </div>

            {/* Matrix Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right border-collapse">
                <thead>
                  <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border)]">
                    <th className="p-2.5 font-sans">{isAr ? "بند الأصل الثابت" : "Asset Group"}</th>
                    <th className="p-2.5 text-center font-mono">{isAr ? "التكلفة (Dr)" : "Cost"}</th>
                    <th className="p-2.5 text-center font-mono text-[var(--negative)]">{isAr ? "(-) مجمع الإهلاك (Cr)" : "(-) Acc. Depr"}</th>
                    <th className="p-2.5 text-left font-mono text-[var(--positive)]">{isAr ? "صافي القيمة الدفترية" : "Net Value"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] font-mono">
                  {fixedAssetGroups.map((g) => (
                    <tr key={g.key} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="p-2.5 font-sans font-medium text-[var(--text-primary)]">
                        <div className="flex flex-col">
                          <span>{isAr ? g.nameAr : g.nameEn}</span>
                          <span className="text-[10px] text-[var(--text-secondary)] font-mono">
                            {g.costCode} {g.depreciationCode ? `| ${g.depreciationCode}` : ""}
                          </span>
                        </div>
                      </td>
                      <td className="p-2.5 text-center font-bold text-[var(--text-primary)]">
                        {formatCurrency(g.costBalance, organization.currency, locale)}
                      </td>
                      <td className="p-2.5 text-center font-bold text-[var(--negative)]/90">
                        {g.depreciationBalance > 0 ? `-${formatCurrency(g.depreciationBalance, organization.currency, locale)}` : "-"}
                      </td>
                      <td className="p-2.5 text-left font-bold text-[var(--positive)]">
                        {formatCurrency(g.netBookValue, organization.currency, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] font-mono font-bold text-xs border-t-2 border-[var(--border-strong)]">
                    <td className="p-2.5 font-sans text-[var(--text-primary)]">{isAr ? "إجمالي الأصول الثابتة:" : "Total Fixed Assets:"}</td>
                    <td className="p-2.5 text-center text-[var(--text-primary)]">{formatCurrency(totalFixedAssetsCost, organization.currency, locale)}</td>
                    <td className="p-2.5 text-center text-[var(--negative)]">-{formatCurrency(totalAccumulatedDepreciation, organization.currency, locale)}</td>
                    <td className="p-2.5 text-left text-[var(--positive)] text-sm font-black">{formatCurrency(totalNetFixedAssets, organization.currency, locale)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Other non-current assets if any */}
            {otherNonCurrentAssets.length > 0 && (
              <div className="pt-2 space-y-1 text-xs border-t border-[var(--border)]">
                <span className="text-[11px] font-bold text-[var(--text-secondary)] block mb-1">{isAr ? "أصول غير متداولة أخرى:" : "Other Non Current Assets:"}</span>
                {otherNonCurrentAssets.map(acc => (
                  <div key={acc.id} className="flex justify-between py-1 px-2 border-b border-[var(--border)]">
                    <span className="text-[var(--text-primary)]">{acc.code} - {isAr ? acc.nameAr : acc.nameEn}</span>
                    <span className="font-mono font-bold text-[var(--text-primary)]">{formatCurrency(acc.balance, organization.currency, locale)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Total Net Assets Grand Summary */}
          <div className="bg-[var(--bg-surface)] border-2 border-[var(--border-strong)] rounded-[var(--radius-md)] p-5 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-[var(--text-primary)] block">{isAr ? "إجمالي صافي الأصول والموجودات:" : "TOTAL NET ASSETS:"}</span>
              <span className="text-[11px] text-[var(--positive)] block mt-0.5">
                {isAr ? "الأصول المتداولة + صافي الأصول الثابتة" : "Current Assets + Net Fixed Assets"}
              </span>
            </div>
            <span className="text-xl font-black font-mono text-[var(--positive)]">
              {formatCurrency(totalAssets, organization.currency, locale)}
            </span>
          </div>
        </div>

        {/* ========================================== */}
        {/* LIABILITIES & EQUITY COLUMN */}
        {/* ========================================== */}
        <div className="space-y-6">
          {/* 1. Liabilities */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h3 className="text-sm font-bold text-[var(--negative)] flex items-center gap-2">
                <DollarSign className="w-4 h-4" />
                <span>{isAr ? "1. الخصوم والالتزامات (Liabilities)" : "1. Liabilities"}</span>
              </h3>
              <span className="font-mono text-xs font-bold text-[var(--negative)]">
                {formatCurrency(totalLiabilities, organization.currency, locale)}
              </span>
            </div>

            {/* Current Liabilities */}
            <div className="space-y-2 text-xs">
              <span className="text-[11px] font-bold text-[var(--text-secondary)] block">{isAr ? "أ. الخصوم المتداولة (قصيرة الأجل):" : "A. Current Liabilities:"}</span>
              {currentLiabilities.length === 0 ? (
                <div className="p-2 text-center text-[var(--text-secondary)] font-medium">
                  {isAr ? "لا توجد التزامات متداولة" : "No current liabilities"}
                </div>
              ) : (
                currentLiabilities.map(acc => (
                  <div key={acc.id} className="flex justify-between py-1.5 px-2 rounded-lg hover:bg-[var(--bg-subtle)] border-b border-[var(--border)]">
                    <span className="text-[var(--text-primary)]">
                      <span className="font-mono text-[var(--text-secondary)] ml-2">{acc.code}</span>
                      <span>{isAr ? acc.nameAr : acc.nameEn}</span>
                    </span>
                    <span className={"font-mono font-bold " + (acc.balance < 0 ? "text-[var(--warning)]" : "text-[var(--text-primary)]")}>
                      {formatCurrency(acc.balance, organization.currency, locale)}
                    </span>
                  </div>
                ))
              )}
              <div className="flex justify-between font-bold pt-1 text-[var(--negative)] text-xs">
                <span>{isAr ? "مجموع الخصوم المتداولة:" : "Subtotal Current Liabilities:"}</span>
                <span className="font-mono">{formatCurrency(totalCurrentLiabilities, organization.currency, locale)}</span>
              </div>
            </div>

            {/* Non-Current Liabilities */}
            {nonCurrentLiabilities.length > 0 && (
              <div className="space-y-2 text-xs pt-3 border-t border-[var(--border)]">
                <span className="text-[11px] font-bold text-[var(--text-secondary)] block">{isAr ? "ب. الخصوم غير المتداولة (طويلة الأجل):" : "B. Non-Current Liabilities:"}</span>
                {nonCurrentLiabilities.map(acc => (
                  <div key={acc.id} className="flex justify-between py-1.5 px-2 rounded-lg hover:bg-[var(--bg-subtle)] border-b border-[var(--border)]">
                    <span className="text-[var(--text-primary)]">
                      <span className="font-mono text-[var(--text-secondary)] ml-2">{acc.code}</span>
                      <span>{isAr ? acc.nameAr : acc.nameEn}</span>
                    </span>
                    <span className={"font-mono font-bold " + (acc.balance < 0 ? "text-[var(--warning)]" : "text-[var(--text-primary)]")}>
                      {formatCurrency(acc.balance, organization.currency, locale)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between font-bold pt-1 text-[var(--negative)] text-xs">
                  <span>{isAr ? "مجموع الخصوم غير المتداولة:" : "Subtotal Non-Current Liabilities:"}</span>
                  <span className="font-mono">{formatCurrency(totalNonCurrentLiabilities, organization.currency, locale)}</span>
                </div>
              </div>
            )}

            <div className="flex justify-between font-bold pt-3 text-[var(--negative)] text-xs border-t border-[var(--border)]">
              <span>{isAr ? "إجمالي الخصوم والالتزامات:" : "Total Liabilities:"}</span>
              <span className="font-mono text-sm">{formatCurrency(totalLiabilities, organization.currency, locale)}</span>
            </div>
          </div>

          {/* 2. Equity */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h3 className="text-sm font-bold text-[var(--brand)] flex items-center gap-2">
                <Scale className="w-4 h-4" />
                <span>{isAr ? "2. حقوق الملكية ورأس المال (Equity)" : "2. Owner's Equity"}</span>
              </h3>
              <span className="font-mono text-xs font-bold text-[var(--brand)]">
                {formatCurrency(totalEquity, organization.currency, locale)}
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              {equity.map(acc => (
                <div key={acc.id} className="flex justify-between py-1.5 px-2 rounded-lg hover:bg-[var(--bg-subtle)] border-b border-[var(--border)]">
                  <span className="text-[var(--text-primary)]">
                    <span className="font-mono text-[var(--text-secondary)] ml-2">{acc.code}</span>
                    <span>{isAr ? acc.nameAr : acc.nameEn}</span>
                  </span>
                  <span className={"font-mono font-bold " + (acc.balance < 0 ? "text-[var(--warning)]" : "text-[var(--text-primary)]")}>
                    {formatCurrency(acc.balance, organization.currency, locale)}
                  </span>
                </div>
              ))}

              {/* Current Period Net Income from P&L */}
              <div className="flex justify-between py-2 px-2 bg-[var(--positive-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-[var(--positive)] font-bold">
                <span>{isAr ? "صافي أرباح / (خسائر) الفترة الحالية من قائمة الدخل" : "Current Period Net Income (from P&L)"}</span>
                <span className="font-mono">{formatCurrency(netIncome, organization.currency, locale)}</span>
              </div>
            </div>

            <div className="flex justify-between font-bold pt-3 text-[var(--brand)] text-xs border-t border-[var(--border)]">
              <span>{isAr ? "إجمالي حقوق الملكية:" : "Total Owner's Equity:"}</span>
              <span className="font-mono text-sm">{formatCurrency(totalEquity, organization.currency, locale)}</span>
            </div>
          </div>

          {/* Total Liabilities & Equity Grand Summary */}
          <div className="bg-[var(--bg-surface)] border-2 border-[var(--border-strong)] rounded-[var(--radius-md)] p-5 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-[var(--text-primary)] block">{isAr ? "إجمالي الخصوم وحقوق الملكية:" : "TOTAL LIABILITIES & EQUITY:"}</span>
              <span className="text-[11px] text-[var(--brand)] block mt-0.5">
                {isAr ? "الخصوم + حقوق الملكية + صافي الربح" : "Liabilities + Equity + Net Profit"}
              </span>
            </div>
            <span className="text-xl font-black font-mono text-[var(--brand)]">
              {formatCurrency(totalLiabilitiesAndEquity, organization.currency, locale)}
            </span>
          </div>
        </div>
      </div>

      {/* Hidden/Exportable Standard Table for Excel Engine & Official Print */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden mt-8">
        <div className="overflow-x-auto">
          <table id="balance-sheet-table" className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold border-b border-[var(--border-strong)]">
                <th className="p-3.5 w-32 font-mono">{isAr ? "كود الحساب" : "Code"}</th>
                <th className="p-3.5">{isAr ? "البند المحاسبي / بيان المركز المالي" : "Financial Position Item"}</th>
                <th className="p-3.5 text-left font-mono w-40">{isAr ? "المبلغ الجزئي" : "Amount"}</th>
                <th className="p-3.5 text-left font-mono w-44">{isAr ? "المبلغ الإجمالي" : "Total"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] font-mono">
              {/* ASSETS */}
              <tr className="bg-[var(--positive-subtle)] font-bold text-[var(--positive)] text-sm font-sans">
                <td colSpan={4} className="p-3.5">
                  {isAr ? "أولاً: الأصول والموجودات (Assets)" : "I. Assets"}
                </td>
              </tr>
              <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--positive)] font-sans">
                <td colSpan={4} className="p-2.5 pr-6">
                  {isAr ? "1. الأصول المتداولة (Current Assets)" : "1. Current Assets"}
                </td>
              </tr>
              {currentAssets.map(acc => (
                <tr key={acc.id} className="hover:bg-[var(--bg-subtle)]">
                  <td className="p-2.5 text-[var(--text-secondary)]">{acc.code}</td>
                  <td className="p-2.5 font-sans text-[var(--text-primary)]">{isAr ? acc.nameAr : acc.nameEn}</td>
                  <td className="p-2.5 text-left text-[var(--text-primary)]">{formatCurrency(acc.balance, organization.currency, locale)}</td>
                  <td className="p-2.5 text-left text-[var(--text-secondary)]">-</td>
                </tr>
              ))}
              <tr className="bg-[var(--bg-surface)] font-bold text-[var(--positive)] border-t border-[var(--border)]">
                <td colSpan={3} className="p-2.5 font-sans text-right">{isAr ? "إجمالي الأصول المتداولة:" : "Total Current Assets:"}</td>
                <td className="p-2.5 text-left">{formatCurrency(totalCurrentAssets, organization.currency, locale)}</td>
              </tr>

              <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--positive)] font-sans">
                <td colSpan={4} className="p-2.5 pr-6">
                  {isAr ? "2. الأصول الثابتة وصافي القيمة الدفترية (Fixed Assets Net NBV)" : "2. Net Fixed Assets"}
                </td>
              </tr>
              {fixedAssetGroups.map(group => (
                <tr key={group.key} className="hover:bg-[var(--bg-subtle)]">
                  <td className="p-2.5 text-[var(--text-secondary)]">{group.costCode}</td>
                  <td className="p-2.5 font-sans text-[var(--text-primary)]">
                    {isAr ? group.nameAr : group.nameEn}
                    {group.depreciationBalance > 0 && (
                      <span className="text-[11px] text-[var(--text-secondary)] block font-mono">
                        (تكلفة: {formatCurrency(group.costBalance, organization.currency, locale)} - مجمع إهلاك: {formatCurrency(group.depreciationBalance, organization.currency, locale)})
                      </span>
                    )}
                  </td>
                  <td className="p-2.5 text-left text-[var(--text-primary)]">{formatCurrency(group.netBookValue, organization.currency, locale)}</td>
                  <td className="p-2.5 text-left text-[var(--text-secondary)]">-</td>
                </tr>
              ))}
              <tr className="bg-[var(--bg-surface)] font-bold text-[var(--positive)] border-t border-[var(--border)]">
                <td colSpan={3} className="p-2.5 font-sans text-right">{isAr ? "صافي الأصول الثابتة:" : "Total Net Fixed Assets:"}</td>
                <td className="p-2.5 text-left">{formatCurrency(totalNetFixedAssets, organization.currency, locale)}</td>
              </tr>

              {otherNonCurrentAssets.length > 0 && (
                <>
                  <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--positive)] font-sans">
                    <td colSpan={4} className="p-2.5 pr-6">
                      {isAr ? "3. أصول غير متداولة أخرى" : "3. Other Non-Current Assets"}
                    </td>
                  </tr>
                  {otherNonCurrentAssets.map(acc => (
                    <tr key={acc.id} className="hover:bg-[var(--bg-subtle)]">
                      <td className="p-2.5 text-[var(--text-secondary)]">{acc.code}</td>
                      <td className="p-2.5 font-sans text-[var(--text-primary)]">{isAr ? acc.nameAr : acc.nameEn}</td>
                      <td className="p-2.5 text-left text-[var(--text-primary)]">{formatCurrency(acc.balance, organization.currency, locale)}</td>
                      <td className="p-2.5 text-left text-[var(--text-secondary)]">-</td>
                    </tr>
                  ))}
                </>
              )}

              <tr className="bg-[var(--positive-subtle)] font-black text-[var(--positive)] text-sm border-t-2 border-b-2 border-[var(--border-strong)]">
                <td colSpan={3} className="p-3.5 font-sans text-right">{isAr ? "إجمالي الأصول والموجودات (Total Assets):" : "TOTAL ASSETS:"}</td>
                <td className="p-3.5 text-left">{formatCurrency(totalAssets, organization.currency, locale)}</td>
              </tr>

              {/* LIABILITIES */}
              <tr className="bg-[var(--brand-subtle)] font-bold text-[var(--brand)] text-sm font-sans">
                <td colSpan={4} className="p-3.5">
                  {isAr ? "ثانياً: الخصوم والالتزامات (Liabilities)" : "II. Liabilities"}
                </td>
              </tr>
              <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--brand)] font-sans">
                <td colSpan={4} className="p-2.5 pr-6">
                  {isAr ? "1. الالتزامات المتداولة (قصيرة الأجل)" : "1. Current Liabilities"}
                </td>
              </tr>
              {currentLiabilities.map(acc => (
                <tr key={acc.id} className="hover:bg-[var(--bg-subtle)]">
                  <td className="p-2.5 text-[var(--text-secondary)]">{acc.code}</td>
                  <td className="p-2.5 font-sans text-[var(--text-primary)]">{isAr ? acc.nameAr : acc.nameEn}</td>
                  <td className="p-2.5 text-left text-[var(--text-primary)]">{formatCurrency(acc.balance, organization.currency, locale)}</td>
                  <td className="p-2.5 text-left text-[var(--text-secondary)]">-</td>
                </tr>
              ))}
              <tr className="bg-[var(--bg-surface)] font-bold text-[var(--brand)] border-t border-[var(--border)]">
                <td colSpan={3} className="p-2.5 font-sans text-right">{isAr ? "إجمالي الخصوم المتداولة:" : "Total Current Liabilities:"}</td>
                <td className="p-2.5 text-left">{formatCurrency(totalCurrentLiabilities, organization.currency, locale)}</td>
              </tr>

              {nonCurrentLiabilities.length > 0 && (
                <>
                  <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--brand)] font-sans">
                    <td colSpan={4} className="p-2.5 pr-6">
                      {isAr ? "2. الالتزامات طويلة الأجل (غير المتداولة)" : "2. Non-Current Liabilities"}
                    </td>
                  </tr>
                  {nonCurrentLiabilities.map(acc => (
                    <tr key={acc.id} className="hover:bg-[var(--bg-subtle)]">
                      <td className="p-2.5 text-[var(--text-secondary)]">{acc.code}</td>
                      <td className="p-2.5 font-sans text-[var(--text-primary)]">{isAr ? acc.nameAr : acc.nameEn}</td>
                      <td className="p-2.5 text-left text-[var(--text-primary)]">{formatCurrency(acc.balance, organization.currency, locale)}</td>
                      <td className="p-2.5 text-left text-[var(--text-secondary)]">-</td>
                    </tr>
                  ))}
                  <tr className="bg-[var(--bg-surface)] font-bold text-[var(--brand)] border-t border-[var(--border)]">
                    <td colSpan={3} className="p-2.5 font-sans text-right">{isAr ? "إجمالي الالتزامات غير المتداولة:" : "Total Non-Current Liabilities:"}</td>
                    <td className="p-2.5 text-left">{formatCurrency(totalNonCurrentLiabilities, organization.currency, locale)}</td>
                  </tr>
                </>
              )}

              <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--brand)] border-t border-[var(--border-strong)]">
                <td colSpan={3} className="p-3 font-sans text-right">{isAr ? "إجمالي الخصوم والالتزامات:" : "Total Liabilities:"}</td>
                <td className="p-3 text-left">{formatCurrency(totalLiabilities, organization.currency, locale)}</td>
              </tr>

              {/* EQUITY */}
              <tr className="bg-[var(--brand-subtle)] font-bold text-[var(--brand)] text-sm font-sans">
                <td colSpan={4} className="p-3.5">
                  {isAr ? "ثالثاً: حقوق الملكية (Owner's Equity)" : "III. Owner's Equity"}
                </td>
              </tr>
              {equity.map(acc => (
                <tr key={acc.id} className="hover:bg-[var(--bg-subtle)]">
                  <td className="p-2.5 text-[var(--text-secondary)]">{acc.code}</td>
                  <td className="p-2.5 font-sans text-[var(--text-primary)]">{isAr ? acc.nameAr : acc.nameEn}</td>
                  <td className="p-2.5 text-left text-[var(--text-primary)]">{formatCurrency(acc.balance, organization.currency, locale)}</td>
                  <td className="p-2.5 text-left text-[var(--text-secondary)]">-</td>
                </tr>
              ))}
              <tr className="bg-[var(--positive-subtle)] font-bold text-[var(--positive)]">
                <td className="p-2.5 text-[var(--text-secondary)]">P&L</td>
                <td className="p-2.5 font-sans">{isAr ? "صافي أرباح / (خسائر) الفترة الحالية" : "Current Period Net Income"}</td>
                <td className="p-2.5 text-left">{formatCurrency(netIncome, organization.currency, locale)}</td>
                <td className="p-2.5 text-left text-[var(--text-secondary)]">-</td>
              </tr>
              <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--brand)] border-t border-[var(--border-strong)]">
                <td colSpan={3} className="p-3 font-sans text-right">{isAr ? "إجمالي حقوق الملكية:" : "Total Owner's Equity:"}</td>
                <td className="p-3 text-left">{formatCurrency(totalEquity, organization.currency, locale)}</td>
              </tr>

              {/* TOTAL LIABILITIES & EQUITY */}
              <tr className="bg-[var(--brand-subtle)] font-black text-[var(--brand)] text-sm border-t-2 border-b-2 border-[var(--border-strong)]">
                <td colSpan={3} className="p-3.5 font-sans text-right">{isAr ? "إجمالي الخصوم وحقوق الملكية (Total Liabilities & Equity):" : "TOTAL LIABILITIES & EQUITY:"}</td>
                <td className="p-3.5 text-left">{formatCurrency(totalLiabilitiesAndEquity, organization.currency, locale)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Printable Report Footer */}
      <ReportPrintFooter organization={organization} />
    </div>
  );
}

