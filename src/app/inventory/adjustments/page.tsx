"use client";

import React, { useMemo, useState } from "react";
import { useERP } from "@/context/erp-context";
import { formatDate, formatNumber, getCurrencyLabel } from "@/lib/utils";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { Button } from "@/components/ui/primitives/Button";
import { Input, Select, FieldLabel } from "@/components/ui/primitives/Input";
import { Badge } from "@/components/ui/primitives/Badge";
import { DataTable, DataTableColumn } from "@/components/ui/primitives/DataTable";
import { Drawer } from "@/components/ui/primitives/Drawer";
import { EmptyState } from "@/components/ui/primitives/EmptyState";
import { Amount, Qty, BdiCode, DateInput } from "@/components/ui/primitives/Numeric";
import { PageHeader, CopyableCode } from "@/components/ui/primitives/BrandMotifs";
import { SummaryStrip, SummaryMetric } from "@/components/ui/primitives/InsightPrimitives";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { StockAdjustment } from "@/types/erp";
import {
  Plus,
  MagnifyingGlass,
  Trash,
  Eye,
  Scales,
  WarningCircle,
} from "@phosphor-icons/react";

interface AdjustmentLineDraft {
  productId: string;
  countedQuantity: string;
}

const REASON_OPTIONS_AR = [
  "جرد دوري",
  "زيادة جرد",
  "عجز مخزني",
  "تالف / هالك",
  "تصحيح رصيد",
  "أخرى",
];

const REASON_OPTIONS_EN = [
  "Periodic Count",
  "Surplus Found",
  "Stock Shortage",
  "Damaged / Expired",
  "Balance Correction",
  "Other",
];

