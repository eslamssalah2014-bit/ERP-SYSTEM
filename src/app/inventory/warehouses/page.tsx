"use client";

import React, { useState } from "react";
import { useERP } from "@/context/erp-context";
import { formatCurrency } from "@/lib/utils";
import Modal from "@/components/ui/Modal";
import TableSkeleton from "@/components/ui/TableSkeleton";
import { Warehouse } from "@/types/erp";
import {
  Warehouse as WarehouseIcon,
  Plus,
  MapPin,
  User,
  Phone,
  Stack as Boxes,
  CurrencyDollar as DollarSign,
  PencilSimple as Edit,
  Trash as Trash2,
  Warning as AlertTriangle,
  CircleNotch as Loader2,
  WarningCircle as AlertCircle,
} from "@phosphor-icons/react";

export default function WarehousesPage() {
  const {
    warehouses, products, branches, addWarehouse, updateWarehouse,
    deleteWarehouse, organization, locale, showToast, isLoadingData
  } = useERP();
  const isAr = locale === "ar";

  // Add Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [code, setCode] = useState("");
  const [location, setLocation] = useState("");
  const [managerName, setManagerName] = useState("");
  const [managerPhone, setManagerPhone] = useState("");
  const [branchId, setBranchId] = useState(branches[0]?.id || "");
  const [isDefault, setIsDefault] = useState(false);

  // Edit / Delete Modal State
  const [editWarehouse, setEditWarehouse] = useState<Warehouse | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Edit Form State
  const [editNameAr, setEditNameAr] = useState("");
  const [editNameEn, setEditNameEn] = useState("");
  const [editCode, setEditCode] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editManagerName, setEditManagerName] = useState("");
  const [editManagerPhone, setEditManagerPhone] = useState("");
  const [editIsDefault, setEditIsDefault] = useState(false);

  const handleCreateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!nameAr || !code) {
      setFormError(isAr ? "يرجى كتابة اسم وكود المستودع" : "Please enter warehouse name and code");
      return;
    }

    setIsSubmitting(true);
    try {
      await addWarehouse({
        organizationId: organization.id,
        branchId: branchId || branches[0]?.id || "00000000-0000-0000-0000-000000000002",
        code,
        nameAr,
        nameEn: nameEn || nameAr,
        location,
        managerName,
        managerPhone,
        isDefault,
      });

      setIsAddModalOpen(false);
      setNameAr("");
      setNameEn("");
      setCode("");
      setLocation("");
      setManagerName("");
      setManagerPhone("");
      setIsDefault(false);
    } catch (err: any) {
      console.error("Failed to add warehouse:", err);
      const errMsg = err?.message || (isAr ? "فشل حفظ المستودع" : "Failed to add warehouse");
      setFormError(errMsg);
      showToast(errMsg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenEdit = (wh: Warehouse) => {
    setFormError(null);
    setEditWarehouse(wh);
    setEditNameAr(wh.nameAr);
    setEditNameEn(wh.nameEn);
    setEditCode(wh.code);
    setEditLocation(wh.location || "");
    setEditManagerName(wh.managerName || "");
    setEditManagerPhone(wh.managerPhone || "");
    setEditIsDefault(Boolean(wh.isDefault));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editWarehouse) return;
    setFormError(null);
    setIsSubmitting(true);

    try {
      await updateWarehouse(editWarehouse.id, {
        nameAr: editNameAr,
        nameEn: editNameEn || editNameAr,
        code: editCode,
        location: editLocation,
        managerName: editManagerName,
        managerPhone: editManagerPhone,
        isDefault: editIsDefault,
      });

      setEditWarehouse(null);
    } catch (err: any) {
      console.error("Failed to update warehouse:", err);
      const errMsg = err?.message || (isAr ? "فشل تعديل بيانات المستودع" : "Failed to update warehouse");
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
      await deleteWarehouse(deleteTargetId);
      setDeleteTargetId(null);
    } catch (err: any) {
      console.error("Failed to delete warehouse:", err);
      showToast(err?.message || (isAr ? "فشل حذف المستودع" : "Failed to delete warehouse"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingData) {
    return <TableSkeleton rows={4} columns={5} summaryCards={0} isAr={isAr} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[var(--bg-surface)] p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <WarehouseIcon className="w-6 h-6 text-[var(--positive)]" />
            <span>{isAr ? "دليل المستودعات والمخازن اللوجستية" : "Warehouses & Stock Locations"}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {isAr ? "إدارة مواقع التخزين، مسؤولي المستودعات، ومتابعة الأرصدة التراكمية لكل مخزن" : "Multi-location warehouse setup and physical inventory management"}
          </p>
        </div>

        <button
          onClick={() => {
            setCode("WH-" + (warehouses.length + 1).toString().padStart(2, "0"));
            setIsAddModalOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-2.5 bg-[var(--brand)] hover:opacity-95 text-[var(--brand-on)] text-xs font-bold rounded-[var(--radius-sm)] transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>{isAr ? "إضافة مستودع جديد" : "Add Warehouse"}</span>
        </button>
      </div>

      {/* Warehouses Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {warehouses.map(wh => {
          const whProducts = products.filter(p => (p.warehouseStock?.[wh.id] || 0) > 0);
          const totalUnits = whProducts.reduce((sum, p) => sum + (p.warehouseStock?.[wh.id] || 0), 0);
          const totalValue = whProducts.reduce((sum, p) => sum + ((p.warehouseStock?.[wh.id] || 0) * p.costPrice), 0);

          return (
            <div key={wh.id} className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6 hover:border-[var(--border-strong)] transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-xs bg-[var(--positive-subtle)] text-[var(--positive)] px-2 py-0.5 rounded-lg border border-[var(--border-strong)]">
                      {wh.code}
                    </span>
                    {wh.isDefault && (
                      <span className="text-[10px] bg-[var(--bg-subtle)] text-[var(--text-primary)] px-2 py-0.5 rounded-full font-bold">
                        {isAr ? "المستودع الرئيسي" : "Default Hub"}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleOpenEdit(wh)}
                      title={isAr ? "تعديل المستودع" : "Edit"}
                      className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:text-[var(--text-primary)] transition-all"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setDeleteTargetId(wh.id)}
                      title={isAr ? "حذف المستودع" : "Delete"}
                      className="p-1.5 rounded-lg bg-[var(--negative-subtle)] hover:opacity-90 text-[var(--negative)] transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <h3 className="text-base font-bold text-[var(--text-primary)]">{isAr ? wh.nameAr : wh.nameEn}</h3>
                <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] mt-1">
                  <MapPin className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>{wh.location || (isAr ? "غير محدد" : "Not specified")}</span>
                </div>

                {wh.managerName && (
                  <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] mt-1">
                    <User className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                    <span>{wh.managerName} {wh.managerPhone ? `(${wh.managerPhone})` : ""}</span>
                  </div>
                )}
              </div>

              <div className="mt-6 pt-4 border-t border-[var(--border)] grid grid-cols-2 gap-3 bg-[var(--bg-subtle)] p-3 rounded-[var(--radius-md)]">
                <div>
                  <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "إجمالي القطع المخزنة" : "Total Units"}</span>
                  <span className="text-sm font-black text-[var(--text-primary)] font-mono">{totalUnits}</span>
                </div>
                <div>
                  <span className="text-[11px] text-[var(--text-secondary)] block">{isAr ? "قيمة البضاعة" : "Stock Value"}</span>
                  <span className="text-sm font-black text-[var(--positive)] font-mono">
                    {formatCurrency(totalValue, organization.currency, locale)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Warehouse Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSubmitting && setIsAddModalOpen(false)}
        title={isAr ? "إضافة مستودع تخزين جديد" : "Add Warehouse"}
      >
        <form onSubmit={handleCreateWarehouse} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم المستودع (عربي) *" : "Warehouse Name (AR) *"}</label>
              <input
                type="text"
                required
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "كود المستودع *" : "Code *"}</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "الموقع / العنوان الجغرافي" : "Location"}</label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم أمين المستودع" : "Manager Name"}</label>
              <input
                type="text"
                value={managerName}
                onChange={(e) => setManagerName(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "هاتف أمين المستودع" : "Manager Phone"}</label>
              <input
                type="text"
                value={managerPhone}
                onChange={(e) => setManagerPhone(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <input
              type="checkbox"
              id="isDefault"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="rounded bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--positive)] focus:ring-[var(--positive)]"
            />
            <label htmlFor="isDefault" className="text-[var(--text-primary)] font-semibold cursor-pointer">
              {isAr ? "تعيين كمستودع افتراضي للعمليات" : "Set as Default Warehouse"}
            </label>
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
                <span>{isAr ? "حفظ المستودع" : "Save Warehouse"}</span>
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Warehouse Modal */}
      {editWarehouse && (
        <Modal
          isOpen={true}
          onClose={() => !isSubmitting && setEditWarehouse(null)}
          title={isAr ? `تعديل مستودع (${editWarehouse.nameAr})` : `Edit Warehouse (${editWarehouse.nameEn})`}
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
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم المستودع (عربي) *" : "Warehouse Name (AR) *"}</label>
                <input
                  type="text"
                  required
                  value={editNameAr}
                  onChange={(e) => setEditNameAr(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "كود المستودع *" : "Code *"}</label>
                <input
                  type="text"
                  required
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--brand)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "الموقع / العنوان الجغرافي" : "Location"}</label>
              <input
                type="text"
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "اسم أمين المستودع" : "Manager Name"}</label>
                <input
                  type="text"
                  value={editManagerName}
                  onChange={(e) => setEditManagerName(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isAr ? "هاتف أمين المستودع" : "Manager Phone"}</label>
                <input
                  type="text"
                  value={editManagerPhone}
                  onChange={(e) => setEditManagerPhone(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] font-mono"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                id="editIsDefault"
                checked={editIsDefault}
                onChange={(e) => setEditIsDefault(e.target.checked)}
                className="rounded bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--positive)] focus:ring-[var(--positive)]"
              />
              <label htmlFor="editIsDefault" className="text-[var(--text-primary)] font-semibold cursor-pointer">
                {isAr ? "تعيين كمستودع افتراضي للعمليات" : "Set as Default Warehouse"}
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-[var(--border)]">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setEditWarehouse(null)}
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
          title={isAr ? "تأكيد حذف المستودع" : "Confirm Warehouse Deletion"}
          maxWidth="md"
        >
          <div className="space-y-4 text-xs">
            <div className="p-4 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-md)] flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[var(--negative)] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[var(--negative)] text-sm">{isAr ? "هل أنت متأكد من حذف هذا المستودع؟" : "Are you sure you want to delete this warehouse?"}</div>
                <div className="text-[var(--text-secondary)] text-[11px] mt-1">{isAr ? "سيتم حذف سجل المستودع وأرصدته من قاعدة البيانات." : "This will remove the warehouse record from the database."}</div>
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
