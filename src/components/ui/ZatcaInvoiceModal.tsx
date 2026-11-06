"use client";

import React, { useEffect, useState } from "react";
import { useERP } from "@/context/erp-context";
import { SalesInvoice } from "@/types/erp";
import { formatCurrency, formatDate } from "@/lib/utils";
import { generateZatcaQrDataUrl } from "@/lib/zatca-qr";
import Modal from "./Modal";
import { Printer, Mail, Send, CheckCircle2, Copy } from "lucide-react";

interface ZatcaInvoiceModalProps {
  invoice: SalesInvoice | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function ZatcaInvoiceModal({ invoice, isOpen, onClose }: ZatcaInvoiceModalProps) {
  const { organization, products, customers, locale, showToast } = useERP();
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
      ).then(url => setQrUrl(url));

      const matchedCustomer = customers.find(
        c => c.id === invoice.customerId || c.nameAr === invoice.customerName
      );
      setRecipientEmail(matchedCustomer?.email || "");
      setEmailSubject(
        isAr
          ? `صورة فاتورة رقم ${invoice.invoiceNumber} - ${organization.nameAr}`
          : `Invoice ${invoice.invoiceNumber} - ${organization.nameEn}`
      );
      setEmailBody(
        isAr
          ? `السادة / ${invoice.customerName} المحترمين،\nتحية طيبة وبعد،\nمرفق لسيادتكم صورة الفاتورة رقم (${invoice.invoiceNumber}) بتاريخ ${invoice.date} بإجمالي مبلغ ${formatCurrency(invoice.grandTotal, organization.currency, locale)}.\n\nمع خالص التحية،\n${organization.nameAr}`
          : `Dear ${invoice.customerName},\nPlease find attached Invoice (${invoice.invoiceNumber}) dated ${invoice.date} with total amount ${formatCurrency(invoice.grandTotal, organization.currency, locale)}.\n\nBest regards,\n${organization.nameEn}`
      );
      setShowEmailPanel(false);
      setEmailSent(false);
    }
  }, [invoice, isOpen, organization, customers, isAr, locale]);

  if (!invoice) return null;

  const invoiceTaxTotal = Number(invoice.taxTotal) || 0;
  const netTaxableBase = Math.max(0, (Number(invoice.subtotal) || 0) - (Number(invoice.discountTotal) || 0));
  const effectiveInvoiceVatRate =
    invoiceTaxTotal <= 0
      ? 0
      : netTaxableBase > 0
      ? Math.round((invoiceTaxTotal / netTaxableBase) * 100)
      : (invoice.items?.[0]?.taxRate ?? 0);

  const handleSendByEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientEmail.trim()) {
      showToast(isAr ? "يرجى إدخال البريد الإلكتروني للمستلم" : "Please enter recipient email", "error");
      return;
    }

    // Build printable HTML snapshot of the invoice & open mail client + download snapshot
    const printEl = document.getElementById("printable-invoice");
    if (printEl) {
      const htmlSnapshot = `<!DOCTYPE html><html dir="${isAr ? "rtl" : "ltr"}" lang="${isAr ? "ar" : "en"}"><head><meta charset="utf-8"/><title>${emailSubject}</title><style>body{font-family:Tahoma,Arial,sans-serif;padding:24px;color:#0f172a;background:#fff}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #cbd5e1;padding:8px;text-align:right;font-size:13px}th{background:#f1f5f9;font-weight:bold}</style></head><body>${printEl.innerHTML}</body></html>`;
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
        ? `تم تجهيز وإرسال صورة الفاتورة (${invoice.invoiceNumber}) إلى ${recipientEmail}`
        : `Invoice (${invoice.invoiceNumber}) sent to ${recipientEmail}`,
      "success"
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isAr ? ("فاتورة ضريبية إلكترونية (" + invoice.invoiceNumber + ")") : ("E-Tax Invoice (" + invoice.invoiceNumber + ")")}
      maxWidth="5xl"
    >
      <div className="space-y-6 text-slate-200" id="printable-invoice">
        <div className="flex justify-between items-start border-b border-slate-800 pb-4">
          <div>
            <div className="text-xl font-bold text-emerald-400">{organization.nameAr}</div>
            <div className="text-xs text-slate-400">{organization.nameEn}</div>
            <div className="text-xs text-slate-300 mt-1">
              {isAr ? "الرقم الضريبي: " : "VAT No: "}
              <span className="font-mono font-bold text-white">{organization.taxNumber}</span>
            </div>
            <div className="text-xs text-slate-400">{organization.address}</div>
          </div>
          {qrUrl && (
            <div className="flex flex-col items-center bg-white p-2 rounded-xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrUrl} alt="ZATCA / ETA QR" className="w-24 h-24" />
              <span className="text-[9px] text-slate-800 font-bold mt-1">ZATCA / ETA E-Invoice</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 bg-slate-950/60 p-4 rounded-xl text-xs border border-slate-800">
          <div>
            <span className="text-slate-500 block">{isAr ? "بيانات العميل:" : "Customer:"}</span>
            <div className="font-bold text-white text-sm mt-0.5">{invoice.customerName}</div>
            <div className="text-slate-400">
              {isAr ? "الرقم الضريبي: " : "Tax ID: "}
              {invoice.customerTaxNumber || "---"}
            </div>
          </div>
          <div className="text-left">
            <span className="text-slate-500 block">{isAr ? "رقم الفاتورة والتاريخ:" : "Invoice & Date:"}</span>
            <div className="font-mono font-bold text-white text-sm mt-0.5">{invoice.invoiceNumber}</div>
            <div className="text-slate-400">{formatDate(invoice.date, locale)}</div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-slate-800 text-slate-400 font-bold border-b border-slate-700">
                <th className="p-2.5 rounded-r-lg">{isAr ? "كود الصنف" : "Item Code"}</th>
                <th className="p-2.5">{isAr ? "اسم الصنف" : "Item Name"}</th>
                <th className="p-2.5 text-center">{isAr ? "الكميه" : "Qty"}</th>
                <th className="p-2.5 text-center">{isAr ? "السعر" : "Price"}</th>
                <th className="p-2.5 text-center">{isAr ? "القيمة" : "Value"}</th>
                <th className="p-2.5 text-center">{isAr ? "الضريبة" : "Tax"}</th>
                <th className="p-2.5 rounded-l-lg text-left">{isAr ? "اجمالي القيمة" : "Total Value"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {invoice.items.map((item, idx) => {
                const matchedProd = products.find(p => p.id === item.productId);
                const itemCode = matchedProd?.sku || "---";
                const qty = Number(item.quantity) || 0;
                const price = Number(item.unitPrice) || 0;
                const lineValue = qty * price;
                const rawTaxAmt = Number(item.taxAmount) || 0;
                const isZeroTax = invoiceTaxTotal <= 0 || (rawTaxAmt <= 0 && Number(item.taxRate) === 0) || (invoiceTaxTotal <= 0 && rawTaxAmt <= 0);
                const effectiveItemTaxAmt = isZeroTax ? 0 : (rawTaxAmt > 0 ? rawTaxAmt : (lineValue * (Number(item.taxRate) || 0)) / 100);
                const effectiveItemTotal = lineValue + effectiveItemTaxAmt;

                return (
                  <tr key={idx} className="hover:bg-slate-800/30">
                    <td className="p-2.5 font-mono text-emerald-400 font-bold">{itemCode}</td>
                    <td className="p-2.5 font-medium text-white">{item.productName}</td>
                    <td className="p-2.5 text-center font-mono">{qty}</td>
                    <td className="p-2.5 text-center font-mono">{formatCurrency(price, organization.currency, locale)}</td>
                    <td className="p-2.5 text-center font-mono">{formatCurrency(lineValue, organization.currency, locale)}</td>
                    <td className="p-2.5 text-center font-mono text-emerald-400">
                      {effectiveItemTaxAmt <= 0 ? "0" : formatCurrency(effectiveItemTaxAmt, organization.currency, locale)}
                    </td>
                    <td className="p-2.5 text-left font-mono font-bold text-white">
                      {formatCurrency(effectiveItemTotal, organization.currency, locale)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end pt-2">
          <div className="w-80 space-y-1.5 text-xs bg-slate-950/80 p-4 rounded-xl border border-slate-800">
            <div className="flex justify-between text-slate-400">
              <span>{isAr ? "المجموع الفرعي (قبل الخصم):" : "Subtotal (Before Discount):"}</span>
              <span className="font-mono font-bold text-white">{formatCurrency(invoice.subtotal, organization.currency, locale)}</span>
            </div>
            {Number(invoice.discountTotal) > 0 && (
              <div className="flex justify-between text-rose-400">
                <span>{isAr ? "إجمالي الخصم التجاري:" : "Trade Discount:"}</span>
                <span className="font-mono font-bold">-{formatCurrency(invoice.discountTotal, organization.currency, locale)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-300 font-semibold pt-1 border-t border-slate-800/80">
              <span>{isAr ? "الصافي الخاضع للضريبة (الوعاء):" : "Net Taxable Base:"}</span>
              <span className="font-mono font-bold text-white">
                {formatCurrency(netTaxableBase, organization.currency, locale)}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>{isAr ? ("ضريبة القيمة المضافة (" + effectiveInvoiceVatRate + "%):") : `VAT (${effectiveInvoiceVatRate}%):`}</span>
              <span className="font-mono font-bold text-emerald-400">
                {invoiceTaxTotal <= 0 ? "0" : formatCurrency(invoiceTaxTotal, organization.currency, locale)}
              </span>
            </div>
            <div className="flex justify-between text-base font-bold text-white pt-2 border-t border-slate-800">
              <span>{isAr ? "الإجمالي النهائي المستحق:" : "Grand Total:"}</span>
              <span className="font-mono text-emerald-400">{formatCurrency(invoice.grandTotal, organization.currency, locale)}</span>
            </div>
            {invoice.dueAmount !== undefined && (
              <div className="flex justify-between text-xs text-amber-400 pt-1">
                <span>{isAr ? "المتبقي / الآجل:" : "Due Balance:"}</span>
                <span className="font-mono font-bold">{formatCurrency(invoice.dueAmount, organization.currency, locale)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Email Dispatch Panel (Requirement 6) */}
        {showEmailPanel && (
          <form onSubmit={handleSendByEmail} className="p-4 bg-slate-950 border border-sky-500/30 rounded-2xl space-y-3 print:hidden">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-sky-400 flex items-center gap-2">
                <Mail className="w-4 h-4" />
                <span>{isAr ? "إرسال صورة الفاتورة عبر البريد الإلكتروني" : "Send Invoice Copy via Email"}</span>
              </h4>
              {emailSent && (
                <span className="flex items-center gap-1 text-[11px] text-emerald-400 font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isAr ? "تم التجهيز والإرسال" : "Sent"}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">{isAr ? "البريد الإلكتروني للمستلم *" : "Recipient Email *"}</label>
                <input
                  type="email"
                  required
                  placeholder="customer@example.com"
                  value={recipientEmail}
                  onChange={e => setRecipientEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">{isAr ? "عنوان الرسالة" : "Subject"}</label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={e => setEmailSubject(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">{isAr ? "نص الرسالة" : "Message"}</label>
              <textarea
                rows={3}
                value={emailBody}
                onChange={e => setEmailBody(e.target.value)}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-sky-500"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEmailPanel(false)}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold cursor-pointer"
              >
                {isAr ? "إغلاق" : "Close"}
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 px-4 py-1.5 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold shadow-lg cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isAr ? "إرسال وتحميل صورة الفاتورة" : "Send & Download Copy"}</span>
              </button>
            </div>
          </form>
        )}

        <div className="flex justify-end gap-3 pt-4 border-t border-slate-800 print:hidden">
          <button
            type="button"
            onClick={() => setShowEmailPanel(prev => !prev)}
            className="flex items-center gap-2 px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold rounded-xl shadow-lg transition-colors cursor-pointer"
          >
            <Mail className="w-4 h-4" />
            <span>{isAr ? "إرسال صورة بالإيميل" : "Send via Email"}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow-lg transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? "طباعة الفاتورة الضريبية" : "Print Invoice"}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
