"use client";

import React from "react";
import Link from "next/link";
import { useERP } from "@/context/erp-context";
import { formatCurrency } from "@/lib/utils";
import {
  Bank as Landmark,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  FileXls as FileSpreadsheet,
  ArrowLeft,
  ArrowRight,
  ChartBar as BarChart3,
  CheckCircle as CheckCircle2,
  Clock,
  WarningCircle as AlertCircle,
  ShieldWarning as ShieldAlert,
} from "@phosphor-icons/react";

export default function ChecksReportsPage() {
  const { checks, treasuryAccounts, accounts, journalEntries, organization, locale } = useERP();
  const isAr = locale === "ar";

  // Registered Banks statistics (from treasuryAccounts type='bank_account' + GL bank accounts)
  const bankAccountsList = React.useMemo(() => {
    const seenIds = new Set<string>();
    const list: Array<{ id: string; name: string; code: string; glAccountId?: string; balance: number }> = [];

    const calcGlBalance = (glId?: string, glCode?: string, fallback = 0) => {
      if (!glId && !glCode) return fallback;
      let net = 0;
      let found = false;
      journalEntries.forEach((je) => {
        (je.lines || []).forEach((l) => {
          if ((glId && l.accountId === glId) || (glCode && l.accountCode === glCode)) {
            net += (Number(l.debit) || 0) - (Number(l.credit) || 0);
            found = true;
          }
        });
      });
      return found ? net : fallback;
    };

    treasuryAccounts
      .filter((t) => t.type === "bank_account")
      .forEach((t) => {
        const linkedAcc = accounts.find((a) => a.id === t.glAccountId || a.code === t.code);
        if (linkedAcc?.id) seenIds.add(linkedAcc.id);
        list.push({
          id: t.id,
          name: isAr ? t.nameAr : t.nameEn,
          code: linkedAcc?.code || t.code,
          glAccountId: linkedAcc?.id || t.glAccountId,
          balance: calcGlBalance(linkedAcc?.id || t.glAccountId, linkedAcc?.code, Number(t.balance) || 0),
        });
      });

    accounts
      .filter((a) => {
        if (seenIds.has(a.id)) return false;
        const isLeaf = a.level === 4 || !accounts.some((sub) => sub.parentId === a.id);
        if (!isLeaf) return false;
        const n = `${a.nameAr} ${a.nameEn}`.toLowerCase();
        return (n.includes("بنك") || n.includes("مصرف") || n.includes("bank")) && a.code.startsWith("1");
      })
      .forEach((a) => {
        list.push({
          id: `gl-${a.id}`,
          name: isAr ? a.nameAr : a.nameEn,
          code: a.code,
          glAccountId: a.id,
          balance: calcGlBalance(a.id, a.code, Number(a.balance) || 0),
        });
      });

    return list;
  }, [treasuryAccounts, accounts, journalEntries, isAr]);

  const totalBanksBalance = bankAccountsList.reduce((s, b) => s + b.balance, 0);

  // Statistics for Card 1: تقرير أوراق القبض (Incoming)
  const incomingChecks = checks.filter(c => c.type === "incoming");
  const totalIncomingAmount = incomingChecks.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const incomingCollected = incomingChecks.filter(c => c.status === "collected").length;
  const incomingInTreasury = incomingChecks.filter(c => c.status === "in_treasury").length;
  const incomingUnderCollection = incomingChecks.filter(c => c.status === "under_collection").length;

  // Statistics for Card 2: تقرير أوراق الدفع (Outgoing)
  const outgoingChecks = checks.filter(c => c.type === "outgoing");
  const totalOutgoingAmount = outgoingChecks.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const outgoingPaid = outgoingChecks.filter(c => c.status === "paid" || c.status === "cleared").length;
  const outgoingPending = outgoingChecks.filter(c => c.status === "pending" || c.status === "in_treasury").length;

  // Statistics for Card 3: محفظة الشيكات العامة (Total Portfolio)
  const totalPortfolioAmount = totalIncomingAmount + totalOutgoingAmount;
  const totalChecksCount = checks.length;

  const cards = [
    {
      id: "card_receivable",
      titleAr: "تقرير أوراق القبض",
      titleEn: "Receivable Notes Report",
      subtitleAr: "تحليل شامل لجميع أوراق القبض المستلمة من العملاء وحالات التحصيل والإيداع البنكي وتواريخ الاستحقاق",
      subtitleEn: "Detailed analytics of customer receivable notes, collection statuses and due dates",
      icon: ArrowDownLeft,
      color: "emerald",
      badgeAr: `${incomingChecks.length} شيك قبض`,
      badgeEn: `${incomingChecks.length} Notes`,
      amount: totalIncomingAmount,
      href: "/checks/report-receivable",
      metrics: [
        { labelAr: "في الخزينة", labelEn: "In Treasury", val: incomingInTreasury, color: "text-[var(--brand)]" },
        { labelAr: "برسم التحصيل", labelEn: "Under Collection", val: incomingUnderCollection, color: "text-[var(--warning)]" },
        { labelAr: "تم التحصيل", labelEn: "Collected", val: incomingCollected, color: "text-[var(--positive)]" },
      ]
    },
    {
      id: "card_payable",
      titleAr: "تقرير أوراق الدفع",
      titleEn: "Payable Notes Report",
      subtitleAr: "سجل كامل ومفصل لكافة الشيكات الصادرة للموردين والجهات الدائنة ومتابعة الصرف والخصم البنكي",
      subtitleEn: "Complete registry and tracking for outgoing supplier notes and bank clearances",
      icon: ArrowUpRight,
      color: "amber",
      badgeAr: `${outgoingChecks.length} شيك دفع`,
      badgeEn: `${outgoingChecks.length} Notes`,
      amount: totalOutgoingAmount,
      href: "/checks/report-payable",
      metrics: [
        { labelAr: "قيد الصرف", labelEn: "Pending", val: outgoingPending, color: "text-[var(--warning)]" },
        { labelAr: "تم الصرف بنكياً", labelEn: "Paid/Cleared", val: outgoingPaid, color: "text-[var(--positive)]" },
        { labelAr: "إجمالي المصدر", labelEn: "Total Issued", val: outgoingChecks.length, color: "text-[var(--text-primary)]" },
      ]
    },
    {
      id: "card_portfolio",
      titleAr: "محفظة الشيكات العامة",
      titleEn: "General Checks Portfolio",
      subtitleAr: "لوحة تحكم مركزية لمحفظة الشيكات المجمعة، إحصائيات السيولة المستقبلية، والتوزيع الزمني للاستحقاقات",
      subtitleEn: "Central command dashboard for total checks portfolio, expected cashflow and maturity schedules",
      icon: Wallet,
      color: "indigo",
      badgeAr: `${totalChecksCount} إجمالي الشيكات`,
      badgeEn: `${totalChecksCount} Total Checks`,
      amount: totalPortfolioAmount,
      href: "/checks",
      metrics: [
        { labelAr: "أوراق قبض", labelEn: "Receivables", val: incomingChecks.length, color: "text-[var(--positive)]" },
        { labelAr: "أوراق دفع", labelEn: "Payables", val: outgoingChecks.length, color: "text-[var(--warning)]" },
        { labelAr: "نسبة التحصيل", labelEn: "Collection Rate", val: incomingChecks.length ? `${Math.round((incomingCollected / incomingChecks.length) * 100)}%` : "0%", color: "text-[var(--brand)]" },
      ]
    },
    {
      id: "card_bank_statement",
      titleAr: "كشف حساب البنوك (حركة البنك)",
      titleEn: "Bank Account Statements",
      subtitleAr: "كشف حساب تفصيلي لكل بنك مسجل يوضح رصيد أول المدة من النقدية وكافة الحركات والقيود اليومية المتعلقة بالبنك",
      subtitleEn: "Detailed ledger statement for each registered bank including opening cash balance and all journal entries",
      icon: Landmark,
      color: "indigo",
      badgeAr: `${bankAccountsList.length} بنك مسجل`,
      badgeEn: `${bankAccountsList.length} Banks`,
      amount: totalBanksBalance,
      href: "/checks/bank-statement",
      metrics: [
        { labelAr: "البنوك المسجلة", labelEn: "Registered Banks", val: bankAccountsList.length, color: "text-[var(--brand)]" },
        { labelAr: "إيداعات/شيكات", labelEn: "Cheques", val: totalChecksCount, color: "text-[var(--positive)]" },
        { labelAr: "قيود اليومية", labelEn: "GL Entries", val: journalEntries.length, color: "text-[var(--text-primary)]" },
      ]
    }
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div>
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] mb-2 font-medium">
            <Link href="/checks" className="hover:text-[var(--positive)] transition-colors">
              {isAr ? "الشيكات والبنوك" : "Banks & Checks"}
            </Link>
            <span>/</span>
            <span className="text-[var(--positive)] font-bold">{isAr ? "تقارير الشيكات والبنوك" : "Reports"}</span>
          </div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <Landmark className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "تقارير الشيكات والبنوك" : "Cheques & Banks Reports"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? "المركز الموحد لتقارير أوراق القبض والدفع ومحفظة الشيكات النقدية والمصرفية"
              : "Unified hub for receivable, payable, and general portfolio analytical reports"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/checks/receivable"
            className="flex items-center gap-2 px-3.5 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-all"
          >
            <ArrowDownLeft className="w-4 h-4 text-[var(--positive)]" />
            <span>{isAr ? "سند استلام أ.ق" : "Receivable Notes"}</span>
          </Link>
          <Link
            href="/checks/payable"
            className="flex items-center gap-2 px-3.5 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-all"
          >
            <ArrowUpRight className="w-4 h-4 text-[var(--warning)]" />
            <span>{isAr ? "سند صرف أ.د" : "Payable Notes"}</span>
          </Link>
        </div>
      </div>

      {/* 4 Report Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        {cards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <div
              key={card.id}
              className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 flex flex-col justify-between hover:border-[var(--border-strong)] hover: hover: transition-all group relative overflow-hidden"
            >
              <div className="space-y-4">
                {/* Card Top Header */}
                <div className="flex items-center justify-between">
                  <div className={`w-12 h-12 rounded-[var(--radius-md)] flex items-center justify-center ${
                    card.color === "emerald"
                      ? "bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]"
                      : card.color === "amber"
                      ? "bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)]"
                      : "bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)]"
                  }`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                    card.color === "emerald"
                      ? "bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]"
                      : card.color === "amber"
                      ? "bg-[var(--warning-subtle)] text-[var(--warning)] border border-[var(--warning)]"
                      : "bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)]"
                  }`}>
                    {isAr ? card.badgeAr : card.badgeEn}
                  </span>
                </div>

                {/* Card Title & Description */}
                <div>
                  <div className="text-[11px] font-bold text-[var(--text-secondary)] font-mono">
                    {isAr ? `البطاقة رقم ${idx + 1}` : `Card #${idx + 1}`}
                  </div>
                  <h3 className="text-lg font-bold text-[var(--text-primary)] group-hover:text-[var(--positive)] transition-colors mt-0.5">
                    {isAr ? card.titleAr : card.titleEn}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-2 leading-relaxed">
                    {isAr ? card.subtitleAr : card.subtitleEn}
                  </p>
                </div>

                {/* Amount Highlight */}
                <div className="p-3.5 bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)]">
                  <span className="text-[11px] text-[var(--text-secondary)] block font-medium">
                    {isAr ? "إجمالي القيمة المالية:" : "Total Monetary Value:"}
                  </span>
                  <span className="text-xl font-mono font-black text-[var(--text-primary)] mt-1 block">
                    {formatCurrency(card.amount, organization.currency, locale)}
                  </span>
                </div>

                {/* Metrics Badges */}
                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  {card.metrics.map((m, mIdx) => (
                    <div key={mIdx} className="bg-[var(--bg-subtle)] p-2 rounded-[var(--radius-sm)] border border-[var(--border)]">
                      <span className="text-[10px] text-[var(--text-secondary)] block">{isAr ? m.labelAr : m.labelEn}</span>
                      <span className={`text-xs font-mono font-bold mt-0.5 block ${m.color}`}>{m.val}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Button */}
              <div className="pt-6 mt-4 border-t border-[var(--border)]">
                <Link
                  href={card.href}
                  className={`w-full flex items-center justify-center gap-2 py-3 px-4 rounded-[var(--radius-sm)] font-bold text-xs transition-all ${
                    card.color === "emerald"
                      ? "bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)]  "
                      : card.color === "amber"
                      ? "bg-[var(--warning)] hover:opacity-90 text-[var(--brand-on)]  "
                      : "bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)]  "
                  }`}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>{isAr ? `فتح ${card.titleAr}` : `Open ${card.titleEn}`}</span>
                  {isAr ? <ArrowLeft className="w-3.5 h-3.5 mr-1" /> : <ArrowRight className="w-3.5 h-3.5 ml-1" />}
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
