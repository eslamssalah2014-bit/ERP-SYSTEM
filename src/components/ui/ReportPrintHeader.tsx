import React from "react";
import { Organization, Language } from "@/types/erp";
import { formatDate } from "@/lib/utils";

interface ReportPrintHeaderProps {
  organization: Organization;
  reportTitleAr: string;
  reportTitleEn: string;
  dateFrom?: string;
  dateTo?: string;
  locale?: Language;
  extraMeta?: string;
}

export function ReportPrintHeader({
  organization,
  reportTitleAr,
  reportTitleEn,
  dateFrom,
  dateTo,
  locale = "ar",
  extraMeta,
}: ReportPrintHeaderProps) {
  const isAr = locale === "ar";
  const nowStr = new Date().toLocaleString("ar-EG");

  return (
    <div className="hidden print:block mb-6 border-b-2 border-[var(--border)] pb-4 text-[var(--text-primary)]">
      <div className="flex items-center justify-between">
        <div className="text-right">
          <h2 className="text-lg font-black text-[var(--text-primary)]">{organization.nameAr}</h2>
          <p className="text-xs text-[var(--text-secondary)] font-semibold">{organization.nameEn}</p>
          <div className="flex items-center gap-4 text-[11px] text-[var(--text-secondary)] mt-1 font-mono">
            <span>الرقم الضريبي: {organization.taxNumber}</span>
            {organization.commercialRegister && (
              <span>س.ت: {organization.commercialRegister}</span>
            )}
          </div>
        </div>

        <div className="text-center px-4 py-2 border border-[var(--border-strong)] rounded-lg bg-[var(--bg-subtle)]">
          <h1 className="text-base font-black text-[var(--text-primary)]">{reportTitleAr}</h1>
          <p className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">{reportTitleEn}</p>
          {(dateFrom || dateTo) && (
            <p className="text-[10px] text-[var(--text-secondary)] font-mono mt-0.5">
              الفترة: {dateFrom ? formatDate(dateFrom, locale) : "من البداية"} إلى {dateTo ? formatDate(dateTo, locale) : "تاريخه"}
            </p>
          )}
        </div>

        <div className="text-left text-[11px] text-[var(--text-secondary)] font-mono space-y-0.5">
          <div>تاريخ الطباعة: {nowStr}</div>
          <div>العملة: {organization.currency}</div>
          {extraMeta && <div className="text-[var(--text-secondary)] font-bold">{extraMeta}</div>}
        </div>
      </div>
    </div>
  );
}

export function ReportPrintFooter({
  organization,
}: {
  organization: Organization;
}) {
  return (
    <div className="hidden print:block mt-8 pt-4 border-t border-[var(--border-strong)] text-[10px] text-[var(--text-secondary)]">
      <div className="grid grid-cols-3 text-center gap-4 pt-2">
        <div>
          <div className="font-bold text-[var(--text-primary)] mb-8">المحاسب المسؤول</div>
          <div className="border-t border-dotted border-[var(--border-strong)] pt-1 text-[var(--text-secondary)]">التوقيع والاعتماد</div>
        </div>
        <div>
          <div className="font-bold text-[var(--text-primary)] mb-8">المراجع المالي</div>
          <div className="border-t border-dotted border-[var(--border-strong)] pt-1 text-[var(--text-secondary)]">التوقيع والاعتماد</div>
        </div>
        <div>
          <div className="font-bold text-[var(--text-primary)] mb-8">المدير المالي / الإدارة</div>
          <div className="border-t border-dotted border-[var(--border-strong)] pt-1 text-[var(--text-secondary)]">الختم والتصديق</div>
        </div>
      </div>
      <div className="flex justify-between items-center mt-6 text-[9px] text-[var(--text-secondary)] font-mono border-t border-[var(--border)] pt-1">
        <span>مخالصة (Mokhalasa ERP) — نظام الحسابات العامة وإدارة الموارد</span>
        <span>صفحة تقرير رسمية صادرة آلياً</span>
      </div>
    </div>
  );
}
