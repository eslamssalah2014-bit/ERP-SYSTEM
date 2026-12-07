"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useERP } from "@/context/erp-context";
import { cn, formatDate, formatNumber, getCurrencyLabel } from "@/lib/utils";
import { daysBetween, formatRelativeDate } from "@/lib/format-human";
import ZatcaInvoiceModal from "@/components/ui/ZatcaInvoiceModal";
import { Button } from "@/components/ui/primitives/Button";
import { Badge } from "@/components/ui/primitives/Badge";
import { Tabs } from "@/components/ui/primitives/Tabs";
import { EmptyState } from "@/components/ui/primitives/EmptyState";
import { Amount, Qty, BdiCode } from "@/components/ui/primitives/Numeric";
import { PageHeader } from "@/components/ui/primitives/BrandMotifs";
import {
  DetailDrawer,
  PaymentProgress,
} from "@/components/ui/primitives/InsightPrimitives";
import {
  SalesVsPurchases12MChart,
  MonthlyComparisonPoint,
  BrandDonutCard,
  DonutSegmentInput,
} from "@/components/ui/charts/DashboardCharts";
import { CostCenter, CostCenterType, JournalLine, Product, SalesInvoice } from "@/types/erp";
import {
  ArrowUpLeft,
  CheckCircle,
  Printer,
  Package,
} from "@phosphor-icons/react";

const MONTHS_AR = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];

const MONTHS_EN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

interface ReorderProductRow {
  product: Product;
  currentQty: number;
  reorderPoint: number;
}

/**
 * Calm skeleton matching the exact 3-row Dashboard layout while data loads.
 */
