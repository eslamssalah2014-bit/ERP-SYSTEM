"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useERP } from "@/context/erp-context";
import { cn, formatDate, formatNumber, getCurrencyLabel } from "@/lib/utils";
import { daysBetween, formatRelativeDate } from "@/lib/format-human";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { Button } from "@/components/ui/primitives/Button";
import { Input, Select, FieldLabel, FieldError } from "@/components/ui/primitives/Input";
import { Badge } from "@/components/ui/primitives/Badge";
import { DataTable, DataTableColumn } from "@/components/ui/primitives/DataTable";
import { Drawer } from "@/components/ui/primitives/Drawer";
import { ConfirmDialog } from "@/components/ui/primitives/ConfirmDialog";
import { EmptyState } from "@/components/ui/primitives/EmptyState";
import { Amount, Qty, BdiCode } from "@/components/ui/primitives/Numeric";
import { PageHeader, CopyableCode } from "@/components/ui/primitives/BrandMotifs";
import {
  SummaryStrip,
  SummaryMetric,
  DistributionBar,
  SmartViews,
  DetailDrawer,
  StockGauge,
} from "@/components/ui/primitives/InsightPrimitives";
import { Product } from "@/types/erp";
import {
  MagnifyingGlass,
  Eye,
  PencilSimple,
  Trash,
  DotsThree,
  ListBullets,
  SquaresFour,
  Warning,
  FileXls,
  UploadSimple,
  X,
  Image as ImageIcon,
} from "@phosphor-icons/react";

type InventoryView = "all" | "low" | "negative" | "stagnant" | "top_margin";

interface EnrichedProduct extends Product {
  totalStock: number;
  costValue: number;
  marginPercent: number;
  isNegative: boolean;
  isLow: boolean;
  isStagnant: boolean;
  lastMoveDate: string | null;
  warehouseSummary: string;
}

function getInitials(name: string): string {
  const parts = (name || "ص").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] || "P").slice(0, 2).toUpperCase();
}

