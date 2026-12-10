"use client";

import React from "react";
import { useERP } from "@/context/erp-context";
import { computeIncomeStatement } from "@/lib/accounting-engine";
import { formatCurrency } from "@/lib/utils";
import { exportTableToExcel } from "@/lib/excel-export";
import { ReportPrintHeader, ReportPrintFooter } from "@/components/ui/ReportPrintHeader";
import TableSkeleton from "@/components/ui/TableSkeleton";
import {
  TrendUp as TrendingUp,
  Printer,
  Package,
  ArrowDownRight,
  Stack as Layers,
  FileText,
  DownloadSimple as Download,
} from "@phosphor-icons/react";

export default function IncomeStatementPage() {
  const { accounts, journalEntries, products, purchaseInvoices, purchaseReturns, stockMovements, organization, locale, isLoadingData } = useERP();
  const isAr = locale === "ar";

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={4} summaryCards={3} isAr={isAr} />;
  }

  const {
    revenues, cogs, expenses, totalRevenue, totalCOGS, grossProfit,
    totalExpenses, netIncome, openingInventoryValue, grossPurchasesValue, purchaseReturnsValue, purchasesValue,
    inventoryAdjustmentNet, closingInventoryValue, glInventoryBalance, inventoryGlDifference, periodicCOGS
  } = computeIncomeStatement(accounts, journalEntries, products, purchaseInvoices, stockMovements, { purchaseReturns });

  const handleExportExcel = () => {
    exportTableToExcel("income-statement-table", {
      filename: `قائمة_الدخل_والأرباح_والخسائر_${new Date().toISOString().split("T")[0]}`,
      sheetName: isAr ? "قائمة الدخل" : "Income Statement"
    });
  };

  return (
    <div className="space-y-6">
      {/* Printable Report Header */}
      <ReportPrintHeader
        organization={organization}
        reportTitleAr="قائمة الدخل والأرباح والخسائر الرسمية (P&L)"
        reportTitleEn="Official Income Statement (Profit & Loss)"
        locale={locale}
        extraMeta="تقرير الأداء المالي النهائي"
      />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)] print:hidden">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <TrendingUp className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "قائمة الدخل والأرباح والخسائر (Income Statement / P&L)" : "Income Statement (P&L)"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? "تقرير الأداء المالي وصافي الربح التشغيلي للفترة مع معادلة احتساب تكلفة المبيعات الدورية"
              : "Financial performance, gross margin, operating profit, and periodic COGS breakdown"}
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
            <span>{isAr ? "طباعة التقرير" : "Print P&L"}</span>
          </button>
        </div>
      </div>

      {/* Net Profit / Loss Highlight Card */}
      <div className={`p-6 rounded-[var(--radius-md)] border flex items-center justify-between transition-all ${
        netIncome > 0
          ? "bg-[var(--bg-surface)] border-[var(--border-strong)]"
          : netIncome < 0
          ? "bg-[var(--bg-surface)] border-[var(--negative)]"
          : "bg-[var(--bg-surface)] border-[var(--border)]"
      }`}>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[var(--text-secondary)] block">
              {isAr ? "صافي الربح / الخسارة (Net Profit / Loss):" : "Net Profit / Loss:"}
            </span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
              netIncome > 0
                ? "bg-[var(--positive-subtle)] text-[var(--positive)] border-[var(--border-strong)]"
                : netIncome < 0
                ? "bg-[var(--negative-subtle)] text-[var(--negative)] border-[var(--negative)]"
                : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-strong)]"
            }`}>
              {netIncome > 0
                ? (isAr ? "ربح / Profit" : "Profit")
                : netIncome < 0
                ? (isAr ? "خسارة / Loss" : "Loss")
                : (isAr ? "متعادل / Neutral" : "Neutral")}
            </span>
          </div>
          <span className={`text-3xl font-black font-mono mt-1.5 block ${
            netIncome > 0
              ? "text-[var(--positive)]"
              : netIncome < 0
              ? "text-[var(--negative)]"
              : "text-[var(--text-primary)]"
          }`}>
            {formatCurrency(netIncome, organization.currency, locale)}
          </span>
        </div>
        <div className="text-left">
          <span className="text-xs font-bold text-[var(--text-secondary)] block">{isAr ? "مجمل الربح (Gross Profit):" : "Gross Profit:"}</span>
          <span className="text-xl font-black text-[var(--text-primary)] font-mono mt-1 block">
            {formatCurrency(grossProfit, organization.currency, locale)}
          </span>
        </div>
      </div>

      {/* Periodic Inventory COGS Analysis Card */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 space-y-3">
        <h3 className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2">
          <Package className="w-4 h-4 text-[var(--positive)]" />
          <span>{isAr ? "تحليل تكلفة البضاعة المباعة الدوري (Periodic Inventory COGS Model)" : "Periodic Inventory Valuation Breakdown"}</span>
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div className="bg-[var(--bg-subtle)] p-3.5 rounded-[var(--radius-md)] border border-[var(--border)]">
            <span className="text-[var(--text-secondary)] block text-[11px] font-medium">
              {isAr ? "مخزون أول المدة (من القيد الافتتاحي):" : "Opening Stock (from Opening Entry):"}
            </span>
            <span className="text-sm font-black font-mono text-[var(--positive)] mt-1 block">
              {formatCurrency(openingInventoryValue, organization.currency, locale)}
            </span>
            <span className="text-[10px] text-[var(--text-secondary)] block mt-0.5">
              {isAr ? "حساب 1103 (قيد أول المدة)" : "GL 1103 Opening Entry"}
            </span>
          </div>

          <div className="bg-[var(--bg-subtle)] p-3.5 rounded-[var(--radius-md)] border border-[var(--border)]">
            <span className="text-[var(--text-secondary)] block text-[11px] font-medium">{isAr ? "(+) صافي المشتريات:" : "(+) Net Purchases:"}</span>
            <span className="text-sm font-black font-mono text-[var(--brand)] mt-1 block">
              +{formatCurrency(purchasesValue, organization.currency, locale)}
            </span>
            {purchaseReturnsValue > 0 && (
              <span className="text-[10px] text-[var(--text-secondary)] block mt-0.5">
                {isAr
                  ? `(${formatCurrency(grossPurchasesValue, organization.currency, locale)} - مرتجع ${formatCurrency(purchaseReturnsValue, organization.currency, locale)})`
                  : `(${formatCurrency(grossPurchasesValue, organization.currency, locale)} - returns ${formatCurrency(purchaseReturnsValue, organization.currency, locale)})`}
              </span>
            )}
          </div>

          <div className="bg-[var(--bg-subtle)] p-3.5 rounded-[var(--radius-md)] border border-[var(--border)]">
            <span className="text-[var(--text-secondary)] block text-[11px] font-medium">{isAr ? "(±) تسويات المخزون:" : "(±) Stock Adjustments:"}</span>
            <span className={`text-sm font-black font-mono mt-1 block ${inventoryAdjustmentNet >= 0 ? "text-[var(--positive)]" : "text-[var(--negative)]"}`}>
              {inventoryAdjustmentNet >= 0 ? "+" : ""}{formatCurrency(inventoryAdjustmentNet, organization.currency, locale)}
            </span>
            <span className="text-[10px] text-[var(--text-secondary)] block mt-0.5">
              {isAr ? "فروق وأرباح/عجز الجرد" : "Inventory gains / shrinkage"}
            </span>
          </div>

          <div className="bg-[var(--bg-subtle)] p-3.5 rounded-[var(--radius-md)] border border-[var(--border)]">
            <span className="text-[var(--text-secondary)] block text-[11px] font-medium">{isAr ? "(-) مخزون آخر المدة (الفعلي):" : "(-) Actual Closing Stock:"}</span>
            <span className="text-sm font-black font-mono text-[var(--warning)] mt-1 block">
              -{formatCurrency(closingInventoryValue, organization.currency, locale)}
            </span>
            <span className="text-[10px] text-[var(--text-secondary)] block mt-0.5">
              {Math.abs(inventoryGlDifference) > 0.01
                ? (isAr
                    ? `فرق عن الأستاذ العام (${formatCurrency(glInventoryBalance, organization.currency, locale)}): ${formatCurrency(inventoryGlDifference, organization.currency, locale)}`
                    : `Diff vs GL: ${formatCurrency(inventoryGlDifference, organization.currency, locale)}`)
                : (isAr ? "مطابق للأستاذ العام ✓" : "Matches GL ✓")}
            </span>
          </div>

          <div className="bg-[var(--bg-subtle)] p-3.5 rounded-[var(--radius-md)] border border-[var(--border)]">
            <span className="text-[var(--positive)] block text-[11px] font-bold">{isAr ? "(=) تكلفة المبيعات المحتسبة:" : "(=) Resulting Periodic COGS:"}</span>
            <span className="text-sm font-black font-mono text-[var(--positive)] mt-1 block">
              {formatCurrency(periodicCOGS, organization.currency, locale)}
            </span>
            <span className="text-[10px] text-[var(--text-secondary)] block mt-0.5">
              {isAr ? `حساب 5101001: ${formatCurrency(totalCOGS, organization.currency, locale)}` : `GL COGS: ${formatCurrency(totalCOGS, organization.currency, locale)}`}
            </span>
          </div>
        </div>
      </div>

      {/* P&L Statement Comprehensive Table (Exportable & Printable) */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="overflow-x-auto">
          <table id="income-statement-table" className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold border-b border-[var(--border-strong)]">
                <th className="p-3.5 w-32 font-mono">{isAr ? "كود الحساب" : "Code"}</th>
                <th className="p-3.5">{isAr ? "البند المحاسبي / بيان قائمة الدخل" : "P&L Line Item"}</th>
                <th className="p-3.5 text-left font-mono w-40">{isAr ? "المبلغ الجزئي" : "Amount"}</th>
                <th className="p-3.5 text-left font-mono w-44">{isAr ? "المبلغ الإجمالي" : "Total"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {/* 1. Revenues */}
              <tr className="bg-[var(--positive-subtle)] font-bold text-[var(--positive)]">
                <td colSpan={4} className="p-3">
                  {isAr ? "1. الإيرادات والمبيعات (Revenues)" : "1. Revenues"}
                </td>
              </tr>
              {revenues.map(acc => (
                <tr key={acc.id} className="hover:bg-[var(--bg-subtle)] font-mono">
                  <td className="p-3 text-[var(--text-secondary)]">{acc.code}</td>
                  <td className="p-3 font-sans text-[var(--text-primary)]">{isAr ? acc.nameAr : acc.nameEn}</td>
                  <td className="p-3 text-left text-[var(--text-primary)]">{formatCurrency(acc.balance, organization.currency, locale)}</td>
                  <td className="p-3 text-left text-[var(--text-secondary)]">-</td>
                </tr>
              ))}
              <tr className="bg-[var(--bg-subtle)] font-bold border-t border-[var(--border-strong)] text-[var(--positive)] font-mono">
                <td colSpan={3} className="p-3 font-sans text-right">{isAr ? "إجمالي الإيرادات والمبيعات:" : "Total Revenues:"}</td>
                <td className="p-3 text-left">{formatCurrency(totalRevenue, organization.currency, locale)}</td>
              </tr>

              {/* 2. COGS */}
              <tr className="bg-[var(--brand-subtle)] font-bold text-[var(--brand)]">
                <td colSpan={4} className="p-3">
                  {isAr ? "2. تكلفة البضاعة المباعة (Cost of Goods Sold - COGS)" : "2. Cost of Goods Sold"}
                </td>
              </tr>
              {cogs.map(acc => (
                <tr key={acc.id} className="hover:bg-[var(--bg-subtle)] font-mono">
                  <td className="p-3 text-[var(--text-secondary)]">{acc.code}</td>
                  <td className="p-3 font-sans text-[var(--text-primary)]">{isAr ? acc.nameAr : acc.nameEn}</td>
                  <td className="p-3 text-left text-[var(--text-primary)]">{formatCurrency(acc.balance, organization.currency, locale)}</td>
                  <td className="p-3 text-left text-[var(--text-secondary)]">-</td>
                </tr>
              ))}
              <tr className="bg-[var(--bg-subtle)] font-bold border-t border-[var(--border-strong)] text-[var(--brand)] font-mono">
                <td colSpan={3} className="p-3 font-sans text-right">{isAr ? "إجمالي تكلفة البضاعة المباعة:" : "Total COGS:"}</td>
                <td className="p-3 text-left">({formatCurrency(totalCOGS, organization.currency, locale)})</td>
              </tr>

              {/* Gross Margin */}
              <tr className="bg-[var(--bg-subtle)] font-black text-[var(--text-primary)] border-t-2 border-b-2 border-[var(--border-strong)] font-mono text-sm">
                <td colSpan={3} className="p-3.5 font-sans text-right">{isAr ? "مجمل الربح / هامش الربح الإجمالي (Gross Profit):" : "Gross Profit:"}</td>
                <td className="p-3.5 text-left text-[var(--positive)]">{formatCurrency(grossProfit, organization.currency, locale)}</td>
              </tr>

              {/* 3. Operating Expenses */}
              <tr className="bg-[var(--warning-subtle)] font-bold text-[var(--warning)]">
                <td colSpan={4} className="p-3">
                  {isAr ? "3. المصروفات التشغيلية والإدارية والعمومية (Operating Expenses)" : "3. Operating Expenses"}
                </td>
              </tr>
              {expenses.map(acc => (
                <tr key={acc.id} className="hover:bg-[var(--bg-subtle)] font-mono">
                  <td className="p-3 text-[var(--text-secondary)]">{acc.code}</td>
                  <td className="p-3 font-sans text-[var(--text-primary)]">{isAr ? acc.nameAr : acc.nameEn}</td>
                  <td className="p-3 text-left text-[var(--text-primary)]">{formatCurrency(acc.balance, organization.currency, locale)}</td>
                  <td className="p-3 text-left text-[var(--text-secondary)]">-</td>
                </tr>
              ))}
              <tr className="bg-[var(--bg-subtle)] font-bold border-t border-[var(--border-strong)] text-[var(--warning)] font-mono">
                <td colSpan={3} className="p-3 font-sans text-right">{isAr ? "إجمالي المصروفات التشغيلية:" : "Total Operating Expenses:"}</td>
                <td className="p-3 text-left">({formatCurrency(totalExpenses, organization.currency, locale)})</td>
              </tr>

              {/* Net Profit / Loss */}
              <tr className={`font-black font-mono text-base border-t-2 border-[var(--border-strong)] ${
                netIncome >= 0 ? "bg-[var(--positive-subtle)] text-[var(--positive)]" : "bg-[var(--negative-subtle)] text-[var(--negative)]"
              }`}>
                <td colSpan={3} className="p-4 font-sans text-right">
                  {isAr ? "صافي الدخل / الأرباح (الخسائر) الصافية للفترة:" : "Net Income (Profit / Loss):"}
                </td>
                <td className="p-4 text-left">
                  {formatCurrency(netIncome, organization.currency, locale)}
                </td>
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