export default function StockAdjustmentsPage() {
  const {
    products,
    warehouses,
    stockAdjustments,
    createStockAdjustment,
    organization,
    locale,
    hasPermission,
    isLoadingData,
  } = useERP();

  const isAr = locale === "ar";
  const currLabel = getCurrencyLabel(organization.currency, locale);
  const canManageInventory = hasPermission(["super_admin", "tenant_admin", "inventory_manager"]);

  const [searchQuery, setSearchQuery] = useState("");
  const [inspectAdjustment, setInspectAdjustment] = useState<StockAdjustment | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formDirty, setFormDirty] = useState(false);

  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [warehouseId, setWarehouseId] = useState("");
  const [reason, setReason] = useState(REASON_OPTIONS_AR[0]);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<AdjustmentLineDraft[]>([]);

  const warehouseMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const w of warehouses) {
      map[w.id] = isAr ? w.nameAr : w.nameEn || w.nameAr;
    }
    return map;
  }, [warehouses, isAr]);

  const productMap = useMemo(() => {
    const map: Record<string, (typeof products)[number]> = {};
    for (const p of products) {
      map[p.id] = p;
    }
    return map;
  }, [products]);

  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        value: p.id,
        label: isAr ? p.nameAr : p.nameEn || p.nameAr,
        sublabel: p.sku,
      })),
    [products, isAr]
  );

  const enrichedAdjustments = useMemo(() => {
    return (stockAdjustments || []).map((adj) => {
      const netValue = (adj.items || []).reduce((acc, it) => {
        const sign = Number(it.differenceQuantity || 0) >= 0 ? 1 : -1;
        return acc + sign * Math.abs(Number(it.totalCost || 0));
      }, 0);
      const netUnits = (adj.items || []).reduce((acc, it) => acc + Number(it.differenceQuantity || 0), 0);
      return {
        ...adj,
        warehouseName: warehouseMap[adj.warehouseId] || adj.warehouseId,
        netValue,
        netUnits,
      };
    });
  }, [stockAdjustments, warehouseMap]);

  const filteredAdjustments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return enrichedAdjustments;
    return enrichedAdjustments.filter(
      (a) =>
        a.adjustmentNumber.toLowerCase().includes(q) ||
        (a.reason || "").toLowerCase().includes(q) ||
        (a.warehouseName || "").toLowerCase().includes(q) ||
        (a.notes || "").toLowerCase().includes(q) ||
        (a.items || []).some((it) => (it.productName || "").toLowerCase().includes(q))
    );
  }, [enrichedAdjustments, searchQuery]);

  const summaryMetrics = useMemo<SummaryMetric[]>(() => {
    const totalCount = enrichedAdjustments.length;
    const totalGainValue = enrichedAdjustments.reduce(
      (sum, a) =>
        sum +
        (a.items || []).reduce(
          (s, it) => (Number(it.differenceQuantity) > 0 ? s + Math.abs(Number(it.totalCost || 0)) : s),
          0
        ),
      0
    );
    const totalLossValue = enrichedAdjustments.reduce(
      (sum, a) =>
        sum +
        (a.items || []).reduce(
          (s, it) => (Number(it.differenceQuantity) < 0 ? s + Math.abs(Number(it.totalCost || 0)) : s),
          0
        ),
      0
    );
    return [
      {
        id: "total_adjustments",
        label: isAr ? "إجمالي التسويات" : "Total Adjustments",
        value: totalCount,
      },
      {
        id: "total_gains",
        label: isAr ? "إجمالي الزيادة (أرباح جرد)" : "Total Gains (4201002)",
        value: totalGainValue,
        unitSuffix: currLabel,
      },
      {
        id: "total_losses",
        label: isAr ? "إجمالي العجز (خسائر جرد)" : "Total Losses (5203001)",
        value: totalLossValue,
        unitSuffix: currLabel,
      },
    ];
  }, [enrichedAdjustments, isAr, currLabel]);

  const openCreateDrawer = () => {
    const defaultWh = warehouses[0]?.id || "";
    const firstProd = products[0];
    setFormError(null);
    setFormDirty(false);
    setDate(new Date().toISOString().split("T")[0]);
    setWarehouseId(defaultWh);
    setReason(isAr ? REASON_OPTIONS_AR[0] : REASON_OPTIONS_EN[0]);
    setNotes("");
    setLines(
      firstProd
        ? [
            {
              productId: firstProd.id,
              countedQuantity: String(Number(firstProd.warehouseStock?.[defaultWh] ?? 0)),
            },
          ]
        : []
    );
    setIsDrawerOpen(true);
  };

  const handleAddLine = () => {
    const unused = products.find((p) => !lines.some((l) => l.productId === p.id)) || products[0];
    if (!unused) return;
    const sysQty = Number(unused.warehouseStock?.[warehouseId] ?? 0);
    setLines((prev) => [...prev, { productId: unused.id, countedQuantity: String(sysQty) }]);
    setFormDirty(true);
  };

  const handleLineProductChange = (idx: number, nextProductId: string) => {
    const prod = productMap[nextProductId];
    const sysQty = prod ? Number(prod.warehouseStock?.[warehouseId] ?? 0) : 0;
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx ? { ...l, productId: nextProductId, countedQuantity: String(sysQty) } : l
      )
    );
    setFormDirty(true);
  };

  const handleLineCountedChange = (idx: number, val: string) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, countedQuantity: val } : l)));
    setFormDirty(true);
  };

  const handleRemoveLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
    setFormDirty(true);
  };

  const handleWarehouseChange = (nextWhId: string) => {
    setWarehouseId(nextWhId);
    setLines((prev) =>
      prev.map((l) => {
        const prod = productMap[l.productId];
        const sysQty = prod ? Number(prod.warehouseStock?.[nextWhId] ?? 0) : 0;
        return { ...l, countedQuantity: String(sysQty) };
      })
    );
    setFormDirty(true);
  };

  const computedDraftLines = useMemo(() => {
    return lines.map((l) => {
      const prod = productMap[l.productId];
      const sysQty = prod ? Number(prod.warehouseStock?.[warehouseId] ?? 0) : 0;
      const counted = Number(l.countedQuantity);
      const safeCounted = Number.isFinite(counted) ? counted : sysQty;
      const diff = Number((safeCounted - sysQty).toFixed(4));
      const unitCost = Number(prod?.costPrice || 0);
      const totalCost = Number((Math.abs(diff) * unitCost).toFixed(2));
      return {
        productId: l.productId,
        product: prod,
        systemQuantity: sysQty,
        countedQuantity: safeCounted,
        differenceQuantity: diff,
        unitCost,
        totalCost,
      };
    });
  }, [lines, productMap, warehouseId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!warehouseId) {
      setFormError(isAr ? "يرجى اختيار المستودع." : "Please select a warehouse.");
      return;
    }
    if (!reason.trim()) {
      setFormError(isAr ? "يرجى تحديد سبب التسوية." : "Please specify the adjustment reason.");
      return;
    }
    if (computedDraftLines.length === 0) {
      setFormError(isAr ? "يرجى إضافة صنف واحد على الأقل للتسوية." : "Add at least one item.");
      return;
    }

    const seenProducts = new Set<string>();
    for (const l of computedDraftLines) {
      if (!l.productId) {
        setFormError(isAr ? "يرجى اختيار الصنف في كل سطر." : "Please pick a product for each line.");
        return;
      }
      if (seenProducts.has(l.productId)) {
        setFormError(isAr ? "لا يمكن تكرار نفس الصنف في نفس مستند التسوية." : "Duplicate product line.");
        return;
      }
      seenProducts.add(l.productId);
    }

    const nonZeroLines = computedDraftLines.filter((l) => l.differenceQuantity !== 0);
    if (nonZeroLines.length === 0) {
      setFormError(
        isAr
          ? "لا توجد فروقات بين الرصيد الفعلي ورصيد النظام في أي صنف."
          : "No differences between counted and system quantities."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createStockAdjustment({
        date,
        warehouseId,
        reason: reason.trim(),
        notes: notes.trim() || undefined,
        items: nonZeroLines.map((l) => ({
          productId: l.productId,
          countedQuantity: l.countedQuantity,
          unitCost: l.unitCost,
        })),
      });
      setIsDrawerOpen(false);
      setFormDirty(false);
      setInspectAdjustment(created);
    } catch (err: any) {
      setFormError(err?.message || (isAr ? "تعذر حفظ مستند التسوية." : "Failed to save adjustment."));
    } finally {
      setIsSubmitting(false);
    }
  };

  type EnrichedRow = (typeof enrichedAdjustments)[number];

  const columns = useMemo<DataTableColumn<EnrichedRow>[]>(
    () => [
      {
        id: "adjustmentNumber",
        header: isAr ? "رقم المستند" : "Document #",
        sortable: true,
        sortValue: (a: EnrichedRow) => a.adjustmentNumber,
        hideable: false,
        cell: (a: EnrichedRow) => <CopyableCode value={a.adjustmentNumber} className="font-semibold text-[var(--text-primary)]" />,
      },
      {
        id: "date",
        header: isAr ? "التاريخ" : "Date",
        sortable: true,
        sortValue: (a: EnrichedRow) => a.date,
        cell: (a: EnrichedRow) => (
          <BdiCode className="text-[12.5px] text-[var(--text-secondary)]">
            {formatDate(a.date, locale)}
          </BdiCode>
        ),
      },
      {
        id: "warehouse",
        header: isAr ? "المستودع" : "Warehouse",
        sortable: true,
        sortValue: (a: EnrichedRow) => a.warehouseName,
        cell: (a: EnrichedRow) => <span className="text-[13px] text-[var(--text-primary)]">{a.warehouseName}</span>,
      },
      {
        id: "reason",
        header: isAr ? "السبب" : "Reason",
        sortable: true,
        sortValue: (a: EnrichedRow) => a.reason,
        cell: (a: EnrichedRow) => <span className="text-[12.5px] text-[var(--text-secondary)]">{a.reason}</span>,
      },
      {
        id: "lines",
        header: isAr ? "عدد الأصناف" : "Items",
        align: "center",
        sortable: true,
        sortValue: (a: EnrichedRow) => a.items?.length || 0,
        cell: (a: EnrichedRow) => <Qty value={a.items?.length || 0} />,
      },
      {
        id: "netUnits",
        header: isAr ? "صافي الفرق (كمية)" : "Net Qty Diff",
        align: "end",
        sortable: true,
        sortValue: (a: EnrichedRow) => a.netUnits,
        cell: (a: EnrichedRow) => (
          <span
            className={
              a.netUnits > 0
                ? "font-mono tabular-nums text-[var(--positive)] font-semibold"
                : a.netUnits < 0
                ? "font-mono tabular-nums text-[var(--negative)] font-semibold"
                : "font-mono tabular-nums text-[var(--text-secondary)]"
            }
          >
            <bdi dir="ltr">
              {a.netUnits > 0 ? `+${formatNumber(a.netUnits, 2)}` : formatNumber(a.netUnits, 2)}
            </bdi>
          </span>
        ),
      },
      {
        id: "netValue",
        header: isAr ? `قيمة الأثر (${currLabel})` : `Impact (${currLabel})`,
        align: "end",
        sortable: true,
        sortValue: (a: EnrichedRow) => a.netValue,
        cell: (a: EnrichedRow) => <Amount value={a.netValue} showPlus colorBySign currency={organization.currency} />,
      },
      {
        id: "status",
        header: isAr ? "الحالة" : "Status",
        align: "center",
        cell: (a: EnrichedRow) => (
          <Badge tone={a.status === "posted" ? "success" : a.status === "cancelled" ? "danger" : "neutral"}>
            {a.status === "posted"
              ? isAr
                ? "مرحّل"
                : "Posted"
              : a.status === "cancelled"
              ? isAr
                ? "ملغى"
                : "Cancelled"
              : isAr
              ? "مسودة"
              : "Draft"}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: "",
        align: "center",
        width: 56,
        resizable: false,
        hideable: false,
        cell: (a: EnrichedRow) => (
          <Button
            variant="ghost"
            size="icon"
            title={isAr ? "معاينة التسوية" : "Inspect"}
            onClick={(e) => {
              e.stopPropagation();
              setInspectAdjustment(a);
            }}
          >
            <Eye size={16} weight="regular" />
          </Button>
        ),
      },
    ],
    [isAr, locale, currLabel]
  );

  if (isLoadingData) {
    return (
      <div className="space-y-4">
        <PageHeader
          title={isAr ? "تسوية المخزون" : "Stock Adjustments"}
          subtitle={isAr ? "جاري التحميل..." : "Loading..."}
        />
        <TableSkeleton rows={6} columns={7} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={isAr ? "تسوية المخزون" : "Stock Adjustments"}
        subtitle={
          isAr
            ? "مستندات الجرد والتسوية المخزنية — تُرحّل تلقائياً للمخازن وكارت الصنف وحساب أرباح/خسائر الجرد"
            : "Formal stock count & variance documents — automatically updates warehouse stock, Kardex, and GL"
        }
        actions={
          canManageInventory ? (
            <Button variant="primary" onClick={openCreateDrawer} disabled={products.length === 0 || warehouses.length === 0}>
              <Plus size={16} weight="bold" />
              <span>{isAr ? "تسوية جديدة" : "New Adjustment"}</span>
            </Button>
          ) : null
        }
      />

      <SummaryStrip metrics={summaryMetrics} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <MagnifyingGlass
            size={15}
            className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
          />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isAr ? "بحث برقم التسوية أو السبب أو الصنف..." : "Search adjustment #, reason, product..."}
            className="ps-9"
          />
        </div>
      </div>

      {filteredAdjustments.length === 0 ? (
        <EmptyState
          message={isAr ? "لا توجد مستندات تسوية مخزون" : "No stock adjustments recorded"}
          detail={
            isAr
              ? "عند وجود فروقات جرد أو تالف أو تصحيح رصيد لصنف له حركات سابقة، أنشئ مستند تسوية مخزون رسمي هنا."
              : "Create an official stock adjustment document to record inventory counts, shrinkage, or surplus."
          }
          actionLabel={
            canManageInventory && products.length > 0 && warehouses.length > 0
              ? isAr
                ? "إنشاء أول تسوية"
                : "Create First Adjustment"
              : undefined
          }
          onAction={
            canManageInventory && products.length > 0 && warehouses.length > 0
              ? openCreateDrawer
              : undefined
          }
        />
      ) : (
        <DataTable
          data={filteredAdjustments}
          columns={columns}
          getRowId={(a: EnrichedRow) => a.id}
          onRowDoubleClick={(a: EnrichedRow) => setInspectAdjustment(a)}
        />
      )}

      {/* Inspect Adjustment Drawer */}
      <Drawer
        isOpen={Boolean(inspectAdjustment)}
        onClose={() => setInspectAdjustment(null)}
        title={
          inspectAdjustment
            ? `${isAr ? "تفاصيل التسوية" : "Adjustment"} ${inspectAdjustment.adjustmentNumber}`
            : ""
        }
        subtitle={
          inspectAdjustment
            ? `${warehouseMap[inspectAdjustment.warehouseId] || inspectAdjustment.warehouseId} · ${formatDate(inspectAdjustment.date, locale)}`
            : undefined
        }
        widthClass="max-w-3xl"
      >
        {inspectAdjustment && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-[12.5px]">
              <div>
                <div className="text-[var(--text-muted)]">{isAr ? "المستودع" : "Warehouse"}</div>
                <div className="font-semibold text-[var(--text-primary)] mt-0.5">
                  {warehouseMap[inspectAdjustment.warehouseId] || inspectAdjustment.warehouseId}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">{isAr ? "السبب" : "Reason"}</div>
                <div className="font-semibold text-[var(--text-primary)] mt-0.5">{inspectAdjustment.reason}</div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">{isAr ? "التاريخ" : "Date"}</div>
                <div className="font-semibold text-[var(--text-primary)] mt-0.5">
                  <BdiCode>{formatDate(inspectAdjustment.date, locale)}</BdiCode>
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">{isAr ? "بواسطة" : "Created By"}</div>
                <div className="font-semibold text-[var(--text-primary)] mt-0.5">
                  {inspectAdjustment.createdBy || "—"}
                </div>
              </div>
            </div>

            {inspectAdjustment.notes && (
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2 text-[12.5px] text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">{isAr ? "ملاحظات: " : "Notes: "}</span>
                {inspectAdjustment.notes}
              </div>
            )}

            <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
              <table className="w-full text-[12.5px]">
                <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2.5 px-3 text-start font-semibold">{isAr ? "الصنف" : "Product"}</th>
                    <th className="py-2.5 px-3 text-end font-semibold">{isAr ? "النظام" : "System"}</th>
                    <th className="py-2.5 px-3 text-end font-semibold">{isAr ? "الفعلي" : "Counted"}</th>
                    <th className="py-2.5 px-3 text-end font-semibold">{isAr ? "الفرق" : "Diff"}</th>
                    <th className="py-2.5 px-3 text-end font-semibold">{isAr ? "التكلفة" : "Unit Cost"}</th>
                    <th className="py-2.5 px-3 text-end font-semibold">{isAr ? "الأثر المالي" : "Value"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {(inspectAdjustment.items || []).map((it, i) => {
                    const diff = Number(it.differenceQuantity || 0);
                    return (
                      <tr key={it.id || `${it.productId}-${i}`}>
                        <td className="py-2 px-3">
                          <div className="font-medium text-[var(--text-primary)]">{it.productName}</div>
                          {it.sku && <div className="text-[11px] text-[var(--text-muted)]">{it.sku}</div>}
                        </td>
                        <td className="py-2 px-3 text-end">
                          <Qty value={it.systemQuantity} />
                        </td>
                        <td className="py-2 px-3 text-end">
                          <Qty value={it.countedQuantity} />
                        </td>
                        <td
                          className={`py-2 px-3 text-end font-mono tabular-nums font-semibold ${
                            diff > 0
                              ? "text-[var(--positive)]"
                              : diff < 0
                              ? "text-[var(--negative)]"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          <bdi dir="ltr">{diff > 0 ? `+${formatNumber(diff, 2)}` : formatNumber(diff, 2)}</bdi>
                        </td>
                        <td className="py-2 px-3 text-end">
                          <Amount value={it.unitCost} currency={organization.currency} />
                        </td>
                        <td className="py-2 px-3 text-end">
                          <Amount
                            value={diff >= 0 ? Math.abs(it.totalCost) : -Math.abs(it.totalCost)}
                            showPlus
                            colorBySign
                            currency={organization.currency}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Drawer>

      {/* Create Stock Adjustment Drawer */}
      <Drawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title={isAr ? "إنشاء مستند تسوية مخزون" : "Create Stock Adjustment"}
        subtitle={
          isAr
            ? "أدخل الكمية الفعلية وسيتم احتساب الفرق وترحيله آلياً"
            : "Enter counted quantities; differences are posted to stock & GL automatically"
        }
        unsaved={formDirty}
        widthClass="max-w-4xl"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setIsDrawerOpen(false)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button variant="primary" type="submit" form="stock-adjustment-form" loading={isSubmitting}>
              <Scales size={16} weight="bold" />
              <span>{isAr ? "اعتماد وترحيل التسوية" : "Post Adjustment"}</span>
            </Button>
          </div>
        }
      >
        <form id="stock-adjustment-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--negative)]/30 bg-[var(--negative-subtle)] px-3 py-2.5 text-[12.5px] text-[var(--negative)]">
              <WarningCircle size={16} className="shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <FieldLabel required>{isAr ? "التاريخ" : "Date"}</FieldLabel>
              <DateInput
                value={date}
                onChange={(v) => {
                  setDate(v);
                  setFormDirty(true);
                }}
                required
              />
            </div>
            <div>
              <FieldLabel required>{isAr ? "المستودع" : "Warehouse"}</FieldLabel>
              <Select value={warehouseId} onChange={(e) => handleWarehouseChange(e.target.value)} required>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {isAr ? w.nameAr : w.nameEn || w.nameAr}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel required>{isAr ? "سبب التسوية" : "Reason"}</FieldLabel>
              <Select
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setFormDirty(true);
                }}
                required
              >
                {(isAr ? REASON_OPTIONS_AR : REASON_OPTIONS_EN).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <FieldLabel>{isAr ? "ملاحظات" : "Notes"}</FieldLabel>
            <Input
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                setFormDirty(true);
              }}
              placeholder={isAr ? "تفاصيل لجنة الجرد أو سبب التلف..." : "Optional count notes..."}
            />
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[var(--border)]">
            <div className="flex items-center justify-between">
              <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                {isAr ? "بنود الجرد والتسوية" : "Count Lines"}
              </div>
              <Button type="button" variant="secondary" size="sm" onClick={handleAddLine}>
                <Plus size={14} weight="bold" />
                <span>{isAr ? "إضافة صنف" : "Add Item"}</span>
              </Button>
            </div>

            <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
              <table className="w-full text-[12.5px]">
                <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2 px-3 text-start font-semibold min-w-[240px]">
                      {isAr ? "الصنف" : "Product"}
                    </th>
                    <th className="py-2 px-3 text-end font-semibold">{isAr ? "رصيد النظام" : "System Qty"}</th>
                    <th className="py-2 px-3 text-end font-semibold w-36">{isAr ? "الكمية الفعلية" : "Counted Qty"}</th>
                    <th className="py-2 px-3 text-end font-semibold">{isAr ? "الفرق" : "Difference"}</th>
                    <th className="py-2 px-3 text-end font-semibold">{isAr ? "الأثر" : "Value Impact"}</th>
                    <th className="py-2 px-2 text-center w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {computedDraftLines.map((line, idx) => (
                    <tr key={`${line.productId}-${idx}`}>
                      <td className="py-2 px-3">
                        <SearchableSelect
                          options={productOptions}
                          value={line.productId}
                          onChange={(val) => handleLineProductChange(idx, val)}
                          placeholder={isAr ? "اختر الصنف..." : "Select product..."}
                        />
                      </td>
                      <td className="py-2 px-3 text-end">
                        <Qty value={line.systemQuantity} />
                      </td>
                      <td className="py-2 px-3">
                        <Input
                          type="number"
                          step="any"
                          numeric
                          value={lines[idx]?.countedQuantity ?? ""}
                          onChange={(e) => handleLineCountedChange(idx, e.target.value)}
                          className="text-end"
                        />
                      </td>
                      <td
                        className={`py-2 px-3 text-end font-mono tabular-nums font-semibold ${
                          line.differenceQuantity > 0
                            ? "text-[var(--positive)]"
                            : line.differenceQuantity < 0
                            ? "text-[var(--negative)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        <bdi dir="ltr">
                          {line.differenceQuantity > 0
                            ? `+${formatNumber(line.differenceQuantity, 2)}`
                            : formatNumber(line.differenceQuantity, 2)}
                        </bdi>
                      </td>
                      <td className="py-2 px-3 text-end">
                        <Amount
                          value={
                            line.differenceQuantity >= 0
                              ? line.totalCost
                              : -line.totalCost
                          }
                          showPlus
                          colorBySign
                          currency={organization.currency}
                        />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveLine(idx)}
                          disabled={lines.length <= 1}
                          title={isAr ? "حذف السطر" : "Remove line"}
                        >
                          <Trash size={15} className="text-[var(--negative)]" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
