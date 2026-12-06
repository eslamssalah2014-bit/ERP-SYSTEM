"use client";

import React, { useState, useMemo } from "react";
import { useERP } from "@/context/erp-context";
import { User, UserRole } from "@/types/erp";
import Modal from "@/components/ui/Modal";
import {
  ERP_MODULES_PERMISSIONS,
  getAllPermissionKeys,
  getDefaultRolePermissions,
  PERMISSION_ACTIONS,
} from "@/lib/permissions-schema";
import {
  Users,
  Plus,
  PencilSimple as Edit,
  Trash as Trash2,
  Shield,
  Key,
  MagnifyingGlass as Search,
  Check,
  CheckSquare,
  Square,
  CircleNotch as Loader2,
  WarningCircle as AlertCircle,
  UserCheck,
  UserMinus as UserX,
  Copy,
  ShieldCheck,
} from "@phosphor-icons/react";

export default function UserManagementSection({ isAr }: { isAr: boolean }) {
  const {
    organization,
    users,
    userPermissions,
    addUser,
    updateUser,
    deleteUser,
    resetUserPassword,
    saveUserPermissions,
    branches,
    currentUser,
    isPlatformAdmin,
    showToast,
  } = useERP();

  // Search filter
  const [searchQuery, setSearchQuery] = useState("");

  // Create User Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState<UserRole>("accountant");
  const [newUserBranchId, setNewUserBranchId] = useState("");
  const [newUserIsActive, setNewUserIsActive] = useState(true);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);

  // Edit User Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState<UserRole>("accountant");
  const [editBranchId, setEditBranchId] = useState("");
  const [editIsActive, setEditIsActive] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);

  // Reset Password Modal State
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [passwordTargetUser, setPasswordTargetUser] = useState<User | null>(null);
  const [newPasswordVal, setNewPasswordVal] = useState("");
  const [confirmPasswordVal, setConfirmPasswordVal] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);

  // Permissions Matrix Modal State
  const [isPermModalOpen, setIsPermModalOpen] = useState(false);
  const [permTargetUser, setPermTargetUser] = useState<User | null>(null);
  const [selectedPerms, setSelectedPerms] = useState<Set<string>>(new Set());
  const [isSavingPerms, setIsSavingPerms] = useState(false);

  // Filter users
  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(u =>
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  }, [users, searchQuery]);

  // Open Create Modal
  const handleOpenCreate = () => {
    setNewUserName("");
    setNewUserEmail("");
    setNewUserPassword("");
    setNewUserRole("accountant");
    setNewUserBranchId(branches[0]?.id || "");
    setNewUserIsActive(true);
    setCreateError(null);
    setIsCreateModalOpen(true);
  };

  // Submit Create User
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const trimmedName = newUserName.trim();
    const trimmedEmail = newUserEmail.trim().toLowerCase();
    if (!trimmedName) {
      setCreateError(isAr ? "يرجى إدخال اسم الموظف" : "Please enter employee name");
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setCreateError(isAr ? "يرجى إدخال بريد إلكتروني صحيح" : "Please enter a valid email address");
      return;
    }
    if (!newUserPassword || newUserPassword.length < 6) {
      setCreateError(isAr ? "كلمة المرور يجب أن لا تقل عن 6 أحرف" : "Password must be at least 6 characters");
      return;
    }

    setIsSubmittingCreate(true);
    try {
      const defaultPerms = getDefaultRolePermissions(newUserRole);
      await addUser({
        organizationId: organization.id,
        name: trimmedName,
        email: trimmedEmail,
        password: newUserPassword,
        role: newUserRole,
        branchId: newUserBranchId || undefined,
        isActive: newUserIsActive,
        permissions: defaultPerms,
      });
      setIsCreateModalOpen(false);
    } catch (err: any) {
      setCreateError(err.message || (isAr ? "فشل إنشاء المستخدم" : "Failed to create user"));
    } finally {
      setIsSubmittingCreate(false);
    }
  };

  // Open Edit Modal
  const handleOpenEdit = (user: User) => {
    setEditingUser(user);
    setEditName(user.name);
    setEditEmail(user.email);
    setEditRole(user.role);
    setEditBranchId(user.branchId || "");
    setEditIsActive(user.isActive);
    setEditError(null);
    setIsEditModalOpen(true);
  };

  // Submit Edit User
  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError(null);

    const trimmedName = editName.trim();
    const trimmedEmail = editEmail.trim().toLowerCase();
    if (!trimmedName) {
      setEditError(isAr ? "يرجى إدخال اسم الموظف" : "Please enter employee name");
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setEditError(isAr ? "يرجى إدخال بريد إلكتروني صحيح" : "Please enter a valid email address");
      return;
    }

    setIsSubmittingEdit(true);
    try {
      await updateUser(editingUser.id, {
        name: trimmedName,
        email: trimmedEmail,
        role: editRole,
        branchId: editBranchId || undefined,
        isActive: editIsActive,
      });
      setIsEditModalOpen(false);
    } catch (err: any) {
      setEditError(err.message || (isAr ? "فشل تحديث بيانات المستخدم" : "Failed to update user"));
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  // Open Password Modal
  const handleOpenPasswordReset = (user: User) => {
    setPasswordTargetUser(user);
    setNewPasswordVal("");
    setConfirmPasswordVal("");
    setPasswordError(null);
    setIsPasswordModalOpen(true);
  };

  // Submit Password Reset
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordTargetUser) return;
    setPasswordError(null);

    if (!newPasswordVal || newPasswordVal.length < 6) {
      setPasswordError(isAr ? "كلمة المرور يجب أن لا تقل عن 6 خانات" : "Password must be at least 6 characters");
      return;
    }
    if (newPasswordVal !== confirmPasswordVal) {
      setPasswordError(isAr ? "كلمة المرور وتأكيدها غير متطابقين" : "Passwords do not match");
      return;
    }

    setIsSubmittingPassword(true);
    try {
      await resetUserPassword(passwordTargetUser.id, newPasswordVal);
      setIsPasswordModalOpen(false);
    } catch (err: any) {
      setPasswordError(err.message || (isAr ? "فشل إعادة تعيين كلمة المرور" : "Failed to reset password"));
    } finally {
      setIsSubmittingPassword(false);
    }
  };

  // Open Permissions Matrix Modal
  const handleOpenPermissions = (user: User) => {
    setPermTargetUser(user);
    const existing = userPermissions[user.id] || user.permissions || getDefaultRolePermissions(user.role);
    setSelectedPerms(new Set(existing));
    setIsPermModalOpen(true);
  };

  // Toggle a single permission
  const handleTogglePerm = (permKey: string) => {
    setSelectedPerms(prev => {
      const next = new Set(prev);
      if (next.has(permKey)) {
        next.delete(permKey);
      } else {
        next.add(permKey);
      }
      return next;
    });
  };

  // Toggle all permissions for an entire module
  const handleToggleModuleAll = (moduleId: string) => {
    const mod = ERP_MODULES_PERMISSIONS.find(m => m.id === moduleId);
    if (!mod) return;

    const moduleKeys: string[] = [];
    mod.submodules.forEach(sub => {
      sub.actions.forEach(act => {
        moduleKeys.push(`${mod.id}.${sub.id}.${act}`);
      });
    });

    const allSelected = moduleKeys.every(k => selectedPerms.has(k));

    setSelectedPerms(prev => {
      const next = new Set(prev);
      if (allSelected) {
        moduleKeys.forEach(k => next.delete(k));
      } else {
        moduleKeys.forEach(k => next.add(k));
      }
      return next;
    });
  };

  // Apply Role Template
  const handleApplyRoleTemplate = (role: UserRole) => {
    const templatePerms = getDefaultRolePermissions(role);
    setSelectedPerms(new Set(templatePerms));
    showToast(isAr ? `تم تطبيق قالب صلاحيات: ${getRoleBadge(role).label}` : `Applied ${role} permissions template`, "info");
  };

  // Save Permissions Matrix
  const handleSavePermissions = async () => {
    if (!permTargetUser) return;
    setIsSavingPerms(true);
    try {
      const permsArray = Array.from(selectedPerms);
      await saveUserPermissions(permTargetUser.id, permsArray);
      setIsPermModalOpen(false);
    } catch (err: any) {
      showToast(err.message || (isAr ? "فشل حفظ الصلاحيات" : "Failed to save permissions"), "error");
    } finally {
      setIsSavingPerms(false);
    }
  };

  // Handle Delete User
  const handleDeleteUser = async (user: User) => {
    if (user.id === currentUser.id) {
      alert(isAr ? "لا يمكنك حذف حسابك الحالي المسجل به الدخول" : "You cannot delete your own logged-in account");
      return;
    }
    if (user.role === "super_admin") {
      alert(isAr ? "لا يمكن حذف مدير النظام الأعلى لحماية إدارة النظام" : "Cannot delete super administrator");
      return;
    }

    if (!confirm(isAr ? `هل أنت متأكد من حذف المستخدم [${user.name}]؟` : `Are you sure you want to delete user ${user.name}?`)) {
      return;
    }

    try {
      await deleteUser(user.id);
    } catch (err: any) {
      showToast(err.message || (isAr ? "فشل حذف المستخدم" : "Failed to delete user"), "error");
    }
  };

  // Helper for Role labels and styles
  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case "super_admin":
        return {
          label: isPlatformAdmin
            ? (isAr ? "مدير نظام أعلى" : "Super Admin")
            : (isAr ? "مدير الشركة" : "Company Admin"),
          color: "bg-[var(--brand-subtle)] text-[var(--brand)] border-[var(--border-strong)]",
        };
      case "tenant_admin":
        return { label: isAr ? "مدير الشركة" : "Company Admin", color: "bg-[var(--brand-subtle)] text-[var(--brand)] border-[var(--border-strong)]" };
      case "accountant":
        return { label: isAr ? "محاسب مالي" : "Accountant", color: "bg-[var(--positive-subtle)] text-[var(--positive)] border-[var(--border-strong)]" };
      case "inventory_manager":
        return { label: isAr ? "مسؤول مستودعات" : "Inventory Mgr", color: "bg-[var(--warning-subtle)] text-[var(--warning)] border-[var(--warning)]" };
      case "sales_rep":
        return { label: isAr ? "مندوب مبيعات" : "Sales Rep", color: "bg-[var(--brand-subtle)] text-[var(--brand)] border-[var(--border-strong)]" };
      case "cashier":
        return { label: isAr ? "أمين صندوق" : "Cashier", color: "bg-[var(--brand-subtle)] text-[var(--brand)] border-[var(--border-strong)]" };
      default:
        return { label: role, color: "bg-[var(--bg-subtle)] text-[var(--text-primary)] border-[var(--border-strong)]" };
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard?.writeText(text);
    showToast(isAr ? "تم نسخ المعرّف إلى الحافظة" : "Copied ID to clipboard", "success");
  };

  return (
    <div className="space-y-6">
      {/* Top Banner and Actions */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] p-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Users className="w-5 h-5 text-[var(--brand)]" />
              <span>{isAr ? "سجل الموظفين والمستخدمين وإدارة الصلاحيات (RBAC)" : "User Management & Role-Based Access Control"}</span>
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {isAr
                ? "إدارة حسابات الموظفين، تعيين الأدوار الوظيفية، منح صلاحيات الوصول الدقيقة للأقسام والشاشات، وإعادة تعيين كلمات المرور بشكل آمن"
                : "Manage employee accounts, assign roles, configure granular module permissions, and securely reset passwords"}
            </p>
          </div>

          <button
            onClick={handleOpenCreate}
            className="flex items-center gap-2 px-4 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? "إضافة مستخدم جديد" : "Add New User"}</span>
          </button>
        </div>

        {/* Filter bar */}
        <div className="mt-4 pt-4 border-t border-[var(--border)] flex items-center justify-between gap-4 flex-wrap">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute start-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={isAr ? "بحث بالاسم، البريد، أو الدور الوظيفي..." : "Search by name, email, or role..."}
              className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] ps-9 pe-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)]"
            />
          </div>

          <div className="text-xs text-[var(--text-secondary)]">
            <span>{isAr ? "إجمالي المستخدمين:" : "Total Users:"} </span>
            <span className="font-bold text-[var(--text-primary)]">{filteredUsers.length}</span>
          </div>
        </div>
      </div>

      {/* Users Registry Table */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border)] text-[var(--text-secondary)] font-bold">
              <tr>
                <th className="py-3.5 px-4 text-start">{isAr ? "الموظف / المستخدم" : "Employee / User"}</th>
                <th className="py-3.5 px-4 text-start">{isAr ? "البريد الإلكتروني" : "Email"}</th>
                <th className="py-3.5 px-4 text-start">{isAr ? "معرّف الحساب (Auth ID)" : "Auth ID"}</th>
                <th className="py-3.5 px-4 text-start">{isAr ? "الدور الوظيفي" : "Role"}</th>
                <th className="py-3.5 px-4 text-start">{isAr ? "الحالة" : "Status"}</th>
                <th className="py-3.5 px-4 text-start">{isAr ? "الصلاحيات الممنوحة" : "Permissions"}</th>
                <th className="py-3.5 px-4 text-start">{isAr ? "تاريخ الإنشاء" : "Created At"}</th>
                <th className="py-3.5 px-4 text-center">{isAr ? "الإجراءات" : "Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[var(--text-secondary)]">
                    {isAr ? "لا يوجد مستخدمون يطابقون معايير البحث" : "No users found matching search criteria"}
                  </td>
                </tr>
              ) : (
                filteredUsers.map(user => {
                  const roleBadge = getRoleBadge(user.role);
                  const userPerms = userPermissions[user.id] || user.permissions || [];
                  const isSuper = user.role === "super_admin" || user.role === "tenant_admin";

                  return (
                    <tr key={user.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      {/* Name & Avatar */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)] font-bold flex items-center justify-center shrink-0">
                            {user.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                              <span>{user.name}</span>
                              {user.id === currentUser.id && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]">
                                  {isAr ? "حسابك الحالي" : "You"}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)]">{user.email}</div>
                          </div>
                        </div>
                      </td>

                      {/* Email */}
                      <td className="py-3.5 px-4 text-[var(--text-primary)] font-mono text-[11px]">{user.email}</td>

                      {/* Auth ID */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] text-[var(--text-secondary)] max-w-[120px] truncate" title={user.id}>
                            {user.id}
                          </span>
                          <button
                            onClick={() => copyToClipboard(user.id)}
                            title={isAr ? "نسخ المعرف" : "Copy ID"}
                            className="p-1 hover:bg-[var(--bg-subtle)] rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                      </td>

                      {/* Role Badge */}
                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-bold border ${roleBadge.color}`}>
                          {roleBadge.label}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        {user.isActive ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-[var(--positive-subtle)] text-[var(--positive)] border border-[var(--border-strong)]">
                            <UserCheck className="w-3 h-3" />
                            <span>{isAr ? "نشط" : "Active"}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-[var(--negative-subtle)] text-[var(--negative)] border border-[var(--negative)]">
                            <UserX className="w-3 h-3" />
                            <span>{isAr ? "معطل" : "Inactive"}</span>
                          </span>
                        )}
                      </td>

                      {/* Permissions Summary */}
                      <td className="py-3.5 px-4">
                        {isSuper ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--brand)]">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>{isAr ? "كامل الصلاحيات" : "Full Access"}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--brand)]">
                            <Shield className="w-3.5 h-3.5" />
                            <span>{isAr ? `${userPerms.length} صلاحية مخصصة` : `${userPerms.length} perms`}</span>
                          </span>
                        )}
                      </td>

                      {/* Created Date */}
                      <td className="py-3.5 px-4 text-[var(--text-secondary)] text-[11px]">
                        {user.createdAt ? new Date(user.createdAt).toLocaleDateString(isAr ? "ar-EG" : "en-US") : "—"}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* Permissions Matrix Button */}
                          <button
                            onClick={() => handleOpenPermissions(user)}
                            title={isAr ? "تخصيص الصلاحيات" : "Configure Permissions"}
                            className="p-1.5 bg-[var(--brand-subtle)] hover:bg-[var(--brand-subtle)] text-[var(--brand)] hover:text-[var(--brand)] border border-[var(--border-strong)] rounded-lg transition-colors cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5" />
                          </button>

                          {/* Password Reset Button */}
                          <button
                            onClick={() => handleOpenPasswordReset(user)}
                            title={isAr ? "إعادة تعيين كلمة المرور" : "Reset Password"}
                            className="p-1.5 bg-[var(--warning-subtle)] hover:bg-[var(--warning-subtle)] text-[var(--warning)] hover:text-[var(--warning)] border border-[var(--warning)] rounded-lg transition-colors cursor-pointer"
                          >
                            <Key className="w-3.5 h-3.5" />
                          </button>

                          {/* Edit User Button */}
                          <button
                            onClick={() => handleOpenEdit(user)}
                            title={isAr ? "تعديل البيانات" : "Edit User"}
                            className="p-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:text-[var(--text-primary)] rounded-lg transition-colors cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete User Button */}
                          {user.role !== "super_admin" && user.id !== currentUser.id && (
                            <button
                              onClick={() => handleDeleteUser(user)}
                              title={isAr ? "حذف المستخدم" : "Delete User"}
                              className="p-1.5 bg-[var(--negative-subtle)] hover:bg-[var(--negative-subtle)] text-[var(--negative)] hover:text-[var(--negative)] border border-[var(--negative)] rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ============================================================ */}
      {/* MODAL 1: CREATE USER */}
      {/* ============================================================ */}
      {isCreateModalOpen && (
        <Modal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          title={isAr ? "إضافة موظف / مستخدم جديد" : "Create New Employee / User"}
          maxWidth="md"
        >
          <form onSubmit={handleCreateUser} className="space-y-4 text-xs">
            {createError && (
              <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "اسم الموظف / المستخدم *" : "Employee Name *"}</label>
              <input
                type="text"
                required
                value={newUserName}
                onChange={e => setNewUserName(e.target.value)}
                placeholder={isAr ? "مثال: أحمد عبد الله" : "e.g. John Doe"}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "البريد الإلكتروني للولوج *" : "Login Email *"}</label>
              <input
                type="email"
                required
                value={newUserEmail}
                onChange={e => setNewUserEmail(e.target.value)}
                placeholder="user@company.com"
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "كلمة المرور الابتدائية *" : "Initial Password *"}</label>
              <input
                type="password"
                required
                minLength={6}
                value={newUserPassword}
                onChange={e => setNewUserPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
              <p className="text-[10px] text-[var(--text-secondary)] mt-1">
                {isAr ? "سيتم تشفير كلمة المرور وتفعيل الحساب مباشرة" : "Password is encrypted securely"}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "الدور الوظيفي" : "Role"}</label>
                <select
                  value={newUserRole}
                  onChange={e => setNewUserRole(e.target.value as UserRole)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] cursor-pointer"
                >
                  <option value="accountant">{isAr ? "محاسب مالي" : "Accountant"}</option>
                  <option value="inventory_manager">{isAr ? "مسؤول مستودعات" : "Inventory Manager"}</option>
                  <option value="sales_rep">{isAr ? "مندوب مبيعات" : "Sales Rep"}</option>
                  <option value="cashier">{isAr ? "أمين صندوق / كاشير" : "Cashier"}</option>
                  <option value="tenant_admin">{isAr ? "مدير الشركة" : "Company Admin"}</option>
                  {isPlatformAdmin && (
                    <option value="super_admin">{isAr ? "مدير نظام أعلى" : "Super Admin"}</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "الفرع المخصص" : "Branch"}</label>
                <select
                  value={newUserBranchId}
                  onChange={e => setNewUserBranchId(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] cursor-pointer"
                >
                  <option value="">{isAr ? "جميع الفروع" : "All Branches"}</option>
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.nameAr || b.nameEn}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="newUserIsActive"
                checked={newUserIsActive}
                onChange={e => setNewUserIsActive(e.target.checked)}
                className="w-4 h-4 rounded border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--brand)] focus:ring-0 cursor-pointer"
              />
              <label htmlFor="newUserIsActive" className="text-[var(--text-primary)] font-bold cursor-pointer">
                {isAr ? "تفعيل الحساب فوراً للعمل" : "Account is active"}
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                disabled={isSubmittingCreate}
                onClick={() => setIsCreateModalOpen(false)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] cursor-pointer disabled:opacity-50"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={isSubmittingCreate}
                className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSubmittingCreate ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isAr ? "جاري الإنشاء..." : "Creating..."}</span>
                  </>
                ) : (
                  <span>{isAr ? "إنشاء المستخدم" : "Create User"}</span>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ============================================================ */}
      {/* MODAL 2: EDIT USER */}
      {/* ============================================================ */}
      {isEditModalOpen && editingUser && (
        <Modal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          title={isAr ? `تعديل بيانات المستخدم: ${editingUser.name}` : `Edit User: ${editingUser.name}`}
          maxWidth="md"
        >
          <form onSubmit={handleUpdateUser} className="space-y-4 text-xs">
            {editError && (
              <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "اسم الموظف / المستخدم *" : "Employee Name *"}</label>
              <input
                type="text"
                required
                value={editName}
                onChange={e => setEditName(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "البريد الإلكتروني *" : "Email *"}</label>
              <input
                type="email"
                required
                value={editEmail}
                onChange={e => setEditEmail(e.target.value)}
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "الدور الوظيفي" : "Role"}</label>
                <select
                  value={editRole}
                  onChange={e => setEditRole(e.target.value as UserRole)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] cursor-pointer"
                >
                  <option value="accountant">{isAr ? "محاسب مالي" : "Accountant"}</option>
                  <option value="inventory_manager">{isAr ? "مسؤول مستودعات" : "Inventory Manager"}</option>
                  <option value="sales_rep">{isAr ? "مندوب مبيعات" : "Sales Rep"}</option>
                  <option value="cashier">{isAr ? "أمين صندوق / كاشير" : "Cashier"}</option>
                  <option value="tenant_admin">{isAr ? "مدير الشركة" : "Company Admin"}</option>
                  {isPlatformAdmin && (
                    <option value="super_admin">{isAr ? "مدير نظام أعلى" : "Super Admin"}</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "الفرع المخصص" : "Branch"}</label>
                <select
                  value={editBranchId}
                  onChange={e => setEditBranchId(e.target.value)}
                  className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] cursor-pointer"
                >
                  <option value="">{isAr ? "جميع الفروع" : "All Branches"}</option>
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.nameAr || b.nameEn}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="editIsActive"
                checked={editIsActive}
                onChange={e => setEditIsActive(e.target.checked)}
                className="w-4 h-4 rounded border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--brand)] focus:ring-0 cursor-pointer"
              />
              <label htmlFor="editIsActive" className="text-[var(--text-primary)] font-bold cursor-pointer">
                {isAr ? "حساب نشط ومفعل" : "Account Active"}
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                disabled={isSubmittingEdit}
                onClick={() => setIsEditModalOpen(false)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] cursor-pointer disabled:opacity-50"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={isSubmittingEdit}
                className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSubmittingEdit ? (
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

      {/* ============================================================ */}
      {/* MODAL 3: RESET PASSWORD */}
      {/* ============================================================ */}
      {isPasswordModalOpen && passwordTargetUser && (
        <Modal
          isOpen={isPasswordModalOpen}
          onClose={() => setIsPasswordModalOpen(false)}
          title={isAr ? `إعادة تعيين كلمة المرور: ${passwordTargetUser.name}` : `Reset Password: ${passwordTargetUser.name}`}
          maxWidth="md"
        >
          <form onSubmit={handleResetPassword} className="space-y-4 text-xs">
            {passwordError && (
              <div className="p-3 bg-[var(--negative-subtle)] border border-[var(--negative)] rounded-[var(--radius-sm)] text-[var(--negative)] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            <div className="p-3 bg-[var(--brand-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-[var(--brand)] text-[11px] leading-relaxed">
              {isAr
                ? "يتم تشفير وتحديث كلمة المرور مباشرة عبر مزود الهوية والمصادقة (Supabase Auth) دون تخزين كلمات المرور بصيغة نصية في قاعدة البيانات."
                : "Password is securely updated via Supabase Auth without storing plaintext credentials."}
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "كلمة المرور الجديدة *" : "New Password *"}</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPasswordVal}
                onChange={e => setNewPasswordVal(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-bold mb-1">{isAr ? "تأكيد كلمة المرور الجديدة *" : "Confirm New Password *"}</label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPasswordVal}
                onChange={e => setConfirmPasswordVal(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                disabled={isSubmittingPassword}
                onClick={() => setIsPasswordModalOpen(false)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] cursor-pointer disabled:opacity-50"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={isSubmittingPassword}
                className="flex items-center gap-2 px-5 py-2 bg-[var(--warning)] hover:opacity-90 text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSubmittingPassword ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isAr ? "جاري التحديث..." : "Updating..."}</span>
                  </>
                ) : (
                  <span>{isAr ? "تحديث كلمة المرور" : "Update Password"}</span>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ============================================================ */}
      {/* MODAL 4: GRANULAR PERMISSIONS MATRIX (FULL RBAC) */}
      {/* ============================================================ */}
      {isPermModalOpen && permTargetUser && (
        <Modal
          isOpen={isPermModalOpen}
          onClose={() => setIsPermModalOpen(false)}
          title={isAr ? `مصفوفة الصلاحيات التفصيلية: ${permTargetUser.name}` : `Permissions Matrix: ${permTargetUser.name}`}
          maxWidth="4xl"
        >
          <div className="space-y-6 text-xs max-h-[75vh] overflow-y-auto pe-1">
            {/* User Header in Modal */}
            <div className="bg-[var(--bg-subtle)] p-4 rounded-[var(--radius-md)] border border-[var(--border)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[var(--brand-subtle)] text-[var(--brand)] border border-[var(--border-strong)] font-bold flex items-center justify-center text-sm">
                  {permTargetUser.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="font-bold text-[var(--text-primary)] text-sm">{permTargetUser.name}</div>
                  <div className="text-[var(--text-secondary)] text-xs">{permTargetUser.email}</div>
                </div>
              </div>

              {/* Quick Template Apply */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-[var(--text-secondary)] font-bold me-1">{isAr ? "قوالب سريعة:" : "Templates:"}</span>
                <button
                  type="button"
                  onClick={() => handleApplyRoleTemplate("super_admin")}
                  className="px-2.5 py-1 bg-[var(--brand-subtle)] hover:bg-[var(--brand-hover)] text-[var(--brand)] border border-[var(--border-strong)] rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  {isAr ? "مدير عام" : "Admin"}
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyRoleTemplate("accountant")}
                  className="px-2.5 py-1 bg-[var(--positive-subtle)] hover:bg-[var(--brand-hover)] text-[var(--positive)] border border-[var(--border-strong)] rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  {isAr ? "محاسب" : "Accountant"}
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyRoleTemplate("inventory_manager")}
                  className="px-2.5 py-1 bg-[var(--warning-subtle)] hover:opacity-90 text-[var(--warning)] border border-[var(--warning)] rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  {isAr ? "مستودعات" : "Inventory"}
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyRoleTemplate("sales_rep")}
                  className="px-2.5 py-1 bg-[var(--brand-subtle)] hover:bg-[var(--brand-hover)] text-[var(--brand)] border border-[var(--border-strong)] rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  {isAr ? "مبيعات" : "Sales"}
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyRoleTemplate("cashier")}
                  className="px-2.5 py-1 bg-[var(--brand-subtle)] hover:bg-[var(--brand-hover)] text-[var(--brand)] border border-[var(--border-strong)] rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  {isAr ? "كاشير" : "Cashier"}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPerms(new Set())}
                  className="px-2.5 py-1 bg-[var(--negative-subtle)] hover:opacity-90 text-[var(--negative)] border border-[var(--negative)] rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  {isAr ? "تفريغ الكل" : "Clear All"}
                </button>
              </div>
            </div>

            {/* Modules Grid */}
            <div className="space-y-4">
              {ERP_MODULES_PERMISSIONS.map(mod => {
                const moduleKeys: string[] = [];
                mod.submodules.forEach(sub => {
                  sub.actions.forEach(act => {
                    moduleKeys.push(`${mod.id}.${sub.id}.${act}`);
                  });
                });
                const selectedCount = moduleKeys.filter(k => selectedPerms.has(k)).length;
                const isAllSelected = moduleKeys.length > 0 && selectedCount === moduleKeys.length;

                return (
                  <div key={mod.id} className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
                    {/* Module Header with Toggle All */}
                    <div className="bg-[var(--bg-surface)] px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[var(--text-primary)] text-xs">{isAr ? mod.nameAr : mod.nameEn}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)]">
                          {selectedCount} / {moduleKeys.length}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleModuleAll(mod.id)}
                        className="flex items-center gap-1.5 text-[11px] text-[var(--brand)] hover:text-[var(--brand)] font-bold cursor-pointer"
                      >
                        {isAllSelected ? (
                          <>
                            <CheckSquare className="w-3.5 h-3.5" />
                            <span>{isAr ? "إلغاء تحديد القسم" : "Deselect Section"}</span>
                          </>
                        ) : (
                          <>
                            <Square className="w-3.5 h-3.5" />
                            <span>{isAr ? "تحديد كل القسم" : "Select All Section"}</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Submodules Table */}
                    <div className="p-3 overflow-x-auto">
                      <table className="w-full text-start text-[11px]">
                        <thead>
                          <tr className="text-[var(--text-secondary)] border-b border-[var(--border)]">
                            <th className="py-2 px-3 text-start">{isAr ? "الشاشة / الوظيفة" : "Submodule"}</th>
                            {PERMISSION_ACTIONS.map(act => (
                              <th key={act.id} className="py-2 px-2 text-center font-normal">
                                {isAr ? act.nameAr : act.nameEn}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                          {mod.submodules.map(sub => (
                            <tr key={sub.id} className="hover:bg-[var(--bg-subtle)]">
                              <td className="py-2 px-3 font-semibold text-[var(--text-primary)]">
                                {isAr ? sub.nameAr : sub.nameEn}
                              </td>
                              {PERMISSION_ACTIONS.map(act => {
                                const isSupported = sub.actions.includes(act.id);
                                if (!isSupported) {
                                  return (
                                    <td key={act.id} className="py-2 px-2 text-center text-[var(--text-secondary)]">
                                      —
                                    </td>
                                  );
                                }
                                const permKey = `${mod.id}.${sub.id}.${act.id}`;
                                const isChecked = selectedPerms.has(permKey);

                                return (
                                  <td key={act.id} className="py-2 px-2 text-center">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() => handleTogglePerm(permKey)}
                                      className="w-4 h-4 rounded border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--brand)] focus:ring-0 cursor-pointer"
                                    />
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Actions */}
            <div className="flex items-center justify-between pt-4 border-t border-[var(--border)] sticky bottom-0 bg-[var(--bg-surface)] py-3 -mb-2">
              <div className="text-xs text-[var(--text-secondary)]">
                <span>{isAr ? "إجمالي الصلاحيات المختارة:" : "Total Selected Permissions:"} </span>
                <span className="font-bold text-[var(--brand)]">{selectedPerms.size}</span>
                <span> / {getAllPermissionKeys().length}</span>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={isSavingPerms}
                  onClick={() => setIsPermModalOpen(false)}
                  className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-bold rounded-[var(--radius-sm)] cursor-pointer disabled:opacity-50"
                >
                  {isAr ? "إلغاء" : "Cancel"}
                </button>
                <button
                  type="button"
                  disabled={isSavingPerms}
                  onClick={handleSavePermissions}
                  className="flex items-center gap-2 px-6 py-2 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-[var(--brand-on)] font-bold rounded-[var(--radius-sm)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isSavingPerms ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{isAr ? "جاري الحفظ..." : "Saving..."}</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>{isAr ? "حفظ واعتماد الصلاحيات" : "Save Permissions"}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
