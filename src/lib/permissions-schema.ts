import { UserRole } from "@/types/erp";

export interface PermissionAction {
  id: "view" | "create" | "edit" | "delete" | "print" | "export" | "post";
  nameAr: string;
  nameEn: string;
}

export const PERMISSION_ACTIONS: PermissionAction[] = [
  { id: "view", nameAr: "عرض", nameEn: "View" },
  { id: "create", nameAr: "إضافة", nameEn: "Create" },
  { id: "edit", nameAr: "تعديل", nameEn: "Edit" },
  { id: "delete", nameAr: "حذف", nameEn: "Delete" },
  { id: "print", nameAr: "طباعة", nameEn: "Print" },
  { id: "export", nameAr: "تصدير", nameEn: "Export" },
  { id: "post", nameAr: "اعتماد / ترحيل", nameEn: "Post / Approve" },
];

export interface PermissionSubmodule {
  id: string;
  nameAr: string;
  nameEn: string;
  actions: Array<"view" | "create" | "edit" | "delete" | "print" | "export" | "post">;
}

export interface PermissionModule {
  id: string;
  nameAr: string;
  nameEn: string;
  icon?: string;
  submodules: PermissionSubmodule[];
}

export const ERP_MODULES_PERMISSIONS: PermissionModule[] = [
  {
    id: "sales",
    nameAr: "المبيعات والعملاء",
    nameEn: "Sales & Customers",
    submodules: [
      { id: "invoices", nameAr: "فواتير المبيعات", nameEn: "Sales Invoices", actions: ["view", "create", "edit", "delete", "print", "export"] },
      { id: "returns", nameAr: "مردودات المبيعات", nameEn: "Sales Returns", actions: ["view", "create", "edit", "delete", "print", "export"] },
      { id: "customers", nameAr: "سجل العملاء", nameEn: "Customer Registry", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "statements", nameAr: "كشوف الحسابات", nameEn: "Customer Statements", actions: ["view", "print", "export"] },
      { id: "reports", nameAr: "تقارير المبيعات", nameEn: "Sales Reports", actions: ["view", "print", "export"] },
    ],
  },
  {
    id: "purchases",
    nameAr: "المشتريات والموردين",
    nameEn: "Purchases & Suppliers",
    submodules: [
      { id: "invoices", nameAr: "فواتير المشتريات", nameEn: "Purchase Invoices", actions: ["view", "create", "edit", "delete", "print", "export"] },
      { id: "returns", nameAr: "مردودات المشتريات", nameEn: "Purchase Returns", actions: ["view", "create", "edit", "delete", "print", "export"] },
      { id: "suppliers", nameAr: "سجل الموردين", nameEn: "Supplier Registry", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "statements", nameAr: "كشوف حسابات الموردين", nameEn: "Supplier Statements", actions: ["view", "print", "export"] },
      { id: "reports", nameAr: "تقارير المشتريات", nameEn: "Purchase Reports", actions: ["view", "print", "export"] },
    ],
  },
  {
    id: "inventory",
    nameAr: "المخزون والمستودعات",
    nameEn: "Inventory & Warehouses",
    submodules: [
      { id: "products", nameAr: "دليل المنتجات والأصناف", nameEn: "Products Catalog", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "warehouses", nameAr: "سجل المستودعات والفروع", nameEn: "Warehouses Registry", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "movements", nameAr: "حركات المخزون والمناقلات", nameEn: "Stock Movements & Transfers", actions: ["view", "create", "delete", "export"] },
      { id: "kardex", nameAr: "كارت الصنف (Kardex)", nameEn: "Product Kardex", actions: ["view", "print", "export"] },
      { id: "valuation", nameAr: "تقييم المخزون وتسويات الجرد", nameEn: "Stock Valuation & Adjustments", actions: ["view", "create", "post", "export"] },
      { id: "reports", nameAr: "تقارير أرصدة المخزون", nameEn: "Inventory Balances Reports", actions: ["view", "print", "export"] },
    ],
  },
  {
    id: "accounting",
    nameAr: "المحاسبة العامة والقيود",
    nameEn: "General Accounting",
    submodules: [
      { id: "coa", nameAr: "دليل الحسابات (شجرة الحسابات)", nameEn: "Chart of Accounts", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "journal", nameAr: "قيود اليومية العامة", nameEn: "Journal Entries", actions: ["view", "create", "edit", "delete", "post", "print", "export"] },
      { id: "opening", nameAr: "القيد الافتتاحي والأرصدة", nameEn: "Opening Balance Entry", actions: ["view", "create", "edit", "post"] },
      { id: "trial_balance", nameAr: "ميزان المراجعة", nameEn: "Trial Balance", actions: ["view", "print", "export"] },
      { id: "financial_statements", nameAr: "القوائم المالية والختامية", nameEn: "Financial Statements", actions: ["view", "print", "export"] },
    ],
  },
  {
    id: "treasury",
    nameAr: "الخزينة والسيولة النقدية",
    nameEn: "Treasury & Cash",
    submodules: [
      { id: "accounts", nameAr: "حسابات الخزائن والبنوك", nameEn: "Treasuries & Bank Accounts", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "receipts", nameAr: "سندات القبض النقدي", nameEn: "Cash Receipts", actions: ["view", "create", "edit", "delete", "print", "export"] },
      { id: "payments", nameAr: "سندات الصرف النقدي", nameEn: "Cash Payments", actions: ["view", "create", "edit", "delete", "print", "export"] },
      { id: "reports", nameAr: "تقارير حركة النقدية والسيولة", nameEn: "Cash Flow Reports", actions: ["view", "print", "export"] },
    ],
  },
  {
    id: "checks",
    nameAr: "الشيكات والأوراق المالية",
    nameEn: "Cheques & Notes",
    submodules: [
      { id: "receivable", nameAr: "سندات استلام أوراق القبض", nameEn: "Receivable Notes Vouchers", actions: ["view", "create", "edit", "delete", "print", "export"] },
      { id: "payable", nameAr: "سندات صرف أوراق الدفع", nameEn: "Payable Notes Vouchers", actions: ["view", "create", "edit", "delete", "print", "export"] },
      { id: "status", nameAr: "تحديث ومتابعة حالات الشيكات", nameEn: "Cheque Status Tracking", actions: ["view", "edit", "post", "export"] },
      { id: "reports", nameAr: "حافظة الشيكات والتقارير", nameEn: "Cheques Portfolio Reports", actions: ["view", "print", "export"] },
    ],
  },
  {
    id: "assets",
    nameAr: "الأصول والإهلاكات",
    nameEn: "Fixed Assets & Depreciation",
    submodules: [
      { id: "registry", nameAr: "سجل الأصول (مشتراة وافتتاحية)", nameEn: "Assets Registry", actions: ["view", "create", "edit", "delete", "print", "export"] },
      { id: "rates", nameAr: "إعدادات نسب الإهلاك", nameEn: "Depreciation Rates", actions: ["view", "create", "edit", "delete"] },
      { id: "depreciation_run", nameAr: "تشغيل واحتساب الإهلاك الدوري", nameEn: "Depreciation Run & Posting", actions: ["view", "post"] },
      { id: "reports", nameAr: "تقارير أرصدة ومجمعات الأصول", nameEn: "Asset Balances Reports", actions: ["view", "print", "export"] },
    ],
  },
  {
    id: "cost_centers",
    nameAr: "مراكز التكلفة والمشاريع",
    nameEn: "Cost Centers",
    submodules: [
      { id: "registry", nameAr: "دليل وهيكل مراكز التكلفة", nameEn: "Cost Centers Structure", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "reports", nameAr: "تقارير مراكز التكلفة والتحليلات", nameEn: "Cost Center Reports", actions: ["view", "print", "export"] },
    ],
  },
  {
    id: "reports",
    nameAr: "التقارير التحليلية والضرائب",
    nameEn: "Analytics & Tax Reports",
    submodules: [
      { id: "pl", nameAr: "قائمة الأرباح والخسائر", nameEn: "Profit & Loss", actions: ["view", "print", "export"] },
      { id: "cashflow", nameAr: "تقرير التدفقات النقدية", nameEn: "Cash Flow Statement", actions: ["view", "print", "export"] },
      { id: "vat", nameAr: "تقارير إقرارات القيمة المضافة", nameEn: "VAT Declarations", actions: ["view", "print", "export"] },
      { id: "kpi", nameAr: "مؤشرات الأداء ولوحة القيادة", nameEn: "Executive KPIs", actions: ["view", "export"] },
    ],
  },
  {
    id: "settings",
    nameAr: "الإعدادات العامة وإدارة النظام",
    nameEn: "General Settings & Administration",
    submodules: [
      { id: "general", nameAr: "بيانات المنشأة والضريبة", nameEn: "Organization & Tax Profile", actions: ["view", "edit"] },
      { id: "categories", nameAr: "تصنيفات العملاء والمنتجات", nameEn: "Customer & Product Categories", actions: ["view", "create", "edit", "delete"] },
      { id: "cost_centers", nameAr: "حسابات مراكز التكلفة", nameEn: "Cost Center Master Accounts", actions: ["view", "create", "edit", "delete"] },
      { id: "users", nameAr: "سجل الموظفين والمستخدمين", nameEn: "User & Employee Registry", actions: ["view", "create", "edit", "delete"] },
      { id: "permissions", nameAr: "مصفوفة وتعيين الصلاحيات", nameEn: "Role & Permission Matrix", actions: ["view", "edit"] },
      { id: "audit_trail", nameAr: "سجل العمليات والرقابة الأمنية", nameEn: "Security Audit Trail", actions: ["view", "export"] },
    ],
  },
];

