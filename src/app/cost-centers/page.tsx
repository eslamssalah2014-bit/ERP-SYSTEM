"use client";

import React, { useState } from "react";
import { useERP } from "@/context/erp-context";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { EmptyState } from "@/components/ui/primitives";
import { CostCenter, CostCenterType } from "@/types/erp";
import {
  Stack as Layers,
  Plus,
  MagnifyingGlass as Search,
  PencilSimple as Edit,
  Trash as Trash2,
  Warning as AlertTriangle,
  CheckCircle as CheckCircle2,
  CircleNotch as Loader2,
  WarningCircle as AlertCircle,
} from "@phosphor-icons/react";

export default function CostCentersPage() {
  const { costCenters, addCostCenter, updateCostCenter, deleteCostCenter, organization, locale, showToast, isLoadingData } = useERP();
  const isAr = locale === "ar";

  // Add Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [parentId, setParentId] = useState("");
  const [costCenterType, setCostCenterType] = useState<CostCenterType>("expense");

  // Edit / Delete Modal State
  const [editCostCenter, setEditCostCenter] = useState<CostCenter | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Edit Form State
  const [editCode, setEditCode] = useState("");
  const [editNameAr, setEditNameAr] = useState("");
  const [editNameEn, setEditNameEn] = useState("");
  const [editParentId, setEditParentId] = useState("");
  const [editCostCenterType, setEditCostCenterType] = useState<CostCenterType>("expense");

  // Helper to prevent circular hierarchy
  const getCostCenterDescendantIds = (centerId: string, all: CostCenter[]): Set<string> => {
    const descendants = new Set<string>();
    const collect = (id: string) => {
      all.filter(c => c.parentId === id).forEach(child => {
        descendants.add(child.id);
        collect(child.id);
      });
    };
    collect(centerId);
    return descendants;
  };

  const handleCreateCostCenter = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!code || !nameAr) {
      setFormError(isAr ? "يرجى كتابة كود واسم مركز التكلفة" : "Please enter cost center code and name");
      return;
    }

    const parent = parentId ? costCenters.find(c => c.id === parentId) : null;
    const computedLevel = parent ? (Number(parent.level) || 1) + 1 : 1;

    setIsSubmitting(true);
    try {
      await addCostCenter({
        organizationId: organization.id,
        code,
        nameAr,
        nameEn: nameEn || nameAr,
        parentId: parentId || undefined,
        level: computedLevel,
        isActive: true,
        costCenterType: costCenterType,
        type: costCenterType
      });

      setIsAddModalOpen(false);
      setCode("");
      setNameAr("");
      setNameEn("");
      setParentId("");
      setCostCenterType("expense");
    } catch (err: any) {
      console.error("Failed to add cost center:", err);
      const errMsg = err?.message || (isAr ? "فشل حفظ مركز التكلفة" : "Failed to add cost center");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenEdit = (cc: CostCenter) => {
    setFormError(null);
    setEditCostCenter(cc);
    setEditCode(cc.code);
    setEditNameAr(cc.nameAr);
    setEditNameEn(cc.nameEn);
    setEditParentId(cc.parentId || "");
    setEditCostCenterType(cc.costCenterType || cc.type || "expense");
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCostCenter) return;
    setFormError(null);

    // Prevent circular reference
    if (editParentId) {
      if (editParentId === editCostCenter.id) {
        setFormError(isAr ? "لا يمكن اختيار المركز كأب لنفسه" : "A cost center cannot be its own parent");
        return;
      }
      const descendants = getCostCenterDescendantIds(editCostCenter.id, costCenters);
      if (descendants.has(editParentId)) {
        setFormError(isAr ? "لا يمكن اختيار أحد الفروع التابعة كأب (تجنب الدوائر المغلقة)" : "Cannot select a descendant cost center as parent (prevent circular reference)");
        return;
      }
    }

    const parent = editParentId ? costCenters.find(c => c.id === editParentId) : null;
    const computedLevel = parent ? (Number(parent.level) || 1) + 1 : 1;

    setIsSubmitting(true);

    try {
      await updateCostCenter(editCostCenter.id, {
        code: editCode,
        nameAr: editNameAr,
        nameEn: editNameEn || editNameAr,
        parentId: editParentId || undefined,
        level: computedLevel,
        costCenterType: editCostCenterType,
        type: editCostCenterType
      });

      setEditCostCenter(null);
    } catch (err: any) {
      console.error("Failed to update cost center:", err);
      const errMsg = err?.message || (isAr ? "فشل تعديل مركز التكلفة" : "Failed to update cost center");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetId) return;
    setIsSubmitting(true);
    try {
      await deleteCostCenter(deleteTargetId);
      setDeleteTargetId(null);
    } catch (err: any) {
      console.error("Failed to delete cost center:", err);
      showToast(err?.message || (isAr ? "فشل حذف مركز التكلفة" : "Failed to delete cost center"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter & Hierarchy State
  const [typeFilter, setTypeFilter] = useState<"all" | "main" | "sub" | CostCenterType>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Group into unlimited recursive hierarchical tree
  const hierarchicalCostCenters = React.useMemo(() => {
    interface HierarchicalNode {
      cc: CostCenter;
      parent?: CostCenter;
      childrenCount: number;
      depth: number;
    }

    const result: HierarchicalNode[] = [];
    const visited = new Set<string>();

    const roots = costCenters
      .filter(c => !c.parentId || !costCenters.some(p => p.id === c.parentId))
      .sort((a, b) => (a.code || "").localeCompare(b.code || "", undefined, { numeric: true }));

    const traverse = (cc: CostCenter, parent?: CostCenter, depth: number = 0) => {
      if (visited.has(cc.id)) return;
      visited.add(cc.id);

      const children = costCenters
        .filter(c => c.parentId === cc.id)
        .sort((a, b) => (a.code || "").localeCompare(b.code || "", undefined, { numeric: true }));

      result.push({
        cc,
        parent,
        childrenCount: children.length,
        depth
      });

      children.forEach(child => traverse(child, cc, depth + 1));
    };

    roots.forEach(root => traverse(root, undefined, 0));

    // Handle any orphaned cost centers
    costCenters
      .filter(c => !visited.has(c.id))
      .sort((a, b) => (a.code || "").localeCompare(b.code || "", undefined, { numeric: true }))
      .forEach(orphan => traverse(orphan, undefined, 0));

    return result;
  }, [costCenters]);

  const filteredCostCenters = React.useMemo(() => {
    return hierarchicalCostCenters.filter(({ cc }) => {
      const matchesSearch = 
        cc.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
        cc.nameAr.toLowerCase().includes(searchQuery.toLowerCase()) ||
        cc.nameEn?.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      const currentType = (cc.costCenterType || cc.type || "expense") as CostCenterType;
      if (typeFilter === "main") return !cc.parentId;
      if (typeFilter === "sub") return !!cc.parentId;
      if (typeFilter === "expense") return currentType === "expense";
      if (typeFilter === "revenue") return currentType === "revenue";
      if (typeFilter === "asset") return currentType === "asset";
      if (typeFilter === "liability") return currentType === "liability";
      return true;
    });
  }, [hierarchicalCostCenters, searchQuery, typeFilter]);

  if (isLoadingData) {
    return <TableSkeleton rows={5} columns={6} summaryCards={0} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <Layers className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "دليل وهيكل مراكز التكلفة" : "Cost Centers Directory & Hierarchy"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr ? "الهيكل الهرمي للشجرة (مراكز رئيسية وفرعية) لتوجيه المصروفات والإيرادات التحليلية" : "Hierarchical parent-child tree structure for multi-dimensional cost accounting"}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <a
            href="/cost-centers/report"
            className="flex items-center gap-2 px-3.5 py-2.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--positive)] text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--border-strong)] transition-all"
          >
            <Layers className="w-4 h-4" />
            <span>{isAr ? "تقرير حركة مراكز التكلفة التفصيلي" : "Movement Report"}</span>
          </a>

          <button
            onClick={() => {
              setCode("CC-" + (costCenters.length + 1).toString().padStart(2, "0"));
              setIsAddModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2.5 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? "إضافة مركز تكلفة جديد" : "Add Cost Center"}</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setTypeFilter("all")}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors ${typeFilter === "all" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
          >
            {isAr ? "كافة المراكز" : "All"} ({costCenters.length})
          </button>
          <button
            onClick={() => setTypeFilter("main")}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors ${typeFilter === "main" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
          >
            {isAr ? "مراكز رئيسية فقط (L1)" : "Main Centers (L1)"}
          </button>
          <button
            onClick={() => setTypeFilter("sub")}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors ${typeFilter === "sub" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
          >
            {isAr ? "مراكز فرعية فقط (L2)" : "Sub Centers (L2)"}
          </button>
          <button
            onClick={() => setTypeFilter("expense")}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors ${typeFilter === "expense" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
          >
            {isAr ? "مصروفات" : "Expenses"}
          </button>
          <button
            onClick={() => setTypeFilter("revenue")}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors ${typeFilter === "revenue" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
          >
            {isAr ? "إيرادات" : "Revenues"}
          </button>
          <button
            onClick={() => setTypeFilter("asset")}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors ${typeFilter === "asset" ? "bg-[var(--brand)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
          >
            {isAr ? "أصول" : "Assets"}
          </button>
          <button
            onClick={() => setTypeFilter("liability")}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors ${typeFilter === "liability" ? "bg-[var(--warning)] text-[var(--brand-on)]" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"}`}
          >
            {isAr ? "التزامات" : "Liabilities"}
          </button>
        </div>

        <div className="relative min-w-[240px]">
          <input
            type="text"
            placeholder={isAr ? "بحث بالكود أو الاسم..." : "Search code or name..."}
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>
      </div>

      {/* Cost Centers Hierarchical Table */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                <th className="p-3.5 rounded-r-lg font-mono">{isAr ? "كود المركز" : "Code"}</th>
                <th className="p-3.5">{isAr ? "اسم مركز التكلفة والتسلسل الهرمي" : "Cost Center Name & Hierarchy"}</th>
                <th className="p-3.5 text-center">{isAr ? "طبيعة المركز" : "Type"}</th>
                <th className="p-3.5 text-center">{isAr ? "التصنيف الهرمي" : "Level"}</th>
                <th className="p-3.5 text-center">{isAr ? "الحالة" : "Status"}</th>
                <th className="p-3.5 rounded-l-lg text-center">{isAr ? "الإجراءات" : "Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredCostCenters.map(({ cc, parent, childrenCount, depth }) => {
                const isChild = depth > 0;
                return (
                  <tr key={cc.id} className={`hover:bg-[var(--bg-subtle)] ${depth === 0 ? "bg-[var(--bg-subtle)]" : ""}`}>
                    <td className="p-3.5 font-mono font-bold text-[var(--positive)]">
                      {cc.code}
                    </td>
                    <td className="p-3.5">
                      <div
                        className="flex items-center gap-2"
                        style={{
                          paddingRight: isAr ? `${depth * 24}px` : "0px",
                          paddingLeft: !isAr ? `${depth * 24}px` : "0px"
                        }}
                      >
                        {depth > 0 ? (
                          <>
                            <span className="text-[var(--positive)]/70 font-mono text-sm">└──</span>
                            <span className="font-semibold text-[var(--text-primary)]">{isAr ? cc.nameAr : cc.nameEn}</span>
                            {parent && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-strong)]">
                                {isAr ? `تابع لـ: [${parent.code}] ${parent.nameAr}` : `Sub of: [${parent.code}] ${parent.nameEn}`}
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="font-bold text-[var(--text-primary)] text-sm">{isAr ? cc.nameAr : cc.nameEn}</span>
                            {childrenCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]">
                                {childrenCount} {isAr ? "مراكز فرعية" : "sub-centers"}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                    <td className="p-3.5 text-center">
                      {(() => {
                        const t = cc.costCenterType || cc.type || "expense";
                        if (t === "revenue") {
                          return (
                            <span className="px-2.5 py-1 bg-[var(--positive-subtle)] text-[var(--positive)] rounded-[var(--radius-sm)] font-bold border border-[var(--border-strong)] text-[10px]">
                              {isAr ? "إيراد" : "Revenue"}
                            </span>
                          );
                        } else if (t === "asset") {
                          return (
                            <span className="px-2.5 py-1 bg-[var(--brand-subtle)] text-[var(--brand)] rounded-[var(--radius-sm)] font-bold border border-[var(--border-strong)] text-[10px]">
                              {isAr ? "أصل" : "Asset"}
                            </span>
                          );
                        } else if (t === "liability") {
                          return (
                            <span className="px-2.5 py-1 bg-[var(--warning-subtle)] text-[var(--warning)] rounded-[var(--radius-sm)] font-bold border border-[var(--warning)] text-[10px]">
                              {isAr ? "التزامات" : "Liability"}
                            </span>
                          );
                        } else {
                          return (
                            <span className="px-2.5 py-1 bg-[var(--brand-subtle)] text-[var(--brand)] rounded-[var(--radius-sm)] font-bold border border-[var(--border-strong)] text-[10px]">
                              {isAr ? "مصروف" : "Expense"}
                            </span>
                          );
                        }
                      })()}
                    </td>
                    <td className="p-3.5 text-center">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                        depth === 0
                          ? "bg-[var(--positive-subtle)] text-[var(--positive)] border-[var(--border-strong)]"
                          : "bg-[var(--bg-subtle)] text-[var(--warning)] border-[var(--warning)]"
                      }`}>
                        {isAr ? `المستوى ${cc.level || depth + 1}` : `Level ${cc.level || depth + 1}`}
                      </span>
                    </td>
                    <td className="p-3.5 text-center">
                      <span className="px-2.5 py-1 bg-[var(--positive-subtle)] text-[var(--positive)] rounded-[var(--radius-sm)] font-bold border border-[var(--border-strong)] text-[10px]">
                        {isAr ? "نشط" : "Active"}
                      </span>
                    </td>
                    <td className="p-3.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => handleOpenEdit(cc)}
                          title={isAr ? "تعديل المركز" : "Edit"}
                          className="p-1.5 rounded-lg bg-[var(--positive-subtle)] hover:bg-[var(--brand-hover)] text-[var(--positive)] transition-all cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeleteTargetId(cc.id)}
                          title={isAr ? "حذف المركز" : "Delete"}
                          className="p-1.5 rounded-lg bg-[var(--negative-subtle)] hover:opacity-90 text-[var(--negative)] transition-all cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredCostCenters.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8">
                    <EmptyState
                      message={
                        searchQuery || typeFilter !== "all"
                          ? (isAr ? "لا توجد مراكز تكلفة مطابقة للبحث" : "No matching cost centers found")
                          : (isAr ? "لا توجد مراكز تكلفة مسجلة حتى الآن" : "No cost centers recorded yet")
                      }
                      detail={
                        isAr
                          ? "يمكنك إنشاء مراكز تكلفة رئيسية أو فرعية لتتبع المصروفات والإيرادات بدقة."
                          : "Create cost centers to allocate revenues and expenses."
                      }
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Cost Center Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmitting && setIsAddModalOpen(false)}
        title={isAr ? "إضافة مركز تكلفة جديد" : "Add Cost Center"}
      >
        <form onSubmit={handleCreateCostCenter} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "كود المركز *" : "Code *"}</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "طبيعة المركز *" : "Center Type *"}</label>
              <select
                value={costCenterType}
                onChange={(e) => setCostCenterType(e.target.value as CostCenterType)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              >
                <option value="expense">{isAr ? "مصروف (Expense)" : "Expense"}</option>
                <option value="revenue">{isAr ? "إيراد (Revenue)" : "Revenue"}</option>
                <option value="asset">{isAr ? "أصل (Asset)" : "Asset"}</option>
                <option value="liability">{isAr ? "التزامات (Liability)" : "Liability"}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "المركز الرئيسي (الأب - متاح لكافة المستويات)" : "Parent Center (All Levels Supported)"}</label>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
            >
              <option value="">{isAr ? "--- مركز رئيسي مستقل (المستوى 1) ---" : "--- Top-Level Root Center (L1) ---"}</option>
              {hierarchicalCostCenters.map(({ cc, depth }) => (
                <option key={cc.id} value={cc.id}>
                  {"\u00A0\u00A0".repeat(depth)}{depth > 0 ? "└── " : ""}[{cc.code}] {cc.nameAr} {cc.nameEn ? `(${cc.nameEn})` : ""} - (L{cc.level || depth + 1})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم مركز التكلفة (عربي) *" : "Name (AR) *"}</label>
            <input
              type="text"
              required
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم مركز التكلفة (إنجليزي)" : "Name (EN)"}</label>
            <input
              type="text"
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[var(--border)]">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsAddModalOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] disabled:opacity-50 cursor-pointer"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isAr ? "جاري الحفظ..." : "Saving..."}</span>
                </>
              ) : (
                <span>{isAr ? "حفظ المركز" : "Save Center"}</span>
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Cost Center Modal */}
      {editCostCenter && (
        <Modal
          isOpen={true}
          onClose={() => !isSubmitting && setEditCostCenter(null)}
          title={isAr ? `تعديل مركز تكلفة (${editCostCenter.nameAr})` : `Edit Cost Center (${editCostCenter.nameEn})`}
        >
          <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
            {formError && (
              <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{formError}</span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "كود المركز *" : "Code *"}</label>
                <input
                  type="text"
                  required
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "طبيعة المركز *" : "Center Type *"}</label>
                <select
                  value={editCostCenterType}
                  onChange={(e) => setEditCostCenterType(e.target.value as CostCenterType)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
                >
                  <option value="expense">{isAr ? "مصروف (Expense)" : "Expense"}</option>
                  <option value="revenue">{isAr ? "إيراد (Revenue)" : "Revenue"}</option>
                  <option value="asset">{isAr ? "أصل (Asset)" : "Asset"}</option>
                  <option value="liability">{isAr ? "التزامات (Liability)" : "Liability"}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "المركز الرئيسي (الأب - متاح لكافة المستويات مع منع الدوائر المغلقة)" : "Parent Center (Unlimited Nesting)"}</label>
              <select
                value={editParentId}
                onChange={(e) => setEditParentId(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
              >
                <option value="">{isAr ? "--- مركز رئيسي مستقل (المستوى 1) ---" : "--- Top Level Root (L1) ---"}</option>
                {(() => {
                  const forbiddenIds = editCostCenter ? getCostCenterDescendantIds(editCostCenter.id, costCenters) : new Set<string>();
                  return hierarchicalCostCenters
                    .filter(({ cc }) => cc.id !== editCostCenter?.id && !forbiddenIds.has(cc.id))
                    .map(({ cc, depth }) => (
                      <option key={cc.id} value={cc.id}>
                        {"\u00A0\u00A0".repeat(depth)}{depth > 0 ? "└── " : ""}[{cc.code}] {cc.nameAr} {cc.nameEn ? `(${cc.nameEn})` : ""} - (L{cc.level || depth + 1})
                      </option>
                    ));
                })()}
              </select>
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم مركز التكلفة (عربي) *" : "Name (AR) *"}</label>
              <input
                type="text"
                required
                value={editNameAr}
                onChange={(e) => setEditNameAr(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم مركز التكلفة (إنجليزي)" : "Name (EN)"}</label>
              <input
                type="text"
                value={editNameEn}
                onChange={(e) => setEditNameEn(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-[var(--border)]">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setEditCostCenter(null)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] disabled:opacity-50 cursor-pointer"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isAr ? "جاري الحفظ..." : "Saving..."}</span>
                  </>
                ) : (
                  <span>{isAr ? "حفظ التعديلات" : "Save Changes"}</span>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTargetId && (
        <Modal
          isOpen={true}
          onClose={() => !isSubmitting && setDeleteTargetId(null)}
          title={isAr ? "تأكيد حذف مركز التكلفة" : "Confirm Cost Center Deletion"}
          maxWidth="md"
        >
          <div className="space-y-4 text-xs">
            <div className="p-4 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-md)] flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[var(--negative)] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[var(--negative)] text-sm">{isAr ? "هل أنت متأكد من حذف مركز التكلفة؟" : "Are you sure you want to delete this cost center?"}</div>
                <div className="text-[var(--text-secondary)] text-[11px] mt-1">{isAr ? "سيتم حذف مركز التكلفة من قاعدة البيانات." : "This will remove the cost center from the database."}</div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
              <button
                disabled={isSubmitting}
                onClick={() => setDeleteTargetId(null)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] disabled:opacity-50 cursor-pointer"
              >
                {isAr ? "تراجع" : "Cancel"}
              </button>
              <button
                disabled={isSubmitting}
                onClick={handleConfirmDelete}
                className="flex items-center gap-2 px-5 py-2 bg-[var(--negative)] hover:opacity-90 text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isAr ? "جاري الحذف..." : "Deleting..."}</span>
                  </>
                ) : (
                  <span>{isAr ? "تأكيد الحذف النهائي" : "Confirm Delete"}</span>
                )}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
