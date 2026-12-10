"use client";

import React, { useState, useEffect } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import Modal from "./Modal";
import {
  Printer,
  CheckCircle as CheckCircle2,
  Buildings as Building2,
  Wallet,
  EnvelopeSimple as Mail,
  PaperPlaneTilt as Send,
} from "@phosphor-icons/react";

export interface VoucherPrintData {
  voucherType: "cash_receipt" | "cash_payment" | "check_receipt" | "check_payment";
  voucherNumber: string;
  date: string;
  amount: number;
  currency?: string;
  partyName: string;
  partyType?: "customer" | "supplier" | "general";
  treasuryOrBankName?: string;
  accountName?: string;
  costCenterName?: string;
  notes?: string;
  linkedInvoices?: Array<{ invoiceNumber: string; amount: number }>;
  // Check specific
  checkNumber?: string;
  draweeBank?: string;
  dueDate?: string;
  checksList?: Array<{
    checkNumber: string;
    draweeBank: string;
    amount: number;
    dueDate: string;
    partyName?: string;
  }>;
}

interface VoucherPrintModalProps {
  voucher: VoucherPrintData | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function VoucherPrintModal({ voucher, isOpen, onClose }: VoucherPrintModalProps) {
  const { organization, customers, suppliers, locale, showToast } = useERP();
  const [showEmailPanel, setShowEmailPanel] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const isAr = locale === "ar";

  useEffect(() => {
    if (voucher && isOpen) {
      const cust = customers.find(c => c.nameAr === voucher.partyName);
      const supp = suppliers.find(s => s.nameAr === voucher.partyName);
      setRecipientEmail(cust?.email || supp?.email || "");
      setEmailSubject(
        isAr
          ? `صورة سند رقم ${voucher.voucherNumber} - ${organization.nameAr}`
          : `Voucher ${voucher.voucherNumber} - ${organization.nameEn}`
      );
      setEmailBody(
        isAr
          ? `السادة / ${voucher.partyName} المحترمين،\nتحية طيبة وبعد،\nمرفق لسيادتكم صورة السند رقم (${voucher.voucherNumber}) بتاريخ ${voucher.date} بمبلغ ${formatCurrency(voucher.amount, (voucher.currency || organization.currency) as any, locale)}.\n\nمع خالص التحية،\n${organization.nameAr}`
          : `Dear ${voucher.partyName},\nPlease find attached Voucher (${voucher.voucherNumber}) dated ${voucher.date} with amount ${formatCurrency(voucher.amount, (voucher.currency || organization.currency) as any, locale)}.\n\nBest regards,\n${organization.nameEn}`
      );
      setShowEmailPanel(false);
    }
  }, [voucher, isOpen, customers, suppliers, organization, isAr, locale]);

  if (!voucher) return null;

  const handleSendByEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientEmail.trim()) {
      showToast(isAr ? "يرجى إدخال البريد الإلكتروني للمستلم" : "Please enter recipient email", "error");
      return;
    }
    const printEl = document.getElementById("printable-voucher");
    if (printEl) {
      const htmlSnapshot = `<!DOCTYPE html><html dir="${isAr ? "rtl" : "ltr"}" lang="${isAr ? "ar" : "en"}"><head><meta charset="utf-8"/><title>${emailSubject}</title><style>body{font-family:Tahoma,Arial,sans-serif;padding:24px;color:#0f172a;background:#fff}</style></head><body>${printEl.innerHTML}</body></html>`;
      const blob = new Blob([htmlSnapshot], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${voucher.voucherNumber}.html`;
      a.click();
      URL.revokeObjectURL(url);
    }
    const mailtoUrl = `mailto:${encodeURIComponent(recipientEmail.trim())}?subject=${encodeURIComponent(
      emailSubject
    )}&body=${encodeURIComponent(emailBody)}`;
    window.open(mailtoUrl, "_blank");
    showToast(
      isAr
        ? `تم تجهيز وإرسال صورة السند (${voucher.voucherNumber}) إلى ${recipientEmail}`
        : `Voucher (${voucher.voucherNumber}) sent to ${recipientEmail}`,
      "success"
    );
  };

  const getVoucherTitle = () => {
    switch (voucher.voucherType) {
      case "cash_receipt":
        return isAr ? "سند قبض نقدي" : "Cash Receipt Voucher";
      case "cash_payment":
        return isAr ? "سند صرف نقدي" : "Cash Payment Voucher";
      case "check_receipt":
        return isAr ? "سند استلام أ.ق (أوراق قبض)" : "Receivable Notes Voucher (سند استلام أ.ق)";
      case "check_payment":
        return isAr ? "سند صرف أ.د (أوراق دفع)" : "Payable Notes Voucher (سند صرف أ.د)";
      default:
        return isAr ? "سند مالي" : "Financial Voucher";
    }
  };

  const getVoucherColor = () => {
    if (voucher.voucherType === "cash_receipt" || voucher.voucherType === "check_receipt") {
      return "text-[var(--positive)] border-[var(--border-strong)] bg-[var(--positive-subtle)]";
    }
    return "text-[var(--warning)] border-[var(--warning)] bg-[var(--warning-subtle)]";
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${getVoucherTitle()} (${voucher.voucherNumber})`}
      maxWidth="2xl"
    >
      <div className="space-y-6 text-[var(--text-primary)]" id="printable-voucher">
        {/* Header */}
        <div className="flex justify-between items-start border-b border-[var(--border)] pb-4">
          <div>
            <div className="text-xl font-bold text-[var(--text-primary)] tracking-tight">{organization.nameAr}</div>
            <div className="text-xs text-[var(--text-secondary)] font-medium">{organization.nameEn}</div>
            <div className="text-xs text-[var(--text-primary)] mt-1">
              {isAr ? "الرقم الضريبي: " : "VAT No: "}
              <span className="font-mono font-bold text-[var(--positive)]">{organization.taxNumber}</span>
            </div>
            <div className="text-xs text-[var(--text-secondary)]">{organization.address}</div>
          </div>
          <div className="text-left flex flex-col items-end">
            <div className={`px-3 py-1 rounded-full text-xs font-bold border ${getVoucherColor()}`}>
              {getVoucherTitle()}
            </div>
            <div className="mt-2 text-right">
              <span className="text-[10px] text-[var(--text-secondary)] block">{isAr ? "رقم السند:" : "Voucher No:"}</span>
              <span className="font-mono font-bold text-[var(--text-primary)] text-base">{voucher.voucherNumber}</span>
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              {formatDate(voucher.date, locale)}
            </div>
          </div>
        </div>

        {/* Amount Box */}
        <div className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] p-4 flex flex-col sm:flex-row justify-between items-center gap-4">
          <div>
            <span className="text-xs text-[var(--text-secondary)] block">
              {voucher.voucherType.includes("receipt")
                ? (isAr ? "المبلغ المقبوض:" : "Received Amount:")
                : (isAr ? "المبلغ المصروف:" : "Paid Amount:")}
            </span>
            <div className="text-2xl font-bold font-mono text-[var(--positive)] mt-0.5">
              {formatCurrency(voucher.amount, (voucher.currency || organization.currency) as any, locale)}
            </div>
          </div>
          {voucher.treasuryOrBankName && (
            <div className="text-xs bg-[var(--bg-surface)] px-3 py-2 rounded-lg border border-[var(--border)] text-[var(--text-primary)] flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[var(--positive)]" />
              <span>{isAr ? "الخزينة / الحساب: " : "Treasury/Account: "}</span>
              <span className="font-bold text-[var(--text-primary)]">{voucher.treasuryOrBankName}</span>
            </div>
          )}
        </div>

