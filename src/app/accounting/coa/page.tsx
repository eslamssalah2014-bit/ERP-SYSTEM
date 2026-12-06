"use client";

import React, { useState, useMemo } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { Account, AccountType } from "@/types/erp";
import { buildHierarchicalAccountTree } from "@/lib/accounting-engine";
import {
  BookOpen,
  Plus,
  MagnifyingGlass as Search,
  CircleNotch as Loader2,
  WarningCircle as AlertCircle,
  PencilSimple as Edit2,
  Trash as Trash2,
  TreeStructure as FolderTree,
  CaretRight as ChevronRight,
  CaretDown as ChevronDown,
  Stack as Layers,
  ShieldCheck,
  CheckCircle as CheckCircle2,
  ArrowsLeftRight as ArrowRightLeft,
  Sparkle as Sparkles,
} from "@phosphor-icons/react";

export default function ChartOfAccountsPage() {
  const { accounts, addAccount, updateAccount, deleteAccount, organization, currentUser, locale, hasPermission, showToast, isLoadingData } = useERP();
  const isAr = locale === "ar";
  const canManage = hasPermission(["super_admin", "tenant_admin", "accountant"]);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [selectedLevel, setSelectedLevel] = useState<string>("all");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form Fields
  const [code, setCode] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [type, setType] = useState<AccountType>("assets");
  const [parentId, setParentId] = useState<string>("");
  const [nature, setNature] = useState<"debit" | "credit">("debit");
  const [isActive, setIsActive] = useState(true);

  // Helper to prevent circular hierarchy
  const getAccountDescendantIds = (accId: string, all: Account[]): Set<string> => {
    const descendants = new Set<string>();
    const collect = (id: string) => {
      all.filter(a => a.parentId === id).forEach(child => {
        descendants.add(child.id);
        collect(child.id);
      });
    };
    collect(accId);
    return descendants;
  };

  // Expanded Tree State
  const [expandedNodes, setExpandedNodes] = useState<{ [id: string]: boolean }>({});

  const toggleNode = (id: string) => {
    setExpandedNodes(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleOpenAddModal = (presetParentId?: string) => {
    setFormError(null);
    if (presetParentId) {
      const parent = accounts.find(a => a.id === presetParentId);
      if (parent) {
        setParentId(parent.id);
        setType(parent.type);
        setNature(parent.nature);
        // Suggest child code
        const siblings = accounts.filter(a => a.parentId === parent.id);
        let nextSuffix = siblings.length + 1;
        let candidateCode = `${parent.code}${String(nextSuffix).padStart(parent.level === 3 ? 3 : 2, "0")}`;
        if (accounts.some(a => a.code === candidateCode)) {
          candidateCode = `${parent.code}${String(nextSuffix + 10).padStart(parent.level === 3 ? 3 : 2, "0")}`;
        }
        setCode(candidateCode);
      }
    } else {
      setParentId("");
      setType("assets");
      setNature("debit");
      setCode("");
    }
    setNameAr("");
    setNameEn("");
    setIsActive(true);
    setIsAddModalOpen(true);
  };

  const handleOpenEditModal = (acc: Account) => {
    setFormError(null);
    setEditingAccount(acc);
    setCode(acc.code);
    setNameAr(acc.nameAr);
    setNameEn(acc.nameEn);
    setType(acc.type);
    setParentId(acc.parentId || "");
    setNature(acc.nature);
    setIsActive(acc.isActive);
    setIsEditModalOpen(true);
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!code.trim() || !nameAr.trim()) {
      setFormError(isAr ? "يرجى كتابة رقم واسم الحساب" : "Please enter account code and name");
      return;
    }

    if (accounts.some(a => a.code === code.trim())) {
      setFormError(isAr ? `كود الحساب (${code.trim()}) مستخدم مسبقاً، يرجى كتابة كود فريد.` : "Account code already exists. Please choose a unique code.");
      return;
    }

    const parent = parentId ? accounts.find(a => a.id === parentId) : null;
    const computedLevel = parent ? parent.level + 1 : 1;

    setIsSubmitting(true);
    try {
      await addAccount({
        organizationId: organization.id,
        code: code.trim(),
        nameAr: nameAr.trim(),
        nameEn: nameEn.trim() || nameAr.trim(),
        type: parent ? parent.type : type,
        parentId: parentId || undefined,
        level: computedLevel,
        nature: parent ? parent.nature : nature,
        balance: 0,
        currency: organization.currency,
        isActive: true,
        isSystem: false,
      });

      setIsAddModalOpen(false);
      setCode("");
      setNameAr("");
      setNameEn("");
      showToast(isAr ? "تم إنشاء الحساب بنجاح" : "Account created successfully", "success");
    } catch (err: any) {
      console.error("Failed to add account:", err);
      const errMsg = err?.message || (isAr ? "فشل حفظ الحساب" : "Failed to add account");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setFormError(null);

    if (!code.trim() || !nameAr.trim()) {
      setFormError(isAr ? "يرجى كتابة رقم واسم الحساب" : "Please enter account code and name");
      return;
    }

    if (accounts.some(a => a.code === code.trim() && a.id !== editingAccount.id)) {
      setFormError(isAr ? `كود الحساب (${code.trim()}) مسجل لحساب آخر.` : "Account code already exists for another account.");
      return;
    }

    if (parentId) {
      if (parentId === editingAccount.id) {
        setFormError(isAr ? "لا يمكن اختيار الحساب كأب لنفسه" : "An account cannot be its own parent");
        return;
      }
      const descendants = getAccountDescendantIds(editingAccount.id, accounts);
      if (descendants.has(parentId)) {
        setFormError(isAr ? "لا يمكن اختيار أحد الحسابات التابعة كأب (تجنب الحلقات الدائرية المغلقة)" : "Cannot select a descendant account as parent (prevent circular reference)");
        return;
      }
    }

    const parent = parentId ? accounts.find(a => a.id === parentId) : null;
    const computedLevel = parent ? parent.level + 1 : 1;

    setIsSubmitting(true);
    try {
      await updateAccount(editingAccount.id, {
        code: code.trim(),
        nameAr: nameAr.trim(),
        nameEn: nameEn.trim() || nameAr.trim(),
        type: parent ? parent.type : type,
        parentId: parentId || undefined,
        level: computedLevel,
        nature,
        isActive,
      });

      setIsEditModalOpen(false);
      setEditingAccount(null);
      showToast(isAr ? "تم تحديث الحساب بنجاح" : "Account updated successfully", "success");
    } catch (err: any) {
      console.error("Failed to update account:", err);
      const errMsg = err?.message || (isAr ? "فشل تعديل الحساب" : "Failed to update account");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteAccount = async (acc: Account) => {
    const hasChildren = accounts.some(a => a.parentId === acc.id);
    if (hasChildren) {
      alert(isAr ? "لا يمكن حذف هذا الحساب لوجود حسابات فرعية تابعة له. يرجى نقلها أو حذفها أولاً." : "Cannot delete account with child subaccounts. Please move or delete subaccounts first.");
      return;
    }

    const confirmMsg = isAr
      ? `هل أنت متأكد من حذف الحساب (${acc.code} - ${acc.nameAr})؟`
      : `Are you sure you want to delete account (${acc.code} - ${acc.nameEn})?`;

    if (!confirm(confirmMsg)) return;

    try {
      await deleteAccount(acc.id);
      showToast(isAr ? "تم حذف الحساب بنجاح" : "Account deleted successfully", "success");
    } catch (err: any) {
      console.error("Failed to delete account:", err);
      showToast(err?.message || (isAr ? "فشل حذف الحساب" : "Failed to delete account"), "error");
    }
  };

  const filteredAccounts = useMemo(() => {
    const tree = buildHierarchicalAccountTree(accounts);
    return tree.filter(acc => {
      if (selectedType !== "all" && acc.type !== selectedType) return false;
      if (selectedLevel !== "all") {
        if (selectedLevel === "6") {
          if (acc.level < 6) return false;
        } else if (acc.level !== Number(selectedLevel)) {
          return false;
        }
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          acc.nameAr.toLowerCase().includes(q) ||
          acc.nameEn.toLowerCase().includes(q) ||
          acc.code.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [accounts, selectedType, selectedLevel, searchQuery]);

  const stats = useMemo(() => {
    const total = accounts.length;
    const lvl1 = accounts.filter(a => a.level === 1).length;
    const lvl4 = accounts.filter(a => a.level === 4).length;
    const active = accounts.filter(a => a.isActive).length;
    return { total, lvl1, lvl4, active };
  }, [accounts]);

  const getAccountTypeBadge = (t: AccountType) => {
    switch (t) {
      case "assets": return <span className="px-2 py-0.5 bg-[var(--positive-subtle)] text-[var(--positive)] rounded-lg text-[10px] font-bold border border-[var(--border-strong)]">{isAr ? "1- أصول (Assets)" : "Assets"}</span>;
      case "liabilities": return <span className="px-2 py-0.5 bg-[var(--negative-subtle)] text-[var(--negative)] rounded-lg text-[10px] font-bold border border-[var(--negative)]">{isAr ? "2- خصوم (Liabilities)" : "Liabilities"}</span>;
      case "equity": return <span className="px-2 py-0.5 bg-[var(--brand-subtle)] text-[var(--brand)] rounded-lg text-[10px] font-bold border border-[var(--border-strong)]">{isAr ? "3- ملكية (Equity)" : "Equity"}</span>;
      case "revenue": return <span className="px-2 py-0.5 bg-[var(--brand-subtle)] text-[var(--brand)] rounded-lg text-[10px] font-bold border border-[var(--border-strong)]">{isAr ? "4- إيرادات (Revenue)" : "Revenue"}</span>;
      case "expense": return <span className="px-2 py-0.5 bg-[var(--warning-subtle)] text-[var(--warning)] rounded-lg text-[10px] font-bold border border-[var(--warning)]">{isAr ? "5- مصروفات (Expenses)" : "Expenses"}</span>;
    }
  };

  const getLevelBadge = (lvl: number) => {
    switch (lvl) {
      case 1: return <span className="px-1.5 py-0.5 bg-[var(--brand-subtle)] text-[var(--brand)] font-mono font-bold rounded text-[10px]">L1 رئيسي</span>;
      case 2: return <span className="px-1.5 py-0.5 bg-[var(--brand-subtle)] text-[var(--brand)] font-mono font-bold rounded text-[10px]">L2 عام</span>;
      case 3: return <span className="px-1.5 py-0.5 bg-[var(--positive-subtle)] text-[var(--positive)] font-mono font-bold rounded text-[10px]">L3 مساعد</span>;
      case 4: return <span className="px-1.5 py-0.5 bg-[var(--positive-subtle)] text-[var(--positive)] font-mono font-bold rounded text-[10px]">L4 فرعي</span>;
      default: return <span className="px-1.5 py-0.5 bg-[var(--brand-subtle)] text-[var(--brand)] font-mono font-bold rounded text-[10px]">L{lvl} تحليلي</span>;
    }
  };

  const orderedAccountsForSelect = useMemo(() => {
    return buildHierarchicalAccountTree(accounts);
  }, [accounts]);

  const editingDescendants = useMemo(() => {
    if (!editingAccount) return new Set<string>();
    return getAccountDescendantIds(editingAccount.id, accounts);
  }, [editingAccount, accounts]);

  if (isLoadingData) {
    return <TableSkeleton rows={8} columns={6} summaryCards={4} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <BookOpen className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "دليل شجرة الحسابات العامة (Chart of Accounts)" : "Standard Chart of Accounts"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr
              ? "دليل الحسابات الشجري الهرمي المعتمد وفق المعيار المحاسبي الدولي Report #6 بـ 4 مستويات وتحديث فوري"
              : "Standard 4-tier Chart of Accounts hierarchy compliant with international accounting principles"}
          </p>
        </div>

        {canManage && (
          <button
            onClick={() => handleOpenAddModal()}
            className="flex items-center gap-2 px-5 py-2.5 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? "إضافة حساب مالي جديد" : "Add New Account"}</span>
          </button>
        )}
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] flex items-center justify-between">
          <div>
            <span className="text-[var(--text-secondary)] block text-[11px] font-medium">{isAr ? "إجمالي الحسابات:" : "Total Accounts:"}</span>
            <span className="text-xl font-black font-mono text-[var(--text-primary)] mt-1 block">{stats.total}</span>
          </div>
          <FolderTree className="w-8 h-8 text-[var(--positive)]/30" />
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] flex items-center justify-between">
          <div>
            <span className="text-[var(--text-secondary)] block text-[11px] font-medium">{isAr ? "التصنيفات الرئيسية (L1):" : "Main Classes (L1):"}</span>
            <span className="text-xl font-black font-mono text-[var(--brand)] mt-1 block">{stats.lvl1}</span>
          </div>
          <Layers className="w-8 h-8 text-[var(--brand)]/30" />
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] flex items-center justify-between">
          <div>
            <span className="text-[var(--text-secondary)] block text-[11px] font-medium">{isAr ? "الحسابات التحليلية (L4):" : "Posting Accounts (L4):"}</span>
            <span className="text-xl font-black font-mono text-[var(--positive)] mt-1 block">{stats.lvl4}</span>
          </div>
          <Sparkles className="w-8 h-8 text-[var(--positive)]/30" />
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] flex items-center justify-between">
          <div>
            <span className="text-[var(--text-secondary)] block text-[11px] font-medium">{isAr ? "الحسابات النشطة:" : "Active Accounts:"}</span>
            <span className="text-xl font-black font-mono text-[var(--positive)] mt-1 block">{stats.active}</span>
          </div>
          <CheckCircle2 className="w-8 h-8 text-[var(--positive)]/30" />
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-3 bg-[var(--bg-surface)] p-4 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute right-3.5 top-3" />
          <input
            type="text"
            placeholder={isAr ? "بحث برقم أو اسم الحساب..." : "Search account code or name..."}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] pr-10 pl-4 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto text-xs font-semibold w-full md:w-auto">
          {[
            { id: "all", labelAr: "الكل", labelEn: "All" },
            { id: "assets", labelAr: "1- الأصول", labelEn: "Assets" },
            { id: "liabilities", labelAr: "2- الخصوم", labelEn: "Liabilities" },
            { id: "equity", labelAr: "3- الملكية", labelEn: "Equity" },
            { id: "revenue", labelAr: "4- الإيرادات", labelEn: "Revenue" },
            { id: "expense", labelAr: "5- المصروفات", labelEn: "Expenses" },
          ].map(btn => (
            <button
              key={btn.id}
              onClick={() => setSelectedType(btn.id)}
              className={"px-3 py-1.5 rounded-[var(--radius-sm)] transition-all cursor-pointer " + (
                selectedType === btn.id ? "bg-[var(--brand)] text-[var(--brand-on)]  font-bold" : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {isAr ? btn.labelAr : btn.labelEn}
            </button>
          ))}

          <div className="h-4 w-px bg-[var(--bg-subtle)] mx-1 hidden sm:block" />

          <select
            value={selectedLevel}
            onChange={(e) => setSelectedLevel(e.target.value)}
            className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
          >
            <option value="all">{isAr ? "كل المستويات" : "All Levels"}</option>
            <option value="1">{isAr ? "المستوى 1 (رئيسي)" : "Level 1 (Class)"}</option>
            <option value="2">{isAr ? "المستوى 2 (عام)" : "Level 2 (Group)"}</option>
            <option value="3">{isAr ? "المستوى 3 (مساعد)" : "Level 3 (General)"}</option>
            <option value="4">{isAr ? "المستوى 4 (فرعي)" : "Level 4 (Posting)"}</option>
            <option value="5">{isAr ? "المستوى 5 (تحليلي)" : "Level 5 (Sub)"}</option>
            <option value="6">{isAr ? "المستوى 6 فما فوق" : "Level 6+"}</option>
          </select>
        </div>
      </div>

      {/* Main Accounts Table */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                <th className="p-3.5 rounded-r-lg font-mono w-32">{isAr ? "كود الحساب" : "Account Code"}</th>
                <th className="p-3.5">{isAr ? "اسم الحساب الدفتري" : "Account Name"}</th>
                <th className="p-3.5">{isAr ? "التصنيف الرئيسي" : "Type"}</th>
                <th className="p-3.5 text-center">{isAr ? "طبيعة الحساب" : "Nature"}</th>
                <th className="p-3.5 text-center font-mono">{isAr ? "المستوى" : "Level"}</th>
                <th className="p-3.5 text-center font-mono">{isAr ? "الرصيد الدفتري" : "Balance"}</th>
                <th className="p-3.5 rounded-l-lg text-center">{isAr ? "الإجراءات والعمليات" : "Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-[var(--text-secondary)] font-bold">
                    {isAr ? "لا توجد حسابات مطابقة للبحث أو التصفية" : "No accounts match your filter"}
                  </td>
                </tr>
              ) : (
                filteredAccounts.map(acc => {
                  const hasChildren = accounts.some(child => child.parentId === acc.id);
                  const isIndented = acc.level > 1;

                  return (
                    <tr
                      key={acc.id}
                      className={"hover:bg-[var(--bg-subtle)] transition-colors " + (
                        acc.level === 1 ? "bg-[var(--bg-subtle)] font-bold text-[var(--text-primary)]" :
                        acc.level === 2 ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]" :
                        "text-[var(--text-primary)]"
                      )}
                    >
                      <td className="p-3.5 font-mono font-bold text-[var(--text-primary)] whitespace-nowrap">
                        <span className={"inline-block px-2 py-0.5 rounded-md border " + (
                          acc.level === 1 ? "bg-[var(--brand-subtle)] border-[var(--border-strong)] text-[var(--brand)]" :
                          acc.level === 2 ? "bg-[var(--brand-subtle)] border-[var(--border-strong)] text-[var(--brand)]" :
                          acc.level === 3 ? "bg-[var(--positive-subtle)] border-[var(--border-strong)] text-[var(--positive)]" :
                          "bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--text-primary)]"
                        )}>
                          {acc.code}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <div
                          className="flex items-center gap-1.5"
                          style={{
                            paddingRight: isAr ? ((acc.level - 1) * 22) + "px" : undefined,
                            paddingLeft: !isAr ? ((acc.level - 1) * 22) + "px" : undefined,
                          }}
                        >
                          {isIndented && (
                            <span className="text-[var(--text-secondary)] font-mono text-sm select-none">
                              {acc.level >= 4 ? "↳" : "├─"}
                            </span>
                          )}
                          <div className="flex flex-col">
                            <span className={"font-bold " + (acc.level === 1 ? "text-[var(--text-primary)] text-[13px]" : acc.level === 2 ? "text-[var(--text-primary)]" : "text-[var(--text-primary)]")}>
                              {acc.nameAr}
                            </span>
                            {acc.nameEn && acc.nameEn !== acc.nameAr && (
                              <span className="text-[10px] text-[var(--text-secondary)] font-sans">{acc.nameEn}</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5 whitespace-nowrap">{getAccountTypeBadge(acc.type)}</td>
                      <td className="p-3.5 text-center font-bold whitespace-nowrap">
                        <span className={acc.nature === "debit" ? "text-[var(--positive)] font-mono" : "text-[var(--brand)] font-mono"}>
                          {acc.nature === "debit" ? (isAr ? "مدين (Dr)" : "Debit") : (isAr ? "دائن (Cr)" : "Credit")}
                        </span>
                      </td>
                      <td className="p-3.5 text-center whitespace-nowrap">{getLevelBadge(acc.level)}</td>
                      <td className="p-3.5 text-center font-mono font-black text-[var(--text-primary)] whitespace-nowrap">
                        {formatCurrency(acc.balance, organization.currency, locale)}
                      </td>
                      <td className="p-3.5 text-center whitespace-nowrap">
                        {canManage && (
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => handleOpenAddModal(acc.id)}
                              title={isAr ? "إضافة حساب فرعي تحت هذا الحساب" : "Add subaccount"}
                              className="p-1.5 text-[var(--positive)] hover:text-[var(--text-primary)] hover:bg-[var(--brand-hover)] rounded-lg transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleOpenEditModal(acc)}
                              title={isAr ? "تعديل الحساب ونقله بالدليل" : "Edit or move account"}
                              className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-lg transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            {!acc.isSystem && (
                              <button
                                onClick={() => handleDeleteAccount(acc)}
                                title={isAr ? "حذف الحساب" : "Delete account"}
                                className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--negative)] hover:opacity-90 rounded-lg transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Account Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmitting && setIsAddModalOpen(false)}
        title={isAr ? "إضافة حساب مالي جديد إلى شجرة الحسابات" : "Add New Account to Chart of Accounts"}
        maxWidth="lg"
      >
        <form onSubmit={handleCreateAccount} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">
              {isAr ? "الحساب الرئيسي الأب (Parent Account)" : "Parent Account"}
            </label>
            <select
              value={parentId}
              onChange={(e) => {
                const pId = e.target.value;
                setParentId(pId);
                if (pId) {
                  const p = accounts.find(a => a.id === pId);
                  if (p) {
                    setType(p.type);
                    setNature(p.nature);
                    // auto generate candidate code
                    const siblings = accounts.filter(a => a.parentId === p.id);
                    const nextNum = siblings.length + 1;
                    const newCandidate = `${p.code}${String(nextNum).padStart(p.level === 3 ? 3 : 2, "0")}`;
                    if (!code || code.startsWith(p.code.slice(0, 1))) {
                      setCode(newCandidate);
                    }
                  }
                }
              }}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-medium focus:outline-none focus:border-[var(--brand)]"
            >
              <option value="">{isAr ? "--- حساب رئيسي من المستوى الأول (Root Class) ---" : "Top Level (Root Class)"}</option>
              {orderedAccountsForSelect.map(a => (
                <option key={a.id} value={a.id}>
                  {"— ".repeat(Math.max(0, a.level - 1))}{a.code} - {a.nameAr} (L{a.level})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "كود الحساب الفريد *" : "Unique Code *"}</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="1101003..."
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "التصنيف الرئيسي *" : "Account Type *"}</label>
              <select
                disabled={Boolean(parentId)}
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] disabled:opacity-60 focus:outline-none focus:border-[var(--brand)]"
              >
                <option value="assets">{isAr ? "1- الأصول (Assets)" : "Assets"}</option>
                <option value="liabilities">{isAr ? "2- الخصوم (Liabilities)" : "Liabilities"}</option>
                <option value="equity">{isAr ? "3- حقوق الملكية (Equity)" : "Equity"}</option>
                <option value="revenue">{isAr ? "4- الإيرادات (Revenue)" : "Revenue"}</option>
                <option value="expense">{isAr ? "5- المصروفات (Expenses)" : "Expenses"}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم الحساب (عربي) *" : "Name (Arabic) *"}</label>
              <input
                type="text"
                required
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder={isAr ? "مثال: حساب بنك مصر الجاري..." : "e.g. Bank Account..."}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم الحساب (إنجليزي)" : "Name (English)"}</label>
              <input
                type="text"
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="e.g. Current Bank Account..."
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "طبيعة الحساب المحاسبية *" : "Accounting Nature *"}</label>
            <select
              disabled={Boolean(parentId)}
              value={nature}
              onChange={(e) => setNature(e.target.value as any)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] disabled:opacity-60 focus:outline-none focus:border-[var(--brand)]"
            >
              <option value="debit">{isAr ? "مدين (Debit) - للأصول والمصروفات" : "Debit - Assets & Expenses"}</option>
              <option value="credit">{isAr ? "دائن (Credit) - للخصوم وحقوق الملكية والإيرادات" : "Credit - Liabilities, Equity & Revenue"}</option>
            </select>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsAddModalOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-6 py-2.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isAr ? "جاري الحفظ..." : "Saving..."}</span>
                </>
              ) : (
                <span>{isAr ? "حفظ الحساب المالي" : "Save Account"}</span>
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit & Move Account Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => !isSubmitting && setIsEditModalOpen(false)}
        title={isAr ? `تعديل ونقل الحساب (${editingAccount?.code || ""})` : "Edit & Move Account"}
        maxWidth="lg"
      >
        <form onSubmit={handleUpdateAccount} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">
              <span className="flex items-center gap-1.5">
                <ArrowRightLeft className="w-3.5 h-3.5 text-[var(--positive)]" />
                <span>{isAr ? "نقل الحساب تحت حساب رئيسي جديد (Move within Hierarchy)" : "Parent Account (Move)"}</span>
              </span>
            </label>
            <select
              value={parentId}
              onChange={(e) => {
                const pId = e.target.value;
                setParentId(pId);
                if (pId) {
                  const p = accounts.find(a => a.id === pId);
                  if (p) setType(p.type);
                }
              }}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-medium focus:outline-none focus:border-[var(--brand)]"
            >
              <option value="">{isAr ? "--- حساب رئيسي أعلى (Top Level) ---" : "Top Level"}</option>
              {orderedAccountsForSelect
                .filter(a => a.id !== editingAccount?.id && !editingDescendants.has(a.id))
                .map(a => (
                  <option key={a.id} value={a.id}>
                    {"— ".repeat(Math.max(0, a.level - 1))}{a.code} - {a.nameAr} (L{a.level})
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "كود الحساب *" : "Code *"}</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "التصنيف الرئيسي *" : "Account Type *"}</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              >
                <option value="assets">{isAr ? "1- الأصول (Assets)" : "Assets"}</option>
                <option value="liabilities">{isAr ? "2- الخصوم (Liabilities)" : "Liabilities"}</option>
                <option value="equity">{isAr ? "3- حقوق الملكية (Equity)" : "Equity"}</option>
                <option value="revenue">{isAr ? "4- الإيرادات (Revenue)" : "Revenue"}</option>
                <option value="expense">{isAr ? "5- المصروفات (Expenses)" : "Expenses"}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم الحساب (عربي) *" : "Name (AR) *"}</label>
              <input
                type="text"
                required
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم الحساب (إنجليزي)" : "Name (EN)"}</label>
              <input
                type="text"
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "طبيعة الحساب" : "Nature"}</label>
              <select
                value={nature}
                onChange={(e) => setNature(e.target.value as any)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              >
                <option value="debit">{isAr ? "مدين (Debit)" : "Debit"}</option>
                <option value="credit">{isAr ? "دائن (Credit)" : "Credit"}</option>
              </select>
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "حالة الحساب" : "Status"}</label>
              <select
                value={isActive ? "active" : "inactive"}
                onChange={(e) => setIsActive(e.target.value === "active")}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              >
                <option value="active">{isAr ? "نشط ومفعل" : "Active"}</option>
                <option value="inactive">{isAr ? "معطل ومجمد" : "Inactive"}</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsEditModalOpen(false)}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-6 py-2.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-colors disabled:opacity-50 cursor-pointer"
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
    </div>
  );
}
