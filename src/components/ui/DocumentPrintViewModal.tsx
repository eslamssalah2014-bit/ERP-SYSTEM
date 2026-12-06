"use client";

import React, { useEffect, useState } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import Modal from "./Modal";
import {
  Printer,
  EnvelopeSimple as Mail,
  PaperPlaneTilt as Send,
  CheckCircle as CheckCircle2,
} from "@phosphor-icons/react";

export interface PrintableDocumentItem {
  productId?: string;
  productName: string;
  quantity: number;
  unitPrice?: number;
  unitCost?: number;
  taxRate?: number;
  taxAmount?: number;
  total: number;
}

export interface PrintableDocumentData {
  id: string;
  documentNumber: string;
  documentTitleAr: string;
  documentTitleEn: string;
  date: string;
  dueDate?: string;
  partyLabelAr: string;
  partyLabelEn: string;
  partyId?: string;
  partyName: string;
  partyTaxNumber?: string;
  partyType: "customer" | "supplier";
  items: PrintableDocumentItem[];
  subtotal: number;
  discountTotal?: number;
  taxTotal: number;
  grandTotal: number;
  dueAmount?: number;
  notes?: string;
}

interface DocumentPrintViewModalProps {
  documentData: PrintableDocumentData | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function DocumentPrintViewModal({
  documentData,
  isOpen,
  onClose,
}: DocumentPrintViewModalProps) {
  const { organization, products, customers, suppliers, locale, showToast } = useERP();
  const [showEmailPanel, setShowEmailPanel] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const isAr = locale === "ar";

  useEffect(() => {
    if (documentData && isOpen) {
      let defaultEmail = "";
      if (documentData.partyType === "customer") {
        const cust = customers.find(
          c => c.id === documentData.partyId || c.nameAr === documentData.partyName
        );
        defaultEmail = cust?.email || "";
      } else {
        const supp = suppliers.find(
          s => s.id === documentData.partyId || s.nameAr === documentData.partyName
        );
        defaultEmail = supp?.email || "";
      }

      setRecipientEmail(defaultEmail);
      setEmailSubject(
        isAr
          ? `صورة ${documentData.documentTitleAr} رقم ${documentData.documentNumber} - ${organization.nameAr}`
          : `${documentData.documentTitleEn} ${documentData.documentNumber} - ${organization.nameEn}`
      );
      setEmailBody(
        isAr
          ? `السادة / ${documentData.partyName} المحترمين،\nتحية طيبة وبعد،\nمرفق لسيادتكم صورة ${documentData.documentTitleAr} رقم (${documentData.documentNumber}) بتاريخ ${documentData.date} بإجمالي مبلغ ${formatCurrency(documentData.grandTotal, organization.currency, locale)}.\n\nمع خالص التحية،\n${organization.nameAr}`
          : `Dear ${documentData.partyName},\nPlease find attached ${documentData.documentTitleEn} (${documentData.documentNumber}) dated ${documentData.date} with total amount ${formatCurrency(documentData.grandTotal, organization.currency, locale)}.\n\nBest regards,\n${organization.nameEn}`
      );
      setShowEmailPanel(false);
      setEmailSent(false);
    }
  }, [documentData, isOpen, organization, customers, suppliers, isAr, locale]);

  if (!documentData) return null;

  const docTaxTotal = Number(documentData.taxTotal) || 0;
  const docDiscountTotal = Number(documentData.discountTotal) || 0;
  const netTaxableBase = Math.max(0, (Number(documentData.subtotal) || 0) - docDiscountTotal);
  const effectiveVatRate =
    docTaxTotal <= 0
      ? 0
      : netTaxableBase > 0
      ? Math.round((docTaxTotal / netTaxableBase) * 100)
      : (documentData.items?.[0]?.taxRate ?? 0);

  const handleSendByEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientEmail.trim()) {
      showToast(isAr ? "يرجى إدخال البريد الإلكتروني للمستلم" : "Please enter recipient email", "error");
      return;
    }