        {/* Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-[var(--bg-surface)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)]">
          <div>
            <span className="text-[var(--text-secondary)] block">
              {voucher.voucherType.includes("receipt")
                ? (isAr ? "استلمنا من السيد / السادة:" : "Received From:")
                : (isAr ? "يصرف إلى السيد / السادة:" : "Paid To:")}
            </span>
            <div className="font-bold text-[var(--text-primary)] text-sm mt-1">{voucher.partyName}</div>
          </div>

          {voucher.accountName && (
            <div>
              <span className="text-[var(--text-secondary)] block">{isAr ? "الحساب المقابل:" : "Account:"}</span>
              <div className="font-semibold text-[var(--text-primary)] mt-1">{voucher.accountName}</div>
            </div>
          )}

          {voucher.costCenterName && (
            <div>
              <span className="text-[var(--text-secondary)] block">{isAr ? "مركز التكلفة / المشروع:" : "Cost Center / Project:"}</span>
              <div className="font-semibold text-[var(--positive)] mt-1">{voucher.costCenterName}</div>
            </div>
          )}

          {voucher.checkNumber && (
            <div>
              <span className="text-[var(--text-secondary)] block">{isAr ? "رقم الشيك:" : "Check Number:"}</span>
              <div className="font-mono font-bold text-[var(--warning)] mt-1">{voucher.checkNumber}</div>
            </div>
          )}

          {voucher.draweeBank && (
            <div>
              <span className="text-[var(--text-secondary)] block">{isAr ? "مسحوب على بنك:" : "Drawee Bank:"}</span>
              <div className="font-semibold text-[var(--text-primary)] mt-1">{voucher.draweeBank}</div>
            </div>
          )}

          {voucher.dueDate && (
            <div>
              <span className="text-[var(--text-secondary)] block">{isAr ? "تاريخ الاستحقاق:" : "Due Date:"}</span>
              <div className="font-mono font-medium text-[var(--text-primary)] mt-1">{formatDate(voucher.dueDate, locale)}</div>
            </div>
          )}
        </div>

        {/* Multi Checks Table if provided */}
        {voucher.checksList && voucher.checksList.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-[var(--text-primary)]">{isAr ? "بيانات الشيكات المدرجة بالسند:" : "Voucher Checks:"}</h4>
            <div className="overflow-x-auto border border-[var(--border)] rounded-lg">
              <table className="w-full text-xs text-right divide-y divide-[var(--border)]">
                <thead className="bg-[var(--bg-surface)] text-[var(--text-secondary)] font-semibold">
                  <tr>
                    <th className="p-2">#</th>
                    <th className="p-2">{isAr ? "رقم الشيك" : "Check No"}</th>
                    <th className="p-2">{isAr ? "البنك المسحوب عليه" : "Drawee Bank"}</th>
                    <th className="p-2 text-center">{isAr ? "تاريخ الاستحقاق" : "Due Date"}</th>
                    <th className="p-2 text-left">{isAr ? "المبلغ" : "Amount"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {voucher.checksList.map((chk, idx) => (
                    <tr key={idx} className="hover:bg-[var(--bg-subtle)]">
                      <td className="p-2 text-[var(--text-secondary)]">{idx + 1}</td>
                      <td className="p-2 font-mono font-bold text-[var(--warning)]">{chk.checkNumber}</td>
                      <td className="p-2 text-[var(--text-primary)]">{chk.draweeBank}</td>
                      <td className="p-2 text-center font-mono text-[var(--text-secondary)]">{formatDate(chk.dueDate, locale)}</td>
                      <td className="p-2 text-left font-mono font-bold text-[var(--positive)]">{formatCurrency(chk.amount, (voucher.currency || organization.currency) as any, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Linked Invoices (UI 1 — replaces raw [ALLOC:...] tag) */}
        {voucher.linkedInvoices && voucher.linkedInvoices.length > 0 && (
          <div className="bg-[var(--bg-subtle)] p-3 rounded-lg border border-[var(--border)] text-xs space-y-1.5">
            <span className="text-[var(--text-secondary)] block font-semibold">
              {isAr ? "الفواتير المسددة بهذا السند:" : "Allocated Invoices:"}
            </span>
            <div className="flex flex-wrap gap-2">
              {voucher.linkedInvoices.map((li, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border)] font-mono text-[11px] text-[var(--text-primary)]"
                >
                  <span className="font-semibold">{li.invoiceNumber}</span>
                  <span className="text-[var(--text-secondary)]">
                    ({formatCurrency(li.amount, (voucher.currency || organization.currency) as any, locale)})
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Notes */}
        {voucher.notes && voucher.notes.replace(/\[ALLOC:\[[^\]]*\]\]/g, "").trim() && (
          <div className="bg-[var(--bg-subtle)] p-3 rounded-lg border border-[var(--border)] text-xs">
            <span className="text-[var(--text-secondary)] block font-semibold">{isAr ? "البيان / ملاحظات:" : "Statement / Notes:"}</span>
            <p className="text-[var(--text-primary)] mt-1 leading-relaxed">
              {voucher.notes.replace(/\[ALLOC:\[[^\]]*\]\]/g, "").trim()}
            </p>
          </div>
        )}

        {/* Signatures */}
        <div className="grid grid-cols-4 gap-4 border-t border-[var(--border)] pt-6 text-center text-xs">
          <div>
            <span className="text-[var(--text-secondary)] block">{isAr ? "أمين الخزينة" : "Cashier"}</span>
            <div className="h-10 border-b border-dashed border-[var(--border-strong)] mt-2"></div>
          </div>
          <div>
            <span className="text-[var(--text-secondary)] block">{isAr ? "المحاسب" : "Accountant"}</span>
            <div className="h-10 border-b border-dashed border-[var(--border-strong)] mt-2"></div>
          </div>
          <div>
            <span className="text-[var(--text-secondary)] block">{isAr ? "المدير المالي" : "Financial Manager"}</span>
            <div className="h-10 border-b border-dashed border-[var(--border-strong)] mt-2"></div>
          </div>
          <div>
            <span className="text-[var(--text-secondary)] block">{isAr ? "المستلم" : "Recipient"}</span>
            <div className="h-10 border-b border-dashed border-[var(--border-strong)] mt-2"></div>
          </div>
        </div>

        {showEmailPanel && (
          <form onSubmit={handleSendByEmail} className="p-4 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] space-y-3 print:hidden">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">{isAr ? "البريد الإلكتروني للمستلم *" : "Recipient Email *"}</label>
                <input
                  type="email"
                  required
                  placeholder="partner@example.com"
                  value={recipientEmail}
                  onChange={e => setRecipientEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">{isAr ? "عنوان الرسالة" : "Subject"}</label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={e => setEmailSubject(e.target.value)}
                  className="w-full px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="submit"
                className="flex items-center gap-1.5 px-4 py-1.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] rounded-[var(--radius-sm)] text-xs font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isAr ? "إرسال وتحميل صورة السند" : "Send & Download Copy"}</span>
              </button>
            </div>
          </form>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-4 border-t border-[var(--border)] print:hidden">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-lg text-sm transition-colors cursor-pointer"
          >
            {isAr ? "إغلاق" : "Close"}
          </button>
          <button
            type="button"
            onClick={() => setShowEmailPanel(prev => !prev)}
            className="flex items-center gap-2 px-4 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-medium rounded-lg text-sm transition-colors cursor-pointer"
          >
            <Mail className="w-4 h-4" />
            <span>{isAr ? "إرسال صورة بالإيميل" : "Send via Email"}</span>
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-medium rounded-lg text-sm transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? "طباعة السند" : "Print Voucher"}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