export default function InventoryPage() {
  const {
    products,
    categories,
    units,
    warehouses,
    stockMovements,
    addProduct,
    updateProduct,
    deleteProduct,
    locale,
    organization,
    hasPermission,
    showToast,
    isLoadingData,
  } = useERP();

  const isAr = locale === "ar";
  const currLabel = getCurrencyLabel(organization.currency, locale);
  const canManageInventory = hasPermission(["super_admin", "tenant_admin", "inventory_manager"]);

  // URL-synced smart views & display mode
  const [activeView, setActiveView] = useState<InventoryView>("all");
  const [displayMode, setDisplayMode] = useState<"table" | "grid">("table");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{
    top: number;
    left: number;
    openUp: boolean;
    product: EnrichedProduct;
  } | null>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  // Sync view & query from URL on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const v = params.get("view") as InventoryView | null;
    const q = params.get("q");
    if (v && ["all", "low", "negative", "stagnant", "top_margin"].includes(v)) {
      setActiveView(v);
    }
    if (q) setSearchQuery(q);
  }, []);

  const handleChangeView = (next: InventoryView) => {
    setActiveView(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "all") url.searchParams.delete("view");
      else url.searchParams.set("view", next);
      window.history.replaceState({}, "", url.toString());
    }
  };

  useEffect(() => {
    if (!openMenuId) {
      setMenuPosition(null);
      return;
    }
    const onDocClick = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const onKeyOrScroll = () => setOpenMenuId(null);
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("scroll", onKeyOrScroll, true);
    window.addEventListener("resize", onKeyOrScroll);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("scroll", onKeyOrScroll, true);
      window.removeEventListener("resize", onKeyOrScroll);
    };
  }, [openMenuId]);

  // Drawers & Confirm state
  const [inspectProduct, setInspectProduct] = useState<EnrichedProduct | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EnrichedProduct | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formDirty, setFormDirty] = useState(false);

  // Unified Add/Edit Product Form State
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [costPrice, setCostPrice] = useState<number>(0);
  const [sellingPrice, setSellingPrice] = useState<number>(0);
  const [taxRate, setTaxRate] = useState<number>(organization.defaultVatRate ?? 14);
  const [minStockLevel, setMinStockLevel] = useState<number>(5);
  const [imageUrl, setImageUrl] = useState<string>("");
  const [warehouseStockForm, setWarehouseStockForm] = useState<Record<string, number>>({});

  // Precompute last stock movement date per product for "راكد 60 يوم" detection
  const lastMovementByProduct = useMemo(() => {
    const map = new Map<string, string>();
    stockMovements.forEach((m) => {
      const prev = map.get(m.productId);
      if (!prev || (m.date || "") > prev) {
        map.set(m.productId, m.date || "");
      }
    });
    return map;
  }, [stockMovements]);

  // Enrich products with derived insights (pure frontend computation, zero API changes)
  const enrichedProducts = useMemo<EnrichedProduct[]>(() => {
    return products.map((p) => {
      const totalStock = Object.values(p.warehouseStock || {}).reduce((a, b) => a + (Number(b) || 0), 0);
      const costValue = totalStock * (Number(p.costPrice) || 0);
      const sell = Number(p.sellingPrice) || 0;
      const cost = Number(p.costPrice) || 0;
      const marginPercent = sell > 0 ? Math.round(((sell - cost) / sell) * 100) : 0;
      const isNegative = totalStock < 0;
      const isLow = !isNegative && totalStock <= (Number(p.minStockLevel) || 0);
      const lastMoveDate = lastMovementByProduct.get(p.id) || null;
      const isStagnant =
        totalStock > 0 && (!lastMoveDate || daysBetween(lastMoveDate) >= 60);

      const whLines = warehouses
        .map((w) => `${isAr ? w.nameAr : w.nameEn}: ${formatNumber(p.warehouseStock?.[w.id] || 0)}`)
        .join(" · ");

      return {
        ...p,
        totalStock,
        costValue,
        marginPercent,
        isNegative,
        isLow,
        isStagnant,
        lastMoveDate,
        warehouseSummary: whLines,
      };
    });
  }, [products, warehouses, lastMovementByProduct, isAr]);

  const counts = useMemo(() => {
    const negative = enrichedProducts.filter((p) => p.isNegative).length;
    const low = enrichedProducts.filter((p) => p.isLow).length;
    const healthy = enrichedProducts.length - negative - low;
    const stagnant = enrichedProducts.filter((p) => p.isStagnant).length;
    const totalCostValue = enrichedProducts.reduce((s, p) => s + p.costValue, 0);
    const totalRetailValue = enrichedProducts.reduce(
      (s, p) => s + p.totalStock * (Number(p.sellingPrice) || 0),
      0
    );
    return {
      all: enrichedProducts.length,
      negative,
      low,
      healthy,
      stagnant,
      totalCostValue,
      totalRetailValue,
      highNegativeRatio: enrichedProducts.length > 0 && negative / enrichedProducts.length > 0.3,
    };
  }, [enrichedProducts]);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = enrichedProducts.filter((p) => {
      if (categoryFilter !== "all" && p.categoryId !== categoryFilter) return false;
      if (activeView === "low" && !p.isLow) return false;
      if (activeView === "negative" && !p.isNegative) return false;
      if (activeView === "stagnant" && !p.isStagnant) return false;
      if (q) {
        const hit =
          (p.nameAr || "").toLowerCase().includes(q) ||
          (p.nameEn || "").toLowerCase().includes(q) ||
          (p.sku || "").toLowerCase().includes(q) ||
          (p.barcode || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    if (activeView === "top_margin") {
      list = [...list].sort((a, b) => b.marginPercent - a.marginPercent);
    }
    return list;
  }, [enrichedProducts, categoryFilter, activeView, searchQuery]);

  // Handlers for Create / Edit / Delete (identical business logic)
  const openCreateDrawer = () => {
    setFormError(null);
    setFormDirty(false);
    setEditingProduct(null);
    setNameAr("");
    setNameEn("");
    setSku("PROD-" + String(products.length + 1).padStart(3, "0"));
    setBarcode("");
    setCategoryId(categories[0]?.id || "");
    setUnitId(units[0]?.id || "");
    setCostPrice(0);
    setSellingPrice(0);
    setTaxRate(organization.defaultVatRate ?? 14);
    setMinStockLevel(5);
    setImageUrl("");
    setWarehouseStockForm({});
    setIsFormOpen(true);
  };

  const openEditDrawer = (p: Product) => {
    setOpenMenuId(null);
    setInspectProduct(null);
    setFormError(null);
    setFormDirty(false);
    setEditingProduct(p);
    setNameAr(p.nameAr);
    setNameEn(p.nameEn);
    setSku(p.sku);
    setBarcode(p.barcode || "");
    setCategoryId(p.categoryId);
    setUnitId(p.unitId);
    setCostPrice(p.costPrice);
    setSellingPrice(p.sellingPrice);
    setTaxRate(
      p.taxRate !== undefined && p.taxRate !== null && !Number.isNaN(Number(p.taxRate))
        ? Number(p.taxRate)
        : organization.defaultVatRate ?? 14
    );
    setMinStockLevel(p.minStockLevel);
    setImageUrl(p.imageUrl || "");
    setWarehouseStockForm({ ...(p.warehouseStock || {}) });
    setIsFormOpen(true);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setFormError(isAr ? "حجم الصورة يتجاوز 3 ميجابايت." : "Image exceeds 3MB limit.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImageUrl(reader.result as string);
      setFormDirty(true);
    };
    reader.readAsDataURL(file);
  };

  const editingProductHasMovements = useMemo(
    () => Boolean(editingProduct && stockMovements.some((m) => m.productId === editingProduct.id)),
    [editingProduct, stockMovements]
  );

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!nameAr.trim() || !sku.trim()) {
      setFormError(isAr ? "يرجى إدخال اسم الصنف وكود SKU." : "Please provide product name and SKU.");
      return;
    }
    setIsSubmitting(true);
    try {
      if (editingProduct) {
        await updateProduct(editingProduct.id, {
          nameAr: nameAr.trim(),
          nameEn: nameEn.trim() || nameAr.trim(),
          sku: sku.trim(),
          barcode: barcode.trim(),
          categoryId: categoryId || categories[0]?.id || "",
          unitId: unitId || units[0]?.id || "",
          costPrice,
          sellingPrice,
          taxRate,
          minStockLevel,
          imageUrl: imageUrl || undefined,
          ...(editingProductHasMovements ? {} : { warehouseStock: warehouseStockForm }),
        });
      } else {
        await addProduct({
          organizationId: organization.id,
          sku: sku.trim(),
          barcode: barcode.trim() || "622" + Date.now().toString().slice(-10),
          nameAr: nameAr.trim(),
          nameEn: nameEn.trim() || nameAr.trim(),
          categoryId: categoryId || categories[0]?.id || "",
          unitId: unitId || units[0]?.id || "",
          costPrice,
          sellingPrice,
          taxRate,
          minStockLevel,
          status: "active",
          warehouseStock: warehouseStockForm,
          imageUrl: imageUrl || undefined,
        });
      }
      setIsFormOpen(false);
      setFormDirty(false);
      setEditingProduct(null);
    } catch (err: any) {
      const msg = err?.message || (isAr ? "تعذر حفظ بيانات الصنف" : "Failed to save product");
      setFormError(msg);
      showToast(msg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSubmitting(true);
    try {
      await deleteProduct(deleteTarget.id);
      setDeleteTarget(null);
      if (inspectProduct?.id === deleteTarget.id) setInspectProduct(null);
    } catch (err: any) {
      showToast(err?.message || (isAr ? "فشل حذف الصنف" : "Failed to delete product"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Essential 5-column table + optional hidden columns in Column Picker
  const columns = useMemo<DataTableColumn<EnrichedProduct>[]>(
    () => [
      {
        id: "product",
        header: isAr ? "الصنف" : "Product",
        sortable: true,
        sortValue: (p) => (isAr ? p.nameAr : p.nameEn),
        minWidth: 230,
        hideable: false,
        cell: (p) => {
          const cat = categories.find((c) => c.id === p.categoryId);
          return (
            <div className="flex items-center gap-3 min-w-0">
              {p.imageUrl ? (
                <img
                  src={p.imageUrl}
                  alt={p.nameAr}
                  className="w-8 h-8 rounded-[var(--radius-md)] object-cover border border-[var(--border)] shrink-0"
                />
              ) : (
                <span className="w-8 h-8 rounded-[var(--radius-pill)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                  {getInitials(isAr ? p.nameAr : p.nameEn)}
                </span>
              )}
              <div className="min-w-0 leading-tight">
                <button
                  type="button"
                  onClick={() => setInspectProduct(p)}
                  className="font-medium text-[var(--text-primary)] hover:text-[var(--brand)] truncate max-w-[240px] block text-start cursor-pointer transition-colors"
                >
                  {isAr ? p.nameAr : p.nameEn}
                </button>
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] mt-0.5">
                  <CopyableCode value={p.sku} isAr={isAr} className="text-[11px] text-[var(--text-secondary)]" />
                  {cat && <span>· {isAr ? cat.nameAr : cat.nameEn}</span>}
                </div>
              </div>
            </div>
          );
        },
        footer: (rows) => (
          <span>
            {isAr ? "الإجمالي" : "Total"} (<BdiCode>{formatNumber(rows.length)}</BdiCode>)
          </span>
        ),
      },
      {
        id: "priceAndMargin",
        header: isAr ? `السعر والهامش (${currLabel})` : `Price & Margin (${currLabel})`,
        numeric: true,
        sortable: true,
        sortValue: (p) => p.sellingPrice,
        width: 156,
        cell: (p) => (
          <div className="leading-tight text-end">
            <Amount value={p.sellingPrice} className="font-semibold text-[13px]" />
            <div className="flex items-center justify-end gap-1.5 text-[11px] mt-0.5">
              <span
                className={cn(
                  "font-medium",
                  p.marginPercent >= 20
                    ? "text-[var(--positive)]"
                    : p.marginPercent < 0
                    ? "text-[var(--negative)]"
                    : "text-[var(--text-secondary)]"
                )}
              >
                {isAr ? "هامش" : "Mgn"} <BdiCode>{p.marginPercent}%</BdiCode>
              </span>
              <span className="text-[var(--text-muted)]">·</span>
              <BdiCode className="text-[var(--text-muted)]">{formatNumber(p.costPrice, 0)}</BdiCode>
            </div>
          </div>
        ),
      },
      {
        id: "stockGauge",
        header: isAr ? "حالة المخزون" : "Stock Level",
        sortable: true,
        sortValue: (p) => p.totalStock,
        width: 155,
        cell: (p) => (
          <StockGauge
            current={p.totalStock}
            reorderPoint={p.minStockLevel}
            suppressRedText={counts.highNegativeRatio}
            tooltip={p.warehouseSummary}
          />
        ),
      },
      {
        id: "costValue",
        header: isAr ? `قيمة المخزون (${currLabel})` : `Stock Value (${currLabel})`,
        numeric: true,
        sortable: true,
        sortValue: (p) => p.costValue,
        width: 145,
        cell: (p) => <Amount value={p.costValue} className="font-medium" />,
        footer: (rows) => <Amount value={rows.reduce((s, r) => s + r.costValue, 0)} />,
      },
      {
        id: "barcode",
        header: isAr ? "الباركود" : "Barcode",
        width: 135,
        defaultHidden: true,
        cell: (p) => <CopyableCode value={p.barcode || "—"} isAr={isAr} className="text-[12px] text-[var(--text-secondary)]" />,
      },
      {
        id: "lastMove",
        header: isAr ? "آخر حركة" : "Last Move",
        align: "end",
        width: 112,
        defaultHidden: true,
        cell: (p) => (
          <span
            title={p.lastMoveDate ? formatDate(p.lastMoveDate, locale) : undefined}
            className="text-[12px] text-[var(--text-secondary)]"
          >
            {p.lastMoveDate ? formatRelativeDate(p.lastMoveDate, locale) : isAr ? "بلا حركة" : "None"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        align: "center",
        width: 88,
        resizable: false,
        hideable: false,
        cell: (p) => {
          const isOpen = openMenuId === p.id;
          return (
            <div className="relative inline-flex items-center justify-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-[150ms]">
              <Button
                variant="ghost"
                size="icon"
                title={isAr ? "تفاصيل الصنف" : "Inspect"}
                onClick={(e) => {
                  e.stopPropagation();
                  setInspectProduct(p);
                }}
              >
                <Eye size={16} weight="regular" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={isAr ? "المزيد" : "More actions"}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isOpen) {
                    setOpenMenuId(null);
                    setMenuPosition(null);
                    return;
                  }
                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  const menuWidth = 176;
                  const menuHeight = canManageInventory ? 124 : 44;
                  const openUp = rect.bottom + menuHeight + 12 > window.innerHeight;
                  const rawLeft = isAr ? rect.left : rect.right - menuWidth;
                  const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rawLeft));
                  setMenuPosition({
                    top: openUp ? rect.top - 4 : rect.bottom + 4,
                    left,
                    openUp,
                    product: p,
                  });
                  setOpenMenuId(p.id);
                }}
              >
                <DotsThree size={18} weight="bold" />
              </Button>
            </div>
          );
        },
      },
    ],
    [categories, currLabel, isAr, locale, counts.highNegativeRatio, openMenuId, canManageInventory]
  );

  // Recent stock movements for the inspected product drawer
  const inspectedMovements = useMemo(() => {
    if (!inspectProduct) return [];
    return stockMovements
      .filter((m) => m.productId === inspectProduct.id)
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
      .slice(0, 6);
  }, [inspectProduct, stockMovements]);

  if (isLoadingData) {
    return <TableSkeleton rows={7} columns={5} summaryCards={4} isAr={isAr} />;
  }

  const summaryMetrics: SummaryMetric[] = [
    {
      id: "total-items",
      label: isAr ? "إجمالي الأصناف" : "Total Items",
      value: counts.all,
      caption: isAr ? `${formatNumber(counts.healthy)} متوفر` : `${counts.healthy} healthy`,
      onClick: () => handleChangeView("all"),
    },
    {
      id: "cost-val",
      label: isAr ? "قيمة المخزون بالتكلفة" : "Cost Valuation",
      value: counts.totalCostValue,
      unitSuffix: currLabel,
      caption: isAr ? "وفق متوسط التكلفة" : "At unit cost",
    },
    {
      id: "retail-val",
      label: isAr ? "القيمة البيعية المتوقعة" : "Retail Valuation",
      value: counts.totalRetailValue,
      unitSuffix: currLabel,
      caption: isAr ? "بسعر البيع الحالي" : "At selling price",
    },
    {
      id: "needs-review",
      label: isAr ? "يحتاج مراجعة" : "Needs Review",
      value: counts.negative + counts.low,
      caption: isAr
        ? `${counts.negative} سالب · ${counts.low} تحت الحد`
        : `${counts.negative} negative · ${counts.low} low`,
      onClick: () => handleChangeView(counts.negative > 0 ? "negative" : "low"),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Quiet Page Header — ONE Primary Violet Action + Table/Grid Switcher */}
      <PageHeader
        title={isAr ? "المخزون والأصناف" : "Products & Inventory"}
        subtitle={
          isAr
            ? "متابعة مستويات التوفر وهوامش الربح وتوزيع المستودعات في نظرة واحدة"
            : "Monitor stock health, profit margins, and warehouse allocation"
        }
        actions={
          <>
            <div
              role="group"
              aria-label={isAr ? "طريقة العرض" : "View mode"}
              className="inline-flex items-center p-0.5 bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)]"
            >
              <button
                type="button"
                onClick={() => setDisplayMode("table")}
                title={isAr ? "عرض جدولي" : "Table view"}
                className={cn(
                  "h-7.5 w-8 inline-flex items-center justify-center rounded-[6px] cursor-pointer transition-colors duration-[150ms]",
                  displayMode === "table"
                    ? "bg-[var(--brand-subtle)] text-[var(--brand)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                <ListBullets size={16} weight={displayMode === "table" ? "duotone" : "regular"} />
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode("grid")}
                title={isAr ? "عرض بطاقات" : "Card grid view"}
                className={cn(
                  "h-7.5 w-8 inline-flex items-center justify-center rounded-[6px] cursor-pointer transition-colors duration-[150ms]",
                  displayMode === "grid"
                    ? "bg-[var(--brand-subtle)] text-[var(--brand)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                <SquaresFour size={16} weight={displayMode === "grid" ? "duotone" : "regular"} />
              </button>
            </div>

            {canManageInventory && (
              <Button variant="primary" onClick={openCreateDrawer}>
                {isAr ? "إضافة صنف جديد" : "Add Product"}
              </Button>
            )}
          </>
        }
      />

      {/* Summary Strip + Distribution Bar */}
      <div className="space-y-3">
        <SummaryStrip metrics={summaryMetrics} locale={locale} />
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] px-4 py-3">
          <DistributionBar
            activeId={activeView}
            segments={[
              {
                id: "all",
                label: isAr ? "متوفر بشكل آمن" : "Healthy",
                value: counts.healthy,
                count: counts.healthy,
                tone: "positive",
                onClick: () => handleChangeView("all"),
              },
              {
                id: "low",
                label: isAr ? "تحت حد الطلب" : "Low stock",
                value: counts.low,
                count: counts.low,
                tone: "warning",
                onClick: () => handleChangeView("low"),
              },
              {
                id: "negative",
                label: isAr ? "رصيد سالب" : "Negative",
                value: counts.negative,
                count: counts.negative,
                tone: "negative",
                onClick: () => handleChangeView("negative"),
              },
            ]}
          />
        </div>
      </div>

      {/* Single Calm Top Issue Banner for Negative Stock */}
      {counts.negative > 0 && activeView !== "negative" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] border-s-[3px] border-s-[var(--negative)] rounded-[var(--radius-md)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[13px] text-[var(--text-primary)]">
            <Warning size={17} weight="duotone" className="text-[var(--negative)] shrink-0" />
            <span>
              <strong className="font-semibold">
                {isAr ? "رصيد سالب — يحتاج مراجعة:" : "Negative stock — needs review:"}
              </strong>{" "}
              {isAr
                ? `${formatNumber(counts.negative)} صنف برصيد أقل من الصفر`
                : `${counts.negative} items below zero`}
            </span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => handleChangeView("negative")}>
            {isAr ? `مراجعة الأصناف السالبة (${counts.negative})` : `Review (${counts.negative})`}
          </Button>
        </div>
      )}

      {/* Smart Views + Compact Search & Category Bar */}
      <div className="space-y-3">
        <SmartViews<InventoryView>
          activeView={activeView}
          onChange={handleChangeView}
          views={[
            { value: "all", label: isAr ? "الكل" : "All", count: counts.all },
            { value: "low", label: isAr ? "تحت حد الطلب" : "Low Stock", count: counts.low },
            { value: "negative", label: isAr ? "رصيد سالب" : "Negative", count: counts.negative },
            {
              value: "stagnant",
              label: isAr ? "راكد (60 يوم)" : "Stagnant (60d)",
              count: counts.stagnant,
            },
            { value: "top_margin", label: isAr ? "الأعلى ربحية" : "Top Margin" },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <MagnifyingGlass
              size={16}
              weight="regular"
              className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? "بحث بالاسم أو كود SKU أو الباركود..." : "Search name, SKU, or barcode..."}
              className="ps-9"
            />
          </div>

          <Select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-48"
          >
            <option value="all">{isAr ? "كل التصنيفات" : "All Categories"}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {isAr ? c.nameAr : c.nameEn}
              </option>
            ))}
          </Select>

          {(searchQuery || categoryFilter !== "all" || activeView !== "all") && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchQuery("");
                setCategoryFilter("all");
                handleChangeView("all");
              }}
            >
              {isAr ? "إعادة ضبط" : "Reset"}
            </Button>
          )}
        </div>
      </div>

      {/* Table View vs Card/Grid View */}
      {displayMode === "table" ? (
        <DataTable
          data={visibleProducts}
          columns={columns}
          getRowId={(p) => p.id}
          isAr={isAr}
          columnPicker
          defaultPageSize={25}
          onRowDoubleClick={(p) => setInspectProduct(p)}
          emptyMessage={isAr ? "لا توجد أصناف مطابقة لهذا العرض" : "No items match this view"}
          emptyActionLabel={canManageInventory ? (isAr ? "إضافة صنف جديد" : "Add Product") : undefined}
          onEmptyAction={canManageInventory ? openCreateDrawer : undefined}
        />
      ) : visibleProducts.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)]">
          <EmptyState
            message={isAr ? "لا توجد أصناف مطابقة لهذا العرض" : "No items match this view"}
            actionLabel={canManageInventory ? (isAr ? "إضافة صنف جديد" : "Add Product") : undefined}
            onAction={canManageInventory ? openCreateDrawer : undefined}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {visibleProducts.map((p) => {
            const cat = categories.find((c) => c.id === p.categoryId);
            return (
              <div
                key={p.id}
                onClick={() => setInspectProduct(p)}
                className="bg-[var(--bg-surface)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-[var(--radius-md)] p-4 flex flex-col justify-between gap-3.5 cursor-pointer transition-colors duration-[150ms]"
              >
                <div className="flex items-start gap-3">
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt={p.nameAr}
                      className="w-10 h-10 rounded-[var(--radius-md)] object-cover border border-[var(--border)] shrink-0"
                    />
                  ) : (
                    <span className="w-10 h-10 rounded-[var(--radius-pill)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[12px] font-semibold inline-flex items-center justify-center shrink-0">
                      {getInitials(isAr ? p.nameAr : p.nameEn)}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                      {isAr ? p.nameAr : p.nameEn}
                    </h3>
                    <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] mt-0.5">
                      <CopyableCode value={p.sku} isAr={isAr} className="text-[var(--text-secondary)]" />
                      {cat && <span className="truncate">· {isAr ? cat.nameAr : cat.nameEn}</span>}
                    </div>
                  </div>
                </div>

                <StockGauge
                  current={p.totalStock}
                  reorderPoint={p.minStockLevel}
                  suppressRedText={counts.highNegativeRatio}
                  tooltip={p.warehouseSummary}
                />

                <div className="pt-2.5 border-t border-[var(--border)] flex items-baseline justify-between gap-2">
                  <div>
                    <Amount
                      value={p.sellingPrice}
                      currency={organization.currency}
                      locale={locale}
                      showCurrency
                      className="text-[14px] font-semibold"
                    />
                  </div>
                  <Badge
                    tone={
                      p.marginPercent >= 20 ? "success" : p.marginPercent < 0 ? "danger" : "neutral"
                    }
                  >
                    {isAr ? "هامش" : "Margin"} <BdiCode>{p.marginPercent}%</BdiCode>
                  </Badge>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Progressive-Disclosure Product Detail Drawer */}
      <DetailDrawer
        isOpen={Boolean(inspectProduct)}
        onClose={() => setInspectProduct(null)}
        title={inspectProduct ? (isAr ? inspectProduct.nameAr : inspectProduct.nameEn) : ""}
        code={inspectProduct?.sku}
        status={
          inspectProduct && (
            <>
              <Badge
                tone={
                  inspectProduct.isNegative
                    ? "danger"
                    : inspectProduct.isLow
                    ? "warning"
                    : "success"
                }
                dot
              >
                {inspectProduct.isNegative
                  ? isAr ? "رصيد سالب" : "Negative"
                  : inspectProduct.isLow
                  ? isAr ? "تحت حد الطلب" : "Low stock"
                  : isAr ? "متوفر" : "In stock"}
              </Badge>
              <CopyableCode value={inspectProduct.sku} isAr={isAr} className="text-[12px] text-[var(--brand)] font-semibold" />
              {inspectProduct.barcode && (
                <CopyableCode value={inspectProduct.barcode} isAr={isAr} className="text-[11.5px] text-[var(--text-muted)]" />
              )}
            </>
          )
        }
        actions={
          inspectProduct && (
            <div className="flex items-center justify-between gap-2">
              <Link href={`/inventory/kardex?productId=${inspectProduct.id}`}>
                <Button variant="secondary">{isAr ? "فتح كارت الصنف" : "Open Kardex"}</Button>
              </Link>
              <div className="flex items-center gap-2">
                {canManageInventory && (
                  <Button variant="primary" onClick={() => openEditDrawer(inspectProduct)}>
                    {isAr ? "تعديل الصنف" : "Edit Product"}
                  </Button>
                )}
              </div>
            </div>
          )
        }
      >
        {inspectProduct && (
          <div className="space-y-5">
            {/* Key Numbers */}
            <div className="grid grid-cols-3 gap-3 p-4 rounded-[var(--radius-md)] bg-[var(--bg-app)] border border-[var(--border)]">
              <div>
                <div className="text-[11.5px] text-[var(--text-secondary)]">
                  {isAr ? "سعر البيع" : "Sell Price"}
                </div>
                <Amount value={inspectProduct.sellingPrice} className="text-[16px] font-semibold mt-0.5" />
                <div className="text-[11px] text-[var(--positive)] mt-0.5">
                  {isAr ? "هامش" : "Margin"} <BdiCode>{inspectProduct.marginPercent}%</BdiCode>
                </div>
              </div>
              <div>
                <div className="text-[11.5px] text-[var(--text-secondary)]">
                  {isAr ? "التكلفة" : "Unit Cost"}
                </div>
                <Amount value={inspectProduct.costPrice} className="text-[16px] font-semibold mt-0.5" />
              </div>
              <div>
                <div className="text-[11.5px] text-[var(--text-secondary)]">
                  {isAr ? "قيمة المخزون" : "Stock Value"}
                </div>
                <Amount value={inspectProduct.costValue} className="text-[16px] font-semibold mt-0.5" />
              </div>
            </div>

            {/* Warehouse Distribution Breakdown */}
            <div className="space-y-2">
              <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
                {isAr ? "توزيع الكميات على المستودعات" : "Warehouse Breakdown"}
              </h3>
              <div className="border border-[var(--border)] rounded-[var(--radius-md)] divide-y divide-[var(--border)]">
                {warehouses.map((wh) => {
                  const qty = inspectProduct.warehouseStock?.[wh.id] || 0;
                  return (
                    <div key={wh.id} className="px-3.5 py-2.5 flex items-center justify-between text-[13px]">
                      <span className="text-[var(--text-primary)]">
                        {isAr ? wh.nameAr : wh.nameEn}{" "}
                        <BdiCode className="text-[11px] text-[var(--text-muted)]">({wh.code})</BdiCode>
                      </span>
                      <Qty value={qty} className="font-semibold" />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Recent Stock Movements Timeline */}
            <div className="space-y-2">
              <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
                {isAr ? "آخر الحركات المخزنية" : "Recent Stock Movements"}
              </h3>
              {inspectedMovements.length === 0 ? (
                <p className="text-[12.5px] text-[var(--text-secondary)] py-3">
                  {isAr ? "لا توجد حركات مسجلة لهذا الصنف بعد." : "No movements logged for this item yet."}
                </p>
              ) : (
                <div className="border border-[var(--border)] rounded-[var(--radius-md)] divide-y divide-[var(--border)]">
                  {inspectedMovements.map((mv) => {
                    const isOutgoing =
                      mv.movementType === "sales_issue" ||
                      mv.movementType === "purchase_return" ||
                      mv.movementType === "transfer_out";
                    const signedQty =
                      mv.movementType === "adjustment"
                        ? mv.quantity
                        : isOutgoing
                        ? -Math.abs(mv.quantity)
                        : Math.abs(mv.quantity);
                    const typeLabel: Record<string, string> = isAr
                      ? {
                          opening_balance: "رصيد افتتاحي",
                          sales_issue: "صرف مبيعات",
                          purchase_receipt: "استلام مشتريات",
                          sales_return: "مرتجع مبيعات",
                          purchase_return: "مرتجع مشتريات",
                          transfer_in: "تحويل وارد",
                          transfer_out: "تحويل صادر",
                          adjustment: "تسوية جردية",
                        }
                      : {
                          opening_balance: "Opening Balance",
                          sales_issue: "Sales Issue",
                          purchase_receipt: "Purchase Receipt",
                          sales_return: "Sales Return",
                          purchase_return: "Purchase Return",
                          transfer_in: "Transfer In",
                          transfer_out: "Transfer Out",
                          adjustment: "Adjustment",
                        };
                    return (
                      <div key={mv.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12.5px]">
                        <div className="min-w-0">
                          <div className="text-[var(--text-primary)] truncate">
                            {mv.notes || typeLabel[mv.movementType] || mv.referenceNumber}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {formatRelativeDate(mv.date, locale)} · <BdiCode>{formatDate(mv.date, locale)}</BdiCode>
                          </div>
                        </div>
                        <Qty value={signedQty} signed className="font-semibold shrink-0" />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </DetailDrawer>

      {/* Create / Edit Product Slide-in Drawer */}
      <Drawer
        isOpen={isFormOpen}
        onClose={() => !isSubmitting && setIsFormOpen(false)}
        title={
          editingProduct
            ? isAr ? `تعديل الصنف (${editingProduct.sku})` : `Edit Product (${editingProduct.sku})`
            : isAr ? "إضافة صنف جديد" : "New Product"
        }
        unsaved={formDirty}
        unsavedLabel={isAr ? "تغييرات غير محفوظة" : "Unsaved changes"}
        widthClass="max-w-2xl"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={isSubmitting} onClick={() => setIsFormOpen(false)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button variant="primary" type="submit" form="inventory-product-drawer-form" loading={isSubmitting}>
              {editingProduct ? (isAr ? "حفظ التعديلات" : "Save Changes") : isAr ? "حفظ الصنف" : "Create Product"}
            </Button>
          </div>
        }
      >
        <form id="inventory-product-drawer-form" onSubmit={handleSaveProduct} className="space-y-5">
          <FieldError message={formError} />

          {/* Optional Image Upload */}
          <div className="flex items-center gap-4 pb-4 border-b border-[var(--border)]">
            <div className="w-14 h-14 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] border border-[var(--border)] flex items-center justify-center overflow-hidden shrink-0">
              {imageUrl ? (
                <img src={imageUrl} alt="Product" className="w-full h-full object-cover" />
              ) : (
                <ImageIcon size={20} weight="regular" className="text-[var(--text-muted)]" />
              )}
            </div>
            <div className="space-y-1.5">
              <div className="text-[12px] font-medium text-[var(--text-secondary)]">
                {isAr ? "صورة الصنف (اختياري)" : "Product image (optional)"}
              </div>
              <div className="flex items-center gap-2">
                <label className="h-7.5 px-3 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                  <UploadSimple size={14} weight="regular" />
                  <span>{isAr ? "اختيار صورة" : "Upload"}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                </label>
                {imageUrl && (
                  <Button variant="ghost" size="sm" onClick={() => { setImageUrl(""); setFormDirty(true); }}>
                    <X size={13} weight="bold" />
                    <span>{isAr ? "إزالة" : "Remove"}</span>
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel required>{isAr ? "اسم الصنف بالعربية" : "Name (Arabic)"}</FieldLabel>
              <Input
                required
                value={nameAr}
                onChange={(e) => { setNameAr(e.target.value); setFormDirty(true); }}
              />
            </div>
            <div>
              <FieldLabel>{isAr ? "اسم الصنف بالإنجليزية" : "Name (English)"}</FieldLabel>
              <Input
                value={nameEn}
                onChange={(e) => { setNameEn(e.target.value); setFormDirty(true); }}
              />
            </div>
            <div>
              <FieldLabel required>{isAr ? "كود الصنف (SKU)" : "SKU"}</FieldLabel>
              <Input
                required
                numeric
                value={sku}
                onChange={(e) => { setSku(e.target.value); setFormDirty(true); }}
              />
            </div>
            <div>
              <FieldLabel>{isAr ? "الباركود" : "Barcode"}</FieldLabel>
              <Input
                numeric
                value={barcode}
                onChange={(e) => { setBarcode(e.target.value); setFormDirty(true); }}
              />
            </div>
            <div>
              <FieldLabel>{isAr ? "التصنيف" : "Category"}</FieldLabel>
              <Select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setFormDirty(true); }}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{isAr ? c.nameAr : c.nameEn}</option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel>{isAr ? "وحدة القياس" : "Unit"}</FieldLabel>
              <Select value={unitId} onChange={(e) => { setUnitId(e.target.value); setFormDirty(true); }}>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>{isAr ? u.nameAr : u.nameEn}</option>
                ))}
              </Select>
            </div>
          </div>

          {/* Pricing & Reorder */}
          <div className="pt-4 border-t border-[var(--border)] grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <FieldLabel required>{isAr ? `التكلفة (${currLabel})` : "Cost"}</FieldLabel>
              <Input
                type="number"
                numeric
                step="any"
                min="0"
                required
                value={costPrice}
                onChange={(e) => { setCostPrice(parseFloat(e.target.value) || 0); setFormDirty(true); }}
              />
            </div>
            <div>
              <FieldLabel required>{isAr ? `سعر البيع (${currLabel})` : "Selling Price"}</FieldLabel>
              <Input
                type="number"
                numeric
                step="any"
                min="0"
                required
                value={sellingPrice}
                onChange={(e) => { setSellingPrice(parseFloat(e.target.value) || 0); setFormDirty(true); }}
              />
            </div>
            <div>
              <FieldLabel>{isAr ? "الضريبة %" : "VAT %"}</FieldLabel>
              <Input
                type="number"
                numeric
                step="any"
                min="0"
                value={taxRate}
                onChange={(e) => { setTaxRate(parseFloat(e.target.value) || 0); setFormDirty(true); }}
              />
            </div>
            <div>
              <FieldLabel>{isAr ? "حد إعادة الطلب" : "Reorder Point"}</FieldLabel>
              <Input
                type="number"
                numeric
                min="0"
                value={minStockLevel}
                onChange={(e) => { setMinStockLevel(parseInt(e.target.value, 10) || 0); setFormDirty(true); }}
              />
            </div>
          </div>

          {/* Warehouse Stock Allocation */}
          {warehouses.length > 0 && (
            <div className="pt-4 border-t border-[var(--border)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  {isAr ? "أرصدة المستودعات" : "Warehouse Quantities"}
                </div>
                {editingProductHasMovements && (
                  <Link
                    href="/inventory/adjustments"
                    className="text-[12px] font-semibold text-[var(--brand)] hover:underline"
                  >
                    {isAr ? "تسوية المخزون ←" : "Stock Adjustment →"}
                  </Link>
                )}
              </div>
              {editingProductHasMovements && (
                <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2 text-[12px] text-[var(--text-secondary)]">
                  {isAr
                    ? "هذا الصنف لديه حركات مخزنية مسجلة؛ لا يمكن تعديل الكمية مباشرة من هنا. لتصحيح الرصيد استخدم شاشة تسوية المخزون."
                    : "This product already has stock movements. Quantity is read-only here; use Stock Adjustments to change inventory."}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {warehouses.map((w) => (
                  <div key={w.id}>
                    <FieldLabel>{isAr ? w.nameAr : w.nameEn}</FieldLabel>
                    <Input
                      type="number"
                      numeric
                      readOnly={editingProductHasMovements}
                      disabled={editingProductHasMovements}
                      value={warehouseStockForm[w.id] ?? 0}
                      onChange={(e) => {
                        if (editingProductHasMovements) return;
                        setWarehouseStockForm((prev) => ({
                          ...prev,
                          [w.id]: parseFloat(e.target.value) || 0,
                        }));
                        setFormDirty(true);
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      </Drawer>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={isSubmitting}
        danger
        title={isAr ? "تأكيد حذف الصنف" : "Confirm Product Deletion"}
        summaryRows={
          deleteTarget
            ? [
                { label: isAr ? "الصنف" : "Product", value: isAr ? deleteTarget.nameAr : deleteTarget.nameEn },
                { label: "SKU", value: <BdiCode>{deleteTarget.sku}</BdiCode> },
              ]
            : undefined
        }
        warningNote={
          isAr
            ? "سيتم حذف الصنف نهائياً من دليل المنتجات."
            : "This action permanently removes the product from your catalog."
        }
        confirmLabel={isAr ? "حذف نهائي" : "Delete"}
        cancelLabel={isAr ? "إلغاء" : "Cancel"}
      />

      {typeof document !== "undefined" &&
        openMenuId &&
        menuPosition &&
        createPortal(
          <div
            ref={menuContainerRef}
            style={{
              position: "fixed",
              top: menuPosition.top,
              left: menuPosition.left,
              transform: menuPosition.openUp ? "translateY(-100%)" : undefined,
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-44 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-md)] shadow-[var(--shadow-pop)] py-1 z-[70] text-start"
          >
            <Link
              href={`/inventory/kardex?productId=${menuPosition.product.id}`}
              onClick={() => setOpenMenuId(null)}
              className="w-full px-3 py-1.5 flex items-center gap-2 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <FileXls size={15} weight="regular" className="text-[var(--text-secondary)]" />
              <span>{isAr ? "كارت الصنف (Kardex)" : "Stock Kardex"}</span>
            </Link>
            {canManageInventory && (
              <>
                <button
                  type="button"
                  onClick={() => openEditDrawer(menuPosition.product)}
                  className="w-full px-3 py-1.5 flex items-center gap-2 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
                >
                  <PencilSimple size={15} weight="regular" className="text-[var(--text-secondary)]" />
                  <span>{isAr ? "تعديل الصنف" : "Edit Product"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = menuPosition.product;
                    setOpenMenuId(null);
                    setDeleteTarget(target);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2 text-[12.5px] text-[var(--negative)] hover:bg-[var(--negative-subtle)] cursor-pointer border-t border-[var(--border)] transition-colors"
                >
                  <Trash size={15} weight="regular" />
                  <span>{isAr ? "حذف" : "Delete"}</span>
                </button>
              </>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
