"use client";

import React, { useEffect, useState } from "react";
import { useERP } from "@/context/erp-context";
import { SalesInvoice } from "@/types/erp";
import {
  formatCurrency,
  formatCurrencyForPrint,
  formatDateForPrint,
  formatNumberForPrint,
  toArabicIndicDigits,
} from "@/lib/utils";
import { generateZatcaQrDataUrl } from "@/lib/zatca-qr";
import Modal from "./Modal";
import { Button } from "./primitives/Button";
import { Input, FieldLabel } from "./primitives/Input";
import { Printer, EnvelopeSimple, PaperPlaneTilt, CheckCircle } from "@phosphor-icons/react";

interface ZatcaInvoiceModalProps {
  invoice: SalesInvoice | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function ZatcaInvoiceModal({ invoice, isOpen, onClose }: ZatcaInvoiceModalProps) {
  const {
    organization,
    products,
    customers,
    locale,
    showToast,
    printArabicIndicDigits,
    setPrintArabicIndicDigits,
  } = useERP();

  const [qrUrl, setQrUrl] = useState<string>("");
  const [showEmailPanel, setShowEmailPanel] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const isAr = locale === "ar";

  useEffect(() => {
    if (invoice && isOpen) {
      generateZatcaQrDataUrl(
        organization.nameAr,
        organization.taxNumber,
        invoice.createdAt || invoice.date,
        invoice.grandTotal,
        invoice.taxTotal
      ).then((url) => setQrUrl(url));

      const matchedCustomer = customers.find(
        (c) => c.id === invoice.customerId || c.nameAr === invoice.customerName
      );
      setRecipientEmail(matchedCustomer?.email || "");
      setEmailSubject(
        isAr
          ? `صورة فاتورة رقم ${invoice.invoiceNumber} - ${organization.nameAr}`
          : `Invoice ${invoice.invoiceNumber} - ${organization.nameEn}`
      );
      setEmailBody(
        isAr
          ? `السادة / ${invoice.customerName} المحترمين،\nمرفق صورة الفاتورة رقم (${invoice.invoiceNumber}) بتاريخ ${invoice.date} بإجمالي مبلغ ${formatCurrency(invoice.grandTotal, organization.currency, locale)}.\n\n${organization.nameAr}`
          : `Dear ${invoice.customerName},\nPlease find attached Invoice (${invoice.invoiceNumber}) dated ${invoice.date} with total amount ${formatCurrency(invoice.grandTotal, organization.currency, locale)}.\n\n${organization.nameEn}`
      );
      setShowEmailPanel(false);
      setEmailSent(false);
    }
  }, [invoice, isOpen, organization, customers, isAr, locale]);

  if (!invoice) return null;

  const useArPrintDigits = isAr && printArabicIndicDigits;
  const fmtMoney = (val: number) =>
    formatCurrencyForPrint(val, organization.currency, locale, useArPrintDigits);
  const fmtQty = (val: number) =>
    formatNumberForPrint(val, 0, useArPrintDigits, locale);
  const fmtDt = (dt: string) => formatDateForPrint(dt, locale, useArPrintDigits);
  const fmtCode = (v: string) => (useArPrintDigits ? toArabicIndicDigits(v) : v);

  const invoiceTaxTotal = Number(invoice.taxTotal) || 0;
  const netTaxableBase = Math.max(
    0,
    (Number(invoice.subtotal) || 0) - (Number(invoice.discountTotal) || 0)
  );
  const effectiveInvoiceVatRate =
    invoiceTaxTotal <= 0
      ? 0
      : netTaxableBase > 0
      ? Math.round((invoiceTaxTotal / netTaxableBase) * 100)
      : invoice.items?.[0]?.taxRate ?? 0;

  const handleSendByEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientEmail.trim()) {
      showToast(
        isAr ? "يرجى إدخال البريد الإلكتروني للمستلم" : "Please enter recipient email",
        "error"
      );
      return;
    }