export function getAllPermissionKeys(): string[] {
  const keys: string[] = [];
  ERP_MODULES_PERMISSIONS.forEach(mod => {
    mod.submodules.forEach(sub => {
      sub.actions.forEach(act => {
        keys.push(`${mod.id}.${sub.id}.${act}`);
      });
    });
  });
  return keys;
}

export function getDefaultRolePermissions(role: UserRole): string[] {
  const all = getAllPermissionKeys();
  if (role === "super_admin" || role === "tenant_admin") {
    return all;
  }

  if (role === "accountant") {
    return all.filter(k => 
      k.startsWith("accounting.") ||
      k.startsWith("treasury.") ||
      k.startsWith("checks.") ||
      k.startsWith("assets.") ||
      k.startsWith("cost_centers.") ||
      k.startsWith("reports.") ||
      k.includes(".view") ||
      k.includes(".print") ||
      k.includes(".export")
    );
  }

  if (role === "inventory_manager") {
    return all.filter(k =>
      k.startsWith("inventory.") ||
      k.startsWith("purchases.") ||
      (k.startsWith("sales.") && (k.includes(".view") || k.includes(".print")))
    );
  }

  if (role === "sales_rep") {
    return all.filter(k =>
      k.startsWith("sales.") ||
      (k.startsWith("inventory.products") && k.includes(".view")) ||
      (k.startsWith("inventory.reports") && k.includes(".view"))
    );
  }

  if (role === "cashier") {
    return all.filter(k =>
      (k.startsWith("sales.invoices") && (k.includes(".view") || k.includes(".create") || k.includes(".print"))) ||
      (k.startsWith("treasury.receipts") && (k.includes(".view") || k.includes(".create") || k.includes(".print"))) ||
      (k.startsWith("treasury.accounts") && k.includes(".view"))
    );
  }

  return [];
}
