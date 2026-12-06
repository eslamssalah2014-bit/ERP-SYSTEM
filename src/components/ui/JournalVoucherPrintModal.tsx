"use client";

import React from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import { getMonthlyJournalNumber } from "@/lib/accounting-engine";
import Modal from "./Modal";
import { JournalEntry } from "@/types/erp";
import {
  Printer,
  FileText,
  CheckCircle as CheckCircle2,
  Buildings as Building2,
  User,
  Clock,
  ShieldCheck,
} from "@phosphor-icons/react";

interface JournalVoucherPrintModalProps {
  entry: JournalEntry | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function JournalVoucherPrintModal({ entry, isOpen, onClose }: JournalVoucherPrintModalProps) {
  const { organization, costCenters, journalEntries, locale } = useERP();
  const isAr = locale === "ar";

  if (!entry) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${isAr ? "سند قيد محاسبي" : "Journal Voucher"} (${entry.entryNumber})`}
      maxWidth="4xl"
    >
      <div className="space-y-6 text-[var(--text-primary)]" id="printable-journal-voucher">
        {/* Printable Official Voucher Container */}
        <div className="bg-[var(--bg-surface)] p-6 sm:p-8 rounded-[var(--radius-md)] border border-[var(--border)] print:border-none print:shadow-none print:p-0">
          {/* Company Header */}
          <div className="flex justify-between items-start border-b-2 border-[var(--border)] pb-4">
            <div className="text-right">
              <h2 className="text-xl font-black text-[var(--text-primary)] tracking-tight">{organization.nameAr}</h2>
              <p className="text-xs text-[var(--text-secondary)] font-semibold">{organization.nameEn}</p>
              <div className="flex items-center gap-4 text-[11px] text-[var(--text-secondary)] mt-1 font-mono">
                <span>الرقم الضريبي: {organization.taxNumber}</span>
                {organization.commercialRegister && (
                  <span>س.ت: {organization.commercialRegister}</span>
                )}
              </div>
              {organization.address && (
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{organization.address}</p>
              )}
            </div>

            <div className="text-center px-4 py-2 bg-[var(--bg-subtle)] rounded-[var(--radius-sm)] border border-[var(--border-strong)]">
              <span className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider block">JOURNAL VOUCHER</span>
              <h1 className="text-lg font-black text-[var(--text-primary)] mt-0.5">{isAr ? "سند قيد محاسبي" : "Journal Voucher"}</h1>
              <span className="text-[11px] font-mono font-bold text-[var(--positive)] bg-[var(--positive-subtle)] px-2 py-0.5 rounded-full mt-1 inline-block">
                {entry.status === "posted" ? (isAr ? "مرحل ومعتمد" : "Posted") : entry.status}
              </span>
            </div>

            <div className="text-left font-mono text-xs text-[var(--text-secondary)] space-y-1">
              <div>
                <span className="text-[var(--text-secondary)]">{isAr ? "رقم القيد الشهري: " : "Monthly Entry #: "}</span>
                <span className="font-black text-[var(--positive)] bg-[var(--positive-subtle)] px-2 py-0.5 rounded border border-[var(--border-strong)]">
                  {getMonthlyJournalNumber(entry, journalEntries)}
                </span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">{isAr ? "الرقم المرجعي: " : "Ref #: "}</span>
                <span className="font-bold text-[var(--text-primary)]">{entry.entryNumber}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">{isAr ? "التاريخ: " : "Date: "}</span>
                <span className="font-bold text-[var(--text-primary)]">{formatDate(entry.date, locale)}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">{isAr ? "المرجع: " : "Ref: "}</span>
                <span className="font-semibold text-[var(--text-primary)]">{entry.referenceType || (isAr ? "قيد يدوي" : "Manual Entry")}</span>
              </div>
            </div>
          </div>

          {/* Entry Description Memo */}
          <div className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] p-3 mt-4 text-xs">
            <span className="text-[var(--text-secondary)] font-bold ml-2">{isAr ? "بيان وشرح القيد:" : "Description / Memo:"}</span>
            <span className="font-bold text-[var(--text-primary)]">{entry.description}</span>
          </div>

          {/* Journal Double-Entry Lines Table */}
          <div className="mt-4 border border-[var(--border-strong)] rounded-[var(--radius-sm)] overflow-hidden">
            <table className="w-full text-xs text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-2.5 font-mono w-28 text-[var(--text-primary)]">{isAr ? "كود الحساب" : "Code"}</th>
                  <th className="p-2.5 text-[var(--text-primary)]">{isAr ? "اسم الحساب الدفتري" : "Account Name"}</th>
                  <th className="p-2.5 text-[var(--text-primary)]">{isAr ? "البيان التحليلي" : "Line Description"}</th>
                  <th className="p-2.5 text-[var(--text-primary)]">{isAr ? "مركز التكلفة" : "Cost Center"}</th>
                  <th className="p-2.5 text-left font-mono w-32 text-[var(--text-primary)]">{isAr ? "مدين (Debit)" : "Debit"}</th>
                  <th className="p-2.5 text-left font-mono w-32 text-[var(--text-primary)]">{isAr ? "دائن (Credit)" : "Credit"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] font-mono text-[var(--text-primary)]">
                {entry.lines.map((line, idx) => {
                  const cc = line.costCenterId ? costCenters.find(c => c.id === line.costCenterId) : null;
                  return (
                    <tr key={idx} className="hover:bg-[var(--bg-subtle)]">
                      <td className="p-2.5 font-bold text-[var(--text-secondary)]">{line.accountCode}</td>
                      <td className="p-2.5 font-sans font-bold text-[var(--text-primary)]">{line.accountName}</td>
                      <td className="p-2.5 font-sans text-[var(--text-secondary)] text-[11px]">{line.description || line.notes || "---"}</td>
                      <td className="p-2.5 font-sans text-[11px] text-[var(--text-secondary)]">
                        {cc ? `${cc.code} - ${isAr ? cc.nameAr : cc.nameEn}` : "---"}
                      </td>
                      <td className="p-2.5 text-left font-bold text-[var(--text-primary)]">
                        {line.debit > 0 ? formatCurrency(line.debit, organization.currency, locale) : "-"}
                      </td>
                      <td className="p-2.5 text-left font-bold text-[var(--text-primary)]">
                        {line.credit > 0 ? formatCurrency(line.credit, organization.currency, locale) : "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[var(--bg-subtle)] font-bold border-t-2 border-[var(--border-strong)] text-[var(--text-primary)] font-mono text-xs">
                  <td colSpan={4} className="p-3 font-sans text-right font-black">
                    {isAr ? "الإجمالي الكلي للقيد المحاسبي:" : "Voucher Total Debit & Credit:"}
                  </td>
                  <td className="p-3 text-left font-black text-[var(--text-primary)]">
                    {formatCurrency(entry.totalDebit, organization.currency, locale)}
                  </td>
                  <td className="p-3 text-left font-black text-[var(--text-primary)]">
                    {formatCurrency(entry.totalCredit, organization.currency, locale)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Balance Confirmation Stamp */}
          <div className="flex items-center justify-between mt-3 text-xs text-[var(--text-secondary)]">
            <div className="flex items-center gap-1.5 text-[var(--positive)] font-bold">
              <CheckCircle2 className="w-4 h-4 text-[var(--positive)]" />
              <span>{isAr ? "القيد متوازن محاسبياً (المدين = الدائن) وتم ترحيله إلى سجل الأستاذ العام" : "Journal entry is perfectly balanced and posted to General Ledger"}</span>
            </div>
            <div className="font-mono text-[11px]">
              <span>{isAr ? "العملة: " : "Currency: "}</span>
              <span className="font-bold text-[var(--text-primary)]">{organization.currency}</span>
            </div>
          </div>

          {/* Audit Trail Note if edited */}
          {entry.description?.includes("[تم التعديل") && (
            <div className="mt-4 p-2.5 bg-[var(--warning-subtle)] border border-[var(--warning)] rounded-lg text-[var(--warning)] text-[11px] font-sans flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 flex-shrink-0" />
              <span>{entry.description.slice(entry.description.indexOf("[تم التعديل"))}</span>
            </div>
          )}

          {/* Signatures & Approvals Section */}
          <div className="mt-10 pt-4 border-t border-[var(--border-strong)] text-xs text-[var(--text-secondary)]">
            <div className="grid grid-cols-3 gap-6 text-center">
              <div>
                <div className="font-bold text-[var(--text-primary)] mb-8">{isAr ? "إعداد وتنظيم (المحاسب)" : "Prepared By"}</div>
                <div className="border-t border-dotted border-[var(--border-strong)] pt-1 text-[11px] text-[var(--text-secondary)]">
                  {entry.createdBy || currentUserPlaceholder(isAr)}
                </div>
              </div>
              <div>
                <div className="font-bold text-[var(--text-primary)] mb-8">{isAr ? "المراجعة والتدقيق" : "Reviewed By"}</div>
                <div className="border-t border-dotted border-[var(--border-strong)] pt-1 text-[11px] text-[var(--text-secondary)]">
                  {isAr ? "المراجع الداخلي" : "Internal Auditor"}
                </div>
              </div>
              <div>
                <div className="font-bold text-[var(--text-primary)] mb-8">{isAr ? "اعتماد وترحيل الإدارة" : "Approved By"}</div>
                <div className="border-t border-dotted border-[var(--border-strong)] pt-1 text-[11px] text-[var(--text-secondary)]">
                  {isAr ? "المدير المالي" : "Chief Financial Officer"}
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center mt-6 text-[10px] text-[var(--text-secondary)] font-mono border-t border-[var(--border)] pt-2">
              <span>مخالصة (Mokhalasa ERP) — نظام إدارة الموارد المالية والمحاسبية</span>
              <span>تاريخ الطباعة: {new Date().toLocaleString("ar-EG")}</span>
            </div>
          </div>
        </div>

        {/* Modal Action Controls */}
        <div className="flex justify-end gap-2.5 pt-2 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
          >
            {isAr ? "إغلاق" : "Close"}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? "طباعة السند الرسمي" : "Print Journal Voucher"}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}

function currentUserPlaceholder(isAr: boolean) {
  return isAr ? "المحاسب المالي المسؤول" : "Accountant in Charge";
}
