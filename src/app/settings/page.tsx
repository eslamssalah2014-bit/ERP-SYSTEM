"use client";

import React, { useState, useMemo } from "react";
import { useERP } from "@/context/erp-context";
import { Currency, CustomerCategory, ProductCategory, CostCenter, CostCenterType } from "@/types/erp";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import {
  GearSix as Settings,
  Buildings as Building2,
  Globe,
  Shield,
  FloppyDisk as Save,
  Check,
  Users,
  Plus,
  PencilSimple as Edit,
  Trash as Trash2,
  Tag,
  Stack as Layers,
  Package,
  CircleNotch as Loader2,
  WarningCircle as AlertCircle,
  TrendDown as TrendingDown,
  Calculator,
} from "@phosphor-icons/react";
import UserManagementSection from "@/components/settings/UserManagementSection";

export default function SettingsPage() {
  const {
    organization, updateOrganization,
    customerCategories, addCustomerCategory, updateCustomerCategory, deleteCustomerCategory,
    categories, addCategory, updateCategory, deleteCategory,
    costCenters, addCostCenter, updateCostCenter, deleteCostCenter,
    products, journalEntries, accounts,
    depreciationSettings, saveDepreciationSetting, deleteDepreciationSetting, getAccountDepreciationRate,
    users, locale, showToast, isLoadingData
  } = useERP();
  const isAr = locale === "ar";

  const [activeTab, setActiveTab] = useState<"general" | "customer_categories" | "product_categories" | "cost_center_accounts" | "depreciation_settings" | "users_permissions">("general");

  // General Settings Form State
  const [nameAr, setNameAr] = useState(organization.nameAr);
  const [nameEn, setNameEn] = useState(organization.nameEn);
  const [taxNumber, setTaxNumber] = useState(organization.taxNumber);
  const [commercialRegister, setCommercialRegister] = useState(organization.commercialRegister || "");
  const [country, setCountry] = useState(organization.country || "EG");
  const [currency, setCurrency] = useState<Currency>(organization.currency);
  const [defaultVatRate, setDefaultVatRate] = useState(organization.defaultVatRate);
  const [address, setAddress] = useState(organization.address || "");
  const [logoUrl, setLogoUrl] = useState(organization.logoUrl || "");
  const [allowNegativeStock, setAllowNegativeStock] = useState(Boolean(organization.allowNegativeStock));
  const [allowNegativeTreasury, setAllowNegativeTreasury] = useState(Boolean(organization.allowNegativeTreasury));
  const [saved, setSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Customer Category Modal State
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CustomerCategory | null>(null);
  const [catNameAr, setCatNameAr] = useState("");
  const [catNameEn, setCatNameEn] = useState("");
  const [catCode, setCatCode] = useState("");
  const [catDescription, setCatDescription] = useState("");
  const [catError, setCatError] = useState<string | null>(null);
  const [isCatSubmitting, setIsCatSubmitting] = useState(false);

  // Product Category Modal State (Item 5 Part A)
  const [isProdCatModalOpen, setIsProdCatModalOpen] = useState(false);
  const [editingProdCat, setEditingProdCat] = useState<ProductCategory | null>(null);
  const [prodCatCode, setProdCatCode] = useState("");
  const [prodCatNameAr, setProdCatNameAr] = useState("");
  const [prodCatNameEn, setProdCatNameEn] = useState("");
  const [prodCatError, setProdCatError] = useState<string | null>(null);
  const [isProdCatSubmitting, setIsProdCatSubmitting] = useState(false);

  // Cost Center Master Account Modal State (Item 5 Part B)
  const [isCcAccModalOpen, setIsCcAccModalOpen] = useState(false);
  const [editingCcAcc, setEditingCcAcc] = useState<CostCenter | null>(null);
  const [ccAccCode, setCcAccCode] = useState("");
  const [ccAccNameAr, setCcAccNameAr] = useState("");
  const [ccAccNameEn, setCcAccNameEn] = useState("");
  const [ccAccType, setCcAccType] = useState<CostCenterType>("expense");
  const [ccAccError, setCcAccError] = useState<string | null>(null);
  const [isCcAccSubmitting, setIsCcAccSubmitting] = useState(false);

  // Master Cost Centers (Level 1)
  const masterCostCenters = useMemo(() => {
    return costCenters.filter(c => c.level === 1 || !c.parentId);
  }, [costCenters]);

  // Depreciation Settings State (Sections 8 & 9)
  const [selectedAssetAccountId, setSelectedAssetAccountId] = useState("");
  const [deprecRateInput, setDeprecRateInput] = useState<number | "">("");
  const [isSavingDeprecSetting, setIsSavingDeprecSetting] = useState(false);
  const [deprecSettingError, setDeprecSettingError] = useState<string | null>(null);

  // Main Asset Parent Accounts from Chart of Accounts
  const fixedAssetParentAccounts = useMemo(() => {
    return accounts.filter(acc => {
      const c = acc.code || "";
      const is1201 = c.startsWith("1201") || c.startsWith("120");
      const isName = acc.nameAr.includes("أصول") || acc.nameAr.includes("مباني") || acc.nameAr.includes("سيارات") || acc.nameAr.includes("آلات") || acc.nameAr.includes("معدات") || acc.nameAr.includes("أثاث") || acc.nameAr.includes("حاسب");
      return (is1201 || isName) && acc.nature === "debit" && acc.level >= 3;
    }).sort((a, b) => (a.code || "").localeCompare(b.code || ""));
  }, [accounts]);

  // Child accounts under a given parent account (Section 9)
  const getChildAccounts = (parentId: string, parentCode: string) => {
    return accounts.filter(a => a.id !== parentId && (a.parentId === parentId || (parentCode && a.code.startsWith(parentCode))));
  };

  const handleSaveDepreciationSetting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssetAccountId) {
      setDeprecSettingError(isAr ? "يرجى اختيار الحساب الرئيسي للأصل" : "Please select main asset account");
      return;
    }
    const rate = Number(deprecRateInput);
    if (isNaN(rate) || rate < 0 || rate > 100) {
      setDeprecSettingError(isAr ? "يرجى إدخال نسبة مئوية صحيحة بين 0% و 100%" : "Please enter a valid rate between 0% and 100%");
      return;
    }

    const targetAcc = accounts.find(a => a.id === selectedAssetAccountId);
    if (!targetAcc) return;

    setIsSavingDeprecSetting(true);
    setDeprecSettingError(null);
    try {
      await saveDepreciationSetting({
        organizationId: organization.id,
        accountId: targetAcc.id,
        accountCode: targetAcc.code,
        accountNameAr: targetAcc.nameAr,
        accountNameEn: targetAcc.nameEn || "",
        depreciationRate: rate,
      });
      setDeprecRateInput("");
      showToast(isAr ? `تم حفظ نسبة الإهلاك (${rate}%) للحساب [${targetAcc.code}] وسريانها على الحسابات التابعة` : "Depreciation rate saved", "success");
    } catch (err: any) {
      setDeprecSettingError(err.message || (isAr ? "فشل حفظ إعداد الإهلاك" : "Failed to save"));
    } finally {
      setIsSavingDeprecSetting(false);
    }
  };

  const handleDeleteDeprecSetting = async (id: string) => {
    if (!confirm(isAr ? "هل أنت متأكد من حذف إعداد نسبة الإهلاك لهذا الحساب؟" : "Are you sure you want to delete this setting?")) return;
    try {
      await deleteDepreciationSetting(id);
      showToast(isAr ? "تم حذف إعداد نسبة الإهلاك بنجاح" : "Depreciation setting deleted", "success");
    } catch (err: any) {
      showToast(err.message || (isAr ? "فشل الحذف" : "Failed to delete"), "error");
    }
  };

  // Sync state when organization updates
  React.useEffect(() => {
    setNameAr(organization.nameAr);
    setNameEn(organization.nameEn);
    setTaxNumber(organization.taxNumber);
    setCommercialRegister(organization.commercialRegister || "");
    setCountry(organization.country || "EG");
    setCurrency(organization.currency);
    setDefaultVatRate(organization.defaultVatRate);
    setAddress(organization.address || "");
    setLogoUrl(organization.logoUrl || "");
    setAllowNegativeStock(Boolean(organization.allowNegativeStock));
    setAllowNegativeTreasury(Boolean(organization.allowNegativeTreasury));
  }, [organization]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await updateOrganization({
        id: organization.id,
        nameAr: nameAr.trim(),
        nameEn: nameEn.trim(),
        taxNumber: taxNumber.trim(),
        commercialRegister: commercialRegister.trim(),
        country: country as any,
        currency,
        defaultVatRate,
        allowNegativeStock,
        allowNegativeTreasury,
        address: address.trim(),
        logoUrl: logoUrl.trim() || undefined,
      });
      setSaved(true);
      showToast(isAr ? "تم حفظ إعدادات المنشأة وتأكيد المزامنة مع قاعدة البيانات" : "Settings saved successfully", "success");
      setTimeout(() => setSaved(false), 2500);
    } catch (err: any) {
      console.error("Failed to save settings:", err);
      showToast(err?.message || (isAr ? "فشل حفظ إعدادات المنشأة" : "Failed to save settings"), "error");
    } finally {
      setIsSaving(false);
    }
  };

  // --- Customer Category Handlers ---
  const handleOpenAddCategory = () => {
    setEditingCategory(null);
    setCatError(null);
    setCatCode(`CAT-${(customerCategories.length + 1).toString().padStart(2, "0")}`);
    setCatNameAr("");
    setCatNameEn("");
    setCatDescription("");
    setIsCategoryModalOpen(true);
  };

  const handleOpenEditCategory = (cat: CustomerCategory) => {
    setEditingCategory(cat);
    setCatError(null);
    setCatCode(cat.code);
    setCatNameAr(cat.nameAr);
    setCatNameEn(cat.nameEn);
    setCatDescription(cat.description || "");
    setIsCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatError(null);

    const trimmedAr = catNameAr.trim();
    if (!trimmedAr) {
      setCatError(isAr ? "يرجى كتابة اسم التصنيف بالعربي" : "Please enter category name");
      return;
    }

    const dup = customerCategories.find(
      c => (!editingCategory || c.id !== editingCategory.id) && c.nameAr.toLowerCase() === trimmedAr.toLowerCase()
    );
    if (dup) {
      const err = isAr ? `اسم التصنيف (${trimmedAr}) مستخدم بالفعل` : "Category name already exists";
      setCatError(err);
      return;
    }

    setIsCatSubmitting(true);
    try {
      if (editingCategory) {
        await updateCustomerCategory(editingCategory.id, {
          nameAr: trimmedAr,
          nameEn: catNameEn.trim() || trimmedAr,
          code: catCode.trim(),
          description: catDescription.trim(),
        });
        showToast(isAr ? "تم تحديث التصنيف بنجاح" : "Category updated", "success");
      } else {
        await addCustomerCategory({
          organizationId: organization.id,
          nameAr: trimmedAr,
          nameEn: catNameEn.trim() || trimmedAr,
          code: catCode.trim() || `CAT-${(customerCategories.length + 1).toString().padStart(2, "0")}`,
          description: catDescription.trim(),
        });
        showToast(isAr ? "تمت إضافة التصنيف بنجاح" : "Category added", "success");
      }
      setIsCategoryModalOpen(false);
    } catch (err: any) {
      console.error("Failed to save category:", err);
      const errMsg = err?.message || (isAr ? "فشل حفظ التصنيف" : "Failed to save category");
      setCatError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsCatSubmitting(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!confirm(isAr ? "هل أنت متأكد من حذف هذا التصنيف؟" : "Are you sure you want to delete this category?")) return;
    try {
      await deleteCustomerCategory(id);
      showToast(isAr ? "تم حذف التصنيف بنجاح" : "Category deleted", "success");
    } catch (err: any) {
      showToast(err?.message || (isAr ? "فشل حذف التصنيف" : "Failed to delete"), "error");
    }
  };

  // --- Product Category Handlers (Item 5 Part A) ---
  const handleOpenAddProdCat = () => {
    setEditingProdCat(null);
    setProdCatError(null);
    setProdCatCode(`PCAT-${(categories.length + 1).toString().padStart(2, "0")}`);
    setProdCatNameAr("");
    setProdCatNameEn("");
    setIsProdCatModalOpen(true);
  };

  const handleOpenEditProdCat = (cat: ProductCategory) => {
    setEditingProdCat(cat);
    setProdCatError(null);
    setProdCatCode(cat.code);
    setProdCatNameAr(cat.nameAr);
    setProdCatNameEn(cat.nameEn || "");
    setIsProdCatModalOpen(true);
  };

  const handleSaveProdCat = async (e: React.FormEvent) => {
    e.preventDefault();
    setProdCatError(null);

    const trimmedAr = prodCatNameAr.trim();
    if (!trimmedAr) {
      setProdCatError(isAr ? "يرجى كتابة اسم تصنيف المنتجات بالعربي" : "Please enter product category name");
      return;
    }

    const dup = categories.find(
      c => (!editingProdCat || c.id !== editingProdCat.id) && c.nameAr.toLowerCase() === trimmedAr.toLowerCase()
    );
    if (dup) {
      setProdCatError(isAr ? `اسم التصنيف (${trimmedAr}) مستخدم بالفعل` : "Category name already exists");
      return;
    }

    setIsProdCatSubmitting(true);
    try {
      if (editingProdCat) {
        await updateCategory(editingProdCat.id, {
          code: prodCatCode.trim(),
          nameAr: trimmedAr,
          nameEn: prodCatNameEn.trim() || trimmedAr,
        });
        showToast(isAr ? "تم تحديث تصنيف المنتجات بنجاح" : "Product category updated", "success");
      } else {
        await addCategory({
          organizationId: organization.id,
          code: prodCatCode.trim() || `PCAT-${(categories.length + 1).toString().padStart(2, "0")}`,
          nameAr: trimmedAr,
          nameEn: prodCatNameEn.trim() || trimmedAr,
        });
        showToast(isAr ? "تمت إضافة تصنيف المنتجات بنجاح" : "Product category added", "success");
      }
      setIsProdCatModalOpen(false);
    } catch (err: any) {
      console.error("Failed to save product category:", err);
      const errMsg = err?.message || (isAr ? "فشل حفظ التصنيف" : "Failed to save product category");
      setProdCatError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsProdCatSubmitting(false);
    }
  };

  const handleDeleteProdCat = async (id: string) => {
    // Validation: cannot delete if products are assigned
    const assignedCount = products.filter(p => p.categoryId === id).length;
    if (assignedCount > 0) {
      showToast(
        isAr ? `لا يمكن حذف هذا التصنيف لوجود (${assignedCount}) منتج مرتبط به حالياً` : `Cannot delete category: ${assignedCount} products assigned`,
        "error"
      );
      return;
    }

    if (!confirm(isAr ? "هل أنت متأكد من حذف هذا التصنيف؟" : "Are you sure you want to delete this product category?")) return;
    try {
      await deleteCategory(id);
      showToast(isAr ? "تم حذف تصنيف المنتجات بنجاح" : "Product category deleted", "success");
    } catch (err: any) {
      showToast(err?.message || (isAr ? "فشل حذف التصنيف" : "Failed to delete"), "error");
    }
  };

  // --- Main Cost Center Accounts Handlers (Item 5 Part B) ---
  const handleOpenAddCcAcc = () => {
    setEditingCcAcc(null);
    setCcAccError(null);
    setCcAccCode(`CC-M-${(masterCostCenters.length + 1).toString().padStart(2, "0")}`);
    setCcAccNameAr("");
    setCcAccNameEn("");
    setCcAccType("expense");
    setIsCcAccModalOpen(true);
  };

  const handleOpenEditCcAcc = (cc: CostCenter) => {
    setEditingCcAcc(cc);
    setCcAccError(null);
    setCcAccCode(cc.code);
    setCcAccNameAr(cc.nameAr);
    setCcAccNameEn(cc.nameEn || "");
    setCcAccType((cc.costCenterType || cc.type || "expense") as CostCenterType);
    setIsCcAccModalOpen(true);
  };

  const handleSaveCcAcc = async (e: React.FormEvent) => {
    e.preventDefault();
    setCcAccError(null);

    const trimmedAr = ccAccNameAr.trim();
    if (!trimmedAr) {
      setCcAccError(isAr ? "يرجى كتابة اسم حساب مركز التكلفة بالعربي" : "Please enter name");
      return;
    }

    setIsCcAccSubmitting(true);
    try {
      if (editingCcAcc) {
        await updateCostCenter(editingCcAcc.id, {
          code: ccAccCode.trim(),
          nameAr: trimmedAr,
          nameEn: ccAccNameEn.trim() || trimmedAr,
          level: 1,
          costCenterType: ccAccType,
          type: ccAccType,
        });
        showToast(isAr ? "تم تحديث حساب مركز التكلفة الرئيسي بنجاح" : "Main cost center account updated", "success");
      } else {
        await addCostCenter({
          organizationId: organization.id,
          code: ccAccCode.trim() || `CC-M-${(masterCostCenters.length + 1).toString().padStart(2, "0")}`,
          nameAr: trimmedAr,
          nameEn: ccAccNameEn.trim() || trimmedAr,
          level: 1,
          isActive: true,
          costCenterType: ccAccType,
          type: ccAccType,
        });
        showToast(isAr ? "تمت إضافة حساب مركز التكلفة الرئيسي بنجاح" : "Main cost center account added", "success");
      }
      setIsCcAccModalOpen(false);
    } catch (err: any) {
      console.error("Failed to save cost center account:", err);
      const errMsg = err?.message || (isAr ? "فشل حفظ الحساب" : "Failed to save account");
      setCcAccError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsCcAccSubmitting(false);
    }
  };

  const handleDeleteCcAcc = async (id: string) => {
    // Validation 1: cannot delete if sub cost centers are attached
    const subCentersCount = costCenters.filter(c => c.parentId === id).length;
    if (subCentersCount > 0) {
      showToast(
        isAr ? `لا يمكن حذف هذا الحساب لوجود (${subCentersCount}) مراكز تكلفة فرعية تابعة له` : `Cannot delete: ${subCentersCount} sub-centers attached`,
        "error"
      );
      return;
    }

    // Validation 2: cannot delete if transactions are attached
    const isUsedInJournals = journalEntries.some(je => je.lines?.some(l => l.costCenterId === id));
    if (isUsedInJournals) {
      showToast(
        isAr ? "لا يمكن حذف هذا المركز لوجود قيود محاسبية مسجلة عليه" : "Cannot delete cost center with accounting records",
        "error"
      );
      return;
    }

    if (!confirm(isAr ? "هل أنت متأكد من حذف هذا الحساب؟" : "Are you sure you want to delete this cost center account?")) return;
    try {
      await deleteCostCenter(id);
      showToast(isAr ? "تم حذف حساب مركز التكلفة بنجاح" : "Cost center account deleted", "success");
    } catch (err: any) {
      showToast(err?.message || (isAr ? "فشل حذف الحساب" : "Failed to delete"), "error");
    }
  };

  if (isLoadingData) {
    return <TableSkeleton rows={6} columns={4} summaryCards={0} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
              <Settings className="w-6 h-6 text-[var(--positive)]" />
              <span>{isAr ? "إعدادات النظام والمنشأة" : "System & General Settings"}</span>
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {isAr ? "البيانات الأساسية للمنشأة، إعدادات الضريبة، تصنيفات العملاء، وتصنيفات المنتجات ومراكز التكلفة" : "Organization profile, tax presets, customer categories, product categories, and master cost center accounts"}
            </p>
          </div>
        </div>

        {/* Tabs Bar */}
        <div className="flex items-center gap-2 mt-4 pt-4 border-t border-[var(--border)] flex-wrap">
          <button
            onClick={() => setActiveTab("general")}
            className={`px-4 py-2 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === "general"
                ? "bg-[var(--brand)] text-[var(--brand-on)]  "
                : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>{isAr ? "بيانات المنشأة والضريبة" : "Organization & Tax"}</span>
          </button>

          <button
            onClick={() => setActiveTab("customer_categories")}
            className={`px-4 py-2 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === "customer_categories"
                ? "bg-[var(--brand)] text-[var(--brand-on)]  "
                : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Tag className="w-4 h-4" />
            <span>{isAr ? "تصنيفات العملاء" : "Customer Categories"} ({customerCategories.length})</span>
          </button>

          <button
            onClick={() => setActiveTab("product_categories")}
            className={`px-4 py-2 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === "product_categories"
                ? "bg-[var(--brand)] text-[var(--brand-on)]  "
                : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Package className="w-4 h-4" />
            <span>{isAr ? "تصنيفات المنتجات" : "Product Categories"} ({categories.length})</span>
          </button>

          <button
            onClick={() => setActiveTab("cost_center_accounts")}
            className={`px-4 py-2 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === "cost_center_accounts"
                ? "bg-[var(--brand)] text-[var(--brand-on)]  "
                : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>{isAr ? "حسابات مراكز التكلفة الرئيسية" : "Cost Center Accounts"} ({masterCostCenters.length})</span>
          </button>

          <button
            onClick={() => setActiveTab("depreciation_settings")}
            className={`px-4 py-2 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === "depreciation_settings"
                ? "bg-[var(--brand)] text-[var(--brand-on)]  "
                : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <TrendingDown className="w-4 h-4" />
            <span>{isAr ? "إعدادات نسب الإهلاك للأصول" : "Depreciation Settings"} ({depreciationSettings.length})</span>
          </button>

          <button
            onClick={() => setActiveTab("users_permissions")}
            className={`px-4 py-2 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === "users_permissions"
                ? "bg-[var(--brand)] text-[var(--brand-on)]  "
                : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>{isAr ? "المستخدمون والصلاحيات" : "Users & Permissions"} ({users.length})</span>
          </button>
        </div>
      </div>

      {/* TAB 1: General & Tax Settings */}
      {activeTab === "general" && (
        <form onSubmit={handleSave} className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-6 text-xs">
          <div className="p-4 bg-[var(--positive-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-[var(--text-primary)] text-sm">{isAr ? "إدارة الباقة والاشتراك السحابي" : "Company Subscription & Plan"}</div>
              <div className="text-[var(--text-secondary)] text-[11px] mt-0.5">{isAr ? "استعرض استهلاكك، جرّب أي باقة لمدة 14 يوماً مجاناً، أو رقّي اشتراكك مباشرة" : "View usage quotas, start a 14-day free trial, or upgrade your plan"}</div>
            </div>
            <a
              href="/subscription"
              className="px-4 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] rounded-[var(--radius-sm)] font-bold text-xs transition-colors"
            >
              {isAr ? "إدارة الباقات والاشتراك ←" : "Manage Plans →"}
            </a>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم المنشأة (بالعربية) *" : "Company Name (AR) *"}</label>
              <input
                type="text"
                required
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2.5 text-[var(--text-primary)] font-bold focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم المنشأة (بالإنجليزية) *" : "Company Name (EN) *"}</label>
              <input
                type="text"
                required
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2.5 text-[var(--text-primary)] font-bold focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "الرقم الضريبي الموحد *" : "Tax / VAT ID *"}</label>
              <input
                type="text"
                required
                value={taxNumber}
                onChange={(e) => setTaxNumber(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2.5 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "رقم السجل التجاري" : "Commercial Register"}</label>
              <input
                type="text"
                value={commercialRegister}
                placeholder={isAr ? "مثال: 1010987654" : "e.g. 1010987654"}
                onChange={(e) => setCommercialRegister(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2.5 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "الدولة / النطاق الجغرافي *" : "Country *"}</label>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value as any)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2.5 text-[var(--text-primary)] font-bold focus:outline-none focus:border-[var(--brand)]"
              >
                <option value="EG">{isAr ? "مصر (Egypt - EGP / 14%)" : "Egypt (EG)"}</option>
                <option value="SA">{isAr ? "المملكة العربية السعودية (KSA - SAR / 15%)" : "Saudi Arabia (SA)"}</option>
                <option value="AE">{isAr ? "الإمارات العربية المتحدة (UAE - AED / 5%)" : "United Arab Emirates (AE)"}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "العملة الأساسية للنظام *" : "Base Currency *"}</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2.5 text-[var(--text-primary)] font-bold focus:outline-none focus:border-[var(--brand)]"
              >
                <option value="EGP">{isAr ? "جنيه مصري (EGP)" : "Egyptian Pound (EGP)"}</option>
                <option value="SAR">{isAr ? "ريال سعودي (SAR)" : "Saudi Riyal (SAR)"}</option>
                <option value="AED">{isAr ? "درهم إماراتي (AED)" : "UAE Dirham (AED)"}</option>
                <option value="USD">{isAr ? "دولار أمريكي (USD)" : "US Dollar (USD)"}</option>
              </select>
            </div>

            {/* ITEM 1: Tax Settings with "No Tax" (0%) Option */}
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                {isAr ? "نسبة ضريبة القيمة المضافة الافتراضية (%) *" : "Default VAT Rate % *"}
              </label>
              <div className="space-y-2">
                <div className="flex gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setDefaultVatRate(0)}
                    className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold border transition-colors cursor-pointer ${
                      defaultVatRate === 0
                        ? "bg-[var(--brand)] text-[var(--brand-on)] border-[var(--border-strong)] "
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    {isAr ? "بدون ضريبة (0%)" : "No Tax (0%)"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDefaultVatRate(14)}
                    className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold border transition-colors cursor-pointer ${
                      defaultVatRate === 14
                        ? "bg-[var(--brand)] text-[var(--brand-on)] border-[var(--border-strong)] "
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    14% (مصر)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDefaultVatRate(15)}
                    className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold border transition-colors cursor-pointer ${
                      defaultVatRate === 15
                        ? "bg-[var(--brand)] text-[var(--brand-on)] border-[var(--border-strong)] "
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    15% (السعودية)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDefaultVatRate(5)}
                    className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold border transition-colors cursor-pointer ${
                      defaultVatRate === 5
                        ? "bg-[var(--brand)] text-[var(--brand-on)] border-[var(--border-strong)] "
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    5% (الإمارات)
                  </button>
                </div>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  required
                  value={defaultVatRate}
                  onChange={(e) => setDefaultVatRate(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2.5 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "العنوان والمقر الرئيسي" : "Address"}</label>
              <input
                type="text"
                value={address}
                placeholder={isAr ? "المدينة، الشارع، المبنى..." : "City, street, building..."}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "رابط شعار المنشأة (Logo URL)" : "Logo URL"}</label>
              <input
                type="text"
                value={logoUrl}
                placeholder="https://example.com/logo.png"
                onChange={(e) => setLogoUrl(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2.5 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border)]">
            <label className="flex items-start gap-2.5 p-3 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)] cursor-pointer">
              <input
                type="checkbox"
                checked={allowNegativeStock}
                onChange={(e) => setAllowNegativeStock(e.target.checked)}
                className="mt-0.5 rounded accent-[var(--brand)]"
              />
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {isAr ? "السماح بالبيع عند عدم كفاية المخزون (الرصيد السالب)" : "Allow Negative Stock Sales"}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {isAr
                    ? "عند تعطيله يتم منع ترحيل فواتير البيع إذا تجاوزت الكمية الرصيد المتاح بالمستودع."
                    : "When disabled, sales exceeding warehouse stock are blocked."}
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] border border-[var(--border)] cursor-pointer">
              <input
                type="checkbox"
                checked={allowNegativeTreasury}
                onChange={(e) => setAllowNegativeTreasury(e.target.checked)}
                className="mt-0.5 rounded accent-[var(--brand)]"
              />
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {isAr ? "السماح بسندات الصرف عند تجاوز رصيد الخزينة/البنك" : "Allow Negative Treasury Balance"}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {isAr
                    ? "عند تعطيله يتم منع الصرف بمبلغ أكبر من الرصيد الفعلي بالخزينة أو البنك."
                    : "When disabled, payments exceeding current safe/bank balance are blocked."}
                </div>
              </div>
            </label>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-[var(--border)]">
            {saved ? (
              <span className="flex items-center gap-1 text-[var(--positive)] font-bold">
                <Check className="w-4 h-4" />
                <span>{isAr ? "تم حفظ التعديلات بنجاح!" : "Changes saved successfully!"}</span>
              </span>
            ) : <div />}

            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center gap-2 px-6 py-2.5 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isAr ? "جاري الحفظ..." : "Saving..."}</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>{isAr ? "حفظ الإعدادات" : "Save Changes"}</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: Customer Categories */}
      {activeTab === "customer_categories" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">{isAr ? "دليل تصنيفات وشرائح العملاء" : "Customer Categories"}</h2>
              <p className="text-[var(--text-secondary)] text-[11px] mt-0.5">
                {isAr ? "تقسيم العملاء إلى شرائح (جملة، تجزئة، VIP، شركات) لتسهيل الفلترة والتقارير" : "Categorize customers for targeted pricing and analytics"}
              </p>
            </div>
            <button
              onClick={handleOpenAddCategory}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? "إضافة تصنيف جديد" : "Add Category"}</span>
            </button>
          </div>

          <div className="border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3">#</th>
                  <th className="p-3">{isAr ? "كود التصنيف" : "Code"}</th>
                  <th className="p-3">{isAr ? "اسم التصنيف (عربي)" : "Name (AR)"}</th>
                  <th className="p-3">{isAr ? "اسم التصنيف (إنجليزي)" : "Name (EN)"}</th>
                  <th className="p-3">{isAr ? "الوصف" : "Description"}</th>
                  <th className="p-3 text-center">{isAr ? "الإجراءات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {customerCategories.map((cat, idx) => (
                  <tr key={cat.id} className="hover:bg-[var(--bg-subtle)]">
                    <td className="p-3 text-[var(--text-secondary)] font-mono">{idx + 1}</td>
                    <td className="p-3 font-mono font-bold text-[var(--positive)]">{cat.code}</td>
                    <td className="p-3 font-bold text-[var(--text-primary)]">{cat.nameAr}</td>
                    <td className="p-3 text-[var(--text-primary)]">{cat.nameEn}</td>
                    <td className="p-3 text-[var(--text-secondary)]">{cat.description || "---"}</td>
                    <td className="p-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => handleOpenEditCategory(cat)}
                          className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--brand-hover)] hover:text-[var(--text-primary)] text-[var(--text-primary)] transition-colors cursor-pointer"
                          title={isAr ? "تعديل" : "Edit"}
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteCategory(cat.id)}
                          className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:opacity-90 hover:text-[var(--text-primary)] text-[var(--text-secondary)] transition-colors cursor-pointer"
                          title={isAr ? "حذف" : "Delete"}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {customerCategories.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-[var(--text-secondary)]">
                      {isAr ? "لا توجد تصنيفات مسجلة حتى الآن" : "No categories found"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Main Product Categories (Item 5 Part A) */}
      {activeTab === "product_categories" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Package className="w-4 h-4 text-[var(--positive)]" />
                <span>{isAr ? "دليل تصنيفات المنتجات الرئيسية" : "Main Product Categories"}</span>
              </h2>
              <p className="text-[var(--text-secondary)] text-[11px] mt-0.5">
                {isAr ? "إدارة تصنيفات الأصناف والمنتجات ديناميكياً لاستخدامها في المخزون والفواتير ونقاط البيع" : "Manage product categories for inventory categorization and reporting"}
              </p>
            </div>
            <button
              onClick={handleOpenAddProdCat}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? "إضافة تصنيف منتجات جديد" : "Add Category"}</span>
            </button>
          </div>

          <div className="border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3">#</th>
                  <th className="p-3">{isAr ? "كود التصنيف" : "Code"}</th>
                  <th className="p-3">{isAr ? "اسم التصنيف (عربي)" : "Name (AR)"}</th>
                  <th className="p-3">{isAr ? "اسم التصنيف (إنجليزي)" : "Name (EN)"}</th>
                  <th className="p-3 text-center">{isAr ? "عدد المنتجات التابعة" : "Products"}</th>
                  <th className="p-3 text-center">{isAr ? "الإجراءات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {categories.map((cat, idx) => {
                  const prodCount = products.filter(p => p.categoryId === cat.id).length;
                  return (
                    <tr key={cat.id} className="hover:bg-[var(--bg-subtle)]">
                      <td className="p-3 text-[var(--text-secondary)] font-mono">{idx + 1}</td>
                      <td className="p-3 font-mono font-bold text-[var(--positive)]">{cat.code}</td>
                      <td className="p-3 font-bold text-[var(--text-primary)]">{cat.nameAr}</td>
                      <td className="p-3 text-[var(--text-primary)]">{cat.nameEn || "---"}</td>
                      <td className="p-3 text-center">
                        <span className="px-2.5 py-0.5 rounded-full font-bold text-[11px] bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)]">
                          {prodCount} {isAr ? "منتج" : "items"}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleOpenEditProdCat(cat)}
                            className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--brand-hover)] hover:text-[var(--text-primary)] text-[var(--text-primary)] transition-colors cursor-pointer"
                            title={isAr ? "تعديل" : "Edit"}
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteProdCat(cat.id)}
                            className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:opacity-90 hover:text-[var(--text-primary)] text-[var(--text-secondary)] transition-colors cursor-pointer"
                            title={isAr ? "حذف" : "Delete"}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {categories.length === 0 && (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-[var(--text-secondary)]">
                      {isAr ? "لا توجد تصنيفات منتجات مسجلة حتى الآن" : "No product categories found"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Main Cost Center Accounts (Item 5 Part B) */}
      {activeTab === "cost_center_accounts" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[var(--positive)]" />
                <span>{isAr ? "حسابات مراكز التكلفة الرئيسية (المستوى الأول)" : "Master Cost Center Accounts"}</span>
              </h2>
              <p className="text-[var(--text-secondary)] text-[11px] mt-0.5">
                {isAr ? "إدارة الحسابات والمراكز الرئيسية بهيكل شجرة التكاليف وتحديد طبيعتها (مصروف، إيراد، أصل، التزامات)" : "Manage master cost center accounts with 4 nature types"}
              </p>
            </div>
            <button
              onClick={handleOpenAddCcAcc}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? "إضافة حساب مركز تكلفة رئيسي" : "Add Master Center"}</span>
            </button>
          </div>

          <div className="border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-strong)]">
                  <th className="p-3">#</th>
                  <th className="p-3 font-mono">{isAr ? "كود الحساب" : "Code"}</th>
                  <th className="p-3">{isAr ? "اسم الحساب الرئيسي (عربي)" : "Name (AR)"}</th>
                  <th className="p-3">{isAr ? "اسم الحساب (إنجليزي)" : "Name (EN)"}</th>
                  <th className="p-3 text-center">{isAr ? "طبيعة الحساب" : "Nature Type"}</th>
                  <th className="p-3 text-center">{isAr ? "المراكز الفرعية" : "Sub-centers"}</th>
                  <th className="p-3 text-center">{isAr ? "الإجراءات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {masterCostCenters.map((cc, idx) => {
                  const subCount = costCenters.filter(c => c.parentId === cc.id).length;
                  const t = (cc.costCenterType || cc.type || "expense") as CostCenterType;
                  return (
                    <tr key={cc.id} className="hover:bg-[var(--bg-subtle)]">
                      <td className="p-3 text-[var(--text-secondary)] font-mono">{idx + 1}</td>
                      <td className="p-3 font-mono font-bold text-[var(--positive)]">{cc.code}</td>
                      <td className="p-3 font-bold text-[var(--text-primary)]">{cc.nameAr}</td>
                      <td className="p-3 text-[var(--text-primary)]">{cc.nameEn || "---"}</td>
                      <td className="p-3 text-center">
                        {t === "revenue" ? (
                          <span className="px-2.5 py-1 bg-[var(--positive-subtle)] text-[var(--positive)] rounded-[var(--radius-sm)] font-bold border border-[var(--border-strong)] text-[10px]">
                            {isAr ? "إيراد (Revenue)" : "Revenue"}
                          </span>
                        ) : t === "asset" ? (
                          <span className="px-2.5 py-1 bg-[var(--brand-subtle)] text-[var(--brand)] rounded-[var(--radius-sm)] font-bold border border-[var(--border-strong)] text-[10px]">
                            {isAr ? "أصل (Asset)" : "Asset"}
                          </span>
                        ) : t === "liability" ? (
                          <span className="px-2.5 py-1 bg-[var(--warning-subtle)] text-[var(--warning)] rounded-[var(--radius-sm)] font-bold border border-[var(--warning)] text-[10px]">
                            {isAr ? "التزامات (Liability)" : "Liability"}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 bg-[var(--brand-subtle)] text-[var(--brand)] rounded-[var(--radius-sm)] font-bold border border-[var(--border-strong)] text-[10px]">
                            {isAr ? "مصروف (Expense)" : "Expense"}
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        <span className="px-2.5 py-0.5 rounded-full font-bold text-[11px] bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)]">
                          {subCount} {isAr ? "مراكز فرعية" : "subs"}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleOpenEditCcAcc(cc)}
                            className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--brand-hover)] hover:text-[var(--text-primary)] text-[var(--text-primary)] transition-colors cursor-pointer"
                            title={isAr ? "تعديل" : "Edit"}
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteCcAcc(cc.id)}
                            className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:opacity-90 hover:text-[var(--text-primary)] text-[var(--text-secondary)] transition-colors cursor-pointer"
                            title={isAr ? "حذف" : "Delete"}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {masterCostCenters.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-[var(--text-secondary)]">
                      {isAr ? "لا توجد حسابات مراكز تكلفة رئيسية مسجلة حتى الآن" : "No master cost center accounts found"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: Depreciation Settings Module (Sections 8 & 9) */}
      {activeTab === "depreciation_settings" && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 space-y-6 text-xs">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border)]">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Calculator className="w-5 h-5 text-[var(--positive)]" />
                <span>{isAr ? "إعدادات نسب إهلاك الأصول الثابتة وقواعد التوريث" : "Fixed Asset Depreciation Rates & Inheritance Rules"}</span>
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                {isAr
                  ? "تحديد نسب الإهلاك السنوية للحسابات الرئيسية (المباني، السيارات، الآلات، الأثاث، الحاسبات)، مع سريان النسبة تلقائياً على كافة الحسابات الفرعية التابعة"
                  : "Set annual straight-line depreciation rates for parent asset accounts; child accounts inherit the rate automatically"}
              </p>
            </div>
          </div>

          {/* Form to Add / Update Rate Setting (Section 8) */}
          <form onSubmit={handleSaveDepreciationSetting} className="p-4 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-md)] space-y-4">
            <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-2">
              <Plus className="w-4 h-4 text-[var(--positive)]" />
              <span>{isAr ? "تحديد أو تعديل نسبة إهلاك لحساب أصل رئيسي" : "Configure Depreciation Rate for Main Asset Account"}</span>
            </div>

            {deprecSettingError && (
              <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-xs text-[var(--negative)] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[var(--negative)] flex-shrink-0" />
                <span>{deprecSettingError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Field 1: Main Asset Account (Source: Chart of Accounts) */}
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[var(--text-primary)] font-semibold">{isAr ? "الحساب الرئيسي للأصل (دليل الحسابات) *" : "Main Asset Account (COA) *"}</label>
                <select
                  required
                  value={selectedAssetAccountId}
                  onChange={e => {
                    setSelectedAssetAccountId(e.target.value);
                    const currentRate = getAccountDepreciationRate(e.target.value);
                    if (currentRate > 0) setDeprecRateInput(currentRate);
                  }}
                  className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-medium focus:outline-none focus:border-[var(--brand)]"
                >
                  <option value="">{isAr ? "-- اختر الحساب الرئيسي للأصل --" : "-- Select Main Account --"}</option>
                  {fixedAssetParentAccounts.map(acc => (
                    <option key={acc.id} value={acc.id}>
                      [{acc.code}] {acc.nameAr} {acc.nameEn ? `(${acc.nameEn})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Field 2: Depreciation Rate (Manual % entry with quick buttons: 10%, 15%, 20%, 25%) */}
              <div className="space-y-1">
                <label className="text-[var(--text-primary)] font-semibold">{isAr ? "نسبة الإهلاك السنوية (%) *" : "Depreciation Rate (%) *"}</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    required
                    value={deprecRateInput}
                    onChange={e => setDeprecRateInput(e.target.value === "" ? "" : Number(e.target.value))}
                    placeholder="20"
                    className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--brand)]"
                  />
                  <span className="font-bold text-[var(--text-secondary)] font-mono text-sm">%</span>
                </div>
              </div>
            </div>

            {/* Quick preset buttons */}
            <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[var(--text-secondary)] text-[11px]">{isAr ? "نسب شائعة:" : "Presets:"}</span>
                {[10, 15, 20, 25].map(pct => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setDeprecRateInput(pct)}
                    className="px-2.5 py-1 bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-primary)] hover:text-[var(--text-primary)] rounded-lg font-mono font-bold text-xs transition-colors cursor-pointer"
                  >
                    {pct}%
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={isSavingDeprecSetting}
                className="px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-50 text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] text-xs transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                {isSavingDeprecSetting ? (isAr ? "جاري الحفظ..." : "Saving...") : (isAr ? "حفظ وتطبيق النسبة" : "Save Setting")}
              </button>
            </div>
          </form>

          {/* Configured Rates & Parent-Child Inheritance Rules Table (Section 9) */}
          <div className="overflow-x-auto border border-[var(--border)] rounded-[var(--radius-md)]">
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--text-secondary)] font-bold bg-[var(--bg-subtle)]">
                  <th className="p-3 text-right">{isAr ? "كود الحساب" : "Account Code"}</th>
                  <th className="p-3 text-right">{isAr ? "اسم الحساب الرئيسي" : "Main Asset Account"}</th>
                  <th className="p-3 text-center">{isAr ? "نسبة الإهلاك المحددة" : "Configured Rate"}</th>
                  <th className="p-3 text-right">{isAr ? "قاعدة التوريث التلقائي للحسابات الفرعية" : "Inherited Child Accounts (Section 9)"}</th>
                  <th className="p-3 text-center">{isAr ? "إجراءات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {fixedAssetParentAccounts.map(acc => {
                  const setting = depreciationSettings.find(s => s.accountId === acc.id || s.accountCode === acc.code);
                  const effectiveRate = setting ? setting.depreciationRate : getAccountDepreciationRate(acc.id);
                  const children = getChildAccounts(acc.id, acc.code);

                  return (
                    <tr key={acc.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="p-3 font-mono font-bold text-[var(--text-primary)]">{acc.code}</td>
                      <td className="p-3 font-bold text-[var(--text-primary)]">
                        <div>{acc.nameAr}</div>
                        {acc.nameEn && <div className="text-[10px] text-[var(--text-secondary)] font-normal">{acc.nameEn}</div>}
                      </td>
                      <td className="p-3 text-center">
                        {effectiveRate > 0 ? (
                          <span className="px-2.5 py-1 bg-[var(--positive-subtle)] text-[var(--positive)] rounded-[var(--radius-sm)] font-mono font-bold border border-[var(--border-strong)] text-xs">
                            {effectiveRate}%
                          </span>
                        ) : (
                          <span className="text-[var(--text-secondary)] font-mono">-</span>
                        )}
                      </td>
                      {/* Section 9: Parent Account Depreciation Rules */}
                      <td className="p-3">
                        {children.length > 0 ? (
                          <div className="space-y-1">
                            <div className="text-[11px] text-[var(--positive)] font-semibold flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" />
                              <span>
                                {isAr
                                  ? `ترث النسبة (${effectiveRate > 0 ? effectiveRate : 0}%) تلقائياً لعدد (${children.length}) حساب فرعي:`
                                  : `Inherited by ${children.length} child accounts:`}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {children.slice(0, 5).map(c => (
                                <span key={c.id} className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] border border-[var(--border)] text-[10px] text-[var(--text-primary)] font-mono">
                                  [{c.code}] {c.nameAr}
                                </span>
                              ))}
                              {children.length > 5 && (
                                <span className="text-[10px] text-[var(--text-secondary)] self-center">
                                  +{children.length - 5} {isAr ? "حسابات أخرى" : "more"}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[var(--text-secondary)] text-[11px]">
                            {isAr ? "حساب أصل مستقل بدون حسابات فرعية" : "Direct asset account without child accounts"}
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => {
                              setSelectedAssetAccountId(acc.id);
                              setDeprecRateInput(effectiveRate || 10);
                            }}
                            className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--brand-hover)] hover:text-[var(--text-primary)] text-[var(--text-primary)] transition-colors cursor-pointer"
                            title={isAr ? "تحديد أو تعديل النسبة" : "Edit rate"}
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          {setting && (
                            <button
                              onClick={() => handleDeleteDeprecSetting(setting.id || acc.id)}
                              className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:opacity-90 hover:text-[var(--text-primary)] text-[var(--text-secondary)] transition-colors cursor-pointer"
                              title={isAr ? "حذف التخصيص" : "Delete"}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: User Management & Granular RBAC Permissions (Requirement 9) */}
      {activeTab === "users_permissions" && (
        <UserManagementSection isAr={isAr} />
      )}

      {/* MODAL 1: Customer Category Modal */}
      {isCategoryModalOpen && (
        <Modal
          isOpen={true}
          onClose={() => !isCatSubmitting && setIsCategoryModalOpen(false)}
          title={editingCategory ? (isAr ? "تعديل تصنيف عملاء" : "Edit Category") : (isAr ? "إضافة تصنيف عملاء جديد" : "New Category")}
          maxWidth="md"
        >
          <form onSubmit={handleSaveCategory} className="space-y-4 text-xs">
            {catError && (
              <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{catError}</span>
              </div>
            )}

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "كود التصنيف *" : "Code *"}</label>
              <input
                type="text"
                required
                value={catCode}
                onChange={(e) => setCatCode(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم التصنيف (عربي) *" : "Name (AR) *"}</label>
              <input
                type="text"
                required
                placeholder={isAr ? "مثال: عملاء جملة / عملاء قطاعي / VIP" : "e.g. Wholesale"}
                value={catNameAr}
                onChange={(e) => setCatNameAr(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-bold"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم التصنيف (إنجليزي)" : "Name (EN)"}</label>
              <input
                type="text"
                value={catNameEn}
                onChange={(e) => setCatNameEn(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "الوصف" : "Description"}</label>
              <textarea
                rows={2}
                value={catDescription}
                onChange={(e) => setCatDescription(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                disabled={isCatSubmitting}
                onClick={() => setIsCategoryModalOpen(false)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] cursor-pointer disabled:opacity-50"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={isCatSubmitting}
                className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer disabled:opacity-50"
              >
                {isCatSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isAr ? "جاري الحفظ..." : "Saving..."}</span>
                  </>
                ) : (
                  <span>{isAr ? "حفظ التصنيف" : "Save Category"}</span>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL 2: Product Category Modal (Item 5 Part A) */}
      {isProdCatModalOpen && (
        <Modal
          isOpen={true}
          onClose={() => !isProdCatSubmitting && setIsProdCatModalOpen(false)}
          title={editingProdCat ? (isAr ? "تعديل تصنيف منتجات" : "Edit Product Category") : (isAr ? "إضافة تصنيف منتجات جديد" : "New Product Category")}
          maxWidth="md"
        >
          <form onSubmit={handleSaveProdCat} className="space-y-4 text-xs">
            {prodCatError && (
              <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{prodCatError}</span>
              </div>
            )}

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "كود التصنيف *" : "Code *"}</label>
              <input
                type="text"
                required
                value={prodCatCode}
                onChange={(e) => setProdCatCode(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم التصنيف (عربي) *" : "Name (AR) *"}</label>
              <input
                type="text"
                required
                placeholder={isAr ? "مثال: عسل طبيعي / بقوليات / زيوت" : "e.g. Honey"}
                value={prodCatNameAr}
                onChange={(e) => setProdCatNameAr(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-bold"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم التصنيف (إنجليزي)" : "Name (EN)"}</label>
              <input
                type="text"
                value={prodCatNameEn}
                onChange={(e) => setProdCatNameEn(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                disabled={isProdCatSubmitting}
                onClick={() => setIsProdCatModalOpen(false)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] cursor-pointer disabled:opacity-50"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={isProdCatSubmitting}
                className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer disabled:opacity-50"
              >
                {isProdCatSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isAr ? "جاري الحفظ..." : "Saving..."}</span>
                  </>
                ) : (
                  <span>{isAr ? "حفظ التصنيف" : "Save Category"}</span>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL 3: Cost Center Master Account Modal (Item 5 Part B) */}
      {isCcAccModalOpen && (
        <Modal
          isOpen={true}
          onClose={() => !isCcAccSubmitting && setIsCcAccModalOpen(false)}
          title={editingCcAcc ? (isAr ? "تعديل حساب مركز تكلفة رئيسي" : "Edit Master Center") : (isAr ? "إضافة حساب مركز تكلفة رئيسي جديد" : "New Master Center")}
          maxWidth="md"
        >
          <form onSubmit={handleSaveCcAcc} className="space-y-4 text-xs">
            {ccAccError && (
              <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{ccAccError}</span>
              </div>
            )}

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "كود الحساب *" : "Code *"}</label>
              <input
                type="text"
                required
                value={ccAccCode}
                onChange={(e) => setCcAccCode(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)] font-bold"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "طبيعة مركز التكلفة *" : "Nature Type *"}</label>
              <select
                value={ccAccType}
                onChange={(e) => setCcAccType(e.target.value as CostCenterType)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-bold"
              >
                <option value="expense">{isAr ? "مصروف (Expense)" : "Expense"}</option>
                <option value="revenue">{isAr ? "إيراد (Revenue)" : "Revenue"}</option>
                <option value="asset">{isAr ? "أصل (Asset)" : "Asset"}</option>
                <option value="liability">{isAr ? "التزامات (Liability)" : "Liability"}</option>
              </select>
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم الحساب (عربي) *" : "Name (AR) *"}</label>
              <input
                type="text"
                required
                placeholder={isAr ? "مثال: مصاريف التسويق والترويج" : "e.g. Marketing"}
                value={ccAccNameAr}
                onChange={(e) => setCcAccNameAr(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] font-bold"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم الحساب (إنجليزي)" : "Name (EN)"}</label>
              <input
                type="text"
                value={ccAccNameEn}
                onChange={(e) => setCcAccNameEn(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                disabled={isCcAccSubmitting}
                onClick={() => setIsCcAccModalOpen(false)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] cursor-pointer disabled:opacity-50"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={isCcAccSubmitting}
                className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer disabled:opacity-50"
              >
                {isCcAccSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isAr ? "جاري الحفظ..." : "Saving..."}</span>
                  </>
                ) : (
                  <span>{isAr ? "حفظ الحساب" : "Save Account"}</span>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
