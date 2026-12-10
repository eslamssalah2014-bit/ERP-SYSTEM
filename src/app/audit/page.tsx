"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useERP } from "@/context/erp-context";
import { fetchERPModulePage } from "@/lib/erp-service";
import { AuditLog } from "@/types/erp";
import { formatDate } from "@/lib/utils";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { PageHeader, TwoDotsMark } from "@/components/ui/primitives/BrandMotifs";
import { Badge, BadgeTone } from "@/components/ui/primitives/Badge";
import { Input, Select } from "@/components/ui/primitives/Input";
import { BdiCode } from "@/components/ui/primitives/Numeric";
import { DateRangePicker } from "@/components/ui/primitives/DateRangePicker";
import {
  ShieldCheck,
  Clock,
  MagnifyingGlass,
  CaretDown,
  CaretLeft,
} from "@phosphor-icons/react";

const ENTITY_LABELS_AR: Record<string, string> = {
  sales_invoice: "فواتير المبيعات",
  SalesInvoice: "فواتير المبيعات",
  SalesQuotation: "عروض الأسعار",
  sales_return: "مرتجعات المبيعات",
  SalesReturn: "مرتجعات المبيعات",
  purchase_invoice: "فواتير المشتريات",
  PurchaseInvoice: "فواتير المشتريات",
  PurchaseOrder: "أوامر الشراء",
  purchase_return: "مرتجعات المشتريات",
  PurchaseReturn: "مرتجعات المشتريات",
  cash_receipt: "سندات القبض",
  CashReceipt: "سندات القبض",
  cash_payment: "سندات الصرف",
  CashPayment: "سندات الصرف",
  check_record: "الشيكات",
  CheckRecord: "الشيكات",
  journal_entry: "قيود اليومية",
  OpeningEntry: "القيد الافتتاحي",
  product: "الأصناف",
  Product: "الأصناف",
  stock_movement: "حركات المخزون",
  stock_adjustment: "تسوية المخزون",
  warehouse: "المستودعات",
  customer: "العملاء",
  Customer: "العملاء",
  CustomerCategory: "تصنيفات العملاء",
  supplier: "الموردون",
  Supplier: "الموردون",
  pos_shift: "وردية نقطة البيع",
  treasury_account: "الخزائن والبنوك",
  fixed_asset: "الأصول الثابتة",
  FixedAsset: "الأصول الثابتة",
  AssetDepreciation: "إهلاك الأصول",
  DepreciationSetting: "إعدادات الإهلاك",
  PeriodClosing: "إقفال الفترة",
  account: "شجرة الحسابات",
  cost_center: "مراكز التكلفة",
  users: "المستخدمون",
  Organization: "إعدادات المنشأة",
};

const ACTION_LABELS_AR: Record<string, { label: string; tone: BadgeTone }> = {
  create: { label: "إنشاء", tone: "success" },
  post: { label: "ترحيل", tone: "success" },
  update: { label: "تعديل", tone: "warning" },
  delete: { label: "حذف", tone: "danger" },
  cancel: { label: "إلغاء", tone: "danger" },
  save: { label: "حفظ", tone: "neutral" },
};

function parseDetails(raw: string): {
  summary: string;
  before: any;
  after: any;
} {
  if (!raw) return { summary: "—", before: null, after: null };
  try {
    const obj = JSON.parse(raw);
    if (obj && typeof obj === "object") {
      return {
        summary: obj.summary || obj.entityType || raw,
        before: obj.before ?? null,
        after: obj.after ?? null,
      };
    }
  } catch {
    // Plain text legacy detail
  }
  return { summary: raw, before: null, after: null };
}

