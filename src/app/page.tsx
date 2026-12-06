"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useERP } from "@/context/erp-context";
import { formatDate, formatNumber, getCurrencyLabel } from "@/lib/utils";
import TableSkeleton from "@/components/ui/TableSkeleton";
import ZatcaInvoiceModal from "@/components/ui/ZatcaInvoiceModal";
import { Button } from "@/components/ui/primitives/Button";
import { Badge } from "@/components/ui/primitives/Badge";
import { Tabs } from "@/components/ui/primitives/Tabs";
import { EmptyState } from "@/components/ui/primitives/EmptyState";
import { Amount, Qty, BdiCode } from "@/components/ui/primitives/Numeric";
import { PageHeader, CopyableCode } from "@/components/ui/primitives/BrandMotifs";
import { SalesInvoice } from "@/types/erp";
import { Eye, ArrowUpLeft } from "@phosphor-icons/react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

export default function Dashboard() {
  const {
    locale,
    organization,
    salesInvoices,
    purchaseInvoices,
    products,
    customers,
    treasuryAccounts,
    checks,
    isLoadingData,
    accounts,
    journalEntries,
    getCustomerStatement,
  } = useERP();

  const isAr = locale === "ar";
  const currLabel = getCurrencyLabel(organization.currency, locale);
  const [selectedInvoice, setSelectedInvoice] = useState<SalesInvoice | null>(null);
  const [activeCheckTab, setActiveCheckTab] = useState<"incoming" | "outgoing">("incoming");

  const totalSales = useMemo(
    () => salesInvoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0),
    [salesInvoices]
  );
  const totalPurchases = useMemo(
    () => purchaseInvoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0),
    [purchaseInvoices]
  );

  const totalTreasuryBalance = useMemo(() => {
    const cashAccs = accounts.filter((a) => a.code.startsWith("1101"));
    if (cashAccs.length > 0 && journalEntries.length > 0) {
      let netCash = 0;
      cashAccs.forEach((acc) => {
        let dr = 0;
        let cr = 0;
        journalEntries.forEach((entry) => {
          entry.lines?.forEach((l) => {
            if (l.accountId === acc.id || l.accountCode === acc.code) {
              dr += Number(l.debit) || 0;
              cr += Number(l.credit) || 0;
            }
          });
        });
        if (acc.level === 4 || !cashAccs.some((sub) => sub.parentId === acc.id)) {
          netCash += dr - cr;
        }
      });
      if (netCash !== 0) return netCash;
    }
    return treasuryAccounts.reduce((sum, t) => sum + (Number(t.balance) || 0), 0);
  }, [accounts, journalEntries, treasuryAccounts]);

  const totalReceivables = useMemo(() => {
    const arAcc = accounts.find((a) => a.code === "1102001") || accounts.find((a) => a.code === "1102");
    if (arAcc && journalEntries.length > 0) {
      let dr = 0;
      let cr = 0;
      journalEntries.forEach((entry) => {
        entry.lines?.forEach((l) => {
          if (l.accountId === arAcc.id || l.accountCode === arAcc.code) {
            dr += Number(l.debit) || 0;
            cr += Number(l.credit) || 0;
          }
        });
      });
      const netAR = dr - cr;
      if (netAR !== 0) return netAR;
    }
    return customers.reduce((sum, c) => {
      const stmt = getCustomerStatement(c.id);
      return sum + (stmt ? stmt.closingBalance : Number(c.currentBalance) || 0);
    }, 0);
  }, [accounts, journalEntries, customers, getCustomerStatement]);

  const lowStockProducts = useMemo(
    () =>
      products
        .map((p) => ({
          ...p,
          totalQty: Object.values(p.warehouseStock || {}).reduce((a, b) => a + b, 0),
        }))
        .filter((p) => p.totalQty <= p.minStockLevel)
        .slice(0, 6),
    [products]
  );

  const pendingReceivableChecks = useMemo(() => {
    const today = new Date().toISOString().split("T")[0];
    return checks.filter(
      (c) =>
        c.type === "incoming" &&
        (c.status === "in_treasury" || c.status === "pending") &&
        (!c.dueDate || c.dueDate <= today)
    );
  }, [checks]);

  const pendingPayableChecks = useMemo(
    () =>
      checks.filter(
        (c) => c.type === "outgoing" && (c.status === "pending" || c.status === "in_treasury")
      ),
    [checks]
  );

  const monthlyChartData = useMemo(() => {
    const monthNamesAr = [
      "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
      "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
    ];
    const monthNamesEn = [
      "Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    const currentMonthIndex = new Date().getMonth();
    const out = [];
    for (let i = 5; i >= 0; i--) {
      const mIdx = (currentMonthIndex - i + 12) % 12;
      const monthSales = salesInvoices
        .filter((inv) => new Date(inv.date).getMonth() === mIdx)
        .reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
      const monthPurchases = purchaseInvoices
        .filter((inv) => new Date(inv.date).getMonth() === mIdx)
        .reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
      out.push({
        month: isAr ? monthNamesAr[mIdx] : monthNamesEn[mIdx],
        sales: monthSales,
        purchases: monthPurchases,
      });
    }
    return out;
  }, [salesInvoices, purchaseInvoices, isAr]);

  const recentInvoices = useMemo(
    () =>
      [...salesInvoices]
        .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
        .slice(0, 8),
    [salesInvoices]
  );

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={6} summaryCards={4} isAr={isAr} />;
  }

  const displayedChecks =
    activeCheckTab === "incoming" ? pendingReceivableChecks : pendingPayableChecks;

  return (
    <div className="space-y-4">
      {/* Quiet Boxless Page Header directly on --bg-app, ONE Primary Violet Action */}
      <PageHeader
        title={isAr ? "لوحة العمل والرقابة المالية" : "Financial Overview"}
        subtitle={
          isAr
            ? "ملخص الأرصدة النقدية والمبيعات والمشتريات والمستحقات وحركة المخزون"
            : "Summary of cash balances, sales, purchases, receivables, and stock levels"
        }
        actions={
          <>
            <Link href="/pos">
              <Button variant="secondary">{isAr ? "نقطة البيع" : "POS"}</Button>
            </Link>
            <Link href="/sales">
              <Button variant="primary">
                {isAr ? "فاتورة مبيعات جديدة" : "New Invoice"}
              </Button>
            </Link>
          </>
        }
      />

      {/* Quiet Single-Row KPI Strip — Zero Icons, Zero Floating Cards */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-[var(--border)]">
        <div className="px-5 py-4">
          <div className="text-[12px] text-[var(--text-secondary)]">
            {isAr ? `إجمالي المبيعات (${currLabel})` : `Total Sales (${currLabel})`}
          </div>
          <div className="text-[22px] font-semibold text-[var(--text-primary)] mt-1">
            <Amount value={totalSales} />
          </div>
          <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
            <BdiCode>{formatNumber(salesInvoices.length)}</BdiCode>{" "}
            {isAr ? "فاتورة صادرة" : "invoices"}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-[12px] text-[var(--text-secondary)]">
            {isAr ? `إجمالي المشتريات (${currLabel})` : `Total Purchases (${currLabel})`}
          </div>
          <div className="text-[22px] font-semibold text-[var(--text-primary)] mt-1">
            <Amount value={totalPurchases} />
          </div>
          <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
            <BdiCode>{formatNumber(purchaseInvoices.length)}</BdiCode>{" "}
            {isAr ? "فاتورة شراء" : "bills"}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-[12px] text-[var(--text-secondary)]">
            {isAr ? `النقدية بالخزائن والبنوك (${currLabel})` : `Cash & Banks (${currLabel})`}
          </div>
          <div className="text-[22px] font-semibold text-[var(--text-primary)] mt-1">
            <Amount value={totalTreasuryBalance} />
          </div>
          <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
            {isAr ? "الرصيد الدفتري الحالي" : "Current ledger liquidity"}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-[12px] text-[var(--text-secondary)]">
            {isAr ? `المستحقات لدى العملاء (${currLabel})` : `Accounts Receivable (${currLabel})`}
          </div>
          <div className="text-[22px] font-semibold text-[var(--text-primary)] mt-1">
            <Amount value={totalReceivables} />
          </div>
          <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
            <BdiCode>{formatNumber(customers.length)}</BdiCode>{" "}
            {isAr ? "عميل مسجل" : "customers"}
          </div>
        </div>
      </div>

      {/* Main Grid: Sales vs Purchases Chart (Violet Main Series) + Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                {isAr ? "المبيعات مقابل المشتريات (آخر 6 أشهر)" : "Sales vs Purchases (6 Months)"}
              </h2>
              <p className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? `القيم المسجلة بـ (${currLabel})` : `Recorded values in ${currLabel}`}
              </p>
            </div>
            <div className="flex items-center gap-4 text-[12px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--brand)] inline-block" />
                {isAr ? "المبيعات" : "Sales"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--border-strong)] inline-block" />
                {isAr ? "المشتريات" : "Purchases"}
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="month"
                  stroke="var(--text-muted)"
                  tick={{ fill: "var(--text-secondary)", fontSize: 12 }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border)" }}
                />
                <YAxis
                  stroke="var(--text-muted)"
                  tick={{ fill: "var(--text-secondary)", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-strong)",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "var(--text-primary)",
                    boxShadow: "var(--shadow-pop)",
                  }}
                />
                <Bar
                  dataKey="sales"
                  name={isAr ? "المبيعات" : "Sales"}
                  fill="var(--brand)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={26}
                />
                <Bar
                  dataKey="purchases"
                  name={isAr ? "المشتريات" : "Purchases"}
                  fill="var(--border-strong)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={26}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Low Stock Alert List */}
        <div className="lg:col-span-4 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] flex flex-col overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[var(--border)] flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              {isAr ? "نواقص وحد الطلب" : "Low Stock Items"}
            </h2>
            <Link
              href="/inventory"
              className="text-[12px] font-medium text-[var(--brand)] hover:underline inline-flex items-center gap-0.5"
            >
              <span>{isAr ? "المخزون" : "Inventory"}</span>
              <ArrowUpLeft size={13} weight="regular" className="icon-directional" />
            </Link>
          </div>

          <div className="divide-y divide-[var(--border)] flex-1">
            {lowStockProducts.length === 0 ? (
              <EmptyState
                message={isAr ? "جميع الأصناف ضمن الحدود الآمنة" : "All stock levels are healthy"}
              />
            ) : (
              lowStockProducts.map((p) => (
                <div
                  key={p.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-subtle)] transition-colors duration-[120ms]"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                      {isAr ? p.nameAr : p.nameEn}
                    </div>
                    <CopyableCode
                      value={p.sku}
                      isAr={isAr}
                      className="text-[11px] text-[var(--text-secondary)]"
                    />
                  </div>
                  <div className="text-end shrink-0">
                    <Badge tone={p.totalQty <= 0 ? "danger" : "warning"}>
                      <Qty value={p.totalQty} /> / <BdiCode>{p.minStockLevel}</BdiCode>
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bottom Grid: Recent Sales Invoices + Checks Due */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[var(--border)] flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              {isAr ? "أحدث فواتير المبيعات" : "Recent Sales Invoices"}
            </h2>
            <Link
              href="/sales"
              className="text-[12px] font-medium text-[var(--brand)] hover:underline inline-flex items-center gap-0.5"
            >
              <span>{isAr ? "عرض الكل" : "View all"}</span>
              <ArrowUpLeft size={13} weight="regular" className="icon-directional" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="h-10 bg-[var(--bg-subtle)] border-b border-[var(--border)] text-[12px] font-medium text-[var(--text-secondary)]">
                  <th className="px-3.5 py-2 text-start">{isAr ? "رقم الفاتورة" : "Invoice #"}</th>
                  <th className="px-3.5 py-2 text-start">{isAr ? "العميل" : "Customer"}</th>
                  <th className="px-3.5 py-2 text-end">{isAr ? "التاريخ" : "Date"}</th>
                  <th className="px-3.5 py-2 text-end">
                    {isAr ? `الإجمالي (${currLabel})` : `Total (${currLabel})`}
                  </th>
                  <th className="px-3.5 py-2 text-center">{isAr ? "الحالة" : "Status"}</th>
                  <th className="px-3 py-2 text-center w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {recentInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <EmptyState
                        message={isAr ? "لا توجد فواتير مسجلة بعد" : "No invoices recorded yet"}
                      />
                    </td>
                  </tr>
                ) : (
                  recentInvoices.map((inv) => (
                    <tr
                      key={inv.id}
                      onDoubleClick={() => setSelectedInvoice(inv)}
                      className="group h-10 hover:bg-[var(--bg-subtle)] transition-colors duration-[120ms] cursor-pointer"
                    >
                      <td className="px-3.5 py-2">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(inv)}
                          className="font-semibold text-[var(--brand)] hover:underline cursor-pointer"
                        >
                          <BdiCode>{inv.invoiceNumber}</BdiCode>
                        </button>
                      </td>
                      <td className="px-3.5 py-2 font-medium text-[var(--text-primary)] truncate max-w-[180px]">
                        {inv.customerName}
                      </td>
                      <td className="px-3.5 py-2 text-end">
                        <BdiCode className="text-[var(--text-secondary)]">
                          {formatDate(inv.date, locale)}
                        </BdiCode>
                      </td>
                      <td className="px-3.5 py-2 text-end font-semibold">
                        <Amount value={inv.grandTotal} />
                      </td>
                      <td className="px-3.5 py-2 text-center">
                        <Badge
                          tone={
                            inv.status === "paid"
                              ? "success"
                              : inv.status === "partially_paid"
                              ? "warning"
                              : "danger"
                          }
                          dot
                        >
                          {inv.status === "paid"
                            ? isAr
                              ? "مسددة"
                              : "Paid"
                            : inv.status === "partially_paid"
                            ? isAr
                              ? "جزئي"
                              : "Partial"
                            : isAr
                            ? "غير مسددة"
                            : "Unpaid"}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={isAr ? "معاينة" : "Preview"}
                          onClick={() => setSelectedInvoice(inv)}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity duration-[150ms]"
                        >
                          <Eye size={16} weight="regular" />
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Checks Portfolio with Sliding Dash Tabs */}
        <div className="lg:col-span-4 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] flex flex-col overflow-hidden">
          <div className="px-4 pt-3.5 border-b border-[var(--border)] space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                {isAr ? "الشيكات المستحقة" : "Checks Portfolio"}
              </h2>
              <Link
                href="/checks"
                className="text-[12px] font-medium text-[var(--brand)] hover:underline inline-flex items-center gap-0.5"
              >
                <span>{isAr ? "السجل" : "Ledger"}</span>
                <ArrowUpLeft size={13} weight="regular" className="icon-directional" />
              </Link>
            </div>
            <Tabs<"incoming" | "outgoing">
              value={activeCheckTab}
              onChange={setActiveCheckTab}
              className="border-b-0"
              options={[
                {
                  value: "incoming",
                  label: isAr ? "أوراق قبض" : "Receivable",
                  count: pendingReceivableChecks.length,
                },
                {
                  value: "outgoing",
                  label: isAr ? "أوراق دفع" : "Payable",
                  count: pendingPayableChecks.length,
                },
              ]}
            />
          </div>

          <div className="divide-y divide-[var(--border)] flex-1">
            {displayedChecks.length === 0 ? (
              <EmptyState
                message={isAr ? "لا توجد شيكات مستحقة حالياً" : "No pending checks"}
              />
            ) : (
              displayedChecks.slice(0, 6).map((chk) => (
                <div
                  key={chk.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-subtle)] transition-colors duration-[120ms]"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                      {chk.partyName || chk.bankName}
                    </div>
                    <BdiCode className="text-[11px] text-[var(--text-secondary)]">
                      {chk.checkNumber} · {formatDate(chk.dueDate, locale)}
                    </BdiCode>
                  </div>
                  <Amount
                    value={activeCheckTab === "outgoing" ? -Math.abs(chk.amount) : chk.amount}
                    className="font-semibold shrink-0"
                  />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {selectedInvoice && (
        <ZatcaInvoiceModal
          invoice={selectedInvoice}
          isOpen={true}
          onClose={() => setSelectedInvoice(null)}
        />
      )}
    </div>
  );
}
