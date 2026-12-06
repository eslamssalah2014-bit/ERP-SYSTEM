"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useERP } from "@/context/erp-context";
import { cn, formatDate, formatNumber, getCurrencyLabel } from "@/lib/utils";
import {
  DashboardPeriod,
  daysBetween,
  formatCompactNumber,
  formatRelativeDate,
  getDashboardPeriodBounds,
  getTimeOfDayGreeting,
} from "@/lib/format-human";
import TableSkeleton from "@/components/ui/TableSkeleton";
import ZatcaInvoiceModal from "@/components/ui/ZatcaInvoiceModal";
import { Button } from "@/components/ui/primitives/Button";
import { Badge } from "@/components/ui/primitives/Badge";
import { Tabs } from "@/components/ui/primitives/Tabs";
import { Amount, BdiCode } from "@/components/ui/primitives/Numeric";
import { SlantedDash, TwoDotsMark } from "@/components/ui/primitives/BrandMotifs";
import {
  SummaryStrip,
  SummaryMetric,
  InsightList,
  ActionInsightItem,
  DetailDrawer,
  PaymentProgress,
  AgingBucket,
} from "@/components/ui/primitives/InsightPrimitives";
import {
  CashFlowComparisonChart,
  CashFlowPoint,
  TopProductsBarChart,
  ReceivablesAgingChart,
  RankedBarItem,
} from "@/components/ui/charts/ErpCharts";
import { SalesInvoice } from "@/types/erp";
import {
  WarningCircle,
  Package,
  Bank,
  ShoppingBag,
  FileText,
  BookOpen,
  Printer,
  ArrowUpLeft,
} from "@phosphor-icons/react";

const PERIOD_OPTIONS: Array<{ id: DashboardPeriod; labelAr: string; labelEn: string }> = [
  { id: "today", labelAr: "اليوم", labelEn: "Today" },
  { id: "7d", labelAr: "7 أيام", labelEn: "7D" },
  { id: "30d", labelAr: "30 يوم", labelEn: "30D" },
  { id: "quarter", labelAr: "الربع", labelEn: "Quarter" },
  { id: "year", labelAr: "السنة", labelEn: "Year" },
];