    const printEl = document.getElementById("printable-doc-view");
    if (printEl) {
      const htmlSnapshot = `<!DOCTYPE html><html dir="${isAr ? "rtl" : "ltr"}" lang="${isAr ? "ar" : "en"}"><head><meta charset="utf-8"/><title>${emailSubject}</title><style>body{font-family:Tahoma,Arial,sans-serif;padding:24px;color:#0f172a;background:#fff}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #cbd5e1;padding:8px;text-align:right;font-size:13px}th{background:#f1f5f9;font-weight:bold}</style></head><body>${printEl.innerHTML}</body></html>`;
      const blob = new Blob([htmlSnapshot], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${documentData.documentNumber}.html`;
      a.click();
      URL.revokeObjectURL(url);
    }

    const mailtoUrl = `mailto:${encodeURIComponent(recipientEmail.trim())}?subject=${encodeURIComponent(
      emailSubject
    )}&body=${encodeURIComponent(emailBody)}`;
    window.open(mailtoUrl, "_blank");

    setEmailSent(true);
    showToast(
      isAr
        ? `تم تجهيز وإرسال صورة المستند (${documentData.documentNumber}) إلى ${recipientEmail}`
        : `Document (${documentData.documentNumber}) sent to ${recipientEmail}`,
      "success"
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isAr
          ? `${documentData.documentTitleAr} (${documentData.documentNumber})`
          : `${documentData.documentTitleEn} (${documentData.documentNumber})`
      }
      maxWidth="5xl"
    >
      <div className="space-y-6 text-[var(--text-primary)]" id="printable-doc-view">
        {/* Header */}
        <div className="flex justify-between items-start border-b border-[var(--border)] pb-4">
          <div>
            <div className="text-xl font-bold text-[var(--positive)]">{organization.nameAr}</div>
            <div className="text-xs text-[var(--text-secondary)]">{organization.nameEn}</div>
            <div className="text-xs text-[var(--text-primary)] mt-1">
              {isAr ? "الرقم الضريبي: " : "VAT No: "}
              <span className="font-mono font-bold text-[var(--text-primary)]">{organization.taxNumber}</span>
            </div>
            <div className="text-xs text-[var(--text-secondary)]">{organization.address}</div>
          </div>
          <div className="text-left">
            <span className="inline-block px-3 py-1 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs font-bold text-[var(--positive)]">
              {isAr ? documentData.documentTitleAr : documentData.documentTitleEn}
            </span>
          </div>
        </div>

        {/* Party & Document Info */}
        <div className="grid grid-cols-2 gap-4 bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-sm)] text-xs border border-[var(--border)]">
          <div>
            <span className="text-[var(--text-secondary)] block">
              {isAr ? `${documentData.partyLabelAr}:` : `${documentData.partyLabelEn}:`}
            </span>
            <div className="font-bold text-[var(--text-primary)] text-sm mt-0.5">{documentData.partyName}</div>
            {documentData.partyTaxNumber && (
              <div className="text-[var(--text-secondary)]">
                {isAr ? "الرقم الضريبي: " : "Tax ID: "}
                {documentData.partyTaxNumber}
              </div>
            )}
          </div>
          <div className="text-left">
            <span className="text-[var(--text-secondary)] block">
              {isAr ? "رقم المستند والتاريخ:" : "Document No & Date:"}
            </span>
            <div className="font-mono font-bold text-[var(--text-primary)] text-sm mt-0.5">{documentData.documentNumber}</div>
            <div className="text-[var(--text-secondary)]">{formatDate(documentData.date, locale)}</div>
          </div>
        </div>

        {/* Standardized 7-Column Table (Requirement 4) */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                <th className="p-2.5 rounded-r-lg">{isAr ? "كود الصنف" : "Item Code"}</th>
                <th className="p-2.5">{isAr ? "اسم الصنف" : "Item Name"}</th>
                <th className="p-2.5 text-center">{isAr ? "الكميه" : "Qty"}</th>
                <th className="p-2.5 text-center">{isAr ? "السعر" : "Price"}</th>
                <th className="p-2.5 text-center">{isAr ? "القيمة" : "Value"}</th>
                <th className="p-2.5 text-center">{isAr ? "الضريبة" : "Tax"}</th>
                <th className="p-2.5 rounded-l-lg text-left">{isAr ? "اجمالي القيمة" : "Total Value"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {(documentData.items || []).map((item, idx) => {
                const matchedProd = products.find(p => p.id === item.productId);
                const itemCode = matchedProd?.sku || "---";
                const qty = Number(item.quantity) || 0;
                const price = Number(item.unitPrice ?? item.unitCost) || 0;
                const lineValue = qty * price;
                const rawTaxAmt = Number(item.taxAmount) || 0;
                const isZeroTax =
                  docTaxTotal <= 0 ||
                  (rawTaxAmt <= 0 && Number(item.taxRate) === 0) ||
                  (docTaxTotal <= 0 && rawTaxAmt <= 0);
                const effectiveItemTaxAmt = isZeroTax
                  ? 0
                  : rawTaxAmt > 0
                  ? rawTaxAmt
                  : (lineValue * (Number(item.taxRate) || 0)) / 100;
                const effectiveItemTotal = lineValue + effectiveItemTaxAmt;

                return (
                  <tr key={idx} className="hover:bg-[var(--bg-subtle)]">
                    <td className="p-2.5 font-mono text-[var(--positive)] font-bold">{itemCode}</td>
                    <td className="p-2.5 font-medium text-[var(--text-primary)]">{item.productName}</td>
                    <td className="p-2.5 text-center font-mono">{qty}</td>
                    <td className="p-2.5 text-center font-mono">
                      {formatCurrency(price, organization.currency, locale)}
                    </td>
                    <td className="p-2.5 text-center font-mono">
                      {formatCurrency(lineValue, organization.currency, locale)}
                    </td>
                    <td className="p-2.5 text-center font-mono text-[var(--positive)]">
                      {effectiveItemTaxAmt <= 0
                        ? "0"
                        : formatCurrency(effectiveItemTaxAmt, organization.currency, locale)}
                    </td>
                    <td className="p-2.5 text-left font-mono font-bold text-[var(--text-primary)]">
                      {formatCurrency(effectiveItemTotal, organization.currency, locale)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer Totals (Same shape as current invoice, Requirement 4) */}
        <div className="flex justify-end pt-2">
          <div className="w-80 space-y-1.5 text-xs bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-sm)] border border-[var(--border)]">
            <div className="flex justify-between text-[var(--text-secondary)]">
              <span>{isAr ? "المجموع الفرعي (قبل الخصم):" : "Subtotal:"}</span>
              <span className="font-mono font-bold text-[var(--text-primary)]">
                {formatCurrency(documentData.subtotal, organization.currency, locale)}
              </span>
            </div>
            {docDiscountTotal > 0 && (
              <div className="flex justify-between text-[var(--negative)]">
                <span>{isAr ? "إجمالي الخصم:" : "Discount:"}</span>
                <span className="font-mono font-bold">
                  -{formatCurrency(docDiscountTotal, organization.currency, locale)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-[var(--text-primary)] font-semibold pt-1 border-t border-[var(--border)]">
              <span>{isAr ? "الصافي الخاضع للضريبة (الوعاء):" : "Net Taxable Base:"}</span>
              <span className="font-mono font-bold text-[var(--text-primary)]">
                {formatCurrency(netTaxableBase, organization.currency, locale)}
              </span>
            </div>
            <div className="flex justify-between text-[var(--text-secondary)]">
              <span>
                {isAr
                  ? `ضريبة القيمة المضافة (${effectiveVatRate}%):`
                  : `VAT (${effectiveVatRate}%):`}
              </span>
              <span className="font-mono font-bold text-[var(--positive)]">
                {docTaxTotal <= 0 ? "0" : formatCurrency(docTaxTotal, organization.currency, locale)}
              </span>
            </div>
            <div className="flex justify-between text-base font-bold text-[var(--text-primary)] pt-2 border-t border-[var(--border)]">
              <span>{isAr ? "الإجمالي النهائي المستحق:" : "Grand Total:"}</span>
              <span className="font-mono text-[var(--positive)]">
                {formatCurrency(documentData.grandTotal, organization.currency, locale)}
              </span>
            </div>
            {documentData.dueAmount !== undefined && (
              <div className="flex justify-between text-xs text-[var(--warning)] pt-1">
                <span>{isAr ? "المتبقي / الآجل:" : "Due Balance:"}</span>
                <span className="font-mono font-bold">
                  {formatCurrency(documentData.dueAmount, organization.currency, locale)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Email Dispatch Panel (Requirement 6) */}
        {showEmailPanel && (
          <form
            onSubmit={handleSendByEmail}
            className="p-4 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] space-y-3 print:hidden"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-[var(--brand)] flex items-center gap-2">
                <Mail className="w-4 h-4" />
                <span>
                  {isAr
                    ? "إرسال صورة المستند عبر البريد الإلكتروني"
                    : "Send Document Copy via Email"}
                </span>
              </h4>
              {emailSent && (
                <span className="flex items-center gap-1 text-[11px] text-[var(--positive)] font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isAr ? "تم التجهيز والإرسال" : "Sent"}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                  {isAr ? "البريد الإلكتروني للمستلم *" : "Recipient Email *"}
                </label>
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
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                  {isAr ? "عنوان الرسالة" : "Subject"}
                </label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={e => setEmailSubject(e.target.value)}
                  className="w-full px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                {isAr ? "نص الرسالة" : "Message"}
              </label>
              <textarea
                rows={3}
                value={emailBody}
                onChange={e => setEmailBody(e.target.value)}
                className="w-full px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEmailPanel(false)}
                className="px-3 py-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-[var(--radius-sm)] text-xs font-bold cursor-pointer"
              >
                {isAr ? "إغلاق" : "Close"}
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 px-4 py-1.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] rounded-[var(--radius-sm)] text-xs font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isAr ? "إرسال وتحميل صورة المستند" : "Send & Download Copy"}</span>
              </button>
            </div>
          </form>
        )}

        {/* Action Buttons */}
        <div className="flex justify-end gap-3 pt-4 border-t border-[var(--border)] print:hidden">
          <button
            type="button"
            onClick={() => setShowEmailPanel(prev => !prev)}
            className="flex items-center gap-2 px-4 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
          >
            <Mail className="w-4 h-4" />
            <span>{isAr ? "إرسال صورة بالإيميل" : "Send via Email"}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? "طباعة المستند" : "Print Document"}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}