    const printEl = document.getElementById("printable-invoice");
    if (printEl) {
      const htmlSnapshot = `<!DOCTYPE html><html dir="${isAr ? "rtl" : "ltr"}" lang="${isAr ? "ar" : "en"}"><head><meta charset="utf-8"/><title>${emailSubject}</title><style>body{font-family:"IBM Plex Sans Arabic",Tahoma,Arial,sans-serif;padding:24px;color:#1C1B18;background:#fff}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #CECBC0;padding:8px;font-size:13px}th{background:#F0EFEA;font-weight:600}</style></head><body>${printEl.innerHTML}</body></html>`;
      const blob = new Blob([htmlSnapshot], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${invoice.invoiceNumber}.html`;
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
        ? `تم تجهيز صورة الفاتورة (${invoice.invoiceNumber}) لإرسالها إلى ${recipientEmail}`
        : `Invoice (${invoice.invoiceNumber}) prepared for ${recipientEmail}`,
      "success"
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isAr
          ? `فاتورة ضريبية (${invoice.invoiceNumber})`
          : `Tax Invoice (${invoice.invoiceNumber})`
      }
      maxWidth="5xl"
    >
      <div className="space-y-4">
        {/* Print-only Arabic-Indic digits toggle (never changes screen UI) */}
        {isAr && (
          <div className="flex items-center justify-between px-3 py-2 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)] text-[12px] print:hidden">
            <label className="inline-flex items-center gap-2 cursor-pointer text-[var(--fg-secondary)]">
              <input
                type="checkbox"
                checked={printArabicIndicDigits}
                onChange={(e) => setPrintArabicIndicDigits(e.target.checked)}
                className="w-3.5 h-3.5 accent-[var(--accent)] cursor-pointer"
              />
              <span>استخدام الأرقام العربية الهندية (٠-٩) في المستند المطبوع فقط</span>
            </label>
            <span className="font-mono tabular-nums text-[var(--fg-muted)]">
              {printArabicIndicDigits ? "٠١٢٣٤٥٦٧٨٩" : "0123456789"}
            </span>
          </div>
        )}

        <div className="space-y-5 text-[var(--fg-primary)]" id="printable-invoice">
          <div className="flex justify-between items-start border-b border-[var(--border-hairline)] pb-4">
            <div className="space-y-0.5">
              <div className="text-[18px] font-bold text-[var(--accent)]">
                {organization.nameAr}
              </div>
              <div className="text-[12px] text-[var(--fg-muted)]">{organization.nameEn}</div>
              <div className="text-[12px] text-[var(--fg-secondary)] pt-1">
                {isAr ? "الرقم الضريبي: " : "VAT No: "}
                <span className="font-mono tabular-nums font-semibold text-[var(--fg-primary)]">
                  {fmtCode(organization.taxNumber || "—")}
                </span>
              </div>
              <div className="text-[12px] text-[var(--fg-muted)]">{organization.address}</div>
            </div>
            {qrUrl && (
              <div className="flex flex-col items-center bg-white p-1.5 border border-[var(--border-hairline)] rounded-[var(--radius-sm)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrUrl} alt="ZATCA / ETA QR" className="w-20 h-20" />
                <span className="text-[9px] text-[#1C1B18] font-mono mt-0.5">E-Invoice QR</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4 bg-[var(--bg-subtle)] p-3.5 rounded-[var(--radius-md)] text-[12px] border border-[var(--border-hairline)]">
            <div>
              <span className="text-[var(--fg-muted)] block">
                {isAr ? "العميل:" : "Customer:"}
              </span>
              <div className="font-semibold text-[var(--fg-primary)] text-[14px] mt-0.5">
                {invoice.customerName}
              </div>
              <div className="text-[var(--fg-secondary)] font-mono tabular-nums">
                {isAr ? "الرقم الضريبي: " : "Tax ID: "}
                {fmtCode(invoice.customerTaxNumber || "—")}
              </div>
            </div>
            <div className="text-end">
              <span className="text-[var(--fg-muted)] block">
                {isAr ? "رقم الفاتورة وتاريخ الإصدار:" : "Invoice & Date:"}
              </span>
              <div className="font-mono tabular-nums font-semibold text-[var(--fg-primary)] text-[14px] mt-0.5">
                {fmtCode(invoice.invoiceNumber)}
              </div>
              <div className="text-[var(--fg-secondary)] font-mono tabular-nums">
                {fmtDt(invoice.date)}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--fg-secondary)] text-[12px] font-semibold border-b border-[var(--border-strong)]">
                  <th className="px-3 py-2 text-start">{isAr ? "كود الصنف" : "SKU"}</th>
                  <th className="px-3 py-2 text-start">{isAr ? "اسم الصنف" : "Item"}</th>
                  <th className="px-3 py-2 text-end">{isAr ? "الكمية" : "Qty"}</th>
                  <th className="px-3 py-2 text-end">{isAr ? "سعر الوحدة" : "Unit Price"}</th>
                  <th className="px-3 py-2 text-end">{isAr ? "القيمة" : "Subtotal"}</th>
                  <th className="px-3 py-2 text-end">{isAr ? "الضريبة" : "VAT"}</th>
                  <th className="px-3 py-2 text-end">{isAr ? "الإجمالي" : "Total"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {invoice.items.map((item, idx) => {
                  const matchedProd = products.find((p) => p.id === item.productId);
                  const itemCode = matchedProd?.sku || "—";
                  const qty = Number(item.quantity) || 0;
                  const price = Number(item.unitPrice) || 0;
                  const lineValue = qty * price;
                  const rawTaxAmt = Number(item.taxAmount) || 0;
                  const isZeroTax =
                    invoiceTaxTotal <= 0 || (rawTaxAmt <= 0 && Number(item.taxRate) === 0);
                  const effectiveItemTaxAmt = isZeroTax
                    ? 0
                    : rawTaxAmt > 0
                    ? rawTaxAmt
                    : (lineValue * (Number(item.taxRate) || 0)) / 100;
                  const effectiveItemTotal = lineValue + effectiveItemTaxAmt;

                  return (
                    <tr key={idx} className="h-9">
                      <td className="px-3 py-1.5 font-mono tabular-nums text-[var(--fg-secondary)]">
                        {fmtCode(itemCode)}
                      </td>
                      <td className="px-3 py-1.5 font-medium text-[var(--fg-primary)]">
                        {item.productName}
                      </td>
                      <td className="px-3 py-1.5 text-end font-mono tabular-nums">
                        {fmtQty(qty)}
                      </td>
                      <td className="px-3 py-1.5 text-end font-mono tabular-nums">
                        {fmtMoney(price)}
                      </td>
                      <td className="px-3 py-1.5 text-end font-mono tabular-nums">
                        {fmtMoney(lineValue)}
                      </td>
                      <td className="px-3 py-1.5 text-end font-mono tabular-nums text-[var(--fg-secondary)]">
                        {effectiveItemTaxAmt <= 0 ? fmtCode("0.00") : fmtMoney(effectiveItemTaxAmt)}
                      </td>
                      <td className="px-3 py-1.5 text-end font-mono tabular-nums font-semibold">
                        {fmtMoney(effectiveItemTotal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <div className="w-80 space-y-1.5 text-[13px] bg-[var(--bg-subtle)] p-3.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)]">
              <div className="flex justify-between text-[var(--fg-secondary)]">
                <span>{isAr ? "المجموع قبل الخصم" : "Subtotal"}</span>
                <span className="font-mono tabular-nums font-medium text-[var(--fg-primary)]">
                  {fmtMoney(invoice.subtotal)}
                </span>
              </div>
              {Number(invoice.discountTotal) > 0 && (
                <div className="flex justify-between text-[var(--semantic-danger)]">
                  <span>{isAr ? "الخصم التجاري" : "Discount"}</span>
                  <span className="font-mono tabular-nums font-medium">
                    -{fmtMoney(invoice.discountTotal)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[var(--fg-secondary)] pt-1 border-t border-[var(--border-hairline)]">
                <span>{isAr ? "الوعاء الخاضع للضريبة" : "Taxable Base"}</span>
                <span className="font-mono tabular-nums font-medium text-[var(--fg-primary)]">
                  {fmtMoney(netTaxableBase)}
                </span>
              </div>
              <div className="flex justify-between text-[var(--fg-secondary)]">
                <span>
                  {isAr
                    ? `ضريبة القيمة المضافة (${fmtCode(String(effectiveInvoiceVatRate))}%)`
                    : `VAT (${effectiveInvoiceVatRate}%)`}
                </span>
                <span className="font-mono tabular-nums font-medium text-[var(--fg-primary)]">
                  {invoiceTaxTotal <= 0 ? fmtCode("0.00") : fmtMoney(invoiceTaxTotal)}
                </span>
              </div>
              <div className="flex justify-between text-[15px] font-bold text-[var(--fg-primary)] pt-2 border-t border-[var(--border-strong)]">
                <span>{isAr ? "الإجمالي النهائي" : "Grand Total"}</span>
                <span className="font-mono tabular-nums text-[var(--accent)]">
                  {fmtMoney(invoice.grandTotal)}
                </span>
              </div>
              {invoice.dueAmount !== undefined && (
                <div className="flex justify-between text-[12px] text-[var(--semantic-warning)] pt-0.5">
                  <span>{isAr ? "المتبقي المستحق" : "Due Balance"}</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {fmtMoney(invoice.dueAmount)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Email Panel */}
        {showEmailPanel && (
          <form
            onSubmit={handleSendByEmail}
            className="p-4 bg-[var(--bg-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] space-y-3 print:hidden"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-[13px] font-semibold text-[var(--fg-primary)]">
                {isAr ? "إرسال صورة الفاتورة بالبريد الإلكتروني" : "Email Invoice Copy"}
              </h4>
              {emailSent && (
                <span className="inline-flex items-center gap-1 text-[12px] text-[var(--semantic-success)] font-medium">
                  <CheckCircle size={14} weight="regular" />
                  {isAr ? "تم التجهيز" : "Prepared"}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <FieldLabel required>{isAr ? "البريد الإلكتروني للمستلم" : "Recipient Email"}</FieldLabel>
                <Input
                  type="email"
                  required
                  placeholder="customer@example.com"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel>{isAr ? "الموضوع" : "Subject"}</FieldLabel>
                <Input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                />
              </div>
            </div>
            <div>
              <FieldLabel>{isAr ? "نص الرسالة" : "Message"}</FieldLabel>
              <textarea
                rows={3}
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                className="w-full p-2.5 bg-[var(--bg-input)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-[13px] text-[var(--fg-primary)] focus:outline-none focus:border-[var(--border-focus)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setShowEmailPanel(false)}>
                {isAr ? "إغلاق" : "Close"}
              </Button>
              <Button variant="primary" size="sm" type="submit">
                <PaperPlaneTilt size={14} weight="regular" className="icon-directional" />
                <span>{isAr ? "إرسال وتحميل" : "Send & Download"}</span>
              </Button>
            </div>
          </form>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-hairline)] print:hidden">
          <Button variant="secondary" onClick={() => setShowEmailPanel((prev) => !prev)}>
            <EnvelopeSimple size={16} weight="regular" />
            <span>{isAr ? "إرسال بالبريد" : "Email"}</span>
          </Button>
          <Button variant="primary" onClick={() => window.print()}>
            <Printer size={16} weight="regular" />
            <span>{isAr ? "طباعة الفاتورة" : "Print Invoice"}</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