export default function AuditTrailPage() {
  const { auditLogs: contextLogs, locale, isLoadingData } = useERP();
  const isAr = locale === "ar";

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedUser, setSelectedUser] = useState("all");
  const [selectedEntity, setSelectedEntity] = useState("all");
  const [selectedAction, setSelectedAction] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [serverLogs, setServerLogs] = useState<AuditLog[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [serverLoading, setServerLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setServerLoading(true);
    fetchERPModulePage<AuditLog>("audit_logs", {
      page,
      limit: 25,
      search: searchQuery || undefined,
      user: selectedUser !== "all" ? selectedUser : undefined,
      entityType: selectedEntity !== "all" ? selectedEntity : undefined,
      action: selectedAction !== "all" ? selectedAction : undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    })
      .then((res) => {
        if (!active) return;
        if (res.success) {
          setServerLogs(res.items || []);
          setPagination(res.pagination || { page: 1, limit: 25, total: 0, totalPages: 1 });
        }
      })
      .finally(() => {
        if (active) setServerLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, searchQuery, selectedUser, selectedEntity, selectedAction, dateFrom, dateTo]);

  const auditLogs = serverLogs.length > 0 || pagination.total > 0 || !isLoadingData ? serverLogs : contextLogs;

  const uniqueUsers = useMemo(() => {
    const set = new Set<string>();
    for (const l of [...contextLogs, ...serverLogs]) {
      if (l.userName) set.add(l.userName);
    }
    return Array.from(set);
  }, [contextLogs, serverLogs]);

  const uniqueEntities = useMemo(() => {
    const set = new Set<string>();
    for (const l of [...contextLogs, ...serverLogs]) {
      if (l.entityType) set.add(l.entityType);
    }
    return Array.from(set);
  }, [contextLogs, serverLogs]);

  const filteredLogs = auditLogs;

  if (isLoadingData && serverLogs.length === 0) {
    return <TableSkeleton rows={6} columns={5} summaryCards={0} isAr={isAr} />;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={isAr ? "سجل التدقيق والرقابة" : "Audit Trail"}
        subtitle={
          isAr
            ? "سجل يوثق جميع عمليات الإنشاء والتعديل والحذف والترحيل للمستندات المالية والمخزنية مع القيم قبل وبعد التعديل"
            : "Immutable audit trail recording create, update, delete, post and cancel actions with before/after snapshots"
        }
      />

      {/* Compact Filter Bar */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <MagnifyingGlass
            size={15}
            weight="regular"
            className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
          />
          <Input
            className="ps-9"
            placeholder={isAr ? "بحث في التفاصيل أو المستخدم..." : "Search details or user..."}
            value={searchQuery}
            onChange={(e) => { setPage(1); setSearchQuery(e.target.value); }}
          />
        </div>

        <Select value={selectedUser} onChange={(e) => { setPage(1); setSelectedUser(e.target.value); }}>
          <option value="all">{isAr ? "كل المستخدمين" : "All Users"}</option>
          {uniqueUsers.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </Select>

        <Select value={selectedEntity} onChange={(e) => { setPage(1); setSelectedEntity(e.target.value); }}>
          <option value="all">{isAr ? "كل المستندات والكيانات" : "All Entities"}</option>
          {uniqueEntities.map((ent) => (
            <option key={ent} value={ent}>
              {isAr ? ENTITY_LABELS_AR[ent] || ent : ent}
            </option>
          ))}
        </Select>

        <Select value={selectedAction} onChange={(e) => { setPage(1); setSelectedAction(e.target.value); }}>
          <option value="all">{isAr ? "كل العمليات" : "All Actions"}</option>
          {Object.entries(ACTION_LABELS_AR).map(([act, meta]) => (
            <option key={act} value={act}>
              {isAr ? meta.label : act}
            </option>
          ))}
        </Select>

        <DateRangePicker
          from={dateFrom}
          to={dateTo}
          onChange={({ from, to }) => {
            setPage(1);
            setDateFrom(from);
            setDateTo(to);
          }}
          isAr={isAr}
          className="w-full"
        />
      </div>

      {/* Audit Table */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="overflow-auto max-h-[68vh]">
          <table className="w-full text-[13px] text-start border-collapse">
            <thead className="sticky top-0 z-20 bg-[var(--bg-subtle)]">
              <tr className="h-10 border-b border-[var(--border)] text-[12px] font-medium text-[var(--text-secondary)]">
                <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-start">{isAr ? "التاريخ والوقت" : "Timestamp"}</th>
                <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-start">{isAr ? "المستخدم" : "User"}</th>
                <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-start">{isAr ? "العملية" : "Action"}</th>
                <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-start">{isAr ? "المستند / الكيان" : "Entity"}</th>
                <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 text-start">{isAr ? "التفاصيل" : "Details"}</th>
                <th className="sticky top-0 z-20 bg-[var(--bg-subtle)] px-3 py-2 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center">
                    <div className="flex flex-col items-center gap-2 text-[var(--text-secondary)]">
                      <TwoDotsMark size={6} />
                      <div className="text-[14px] font-medium text-[var(--text-primary)]">
                        {isAr ? "لا توجد سجلات تدقيق مطابقة" : "No matching audit records"}
                      </div>
                      <p className="text-[12px] text-[var(--text-muted)]">
                        {isAr
                          ? "ستظهر هنا كل الحركات المالية والمخزنية عند إنشائها أو تعديلها."
                          : "Audit rows appear automatically whenever documents are created, edited, posted, or deleted."}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log, idx) => {
                  const rowKey = log.id || String(idx);
                  const parsed = parseDetails(log.details);
                  const hasDiff = Boolean(parsed.before || parsed.after);
                  const isOpen = expandedId === rowKey;
                  const actMeta = ACTION_LABELS_AR[log.action] || { label: log.action, tone: "neutral" as const };
                  const timeStr = log.createdAt ? String(log.createdAt).slice(11, 16) : "";

                  return (
                    <React.Fragment key={rowKey}>
                      <tr
                        className="h-10 hover:bg-[var(--bg-subtle)]/60 transition-colors cursor-pointer"
                        onClick={() => hasDiff && setExpandedId(isOpen ? null : rowKey)}
                      >
                        <td className="px-3 py-2 text-[var(--text-secondary)] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock size={14} weight="regular" className="text-[var(--text-muted)]" />
                            <BdiCode>{log.createdAt ? formatDate(String(log.createdAt).slice(0, 10), locale) : "—"}</BdiCode>
                            {timeStr && <BdiCode className="text-[11px] text-[var(--text-muted)]">{timeStr}</BdiCode>}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{log.userName || "—"}</td>
                        <td className="px-3 py-2">
                          <Badge tone={actMeta.tone}>{isAr ? actMeta.label : log.action}</Badge>
                        </td>
                        <td className="px-3 py-2 text-[var(--text-primary)]">
                          <span>{isAr ? ENTITY_LABELS_AR[log.entityType] || log.entityType : log.entityType}</span>
                        </td>
                        <td className="px-3 py-2 text-[var(--text-secondary)] max-w-md truncate">{parsed.summary}</td>
                        <td className="px-3 py-2 text-center text-[var(--text-muted)]">
                          {hasDiff && (isOpen ? <CaretDown size={14} /> : <CaretLeft size={14} />)}
                        </td>
                      </tr>
                      {isOpen && hasDiff && (
                        <tr className="bg-[var(--bg-subtle)]/40">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
                              <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-sm)] p-3">
                                <div className="text-[11px] font-semibold text-[var(--text-secondary)] mb-1.5">
                                  {isAr ? "القيمة قبل التعديل (Before)" : "Before"}
                                </div>
                                <pre className="text-[11px] font-mono text-[var(--text-primary)] overflow-x-auto max-h-40 whitespace-pre-wrap" dir="ltr">
                                  {parsed.before ? JSON.stringify(parsed.before, null, 2) : "—"}
                                </pre>
                              </div>
                              <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-sm)] p-3">
                                <div className="text-[11px] font-semibold text-[var(--text-secondary)] mb-1.5">
                                  {isAr ? "القيمة بعد التعديل (After)" : "After"}
                                </div>
                                <pre className="text-[11px] font-mono text-[var(--text-primary)] overflow-x-auto max-h-40 whitespace-pre-wrap" dir="ltr">
                                  {parsed.after ? JSON.stringify(parsed.after, null, 2) : "—"}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--border)] bg-[var(--bg-subtle)]/40 text-xs">
            <span className="text-[var(--text-secondary)]">
              {isAr
                ? `صفحة ${pagination.page} من ${pagination.totalPages} (إجمالي ${pagination.total} سجل)${serverLoading ? " • جاري التحديث..." : ""}`
                : `Page ${pagination.page} of ${pagination.totalPages} (${pagination.total} rows)`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
              >
                {isAr ? "السابق" : "Prev"}
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="px-3 py-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
              >
                {isAr ? "التالي" : "Next"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
