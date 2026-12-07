"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import { exportTableToExcel } from "@/lib/excel-export";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { ReportPrintHeader, ReportPrintFooter } from "@/components/ui/ReportPrintHeader";
import { DateRangePicker } from "@/components/ui/primitives/DateRangePicker";
import { PageHeader } from "@/components/ui/primitives/BrandMotifs";
import { Button } from "@/components/ui/primitives/Button";
import { Badge } from "@/components/ui/primitives/Badge";
import { EmptyState } from "@/components/ui/primitives/EmptyState";
import { Amount, BdiCode } from "@/components/ui/primitives/Numeric";
import {
  Bank,
  Printer,
  DownloadSimple,
  ArrowRight,
  MagnifyingGlass,
} from "@phosphor-icons/react";

interface RegisteredBankOption {
  id: string;
  nameAr: string;
  nameEn: string;
  code: string;
  accountNumber?: string;
  glAccountId?: string;
  glAccountCode?: string;
  fallbackBalance: number;
}

interface BankLedgerRow {
  id: string;
  date: string;
  entryNumber: string;
  referenceType: string;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
  isOpening?: boolean;
}

export default function BankAccountStatementPage() {
  const {
    treasuryAccounts,
    accounts,
    journalEntries,
    organization,
    fiscalPeriod,
    locale,
    isLoadingData,
  } = useERP();

  const isAr = locale === "ar";
  const activeYear = String(fiscalPeriod || new Date().getFullYear());
  const todayIso = new Date().toISOString().split("T")[0];

  const [selectedBankId, setSelectedBankId] = useState<string>("");
  const [fromDate, setFromDate] = useState<string>(`${activeYear}-01-01`);
  const [toDate, setToDate] = useState<string>(todayIso);
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Build unified list of ALL registered banks (from treasuryAccounts type='bank_account' + any GL bank leaf accounts under 1101)
  const bankOptions = useMemo<RegisteredBankOption[]>(() => {
    const list: RegisteredBankOption[] = [];
    const seenGlIds = new Set<string>();
    const seenGlCodes = new Set<string>();

    // 1. Registered bank accounts in Treasury
    treasuryAccounts
      .filter((t) => t.type === "bank_account")
      .forEach((t) => {
        const linkedAcc =
          accounts.find((a) => a.id === t.glAccountId) ||
          accounts.find((a) => a.code === t.code);
        if (linkedAcc?.id) seenGlIds.add(linkedAcc.id);
        if (linkedAcc?.code) seenGlCodes.add(linkedAcc.code);

        list.push({
          id: t.id,
          nameAr: t.nameAr || t.bankName || t.code,
          nameEn: t.nameEn || t.bankName || t.nameAr,
          code: linkedAcc?.code || t.code,
          accountNumber: t.accountNumber,
          glAccountId: linkedAcc?.id || t.glAccountId,
          glAccountCode: linkedAcc?.code,
          fallbackBalance: Number(t.balance) || 0,
        });
      });

    // 2. Any GL bank accounts in Chart of Accounts not yet registered in treasuryAccounts
    accounts
      .filter((a) => {
        if (seenGlIds.has(a.id) || seenGlCodes.has(a.code)) return false;
        const isLeaf = a.level === 4 || !accounts.some((sub) => sub.parentId === a.id);
        if (!isLeaf) return false;
        const nameLower = `${a.nameAr} ${a.nameEn}`.toLowerCase();
        const isBankName =
          nameLower.includes("بنك") ||
          nameLower.includes("مصرف") ||
          nameLower.includes("bank");
        return isBankName && a.code.startsWith("1");
      })
      .forEach((a) => {
        list.push({
          id: `gl-${a.id}`,
          nameAr: a.nameAr,
          nameEn: a.nameEn || a.nameAr,
          code: a.code,
          glAccountId: a.id,
          glAccountCode: a.code,
          fallbackBalance: Number(a.balance) || 0,
        });
      });

    return list;
  }, [treasuryAccounts, accounts]);

  // Sync bank from URL ?bankId=... or default to first registered bank
  useEffect(() => {
    if (bankOptions.length === 0) return;
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlBankId = params.get("bankId");
      if (urlBankId && bankOptions.some((b) => b.id === urlBankId)) {
        setSelectedBankId(urlBankId);
        return;
      }
    }
    if (!selectedBankId || !bankOptions.some((b) => b.id === selectedBankId)) {
      setSelectedBankId(bankOptions[0].id);
    }
  }, [bankOptions, selectedBankId]);

  const selectedBank = useMemo(
    () => bankOptions.find((b) => b.id === selectedBankId) || bankOptions[0] || null,
    [bankOptions, selectedBankId]
  );

  // Extract opening balance & all journal movements for the selected bank from the General Ledger
  const bankStatement = useMemo(() => {
    if (!selectedBank) {
      return {
        openingBalance: 0,
        totalDebit: 0,
        totalCredit: 0,
        closingBalance: 0,
        rows: [] as BankLedgerRow[],
      };
    }

    const matchesBankLine = (line: { accountId?: string; accountCode?: string; accountName?: string }) => {
      if (selectedBank.glAccountId && line.accountId === selectedBank.glAccountId) return true;
      if (selectedBank.glAccountCode && line.accountCode === selectedBank.glAccountCode) return true;
      return false;
    };

    const isOpeningEntry = (je: { referenceType?: string; entryNumber?: string; description?: string }) => {
      const rt = (je.referenceType || "").toLowerCase();
      const en = (je.entryNumber || "").toUpperCase();
      return (
        rt === "opening_entry" ||
        rt === "opening_balance" ||
        en.startsWith("OPENING") ||
        en.startsWith("OB-")
      );
    };

    const allMatchedLines: Array<{
      id: string;
      date: string;
      entryNumber: string;
      referenceType: string;
      description: string;
      debit: number;
      credit: number;
      isOpening: boolean;
    }> = [];

    journalEntries.forEach((je) => {
      const opening = isOpeningEntry(je);
      (je.lines || []).forEach((line, idx) => {
        if (!matchesBankLine(line)) return;
        const dr = Number(line.debit) || 0;
        const cr = Number(line.credit) || 0;
        if (dr === 0 && cr === 0) return;

        allMatchedLines.push({
          id: `${je.id}-${line.id || idx}`,
          date: je.date || `${activeYear}-01-01`,
          entryNumber: je.entryNumber || "-",
          referenceType: je.referenceType || "manual",
          description: line.description || je.description || (isAr ? "قيد يومية" : "Journal Entry"),
          debit: dr,
          credit: cr,
          isOpening: opening,
        });
      });
    });

    // Sort chronologically (opening entries first on the same date)
    allMatchedLines.sort((a, b) => {
      const d = a.date.localeCompare(b.date);
      if (d !== 0) return d;
      if (a.isOpening && !b.isOpening) return -1;
      if (!a.isOpening && b.isOpening) return 1;
      return a.entryNumber.localeCompare(b.entryNumber);
    });

    // Opening balance = all opening entries + all non-opening transactions strictly before fromDate
    let openingBalance = 0;
    const periodMovements: typeof allMatchedLines = [];

    allMatchedLines.forEach((row) => {
      if (row.isOpening) {
        if (!toDate || row.date <= toDate) {
          openingBalance += row.debit - row.credit;
        }
        return;
      }
      if (fromDate && row.date < fromDate) {
        openingBalance += row.debit - row.credit;
        return;
      }
      if (toDate && row.date > toDate) {
        return;
      }
      periodMovements.push(row);
    });

    let running = openingBalance;
    const rows: BankLedgerRow[] = [
      {
        id: "opening-balance-row",
        date: fromDate || `${activeYear}-01-01`,
        entryNumber: "OPENING",
        referenceType: "opening_entry",
        description: isAr
          ? `رصيد أول المدة من النقدية — ${selectedBank.nameAr}`
          : `Opening Cash Balance — ${selectedBank.nameEn}`,
        debit: openingBalance > 0 ? openingBalance : 0,
        credit: openingBalance < 0 ? Math.abs(openingBalance) : 0,
        runningBalance: openingBalance,
        isOpening: true,
      },
    ];

    let totalDebit = 0;
    let totalCredit = 0;

    periodMovements.forEach((mv) => {
      running += mv.debit - mv.credit;
      totalDebit += mv.debit;
      totalCredit += mv.credit;
      rows.push({
        id: mv.id,
        date: mv.date,
        entryNumber: mv.entryNumber,
        referenceType: mv.referenceType,
        description: mv.description,
        debit: mv.debit,
        credit: mv.credit,
        runningBalance: running,
      });
    });

    return {
      openingBalance,
      totalDebit,
      totalCredit,
      closingBalance: running,
      rows,
    };
  }, [selectedBank, journalEntries, fromDate, toDate, activeYear, isAr]);

  const filteredRows = useMemo(() => {
    if (!searchQuery.trim()) return bankStatement.rows;
    const q = searchQuery.toLowerCase().trim();
    return bankStatement.rows.filter(
      (r) =>
        r.isOpening ||
        r.entryNumber.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
    );
  }, [bankStatement.rows, searchQuery]);

  const refTypeLabel = (rt: string) => {
    const map: Record<string, { ar: string; en: string }> = {
      opening_entry: { ar: "رصيد أول المدة", en: "Opening Balance" },
      check_collection: { ar: "تحصيل شيك", en: "Cheque Collection" },
      check_payment: { ar: "صرف شيك", en: "Cheque Payment" },
      check_status: { ar: "حركة شيك", en: "Cheque Status" },
      cash_receipt: { ar: "سند قبض", en: "Cash Receipt" },
      cash_payment: { ar: "سند صرف", en: "Cash Payment" },
      sales_invoice: { ar: "مبيعات", en: "Sales" },
      purchase_invoice: { ar: "مشتريات", en: "Purchases" },
      manual: { ar: "قيد يومية", en: "Journal Entry" },
    };
    const m = map[rt];
    return m ? (isAr ? m.ar : m.en) : isAr ? "قيد محاسبي" : "GL Entry";
  };

  const handleExportExcel = () => {
    if (!selectedBank) return;
    const dataRows = filteredRows.map((r) => ({
      date: r.date,
      entryNumber: r.entryNumber,
      type: refTypeLabel(r.referenceType),
      description: r.description,
      debit: Number(r.debit.toFixed(2)),
      credit: Number(r.credit.toFixed(2)),
      balance: Number(r.runningBalance.toFixed(2)),
    }));

    dataRows.push({
      date: "",
      entryNumber: "",
      type: isAr ? "الإجمالي" : "Totals",
      description: isAr
        ? "إجمالي حركات الفترة والرصيد الختامي"
        : "Period Totals & Closing Balance",
      debit: Number(bankStatement.totalDebit.toFixed(2)),
      credit: Number(bankStatement.totalCredit.toFixed(2)),
      balance: Number(bankStatement.closingBalance.toFixed(2)),
    });

    exportTableToExcel({
      filename: isAr
        ? `كشف_حساب_بنك_${selectedBank.nameAr}_${fromDate}_${toDate}`
        : `Bank_Statement_${selectedBank.code}_${fromDate}_${toDate}`,
      sheetName: isAr ? "كشف حساب البنك" : "Bank Statement",
      organizationName: isAr ? organization.nameAr : organization.nameEn,
      title: isAr
        ? `كشف حساب بنك: ${selectedBank.nameAr} (${selectedBank.code}) — من ${fromDate} إلى ${toDate}`
        : `Bank Account Statement: ${selectedBank.nameEn} (${selectedBank.code}) — ${fromDate} to ${toDate}`,
      columns: [
        { header: isAr ? "التاريخ" : "Date", key: "date", width: 14 },
        { header: isAr ? "رقم القيد / المرجع" : "Entry / Ref #", key: "entryNumber", width: 22 },
        { header: isAr ? "النوع" : "Type", key: "type", width: 16 },
        { header: isAr ? "البيان / الشرح" : "Description", key: "description", width: 42 },
        { header: isAr ? "مدين (وارد)" : "Debit (In)", key: "debit", width: 16 },
        { header: isAr ? "دائن (صادر)" : "Credit (Out)", key: "credit", width: 16 },
        { header: isAr ? "الرصيد التراكمي" : "Running Balance", key: "balance", width: 18 },
      ],
      data: dataRows,
    });
  };

  if (isLoadingData) {
    return <TableSkeleton rows={8} columns={7} summaryCards={4} isAr={isAr} />;
  }

  return (
    <div className="space-y-4">
      <div className="print:hidden space-y-4">
        <div className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
          <Link href="/checks/reports" className="hover:text-[var(--brand)] inline-flex items-center gap-1">
            <ArrowRight size={14} weight="regular" />
            <span>{isAr ? "تقارير الشيكات والبنوك" : "Cheques & Banks Reports"}</span>
          </Link>
          <span>/</span>
          <span className="text-[var(--brand)] font-medium">
            {isAr ? "كشف حساب البنك" : "Bank Account Statement"}
          </span>
        </div>

        <PageHeader
          title={isAr ? "كشف حساب البنوك (حركة البنك من القيود اليومية)" : "Bank Account Statement"}
          subtitle={
            isAr
              ? "يعرض رصيد أول المدة من النقدية لكل بنك مسجل وكافة الحركات المتعلقة به من واقع حسابات الشركة وقيودها اليومية"
              : "Opening cash balance and complete general-ledger movements for every registered bank"
          }
          actions={
            <>
              <Button variant="secondary" onClick={handleExportExcel} disabled={!selectedBank}>
                <DownloadSimple size={16} weight="regular" />
                <span>{isAr ? "تصدير Excel" : "Export Excel"}</span>
              </Button>
              <Button variant="primary" onClick={() => window.print()} disabled={!selectedBank}>
                <Printer size={16} weight="regular" />
                <span>{isAr ? "طباعة الكشف" : "Print"}</span>
              </Button>
            </>
          }
        />

        {/* Filters Toolbar */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              {isAr ? "اختر البنك المسجل" : "Select Registered Bank"}
            </label>
            <select
              value={selectedBankId}
              onChange={(e) => setSelectedBankId(e.target.value)}
              className="w-full h-8.5 px-3 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[13px] font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
            >
              {bankOptions.length === 0 ? (
                <option value="">{isAr ? "لا توجد بنوك مسجلة" : "No registered banks"}</option>
              ) : (
                bankOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {isAr ? b.nameAr : b.nameEn} ({b.code})
                    {b.accountNumber ? ` — ${b.accountNumber}` : ""}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              {isAr ? "الفترة الزمنية" : "Date Range"}
            </label>
            <DateRangePicker
              from={fromDate}
              to={toDate}
              onChange={({ from, to }) => {
                setFromDate(from);
                setToDate(to);
              }}
              isAr={isAr}
              fiscalYear={activeYear}
              className="w-full"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              {isAr ? "بحث في القيود والبيان" : "Search Entries"}
            </label>
            <div className="relative">
              <MagnifyingGlass
                size={15}
                weight="regular"
                className="text-[var(--text-muted)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? "رقم القيد أو البيان..." : "Entry # or description..."}
                className="w-full h-8.5 ps-9 pe-3 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Print Letterhead */}
      <ReportPrintHeader
        organization={organization}
        reportTitleAr={
          selectedBank
            ? `كشف حساب بنك: ${selectedBank.nameAr} (${selectedBank.code})`
            : "كشف حساب البنك"
        }
        reportTitleEn={
          selectedBank
            ? `Bank Account Statement: ${selectedBank.nameEn} (${selectedBank.code})`
            : "Bank Account Statement"
        }
        dateFrom={fromDate}
        dateTo={toDate}
        locale={locale}
      />

      {!selectedBank ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] py-12">
          <EmptyState
            message={isAr ? "لا توجد حسابات بنكية مسجلة بعد" : "No bank accounts registered yet"}
            detail={
              isAr
                ? "يمكنك إضافة حسابات البنوك من شاشة الخزينة والحسابات لتظهر كشوف حساباتها هنا تلقائياً."
                : "Add bank accounts in Treasury & Accounts to inspect their statements here."
            }
          />
        </div>
      ) : (
        <>
          {/* 4 Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] px-5 py-4">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? "رصيد أول المدة (نقدية البنك)" : "Opening Cash Balance"}
              </div>
              <div className="text-[20px] font-semibold text-[var(--text-primary)] mt-1">
                <Amount value={bankStatement.openingBalance} currency={organization.currency} locale={locale} showCurrency />
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                {isAr ? "الرصيد المرحّل قبل الفترة" : "Balance carried forward"}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] px-5 py-4">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? "إجمالي الوارد / الإيداعات (مدين)" : "Total Inflows (Debit)"}
              </div>
              <div className="text-[20px] font-semibold text-[var(--positive)] mt-1">
                <Amount value={bankStatement.totalDebit} currency={organization.currency} locale={locale} showCurrency />
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                {isAr ? "حركات مدين خلال الفترة" : "Debit movements in period"}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] px-5 py-4">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? "إجمالي الصادر / المسحوبات (دائن)" : "Total Outflows (Credit)"}
              </div>
              <div className="text-[20px] font-semibold text-[var(--negative)] mt-1">
                <Amount value={bankStatement.totalCredit} currency={organization.currency} locale={locale} showCurrency />
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                {isAr ? "حركات دائن خلال الفترة" : "Credit movements in period"}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] px-5 py-4">
              <div className="text-[12px] text-[var(--text-secondary)]">
                {isAr ? "الرصيد الختامي للبنك" : "Closing Bank Balance"}
              </div>
              <div className="text-[20px] font-semibold text-[var(--brand)] mt-1">
                <Amount value={bankStatement.closingBalance} currency={organization.currency} locale={locale} showCurrency />
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5 flex items-center gap-1.5">
                <Bank size={13} weight="duotone" className="text-[var(--brand)]" />
                <BdiCode>{selectedBank.code}</BdiCode>
              </div>
            </div>
          </div>

          {/* Bank Ledger Movements Table */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bank size={18} weight="duotone" className="text-[var(--brand)]" />
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  {isAr ? selectedBank.nameAr : selectedBank.nameEn}
                </h2>
                <Badge tone="neutral">
                  <BdiCode>{selectedBank.code}</BdiCode>
                </Badge>
              </div>
              <span className="text-[12px] text-[var(--text-secondary)]">
                {isAr
                  ? `عدد الحركات خلال الفترة: ${Math.max(0, filteredRows.length - 1)}`
                  : `Period movements: ${Math.max(0, filteredRows.length - 1)}`}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-start border-collapse">
                <thead className="sticky top-0 z-10 bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border)]">
                  <tr>
                    <th className="px-4 py-2.5 text-start font-medium">{isAr ? "التاريخ" : "Date"}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{isAr ? "رقم القيد / المرجع" : "Entry #"}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{isAr ? "النوع" : "Type"}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{isAr ? "البيان / الشرح" : "Description"}</th>
                    <th className="px-4 py-2.5 text-end font-medium">{isAr ? "مدين (وارد)" : "Debit (In)"}</th>
                    <th className="px-4 py-2.5 text-end font-medium">{isAr ? "دائن (صادر)" : "Credit (Out)"}</th>
                    <th className="px-4 py-2.5 text-end font-medium">{isAr ? "الرصيد التراكمي" : "Running Balance"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredRows.map((row) => (
                    <tr
                      key={row.id}
                      className={
                        row.isOpening
                          ? "bg-[var(--brand-subtle)]/50 font-medium"
                          : "hover:bg-[var(--bg-subtle)]/60 transition-colors duration-[120ms]"
                      }
                    >
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <BdiCode className="text-[var(--text-secondary)]">
                          {formatDate(row.date, locale)}
                        </BdiCode>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <BdiCode className="font-semibold text-[var(--brand)]">
                          {row.entryNumber}
                        </BdiCode>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <Badge tone={row.isOpening ? "brand" : "neutral"}>
                          {refTypeLabel(row.referenceType)}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-[var(--text-primary)] max-w-[360px]">
                        {row.description}
                      </td>
                      <td className="px-4 py-2.5 text-end whitespace-nowrap">
                        {row.debit > 0 ? (
                          <Amount value={row.debit} className="text-[var(--positive)] font-semibold" />
                        ) : (
                          <span className="text-[var(--text-muted)]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-end whitespace-nowrap">
                        {row.credit > 0 ? (
                          <Amount value={row.credit} className="text-[var(--negative)] font-semibold" />
                        ) : (
                          <span className="text-[var(--text-muted)]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-end whitespace-nowrap font-semibold">
                        <Amount value={row.runningBalance} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[var(--bg-subtle)] border-t border-[var(--border-strong)] font-semibold text-[var(--text-primary)]">
                    <td colSpan={4} className="px-4 py-3">
                      {isAr
                        ? "إجمالي حركات الفترة والرصيد الختامي للبنك"
                        : "Total Period Movements & Closing Balance"}
                    </td>
                    <td className="px-4 py-3 text-end text-[var(--positive)]">
                      <Amount value={bankStatement.totalDebit} />
                    </td>
                    <td className="px-4 py-3 text-end text-[var(--negative)]">
                      <Amount value={bankStatement.totalCredit} />
                    </td>
                    <td className="px-4 py-3 text-end text-[var(--brand)]">
                      <Amount value={bankStatement.closingBalance} currency={organization.currency} locale={locale} showCurrency />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <ReportPrintFooter organization={organization} />
        </>
      )}
    </div>
  );
}