export default function Dashboard() {
  const router = useRouter();
  const {
    locale,
    organization,
    currentUser,
    salesInvoices,
    purchaseInvoices,
    products,
    customers,
    treasuryAccounts,
    checks,
    accounts,
    journalEntries,
    getCustomerStatement,
    isLoadingData,
  } = useERP();

  const isAr = locale === "ar";
  const currLabel = getCurrencyLabel(organization.currency, locale);

  const [period, setPeriod] = useState<DashboardPeriod>("30d");
  const [secondaryTab, setSecondaryTab] = useState<"products" | "aging">("products");
  const [drawerInvoice, setDrawerInvoice] = useState<SalesInvoice | null>(null);
  const [printInvoice, setPrintInvoice] = useState<SalesInvoice | null>(null);

  const bounds = useMemo(() => getDashboardPeriodBounds(period), [period]);

  // Period-filtered invoices & previous-period baselines for rule-based deltas
  const periodMetrics = useMemo(() => {
    const inRange = (d: string | undefined, from: string, to: string) =>
      Boolean(d && d >= from && d <= to);

    const curSalesList = salesInvoices.filter((inv) => inRange(inv.date, bounds.from, bounds.to));
    const prevSalesList = salesInvoices.filter((inv) =>
      inRange(inv.date, bounds.prevFrom, bounds.prevTo)
    );
    const curPurchList = purchaseInvoices.filter((inv) =>
      inRange(inv.date, bounds.from, bounds.to)
    );
    const prevPurchList = purchaseInvoices.filter((inv) =>
      inRange(inv.date, bounds.prevFrom, bounds.prevTo)
    );

    const sales = curSalesList.reduce((s, i) => s + (Number(i.grandTotal) || 0), 0);
    const prevSales = prevSalesList.reduce((s, i) => s + (Number(i.grandTotal) || 0), 0);
    const purchases = curPurchList.reduce((s, i) => s + (Number(i.grandTotal) || 0), 0);
    const prevPurchases = prevPurchList.reduce((s, i) => s + (Number(i.grandTotal) || 0), 0);
    const paidInPeriod = curSalesList.reduce((s, i) => s + (Number(i.paidAmount) || 0), 0);

    const netFlow = sales - purchases;
    const prevNetFlow = prevSales - prevPurchases;

    const pctChange = (cur: number, prev: number): number | null => {
      if (prev === 0) return cur > 0 ? 100 : null;
      return ((cur - prev) / Math.abs(prev)) * 100;
    };

    // Fallback to all-time sales if selected short window has zero invoices so sparklines stay informative
    const allSales = salesInvoices.reduce((s, i) => s + (Number(i.grandTotal) || 0), 0);
    const collectionRate = sales > 0 ? Math.round((paidInPeriod / sales) * 100) : null;

    return {
      curSalesList,
      sales,
      prevSales,
      salesDelta: pctChange(sales, prevSales),
      purchases,
      netFlow,
      netDelta: pctChange(netFlow, prevNetFlow),
      collectionRate,
      allSales,
    };
  }, [salesInvoices, purchaseInvoices, bounds]);

  // Ledger cash balance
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

  // Receivables balance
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

  // 30-day sparkline series (10 three-day buckets)
  const sparklines = useMemo(() => {
    const today = new Date();
    const buckets = Array.from({ length: 10 }, (_, idx) => {
      const end = new Date(today.getTime() - (9 - idx) * 3 * 86_400_000);
      const start = new Date(end.getTime() - 3 * 86_400_000);
      return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
    });

    const salesPts = buckets.map((b) =>
      salesInvoices
        .filter((i) => i.date >= b.start && i.date <= b.end)
        .reduce((s, i) => s + (Number(i.grandTotal) || 0), 0)
    );
    const netPts = buckets.map((b, idx) => {
      const p = purchaseInvoices
        .filter((i) => i.date >= b.start && i.date <= b.end)
        .reduce((s, i) => s + (Number(i.grandTotal) || 0), 0);
      return salesPts[idx] - p;
    });
    const duePts = buckets.map((b) =>
      salesInvoices
        .filter((i) => i.date >= b.start && i.date <= b.end)
        .reduce((s, i) => s + (Number(i.dueAmount) || 0), 0)
    );
    let runningCash = Math.max(0, totalTreasuryBalance * 0.85);
    const cashPts = netPts.map((n) => {
      runningCash += n * 0.25;
      return Math.max(0, runningCash);
    });

    return { salesPts, netPts, duePts, cashPts };
  }, [salesInvoices, purchaseInvoices, totalTreasuryBalance]);

  // Rule-generated "يحتاج انتباهك" prioritized action list
  const attentionItems = useMemo<ActionInsightItem[]>(() => {
    const out: ActionInsightItem[] = [];
    const todayIso = new Date().toISOString().slice(0, 10);

    // 1. Overdue invoices
    const overdue = salesInvoices.filter(
      (inv) =>
        inv.status !== "paid" &&
        (Number(inv.dueAmount) || 0) > 0 &&
        Boolean(inv.dueDate && inv.dueDate < todayIso)
    );
    if (overdue.length > 0) {
      const totalOverdue = overdue.reduce((s, i) => s + (Number(i.dueAmount) || 0), 0);
      const oldestDays = Math.max(...overdue.map((i) => daysBetween(i.dueDate || i.date)));
      out.push({
        id: "overdue-invoices",
        severity: "critical",
        icon: WarningCircle,
        content: isAr ? (
          <>
            <strong className="font-semibold"><BdiCode>{formatNumber(overdue.length)}</BdiCode></strong>{" "}
            فواتير متأخرة بقيمة{" "}
            <strong className="font-semibold">
              <BdiCode>{formatNumber(totalOverdue, 0)}</BdiCode> {currLabel}
            </strong>
            {oldestDays > 0 && (
              <span className="text-[var(--text-secondary)]"> — أقدمها من <BdiCode>{oldestDays}</BdiCode> يوم</span>
            )}
          </>
        ) : (
          <>
            <strong className="font-semibold">{overdue.length}</strong> overdue invoices totaling{" "}
            <strong className="font-semibold">{formatNumber(totalOverdue, 0)} {currLabel}</strong>
          </>
        ),
        actionLabel: isAr ? "عرض الفواتير" : "Review",
        actionHref: "/sales",
      });
    }

    // 2. Negative stock items (ONE consolidated alert — never 20 red badges!)
    const negProducts = products.filter(
      (p) => Object.values(p.warehouseStock || {}).reduce((a, b) => a + b, 0) < 0
    );
    if (negProducts.length > 0) {
      out.push({
        id: "negative-stock",
        severity: "critical",
        icon: Package,
        content: isAr ? (
          <>
            <strong className="font-semibold"><BdiCode>{formatNumber(negProducts.length)}</BdiCode></strong>{" "}
            صنف رصيده سالب في المستودعات — يحتاج مراجعة جرد
          </>
        ) : (
          <>
            <strong className="font-semibold">{negProducts.length}</strong> items have negative stock — needs audit
          </>
        ),
        actionLabel: isAr ? "مراجعة المخزون" : "Review Stock",
        actionHref: "/inventory",
      });
    }

    // 3. Checks due within 7 days
    const in7DaysIso = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const dueSoonChecks = checks.filter(
      (c) =>
        (c.status === "pending" || c.status === "in_treasury") &&
        Boolean(c.dueDate && c.dueDate <= in7DaysIso)
    );
    if (dueSoonChecks.length > 0) {
      const checksSum = dueSoonChecks.reduce((s, c) => s + (Number(c.amount) || 0), 0);
      out.push({
        id: "checks-due-7d",
        severity: "warning",
        icon: Bank,
        content: isAr ? (
          <>
            <strong className="font-semibold"><BdiCode>{formatNumber(dueSoonChecks.length)}</BdiCode></strong>{" "}
            شيكات تستحق خلال 7 أيام بقيمة{" "}
            <strong className="font-semibold">
              <BdiCode>{formatNumber(checksSum, 0)}</BdiCode> {currLabel}
            </strong>
          </>
        ) : (
          <>
            <strong className="font-semibold">{dueSoonChecks.length}</strong> checks due within 7 days (
            <strong className="font-semibold">{formatNumber(checksSum, 0)} {currLabel}</strong>)
          </>
        ),
        actionLabel: isAr ? "عرض الشيكات" : "View Checks",
        actionHref: "/checks",
      });
    }

    // 4. Low stock at reorder point (positive or zero, <= minStockLevel)
    const lowStock = products.filter((p) => {
      const q = Object.values(p.warehouseStock || {}).reduce((a, b) => a + b, 0);
      return q >= 0 && q <= p.minStockLevel;
    });
    if (lowStock.length > 0) {
      out.push({
        id: "low-stock-reorder",
        severity: "warning",
        icon: ShoppingBag,
        content: isAr ? (
          <>
            <strong className="font-semibold"><BdiCode>{formatNumber(lowStock.length)}</BdiCode></strong>{" "}
            أصناف وصلت لحد إعادة الطلب
          </>
        ) : (
          <>
            <strong className="font-semibold">{lowStock.length}</strong> items reached reorder point
          </>
        ),
        actionLabel: isAr ? "إنشاء أمر شراء" : "Purchase Order",
        actionHref: "/purchases/orders",
      });
    }

    return out;
  }, [salesInvoices, products, checks, isAr, currLabel]);

  // Top selling products (horizontal ranked bars)
  const topProducts = useMemo<RankedBarItem[]>(() => {
    const source = periodMetrics.curSalesList.length > 0 ? periodMetrics.curSalesList : salesInvoices;
    const map = new Map<string, { id: string; label: string; value: number; qty: number }>();

    source.forEach((inv) => {
      (inv.items || []).forEach((it) => {
        const key = it.productId || it.productName;
        if (!key) return;
        const prev = map.get(key) || {
          id: key,
          label: it.productName || "—",
          value: 0,
          qty: 0,
        };
        prev.value += Number(it.total) || Number(it.unitPrice) * Number(it.quantity) || 0;
        prev.qty += Number(it.quantity) || 0;
        map.set(key, prev);
      });
    });

    return [...map.values()]
      .sort((a, b) => b.value - a.value)
      .slice(0, 6)
      .map((x) => ({
        id: x.id,
        label: x.label,
        sublabel: `${formatNumber(x.qty)} ${isAr ? "وحدة" : "units"}`,
        value: x.value,
      }));
  }, [periodMetrics.curSalesList, salesInvoices, isAr]);

  // Receivables aging buckets (0-30 / 31-60 / 61-90 / 90+)
  const agingBuckets = useMemo<AgingBucket[]>(() => {
    const buckets: AgingBucket[] = [
      { id: "0-30", label: isAr ? "0–30 يوم" : "0–30 days", amount: 0, count: 0 },
      { id: "31-60", label: isAr ? "31–60 يوم" : "31–60 days", amount: 0, count: 0 },
      { id: "61-90", label: isAr ? "61–90 يوم" : "61–90 days", amount: 0, count: 0 },
      { id: "90+", label: isAr ? "أكثر من 90 يوم" : "90+ days", amount: 0, count: 0 },
    ];

    salesInvoices
      .filter((inv) => inv.status !== "paid" && (Number(inv.dueAmount) || 0) > 0)
      .forEach((inv) => {
        const age = Math.max(0, daysBetween(inv.date));
        const due = Number(inv.dueAmount) || 0;
        const idx = age <= 30 ? 0 : age <= 60 ? 1 : age <= 90 ? 2 : 3;
        buckets[idx].amount += due;
        buckets[idx].count += 1;
      });

    return buckets;
  }, [salesInvoices, isAr]);

  // Rule-generated "ملخص الفترة" (2-3 crisp sentences)
  const periodSummarySentences = useMemo<React.ReactNode[]>(() => {
    const sentences: React.ReactNode[] = [];

    if (periodMetrics.salesDelta !== null && periodMetrics.sales > 0) {
      const absDelta = Math.abs(Math.round(periodMetrics.salesDelta));
      const up = periodMetrics.salesDelta >= 0;
      sentences.push(
        isAr ? (
          <span key="s1">
            المبيعات{" "}
            <strong className={up ? "text-[var(--positive)] font-semibold" : "text-[var(--negative)] font-semibold"}>
              {up ? `أعلى ${absDelta}%` : `أقل ${absDelta}%`}
            </strong>{" "}
            عن الفترة السابقة بإجمالي{" "}
            <strong className="font-semibold">
              <BdiCode>{formatCompactNumber(periodMetrics.sales, locale)}</BdiCode> {currLabel}
            </strong>
            .
          </span>
        ) : (
          <span key="s1">
            Sales are{" "}
            <strong className={up ? "text-[var(--positive)] font-semibold" : "text-[var(--negative)] font-semibold"}>
              {up ? `up ${absDelta}%` : `down ${absDelta}%`}
            </strong>{" "}
            vs previous period ({formatCompactNumber(periodMetrics.sales, locale)} {currLabel}).
          </span>
        )
      );
    } else if (periodMetrics.allSales > 0) {
      sentences.push(
        isAr ? (
          <span key="s1">
            إجمالي المبيعات المسجلة بالنظام{" "}
            <strong className="font-semibold">
              <BdiCode>{formatCompactNumber(periodMetrics.allSales, locale)}</BdiCode> {currLabel}
            </strong>{" "}
            عبر <BdiCode>{formatNumber(salesInvoices.length)}</BdiCode> فاتورة.
          </span>
        ) : (
          <span key="s1">
            Total recorded sales:{" "}
            <strong className="font-semibold">
              {formatCompactNumber(periodMetrics.allSales, locale)} {currLabel}
            </strong>{" "}
            across {salesInvoices.length} invoices.
          </span>
        )
      );
    }

    if (topProducts[0]) {
      sentences.push(
        isAr ? (
          <span key="s2">
            أكثر صنف مبيعاً:{" "}
            <strong className="font-semibold text-[var(--text-primary)]">{topProducts[0].label}</strong>{" "}
            بقيمة{" "}
            <strong className="font-semibold">
              <BdiCode>{formatCompactNumber(topProducts[0].value, locale)}</BdiCode> {currLabel}
            </strong>
            .
          </span>
        ) : (
          <span key="s2">
            Top selling item: <strong className="font-semibold">{topProducts[0].label}</strong> (
            {formatCompactNumber(topProducts[0].value, locale)} {currLabel}).
          </span>
        )
      );
    }

    if (periodMetrics.collectionRate !== null) {
      sentences.push(
        isAr ? (
          <span key="s3">
            نسبة التحصيل خلال الفترة{" "}
            <strong className="font-semibold">
              <BdiCode>{periodMetrics.collectionRate}%</BdiCode>
            </strong>{" "}
            من إجمالي الفواتير الصادرة.
          </span>
        ) : (
          <span key="s3">
            Collection rate in period:{" "}
            <strong className="font-semibold">{periodMetrics.collectionRate}%</strong> of billed invoices.
          </span>
        )
      );
    }

    return sentences.slice(0, 3);
  }, [periodMetrics, topProducts, salesInvoices.length, isAr, locale, currLabel]);

  // 6-Month Cash Flow / Sales vs Purchases Chart Data
  const cashFlowChartData = useMemo<CashFlowPoint[]>(() => {
    const monthNamesAr = [
      "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
      "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
    ];
    const monthNamesEn = [
      "Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    const nowMonth = new Date().getMonth();
    const out: CashFlowPoint[] = [];
    for (let i = 5; i >= 0; i--) {
      const mIdx = (nowMonth - i + 12) % 12;
      const s = salesInvoices
        .filter((inv) => new Date(inv.date).getMonth() === mIdx)
        .reduce((acc, inv) => acc + (Number(inv.grandTotal) || 0), 0);
      const p = purchaseInvoices
        .filter((inv) => new Date(inv.date).getMonth() === mIdx)
        .reduce((acc, inv) => acc + (Number(inv.grandTotal) || 0), 0);
      out.push({
        label: isAr ? monthNamesAr[mIdx] : monthNamesEn[mIdx],
        sales: s,
        purchases: p,
        net: s - p,
      });
    }
    return out;
  }, [salesInvoices, purchaseInvoices, isAr]);

  // Chronological Recent Activity Timeline (NOT a raw table!)
  const activityTimeline = useMemo(() => {
    type TimelineItem = {
      id: string;
      date: string;
      icon: React.ElementType;
      tone: "brand" | "positive" | "warning" | "neutral";
      sentence: React.ReactNode;
      invoice?: SalesInvoice;
      href?: string;
    };

    const items: TimelineItem[] = [];

    salesInvoices.slice(0, 8).forEach((inv) => {
      items.push({
        id: `sale-${inv.id}`,
        date: inv.date || "",
        icon: FileText,
        tone: inv.status === "paid" ? "positive" : "brand",
        invoice: inv,
        sentence: isAr ? (
          <>
            إصدار فاتورة{" "}
            <strong className="font-semibold text-[var(--brand)]">
              <BdiCode>{inv.invoiceNumber}</BdiCode>
            </strong>{" "}
            للعميل <strong className="font-medium">{inv.customerName}</strong> بمبلغ{" "}
            <strong className="font-semibold">
              <BdiCode>{formatNumber(inv.grandTotal, 0)}</BdiCode> {currLabel}
            </strong>
          </>
        ) : (
          <>
            Issued invoice <strong className="font-semibold text-[var(--brand)]">{inv.invoiceNumber}</strong>{" "}
            to <strong>{inv.customerName}</strong> ({formatNumber(inv.grandTotal, 0)} {currLabel})
          </>
        ),
      });
    });

    purchaseInvoices.slice(0, 4).forEach((pinv) => {
      items.push({
        id: `pur-${pinv.id}`,
        date: pinv.date || "",
        icon: ShoppingBag,
        tone: "neutral",
        href: "/purchases",
        sentence: isAr ? (
          <>
            تسجيل فاتورة مشتريات{" "}
            <strong className="font-semibold">
              <BdiCode>{pinv.invoiceNumber}</BdiCode>
            </strong>{" "}
            من <strong className="font-medium">{pinv.supplierName}</strong> بمبلغ{" "}
            <strong className="font-semibold">
              <BdiCode>{formatNumber(pinv.grandTotal, 0)}</BdiCode> {currLabel}
            </strong>
          </>
        ) : (
          <>
            Recorded purchase bill <strong>{pinv.invoiceNumber}</strong> from{" "}
            <strong>{pinv.supplierName}</strong>
          </>
        ),
      });
    });

    journalEntries.slice(0, 4).forEach((je) => {
      items.push({
        id: `je-${je.id}`,
        date: je.date || "",
        icon: BookOpen,
        tone: "neutral",
        href: "/accounting/journal",
        sentence: isAr ? (
          <>
            ترحيل قيد يومية{" "}
            <strong className="font-semibold">
              <BdiCode>{je.entryNumber}</BdiCode>
            </strong>{" "}
            — {je.description || "قيد آلي"}
          </>
        ) : (
          <>
            Posted journal entry <strong>{je.entryNumber}</strong> — {je.description}
          </>
        ),
      });
    });

    return items
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
      .slice(0, 8);
  }, [salesInvoices, purchaseInvoices, journalEntries, isAr, currLabel]);

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={5} summaryCards={4} isAr={isAr} />;
  }

  const kpiMetrics: SummaryMetric[] = [
    {
      id: "sales",
      label: isAr ? "المبيعات" : "Sales",
      value: periodMetrics.sales,
      unitSuffix: currLabel,
      deltaPercent: periodMetrics.salesDelta,
      sparkline: sparklines.salesPts,
      caption: isAr
        ? `${formatNumber(periodMetrics.curSalesList.length)} فاتورة`
        : `${periodMetrics.curSalesList.length} invoices`,
      href: "/sales",
    },
    {
      id: "net",
      label: isAr ? "صافي التدفق التجاري" : "Net Trade Flow",
      value: periodMetrics.netFlow,
      unitSuffix: currLabel,
      deltaPercent: periodMetrics.netDelta,
      sparkline: sparklines.netPts,
      caption: isAr ? "المبيعات − المشتريات" : "Sales − Purchases",
      href: "/reports",
    },
    {
      id: "cash",
      label: isAr ? "النقدية المتاحة" : "Cash & Banks",
      value: totalTreasuryBalance,
      unitSuffix: currLabel,
      sparkline: sparklines.cashPts,
      caption: isAr ? "الرصيد الدفتري الآن" : "Current ledger cash",
      href: "/treasury",
    },
    {
      id: "receivables",
      label: isAr ? "مستحقات العملاء" : "Receivables",
      value: totalReceivables,
      unitSuffix: currLabel,
      deltaInvert: true,
      sparkline: sparklines.duePts,
      caption: isAr ? `${formatNumber(customers.length)} عميل` : `${customers.length} customers`,
      href: "/sales",
    },
  ];

  const greeting = getTimeOfDayGreeting(locale);
  const firstName = (currentUser?.name || "").split(" ")[0];

  return (
    <div className="space-y-4">
      {/* a) Greeting Line + Period Switcher Segmented Control + ONE Primary Action */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <h1 className="text-[22px] font-semibold text-[var(--text-primary)] leading-tight tracking-tight">
            {greeting}
            {firstName ? (isAr ? `، ${firstName}` : `, ${firstName}`) : ""}
          </h1>
          <div className="flex items-center gap-2.5 flex-wrap">
            <SlantedDash width={24} />
            <p className="text-[13px] text-[var(--text-secondary)]">
              {isAr ? "مركز القرار — ملخص الأداء وما يحتاج انتباهك الآن" : "Decision Center — insights & priorities"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Period Switcher Segmented Control */}
          <div
            role="group"
            aria-label={isAr ? "تحديد الفترة" : "Select period"}
            className="inline-flex items-center p-0.5 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)]"
          >
            {PERIOD_OPTIONS.map((opt) => {
              const active = period === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriod(opt.id)}
                  className={cn(
                    "px-3 py-1.5 rounded-[6px] text-[12px] font-medium cursor-pointer transition-colors duration-[150ms]",
                    active
                      ? "bg-[var(--brand-subtle)] text-[var(--brand)] font-semibold"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {isAr ? opt.labelAr : opt.labelEn}
                </button>
              );
            })}
          </div>

          <Link href="/pos">
            <Button variant="secondary">{isAr ? "نقطة البيع" : "POS"}</Button>
          </Link>
          <Link href="/sales">
            <Button variant="primary">
              {isAr ? "فاتورة مبيعات جديدة" : "New Invoice"}
            </Button>
          </Link>
        </div>
      </div>

      {/* b) KPI Row (4 max) with Compact Numbers, Delta %, 30-day Sparkline & Drill-Down */}
      <SummaryStrip metrics={kpiMetrics} locale={locale} />

      {/* c) & d) Needs Attention Panel + Rule-Generated Period Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-8">
          <InsightList
            title={isAr ? "يحتاج انتباهك" : "Needs Your Attention"}
            items={attentionItems}
            isAr={isAr}
          />
        </div>

        {/* d) "ملخص الفترة" — 2-3 Rule-Based Auto-Generated Insight Sentences */}
        <div className="lg:col-span-4 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <TwoDotsMark size={5} tone="brand" />
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              {isAr ? "ملخص الفترة" : "Period Summary"}
            </h2>
          </div>

          {periodSummarySentences.length === 0 ? (
            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
              {isAr
                ? "ابدأ بتسجيل الفواتير وحركات المخزون لتظهر لك مؤشرات الأداء تلقائياً."
                : "Record invoices and stock movements to see period insights here."}
            </p>
          ) : (
            <ul className="space-y-2.5 text-[13px] text-[var(--text-secondary)] leading-relaxed">
              {periodSummarySentences.map((sentence, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--brand)] shrink-0 mt-2" />
                  <span>{sentence}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* e) ONE Main Chart (Cash Flow) + ONE Secondary Chart (Top Products / Aging) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              {isAr ? "التدفق النقدي والمبيعات (آخر 6 أشهر)" : "Cash Flow & Sales (6 Months)"}
            </h2>
            <span className="text-[12px] text-[var(--text-muted)]">{currLabel}</span>
          </div>
          <CashFlowComparisonChart
            data={cashFlowChartData}
            currencyLabel={currLabel}
            locale={locale}
          />
        </div>

        <div className="lg:col-span-4 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="border-b border-[var(--border)] -mx-5 px-5">
              <Tabs<"products" | "aging">
                value={secondaryTab}
                onChange={setSecondaryTab}
                className="border-b-0"
                options={[
                  { value: "products", label: isAr ? "أكثر الأصناف مبيعاً" : "Top Products" },
                  { value: "aging", label: isAr ? "أعمار الذمم" : "Receivables Aging" },
                ]}
              />
            </div>

            {secondaryTab === "products" ? (
              <TopProductsBarChart
                items={topProducts}
                currencyLabel={currLabel}
                locale={locale}
                onSelect={() => router.push("/inventory")}
              />
            ) : (
              <ReceivablesAgingChart
                buckets={agingBuckets}
                currencyLabel={currLabel}
                onSelectBucket={() => router.push("/sales")}
              />
            )}
          </div>

          <div className="pt-3 border-t border-[var(--border)] flex justify-end">
            <Link
              href={secondaryTab === "products" ? "/reports" : "/sales"}
              className="text-[12px] font-medium text-[var(--brand)] hover:underline inline-flex items-center gap-1"
            >
              <span>{isAr ? "فتح التقرير الكامل" : "Open full report"}</span>
              <ArrowUpLeft size={13} weight="regular" className="icon-directional" />
            </Link>
          </div>
        </div>
      </div>

      {/* f) Recent Activity as a Clean Chronological Timeline (NOT a Table) */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            {isAr ? "أحدث الحركات في الشركة" : "Recent Activity"}
          </h2>
          <Link
            href="/sales"
            className="text-[12px] font-medium text-[var(--brand)] hover:underline inline-flex items-center gap-1"
          >
            <span>{isAr ? "سجل الفواتير" : "All invoices"}</span>
            <ArrowUpLeft size={13} weight="regular" className="icon-directional" />
          </Link>
        </div>

        {activityTimeline.length === 0 ? (
          <div className="py-10 text-center flex flex-col items-center gap-2 text-[13px] text-[var(--text-secondary)]">
            <TwoDotsMark size={6} tone="muted" />
            <span>{isAr ? "لا توجد حركات مسجلة بعد" : "No activity recorded yet"}</span>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {activityTimeline.map((item) => {
              const Icon = item.icon;
              const iconTone =
                item.tone === "positive"
                  ? "text-[var(--positive)]"
                  : item.tone === "brand"
                  ? "text-[var(--brand)]"
                  : "text-[var(--text-secondary)]";

              const content = (
                <div className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-[var(--bg-subtle)]/60 transition-colors duration-[120ms]">
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon size={16} weight="duotone" className={cn("shrink-0", iconTone)} />
                    <p className="text-[13px] text-[var(--text-primary)] truncate">
                      {item.sentence}
                    </p>
                  </div>
                  <span
                    title={formatDate(item.date, locale)}
                    className="text-[12px] text-[var(--text-muted)] whitespace-nowrap shrink-0"
                  >
                    {formatRelativeDate(item.date, locale)}
                  </span>
                </div>
              );

              if (item.invoice) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDrawerInvoice(item.invoice!)}
                    className="w-full text-start cursor-pointer"
                  >
                    {content}
                  </button>
                );
              }

              return (
                <Link key={item.id} href={item.href || "/"} className="block">
                  {content}
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Progressive-Disclosure Invoice Detail Drawer (on timeline click) */}
      <DetailDrawer
        isOpen={Boolean(drawerInvoice)}
        onClose={() => setDrawerInvoice(null)}
        title={drawerInvoice ? drawerInvoice.customerName : ""}
        code={drawerInvoice ? drawerInvoice.invoiceNumber : undefined}
        status={
          drawerInvoice && (
            <>
              <Badge
                tone={
                  drawerInvoice.status === "paid"
                    ? "success"
                    : drawerInvoice.status === "partially_paid"
                    ? "warning"
                    : "danger"
                }
                dot
              >
                {drawerInvoice.status === "paid"
                  ? isAr ? "مسددة" : "Paid"
                  : drawerInvoice.status === "partially_paid"
                  ? isAr ? "سداد جزئي" : "Partial"
                  : isAr ? "غير مسددة" : "Unpaid"}
              </Badge>
              <span className="text-[12px] text-[var(--text-muted)]">
                {formatDate(drawerInvoice.date, locale)}
              </span>
            </>
          )
        }
        actions={
          drawerInvoice && (
            <div className="flex items-center justify-between gap-2">
              <Button variant="secondary" onClick={() => setDrawerInvoice(null)}>
                {isAr ? "إغلاق" : "Close"}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  const inv = drawerInvoice;
                  setDrawerInvoice(null);
                  setPrintInvoice(inv);
                }}
              >
                <Printer size={15} weight="regular" />
                <span>{isAr ? "معاينة وطباعة الفاتورة" : "Print Invoice"}</span>
              </Button>
            </div>
          )
        }
      >
        {drawerInvoice && (
          <div className="space-y-5">
            <div className="p-4 rounded-[var(--radius-md)] bg-[var(--bg-app)] border border-[var(--border)] space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-[12px] text-[var(--text-secondary)]">
                  {isAr ? "الإجمالي النهائي" : "Grand Total"}
                </span>
                <Amount
                  value={drawerInvoice.grandTotal}
                  currency={organization.currency}
                  locale={locale}
                  showCurrency
                  className="text-[20px] font-semibold"
                />
              </div>
              <PaymentProgress
                paid={drawerInvoice.paidAmount || 0}
                total={drawerInvoice.grandTotal || 0}
                overdueDays={
                  drawerInvoice.status !== "paid" && drawerInvoice.dueDate
                    ? Math.max(0, daysBetween(drawerInvoice.dueDate))
                    : 0
                }
                isAr={isAr}
              />
            </div>

            <div className="space-y-2">
              <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
                {isAr ? "بنود الفاتورة" : "Line Items"} ({drawerInvoice.items?.length || 0})
              </h3>
              <div className="border border-[var(--border)] rounded-[var(--radius-md)] divide-y divide-[var(--border)]">
                {(drawerInvoice.items || []).map((it, idx) => (
                  <div
                    key={it.id || idx}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[13px]"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--text-primary)] truncate">
                        {it.productName}
                      </div>
                      <BdiCode className="text-[11px] text-[var(--text-muted)]">
                        {formatNumber(it.quantity)} × {formatNumber(it.unitPrice, 2)}
                      </BdiCode>
                    </div>
                    <Amount value={it.total} className="font-semibold shrink-0" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </DetailDrawer>

      {printInvoice && (
        <ZatcaInvoiceModal
          invoice={printInvoice}
          isOpen={true}
          onClose={() => setPrintInvoice(null)}
        />
      )}
    </div>
  );
}