function DashboardSkeleton() {
  return (
    <div className="space-y-4">
      {/* Row 1 Header + 4 KPI cards */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-6 w-56 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)]" />
          <div className="h-4 w-80 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)]" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-24 rounded-[var(--radius-md)] bg-[var(--bg-subtle)]" />
          <div className="h-9 w-36 rounded-[var(--radius-md)] bg-[var(--bg-subtle)]" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 space-y-2.5"
          >
            <div className="h-3.5 w-28 rounded bg-[var(--bg-subtle)]" />
            <div className="h-7 w-36 rounded bg-[var(--bg-subtle)]" />
            <div className="h-3 w-20 rounded bg-[var(--bg-subtle)]" />
          </div>
        ))}
      </div>

      {/* Row 2: 2/3 big chart + 1/3 stacked donuts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 h-[360px] xl:h-[440px] bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="h-5 w-64 rounded bg-[var(--bg-subtle)]" />
            <div className="h-7 w-28 rounded-[var(--radius-md)] bg-[var(--bg-subtle)]" />
          </div>
          <div className="flex-1 mt-6 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] opacity-60" />
        </div>

        <div className="xl:col-span-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="h-[212px] bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 flex flex-col justify-between"
            >
              <div className="h-4 w-36 rounded bg-[var(--bg-subtle)]" />
              <div className="flex items-center gap-4">
                <div className="w-[112px] h-[112px] rounded-full border-[16px] border-[var(--bg-subtle)] shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-full rounded bg-[var(--bg-subtle)]" />
                  <div className="h-3 w-4/5 rounded bg-[var(--bg-subtle)]" />
                  <div className="h-3 w-3/5 rounded bg-[var(--bg-subtle)]" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Row 3: 3 equal cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-[340px] bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <div className="h-4 w-32 rounded bg-[var(--bg-subtle)]" />
              <div className="h-3.5 w-14 rounded bg-[var(--bg-subtle)]" />
            </div>
            {Array.from({ length: 5 }).map((__, r) => (
              <div key={r} className="flex items-center justify-between py-1">
                <div className="space-y-1.5">
                  <div className="h-3.5 w-36 rounded bg-[var(--bg-subtle)]" />
                  <div className="h-2.5 w-20 rounded bg-[var(--bg-subtle)]" />
                </div>
                <div className="h-4 w-16 rounded bg-[var(--bg-subtle)]" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Compact horizontal stock gauge for the "أصناف حد الطلب" card.
 */
function ReorderMiniGauge({
  current,
  reorderPoint,
  isAr,
}: {
  current: number;
  reorderPoint: number;
  isAr: boolean;
}) {
  const safeMin = Math.max(reorderPoint, 1);
  const ratio = current <= 0 ? 0 : Math.min(1, current / safeMin);
  const pct = Math.round(ratio * 100);
  const isCritical = current <= 0;

  const qtyText =
    current < 0
      ? isAr
        ? `عجز ${formatNumber(Math.abs(current))} (الحد ${formatNumber(reorderPoint)})`
        : `Deficit ${formatNumber(Math.abs(current))} (min ${formatNumber(reorderPoint)})`
      : isAr
      ? `${formatNumber(current)} من ${formatNumber(reorderPoint)}`
      : `${formatNumber(current)} of ${formatNumber(reorderPoint)}`;

  return (
    <div className="flex flex-col items-end gap-1 shrink-0 min-w-[104px]">
      <span
        className={cn(
          "text-[11.5px] font-medium tabular-nums whitespace-nowrap",
          isCritical ? "text-[var(--negative)]" : "text-[var(--warning)]"
        )}
      >
        {qtyText}
      </span>
      <div className="w-[88px] h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-[200ms]",
            isCritical ? "bg-[var(--negative)]" : "bg-[var(--warning)]"
          )}
          style={{ width: `${Math.max(pct, isCritical ? 8 : 6)}%` }}
        />
      </div>
    </div>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const {
    locale,
    organization,
    fiscalPeriod,
    salesInvoices,
    purchaseInvoices,
    products,
    categories,
    warehouses,
    customers,
    treasuryAccounts,
    checks,
    accounts,
    costCenters,
    journalEntries,
    getCustomerStatement,
    isLoadingData,
  } = useERP();

  const isAr = locale === "ar";
  const currLabel = getCurrencyLabel(organization.currency, locale);

  const [activeCheckTab, setActiveCheckTab] = useState<"incoming" | "outgoing">("incoming");
  const [drawerInvoice, setDrawerInvoice] = useState<SalesInvoice | null>(null);
  const [printInvoice, setPrintInvoice] = useState<SalesInvoice | null>(null);
  const [drawerProduct, setDrawerProduct] = useState<ReorderProductRow | null>(null);

  const activeYear = String(fiscalPeriod || new Date().getFullYear());
  const yearEndIso = `${activeYear}-12-31`;

  // Filter period-driven datasets by selected fiscal year in Header (strictly excluding non-posting quotations & POs)
  const periodSalesInvoices = useMemo(
    () =>
      salesInvoices.filter(
        (inv) =>
          inv.invoiceType !== "quotation" &&
          (!activeYear || (inv.date || "").startsWith(activeYear))
      ),
    [salesInvoices, activeYear]
  );

  const periodPurchaseInvoices = useMemo(
    () =>
      purchaseInvoices.filter(
        (inv) =>
          inv.invoiceType !== "purchase_order" &&
          (!activeYear || (inv.date || "").startsWith(activeYear))
      ),
    [purchaseInvoices, activeYear]
  );

  const periodJournalEntries = useMemo(
    () => journalEntries.filter((je) => !activeYear || (je.date || "").startsWith(activeYear)),
    [journalEntries, activeYear]
  );

  const upToYearJournalEntries = useMemo(
    () => journalEntries.filter((je) => !je.date || je.date <= yearEndIso),
    [journalEntries, yearEndIso]
  );

  // =========================================================================
  // ROW 1 — 4 KPI Metrics (exact content & order, driven by fiscalPeriod)
  // =========================================================================
  const totalSales = useMemo(
    () => periodSalesInvoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0),
    [periodSalesInvoices]
  );

  const totalPurchases = useMemo(
    () => periodPurchaseInvoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0),
    [periodPurchaseInvoices]
  );

  const totalTreasuryBalance = useMemo(() => {
    const cashAccs = accounts.filter((a) => a.code.startsWith("1101"));
    if (cashAccs.length > 0 && upToYearJournalEntries.length > 0) {
      let netCash = 0;
      cashAccs.forEach((acc) => {
        let dr = 0;
        let cr = 0;
        upToYearJournalEntries.forEach((entry) => {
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
  }, [accounts, upToYearJournalEntries, treasuryAccounts]);

  const totalReceivables = useMemo(() => {
    const arAcc =
      accounts.find((a) => a.code === "1102001") ||
      accounts.find((a) => a.code === "1102");
    if (arAcc && upToYearJournalEntries.length > 0) {
      let dr = 0;
      let cr = 0;
      upToYearJournalEntries.forEach((entry) => {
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
      const stmt = getCustomerStatement(c.id, undefined, yearEndIso);
      return sum + (stmt ? stmt.closingBalance : Number(c.currentBalance) || 0);
    }, 0);
  }, [accounts, upToYearJournalEntries, customers, getCustomerStatement, yearEndIso]);

  // =========================================================================
  // ROW 2 — 12-Month Sales vs Purchases + 2 Tonal Donuts
  // =========================================================================
  const monthly12Data = useMemo<MonthlyComparisonPoint[]>(() => {
    const salesByMonth = new Array<number>(12).fill(0);
    const purchByMonth = new Array<number>(12).fill(0);

    periodSalesInvoices.forEach((inv) => {
      if (!inv.date) return;
      const m = Number(inv.date.slice(5, 7)) - 1;
      if (m >= 0 && m < 12) {
        salesByMonth[m] += Number(inv.grandTotal) || 0;
      }
    });

    periodPurchaseInvoices.forEach((inv) => {
      if (!inv.date) return;
      const m = Number(inv.date.slice(5, 7)) - 1;
      if (m >= 0 && m < 12) {
        purchByMonth[m] += Number(inv.grandTotal) || 0;
      }
    });

    return Array.from({ length: 12 }, (_, idx) => ({
      monthKey: `${activeYear}-${String(idx + 1).padStart(2, "0")}`,
      label: isAr ? MONTHS_AR[idx] : MONTHS_EN[idx],
      sales: salesByMonth[idx],
      purchases: purchByMonth[idx],
    }));
  }, [periodSalesInvoices, periodPurchaseInvoices, activeYear, isAr]);

  // Donut 1: Sales by Product Category (filtered by fiscalPeriod)
  const salesByCategoryData = useMemo<DonutSegmentInput[]>(() => {
    const productMap = new Map<string, Product>();
    products.forEach((p) => productMap.set(p.id, p));

    const categoryMap = new Map<string, { id: string; name: string }>();
    categories.forEach((c) =>
      categoryMap.set(c.id, { id: c.id, name: isAr ? c.nameAr : c.nameEn })
    );

    const totals = new Map<string, { id: string; name: string; value: number }>();

    periodSalesInvoices.forEach((inv) => {
      (inv.items || []).forEach((it) => {
        const lineVal =
          Number(it.total) || Number(it.unitPrice) * Number(it.quantity) || 0;
        if (lineVal <= 0) return;
        const prod = productMap.get(it.productId);
        const catId = prod?.categoryId || "__uncategorized__";
        const catObj = categoryMap.get(catId);
        const catName =
          catObj?.name || (isAr ? "غير مصنف" : "Uncategorized");

        const existing = totals.get(catId) || { id: catId, name: catName, value: 0 };
        existing.value += lineVal;
        totals.set(catId, existing);
      });
    });

    return [...totals.values()].map((entry) => ({
      id: entry.id,
      name: entry.name,
      value: entry.value,
      href: "/sales/reports",
    }));
  }, [periodSalesInvoices, products, categories, isAr]);

  // Donut 2: Main Cost Centers only (rolling up child centers to their root ancestor)
  const mainCostCentersData = useMemo<DonutSegmentInput[]>(() => {
    if (costCenters.length === 0 || periodJournalEntries.length === 0) return [];

    const ccById = new Map<string, CostCenter>();
    costCenters.forEach((cc) => ccById.set(cc.id, cc));

    const findMainAncestor = (ccId: string): CostCenter | null => {
      let cur = ccById.get(ccId);
      const visited = new Set<string>();
      while (cur && cur.parentId && !visited.has(cur.id)) {
        visited.add(cur.id);
        const parent = ccById.get(cur.parentId);
        if (!parent) break;
        cur = parent;
      }
      return cur || null;
    };

    const isLiquidityOffset = (code?: string, name?: string) => {
      const c = code || "";
      const n = (name || "").toLowerCase();
      return (
        c.startsWith("1101") ||
        c.startsWith("1102") ||
        n.includes("خزينة") ||
        n.includes("بنك") ||
        n.includes("نقدية") ||
        n.includes("cash") ||
        n.includes("bank")
      );
    };

    const totals = new Map<string, { id: string; name: string; value: number }>();

    periodJournalEntries.forEach((entry) => {
      const tagged = (entry.lines || []).filter((l) => Boolean(l.costCenterId));
      if (tagged.length === 0) return;

      const byCc = new Map<string, JournalLine[]>();
      tagged.forEach((l) => {
        const list = byCc.get(l.costCenterId!) || [];
        list.push(l);
        byCc.set(l.costCenterId!, list);
      });

      byCc.forEach((ccLines, ccId) => {
        const mainCc = findMainAncestor(ccId);
        if (!mainCc) return;
        const ccType = (mainCc.costCenterType || mainCc.type || "expense") as CostCenterType;

        let validLines = ccLines;
        if (ccLines.length > 1) {
          const nonCash = ccLines.filter(
            (l) => !isLiquidityOffset(l.accountCode, l.accountName)
          );
          if (nonCash.length > 0 && nonCash.length < ccLines.length) {
            validLines = nonCash;
          } else if (ccType === "revenue") {
            const crOnly = ccLines.filter((l) => (Number(l.credit) || 0) > 0);
            if (crOnly.length > 0) validLines = crOnly;
          } else {
            const drOnly = ccLines.filter((l) => (Number(l.debit) || 0) > 0);
            if (drOnly.length > 0) validLines = drOnly;
          }
        }

        let amount = 0;
        validLines.forEach((l) => {
          amount += (Number(l.debit) || 0) + (Number(l.credit) || 0);
        });
        if (amount <= 0) return;

        const existing = totals.get(mainCc.id) || {
          id: mainCc.id,
          name: isAr ? mainCc.nameAr : mainCc.nameEn,
          value: 0,
        };
        existing.value += amount;
        totals.set(mainCc.id, existing);
      });
    });

    return [...totals.values()].map((entry) => ({
      id: entry.id,
      name: entry.name,
      value: entry.value,
      href: "/cost-centers/report",
    }));
  }, [costCenters, periodJournalEntries, isAr]);

  // =========================================================================
  // ROW 3 — Cheques (start) | Reorder Items (middle) | Recent 5 Invoices (end)
  // =========================================================================
  const periodChecks = useMemo(
    () =>
      checks.filter(
        (c) =>
          !activeYear ||
          !c.dueDate ||
          c.dueDate.startsWith(activeYear) ||
          (c.issueDate || "").startsWith(activeYear)
      ),
    [checks, activeYear]
  );

  const pendingReceivableChecks = useMemo(() => {
    const today = new Date().toISOString().split("T")[0];
    return periodChecks.filter(
      (c) =>
        c.type === "incoming" &&
        (c.status === "in_treasury" || c.status === "pending") &&
        (!c.dueDate || c.dueDate <= today || c.dueDate.startsWith(activeYear))
    );
  }, [periodChecks, activeYear]);

  const pendingPayableChecks = useMemo(
    () =>
      periodChecks.filter(
        (c) =>
          c.type === "outgoing" &&
          (c.status === "pending" || c.status === "in_treasury")
      ),
    [periodChecks]
  );

  const displayedChecks =
    activeCheckTab === "incoming" ? pendingReceivableChecks : pendingPayableChecks;

  const allReorderItems = useMemo<ReorderProductRow[]>(
    () =>
      products
        .map((product) => {
          const currentQty = Object.values(product.warehouseStock || {}).reduce(
            (sum, q) => sum + (Number(q) || 0),
            0
          );
          return {
            product,
            currentQty,
            reorderPoint: Number(product.minStockLevel) || 0,
          };
        })
        .filter((row) => row.currentQty <= row.reorderPoint)
        .sort((a, b) => a.currentQty - b.currentQty),
    [products]
  );

  const top5ReorderItems = useMemo(
    () => allReorderItems.slice(0, 5),
    [allReorderItems]
  );

  const latest5Invoices = useMemo(
    () =>
      [...periodSalesInvoices]
        .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
        .slice(0, 5),
    [periodSalesInvoices]
  );

  if (isLoadingData) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-4">
      {/* ===================================================================
          ROW 1 — Page Header + 4 KPI Cards (kept unchanged in content & order)
         =================================================================== */}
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

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] px-5 py-4">
          <div className="text-[12px] text-[var(--text-secondary)]">
            {isAr ? `إجمالي المبيعات (${currLabel})` : `Total Sales (${currLabel})`}
          </div>
          <div className="text-[22px] font-semibold text-[var(--text-primary)] mt-1">
            <Amount value={totalSales} />
          </div>
          <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
            <BdiCode>{formatNumber(periodSalesInvoices.length)}</BdiCode>{" "}
            {isAr ? "فاتورة صادرة" : "invoices"}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] px-5 py-4">
          <div className="text-[12px] text-[var(--text-secondary)]">
            {isAr ? `إجمالي المشتريات (${currLabel})` : `Total Purchases (${currLabel})`}
          </div>
          <div className="text-[22px] font-semibold text-[var(--text-primary)] mt-1">
            <Amount value={totalPurchases} />
          </div>
          <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
            <BdiCode>{formatNumber(periodPurchaseInvoices.length)}</BdiCode>{" "}
            {isAr ? "فاتورة شراء" : "bills"}
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] px-5 py-4">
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

        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] px-5 py-4">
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

      {/* ===================================================================
          ROW 2 — Charts (Desktop: 2/3 start + 1/3 end stacked; Tablet: full + 2 side-by-side)
         =================================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8">
          <SalesVsPurchases12MChart
            title={
              isAr
                ? "المبيعات مقابل المشتريات — آخر 12 شهر"
                : "Sales vs Purchases — 12 Months"
            }
            subtitle={
              isAr
                ? `السنة المالية ${activeYear} · القيم بـ (${currLabel})`
                : `FY ${activeYear} · Values in ${currLabel}`
            }
            data={monthly12Data}
            currencyLabel={currLabel}
            locale={locale}
          />
        </div>

        <div className="xl:col-span-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4">
          <BrandDonutCard
            title={isAr ? "المبيعات حسب التصنيف" : "Sales by Category"}
            items={salesByCategoryData}
            currencyLabel={currLabel}
            locale={locale}
            headerLinkLabel={isAr ? "التقرير" : "Report"}
            headerLinkHref="/sales/reports"
            onSelectSegment={() => router.push("/sales/reports")}
          />

          <BrandDonutCard
            title={isAr ? "مراكز التكلفة الرئيسية" : "Main Cost Centers"}
            items={mainCostCentersData}
            currencyLabel={currLabel}
            locale={locale}
            headerLinkLabel={isAr ? "التقرير" : "Report"}
            headerLinkHref="/cost-centers/report"
            onSelectSegment={() => router.push("/cost-centers/report")}
          />
        </div>
      </div>

      {/* ===================================================================
          ROW 3 — Three equal cards (~340px)
          Desktop (>=1280): [1-start] Cheques | [2-middle] Reorder | [3-end] Invoices
          Tablet (768-1279): 2 cols (Cheques + Reorder) + 1 (Invoices)
          Mobile (<768): Reorder -> Invoices -> Cheques
         =================================================================== */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* [1 — start] أوراق القبض والدفع */}
        <section className="order-3 md:order-1 xl:order-1 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] flex flex-col overflow-hidden min-h-[340px] xl:h-[340px]">
          <div className="px-4 pt-3.5 border-b border-[var(--border)] space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                {isAr ? "أوراق القبض والدفع" : "Receivable & Payable Cheques"}
              </h2>
              <Link
                href="/checks"
                className="text-[12px] font-medium text-[var(--brand)] hover:underline inline-flex items-center gap-0.5 shrink-0"
              >
                <span>{isAr ? "السجل" : "Register"}</span>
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

          <div className="divide-y divide-[var(--border)] flex-1 overflow-y-auto custom-scrollbar">
            {displayedChecks.length === 0 ? (
              <EmptyState
                message={isAr ? "لا توجد شيكات مستحقة حالياً" : "No pending cheques"}
              />
            ) : (
              displayedChecks.slice(0, 5).map((chk) => (
                <Link
                  key={chk.id}
                  href={activeCheckTab === "incoming" ? "/checks/receivable" : "/checks/payable"}
                  className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-subtle)] transition-colors duration-[120ms]"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                      {chk.partyName || chk.bankName}
                    </div>
                    <BdiCode className="text-[11px] text-[var(--text-muted)]">
                      {chk.checkNumber} · {formatDate(chk.dueDate, locale)}
                    </BdiCode>
                  </div>
                  <Amount
                    value={activeCheckTab === "outgoing" ? -Math.abs(chk.amount) : chk.amount}
                    className="font-semibold text-[13px] shrink-0"
                  />
                </Link>
              ))
            )}
          </div>
        </section>

        {/* [2 — middle] أصناف حد الطلب */}
        <section className="order-1 md:order-2 xl:order-2 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] flex flex-col overflow-hidden min-h-[340px] xl:h-[340px]">
          <div className="px-4 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-2 shrink-0">
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              {isAr ? "أصناف حد الطلب" : "Reorder Point Items"}
            </h2>
            {allReorderItems.length > 0 && (
              <BdiCode className="text-[12px] font-medium text-[var(--text-muted)]">
                {formatNumber(allReorderItems.length)}
              </BdiCode>
            )}
          </div>

          <div className="divide-y divide-[var(--border)] flex-1 overflow-y-auto custom-scrollbar">
            {top5ReorderItems.length === 0 ? (
              <div className="h-full min-h-[220px] flex flex-col items-center justify-center gap-2 px-4 text-center">
                <CheckCircle
                  size={28}
                  weight="duotone"
                  className="text-[var(--positive)]"
                />
                <p className="text-[13.5px] font-medium text-[var(--text-primary)]">
                  {isAr ? "كل الأصناف فوق حد الطلب" : "All items above reorder point"}
                </p>
              </div>
            ) : (
              top5ReorderItems.map((row) => (
                <button
                  key={row.product.id}
                  type="button"
                  onClick={() => setDrawerProduct(row)}
                  className="w-full text-start px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)] transition-colors duration-[120ms] cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                      {isAr ? row.product.nameAr : row.product.nameEn}
                    </div>
                    <BdiCode className="text-[11px] text-[var(--text-muted)] block truncate">
                      {row.product.sku}
                    </BdiCode>
                  </div>
                  <ReorderMiniGauge
                    current={row.currentQty}
                    reorderPoint={row.reorderPoint}
                    isAr={isAr}
                  />
                </button>
              ))
            )}
          </div>

          {allReorderItems.length > 5 && (
            <div className="px-4 py-2.5 border-t border-[var(--border)] bg-[var(--bg-app)]/50 shrink-0">
              <Link
                href="/inventory?view=low"
                className="text-[12px] font-medium text-[var(--brand)] hover:underline inline-flex items-center gap-1"
              >
                <span>
                  {isAr
                    ? `عرض كل الأصناف (${formatNumber(allReorderItems.length)})`
                    : `View all items (${allReorderItems.length})`}
                </span>
                <ArrowUpLeft size={13} weight="regular" className="icon-directional" />
              </Link>
            </div>
          )}
        </section>

        {/* [3 — end] فواتير البيع الأخيرة */}
        <section className="order-2 md:order-3 md:col-span-2 xl:col-span-1 xl:order-3 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] flex flex-col overflow-hidden min-h-[340px] xl:h-[340px]">
          <div className="px-4 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-2 shrink-0">
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              {isAr ? "فواتير البيع الأخيرة" : "Recent Sales Invoices"}
            </h2>
            <Link
              href="/sales"
              className="text-[12px] font-medium text-[var(--brand)] hover:underline inline-flex items-center gap-0.5 shrink-0"
            >
              <span>{isAr ? "عرض الكل" : "View all"}</span>
              <ArrowUpLeft size={13} weight="regular" className="icon-directional" />
            </Link>
          </div>

          <div className="divide-y divide-[var(--border)] flex-1 overflow-y-auto custom-scrollbar">
            {latest5Invoices.length === 0 ? (
              <EmptyState
                message={isAr ? "لا توجد فواتير لهذه الفترة" : "No invoices for this period"}
              />
            ) : (
              latest5Invoices.map((inv) => {
                const statusTone =
                  inv.status === "paid"
                    ? "success"
                    : inv.status === "partially_paid"
                    ? "warning"
                    : "danger";
                const statusLabel =
                  inv.status === "paid"
                    ? isAr
                      ? "مسددة"
                      : "Paid"
                    : inv.status === "partially_paid"
                    ? isAr
                      ? "جزئي"
                      : "Partial"
                    : isAr
                    ? "غير مسددة"
                    : "Unpaid";

                return (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => setDrawerInvoice(inv)}
                    className="w-full text-start px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)] transition-colors duration-[120ms] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <BdiCode className="text-[12px] font-semibold text-[var(--brand)] shrink-0">
                          {inv.invoiceNumber}
                        </BdiCode>
                        <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                          {inv.customerName}
                        </span>
                      </div>
                      <span
                        title={formatDate(inv.date, locale)}
                        className="text-[11px] text-[var(--text-muted)] block mt-0.5"
                      >
                        {formatRelativeDate(inv.date, locale)}
                      </span>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <Amount value={inv.grandTotal} className="text-[13px] font-semibold" />
                      <Badge tone={statusTone} dot>
                        {statusLabel}
                      </Badge>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* ===================================================================
          DETAIL DRAWER — Reorder Product Quick Inspection
         =================================================================== */}
      <DetailDrawer
        isOpen={Boolean(drawerProduct)}
        onClose={() => setDrawerProduct(null)}
        title={
          drawerProduct
            ? isAr
              ? drawerProduct.product.nameAr
              : drawerProduct.product.nameEn
            : ""
        }
        code={drawerProduct?.product.sku}
        status={
          drawerProduct && (
            <Badge tone={drawerProduct.currentQty <= 0 ? "danger" : "warning"} dot>
              {drawerProduct.currentQty <= 0
                ? isAr
                  ? "نفاد / عجز مخزون"
                  : "Out of stock"
                : isAr
                ? "تحت حد الطلب"
                : "Below reorder point"}
            </Badge>
          )
        }
        actions={
          drawerProduct && (
            <div className="flex items-center justify-between gap-2">
              <Button variant="secondary" onClick={() => setDrawerProduct(null)}>
                {isAr ? "إغلاق" : "Close"}
              </Button>
              <div className="flex items-center gap-2">
                <Link href={`/inventory/kardex?productId=${drawerProduct.product.id}`}>
                  <Button variant="secondary">
                    <Package size={15} weight="regular" />
                    <span>{isAr ? "كارت الصنف" : "Stock Card"}</span>
                  </Button>
                </Link>
                <Link
                  href={`/inventory?q=${encodeURIComponent(drawerProduct.product.sku)}`}
                >
                  <Button variant="primary">
                    {isAr ? "فتح في المخزون" : "Open in Inventory"}
                  </Button>
                </Link>
              </div>
            </div>
          )
        }
      >
        {drawerProduct && (
          <div className="space-y-4">
            <div className="p-4 rounded-[var(--radius-md)] bg-[var(--bg-app)] border border-[var(--border)] grid grid-cols-2 gap-3 text-[13px]">
              <div>
                <span className="text-[11.5px] text-[var(--text-secondary)] block">
                  {isAr ? "الرصيد الحالي" : "Current Stock"}
                </span>
                <Qty
                  value={drawerProduct.currentQty}
                  className="text-[18px] font-semibold mt-0.5 block"
                />
              </div>
              <div>
                <span className="text-[11.5px] text-[var(--text-secondary)] block">
                  {isAr ? "حد إعادة الطلب" : "Reorder Point"}
                </span>
                <BdiCode className="text-[18px] font-semibold text-[var(--text-primary)] mt-0.5 block">
                  {formatNumber(drawerProduct.reorderPoint)}
                </BdiCode>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
                {isAr ? "توزيع الأرصدة بالمستودعات" : "Warehouse Breakdown"}
              </h3>
              <div className="border border-[var(--border)] rounded-[var(--radius-md)] divide-y divide-[var(--border)]">
                {warehouses.map((wh) => {
                  const qty = Number(drawerProduct.product.warehouseStock?.[wh.id]) || 0;
                  return (
                    <div
                      key={wh.id}
                      className="px-3.5 py-2.5 flex items-center justify-between text-[13px]"
                    >
                      <span className="text-[var(--text-primary)]">
                        {isAr ? wh.nameAr : wh.nameEn}{" "}
                        <BdiCode className="text-[11px] text-[var(--text-muted)]">
                          ({wh.code})
                        </BdiCode>
                      </span>
                      <Qty value={qty} className="font-semibold" />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </DetailDrawer>

      {/* ===================================================================
          DETAIL DRAWER — Recent Sales Invoice Quick Preview
         =================================================================== */}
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
                  ? isAr
                    ? "مسددة"
                    : "Paid"
                  : drawerInvoice.status === "partially_paid"
                  ? isAr
                    ? "سداد جزئي"
                    : "Partial"
                  : isAr
                  ? "غير مسددة"
                  : "Unpaid"}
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
