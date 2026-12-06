"use client";

import React, { useState } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import {
  Wallet,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  Buildings as Building2,
  CreditCard,
  CheckCircle as CheckCircle2,
  ClockCounterClockwise as History,
  Money as Banknote,
  Trash as Trash2,
  CircleNotch as Loader2,
  WarningCircle as AlertCircle,
} from "@phosphor-icons/react";

export default function TreasuryPage() {
  const {
    treasuryAccounts, cashReceipts, cashPayments,
    customers, suppliers, accounts, createCashReceipt, deleteCashReceipt,
    createCashPayment, deleteCashPayment, organization, activeBranchId,
    currentUser, locale, hasPermission, showToast, isLoadingData
  } = useERP();

  const isAr = locale === "ar";
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const canManage = hasPermission(["super_admin", "tenant_admin", "accountant"]);

  // Receipt Form State
  const [rcpTreasuryId, setRcpTreasuryId] = useState("");
  const [rcpAmount, setRcpAmount] = useState<number>(0);
  const [rcpReceivedFrom, setRcpReceivedFrom] = useState("");
  const [rcpCustomerId, setRcpCustomerId] = useState<string>("");
  const [rcpCreditAccId, setRcpCreditAccId] = useState("");
  const [rcpNotes, setRcpNotes] = useState("");

  // Payment Form State
  const [payTreasuryId, setPayTreasuryId] = useState("");
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payPaidTo, setPayPaidTo] = useState("");
  const [paySupplierId, setPaySupplierId] = useState<string>("");
  const [payDebitAccId, setPayDebitAccId] = useState("");
  const [payNotes, setPayNotes] = useState("");

  const handleOpenReceiptModal = () => {
    setFormError(null);
    const defaultSafe = treasuryAccounts.find(t => t.isDefault || t.code === "SAFE-MAIN" || t.type === "cash_box")?.id || treasuryAccounts[0]?.id || "";
    setRcpTreasuryId(defaultSafe);
    setRcpCreditAccId(accounts.find(a => a.code === "1102001" || a.code === "1120")?.id || accounts[0]?.id || "");
    setRcpAmount(0);
    setRcpReceivedFrom("");
    setRcpCustomerId("");
    setRcpNotes("");
    setIsReceiptModalOpen(true);
  };

  const handleOpenPaymentModal = () => {
    setFormError(null);
    const defaultSafe = treasuryAccounts.find(t => t.isDefault || t.code === "SAFE-MAIN" || t.type === "cash_box")?.id || treasuryAccounts[0]?.id || "";
    setPayTreasuryId(defaultSafe);
    setPayDebitAccId(accounts.find(a => a.code === "2101001" || a.code === "2110")?.id || accounts[0]?.id || "");
    setPayAmount(0);
    setPayPaidTo("");
    setPaySupplierId("");
    setPayNotes("");
    setIsPaymentModalOpen(true);
  };

  const handleCreateReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (rcpAmount <= 0) {
      setFormError(isAr ? "يرجى تحديد مبلغ صحيح للسند" : "Please enter a valid amount");
      return;
    }

    setIsSubmitting(true);
    try {
      const receiptNumber = "RCP-" + Date.now().toString().slice(-6);
      const targetTreasury = rcpTreasuryId || treasuryAccounts[0]?.id || "";
      const targetCreditAcc = rcpCreditAccId || accounts.find(a => a.code === "1102001" || a.code === "1120")?.id || accounts[0]?.id || "";

      await createCashReceipt({
        organizationId: organization.id,
        branchId: activeBranchId,
        receiptNumber,
        date: new Date().toISOString().split("T")[0],
        treasuryAccountId: targetTreasury,
        amount: rcpAmount,
        currency: organization.currency,
        receivedFrom: rcpReceivedFrom || (customers.find(c => c.id === rcpCustomerId)?.nameAr || (isAr ? "عميل" : "Customer")),
        customerId: rcpCustomerId || undefined,
        creditAccountId: targetCreditAcc,
        notes: rcpNotes,
        createdBy: currentUser.name,
      });

      setIsReceiptModalOpen(false);
      setRcpAmount(0);
      setRcpNotes("");
    } catch (err: any) {
      console.error("Failed to create cash receipt:", err);
      const errMsg = err?.message || (isAr ? "فشل إنشاء سند القبض" : "Failed to create receipt");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (payAmount <= 0) {
      setFormError(isAr ? "يرجى تحديد مبلغ صحيح للسند" : "Please enter a valid amount");
      return;
    }

    setIsSubmitting(true);
    try {
      const paymentNumber = "PAY-" + Date.now().toString().slice(-6);
      const targetTreasury = payTreasuryId || treasuryAccounts[0]?.id || "";
      const targetDebitAcc = payDebitAccId || accounts.find(a => a.code === "2101001" || a.code === "2110")?.id || accounts[0]?.id || "";

      await createCashPayment({
        organizationId: organization.id,
        branchId: activeBranchId,
        paymentNumber,
        date: new Date().toISOString().split("T")[0],
        treasuryAccountId: targetTreasury,
        amount: payAmount,
        currency: organization.currency,
        paidTo: payPaidTo || (suppliers.find(s => s.id === paySupplierId)?.nameAr || (isAr ? "مورد / مصروف" : "Supplier")),
        supplierId: paySupplierId || undefined,
        debitAccountId: targetDebitAcc,
        notes: payNotes,
        createdBy: currentUser.name,
      });

      setIsPaymentModalOpen(false);
      setPayAmount(0);
      setPayNotes("");
    } catch (err: any) {
      console.error("Failed to create cash payment:", err);
      const errMsg = err?.message || (isAr ? "فشل إنشاء سند الصرف" : "Failed to create payment");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalLiquidCash = treasuryAccounts.reduce((sum, t) => sum + t.balance, 0);

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={7} summaryCards={4} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <Wallet className="w-6 h-6 text-[var(--warning)]" />
            <span>{isAr ? "الخزينة النقدية والحسابات البنكية" : "Treasury & Bank Accounts"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? ("إجمالي السيولة النقدية المتاحة: " + formatCurrency(totalLiquidCash, organization.currency, locale))
              : ("Total Liquid Assets: " + formatCurrency(totalLiquidCash, organization.currency, locale))}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleOpenReceiptModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all"
          >
            <ArrowDownLeft className="w-4 h-4" />
            <span>{isAr ? "تحرير سند قبض (إيداع)" : "New Cash Receipt"}</span>
          </button>
          <button
            onClick={handleOpenPaymentModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--negative)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-all"
          >
            <ArrowUpRight className="w-4 h-4" />
            <span>{isAr ? "تحرير سند صرف (مدفوعات)" : "New Cash Payment"}</span>
          </button>
        </div>
      </div>

      {/* Treasury Accounts Live Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {treasuryAccounts.map(t => (
          <div key={t.id} className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 hover:border-[var(--border-strong)] transition-all flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="font-mono font-bold text-xs bg-[var(--warning-subtle)] text-[var(--warning)] px-2 py-0.5 rounded-lg border border-[var(--warning)]">
                  {t.code}
                </span>
                <span className="text-[10px] bg-[var(--bg-subtle)] text-[var(--text-primary)] px-2 py-0.5 rounded-full font-bold">
                  {t.type === "cash_box" ? (isAr ? "خزينة نقدية" : "Cash Safe") : (isAr ? "حساب بنكي" : "Bank Account")}
                </span>
              </div>

              <h3 className="text-base font-bold text-[var(--text-primary)]">{isAr ? t.nameAr : t.nameEn}</h3>
              {t.accountNumber && (
                <div className="font-mono text-xs text-[var(--text-secondary)] mt-1">
                  {isAr ? "رقم الحساب: " : "Acc: "} {t.accountNumber}
                </div>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-[var(--border)] bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)]">
              <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "الرصيد الدفتري الحالي" : "Current Book Balance"}</span>
              <span className="text-xl font-black text-[var(--positive)] font-mono mt-0.5 block">
                {formatCurrency(t.balance, t.currency, locale)}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Transactions History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Receipts History */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <ArrowDownLeft className="w-5 h-5 text-[var(--positive)]" />
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                {isAr ? "أحدث سندات القبض (المقبوضات)" : "Recent Cash Receipts"}
              </h2>
            </div>
          </div>

          <div className="space-y-3">
            {cashReceipts.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-secondary)] font-sans">
                {isAr ? "لا توجد سندات قبض مسجلة" : "No cash receipts recorded"}
              </div>
            ) : (
              cashReceipts.map(rcp => (
                <div key={rcp.id} className="p-3 bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] flex items-center justify-between text-xs hover:border-[var(--border-strong)] transition-colors">
                  <div>
                    <div className="font-mono font-bold text-[var(--text-primary)]">{rcp.receiptNumber}</div>
                    <div className="text-[var(--text-secondary)] text-[11px] mt-0.5">{rcp.receivedFrom}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-left">
                      <div className="font-mono font-black text-[var(--positive)]">
                        +{formatCurrency(rcp.amount, rcp.currency, locale)}
                      </div>
                      <div className="text-[10px] text-[var(--text-secondary)]">{formatDate(rcp.date, locale)}</div>
                    </div>
                    {canManage && (
                      <button
                        onClick={async () => {
                          if (confirm(isAr ? "هل أنت متأكد من حذف سند القبض هذا؟" : "Delete this cash receipt?")) {
                            await deleteCashReceipt(rcp.id);
                          }
                        }}
                        title={isAr ? "حذف سند القبض" : "Delete"}
                        className="p-1 text-[var(--text-secondary)] hover:text-[var(--negative)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Payments History */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <ArrowUpRight className="w-5 h-5 text-[var(--negative)]" />
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                {isAr ? "أحدث سندات الصرف (المدفوعات)" : "Recent Cash Payments"}
              </h2>
            </div>
          </div>

          <div className="space-y-3">
            {cashPayments.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-secondary)] font-sans">
                {isAr ? "لا توجد سندات صرف مسجلة" : "No cash payments recorded"}
              </div>
            ) : (
              cashPayments.map(pay => (
                <div key={pay.id} className="p-3 bg-[var(--bg-subtle)] rounded-[var(--radius-md)] border border-[var(--border)] flex items-center justify-between text-xs hover:border-[var(--border-strong)] transition-colors">
                  <div>
                    <div className="font-mono font-bold text-[var(--text-primary)]">{pay.paymentNumber}</div>
                    <div className="text-[var(--text-secondary)] text-[11px] mt-0.5">{pay.paidTo}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-left">
                      <div className="font-mono font-black text-[var(--negative)]">
                        -{formatCurrency(pay.amount, pay.currency, locale)}
                      </div>
                      <div className="text-[10px] text-[var(--text-secondary)]">{formatDate(pay.date, locale)}</div>
                    </div>
                    {canManage && (
                      <button
                        onClick={async () => {
                          if (confirm(isAr ? "هل أنت متأكد من حذف سند الصرف هذا؟" : "Delete this cash payment?")) {
                            await deleteCashPayment(pay.id);
                          }
                        }}
                        title={isAr ? "حذف سند الصرف" : "Delete"}
                        className="p-1 text-[var(--text-secondary)] hover:text-[var(--negative)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Cash Receipt Modal */}
      <Modal
        isOpen={isReceiptModalOpen}
        onClose={() => !isSubmitting && setIsReceiptModalOpen(false)}
        title={isAr ? "تحرير سند قبض نقدية / بنكي" : "Issue Cash Receipt"}
      >
        <form onSubmit={handleCreateReceipt} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "الخزينة / الحساب البنكي المودع به *" : "Target Account *"}</label>
            <select
              value={rcpTreasuryId}
              onChange={(e) => setRcpTreasuryId(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-bold focus:outline-none focus:border-[var(--brand)]"
            >
              {treasuryAccounts.map(t => <option key={t.id} value={t.id}>{t.nameAr} ({formatCurrency(t.balance, t.currency, locale)})</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "المبلغ المقبوض *" : "Amount *"}</label>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={rcpAmount}
                onChange={(e) => setRcpAmount(parseFloat(e.target.value) || 0)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "العميل المسدد (اختياري)" : "Customer (Optional)"}</label>
              <select
                value={rcpCustomerId}
                onChange={(e) => {
                  setRcpCustomerId(e.target.value);
                  const c = customers.find(item => item.id === e.target.value);
                  if (c) setRcpReceivedFrom(c.nameAr);
                }}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
              >
                <option value="">{isAr ? "--- بدون ربط بعميل ---" : "None"}</option>
                {customers.map(c => <option key={c.id} value={c.id}>{c.nameAr}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "الحساب المقابل في شجرة الحسابات (دائن) *" : "Credit Account (COA) *"}</label>
            <select
              value={rcpCreditAccId}
              onChange={(e) => setRcpCreditAccId(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono text-xs focus:outline-none focus:border-[var(--brand)]"
            >
              {accounts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.code} - {isAr ? a.nameAr : a.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "استلمنا من السيد / الجهة" : "Received From"}</label>
            <input
              type="text"
              value={rcpReceivedFrom}
              onChange={(e) => setRcpReceivedFrom(e.target.value)}
              placeholder={isAr ? "اسم الدافع أو العميل..." : "Payer Name"}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "وذلك مقابل / البيان" : "Notes / Purpose"}</label>
            <textarea
              rows={2}
              value={rcpNotes}
              onChange={(e) => setRcpNotes(e.target.value)}
              placeholder={isAr ? "دفعة من حساب فاتورة مبيعات..." : "Payment for invoice..."}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsReceiptModalOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isAr ? "جاري الاعتماد..." : "Posting..."}</span>
                </>
              ) : (
                <span>{isAr ? "اعتماد سند القبض والقيد" : "Confirm Receipt & Post"}</span>
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Cash Payment Modal */}
      <Modal
        isOpen={isPaymentModalOpen}
        onClose={() => !isSubmitting && setIsPaymentModalOpen(false)}
        title={isAr ? "تحرير سند صرف نقدية / بنكي" : "Issue Cash Payment"}
      >
        <form onSubmit={handleCreatePayment} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "الخزينة / الحساب البنكي المصروف منه *" : "Source Account *"}</label>
            <select
              value={payTreasuryId}
              onChange={(e) => setPayTreasuryId(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-bold focus:outline-none focus:border-[var(--brand)]"
            >
              {treasuryAccounts.map(t => <option key={t.id} value={t.id}>{t.nameAr} ({formatCurrency(t.balance, t.currency, locale)})</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "المبلغ المصروف *" : "Amount *"}</label>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(parseFloat(e.target.value) || 0)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "المورد المستفيد (اختياري)" : "Supplier (Optional)"}</label>
              <select
                value={paySupplierId}
                onChange={(e) => {
                  setPaySupplierId(e.target.value);
                  const s = suppliers.find(item => item.id === e.target.value);
                  if (s) setPayPaidTo(s.nameAr);
                }}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
              >
                <option value="">{isAr ? "--- بدون ربط بمورد ---" : "None"}</option>
                {suppliers.map(s => <option key={s.id} value={s.id}>{s.nameAr}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "الحساب المقابل في شجرة الحسابات (مدين) *" : "Debit Account (COA) *"}</label>
            <select
              value={payDebitAccId}
              onChange={(e) => setPayDebitAccId(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono text-xs focus:outline-none focus:border-[var(--brand)]"
            >
              {accounts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.code} - {isAr ? a.nameAr : a.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "يصرف إلى السيد / الجهة" : "Paid To"}</label>
            <input
              type="text"
              value={payPaidTo}
              onChange={(e) => setPayPaidTo(e.target.value)}
              placeholder={isAr ? "اسم المستفيد أو المورد..." : "Payee Name"}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "وذلك مقابل / البيان" : "Notes / Purpose"}</label>
            <textarea
              rows={2}
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              placeholder={isAr ? "سداد مستحقات توريد بضاعة..." : "Payment for..."}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsPaymentModalOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2 bg-[var(--negative)] hover:opacity-90 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isAr ? "جاري الاعتماد..." : "Posting..."}</span>
                </>
              ) : (
                <span>{isAr ? "اعتماد سند الصرف والقيد" : "Confirm Payment & Post"}</span>
              )}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
