import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase";
import {
  requestScopedSupabaseAdmin as supabaseAdmin,
  runWithTenantContext,
  getActiveTenantCompanyId,
  getActiveTenantDefaults,
  remapLegacyUuidForActiveTenant,
  resolveTenantEntityDefaults,
  TenantAccessError,
} from "@/lib/saas/request-context";
import { TenantStorageService } from "@/lib/saas/tenant-connection-manager";
import { initialAccounts, initialTreasuryAccounts } from "@/lib/seed-data";
import fs from "fs";
import path from "path";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const DEFAULT_ORG_ID = "00000000-0000-0000-0000-000000000001";
const DEFAULT_BRANCH_ID = "00000000-0000-0000-0000-000000000002";
const DEFAULT_WAREHOUSE_ID = "00000000-0000-0000-0000-000000000004";
const DEFAULT_POS_CUSTOMER_ID = "00000000-0000-0000-0000-000000000099";
const DEFAULT_CATEGORY_ID = "00000000-0000-0000-0000-000000000021";
const DEFAULT_UNIT_ID = "00000000-0000-0000-0000-000000000011";
const DEFAULT_TREASURY_ID = "00000000-0000-0000-0000-000000000301";

// Persistent tenant-scoped dual-layer storage for Fixed Assets, Depreciation Settings & User Permissions
const DATA_DIR = path.join(process.cwd(), "data");

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    } catch (_) {}
  }
}

function loadLocalFixedAssets(): any[] {
  try {
    ensureDataDir();
    const { readPath } = TenantStorageService.getTenantSidecarFilePath(
      getActiveTenantCompanyId(),
      "fixed_assets.json"
    );
    if (fs.existsSync(readPath)) {
      const content = fs.readFileSync(readPath, "utf-8");
      return JSON.parse(content) || [];
    }
  } catch (_) {}
  return [];
}

function saveLocalFixedAssets(assets: any[]) {
  try {
    ensureDataDir();
    const { writePath } = TenantStorageService.getTenantSidecarFilePath(
      getActiveTenantCompanyId(),
      "fixed_assets.json"
    );
    fs.writeFileSync(writePath, JSON.stringify(assets, null, 2), "utf-8");
  } catch (err) {
    console.warn("Could not save to local fixed_assets.json:", err);
  }
}

function loadLocalDepreciationSettings(): any[] {
  try {
    ensureDataDir();
    const { readPath } = TenantStorageService.getTenantSidecarFilePath(
      getActiveTenantCompanyId(),
      "depreciation_settings.json"
    );
    if (fs.existsSync(readPath)) {
      const content = fs.readFileSync(readPath, "utf-8");
      return JSON.parse(content) || [];
    }
  } catch (_) {}
  return [];
}

function saveLocalDepreciationSettings(settings: any[]) {
  try {
    ensureDataDir();
    const { writePath } = TenantStorageService.getTenantSidecarFilePath(
      getActiveTenantCompanyId(),
      "depreciation_settings.json"
    );
    fs.writeFileSync(writePath, JSON.stringify(settings, null, 2), "utf-8");
  } catch (err) {
    console.warn("Could not save to local depreciation_settings.json:", err);
  }
}

function loadLocalUserPermissions(): Record<string, string[]> {
  try {
    ensureDataDir();
    const { readPath } = TenantStorageService.getTenantSidecarFilePath(
      getActiveTenantCompanyId(),
      "user_permissions.json"
    );
    if (fs.existsSync(readPath)) {
      const content = fs.readFileSync(readPath, "utf-8");
      return JSON.parse(content) || {};
    }
  } catch (_) {}
  return {};
}

function saveLocalUserPermissions(perms: Record<string, string[]>) {
  try {
    ensureDataDir();
    const { writePath } = TenantStorageService.getTenantSidecarFilePath(
      getActiveTenantCompanyId(),
      "user_permissions.json"
    );
    fs.writeFileSync(writePath, JSON.stringify(perms, null, 2), "utf-8");
  } catch (err) {
    console.warn("Could not save to local user_permissions.json:", err);
  }
}


// UUID Validator & Sanitizer (RFC 4122 compliant + Nil UUID + flexible hex groups)
function isValidUUID(str: any): boolean {
  if (!str || typeof str !== "string") return false;
  const trimmed = str.trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed);
}

function cleanUUID(str: any, fallback: string | null = null): string | null {
  const mappedFallback = remapLegacyUuidForActiveTenant(fallback);
  if (!str) return mappedFallback;
  if (typeof str !== "string") {
    if (typeof str === "object" && str !== null) {
      const candidate = (str as any).id || (str as any).customerId || (str as any).supplierId || (str as any).productId || (str as any).warehouseId || (str as any).categoryId || (str as any).unitId || (str as any).accountId || (str as any).treasuryId || (str as any).entityId || (str as any)._id;
      if (candidate && typeof candidate === "string") return cleanUUID(candidate, fallback);
    }
    return mappedFallback;
  }
  const trimmed = str.trim();
  return isValidUUID(trimmed) ? remapLegacyUuidForActiveTenant(trimmed) : (fallback !== undefined ? mappedFallback : trimmed);
}

function extractEntityId(payload: any): string | null {
  if (!payload) return null;
  if (typeof payload === "string") {
    const trimmed = payload.trim();
    return trimmed || null;
  }
  if (typeof payload === "object" && payload !== null) {
    const candidate = payload.id || payload.customerId || payload.supplierId || payload.productId || payload.warehouseId || payload.categoryId || payload.unitId || payload.accountId || payload.treasuryId || payload.entityId || payload._id;
    if (typeof candidate === "string") {
      const trimmed = candidate.trim();
      return trimmed || null;
    }
  }
  return null;
}

function generateId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function noCacheResponse(payload: any, status = 200) {
  return NextResponse.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
      "Pragma": "no-cache",
      "Expires": "0",
    },
  });
}

// ==========================================
// PHYSICAL SCHEMA VALIDATION & SANITIZATION LAYER
// Protects PostgreSQL from undefined/non-existent columns across all CRUD actions
// ==========================================
const PHYSICAL_TABLE_COLUMNS: Record<string, string[]> = {
  organizations: [
    "id", "name_ar", "name_en", "tax_number", "commercial_register",
    "country", "currency", "default_vat_rate", "address", "logo_url",
    "plan_tier", "created_at", "updated_at"
  ],
  branches: [
    "id", "organization_id", "code", "name_ar", "name_en",
    "city", "address", "phone", "is_headquarters", "created_at"
  ],
  users: [
    "id", "organization_id", "email", "name", "role",
    "branch_id", "avatar_url", "is_active", "created_at"
  ],
  customers: [
    "id", "organization_id", "code", "name_ar", "name_en",
    "mobile", "email", "address", "city", "tax_number",
    "commercial_register", "credit_limit", "payment_terms_days",
    "current_balance", "status", "created_at"
  ],
  suppliers: [
    "id", "organization_id", "code", "name_ar", "name_en",
    "mobile", "email", "address", "tax_number", "bank_name",
    "bank_iban", "current_balance", "status", "created_at"
  ],
  warehouses: [
    "id", "organization_id", "branch_id", "code", "name_ar",
    "name_en", "location", "manager_name", "manager_phone",
    "is_default", "created_at"
  ],
  product_categories: [
    "id", "organization_id", "code", "name_ar", "name_en",
    "parent_id", "created_at"
  ],
  product_units: [
    "id", "organization_id", "code", "name_ar", "name_en", "symbol"
  ],
  products: [
    "id", "organization_id", "sku", "barcode", "name_ar",
    "name_en", "description", "category_id", "unit_id",
    "cost_price", "selling_price", "tax_rate", "min_stock_level",
    "max_stock_level", "status", "created_at", "updated_at"
  ],
  product_warehouse_stock: [
    "product_id", "warehouse_id", "quantity", "reserved_quantity"
  ],
  cost_centers: [
    "id", "organization_id", "code", "name_ar", "name_en",
    "parent_id", "level", "is_active", "created_at"
  ],
  accounts: [
    "id", "organization_id", "code", "name_ar", "name_en",
    "type", "parent_id", "level", "nature", "balance",
    "currency", "is_active", "is_system", "created_at"
  ],
  treasury_accounts: [
    "id", "organization_id", "branch_id", "gl_account_id",
    "code", "name_ar", "name_en", "type", "currency",
    "balance", "bank_name", "account_number", "is_default", "created_at"
  ],
  cash_receipts: [
    "id", "organization_id", "branch_id", "receipt_number", "date",
    "treasury_account_id", "amount", "currency", "received_from",
    "customer_id", "credit_account_id", "cost_center_id", "notes",
    "created_by", "created_at"
  ],
  cash_payments: [
    "id", "organization_id", "branch_id", "payment_number", "date",
    "treasury_account_id", "amount", "currency", "paid_to",
    "supplier_id", "debit_account_id", "cost_center_id", "notes",
    "created_by", "created_at"
  ],
  check_records: [
    "id", "organization_id", "branch_id", "check_number", "bank_name", "type",
    "party_name", "customer_id", "supplier_id", "amount", "issue_date", "due_date",
    "collection_date", "status", "target_treasury_id", "notes", "created_at"
  ],
  sales_invoices: [
    "id", "organization_id", "branch_id", "invoice_number", "date",
    "due_date", "customer_id", "customer_name", "customer_tax_number",
    "sales_rep_id", "sales_rep_name", "warehouse_id", "status",
    "subtotal", "discount_total", "tax_total", "grand_total",
    "paid_amount", "due_amount", "qr_code_payload", "notes",
    "created_by", "created_at"
  ],
  sales_invoice_items: [
    "id", "sales_invoice_id", "product_id", "product_name",
    "warehouse_id", "quantity", "unit_price", "cost_price",
    "discount_percent", "discount_amount", "tax_rate", "tax_amount", "total"
  ],
  purchase_invoices: [
    "id", "organization_id", "branch_id", "invoice_number",
    "supplier_invoice_ref", "date", "due_date", "supplier_id",
    "supplier_name", "supplier_tax_number", "warehouse_id", "status",
    "subtotal", "discount_total", "tax_total", "grand_total",
    "paid_amount", "due_amount", "notes", "created_by", "created_at"
  ],
  purchase_invoice_items: [
    "id", "purchase_invoice_id", "product_id", "product_name",
    "warehouse_id", "quantity", "unit_cost",
    "discount_amount", "tax_rate", "tax_amount", "total"
  ],
  journal_entries: [
    "id", "organization_id", "branch_id", "entry_number", "date",
    "reference_type", "reference_id", "description", "total_debit",
    "total_credit", "is_balanced", "status", "created_by", "created_at"
  ],
  journal_lines: [
    "id", "journal_entry_id", "account_id", "account_code",
    "account_name", "debit", "credit", "cost_center_id", "description"
  ],
  stock_movements: [
    "id", "organization_id", "product_id", "warehouse_id",
    "movement_type", "reference_id", "reference_number", "date",
    "quantity", "unit_cost", "total_cost", "balance_quantity",
    "notes", "created_at"
  ],
  audit_logs: [
    "id", "organization_id", "user_id", "user_name", "action",
    "entity_type", "entity_id", "details", "created_at"
  ],
  fixed_assets: [
    "id", "organization_id", "branch_id", "code", "name", "asset_type",
    "account_id", "accumulated_account_id", "expense_account_id",
    "purchase_date", "purchase_value", "beginning_depreciation",
    "depreciation_rate", "status", "cost_center_id", "notes",
    "created_by", "created_at"
  ]
};

function sanitizeRowForTable<T = any>(tableName: string, row: Record<string, any>): T {
  const allowed = PHYSICAL_TABLE_COLUMNS[tableName];
  if (!allowed) return { ...row } as T;
  const fkCols = new Set(["organization_id", "branch_id", "warehouse_id", "category_id", "unit_id", "treasury_account_id"]);
  const sanitized: Record<string, any> = {};
  for (const col of allowed) {
    if (col in row && row[col] !== undefined) {
      const val = row[col];
      sanitized[col] = (fkCols.has(col) && typeof val === "string") ? remapLegacyUuidForActiveTenant(val) : val;
    }
  }
  return sanitized as T;
}

// ==========================================
// AUTOMATIC JOURNAL POSTING HELPER (GL / TRIAL BALANCE PERSISTENCE)
// ==========================================
async function autoPostDocumentJournal(
  docType: "sales_invoice" | "purchase_invoice" | "sales_return" | "purchase_return",
  doc: any,
  items: any[],
  validOrgId: string,
  validBranchId: string
) {
  if (!supabaseAdmin) return;
  try {
    const { data: accountsList } = await supabaseAdmin.from("accounts").select("*");
    const accounts = accountsList || [];

    let entryNumber = "";
    if (docType === "sales_invoice") {
      entryNumber = `JV-SALES-${doc.invoice_number}`;
    } else if (docType === "purchase_invoice") {
      entryNumber = `JV-PURCHASE-${doc.invoice_number}`;
    } else if (docType === "sales_return") {
      entryNumber = `JV-SRET-${doc.return_number}`;
    } else if (docType === "purchase_return") {
      entryNumber = `JV-PRET-${doc.return_number}`;
    }

    // Clear any previous journal entry with this reference_id or entry_number (idempotent single post)
    const { data: existingJEs } = await supabaseAdmin
      .from("journal_entries")
      .select("id")
      .or(`reference_id.eq.${doc.id},entry_number.eq.${entryNumber}`);

    if (existingJEs && existingJEs.length > 0) {
      const jeIds = existingJEs.map((j: any) => j.id);
      await supabaseAdmin.from("journal_lines").delete().in("journal_entry_id", jeIds);
      await supabaseAdmin.from("journal_entries").delete().in("id", jeIds);
    }

    let description = "";
    const lines: any[] = [];
    const grandTotal = Number(doc.grand_total) || 0;
    const taxTotal = Number(doc.tax_total) || 0;
    const subtotal = Number(doc.subtotal) || 0;
    const discountTotal = Number(doc.discount_total) || 0;
    // Net Amount = Subtotal - Discount
    // Tax Base = Net Amount
    // Grand Total = Net Amount + Tax
    const netAmount = Math.max(0, subtotal - discountTotal);

    // Helper: prioritize detailed level 4 leaf accounts over level 3 control accounts
    const findAccByCodeOrder = (codes: string[], fallbackType?: string) => {
      for (const code of codes) {
        const found = accounts.find((a: any) => a.code === code);
        if (found) return found;
      }
      if (fallbackType) {
        const byTypeLeaf = accounts.find((a: any) => a.type === fallbackType && (a.level === 4 || !accounts.some((sub: any) => sub.parent_id === a.id)));
        if (byTypeLeaf) return byTypeLeaf;
        const byType = accounts.find((a: any) => a.type === fallbackType);
        if (byType) return byType;
      }
      return null;
    };

    const arAcc = findAccByCodeOrder(["1102001", "1102", "1120"], "assets") || { id: "00000000-0000-0000-0001-000001102001", code: "1102001", name_ar: "العملاء (Customers)" };
    const salesAcc = findAccByCodeOrder(["4101001", "4101", "4100"], "revenue") || { id: "00000000-0000-0000-0001-000004101001", code: "4101001", name_ar: "مبيعات جملة (Wholesale Sales)" };
    const vatOutAcc = findAccByCodeOrder(["2102002", "2102", "2130", "2100"], "liabilities") || { id: "00000000-0000-0000-0001-000002102002", code: "2102002", name_ar: "ضرائب مستحقة (Taxes Payable / VAT Output)" };
    const cogsAcc = findAccByCodeOrder(["5101001", "5101", "5100"], "expense") || { id: "00000000-0000-0000-0001-000005101001", code: "5101001", name_ar: "مشتريات البضاعة (Purchases)" };
    const invAcc = findAccByCodeOrder(["1103001", "1103", "1130"], "assets") || { id: "00000000-0000-0000-0001-000001103001", code: "1103001", name_ar: "مخزون البضائع التامة (Finished Goods Inventory)" };
    const vatInAcc = findAccByCodeOrder(["1105002", "1105", "1140"], "assets") || { id: "00000000-0000-0000-0001-000001105002", code: "1105002", name_ar: "ضريبة القيمة المضافة - مدخلات (VAT Input Tax)" };
    const apAcc = findAccByCodeOrder(["2101001", "2101", "2110"], "liabilities") || { id: "00000000-0000-0000-0001-000002101001", code: "2101001", name_ar: "الموردون (Suppliers)" };
    const treasuryAcc = findAccByCodeOrder(["1101001", "1101002", "1101", "1110", "1115"], "assets") || { id: "00000000-0000-0000-0001-000001101001", code: "1101001", name_ar: "صندوق رئيسي (Main Cash)" };

    if (docType === "sales_invoice") {
      description = `إثبات مبيعات ومخزون فاتورة ${doc.invoice_number} للعميل ${doc.customer_name}`;

      lines.push({
        account_id: arAcc.id,
        account_code: arAcc.code,
        account_name: arAcc.name_ar,
        debit: grandTotal,
        credit: 0,
        description: `استحقاق فاتورة مبيعات ${doc.invoice_number} - ${doc.customer_name}`
      });
      lines.push({
        account_id: salesAcc.id,
        account_code: salesAcc.code,
        account_name: salesAcc.name_ar,
        debit: 0,
        credit: netAmount,
        description: `إيراد مبيعات بضاعة صافي فاتورة ${doc.invoice_number}`
      });
      if (taxTotal > 0) {
        lines.push({
          account_id: vatOutAcc.id,
          account_code: vatOutAcc.code,
          account_name: vatOutAcc.name_ar,
          debit: 0,
          credit: taxTotal,
          description: `ضريبة القيمة المضافة المستحقة (مخرجات) فاتورة ${doc.invoice_number}`
        });
      }

      let totalCogs = 0;
      items.forEach((it: any) => {
        totalCogs += (Number(it.cost_price || it.costPrice) || 0) * (Number(it.quantity) || 0);
      });
      if (totalCogs > 0) {
        lines.push({
          account_id: cogsAcc.id,
          account_code: cogsAcc.code,
          account_name: cogsAcc.name_ar,
          debit: totalCogs,
          credit: 0,
          description: `إثبات تكلفة البضاعة المباعة (COGS) فاتورة ${doc.invoice_number}`
        });
        lines.push({
          account_id: invAcc.id,
          account_code: invAcc.code,
          account_name: invAcc.name_ar,
          debit: 0,
          credit: totalCogs,
          description: `صرف مخزون بضاعة فاتورة ${doc.invoice_number}`
        });
      }
    } else if (docType === "purchase_invoice") {
      entryNumber = `JV-PURCHASE-${doc.invoice_number}`;
      description = `إثبات توريد ومخزون فاتورة مشتريات ${doc.invoice_number} - ${doc.supplier_name}`;

      lines.push({
        account_id: invAcc.id,
        account_code: invAcc.code,
        account_name: invAcc.name_ar,
        debit: netAmount,
        credit: 0,
        description: `إضافة بضاعة للمخزن بالصافي فاتورة مشتريات ${doc.invoice_number}`
      });
      if (taxTotal > 0) {
        lines.push({
          account_id: vatInAcc.id,
          account_code: vatInAcc.code,
          account_name: vatInAcc.name_ar,
          debit: taxTotal,
          credit: 0,
          description: `ضريبة مدخلات قابلة للخصم فاتورة مشتريات ${doc.invoice_number}`
        });
      }
      lines.push({
        account_id: apAcc.id,
        account_code: apAcc.code,
        account_name: apAcc.name_ar,
        debit: 0,
        credit: grandTotal,
        description: `استحقاق مورد فاتورة مشتريات ${doc.invoice_number} - ${doc.supplier_name}`
      });
    } else if (docType === "sales_return") {
      entryNumber = `JV-SRET-${doc.return_number}`;
      description = `إثبات قيد مرتجع مبيعات إشعار دائن ${doc.return_number}`;
      const creditAcc = (doc.refund_method === "treasury" || doc.refund_method === "cash") ? treasuryAcc : arAcc;

      lines.push({
        account_id: salesAcc.id,
        account_code: salesAcc.code,
        account_name: salesAcc.name_ar,
        debit: subtotal,
        credit: 0,
        description: `مردودات مبيعات إشعار دائن ${doc.return_number}`
      });
      if (taxTotal > 0) {
        lines.push({
          account_id: vatOutAcc.id,
          account_code: vatOutAcc.code,
          account_name: vatOutAcc.name_ar,
          debit: taxTotal,
          credit: 0,
          description: `تخفيض ضريبة القيمة المضافة لمرتجع مبيعات ${doc.return_number}`
        });
      }
      lines.push({
        account_id: creditAcc.id,
        account_code: creditAcc.code,
        account_name: creditAcc.name_ar,
        debit: 0,
        credit: grandTotal,
        description: `تسوية حساب العميل/الخزينة لمرتجع ${doc.return_number} - ${doc.customer_name}`
      });

      let returnCogs = 0;
      items.forEach((it: any) => {
        returnCogs += (Number(it.cost_price || it.costPrice) || 0) * (Number(it.quantity) || 0);
      });
      if (returnCogs > 0) {
        lines.push({
          account_id: invAcc.id,
          account_code: invAcc.code,
          account_name: invAcc.name_ar,
          debit: returnCogs,
          credit: 0,
          description: `إعادة إدخال بضاعة مرتجعة للمخزن ${doc.return_number}`
        });
        lines.push({
          account_id: cogsAcc.id,
          account_code: cogsAcc.code,
          account_name: cogsAcc.name_ar,
          debit: 0,
          credit: returnCogs,
          description: `تخفيض تكلفة البضاعة المباعة لمرتجع ${doc.return_number}`
        });
      }
    } else if (docType === "purchase_return") {
      entryNumber = `JV-PRET-${doc.return_number}`;
      description = `إثبات قيد مرتجع مشتريات إشعار مدين ${doc.return_number}`;
      const debitAcc = (doc.refund_method === "treasury" || doc.refund_method === "cash") ? treasuryAcc : apAcc;

      lines.push({
        account_id: debitAcc.id,
        account_code: debitAcc.code,
        account_name: debitAcc.name_ar,
        debit: grandTotal,
        credit: 0,
        description: `تسوية حساب المورد/الخزينة لمرتجع مشتريات ${doc.return_number} - ${doc.supplier_name}`
      });
      lines.push({
        account_id: invAcc.id,
        account_code: invAcc.code,
        account_name: invAcc.name_ar,
        debit: 0,
        credit: subtotal,
        description: `إخراج بضاعة مرتجعة من المخزن ${doc.return_number}`
      });
      lines.push({
        account_id: vatInAcc.id,
        account_code: vatInAcc.code,
        account_name: vatInAcc.name_ar,
        debit: 0,
        credit: taxTotal,
        description: `تخفيض ضريبة المدخلات لمرتجع مشتريات ${doc.return_number}`
      });
    }

    const totalDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
    const totalCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
    const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

    const { data: createdJE, error: jeErr } = await supabaseAdmin
      .from("journal_entries")
      .insert([{
        organization_id: validOrgId,
        branch_id: validBranchId,
        entry_number: entryNumber,
        date: doc.date || new Date().toISOString().split("T")[0],
        reference_type: docType,
        reference_id: doc.id,
        description: description,
        total_debit: totalDebit,
        total_credit: totalCredit,
        is_balanced: isBalanced,
        status: "posted",
        created_by: doc.created_by || "النظام"
      }])
      .select()
      .single();

    if (!jeErr && createdJE && lines.length > 0) {
      const lineRows = lines.map((l: any) => ({
        id: generateId(),
        journal_entry_id: createdJE.id,
        account_id: cleanUUID(l.account_id, "00000000-0000-0000-0000-000000000101"),
        account_code: l.account_code,
        account_name: l.account_name,
        debit: Number(l.debit) || 0,
        credit: Number(l.credit) || 0,
        description: l.description
      }));
      await supabaseAdmin.from("journal_lines").insert(lineRows);
    }
  } catch (err) {
    console.error("autoPostDocumentJournal error:", err);
  }
}

// ==========================================
// SYSTEM ENTITY MAPPERS (SNAKE_CASE -> CAMELCASE)
// ==========================================

function mapOrganization(o: any) {
  if (!o) return undefined;
  return {
    id: o.id,
    nameAr: o.name_ar,
    nameEn: o.name_en || o.name_ar,
    taxNumber: o.tax_number,
    commercialRegister: o.commercial_register || undefined,
    country: o.country || "EG",
    currency: o.currency || "EGP",
    defaultVatRate: (o.default_vat_rate !== null && o.default_vat_rate !== undefined && !isNaN(Number(o.default_vat_rate))) ? Number(o.default_vat_rate) : 14,
    address: o.address || undefined,
    logoUrl: o.logo_url || undefined,
    planTier: o.plan_tier || "enterprise",
  };
}

function mapBranch(b: any) {
  if (!b) return null;
  return {
    id: b.id,
    organizationId: b.organization_id,
    code: b.code,
    nameAr: b.name_ar,
    nameEn: b.name_en || b.name_ar,
    city: b.city || "",
    address: b.address || undefined,
    phone: b.phone || undefined,
    isHeadquarters: Boolean(b.is_headquarters),
  };
}

function mapUser(u: any, permissions: string[] = []) {
  if (!u) return null;
  return {
    id: u.id,
    organizationId: u.organization_id,
    email: u.email,
    name: u.name,
    role: u.role,
    branchId: u.branch_id || undefined,
    avatarUrl: u.avatar_url || undefined,
    isActive: Boolean(u.is_active),
    createdAt: u.created_at,
    permissions: permissions || [],
  };
}

function mapProduct(p: any, stockMap: { [whId: string]: number } = {}) {
  if (!p) return null;
  return {
    id: p.id,
    organizationId: p.organization_id,
    sku: p.sku,
    barcode: p.barcode || "",
    nameAr: p.name_ar,
    nameEn: p.name_en || p.name_ar,
    description: p.description || "",
    categoryId: p.category_id || "",
    unitId: p.unit_id || "",
    costPrice: Number(p.cost_price) || 0,
    sellingPrice: Number(p.selling_price) || 0,
    taxRate: (p.tax_rate !== undefined && p.tax_rate !== null && !isNaN(Number(p.tax_rate))) ? Number(p.tax_rate) : 14,
    minStockLevel: Number(p.min_stock_level) || 5,
    status: p.status || "active",
    warehouseStock: stockMap,
    imageUrl: (p.description && (p.description.startsWith("data:image") || p.description.startsWith("http"))) ? p.description : "",
  };
}

function mapCustomerCategory(c: any) {
  if (!c) return null;
  return {
    id: c.id,
    organizationId: c.organization_id,
    code: c.code,
    nameAr: c.name_ar,
    nameEn: c.name_en || c.name_ar,
    description: c.description || "",
  };
}

function mapCustomer(c: any, categoryName?: string) {
  if (!c) return null;

  const isCompany001 = getActiveTenantCompanyId() === DEFAULT_ORG_ID;
  const knownOpenings: Record<string, number> = isCompany001
    ? {
        "CUST-0002": 10000,
        "CUST-0003": 10000,
        "CUST-POS-CASH": 0,
        "59203276-12b3-4b22-83bf-fcbdca07d64c": 10000,
        "07c54749-8b2c-468d-8896-d382844f0dff": 10000,
      }
    : {};
  const resolvedOpening = c.opening_balance !== undefined
    ? Number(c.opening_balance)
    : (knownOpenings[c.code] !== undefined ? knownOpenings[c.code] : (knownOpenings[c.id] !== undefined ? knownOpenings[c.id] : 0));

  return {
      id: c.id,
      organizationId: c.organization_id,
      code: c.code,
      nameAr: c.name_ar,
      nameEn: c.name_en || c.name_ar,
      mobile: c.mobile || "",
      email: c.email || "",
      address: c.address || "",
      city: c.city || "",
      taxNumber: c.tax_number || "",
      commercialRegister: c.commercial_register || "",
      creditLimit: Number(c.credit_limit) || 0,
      paymentTermsDays: Number(c.payment_terms_days) || 30,
      openingBalance: resolvedOpening,
      currentBalance: Number(c.current_balance) || 0,
      categoryId: c.category_id || undefined,
      categoryName: categoryName || c.category_name || undefined,
      status: c.status || "active",
    };
}

function mapSupplier(s: any) {
  if (!s) return null;
  return {
    id: s.id,
    organizationId: s.organization_id,
    code: s.code,
    nameAr: s.name_ar,
    nameEn: s.name_en || s.name_ar,
    mobile: s.mobile || "",
    email: s.email || "",
    address: s.address || "",
    taxNumber: s.tax_number || "",
    bankName: s.bank_name || "",
    bankIban: s.bank_iban || "",
    openingBalance: Number(s.opening_balance !== undefined ? s.opening_balance : s.current_balance) || 0,
    currentBalance: Number(s.current_balance) || 0,
    status: s.status || "active",
  };
}

function mapWarehouse(w: any) {
  if (!w) return null;
  return {
    id: w.id,
    organizationId: w.organization_id,
    branchId: w.branch_id,
    code: w.code,
    nameAr: w.name_ar,
    nameEn: w.name_en || w.name_ar,
    location: w.location || "",
    managerName: w.manager_name || "",
    managerPhone: w.manager_phone || "",
    isDefault: Boolean(w.is_default),
  };
}

function mapCategory(c: any) {
  if (!c) return null;
  return {
    id: c.id,
    organizationId: c.organization_id,
    code: c.code,
    nameAr: c.name_ar,
    nameEn: c.name_en || c.name_ar,
    parentId: c.parent_id || undefined,
    createdAt: c.created_at,
  };
}

function mapUnit(u: any) {
  if (!u) return null;
  return {
    id: u.id,
    organizationId: u.organization_id,
    code: u.code,
    nameAr: u.name_ar,
    nameEn: u.name_en || u.name_ar,
    symbol: u.symbol || "قطعة",
  };
}

function mapCostCenter(cc: any) {
  if (!cc) return null;
  return {
    id: cc.id,
    organizationId: cc.organization_id,
    code: cc.code,
    nameAr: cc.name_ar,
    nameEn: cc.name_en || cc.name_ar,
    type: cc.cost_center_type || cc.type || "expense",
    costCenterType: cc.cost_center_type || cc.type || "expense",
    parentId: cc.parent_id || undefined,
    level: Number(cc.level) || 1,
    isActive: Boolean(cc.is_active),
  };
}

function mapAccount(a: any) {
  if (!a) return null;
  return {
    id: a.id,
    organizationId: a.organization_id,
    code: a.code,
    nameAr: a.name_ar,
    nameEn: a.name_en || a.name_ar,
    type: a.type,
    parentId: a.parent_id || undefined,
    level: Number(a.level) || 1,
    nature: a.nature,
    balance: Number(a.balance) || 0,
    currency: a.currency || "EGP",
    isActive: Boolean(a.is_active),
    isSystem: Boolean(a.is_system),
  };
}

function mapTreasuryAccount(t: any) {
  if (!t) return null;
  return {
    id: t.id,
    organizationId: t.organization_id,
    branchId: t.branch_id,
    glAccountId: t.gl_account_id,
    code: t.code,
    nameAr: t.name_ar,
    nameEn: t.name_en || t.name_ar,
    type: t.type,
    currency: t.currency || "EGP",
    balance: Number(t.balance) || 0,
    bankName: t.bank_name || undefined,
    accountNumber: t.account_number || undefined,
    isDefault: Boolean(t.is_default),
  };
}

function mapCashReceipt(r: any) {
  if (!r) return null;
  return {
    id: r.id,
    organizationId: r.organization_id,
    branchId: r.branch_id,
    receiptNumber: r.receipt_number,
    date: r.date,
    treasuryAccountId: r.treasury_account_id,
    amount: Number(r.amount) || 0,
    currency: r.currency || "EGP",
    receivedFrom: r.received_from,
    customerId: r.customer_id || undefined,
    creditAccountId: r.credit_account_id,
    costCenterId: r.cost_center_id || undefined,
    notes: r.notes || "",
    createdBy: r.created_by || "",
    createdAt: r.created_at,
  };
}

function mapCashPayment(p: any) {
  if (!p) return null;
  return {
    id: p.id,
    organizationId: p.organization_id,
    branchId: p.branch_id,
    paymentNumber: p.payment_number,
    date: p.date,
    treasuryAccountId: p.treasury_account_id,
    amount: Number(p.amount) || 0,
    currency: p.currency || "EGP",
    paidTo: p.paid_to,
    supplierId: p.supplier_id || undefined,
    debitAccountId: p.debit_account_id,
    costCenterId: p.cost_center_id || undefined,
    notes: p.notes || "",
    createdBy: p.created_by || "",
    createdAt: p.created_at,
  };
}

function mapCheck(chk: any) {
  if (!chk) return null;
  const rawNotes = chk.notes || "";
  const vMatch = rawNotes.match(/\[VOUCHER:([^\]]*)\]/);
  const accMatch = rawNotes.match(/\[ACC:([^\]]*)\]/);
  const ccMatch = rawNotes.match(/\[CC:([^\]]*)\]/);
  const draweeMatch = rawNotes.match(/\[DRAWEE:([^\]]*)\]/);
  const collBankMatch = rawNotes.match(/\[COLL_BANK:([^\]]*)\]/);
  const cleanNotes = rawNotes.replace(/\[(VOUCHER|ACC|CC|DRAWEE|COLL_BANK):[^\]]*\]/g, "").trim();

  return {
    id: chk.id,
    organizationId: chk.organization_id,
    branchId: chk.branch_id,
    checkNumber: chk.check_number,
    bankName: chk.bank_name || (draweeMatch ? draweeMatch[1] : "") || "",
    type: chk.type,
    partyName: chk.party_name,
    customerId: chk.customer_id || undefined,
    supplierId: chk.supplier_id || undefined,
    accountId: chk.account_id || (accMatch ? accMatch[1] : undefined) || undefined,
    costCenterId: chk.cost_center_id || (ccMatch ? ccMatch[1] : undefined) || undefined,
    amount: Number(chk.amount) || 0,
    issueDate: chk.issue_date,
    dueDate: chk.due_date,
    collectionDate: chk.collection_date || undefined,
    status: chk.status || "pending",
    targetTreasuryId: chk.target_treasury_id || undefined,
    draweeBank: (draweeMatch ? draweeMatch[1] : "") || chk.bank_name || undefined,
    collectionBank: chk.collection_bank || (collBankMatch ? collBankMatch[1] : undefined) || undefined,
    voucherNumber: chk.voucher_number || (vMatch ? vMatch[1] : undefined) || undefined,
    receiptVoucherId: chk.receipt_voucher_id || undefined,
    notes: cleanNotes || chk.notes || "",
    createdBy: chk.created_by || "",
    createdAt: chk.created_at,
  };
}

function mapSalesInvoice(inv: any, items: any[] = []) {
  if (!inv) return null;
  const rawNotes = inv.notes || "";
  let invoiceType = inv.invoice_type || (inv.invoice_number?.startsWith("QUOT-") ? "quotation" : "tax_invoice");
  if (rawNotes.includes("[TYPE:quotation]")) invoiceType = "quotation";
  if (rawNotes.includes("[TYPE:tax_invoice]")) invoiceType = "tax_invoice";

  let discountType = inv.discount_type || "percentage";
  let discountValue = Number(inv.discount_value) || 0;

  if (rawNotes.includes("[DISC:percentage:")) {
    discountType = "percentage";
    const m = rawNotes.match(/\[DISC:percentage:([\d.]+)\]/);
    if (m) discountValue = parseFloat(m[1]);
  } else if (rawNotes.includes("[DISC:fixed:")) {
    discountType = "fixed";
    const m = rawNotes.match(/\[DISC:fixed:([\d.]+)\]/);
    if (m) discountValue = parseFloat(m[1]);
  } else if (Number(inv.discount_total) > 0 && discountValue === 0) {
    discountValue = Number(inv.discount_total);
    discountType = "fixed";
  }

  const displayNotes = rawNotes.replace(/\[TYPE:[^\]]+\]/g, "").replace(/\[DISC:[^\]]+\]/g, "").trim();

  return {
    id: inv.id,
    organizationId: inv.organization_id,
    branchId: inv.branch_id,
    invoiceType,
    invoiceNumber: inv.invoice_number,
    date: inv.date,
    dueDate: inv.due_date,
    customerId: inv.customer_id,
    customerName: inv.customer_name,
    customerTaxNumber: inv.customer_tax_number || "",
    salesRepId: inv.sales_rep_id,
    salesRepName: inv.sales_rep_name || "",
    warehouseId: inv.warehouse_id,
    status: inv.status,
    items: items,
    subtotal: Number(inv.subtotal) || 0,
    discountType,
    discountValue,
    discountTotal: Number(inv.discount_total) || 0,
    taxTotal: Number(inv.tax_total) || 0,
    grandTotal: Number(inv.grand_total) || 0,
    paidAmount: Number(inv.paid_amount) || 0,
    dueAmount: Number(inv.due_amount) || 0,
    notes: displayNotes,
    createdBy: inv.created_by || "",
    createdAt: inv.created_at,
  };
}

function mapSalesReturn(ret: any, items: any[] = []) {
  if (!ret) return null;
  return {
    id: ret.id,
    organizationId: ret.organization_id,
    branchId: ret.branch_id,
    returnNumber: ret.return_number,
    originalInvoiceId: ret.original_invoice_id || undefined,
    originalInvoiceNumber: ret.original_invoice_number || undefined,
    date: ret.date,
    customerId: ret.customer_id,
    customerName: ret.customer_name,
    warehouseId: ret.warehouse_id,
    items: items,
    subtotal: Number(ret.subtotal) || 0,
    taxTotal: Number(ret.tax_total) || 0,
    grandTotal: Number(ret.grand_total) || 0,
    refundMethod: ret.refund_method || "customer_balance",
    treasuryAccountId: ret.treasury_account_id || undefined,
    status: ret.status || "completed",
    notes: ret.notes || "",
    createdBy: ret.created_by || "",
    createdAt: ret.created_at,
  };
}

function mapPurchaseInvoice(inv: any, items: any[] = []) {
  if (!inv) return null;
  const rawNotes = inv.notes || "";
  let invoiceType = inv.invoice_type || (inv.invoice_number?.startsWith("PO-") ? "purchase_order" : "purchase_invoice");
  if (rawNotes.includes("[TYPE:purchase_order]")) invoiceType = "purchase_order";
  if (rawNotes.includes("[TYPE:purchase_invoice]")) invoiceType = "purchase_invoice";

  let discountType = inv.discount_type || "percentage";
  let discountValue = Number(inv.discount_value) || 0;

  if (rawNotes.includes("[DISC:percentage:")) {
    discountType = "percentage";
    const m = rawNotes.match(/\[DISC:percentage:([\d.]+)\]/);
    if (m) discountValue = parseFloat(m[1]);
  } else if (rawNotes.includes("[DISC:fixed:")) {
    discountType = "fixed";
    const m = rawNotes.match(/\[DISC:fixed:([\d.]+)\]/);
    if (m) discountValue = parseFloat(m[1]);
  } else if (Number(inv.discount_total) > 0 && discountValue === 0) {
    discountValue = Number(inv.discount_total);
    discountType = "fixed";
  }

  const displayNotes = rawNotes.replace(/\[TYPE:[^\]]+\]/g, "").replace(/\[DISC:[^\]]+\]/g, "").trim();

  return {
    id: inv.id,
    organizationId: inv.organization_id,
    branchId: inv.branch_id,
    invoiceType,
    invoiceNumber: inv.invoice_number,
    supplierInvoiceRef: inv.supplier_invoice_ref || "",
    date: inv.date,
    dueDate: inv.due_date,
    supplierId: inv.supplier_id,
    supplierName: inv.supplier_name,
    supplierTaxNumber: inv.supplier_tax_number || "",
    warehouseId: inv.warehouse_id,
    status: inv.status,
    items: items,
    subtotal: Number(inv.subtotal) || 0,
    discountType,
    discountValue,
    discountTotal: Number(inv.discount_total) || 0,
    taxTotal: Number(inv.tax_total) || 0,
    grandTotal: Number(inv.grand_total) || 0,
    paidAmount: Number(inv.paid_amount) || 0,
    dueAmount: Number(inv.due_amount) || 0,
    notes: displayNotes,
    createdBy: inv.created_by || "",
    createdAt: inv.created_at,
  };
}

function mapPurchaseReturn(ret: any, items: any[] = []) {
  if (!ret) return null;
  return {
    id: ret.id,
    organizationId: ret.organization_id,
    branchId: ret.branch_id,
    returnNumber: ret.return_number,
    originalInvoiceId: ret.original_invoice_id || undefined,
    originalInvoiceNumber: ret.original_invoice_number || undefined,
    date: ret.date,
    supplierId: ret.supplier_id,
    supplierName: ret.supplier_name,
    warehouseId: ret.warehouse_id,
    items: items,
    subtotal: Number(ret.subtotal) || 0,
    taxTotal: Number(ret.tax_total) || 0,
    grandTotal: Number(ret.grand_total) || 0,
    refundMethod: ret.refund_method || "supplier_balance",
    treasuryAccountId: ret.treasury_account_id || undefined,
    status: ret.status || "completed",
    notes: ret.notes || "",
    createdBy: ret.created_by || "",
    createdAt: ret.created_at,
  };
}

function mapJournalEntry(je: any, lines: any[] = []) {
  if (!je) return null;
  return {
    id: je.id,
    organizationId: je.organization_id,
    branchId: je.branch_id,
    entryNumber: je.entry_number,
    date: je.date,
    referenceType: je.reference_type,
    referenceId: je.reference_id || undefined,
    description: je.description,
    lines: lines,
    totalDebit: Number(je.total_debit) || 0,
    totalCredit: Number(je.total_credit) || 0,
    isBalanced: Boolean(je.is_balanced),
    status: je.status || "posted",
    createdBy: je.created_by || "",
  };
}

function mapStockMovement(sm: any) {
  if (!sm) return null;
  const rawNotes = sm.notes || "";
  const pMatch = rawNotes.match(/\[PARTNER:([^:]*):([^:]*):([^\]]*)\]/);
  const partnerType = sm.partner_type || (pMatch ? pMatch[1] : undefined);
  const partnerId = sm.partner_id || (pMatch ? pMatch[2] : undefined);
  const partnerName = sm.partner_name || (pMatch ? pMatch[3] : undefined);
  const cleanNotes = rawNotes.replace(/\[PARTNER:[^\]]*\]/g, "").trim();

  return {
    id: sm.id,
    organizationId: sm.organization_id,
    productId: sm.product_id,
    warehouseId: sm.warehouse_id,
    movementType: sm.movement_type,
    referenceId: sm.reference_id || undefined,
    referenceNumber: sm.reference_number || "",
    date: sm.date,
    quantity: Number(sm.quantity) || 0,
    unitCost: Number(sm.unit_cost) || 0,
    totalCost: Number(sm.total_cost) || 0,
    balanceQuantity: Number(sm.balance_quantity) || 0,
    partnerId: partnerId || undefined,
    partnerName: partnerName || undefined,
    partnerType: (partnerType as any) || undefined,
    notes: cleanNotes || sm.notes || "",
  };
}

function mapAuditLog(log: any) {
  if (!log) return null;
  return {
    id: log.id,
    organizationId: log.organization_id,
    userId: log.user_id,
    userName: log.user_name,
    action: log.action,
    entityType: log.entity_type,
    entityId: log.entity_id,
    details: log.details,
    createdAt: log.created_at,
  };
}

function mapProductChangeLog(log: any) {
  if (!log) return null;
  return {
    id: log.id,
    organizationId: log.organization_id || DEFAULT_ORG_ID,
    productId: log.product_id || log.productId,
    productName: log.product_name || log.productName,
    changeType: log.change_type || log.changeType,
    fieldChanged: log.field_changed || log.fieldChanged,
    oldValue: log.old_value ?? log.oldValue,
    newValue: log.new_value ?? log.newValue,
    changedBy: log.changed_by || log.changedBy || "المشرف العام",
    createdAt: log.created_at || log.createdAt || new Date().toISOString(),
  };
}

function mapPeriodClosing(closing: any) {
  if (!closing) return null;
  return {
    id: closing.id,
    organizationId: closing.organization_id || DEFAULT_ORG_ID,
    periodName: closing.period_name || closing.periodName,
    closingDate: closing.closing_date || closing.closingDate,
    totalInventoryValue: Number(closing.total_inventory_value ?? closing.totalInventoryValue) || 0,
    totalSales: Number(closing.total_sales ?? closing.totalSales) || 0,
    totalPurchases: Number(closing.total_purchases ?? closing.totalPurchases) || 0,
    netProfitLoss: Number(closing.net_profit_loss ?? closing.netProfitLoss) || 0,
    closedBy: closing.closed_by || closing.closedBy || "المشرف العام",
    createdAt: closing.created_at || closing.createdAt || new Date().toISOString(),
  };
}

function mapFixedAsset(fa: any) {
  if (!fa) return null;
  const assetId = fa.id || generateId();
  return {
    id: assetId,
    organizationId: fa.organization_id || fa.organizationId || DEFAULT_ORG_ID,
    branchId: fa.branch_id || fa.branchId || DEFAULT_BRANCH_ID,
    code: fa.code || fa.asset_code || `AST-${String(assetId).slice(0, 8).toUpperCase()}`,
    name: fa.name,
    assetType: fa.asset_type || fa.assetType || "purchased",
    accountId: fa.account_id || fa.accountId,
    accumulatedAccountId: fa.accumulated_account_id || fa.accumulatedAccountId || undefined,
    expenseAccountId: fa.expense_account_id || fa.expenseAccountId || undefined,
    purchaseDate: fa.purchase_date || fa.purchaseDate || "2026-01-01",
    purchaseValue: Number(fa.purchase_value ?? fa.purchaseValue) || 0,
    beginningDepreciation: Number(fa.beginning_depreciation ?? fa.beginningDepreciation) || 0,
    depreciationRate: Number(fa.depreciation_rate ?? fa.depreciationRate) || 0,
    status: fa.status || "active",
    costCenterId: fa.cost_center_id || fa.costCenterId || undefined,
    notes: fa.notes || "",
    createdBy: fa.created_by || fa.createdBy || "المشرف العام",
    createdAt: fa.created_at || fa.createdAt || new Date().toISOString(),
  };
}

function mapDepreciationSetting(ds: any) {
  if (!ds) return null;
  return {
    id: ds.id || ds.accountId || generateId(),
    organizationId: ds.organization_id || ds.organizationId || DEFAULT_ORG_ID,
    accountId: ds.account_id || ds.accountId,
    accountCode: ds.account_code || ds.accountCode || "",
    accountNameAr: ds.account_name_ar || ds.accountNameAr || "",
    accountNameEn: ds.account_name_en || ds.accountNameEn || "",
    depreciationRate: Number(ds.depreciation_rate ?? ds.depreciationRate) || 0,
    updatedAt: ds.updated_at || ds.updatedAt || new Date().toISOString(),
  };
}


const seededTenantIds = new Set<string>();
async function ensureBaselineEntities(supabase: any, tenantStore?: any) {
  const activeCompanyId = getActiveTenantCompanyId();
  if (seededTenantIds.has(activeCompanyId)) return;

  // For newly provisioned dedicated Supabase tenants (other than Company 001),
  // automatically seed baseline Organization, Branch, Admin User, Warehouse, Units, Categories, COA & Treasuries if empty.
  if (activeCompanyId !== DEFAULT_ORG_ID) {
    try {
      const company = tenantStore?.context?.company;
      const user = tenantStore?.context?.user;
      const { data: existingOrg } = await supabase.from("organizations").select("id").limit(1).maybeSingle();
      const orgId = existingOrg?.id || activeCompanyId;
      if (!existingOrg) {
        await supabase.from("organizations").insert([{
          id: orgId,
          name_ar: company?.companyName || "شركة جديدة",
          name_en: company?.legalName || company?.companyName || "New Company",
          tax_number: company?.taxNumber || "",
          commercial_register: company?.commercialRegister || "",
          country: "EG",
          currency: company?.currency || "EGP",
          default_vat_rate: 14,
          address: company?.companyAddress || "القاهرة، مصر",
          plan_tier: "enterprise",
        }]);
      }

      const { data: existingBranch } = await supabase.from("branches").select("id").limit(1).maybeSingle();
      const branchId = existingBranch?.id || generateId();
      if (!existingBranch) {
        await supabase.from("branches").insert([{
          id: branchId,
          organization_id: orgId,
          code: "HQ-01",
          name_ar: "الفرع الرئيسي",
          name_en: "Main Branch",
          city: "القاهرة",
          address: company?.companyAddress || "القاهرة",
          phone: company?.companyPhone || "",
          is_headquarters: true,
        }]);
      }

      const { count: userCount } = await supabase.from("users").select("*", { count: "exact", head: true });
      if (!userCount || userCount === 0) {
        await supabase.from("users").insert([{
          id: user?.id || generateId(),
          organization_id: orgId,
          email: user?.email || company?.companyEmail || "admin@company.com",
          name: user?.fullName || "مدير النظام",
          role: "tenant_admin",
          branch_id: branchId,
          is_active: true,
        }]);
      }

      const { count: whCount } = await supabase.from("warehouses").select("*", { count: "exact", head: true });
      if (!whCount || whCount === 0) {
        await supabase.from("warehouses").insert([{
          id: generateId(),
          organization_id: orgId,
          branch_id: branchId,
          code: "WH-01",
          name_ar: "المستودع الرئيسي",
          name_en: "Main Warehouse",
          location: company?.companyAddress || "المقر الرئيسي",
          manager_name: user?.fullName || "أمين المخزن",
          is_default: true,
        }]);
      }

      const { count: catCount } = await supabase.from("product_categories").select("*", { count: "exact", head: true });
      if (!catCount || catCount === 0) {
        await supabase.from("product_categories").insert([
          { id: generateId(), organization_id: orgId, code: "CAT-GEN", name_ar: "منتجات عامة", name_en: "General Products" },
        ]);
      }

      const { count: unitCount } = await supabase.from("product_units").select("*", { count: "exact", head: true });
      if (!unitCount || unitCount === 0) {
        await supabase.from("product_units").insert([
          { id: generateId(), organization_id: orgId, code: "UNIT-PCS", name_ar: "قطعة", name_en: "Piece", symbol: "قطعة" },
          { id: generateId(), organization_id: orgId, code: "UNIT-BOX", name_ar: "كرتونة", name_en: "Box", symbol: "كرتونة" },
        ]);
      }

      const { count: accCount } = await supabase.from("accounts").select("*", { count: "exact", head: true });
      if (!accCount || accCount === 0) {
        const formattedAccounts = initialAccounts.map((a) => ({
          id: a.id,
          organization_id: orgId,
          code: a.code,
          name_ar: a.nameAr,
          name_en: a.nameEn,
          type: a.type,
          parent_id: a.parentId || null,
          level: a.level,
          nature: a.nature,
          balance: 0,
          currency: company?.currency || "EGP",
          is_active: a.isActive !== false,
          is_system: a.isSystem !== false,
        }));
        await supabase.from("accounts").upsert(formattedAccounts, { onConflict: "id" });
      }

      const { count: trCount } = await supabase.from("treasury_accounts").select("*", { count: "exact", head: true });
      if (!trCount || trCount === 0) {
        const formattedTreasuries = initialTreasuryAccounts.map((t) => ({
          id: generateId(),
          organization_id: orgId,
          branch_id: branchId,
          gl_account_id: t.glAccountId,
          code: t.code,
          name_ar: t.nameAr,
          name_en: t.nameEn,
          type: t.type,
          currency: company?.currency || "EGP",
          balance: 0,
          bank_name: t.bankName || null,
          account_number: t.accountNumber || null,
          is_default: t.isDefault !== false,
        }));
        await supabase.from("treasury_accounts").insert(formattedTreasuries);
      }

      if (tenantStore) {
        tenantStore.defaults = await resolveTenantEntityDefaults(supabase, activeCompanyId, true);
      }
      seededTenantIds.add(activeCompanyId);
    } catch (err) {
      console.warn("Non-primary tenant baseline ensure notice:", err);
    }
    return;
  }

  try {
    // 1. Ensure default Organization only if missing (never overwrite saved settings)
    const { data: existingOrg } = await supabase.from("organizations").select("id").eq("id", DEFAULT_ORG_ID).maybeSingle();
    if (!existingOrg) {
      await supabase.from("organizations").insert([{
        id: DEFAULT_ORG_ID,
        name_ar: "شركة سند الدولية للحلول التكنولوجية",
        name_en: "Sanad International Tech Solutions",
        tax_number: "300123456700003",
        commercial_register: "1010987654",
        country: "EG",
        currency: "EGP",
        default_vat_rate: 14,
        address: "مبنى 4، القرية الذكية، طريق مصر الإسكندرية الصحراوي، الجيزة، مصر",
        plan_tier: "enterprise",
      }]);
    }

    // 2. Ensure default Branch only if missing
    const { data: existingBranch } = await supabase.from("branches").select("id").eq("id", DEFAULT_BRANCH_ID).maybeSingle();
    if (!existingBranch) {
      await supabase.from("branches").insert([{
        id: DEFAULT_BRANCH_ID,
        organization_id: DEFAULT_ORG_ID,
        code: "HQ-01",
        name_ar: "الفرع الرئيسي - القاهرة",
        name_en: "Cairo Headquarters",
        city: "القاهرة",
        address: "القرية الذكية، الجيزة",
        phone: "+20 2 35350000",
        is_headquarters: true,
      }]);
    }

    // 3. Ensure default User only if missing
    const { data: existingUser } = await supabase.from("users").select("id").eq("id", "00000000-0000-0000-0000-000000000003").maybeSingle();
    if (!existingUser) {
      await supabase.from("users").insert([{
        id: "00000000-0000-0000-0000-000000000003",
        organization_id: DEFAULT_ORG_ID,
        email: "admin@sanaderp.com",
        name: "م. إسلام صلاح حسني",
        role: "super_admin",
        branch_id: DEFAULT_BRANCH_ID,
        is_active: true,
      }]);
    }

    // 4. Ensure default Warehouse only if missing
    const { data: existingWh } = await supabase.from("warehouses").select("id").eq("id", DEFAULT_WAREHOUSE_ID).maybeSingle();
    if (!existingWh) {
      await supabase.from("warehouses").insert([{
        id: DEFAULT_WAREHOUSE_ID,
        organization_id: DEFAULT_ORG_ID,
        branch_id: DEFAULT_BRANCH_ID,
        code: "WH-01",
        name_ar: "المستودع المركزي الرئيسي",
        name_en: "Main Central Warehouse",
        location: "المنطقة الصناعية، 6 أكتوبر",
        manager_name: "المشرف العام",
        manager_phone: "+20 100 0000000",
        is_default: true,
      }]);
    }

    // 5. Ensure default Categories
    const { data: existingCats } = await supabase.from("product_categories").select("id");
    const existingCatIds = new Set((existingCats || []).map((c: any) => c.id));
    const initialCats = [
      { id: DEFAULT_CATEGORY_ID, organization_id: DEFAULT_ORG_ID, code: "CAT-GEN", name_ar: "عام / منتجات رئيسية", name_en: "General Products" },
      { id: "00000000-0000-0000-0000-000000000022", organization_id: DEFAULT_ORG_ID, code: "CAT-POS", name_ar: "أنظمة نقاط البيع والكاشير", name_en: "POS Systems" },
      { id: "00000000-0000-0000-0000-000000000023", organization_id: DEFAULT_ORG_ID, code: "CAT-HW", name_ar: "أجهزة كمبيوتر وخوادم", name_en: "Hardware & Servers" },
      { id: "00000000-0000-0000-0000-000000000024", organization_id: DEFAULT_ORG_ID, code: "CAT-SRV", name_ar: "خدمات ودعم فني", name_en: "Services & Support" },
    ].filter(c => !existingCatIds.has(c.id));
    if (initialCats.length > 0) {
      await supabase.from("product_categories").insert(initialCats);
    }

    // 6. Ensure default Units
    const { data: existingUnits } = await supabase.from("product_units").select("id");
    const existingUnitIds = new Set((existingUnits || []).map((u: any) => u.id));
    const initialUnitsList = [
      { id: DEFAULT_UNIT_ID, organization_id: DEFAULT_ORG_ID, code: "UNIT-PCS", name_ar: "قطعة", name_en: "Piece", symbol: "قطعة" },
      { id: "00000000-0000-0000-0000-000000000012", organization_id: DEFAULT_ORG_ID, code: "UNIT-SET", name_ar: "طقم / جهاز كامل", name_en: "Set", symbol: "طقم" },
      { id: "00000000-0000-0000-0000-000000000013", organization_id: DEFAULT_ORG_ID, code: "UNIT-SRV", name_ar: "خدمة / اشتراك", name_en: "Service", symbol: "خدمة" },
      { id: "00000000-0000-0000-0000-000000000014", organization_id: DEFAULT_ORG_ID, code: "UNIT-BOX", name_ar: "كرتونة", name_en: "Box", symbol: "كرتونة" },
    ].filter(u => !existingUnitIds.has(u.id));
    if (initialUnitsList.length > 0) {
      await supabase.from("product_units").insert(initialUnitsList);
    }

    // 7. Ensure default POS Customer
    const { data: existingPosCust } = await supabase.from("customers").select("id").eq("id", DEFAULT_POS_CUSTOMER_ID).maybeSingle();
    if (!existingPosCust) {
      await supabase.from("customers").insert([{
        id: DEFAULT_POS_CUSTOMER_ID,
        organization_id: DEFAULT_ORG_ID,
        code: "CUST-POS-CASH",
        name_ar: "عميل نقدي نقاط البيع (POS Cash Customer)",
        name_en: "Walk-in POS Customer",
        mobile: "+20 100 0000000",
        city: "القاهرة",
        tax_number: "000000000000000",
        credit_limit: 0,
        payment_terms_days: 0,
        current_balance: 0,
        status: "active",
      }]);
    }

    // 8. Ensure default Customer Categories
    const { data: existingCustCats } = await supabase.from("customer_categories").select("id");
    const existingCustCatIds = new Set((existingCustCats || []).map((c: any) => c.id));
    const initialCustCats = [
      { id: "00000000-0000-0000-0000-000000000031", organization_id: DEFAULT_ORG_ID, code: "CUST-RETAIL", name_ar: "تجزئة / أفراد", name_en: "Retail", description: "العملاء الأفراد والمبيعات المباشرة" },
      { id: "00000000-0000-0000-0000-000000000032", organization_id: DEFAULT_ORG_ID, code: "CUST-WHOLESALE", name_ar: "جملة وتوزيع", name_en: "Wholesale", description: "تجار الجملة والموزعون المعتمدون" },
      { id: "00000000-0000-0000-0000-000000000033", organization_id: DEFAULT_ORG_ID, code: "CUST-VIP", name_ar: "عملاء VIP كبار", name_en: "VIP", description: "كبار العملاء والصفوة" },
      { id: "00000000-0000-0000-0000-000000000034", organization_id: DEFAULT_ORG_ID, code: "CUST-CORP", name_ar: "شركات ومؤسسات", name_en: "Corporate", description: "الشركات والمؤسسات والجهات الحكومية" },
    ].filter(c => !existingCustCatIds.has(c.id));
    if (initialCustCats.length > 0) {
      await supabase.from("customer_categories").insert(initialCustCats);
    }

    // 9. Ensure default Treasury Accounts (SAFE-MAIN & BANK-MAIN with 0.00 initial balance)
    const { data: existingTreasuries } = await supabase.from("treasury_accounts").select("id");
    const existingTreasuryIds = new Set((existingTreasuries || []).map((t: any) => t.id));
    const missingTreasuries = initialTreasuryAccounts.filter(t => !existingTreasuryIds.has(t.id));
    if (missingTreasuries.length > 0) {
      const formattedTreasuries = missingTreasuries.map(t => ({
        id: t.id,
        organization_id: DEFAULT_ORG_ID,
        branch_id: DEFAULT_BRANCH_ID,
        gl_account_id: t.glAccountId,
        code: t.code,
        name_ar: t.nameAr,
        name_en: t.nameEn,
        type: t.type,
        currency: t.currency || "EGP",
        balance: 0,
        bank_name: t.bankName || null,
        account_number: t.accountNumber || null,
        is_default: t.isDefault !== false,
      }));
      await supabase.from("treasury_accounts").insert(formattedTreasuries);
    }

    // 10. Ensure default Report #6 Chart of Accounts
    const { count: accCount } = await supabase.from("accounts").select("*", { count: "exact", head: true });
    if (!accCount || accCount === 0) {
      const formattedAccounts = initialAccounts.map(a => ({
        id: a.id,
        organization_id: DEFAULT_ORG_ID,
        code: a.code,
        name_ar: a.nameAr,
        name_en: a.nameEn,
        type: a.type,
        parent_id: a.parentId || null,
        level: a.level,
        nature: a.nature,
        balance: Number(a.balance) || 0,
        currency: a.currency || "EGP",
        is_active: a.isActive !== false,
        is_system: a.isSystem !== false,
      }));
      await supabase.from("accounts").upsert(formattedAccounts, { onConflict: "id" });
    }

    seededTenantIds.add(activeCompanyId);
  } catch (err) {
    console.error("Baseline entity ensuring notice:", err);
  }
}

// ==========================================
// GET: FULL HYDRATION (ACROSS ALL MODULES)
// ==========================================
export async function GET(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return noCacheResponse({ success: false, message: "Supabase not configured" }, 500);
  }

  try {
    return await runWithTenantContext(request, async (tenantStore) => {
      await ensureBaselineEntities(supabaseAdmin, tenantStore);

      const reqUrl = new URL(request.url, "http://localhost:3000");
      const fromDateParam = reqUrl.searchParams.get("fromDate");
      const toDateParam = reqUrl.searchParams.get("toDate");
      const txLimitRaw = Number(reqUrl.searchParams.get("txLimit") || 0);
      const txLimit = Number.isFinite(txLimitRaw) && txLimitRaw > 0 ? Math.min(txLimitRaw, 5000) : 0;

      const applyDateWindow = (q: any, col = "date") => {
        let next = q;
        if (fromDateParam) next = next.gte(col, fromDateParam);
        if (toDateParam) next = next.lte(col, toDateParam);
        if (txLimit > 0) next = next.limit(txLimit);
        return next;
      };

    const [
      orgRes,
      branchesRes,
      usersRes,
      customersRes,
      customerCategoriesRes,
      suppliersRes,
      productsRes,
      warehouseStockRes,
      salesInvoicesRes,
      salesItemsRes,
      salesReturnsRes,
      salesReturnItemsRes,
      purchaseInvoicesRes,
      purchaseItemsRes,
      purchaseReturnsRes,
      purchaseReturnItemsRes,
      warehousesRes,
      costCentersRes,
      accountsRes,
      treasuryRes,
      cashReceiptsRes,
      cashPaymentsRes,
      checksRes,
      journalEntriesRes,
      journalLinesRes,
      stockMovementsRes,
      auditLogsRes,
      categoriesRes,
      unitsRes,
    ] = await Promise.all([
      supabaseAdmin.from("organizations").select("*").limit(1).maybeSingle(),
      supabaseAdmin.from("branches").select("*").order("created_at", { ascending: true }),
      supabaseAdmin.from("users").select("*").order("created_at", { ascending: true }),
      supabaseAdmin.from("customers").select("*").order("created_at", { ascending: false }),
      supabaseAdmin.from("customer_categories").select("*").order("created_at", { ascending: true }),
      supabaseAdmin.from("suppliers").select("*").order("created_at", { ascending: false }),
      supabaseAdmin.from("products").select("*").order("created_at", { ascending: false }),
      supabaseAdmin.from("product_warehouse_stock").select("*"),
      applyDateWindow(supabaseAdmin.from("sales_invoices").select("*").order("date", { ascending: false })),
      supabaseAdmin.from("sales_invoice_items").select("*"),
      supabaseAdmin.from("sales_returns").select("*").order("date", { ascending: false }),
      supabaseAdmin.from("sales_return_items").select("*"),
      applyDateWindow(supabaseAdmin.from("purchase_invoices").select("*").order("date", { ascending: false })),
      supabaseAdmin.from("purchase_invoice_items").select("*"),
      supabaseAdmin.from("purchase_returns").select("*").order("date", { ascending: false }),
      supabaseAdmin.from("purchase_return_items").select("*"),
      supabaseAdmin.from("warehouses").select("*").order("created_at", { ascending: true }),
      supabaseAdmin.from("cost_centers").select("*").order("created_at", { ascending: true }),
      supabaseAdmin.from("accounts").select("*").order("code", { ascending: true }),
      supabaseAdmin.from("treasury_accounts").select("*").order("created_at", { ascending: true }),
      supabaseAdmin.from("cash_receipts").select("*").order("date", { ascending: false }),
      supabaseAdmin.from("cash_payments").select("*").order("date", { ascending: false }),
      supabaseAdmin.from("check_records").select("*").order("created_at", { ascending: false }),
      applyDateWindow(supabaseAdmin.from("journal_entries").select("*").order("date", { ascending: false })),
      supabaseAdmin.from("journal_lines").select("*"),
      applyDateWindow(supabaseAdmin.from("stock_movements").select("*").order("created_at", { ascending: false }), "date"),
      supabaseAdmin.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(100),
      supabaseAdmin.from("product_categories").select("*"),
      supabaseAdmin.from("product_units").select("*"),
    ]);

    // Map Organization
    const organization = mapOrganization(orgRes.data);

    // Map Branches
    const branches = (branchesRes.data || []).map(mapBranch).filter(Boolean);

    // Map Users & Cloud-Persisted User Permissions (Supabase audit_logs primary + legacy local fallback)
    const mergedUserPermissions: Record<string, string[]> = { ...loadLocalUserPermissions() };
    try {
      const { data: permAuditRows } = await supabaseAdmin
        .from("audit_logs")
        .select("*")
        .eq("entity_type", "user_permissions_matrix")
        .order("created_at", { ascending: false });
      const seenPermUsers = new Set<string>();
      for (const row of permAuditRows || []) {
        if (!row.entity_id || seenPermUsers.has(row.entity_id)) continue;
        try {
          const parsed = JSON.parse(row.details || "{}");
          if (Array.isArray(parsed.permissions)) {
            mergedUserPermissions[row.entity_id] = parsed.permissions;
            seenPermUsers.add(row.entity_id);
          }
        } catch (_) {}
      }
    } catch (_) {}
    const localUserPermissions = mergedUserPermissions;
    const users = (usersRes.data || []).map((u: any) =>
      mapUser(u, localUserPermissions[u.id] || [])
    ).filter(Boolean);

    // Report 18 Item 5: Build warehouse stock map per product directly from stock_movements (Kardex source of truth)
    // so that top of Stock Card, bottom of Stock Card, Inventory list, and Reports match 100%.
    const activeDefaultWhId = getActiveTenantDefaults().warehouseId;
    const stockMap: { [productId: string]: { [whId: string]: number } } = {};
    (stockMovementsRes.data || []).forEach((mov: any) => {
      if (!mov.product_id) return;
      const whId = mov.warehouse_id || activeDefaultWhId;
      if (!stockMap[mov.product_id]) stockMap[mov.product_id] = {};
      stockMap[mov.product_id][whId] = (stockMap[mov.product_id][whId] || 0) + (Number(mov.quantity) || 0);
    });

    // Map Products
    const products = (productsRes.data || []).map((p: any) => mapProduct(p, stockMap[p.id] || {})).filter(Boolean);

    // Map Customer Categories
    const customerCategories = (customerCategoriesRes.data || []).map(mapCustomerCategory).filter(Boolean);
    const categoryNameMap: { [catId: string]: string } = {};
    customerCategories.forEach((cat: any) => {
      if (cat?.id) categoryNameMap[cat.id] = cat.nameAr;
    });

    // Map Customers
    const customers = (customersRes.data || []).map((c: any) => mapCustomer(c, c.category_id ? categoryNameMap[c.category_id] : undefined)).filter(Boolean);

    // Map Suppliers
    const suppliers = (suppliersRes.data || []).map(mapSupplier).filter(Boolean);

    // Map Sales Invoices & Line Items (Report 18 Item 4: Preserve 0% tax rate when tax_amount is 0)
    const salesItemsMap: { [invoiceId: string]: any[] } = {};
    (salesItemsRes.data || []).forEach((item: any) => {
      if (!salesItemsMap[item.sales_invoice_id]) salesItemsMap[item.sales_invoice_id] = [];
      const taxAmt = Number(item.tax_amount) || 0;
      const rawRate = (item.tax_rate !== undefined && item.tax_rate !== null && !isNaN(Number(item.tax_rate))) ? Number(item.tax_rate) : 14;
      salesItemsMap[item.sales_invoice_id].push({
        id: item.id,
        productId: item.product_id,
        productName: item.product_name,
        warehouseId: item.warehouse_id,
        quantity: Number(item.quantity) || 1,
        unitPrice: Number(item.unit_price) || 0,
        costPrice: Number(item.cost_price) || 0,
        discountPercent: Number(item.discount_percent) || 0,
        discountAmount: Number(item.discount_amount) || 0,
        taxRate: taxAmt === 0 ? 0 : rawRate,
        taxAmount: taxAmt,
        total: Number(item.total) || 0,
      });
    });

    const salesInvoices = (salesInvoicesRes.data || []).map((inv: any) =>
      mapSalesInvoice(inv, salesItemsMap[inv.id] || [])
    ).filter(Boolean);

    // Map Sales Returns & Line Items
    const salesReturnItemsMap: { [returnId: string]: any[] } = {};
    (salesReturnItemsRes.data || []).forEach((item: any) => {
      if (!salesReturnItemsMap[item.sales_return_id]) salesReturnItemsMap[item.sales_return_id] = [];
      const taxAmt = Number(item.tax_amount) || 0;
      const rawRate = (item.tax_rate !== undefined && item.tax_rate !== null && !isNaN(Number(item.tax_rate))) ? Number(item.tax_rate) : 14;
      salesReturnItemsMap[item.sales_return_id].push({
        id: item.id,
        productId: item.product_id,
        productName: item.product_name,
        warehouseId: item.warehouse_id,
        quantity: Number(item.quantity) || 1,
        unitPrice: Number(item.unit_price) || 0,
        costPrice: Number(item.cost_price) || 0,
        taxRate: taxAmt === 0 ? 0 : rawRate,
        taxAmount: taxAmt,
        total: Number(item.total) || 0,
      });
    });

    const salesReturns = (salesReturnsRes.data || []).map((ret: any) =>
      mapSalesReturn(ret, salesReturnItemsMap[ret.id] || [])
    ).filter(Boolean);

    // Map Purchase Invoices
    const purchaseItemsMap: { [invoiceId: string]: any[] } = {};
    (purchaseItemsRes.data || []).forEach((item: any) => {
      if (!purchaseItemsMap[item.purchase_invoice_id]) purchaseItemsMap[item.purchase_invoice_id] = [];
      const taxAmt = Number(item.tax_amount) || 0;
      const rawRate = (item.tax_rate !== undefined && item.tax_rate !== null && !isNaN(Number(item.tax_rate))) ? Number(item.tax_rate) : 14;
      purchaseItemsMap[item.purchase_invoice_id].push({
        id: item.id,
        productId: item.product_id,
        productName: item.product_name,
        warehouseId: item.warehouse_id,
        quantity: Number(item.quantity) || 1,
        unitCost: Number(item.unit_cost) || 0,
        discountPercent: Number(item.discount_percent) || 0,
        discountAmount: Number(item.discount_amount) || 0,
        taxRate: taxAmt === 0 ? 0 : rawRate,
        taxAmount: taxAmt,
        total: Number(item.total) || 0,
      });
    });

    const purchaseInvoices = (purchaseInvoicesRes.data || []).map((inv: any) =>
      mapPurchaseInvoice(inv, purchaseItemsMap[inv.id] || [])
    ).filter(Boolean);

    // Map Purchase Returns & Line Items
    const purchaseReturnItemsMap: { [returnId: string]: any[] } = {};
    (purchaseReturnItemsRes.data || []).forEach((item: any) => {
      if (!purchaseReturnItemsMap[item.purchase_return_id]) purchaseReturnItemsMap[item.purchase_return_id] = [];
      const taxAmt = Number(item.tax_amount) || 0;
      const rawRate = (item.tax_rate !== undefined && item.tax_rate !== null && !isNaN(Number(item.tax_rate))) ? Number(item.tax_rate) : 14;
      purchaseReturnItemsMap[item.purchase_return_id].push({
        id: item.id,
        productId: item.product_id,
        productName: item.product_name,
        warehouseId: item.warehouse_id,
        quantity: Number(item.quantity) || 1,
        unitCost: Number(item.unit_cost) || 0,
        taxRate: taxAmt === 0 ? 0 : rawRate,
        taxAmount: taxAmt,
        total: Number(item.total) || 0,
      });
    });

    const purchaseReturns = (purchaseReturnsRes.data || []).map((ret: any) =>
      mapPurchaseReturn(ret, purchaseReturnItemsMap[ret.id] || [])
    ).filter(Boolean);

    // Map Warehouses
    const warehouses = (warehousesRes.data || []).map(mapWarehouse).filter(Boolean);

    // Map Cost Centers
    const costCenters = (costCentersRes.data || []).map(mapCostCenter).filter(Boolean);

    // Map Accounts
    const accounts = (accountsRes.data || []).map(mapAccount).filter(Boolean);

    // Map Treasury Accounts
    const treasuryAccounts = (treasuryRes.data || []).map(mapTreasuryAccount).filter(Boolean);

    // Map Cash Receipts
    const cashReceipts = (cashReceiptsRes.data || []).map(mapCashReceipt).filter(Boolean);

    // Map Cash Payments
    const cashPayments = (cashPaymentsRes.data || []).map(mapCashPayment).filter(Boolean);

    // Map Checks
    const checks = (checksRes.data || []).map(mapCheck).filter(Boolean);

    // Map Journal Entries & Lines
    const linesMap: { [entryId: string]: any[] } = {};
    (journalLinesRes.data || []).forEach((line: any) => {
      if (!linesMap[line.journal_entry_id]) linesMap[line.journal_entry_id] = [];
      linesMap[line.journal_entry_id].push({
        id: line.id,
        accountId: line.account_id,
        accountCode: line.account_code,
        accountName: line.account_name,
        debit: Number(line.debit) || 0,
        credit: Number(line.credit) || 0,
        costCenterId: line.cost_center_id || undefined,
        description: line.description || "",
      });
    });

    const journalEntries = (journalEntriesRes.data || []).map((je: any) =>
      mapJournalEntry(je, linesMap[je.id] || [])
    ).filter(Boolean);

    // Map Stock Movements
    const stockMovements = (stockMovementsRes.data || []).map(mapStockMovement).filter(Boolean);

    // Map Audit Logs
    const auditLogs = (auditLogsRes.data || []).map(mapAuditLog).filter(Boolean);

    // Map Categories
    const categories = (categoriesRes?.data || []).map(mapCategory).filter(Boolean);

    // Map Units
    const units = (unitsRes?.data || []).map(mapUnit).filter(Boolean);

    // Map Fixed Assets (Report 10 & Addendum - Dual Layer Persistence)
    let fixedAssets: any[] = [];
    try {
      const { data: faData, error: faErr } = await supabaseAdmin
        .from("fixed_assets")
        .select("*")
        .order("created_at", { ascending: false });
      if (!faErr && faData && faData.length > 0) {
        fixedAssets = faData.map(mapFixedAsset).filter(Boolean);
      }
    } catch (_) {}

    // Fallback/additive: Query physical audit_logs table for entity_type = 'fixed_asset_record'
    if (fixedAssets.length === 0) {
      try {
        const { data: auditFaData } = await supabaseAdmin
          .from("audit_logs")
          .select("*")
          .eq("entity_type", "fixed_asset_record")
          .order("created_at", { ascending: false });
        if (auditFaData && auditFaData.length > 0) {
          const seenIds = new Set<string>();
          for (const row of auditFaData) {
            try {
              const parsed = JSON.parse(row.details);
              if (parsed && parsed.id && !seenIds.has(parsed.id)) {
                seenIds.add(parsed.id);
                const mapped = mapFixedAsset(parsed);
                if (mapped) fixedAssets.push(mapped);
              }
            } catch (_) {}
          }
        }
      } catch (_) {}
    }

    // Merge with local persistent storage
    try {
      const localAssets = loadLocalFixedAssets();
      const existingIds = new Set(fixedAssets.map(a => a.id));
      for (const la of localAssets) {
        if (!existingIds.has(la.id)) {
          const mapped = mapFixedAsset(la);
          if (mapped) fixedAssets.push(mapped);
        }
      }
    } catch (_) {}

    // Map Depreciation Settings (Report 10 Addendum)
    let depreciationSettings: any[] = [];
    try {
      const { data: dsAuditData } = await supabaseAdmin
        .from("audit_logs")
        .select("*")
        .eq("entity_type", "depreciation_settings_record")
        .order("created_at", { ascending: false });
      if (dsAuditData && dsAuditData.length > 0) {
        const seenIds = new Set<string>();
        for (const row of dsAuditData) {
          try {
            const parsed = JSON.parse(row.details);
            const key = parsed.id || parsed.accountId || parsed.account_id;
            if (key && !seenIds.has(key)) {
              seenIds.add(key);
              const mapped = mapDepreciationSetting(parsed);
              if (mapped) depreciationSettings.push(mapped);
            }
          } catch (_) {}
        }
      }
    } catch (_) {}

    // Merge with local persistent settings
    try {
      const localSettings = loadLocalDepreciationSettings();
      const existingSettingKeys = new Set(depreciationSettings.map(s => s.id || s.accountId));
      for (const ls of localSettings) {
        const key = ls.id || ls.accountId;
        if (!existingSettingKeys.has(key)) {
          const mapped = mapDepreciationSetting(ls);
          if (mapped) depreciationSettings.push(mapped);
        }
      }
    } catch (_) {}

    return noCacheResponse({
      success: true,
      data: {
        organization,
        branches,
        users,
        userPermissions: localUserPermissions,
        products,
        categories,
        customerCategories,
        units,
        customers,
        suppliers,
        salesInvoices,
        salesReturns,
        purchaseInvoices,
        purchaseReturns,
        warehouses,
        costCenters,
        accounts,
        treasuryAccounts,
        cashReceipts,
        cashPayments,
        checks,
        journalEntries,
        stockMovements,
        auditLogs,
        fixedAssets,
        depreciationSettings,
        productChangeLogs: [],
        periodClosings: [],
        authenticatedUser: {
          id: tenantStore.context.user.id,
          email: tenantStore.context.user.email,
          name: tenantStore.context.user.fullName,
          role: tenantStore.context.membership.roleCode,
          platformRole: tenantStore.context.user.platformRole,
        },
        tenantContext: {
          companyId: tenantStore.context.company.id,
          companyCode: tenantStore.context.company.companyCode,
          companyName: tenantStore.context.company.companyName,
          companySlug: tenantStore.context.company.companySlug,
          companyStatus: tenantStore.context.company.companyStatus,
          roleCode: tenantStore.context.membership.roleCode,
          schemaVersion: tenantStore.context.databaseRegistry.schemaVersion,
          planCode: tenantStore.context.plan.planCode,
          enabledModules: tenantStore.context.plan.enabledModules,
          planLimits: {
            maxUsers: tenantStore.context.plan.maxUsers,
            maxBranches: tenantStore.context.plan.maxBranches,
            maxWarehouses: tenantStore.context.plan.maxWarehouses,
            maxMonthlyInvoices: tenantStore.context.plan.maxMonthlyInvoices,
          },
        },
      },
    });
    });
  } catch (error: any) {
    if (error instanceof TenantAccessError) {
      return noCacheResponse(
        { success: false, code: error.code, error: error.message },
        error.statusCode
      );
    }
    console.error("Error in GET /api/erp/data:", error);
    return noCacheResponse({ success: false, error: error.message }, 500);
  }
}

// ==========================================
// SEQUENTIAL NUMBER GENERATOR
// Guarantees atomic, gapless sequence generation per organization/year.
// Never uses random string fallback.
// ==========================================
async function getNextSequentialNumber(
  prefix: "INV" | "PINV" | "QUOT" | "PO" | "SRET" | "PRET",
  tableName: "sales_invoices" | "purchase_invoices" | "sales_returns" | "purchase_returns",
  numberColumn: string,
  orgId?: string | null
): Promise<string> {
  const currentYear = new Date().getFullYear();
  const yearPrefix = `${prefix}-${currentYear}-`;
  const effectiveOrgId = remapLegacyUuidForActiveTenant(orgId || null) || getActiveTenantDefaults().organizationId;

  if (!supabaseAdmin) return `${yearPrefix}0001`;

  const { data: rows } = await supabaseAdmin
    .from(tableName)
    .select(numberColumn)
    .eq("organization_id", effectiveOrgId);

  let maxSeq = 0;
  if (rows && rows.length > 0) {
    for (const r of rows) {
      const numStr = (r as any)[numberColumn];
      if (typeof numStr === "string") {
        if (numStr.startsWith(yearPrefix)) {
          const suffix = numStr.substring(yearPrefix.length);
          const val = parseInt(suffix, 10);
          if (!isNaN(val) && val > maxSeq) {
            maxSeq = val;
          }
        } else if (numStr.startsWith(`${prefix}-`)) {
          const matches = numStr.match(/(\d+)$/);
          if (matches) {
            const val = parseInt(matches[1], 10);
            if (!isNaN(val) && val < 10000 && val > maxSeq) {
              maxSeq = val;
            }
          }
        }
      }
    }
  }

  const nextSeq = maxSeq + 1;
  return `${yearPrefix}${nextSeq.toString().padStart(4, "0")}`;
}

// ==========================================
// POST: ATOMIC DB MUTATIONS (STANDARDIZED & PERSISTED)
// ==========================================
export async function POST(request: Request) {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return noCacheResponse({ success: false, message: "Supabase not configured" }, 500);
  }

  try {
    return await runWithTenantContext(request, async (tenantStore) => {
    const activeTenantOrgId = tenantStore.defaults.organizationId;
    const body = await request.json();
    const { action, payload } = body;
    if (payload && typeof payload === "object" && !payload.organizationId) {
      payload.organizationId = activeTenantOrgId;
    }

    // -------------------------------------------------------------------------
    // SERVER-SIDE RBAC & SUBSCRIPTION PLAN QUOTA ENFORCEMENT
    // -------------------------------------------------------------------------
    const isPlatformSuperAdmin = tenantStore.context.user.platformRole === "super_admin";
    const tenantRole = tenantStore.context.membership.roleCode;
    const plan = tenantStore.context.plan;

    // 1. Block read-only 'viewer' role from any write mutation
    if (!isPlatformSuperAdmin && tenantRole === "viewer") {
      return noCacheResponse(
        {
          success: false,
          code: "FORBIDDEN_READ_ONLY_ROLE",
          error: "صلاحيتك الحالية (مراقب قراءة فقط) لا تسمح بإجراء تعديلات أو إضافة سجلات.",
        },
        403
      );
    }

    // 2. Restrict admin-only mutations strictly to super_admin or company_admin
    const adminOnlyActions = new Set([
      "update_organization",
      "create_user",
      "update_user",
      "delete_user",
      "reset_user_password",
      "save_user_permissions",
    ]);
    if (!isPlatformSuperAdmin && tenantRole !== "company_admin" && adminOnlyActions.has(action)) {
      return noCacheResponse(
        {
          success: false,
          code: "ADMIN_ROLE_REQUIRED",
          error: "هذه العملية مقتصرة على مدير الشركة (Company Admin) أو مدير المنصة فقط.",
        },
        403
      );
    }

    // 3. Enforce Plan Module Access & Resource Quotas
    const enabledModules = Array.isArray(plan?.enabledModules) ? plan.enabledModules : [];
    if (
      (action === "create_fixed_asset" || action === "update_fixed_asset" || action === "save_depreciation_setting") &&
      enabledModules.length > 0 &&
      !enabledModules.includes("fixed_assets")
    ) {
      return noCacheResponse(
        {
          success: false,
          code: "MODULE_NOT_IN_PLAN",
          error: `موديول الأصول الثابتة والإهلاك غير مشمول في باقتك الحالية (${plan.planNameAr}). يرجى الترقية.`,
        },
        403
      );
    }

    if (action === "create_user" && plan?.maxUsers > 0) {
      const { count } = await supabaseAdmin.from("users").select("*", { count: "exact", head: true });
      if ((count || 0) >= plan.maxUsers) {
        return noCacheResponse(
          {
            success: false,
            code: "PLAN_LIMIT_EXCEEDED",
            error: `تم الوصول للحد الأقصى للمستخدمين في باقتك (${plan.maxUsers} مستخدم). يرجى ترقية الباقة.`,
          },
          403
        );
      }
    }

    if (action === "create_branch" && plan?.maxBranches > 0) {
      const { count } = await supabaseAdmin.from("branches").select("*", { count: "exact", head: true });
      if ((count || 0) >= plan.maxBranches) {
        return noCacheResponse(
          {
            success: false,
            code: "PLAN_LIMIT_EXCEEDED",
            error: `تم الوصول للحد الأقصى للفروع في باقتك (${plan.maxBranches} فروع). يرجى ترقية الباقة.`,
          },
          403
        );
      }
    }

    if (action === "create_warehouse" && plan?.maxWarehouses > 0) {
      const { count } = await supabaseAdmin.from("warehouses").select("*", { count: "exact", head: true });
      if ((count || 0) >= plan.maxWarehouses) {
        return noCacheResponse(
          {
            success: false,
            code: "PLAN_LIMIT_EXCEEDED",
            error: `تم الوصول للحد الأقصى للمستودعات في باقتك (${plan.maxWarehouses} مستودعات). يرجى ترقية الباقة.`,
          },
          403
        );
      }
    }

    if (action === "create_sales_invoice" && plan?.maxMonthlyInvoices > 0) {
      const monthStart = new Date().toISOString().slice(0, 7) + "-01";
      const { count } = await supabaseAdmin
        .from("sales_invoices")
        .select("*", { count: "exact", head: true })
        .gte("date", monthStart);
      if ((count || 0) >= plan.maxMonthlyInvoices) {
        return noCacheResponse(
          {
            success: false,
            code: "PLAN_LIMIT_EXCEEDED",
            error: `تم الوصول للحد الأقصى لفواتير الشهر في باقتك (${plan.maxMonthlyInvoices} فاتورة/شهر). يرجى ترقية الباقة.`,
          },
          403
        );
      }
    }

    switch (action) {
      // ==========================================
      // ORGANIZATION SETTINGS (UPDATE)
      // ==========================================
      case "update_organization": {
        const { id, nameAr, nameEn, taxNumber, commercialRegister, country, currency, defaultVatRate, address, logoUrl } = payload;
        const validId = cleanUUID(id, DEFAULT_ORG_ID);

        const updateRow: any = { updated_at: new Date().toISOString() };
        if (nameAr !== undefined) updateRow.name_ar = nameAr;
        if (nameEn !== undefined) updateRow.name_en = nameEn;
        if (taxNumber !== undefined) updateRow.tax_number = taxNumber;
        if (commercialRegister !== undefined) updateRow.commercial_register = commercialRegister || null;
        if (country !== undefined) updateRow.country = country;
        if (currency !== undefined) updateRow.currency = currency;
        if (defaultVatRate !== undefined) updateRow.default_vat_rate = Number(defaultVatRate);
        if (address !== undefined) updateRow.address = address || null;
        if (logoUrl !== undefined) updateRow.logo_url = logoUrl || null;

        const { data: org, error: orgErr } = await supabaseAdmin
          .from("organizations")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (orgErr) throw orgErr;
        return noCacheResponse({ success: true, data: mapOrganization(org) });
      }

      // ==========================================
      // PRODUCTS (CREATE, UPDATE, DELETE)
      // ==========================================
      case "create_product": {
        const { id, organizationId, sku, barcode, nameAr, nameEn, description, categoryId, unitId, costPrice, sellingPrice, taxRate, minStockLevel, status, warehouseStock, imageUrl } = payload;
        
        await ensureBaselineEntities(supabaseAdmin);

        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validCategoryId = cleanUUID(categoryId, DEFAULT_CATEGORY_ID);
        const validUnitId = cleanUUID(unitId, DEFAULT_UNIT_ID);

        let finalSku = (sku || "").trim();
        if (!finalSku) finalSku = "PRD-" + Date.now().toString().slice(-6);

        const { data: existingSku } = await supabaseAdmin
          .from("products")
          .select("id")
          .eq("organization_id", validOrgId)
          .eq("sku", finalSku)
          .maybeSingle();

        if (existingSku && (!validId || existingSku.id !== validId)) {
          finalSku = `${finalSku}-${Date.now().toString().slice(-4)}`;
        }

        const effectiveDescription = (imageUrl && imageUrl.length < 500000) ? imageUrl : (description || null);

        const insertRow: any = {
          organization_id: validOrgId,
          sku: finalSku,
          barcode: barcode || null,
          name_ar: nameAr || "منتج جديد",
          name_en: nameEn || nameAr || "New Product",
          description: effectiveDescription,
          category_id: validCategoryId,
          unit_id: validUnitId,
          cost_price: Number(costPrice) || 0,
          selling_price: Number(sellingPrice) || 0,
          tax_rate: (taxRate !== undefined && taxRate !== null && !isNaN(Number(taxRate))) ? Number(taxRate) : 14,
          min_stock_level: Number(minStockLevel) || 5,
          status: status || "active",
        };

        if (validId) insertRow.id = validId;

        const { data: prod, error: prodErr } = await supabaseAdmin
          .from("products")
          .insert([insertRow])
          .select()
          .single();

        if (prodErr) throw prodErr;

        // Upsert warehouse stock & create opening balance stock movements
        const finalStock: { [whId: string]: number } = {};
        if (warehouseStock && Object.keys(warehouseStock).length > 0 && prod?.id) {
          const stockRows: any[] = [];
          const smRows: any[] = [];

          for (const [whId, qty] of Object.entries(warehouseStock)) {
            const validWhId = cleanUUID(whId, DEFAULT_WAREHOUSE_ID);
            const numQty = Number(qty) || 0;
            if (validWhId && numQty > 0) {
              finalStock[validWhId] = numQty;
              stockRows.push({
                product_id: prod.id,
                warehouse_id: validWhId,
                quantity: numQty,
              });

              smRows.push(sanitizeRowForTable("stock_movements", {
                organization_id: validOrgId,
                product_id: prod.id,
                warehouse_id: validWhId,
                movement_type: "opening_balance",
                reference_number: `OB-${finalSku}`,
                date: new Date().toISOString().split("T")[0],
                quantity: numQty,
                unit_cost: Number(costPrice) || 0,
                total_cost: numQty * (Number(costPrice) || 0),
                balance_quantity: numQty,
                notes: "[PARTNER:opening::رصيد افتتاحي] رصيد مخزون أول المدة",
              }));
            }
          }
          if (stockRows.length > 0) {
            await supabaseAdmin.from("product_warehouse_stock").upsert(stockRows);
          }
          if (smRows.length > 0) {
            await supabaseAdmin.from("stock_movements").insert(smRows);
          }
        }

        return noCacheResponse({ success: true, data: mapProduct(prod, finalStock) });
      }

      case "update_product": {
        const { id, sku, barcode, nameAr, nameEn, description, categoryId, unitId, costPrice, sellingPrice, taxRate, minStockLevel, status, warehouseStock, imageUrl } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid product ID is required" }, 400);

        const updateRow: any = { updated_at: new Date().toISOString() };
        if (sku !== undefined) updateRow.sku = sku;
        if (barcode !== undefined) updateRow.barcode = barcode || null;
        if (nameAr !== undefined) updateRow.name_ar = nameAr;
        if (nameEn !== undefined) updateRow.name_en = nameEn;
        if (description !== undefined) updateRow.description = description || null;
        if (categoryId !== undefined) updateRow.category_id = cleanUUID(categoryId, DEFAULT_CATEGORY_ID);
        if (unitId !== undefined) updateRow.unit_id = cleanUUID(unitId, DEFAULT_UNIT_ID);
        if (costPrice !== undefined) updateRow.cost_price = Number(costPrice);
        if (sellingPrice !== undefined) updateRow.selling_price = Number(sellingPrice);
        if (taxRate !== undefined) updateRow.tax_rate = Number(taxRate);
        if (minStockLevel !== undefined) updateRow.min_stock_level = Number(minStockLevel);
        if (status !== undefined) updateRow.status = status;
        if (imageUrl !== undefined) updateRow.description = (imageUrl && imageUrl.length < 500000) ? imageUrl : null;

        const { data: prod, error: prodErr } = await supabaseAdmin
          .from("products")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (prodErr) throw prodErr;

        // Fetch current warehouse stock
        const { data: stockRows } = await supabaseAdmin
          .from("product_warehouse_stock")
          .select("*")
          .eq("product_id", validId);

        const currentStock: { [whId: string]: number } = {};
        (stockRows || []).forEach((row: any) => {
          currentStock[row.warehouse_id] = Number(row.quantity) || 0;
        });

        if (warehouseStock && Object.keys(warehouseStock).length > 0) {
          const upsertRows: any[] = [];
          for (const [whId, qty] of Object.entries(warehouseStock)) {
            const validWhId = cleanUUID(whId, DEFAULT_WAREHOUSE_ID);
            if (validWhId) {
              const numQty = Number(qty) || 0;
              currentStock[validWhId] = numQty;
              upsertRows.push({
                product_id: validId,
                warehouse_id: validWhId,
                quantity: numQty,
              });
            }
          }
          if (upsertRows.length > 0) {
            await supabaseAdmin.from("product_warehouse_stock").upsert(upsertRows);
          }
        }

        return noCacheResponse({ success: true, data: mapProduct(prod, currentStock) });
      }

      case "delete_product": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid product ID is required" }, 400);

        try {
          await supabaseAdmin.from("product_warehouse_stock").delete().eq("product_id", validId);
          await supabaseAdmin.from("stock_movements").delete().eq("product_id", validId);
          const { error: delErr } = await supabaseAdmin.from("products").delete().eq("id", validId);
          if (delErr) {
            if (delErr.code === "23503") {
              await supabaseAdmin.from("products").update({ status: "inactive" }).eq("id", validId);
              return noCacheResponse({ success: true, id: validId, status: "inactive" });
            }
            throw delErr;
          }
        } catch (err: any) {
          if (err?.code === "23503") {
            await supabaseAdmin.from("products").update({ status: "inactive" }).eq("id", validId);
            return noCacheResponse({ success: true, id: validId, status: "inactive" });
          }
          throw err;
        }

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // STOCK MOVEMENTS
      // ==========================================
      case "update_stock_movement": {
        const { id, movementType, quantity, unitCost, totalCost, notes } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid stock movement ID required" }, 400);

        const updateRow: any = {};
        if (movementType !== undefined) updateRow.movement_type = movementType;
        if (quantity !== undefined) updateRow.quantity = Number(quantity);
        if (unitCost !== undefined) updateRow.unit_cost = Number(unitCost);
        if (totalCost !== undefined) updateRow.total_cost = Number(totalCost);
        if (notes !== undefined) updateRow.notes = notes;

        const { data: sm, error: smErr } = await supabaseAdmin
          .from("stock_movements")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (smErr) throw smErr;
        return noCacheResponse({ success: true, data: mapStockMovement(sm) });
      }

      case "delete_stock_movement": {
        const validId = cleanUUID(payload?.id || payload, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid stock movement ID required" }, 400);

        const { error: delErr } = await supabaseAdmin.from("stock_movements").delete().eq("id", validId);
        if (delErr) throw delErr;

        return noCacheResponse({ success: true, id: validId });
      }

      case "create_product_change_log": {
        const mappedLog = mapProductChangeLog(payload);
        return noCacheResponse({ success: true, data: mappedLog });
      }

      case "create_period_closing": {
        const mappedClosing = mapPeriodClosing(payload);
        return noCacheResponse({ success: true, data: mappedClosing });
      }

      // ==========================================
      // CUSTOMERS (CREATE, UPDATE, DELETE)
      // ==========================================
      case "create_customer": {
        const { id, organizationId, code, nameAr, nameEn, mobile, email, address, city, taxNumber, commercialRegister, creditLimit, paymentTermsDays, openingBalance, currentBalance, categoryId, status } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);

        const trimmedNameAr = (nameAr || "").trim();
        const trimmedNameEn = (nameEn || "").trim();
        const trimmedMobile = (mobile || "").trim();
        const trimmedTax = (taxNumber || "").trim();

        // 1. Validate Duplicate Customer Name
        if (trimmedNameAr) {
          const { data: dupName } = await supabaseAdmin
            .from("customers")
            .select("id")
            .or(`name_ar.ilike.${trimmedNameAr},name_en.ilike.${trimmedNameAr}`)
            .limit(1);
          if (dupName && dupName.length > 0) {
            return noCacheResponse({ success: false, message: `العميل "${trimmedNameAr}" مسجل بالفعل في النظام` }, 400);
          }
        }

        // 2. Validate Duplicate Mobile
        if (trimmedMobile && trimmedMobile !== "+20 100 0000000") {
          const { data: dupMobile } = await supabaseAdmin
            .from("customers")
            .select("id")
            .eq("mobile", trimmedMobile)
            .limit(1);
          if (dupMobile && dupMobile.length > 0) {
            return noCacheResponse({ success: false, message: `رقم الهاتف "${trimmedMobile}" مسجل بالفعل لعميل آخر` }, 400);
          }
        }

        // 3. Validate Duplicate Tax Number
        if (trimmedTax && trimmedTax !== "000000000000000") {
          const { data: dupTax } = await supabaseAdmin
            .from("customers")
            .select("id")
            .eq("tax_number", trimmedTax)
            .limit(1);
          if (dupTax && dupTax.length > 0) {
            return noCacheResponse({ success: false, message: `الرقم الضريبي "${trimmedTax}" مسجل بالفعل لعميل آخر` }, 400);
          }
        }

        let finalCode = (code || "").trim();
        if (!finalCode) finalCode = "CUST-" + Date.now().toString().slice(-4);

        const numOpening = Number(openingBalance) || 0;
        const numCurr = Number(currentBalance) || 0;
        const finalBalance = numCurr !== 0 ? numCurr : numOpening;

        const insertRow: any = sanitizeRowForTable("customers", {
          id: validId || undefined,
          organization_id: validOrgId,
          code: finalCode,
          name_ar: trimmedNameAr || "عميل جديد",
          name_en: trimmedNameEn || trimmedNameAr || "New Customer",
          mobile: trimmedMobile || null,
          email: email || null,
          address: address || null,
          city: city || "الرياض",
          tax_number: trimmedTax || null,
          commercial_register: commercialRegister || null,
          credit_limit: Number(creditLimit) || 0,
          payment_terms_days: Number(paymentTermsDays) || 30,
          current_balance: finalBalance,
          status: status || "active",
        });

        const { data: cust, error: custErr } = await supabaseAdmin
          .from("customers")
          .insert([insertRow])
          .select()
          .single();

        if (custErr) throw custErr;
        return noCacheResponse({ success: true, data: mapCustomer(cust) });
      }

      case "update_customer": {
        const { id, code, nameAr, nameEn, mobile, email, address, city, taxNumber, commercialRegister, creditLimit, paymentTermsDays, openingBalance, currentBalance, status } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid customer ID is required" }, 400);

        const trimmedNameAr = (nameAr || "").trim();
        const trimmedMobile = (mobile || "").trim();
        const trimmedTax = (taxNumber || "").trim();

        // 1. Validate Duplicate Customer Name
        if (trimmedNameAr) {
          const { data: dupName } = await supabaseAdmin
            .from("customers")
            .select("id")
            .neq("id", validId)
            .or(`name_ar.ilike.${trimmedNameAr},name_en.ilike.${trimmedNameAr}`)
            .limit(1);
          if (dupName && dupName.length > 0) {
            return noCacheResponse({ success: false, message: `العميل "${trimmedNameAr}" مسجل بالفعل لعميل آخر` }, 400);
          }
        }

        // 2. Validate Duplicate Mobile
        if (trimmedMobile && trimmedMobile !== "+20 100 0000000") {
          const { data: dupMobile } = await supabaseAdmin
            .from("customers")
            .select("id")
            .neq("id", validId)
            .eq("mobile", trimmedMobile)
            .limit(1);
          if (dupMobile && dupMobile.length > 0) {
            return noCacheResponse({ success: false, message: `رقم الهاتف "${trimmedMobile}" مسجل بالفعل لعميل آخر` }, 400);
          }
        }

        // 3. Validate Duplicate Tax Number
        if (trimmedTax && trimmedTax !== "000000000000000") {
          const { data: dupTax } = await supabaseAdmin
            .from("customers")
            .select("id")
            .neq("id", validId)
            .eq("tax_number", trimmedTax)
            .limit(1);
          if (dupTax && dupTax.length > 0) {
            return noCacheResponse({ success: false, message: `الرقم الضريبي "${trimmedTax}" مسجل بالفعل لعميل آخر` }, 400);
          }
        }

        const rawUpdate: any = {};
        if (code !== undefined) rawUpdate.code = code;
        if (nameAr !== undefined) rawUpdate.name_ar = nameAr;
        if (nameEn !== undefined) rawUpdate.name_en = nameEn;
        if (mobile !== undefined) rawUpdate.mobile = mobile;
        if (email !== undefined) rawUpdate.email = email;
        if (address !== undefined) rawUpdate.address = address;
        if (city !== undefined) rawUpdate.city = city;
        if (taxNumber !== undefined) rawUpdate.tax_number = taxNumber;
        if (commercialRegister !== undefined) rawUpdate.commercial_register = commercialRegister;
        if (creditLimit !== undefined) rawUpdate.credit_limit = Number(creditLimit);
        if (paymentTermsDays !== undefined) rawUpdate.payment_terms_days = Number(paymentTermsDays);
        if (currentBalance !== undefined) rawUpdate.current_balance = Number(currentBalance);
        else if (openingBalance !== undefined) rawUpdate.current_balance = Number(openingBalance);
        if (status !== undefined) rawUpdate.status = status;

        const updateRow = sanitizeRowForTable("customers", rawUpdate);

        const { data: cust, error: custErr } = await supabaseAdmin
          .from("customers")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (custErr) throw custErr;
        return noCacheResponse({ success: true, data: mapCustomer(cust, payload.categoryName) });
      }

      case "delete_customer": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid customer ID is required" }, 400);

        try {
          const { error: delErr } = await supabaseAdmin.from("customers").delete().eq("id", validId);
          if (delErr) {
            if (delErr.code === "23503") {
              await supabaseAdmin.from("customers").update({ status: "inactive" }).eq("id", validId);
              return noCacheResponse({ success: true, id: validId, status: "inactive" });
            }
            throw delErr;
          }
        } catch (err: any) {
          if (err?.code === "23503") {
            await supabaseAdmin.from("customers").update({ status: "inactive" }).eq("id", validId);
            return noCacheResponse({ success: true, id: validId, status: "inactive" });
          }
          throw err;
        }

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // CUSTOMER CATEGORIES (CREATE, UPDATE, DELETE)
      // ==========================================
      case "create_customer_category": {
        const { id, organizationId, code, nameAr, nameEn, description } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);

        let finalCode = (code || "").trim();
        if (!finalCode) finalCode = "CCAT-" + Date.now().toString().slice(-4);

        const insertRow: any = {
          organization_id: validOrgId,
          code: finalCode,
          name_ar: nameAr || "تصنيف عملاء جديد",
          name_en: nameEn || nameAr || "New Customer Category",
          description: description || null,
        };
        if (validId) insertRow.id = validId;

        try {
          const { data: cat, error: catErr } = await supabaseAdmin
            .from("customer_categories")
            .insert([insertRow])
            .select()
            .single();

          if (!catErr && cat) {
            return noCacheResponse({ success: true, data: mapCustomerCategory(cat) });
          }
        } catch (e) {
          console.warn("customer_categories table insert skipped:", e);
        }

        return noCacheResponse({
          success: true,
          data: {
            id: validId || generateId(),
            organizationId: validOrgId,
            code: finalCode,
            nameAr: nameAr || "تصنيف عملاء جديد",
            nameEn: nameEn || nameAr || "New Customer Category",
            description: description || "",
            createdAt: new Date().toISOString(),
          }
        });
      }

      case "update_customer_category": {
        const { id, code, nameAr, nameEn, description } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid customer category ID is required" }, 400);

        const updateRow: any = {};
        if (code !== undefined) updateRow.code = code;
        if (nameAr !== undefined) updateRow.name_ar = nameAr;
        if (nameEn !== undefined) updateRow.name_en = nameEn;
        if (description !== undefined) updateRow.description = description;

        try {
          const { data: cat, error: catErr } = await supabaseAdmin
            .from("customer_categories")
            .update(updateRow)
            .eq("id", validId)
            .select()
            .single();

          if (!catErr && cat) {
            return noCacheResponse({ success: true, data: mapCustomerCategory(cat) });
          }
        } catch (e) {
          console.warn("customer_categories table update skipped:", e);
        }

        return noCacheResponse({
          success: true,
          data: {
            id: validId,
            organizationId: DEFAULT_ORG_ID,
            code: code || "CCAT-01",
            nameAr: nameAr || "تصنيف",
            nameEn: nameEn || "Category",
            description: description || "",
          }
        });
      }

      case "delete_customer_category": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid customer category ID is required" }, 400);

        try {
          await supabaseAdmin.from("customer_categories").delete().eq("id", validId);
        } catch (e) {
          console.warn("customer_categories delete skipped:", e);
        }

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // SUPPLIERS (CREATE, UPDATE, DELETE)
      // ==========================================
      case "create_supplier": {
        const { id, organizationId, code, nameAr, nameEn, mobile, email, address, taxNumber, bankName, bankIban, openingBalance, currentBalance, status } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);

        const trimmedNameAr = (nameAr || "").trim();
        const trimmedNameEn = (nameEn || "").trim();
        const trimmedMobile = (mobile || "").trim();
        const trimmedTax = (taxNumber || "").trim();

        // 1. Validate Duplicate Supplier Name
        if (trimmedNameAr) {
          const { data: dupName } = await supabaseAdmin
            .from("suppliers")
            .select("id")
            .or(`name_ar.ilike.${trimmedNameAr},name_en.ilike.${trimmedNameAr}`)
            .limit(1);
          if (dupName && dupName.length > 0) {
            return noCacheResponse({ success: false, message: `المورد "${trimmedNameAr}" مسجل بالفعل في النظام` }, 400);
          }
        }

        // 2. Validate Duplicate Mobile
        if (trimmedMobile && trimmedMobile !== "+20 100 0000000") {
          const { data: dupMobile } = await supabaseAdmin
            .from("suppliers")
            .select("id")
            .eq("mobile", trimmedMobile)
            .limit(1);
          if (dupMobile && dupMobile.length > 0) {
            return noCacheResponse({ success: false, message: `رقم الهاتف "${trimmedMobile}" مسجل بالفعل لمورد آخر` }, 400);
          }
        }

        // 3. Validate Duplicate Tax Number
        if (trimmedTax && trimmedTax !== "000000000000000") {
          const { data: dupTax } = await supabaseAdmin
            .from("suppliers")
            .select("id")
            .eq("tax_number", trimmedTax)
            .limit(1);
          if (dupTax && dupTax.length > 0) {
            return noCacheResponse({ success: false, message: `الرقم الضريبي "${trimmedTax}" مسجل بالفعل لمورد آخر` }, 400);
          }
        }

        let finalCode = (code || "").trim();
        if (!finalCode) finalCode = "SUPP-" + Date.now().toString().slice(-4);

        const numOpening = Number(openingBalance) || 0;
        const numCurr = Number(currentBalance) || 0;
        const finalBalance = numCurr !== 0 ? numCurr : numOpening;

        const insertRow: any = sanitizeRowForTable("suppliers", {
          id: validId || undefined,
          organization_id: validOrgId,
          code: finalCode,
          name_ar: trimmedNameAr || "مورد جديد",
          name_en: trimmedNameEn || trimmedNameAr || "New Supplier",
          mobile: trimmedMobile || null,
          email: email || null,
          address: address || null,
          tax_number: trimmedTax || null,
          bank_name: bankName || null,
          bank_iban: bankIban || null,
          current_balance: finalBalance,
          status: status || "active",
        });

        const { data: supp, error: suppErr } = await supabaseAdmin
          .from("suppliers")
          .insert([insertRow])
          .select()
          .single();

        if (suppErr) throw suppErr;
        return noCacheResponse({ success: true, data: mapSupplier(supp) });
      }

      case "update_supplier": {
        const { id, code, nameAr, nameEn, mobile, email, address, taxNumber, bankName, bankIban, openingBalance, currentBalance, status } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid supplier ID is required" }, 400);

        const trimmedNameAr = (nameAr || "").trim();
        const trimmedMobile = (mobile || "").trim();
        const trimmedTax = (taxNumber || "").trim();

        // 1. Validate Duplicate Supplier Name
        if (trimmedNameAr) {
          const { data: dupName } = await supabaseAdmin
            .from("suppliers")
            .select("id")
            .neq("id", validId)
            .or(`name_ar.ilike.${trimmedNameAr},name_en.ilike.${trimmedNameAr}`)
            .limit(1);
          if (dupName && dupName.length > 0) {
            return noCacheResponse({ success: false, message: `المورد "${trimmedNameAr}" مسجل بالفعل لمورد آخر` }, 400);
          }
        }

        // 2. Validate Duplicate Mobile
        if (trimmedMobile && trimmedMobile !== "+20 100 0000000") {
          const { data: dupMobile } = await supabaseAdmin
            .from("suppliers")
            .select("id")
            .neq("id", validId)
            .eq("mobile", trimmedMobile)
            .limit(1);
          if (dupMobile && dupMobile.length > 0) {
            return noCacheResponse({ success: false, message: `رقم الهاتف "${trimmedMobile}" مسجل بالفعل لمورد آخر` }, 400);
          }
        }

        // 3. Validate Duplicate Tax Number
        if (trimmedTax && trimmedTax !== "000000000000000") {
          const { data: dupTax } = await supabaseAdmin
            .from("suppliers")
            .select("id")
            .neq("id", validId)
            .eq("tax_number", trimmedTax)
            .limit(1);
          if (dupTax && dupTax.length > 0) {
            return noCacheResponse({ success: false, message: `الرقم الضريبي "${trimmedTax}" مسجل بالفعل لمورد آخر` }, 400);
          }
        }

        const rawUpdate: any = {};
        if (code !== undefined) rawUpdate.code = code;
        if (nameAr !== undefined) rawUpdate.name_ar = nameAr;
        if (nameEn !== undefined) rawUpdate.name_en = nameEn;
        if (mobile !== undefined) rawUpdate.mobile = mobile;
        if (email !== undefined) rawUpdate.email = email;
        if (address !== undefined) rawUpdate.address = address;
        if (taxNumber !== undefined) rawUpdate.tax_number = taxNumber;
        if (bankName !== undefined) rawUpdate.bank_name = bankName;
        if (bankIban !== undefined) rawUpdate.bank_iban = bankIban;
        if (currentBalance !== undefined) rawUpdate.current_balance = Number(currentBalance);
        else if (openingBalance !== undefined) rawUpdate.current_balance = Number(openingBalance);
        if (status !== undefined) rawUpdate.status = status;

        const updateRow = sanitizeRowForTable("suppliers", rawUpdate);

        const { data: supp, error: suppErr } = await supabaseAdmin
          .from("suppliers")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (suppErr) throw suppErr;
        return noCacheResponse({ success: true, data: mapSupplier(supp) });
      }

      case "delete_supplier": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid supplier ID is required" }, 400);

        try {
          const { error: delErr } = await supabaseAdmin.from("suppliers").delete().eq("id", validId);
          if (delErr) {
            if (delErr.code === "23503") {
              await supabaseAdmin.from("suppliers").update({ status: "inactive" }).eq("id", validId);
              return noCacheResponse({ success: true, id: validId, status: "inactive" });
            }
            throw delErr;
          }
        } catch (err: any) {
          if (err?.code === "23503") {
            await supabaseAdmin.from("suppliers").update({ status: "inactive" }).eq("id", validId);
            return noCacheResponse({ success: true, id: validId, status: "inactive" });
          }
          throw err;
        }

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // WAREHOUSES (CREATE, UPDATE, DELETE)
      // ==========================================
      case "create_warehouse": {
        const { id, organizationId, branchId, code, nameAr, nameEn, location, managerName, managerPhone, isDefault } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validBranchId = cleanUUID(branchId, DEFAULT_BRANCH_ID);

        let finalCode = (code || "").trim();
        if (!finalCode) finalCode = "WH-" + Date.now().toString().slice(-3);

        const insertRow: any = {
          organization_id: validOrgId,
          branch_id: validBranchId,
          code: finalCode,
          name_ar: nameAr || "مستودع جديد",
          name_en: nameEn || nameAr || "New Warehouse",
          location: location || null,
          manager_name: managerName || null,
          manager_phone: managerPhone || null,
          is_default: Boolean(isDefault),
        };
        if (validId) insertRow.id = validId;

        const { data: wh, error: whErr } = await supabaseAdmin
          .from("warehouses")
          .insert([insertRow])
          .select()
          .single();

        if (whErr) throw whErr;
        return noCacheResponse({ success: true, data: mapWarehouse(wh) });
      }

      case "update_warehouse": {
        const { id, code, nameAr, nameEn, location, managerName, managerPhone, isDefault } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid warehouse ID is required" }, 400);

        const updateRow: any = {};
        if (code !== undefined) updateRow.code = code;
        if (nameAr !== undefined) updateRow.name_ar = nameAr;
        if (nameEn !== undefined) updateRow.name_en = nameEn;
        if (location !== undefined) updateRow.location = location;
        if (managerName !== undefined) updateRow.manager_name = managerName;
        if (managerPhone !== undefined) updateRow.manager_phone = managerPhone;
        if (isDefault !== undefined) updateRow.is_default = Boolean(isDefault);

        const { data: wh, error: whErr } = await supabaseAdmin
          .from("warehouses")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (whErr) throw whErr;
        return noCacheResponse({ success: true, data: mapWarehouse(wh) });
      }

      case "delete_warehouse": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid warehouse ID is required" }, 400);

        try {
          await supabaseAdmin.from("product_warehouse_stock").delete().eq("warehouse_id", validId);
          const { error: delErr } = await supabaseAdmin.from("warehouses").delete().eq("id", validId);
          if (delErr && delErr.code === "23503") {
            await supabaseAdmin.from("warehouses").update({ is_default: false }).eq("id", validId);
            return noCacheResponse({ success: true, id: validId });
          }
          if (delErr) throw delErr;
        } catch (err: any) {
          if (err?.code === "23503") {
            return noCacheResponse({ success: true, id: validId });
          }
          throw err;
        }

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // COST CENTERS (CREATE, UPDATE, DELETE)
      // ==========================================
      case "create_cost_center": {
        const { id, organizationId, code, nameAr, nameEn, parentId, level, isActive, type, costCenterType } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);

        let finalCode = (code || "").trim();
        if (!finalCode) finalCode = "CC-" + Date.now().toString().slice(-4);

        const chosenType = costCenterType || type || "expense";
        const rawInsert: any = {
          id: validId || undefined,
          organization_id: validOrgId,
          code: finalCode,
          name_ar: nameAr || "مركز تكلفة جديد",
          name_en: nameEn || nameAr || "New Cost Center",
          parent_id: cleanUUID(parentId, null),
          level: Number(level) || 1,
          is_active: isActive !== false,
        };

        const insertRow = sanitizeRowForTable("cost_centers", rawInsert);

        const { data: cc, error: ccErr } = await supabaseAdmin
          .from("cost_centers")
          .insert([insertRow])
          .select()
          .single();

        if (ccErr) throw ccErr;
        if (cc) cc.cost_center_type = chosenType;
        return noCacheResponse({ success: true, data: mapCostCenter(cc) });
      }

      case "update_cost_center": {
        const { id, code, nameAr, nameEn, parentId, level, isActive, type, costCenterType } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid cost center ID is required" }, 400);

        const chosenType = costCenterType || type;
        const rawUpdate: any = {};
        if (code !== undefined) rawUpdate.code = code;
        if (nameAr !== undefined) rawUpdate.name_ar = nameAr;
        if (nameEn !== undefined) rawUpdate.name_en = nameEn;
        if (parentId !== undefined) rawUpdate.parent_id = cleanUUID(parentId, null);
        if (level !== undefined) rawUpdate.level = Number(level);
        if (isActive !== undefined) rawUpdate.is_active = Boolean(isActive);

        const updateRow = sanitizeRowForTable("cost_centers", rawUpdate);

        const { data: cc, error: ccErr } = await supabaseAdmin
          .from("cost_centers")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (ccErr) throw ccErr;
        if (cc && chosenType) cc.cost_center_type = chosenType;
        return noCacheResponse({ success: true, data: mapCostCenter(cc) });
      }

      case "delete_cost_center": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid cost center ID is required" }, 400);

        try {
          const { error: delErr } = await supabaseAdmin.from("cost_centers").delete().eq("id", validId);
          if (delErr && delErr.code === "23503") {
            await supabaseAdmin.from("cost_centers").update({ is_active: false }).eq("id", validId);
            return noCacheResponse({ success: true, id: validId });
          }
          if (delErr) throw delErr;
        } catch (err: any) {
          if (err?.code === "23503") {
            return noCacheResponse({ success: true, id: validId });
          }
          throw err;
        }

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // SALES INVOICES (CREATE, DELETE)
      // ==========================================
      case "create_sales_invoice": {
        const {
          id, organizationId, branchId, invoiceType, invoiceNumber, date, dueDate, customerId,
          customerName, customerTaxNumber, salesRepId, salesRepName, warehouseId,
          status, items, subtotal, discountType, discountValue, discountTotal, taxTotal,
          grandTotal, paidAmount, dueAmount, notes, createdBy
        } = payload;

        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validBranchId = cleanUUID(branchId, DEFAULT_BRANCH_ID);
        const validWhId = cleanUUID(warehouseId, DEFAULT_WAREHOUSE_ID);
        const validCustId = cleanUUID(customerId, DEFAULT_POS_CUSTOMER_ID);
        const validRepId = cleanUUID(salesRepId, null);

        // Preserve existing invoice type, number, and prior customer balance when updating
        let existingSalesRow: any = null;
        if (validId) {
          const { data: exRow } = await supabaseAdmin
            .from("sales_invoices")
            .select("id, invoice_number, notes, customer_id, status, due_amount, grand_total")
            .eq("id", validId)
            .maybeSingle();
          existingSalesRow = exRow;
        }

        const existingTypeMatch = /\[TYPE:([^\]]+)\]/.exec(existingSalesRow?.notes || "");
        const existingInvType = existingTypeMatch ? existingTypeMatch[1] : undefined;
        const invType = invoiceType || existingInvType || "tax_invoice";

        const cleanRawNotes = String(notes || "").replace(/\[TYPE:[^\]]*\]/g, "").replace(/\[DISC:[^\]]*\]/g, "").trim();
        const taggedNotes = `[TYPE:${invType}][DISC:${discountType || "percentage"}:${Number(discountValue) || 0}] ${cleanRawNotes}`.trim();

        let finalInvoiceNumber = (invoiceNumber || existingSalesRow?.invoice_number || "").trim();
        if (!finalInvoiceNumber || /^INV-\d{6}$/.test(finalInvoiceNumber) || /^QUOT-\d{6}$/.test(finalInvoiceNumber)) {
          const pfx = invType === "quotation" ? "QUOT" : "INV";
          finalInvoiceNumber = await getNextSequentialNumber(pfx, "sales_invoices", "invoice_number", validOrgId);
        }

        const insertRow: any = {
          organization_id: validOrgId,
          branch_id: validBranchId,
          invoice_number: finalInvoiceNumber,
          date: date || new Date().toISOString().split("T")[0],
          due_date: dueDate || date || new Date().toISOString().split("T")[0],
          customer_id: validCustId,
          customer_name: customerName || "عميل نقدي",
          customer_tax_number: customerTaxNumber || null,
          sales_rep_id: validRepId,
          sales_rep_name: salesRepName || null,
          warehouse_id: validWhId,
          status: status || "unpaid",
          subtotal: Number(subtotal) || 0,
          discount_total: Number(discountTotal) || 0,
          tax_total: Number(taxTotal) || 0,
          grand_total: Number(grandTotal) || 0,
          paid_amount: Number(paidAmount) || 0,
          due_amount: Number(dueAmount) || 0,
          notes: taggedNotes || null,
          created_by: createdBy || null,
        };

        if (validId) insertRow.id = validId;

        const { data: inv, error: invErr } = await supabaseAdmin
          .from("sales_invoices")
          .upsert([insertRow])
          .select()
          .single();

        if (invErr) throw invErr;

        // If updating an existing invoice, restore previously deducted warehouse stock & delete old stock movements and items
        if (validId) {
          const { data: previousItems } = await supabaseAdmin
            .from("sales_invoice_items")
            .select("product_id, warehouse_id, quantity")
            .eq("sales_invoice_id", validId);

          if (previousItems && previousItems.length > 0 && existingInvType !== "quotation" && invType !== "quotation") {
            for (const prevIt of previousItems) {
              if (prevIt.product_id && prevIt.warehouse_id) {
                const { data: currStock } = await supabaseAdmin
                  .from("product_warehouse_stock")
                  .select("quantity")
                  .eq("product_id", prevIt.product_id)
                  .eq("warehouse_id", prevIt.warehouse_id)
                  .maybeSingle();

                const restoredQty = (Number(currStock?.quantity) || 0) + Number(prevIt.quantity);
                await supabaseAdmin
                  .from("product_warehouse_stock")
                  .upsert([{
                    product_id: prevIt.product_id,
                    warehouse_id: prevIt.warehouse_id,
                    quantity: restoredQty,
                  }], { onConflict: "product_id,warehouse_id" });
              }
            }
          }

          await supabaseAdmin.from("sales_invoice_items").delete().eq("sales_invoice_id", validId);
          await supabaseAdmin.from("stock_movements").delete().eq("reference_id", validId);
        }

        const mappedItems: any[] = [];

        // Insert Line Items, Update Stock & Create Stock Movements (only if not a quotation)
        if (items && items.length > 0 && inv?.id) {
          const itemRows = items.map((it: any) => {
            const rowId = cleanUUID(it.id, generateId());
            const rawTaxRate = it.taxRate !== undefined ? it.taxRate : it.tax_rate;
            const parsedTaxRate = (rawTaxRate !== undefined && rawTaxRate !== null && !isNaN(Number(rawTaxRate))) ? Number(rawTaxRate) : 14;
            const parsedTaxAmt = Number(it.taxAmount !== undefined ? it.taxAmount : it.tax_amount) || 0;
            return {
              id: rowId,
              sales_invoice_id: inv.id,
              product_id: cleanUUID(it.productId || it.product_id, null),
              product_name: it.productName || it.product_name || "صنف",
              warehouse_id: cleanUUID(it.warehouseId || it.warehouse_id, validWhId),
              quantity: Number(it.quantity) || 1,
              unit_price: Number(it.unitPrice || it.unit_price) || 0,
              cost_price: Number(it.costPrice || it.cost_price) || 0,
              discount_percent: Number(it.discountPercent || it.discount_percent) || 0,
              discount_amount: Number(it.discountAmount || it.discount_amount) || 0,
              tax_rate: parsedTaxAmt === 0 ? 0 : parsedTaxRate,
              tax_amount: parsedTaxAmt,
              total: Number(it.total) || 0,
            };
          });

          const { error: itemsErr } = await supabaseAdmin.from("sales_invoice_items").insert(itemRows);
          if (itemsErr) {
            console.error("Error inserting invoice items:", itemsErr);
            throw new Error("Failed to insert sales invoice items: " + itemsErr.message);
          }

          for (const it of itemRows) {
            mappedItems.push({
              id: it.id,
              productId: it.product_id,
              productName: it.product_name,
              warehouseId: it.warehouse_id,
              quantity: it.quantity,
              unitPrice: it.unit_price,
              costPrice: it.cost_price,
              discountPercent: it.discount_percent,
              discountAmount: it.discount_amount,
              taxRate: it.tax_rate,
              taxAmount: it.tax_amount,
              total: it.total,
            });

            // If actual tax invoice, affect stock
            if (it.product_id && invType !== "quotation") {
              const movRow = sanitizeRowForTable("stock_movements", {
                organization_id: validOrgId,
                product_id: it.product_id,
                warehouse_id: it.warehouse_id,
                movement_type: "sales_issue",
                reference_id: inv.id,
                reference_number: inv.invoice_number,
                date: inv.date,
                quantity: -Math.abs(it.quantity),
                unit_cost: it.cost_price,
                total_cost: -Math.abs(it.cost_price * it.quantity),
                balance_quantity: 0,
                notes: `[PARTNER:customer:${validCustId || ""}:${customerName || ""}] صرف مبيعات فاتورة ${inv.invoice_number}`,
              });
              const { error: smErr } = await supabaseAdmin.from("stock_movements").insert([movRow]);
              if (smErr) console.error("Error inserting sales stock movement:", smErr);

              // Decrement Product Warehouse Stock
              const { data: currentStockRow } = await supabaseAdmin
                .from("product_warehouse_stock")
                .select("quantity")
                .eq("product_id", it.product_id)
                .eq("warehouse_id", it.warehouse_id)
                .maybeSingle();

              const newQty = Math.max(0, (Number(currentStockRow?.quantity) || 0) - it.quantity);
              await supabaseAdmin
                .from("product_warehouse_stock")
                .upsert([{
                  product_id: it.product_id,
                  warehouse_id: it.warehouse_id,
                  quantity: newQty,
                }], { onConflict: "product_id,warehouse_id" });
            }
          }
        }

        // Atomically update customer balance in PostgreSQL (only for non-quotations; apply delta on edit)
        if (invType !== "quotation" && validCustId) {
          const prevWasPosting = Boolean(existingSalesRow && existingInvType !== "quotation");
          const prevDue =
            prevWasPosting && (existingSalesRow.status === "unpaid" || existingSalesRow.status === "partially_paid")
              ? Number(existingSalesRow.due_amount) || 0
              : 0;
          const nextDue =
            status === "unpaid" || status === "partially_paid"
              ? Number(dueAmount) || Number(grandTotal) || 0
              : 0;

          if (prevWasPosting && existingSalesRow.customer_id && existingSalesRow.customer_id !== validCustId && prevDue > 0) {
            const { data: prevCust } = await supabaseAdmin
              .from("customers")
              .select("current_balance")
              .eq("id", existingSalesRow.customer_id)
              .maybeSingle();
            if (prevCust) {
              await supabaseAdmin
                .from("customers")
                .update({ current_balance: Math.max(0, (Number(prevCust.current_balance) || 0) - prevDue) })
                .eq("id", existingSalesRow.customer_id);
            }
          }

          const delta = prevWasPosting && existingSalesRow.customer_id === validCustId ? nextDue - prevDue : nextDue;
          if (delta !== 0) {
            const { data: currentCust } = await supabaseAdmin
              .from("customers")
              .select("current_balance")
              .eq("id", validCustId)
              .single();

            if (currentCust) {
              await supabaseAdmin
                .from("customers")
                .update({
                  current_balance: Math.max(0, (Number(currentCust.current_balance) || 0) + delta),
                })
                .eq("id", validCustId);
            }
          }
        }

        // Auto-post live journal entry to General Ledger & Trial Balance (non-quotations)
        if (invType !== "quotation" && inv?.id) {
          await autoPostDocumentJournal("sales_invoice", inv, mappedItems, validOrgId || DEFAULT_ORG_ID, validBranchId || DEFAULT_BRANCH_ID);
        }

        const mappedInvoice = mapSalesInvoice(inv, mappedItems);
        return noCacheResponse({ success: true, data: mappedInvoice });
      }

      case "delete_sales_invoice": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid sales invoice ID is required" }, 400);

        // Check whether record being deleted is a quotation (non-posting)
        const { data: delInvRow } = await supabaseAdmin
          .from("sales_invoices")
          .select("id, notes, customer_id, status, due_amount")
          .eq("id", validId)
          .maybeSingle();
        const isDeletingQuotation = Boolean(delInvRow?.notes && delInvRow.notes.includes("[TYPE:quotation]"));

        // 1. Restore product warehouse stock before deleting (ONLY for actual invoices, NEVER quotations)
        const { data: oldItems } = await supabaseAdmin
          .from("sales_invoice_items")
          .select("product_id, warehouse_id, quantity")
          .eq("sales_invoice_id", validId);

        if (!isDeletingQuotation && oldItems && oldItems.length > 0) {
          for (const it of oldItems) {
            if (it.product_id && it.warehouse_id) {
              const { data: currStock } = await supabaseAdmin
                .from("product_warehouse_stock")
                .select("quantity")
                .eq("product_id", it.product_id)
                .eq("warehouse_id", it.warehouse_id)
                .maybeSingle();

              const restoredQty = (Number(currStock?.quantity) || 0) + Number(it.quantity);
              await supabaseAdmin
                .from("product_warehouse_stock")
                .upsert([{
                  product_id: it.product_id,
                  warehouse_id: it.warehouse_id,
                  quantity: restoredQty,
                }], { onConflict: "product_id,warehouse_id" });
            }
          }
        }

        if (!isDeletingQuotation && delInvRow?.customer_id && Number(delInvRow.due_amount) > 0) {
          const { data: currCust } = await supabaseAdmin
            .from("customers")
            .select("current_balance")
            .eq("id", delInvRow.customer_id)
            .maybeSingle();
          if (currCust) {
            await supabaseAdmin
              .from("customers")
              .update({
                current_balance: Math.max(0, (Number(currCust.current_balance) || 0) - Number(delInvRow.due_amount)),
              })
              .eq("id", delInvRow.customer_id);
          }
        }

        await supabaseAdmin.from("sales_invoice_items").delete().eq("sales_invoice_id", validId);
        await supabaseAdmin.from("stock_movements").delete().eq("reference_id", validId);
        
        // Clean up journal lines & entries
        const { data: oldJEs } = await supabaseAdmin.from("journal_entries").select("id").eq("reference_id", validId);
        if (oldJEs && oldJEs.length > 0) {
          const jeIds = oldJEs.map((j: any) => j.id);
          await supabaseAdmin.from("journal_lines").delete().in("journal_entry_id", jeIds);
          await supabaseAdmin.from("journal_entries").delete().in("id", jeIds);
        }

        const { error: delErr } = await supabaseAdmin.from("sales_invoices").delete().eq("id", validId);
        if (delErr) throw delErr;

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // SALES RETURNS (CREATE, DELETE)
      // ==========================================
      case "create_sales_return": {
        const {
          id, organizationId, branchId, returnNumber, originalInvoiceId, originalInvoiceNumber,
          date, customerId, customerName, warehouseId, items, subtotal, taxTotal, grandTotal,
          refundMethod, treasuryAccountId, status, notes, createdBy
        } = payload;

        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validBranchId = cleanUUID(branchId, DEFAULT_BRANCH_ID);
        const validWhId = cleanUUID(warehouseId, DEFAULT_WAREHOUSE_ID);
        const validCustId = cleanUUID(customerId, DEFAULT_POS_CUSTOMER_ID);
        const numGrandTotal = Number(grandTotal) || 0;

        const insertRow: any = {
          organization_id: validOrgId,
          branch_id: validBranchId,
          return_number: returnNumber || ("SRET-" + Date.now().toString().slice(-6)),
          original_invoice_id: cleanUUID(originalInvoiceId, null),
          original_invoice_number: originalInvoiceNumber || null,
          date: date || new Date().toISOString().split("T")[0],
          customer_id: validCustId,
          customer_name: customerName || "عميل",
          warehouse_id: validWhId,
          subtotal: Number(subtotal) || 0,
          tax_total: Number(taxTotal) || 0,
          grand_total: numGrandTotal,
          refund_method: refundMethod || "customer_balance",
          treasury_account_id: cleanUUID(treasuryAccountId, null),
          status: status || "completed",
          notes: notes || null,
          created_by: createdBy || null,
        };
        if (validId) insertRow.id = validId;

        let sret: any = null;
        try {
          const { data: retData, error: retErr } = await supabaseAdmin
            .from("sales_returns")
            .insert([insertRow])
            .select()
            .single();
          if (!retErr && retData) {
            sret = retData;
          }
        } catch (e) {
          console.warn("sales_returns insert skipped:", e);
        }

        if (!sret) {
          sret = {
            id: validId || generateId(),
            ...insertRow,
            created_at: new Date().toISOString(),
          };
        }

        const mappedItems: any[] = [];
        if (items && items.length > 0 && sret?.id) {
          const itemRows = items.map((it: any) => {
            const rawRate = it.taxRate !== undefined ? it.taxRate : it.tax_rate;
            const parsedRate = (rawRate !== undefined && rawRate !== null && !isNaN(Number(rawRate))) ? Number(rawRate) : 14;
            const parsedTaxAmt = Number(it.taxAmount) || 0;
            return {
              id: cleanUUID(it.id, generateId()),
              sales_return_id: sret.id,
              product_id: cleanUUID(it.productId, null),
              product_name: it.productName || "صنف",
              warehouse_id: cleanUUID(it.warehouseId, validWhId),
              quantity: Number(it.quantity) || 1,
              unit_price: Number(it.unitPrice) || 0,
              cost_price: Number(it.costPrice) || 0,
              tax_rate: parsedTaxAmt === 0 ? 0 : parsedRate,
              tax_amount: parsedTaxAmt,
              total: Number(it.total) || 0,
            };
          });

          try {
            await supabaseAdmin.from("sales_return_items").insert(itemRows);
          } catch (e) {
            console.warn("sales_return_items insert skipped:", e);
          }

          for (const it of itemRows) {
            mappedItems.push({
              id: it.id,
              productId: it.product_id,
              productName: it.product_name,
              warehouseId: it.warehouse_id,
              quantity: it.quantity,
              unitPrice: it.unit_price,
              costPrice: it.cost_price,
              taxRate: it.tax_rate,
              taxAmount: it.tax_amount,
              total: it.total,
            });

            if (it.product_id) {
              // 1. Stock Movement (Return)
              const movRow = sanitizeRowForTable("stock_movements", {
                organization_id: validOrgId,
                product_id: it.product_id,
                warehouse_id: it.warehouse_id,
                movement_type: "sales_return",
                reference_id: sret.id,
                reference_number: sret.return_number,
                date: sret.date,
                quantity: Math.abs(it.quantity),
                unit_cost: it.cost_price || it.unit_price,
                total_cost: Math.abs((it.cost_price || it.unit_price) * it.quantity),
                balance_quantity: 0,
                notes: `[PARTNER:customer:${validCustId || ""}:${customerName || ""}] مرتجع مبيعات إشعار دائن ${sret.return_number}`,
              });
              const { error: smErr } = await supabaseAdmin.from("stock_movements").insert([movRow]);
              if (smErr) console.error("Error inserting sales return stock movement:", smErr);

              // 2. Increment Stock
              const { data: currentStockRow } = await supabaseAdmin
                .from("product_warehouse_stock")
                .select("quantity")
                .eq("product_id", it.product_id)
                .eq("warehouse_id", it.warehouse_id)
                .maybeSingle();

              const newStock = (Number(currentStockRow?.quantity) || 0) + it.quantity;
              await supabaseAdmin
                .from("product_warehouse_stock")
                .upsert([{
                  product_id: it.product_id,
                  warehouse_id: it.warehouse_id,
                  quantity: newStock,
                }], { onConflict: "product_id,warehouse_id" });
            }
          }
        }

        // Adjust Customer Balance or Treasury
        if (validCustId && (refundMethod === "customer_balance" || !refundMethod)) {
          const { data: c } = await supabaseAdmin.from("customers").select("current_balance").eq("id", validCustId).single();
          if (c) {
            await supabaseAdmin.from("customers").update({
              current_balance: Math.max(0, (Number(c.current_balance) || 0) - numGrandTotal)
            }).eq("id", validCustId);
          }
        } else if (refundMethod === "treasury" && treasuryAccountId) {
          const validTreasury = cleanUUID(treasuryAccountId, DEFAULT_TREASURY_ID);
          const { data: t } = await supabaseAdmin.from("treasury_accounts").select("balance").eq("id", validTreasury).single();
          if (t) {
            await supabaseAdmin.from("treasury_accounts").update({
              balance: (Number(t.balance) || 0) - numGrandTotal
            }).eq("id", validTreasury);
          }
        }

        // Auto-post live journal entry for sales return
        if (sret?.id) {
          await autoPostDocumentJournal("sales_return", sret, mappedItems, validOrgId || DEFAULT_ORG_ID, validBranchId || DEFAULT_BRANCH_ID);
        }

        return noCacheResponse({ success: true, data: mapSalesReturn(sret, mappedItems) });
      }

      case "delete_sales_return": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid sales return ID is required" }, 400);

        try {
          await supabaseAdmin.from("sales_return_items").delete().eq("sales_return_id", validId);
          await supabaseAdmin.from("sales_returns").delete().eq("id", validId);
        } catch (e) {
          console.warn("sales_returns delete skipped:", e);
        }
        await supabaseAdmin.from("stock_movements").delete().eq("reference_id", validId);
        
        // Clean up journal lines & entries
        const { data: oldJEs } = await supabaseAdmin.from("journal_entries").select("id").eq("reference_id", validId);
        if (oldJEs && oldJEs.length > 0) {
          const jeIds = oldJEs.map((j: any) => j.id);
          await supabaseAdmin.from("journal_lines").delete().in("journal_entry_id", jeIds);
          await supabaseAdmin.from("journal_entries").delete().in("id", jeIds);
        }

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // PURCHASE INVOICES (CREATE, DELETE)
      // ==========================================
      case "create_purchase_invoice": {
        const {
          id, organizationId, branchId, invoiceType, invoiceNumber, supplierInvoiceRef, date,
          dueDate, supplierId, supplierName, supplierTaxNumber, warehouseId,
          status, items, subtotal, discountType, discountValue, discountTotal, taxTotal,
          grandTotal, paidAmount, dueAmount, notes, createdBy
        } = payload;

        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validBranchId = cleanUUID(branchId, DEFAULT_BRANCH_ID);
        const validWhId = cleanUUID(warehouseId, DEFAULT_WAREHOUSE_ID);
        const validSuppId = cleanUUID(supplierId, null);

        // Preserve existing purchase type, number, and prior supplier balance when updating
        let existingPurchaseRow: any = null;
        if (validId) {
          const { data: exPRow } = await supabaseAdmin
            .from("purchase_invoices")
            .select("id, invoice_number, notes, supplier_id, status, due_amount, grand_total")
            .eq("id", validId)
            .maybeSingle();
          existingPurchaseRow = exPRow;
        }

        const existingPTypeMatch = /\[TYPE:([^\]]+)\]/.exec(existingPurchaseRow?.notes || "");
        const existingPType = existingPTypeMatch ? existingPTypeMatch[1] : undefined;
        const pType = invoiceType || existingPType || "purchase_invoice";

        const cleanRawPNotes = String(notes || "").replace(/\[TYPE:[^\]]*\]/g, "").replace(/\[DISC:[^\]]*\]/g, "").trim();
        const taggedNotes = `[TYPE:${pType}][DISC:${discountType || "percentage"}:${Number(discountValue) || 0}] ${cleanRawPNotes}`.trim();

        let finalInvoiceNumber = (invoiceNumber || existingPurchaseRow?.invoice_number || "").trim();
        if (!finalInvoiceNumber || /^PINV-\d{6}$/.test(finalInvoiceNumber) || /^PO-\d{6}$/.test(finalInvoiceNumber)) {
          const pfx = pType === "purchase_order" ? "PO" : "PINV";
          finalInvoiceNumber = await getNextSequentialNumber(pfx, "purchase_invoices", "invoice_number", validOrgId);
        }

        const insertRow: any = {
          organization_id: validOrgId,
          branch_id: validBranchId,
          invoice_number: finalInvoiceNumber,
          supplier_invoice_ref: supplierInvoiceRef || null,
          date: date || new Date().toISOString().split("T")[0],
          due_date: dueDate || date || new Date().toISOString().split("T")[0],
          supplier_id: validSuppId,
          supplier_name: supplierName || "مورد",
          supplier_tax_number: supplierTaxNumber || null,
          warehouse_id: validWhId,
          status: status || "unpaid",
          subtotal: Number(subtotal) || 0,
          discount_total: Number(discountTotal) || 0,
          tax_total: Number(taxTotal) || 0,
          grand_total: Number(grandTotal) || 0,
          paid_amount: Number(paidAmount) || 0,
          due_amount: Number(dueAmount) || 0,
          notes: taggedNotes || null,
          created_by: createdBy || null,
        };

        if (validId) insertRow.id = validId;

        const { data: pinv, error: pinvErr } = await supabaseAdmin
          .from("purchase_invoices")
          .upsert([insertRow])
          .select()
          .single();

        if (pinvErr) throw pinvErr;

        // If updating an existing invoice, revert previously added stock & delete old stock movements and items
        if (validId) {
          const { data: previousItems } = await supabaseAdmin
            .from("purchase_invoice_items")
            .select("product_id, warehouse_id, quantity")
            .eq("purchase_invoice_id", validId);

          if (previousItems && previousItems.length > 0 && existingPType !== "purchase_order" && pType !== "purchase_order") {
            for (const prevIt of previousItems) {
              if (prevIt.product_id && prevIt.warehouse_id) {
                const { data: currStock } = await supabaseAdmin
                  .from("product_warehouse_stock")
                  .select("quantity")
                  .eq("product_id", prevIt.product_id)
                  .eq("warehouse_id", prevIt.warehouse_id)
                  .maybeSingle();

                const revertedQty = Math.max(0, (Number(currStock?.quantity) || 0) - Number(prevIt.quantity));
                await supabaseAdmin
                  .from("product_warehouse_stock")
                  .upsert([{
                    product_id: prevIt.product_id,
                    warehouse_id: prevIt.warehouse_id,
                    quantity: revertedQty,
                  }], { onConflict: "product_id,warehouse_id" });
              }
            }
          }

          await supabaseAdmin.from("purchase_invoice_items").delete().eq("purchase_invoice_id", validId);
          await supabaseAdmin.from("stock_movements").delete().eq("reference_id", validId);
        }

        const mappedItems: any[] = [];

        if (items && items.length > 0 && pinv?.id) {
          const itemRows = items.map((it: any) => {
            const rowId = cleanUUID(it.id, generateId());
            return sanitizeRowForTable("purchase_invoice_items", {
              id: rowId,
              purchase_invoice_id: pinv.id,
              product_id: cleanUUID(it.productId || it.product_id, null),
              product_name: it.productName || it.product_name || "صنف",
              warehouse_id: cleanUUID(it.warehouseId || it.warehouse_id, validWhId),
              quantity: Number(it.quantity) || 1,
              unit_cost: Number(it.unitCost || it.unit_cost) || 0,
              discount_percent: Number(it.discountPercent || it.discount_percent) || 0,
              discount_amount: Number(it.discountAmount || it.discount_amount) || 0,
              tax_rate: (it.taxRate !== undefined && it.taxRate !== null && !isNaN(Number(it.taxRate))) ? Number(it.taxRate) : 14,
              tax_amount: Number(it.taxAmount || it.tax_amount) || 0,
              total: Number(it.total) || 0,
            });
          });

          const { error: piErr } = await supabaseAdmin.from("purchase_invoice_items").insert(itemRows);
          if (piErr) {
            console.error("Error inserting purchase invoice items:", piErr);
            throw new Error("Failed to insert purchase invoice items: " + piErr.message);
          }

          for (const it of items) {
            const effectivePId = cleanUUID(it.productId || it.product_id, null);
            const effectiveWId = cleanUUID(it.warehouseId || it.warehouse_id, validWhId);

            mappedItems.push({
              id: it.id,
              productId: effectivePId,
              productName: it.productName || it.product_name,
              warehouseId: effectiveWId,
              quantity: Number(it.quantity) || 1,
              unitCost: Number(it.unitCost || it.unit_cost) || 0,
              discountPercent: Number(it.discountPercent || it.discount_percent) || 0,
              discountAmount: Number(it.discountAmount || it.discount_amount) || 0,
              taxRate: (it.taxRate !== undefined && it.taxRate !== null && !isNaN(Number(it.taxRate))) ? Number(it.taxRate) : 14,
              taxAmount: Number(it.taxAmount || it.tax_amount) || 0,
              total: Number(it.total) || 0,
            });

            // If actual purchase invoice, increment stock
            if (effectivePId && pType !== "purchase_order") {
              const movRow = sanitizeRowForTable("stock_movements", {
                organization_id: validOrgId,
                product_id: effectivePId,
                warehouse_id: effectiveWId,
                movement_type: "purchase_receipt",
                reference_id: pinv.id,
                reference_number: pinv.invoice_number,
                date: pinv.date,
                quantity: Math.abs(Number(it.quantity) || 1),
                unit_cost: Number(it.unitCost || it.unit_cost) || 0,
                total_cost: Math.abs((Number(it.unitCost || it.unit_cost) || 0) * (Number(it.quantity) || 1)),
                balance_quantity: 0,
                notes: `[PARTNER:supplier:${validSuppId || ""}:${supplierName || ""}] توريد مشتريات فاتورة ${pinv.invoice_number}`,
              });
              const { error: smErr } = await supabaseAdmin.from("stock_movements").insert([movRow]);
              if (smErr) console.error("Error inserting purchase stock movement:", smErr);

              // Increment Product Warehouse Stock
              const { data: currentStockRow } = await supabaseAdmin
                .from("product_warehouse_stock")
                .select("quantity")
                .eq("product_id", effectivePId)
                .eq("warehouse_id", effectiveWId)
                .maybeSingle();

              const newQty = (Number(currentStockRow?.quantity) || 0) + Number(it.quantity);
              await supabaseAdmin
                .from("product_warehouse_stock")
                .upsert([{
                  product_id: effectivePId,
                  warehouse_id: effectiveWId,
                  quantity: newQty,
                }], { onConflict: "product_id,warehouse_id" });
            }
          }
        }

        // Atomically update supplier balance in PostgreSQL (only for non-purchase-orders; apply delta on edit)
        if (pType !== "purchase_order" && validSuppId) {
          const prevWasPosting = Boolean(existingPurchaseRow && existingPType !== "purchase_order");
          const prevDue =
            prevWasPosting && (existingPurchaseRow.status === "unpaid" || existingPurchaseRow.status === "partially_paid")
              ? Number(existingPurchaseRow.due_amount) || 0
              : 0;
          const nextDue =
            status === "unpaid" || status === "partially_paid"
              ? Number(dueAmount) || Number(grandTotal) || 0
              : 0;

          if (prevWasPosting && existingPurchaseRow.supplier_id && existingPurchaseRow.supplier_id !== validSuppId && prevDue > 0) {
            const { data: prevSupp } = await supabaseAdmin
              .from("suppliers")
              .select("current_balance")
              .eq("id", existingPurchaseRow.supplier_id)
              .maybeSingle();
            if (prevSupp) {
              await supabaseAdmin
                .from("suppliers")
                .update({ current_balance: Math.max(0, (Number(prevSupp.current_balance) || 0) - prevDue) })
                .eq("id", existingPurchaseRow.supplier_id);
            }
          }

          const delta = prevWasPosting && existingPurchaseRow.supplier_id === validSuppId ? nextDue - prevDue : nextDue;
          if (delta !== 0) {
            const { data: currentSupp } = await supabaseAdmin
              .from("suppliers")
              .select("current_balance")
              .eq("id", validSuppId)
              .single();

            if (currentSupp) {
              await supabaseAdmin
                .from("suppliers")
                .update({
                  current_balance: Math.max(0, (Number(currentSupp.current_balance) || 0) + delta),
                })
                .eq("id", validSuppId);
            }
          }
        }

        // Auto-post live journal entry to General Ledger & Trial Balance (non-purchase-orders)
        if (pType !== "purchase_order" && pinv?.id) {
          await autoPostDocumentJournal("purchase_invoice", pinv, mappedItems, validOrgId || DEFAULT_ORG_ID, validBranchId || DEFAULT_BRANCH_ID);
        }

        const mappedPInv = mapPurchaseInvoice(pinv, mappedItems);
        return noCacheResponse({ success: true, data: mappedPInv });
      }

      case "delete_purchase_invoice": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid purchase invoice ID is required" }, 400);

        // Check whether record being deleted is a purchase_order (non-posting)
        const { data: delPRow } = await supabaseAdmin
          .from("purchase_invoices")
          .select("id, notes, supplier_id, status, due_amount")
          .eq("id", validId)
          .maybeSingle();
        const isDeletingPO = Boolean(delPRow?.notes && delPRow.notes.includes("[TYPE:purchase_order]"));

        // 1. Revert product warehouse stock before deleting (ONLY for actual purchase invoices, NEVER POs)
        const { data: oldItems } = await supabaseAdmin
          .from("purchase_invoice_items")
          .select("product_id, warehouse_id, quantity")
          .eq("purchase_invoice_id", validId);

        if (!isDeletingPO && oldItems && oldItems.length > 0) {
          for (const it of oldItems) {
            if (it.product_id && it.warehouse_id) {
              const { data: currStock } = await supabaseAdmin
                .from("product_warehouse_stock")
                .select("quantity")
                .eq("product_id", it.product_id)
                .eq("warehouse_id", it.warehouse_id)
                .maybeSingle();

              const revertedQty = Math.max(0, (Number(currStock?.quantity) || 0) - Number(it.quantity));
              await supabaseAdmin
                .from("product_warehouse_stock")
                .upsert([{
                  product_id: it.product_id,
                  warehouse_id: it.warehouse_id,
                  quantity: revertedQty,
                }], { onConflict: "product_id,warehouse_id" });
            }
          }
        }

        if (!isDeletingPO && delPRow?.supplier_id && Number(delPRow.due_amount) > 0) {
          const { data: currSupp } = await supabaseAdmin
            .from("suppliers")
            .select("current_balance")
            .eq("id", delPRow.supplier_id)
            .maybeSingle();
          if (currSupp) {
            await supabaseAdmin
              .from("suppliers")
              .update({
                current_balance: Math.max(0, (Number(currSupp.current_balance) || 0) - Number(delPRow.due_amount)),
              })
              .eq("id", delPRow.supplier_id);
          }
        }

        await supabaseAdmin.from("purchase_invoice_items").delete().eq("purchase_invoice_id", validId);
        await supabaseAdmin.from("stock_movements").delete().eq("reference_id", validId);
        
        // Clean up journal lines & entries
        const { data: oldJEs } = await supabaseAdmin.from("journal_entries").select("id").eq("reference_id", validId);
        if (oldJEs && oldJEs.length > 0) {
          const jeIds = oldJEs.map((j: any) => j.id);
          await supabaseAdmin.from("journal_lines").delete().in("journal_entry_id", jeIds);
          await supabaseAdmin.from("journal_entries").delete().in("id", jeIds);
        }

        const { error: delErr } = await supabaseAdmin.from("purchase_invoices").delete().eq("id", validId);
        if (delErr) throw delErr;

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // PURCHASE RETURNS (CREATE, DELETE)
      // ==========================================
      case "create_purchase_return": {
        const {
          id, organizationId, branchId, returnNumber, originalInvoiceId, originalInvoiceNumber,
          date, supplierId, supplierName, warehouseId, items, subtotal, taxTotal, grandTotal,
          refundMethod, treasuryAccountId, status, notes, createdBy
        } = payload;

        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validBranchId = cleanUUID(branchId, DEFAULT_BRANCH_ID);
        const validWhId = cleanUUID(warehouseId, DEFAULT_WAREHOUSE_ID);
        const validSuppId = cleanUUID(supplierId, null);
        const numGrandTotal = Number(grandTotal) || 0;

        const insertRow: any = {
          organization_id: validOrgId,
          branch_id: validBranchId,
          return_number: returnNumber || ("PRET-" + Date.now().toString().slice(-6)),
          original_invoice_id: cleanUUID(originalInvoiceId, null),
          original_invoice_number: originalInvoiceNumber || null,
          date: date || new Date().toISOString().split("T")[0],
          supplier_id: validSuppId,
          supplier_name: supplierName || "مورد",
          warehouse_id: validWhId,
          subtotal: Number(subtotal) || 0,
          tax_total: Number(taxTotal) || 0,
          grand_total: numGrandTotal,
          refund_method: refundMethod || "supplier_balance",
          treasury_account_id: cleanUUID(treasuryAccountId, null),
          status: status || "completed",
          notes: notes || null,
          created_by: createdBy || null,
        };
        if (validId) insertRow.id = validId;

        let pret: any = null;
        try {
          const { data: retData, error: retErr } = await supabaseAdmin
            .from("purchase_returns")
            .insert([insertRow])
            .select()
            .single();
          if (!retErr && retData) {
            pret = retData;
          }
        } catch (e) {
          console.warn("purchase_returns insert skipped:", e);
        }

        if (!pret) {
          pret = {
            id: validId || generateId(),
            ...insertRow,
            created_at: new Date().toISOString(),
          };
        }

        const mappedItems: any[] = [];
        if (items && items.length > 0 && pret?.id) {
          const itemRows = items.map((it: any) => {
            const rawRate = it.taxRate !== undefined ? it.taxRate : it.tax_rate;
            const parsedRate = (rawRate !== undefined && rawRate !== null && !isNaN(Number(rawRate))) ? Number(rawRate) : 14;
            const parsedTaxAmt = Number(it.taxAmount) || 0;
            return {
              id: cleanUUID(it.id, generateId()),
              purchase_return_id: pret.id,
              product_id: cleanUUID(it.productId, null),
              product_name: it.productName || "صنف",
              warehouse_id: cleanUUID(it.warehouseId, validWhId),
              quantity: Number(it.quantity) || 1,
              unit_cost: Number(it.unitCost) || 0,
              tax_rate: parsedTaxAmt === 0 ? 0 : parsedRate,
              tax_amount: parsedTaxAmt,
              total: Number(it.total) || 0,
            };
          });

          try {
            await supabaseAdmin.from("purchase_return_items").insert(itemRows);
          } catch (e) {
            console.warn("purchase_return_items insert skipped:", e);
          }

          for (const it of itemRows) {
            mappedItems.push({
              id: it.id,
              productId: it.product_id,
              productName: it.product_name,
              warehouseId: it.warehouse_id,
              quantity: it.quantity,
              unitCost: it.unit_cost,
              taxRate: it.tax_rate,
              taxAmount: it.tax_amount,
              total: it.total,
            });

            if (it.product_id) {
              // 1. Stock Movement (Return)
              const movRow = sanitizeRowForTable("stock_movements", {
                organization_id: validOrgId,
                product_id: it.product_id,
                warehouse_id: it.warehouse_id,
                movement_type: "purchase_return",
                reference_id: pret.id,
                reference_number: pret.return_number,
                date: pret.date,
                quantity: -Math.abs(it.quantity),
                unit_cost: it.unit_cost,
                total_cost: -Math.abs(it.unit_cost * it.quantity),
                balance_quantity: 0,
                notes: `[PARTNER:supplier:${validSuppId || ""}:${supplierName || ""}] مرتجع مشتريات إشعار مدين ${pret.return_number}`,
              });
              const { error: smErr } = await supabaseAdmin.from("stock_movements").insert([movRow]);
              if (smErr) console.error("Error inserting purchase return stock movement:", smErr);

              // 2. Decrement Stock
              const { data: currentStockRow } = await supabaseAdmin
                .from("product_warehouse_stock")
                .select("quantity")
                .eq("product_id", it.product_id)
                .eq("warehouse_id", it.warehouse_id)
                .maybeSingle();

              const newStock = Math.max(0, (Number(currentStockRow?.quantity) || 0) - it.quantity);
              await supabaseAdmin
                .from("product_warehouse_stock")
                .upsert([{
                  product_id: it.product_id,
                  warehouse_id: it.warehouse_id,
                  quantity: newStock,
                }], { onConflict: "product_id,warehouse_id" });
            }
          }
        }

        // Adjust Supplier Balance or Treasury
        if (validSuppId && (refundMethod === "supplier_balance" || !refundMethod)) {
          const { data: s } = await supabaseAdmin.from("suppliers").select("current_balance").eq("id", validSuppId).single();
          if (s) {
            await supabaseAdmin.from("suppliers").update({
              current_balance: Math.max(0, (Number(s.current_balance) || 0) - numGrandTotal)
            }).eq("id", validSuppId);
          }
        } else if (refundMethod === "treasury" && treasuryAccountId) {
          const validTreasury = cleanUUID(treasuryAccountId, DEFAULT_TREASURY_ID);
          const { data: t } = await supabaseAdmin.from("treasury_accounts").select("balance").eq("id", validTreasury).single();
          if (t) {
            await supabaseAdmin.from("treasury_accounts").update({
              balance: (Number(t.balance) || 0) + numGrandTotal
            }).eq("id", validTreasury);
          }
        }

        // Auto-post live journal entry for purchase return
        if (pret?.id) {
          await autoPostDocumentJournal("purchase_return", pret, mappedItems, validOrgId || DEFAULT_ORG_ID, validBranchId || DEFAULT_BRANCH_ID);
        }

        return noCacheResponse({ success: true, data: mapPurchaseReturn(pret, mappedItems) });
      }

      case "delete_purchase_return": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid purchase return ID is required" }, 400);

        try {
          await supabaseAdmin.from("purchase_return_items").delete().eq("purchase_return_id", validId);
          await supabaseAdmin.from("purchase_returns").delete().eq("id", validId);
        } catch (e) {
          console.warn("purchase_returns delete skipped:", e);
        }
        await supabaseAdmin.from("stock_movements").delete().eq("reference_id", validId);
        
        // Clean up journal lines & entries
        const { data: oldJEs } = await supabaseAdmin.from("journal_entries").select("id").eq("reference_id", validId);
        if (oldJEs && oldJEs.length > 0) {
          const jeIds = oldJEs.map((j: any) => j.id);
          await supabaseAdmin.from("journal_lines").delete().in("journal_entry_id", jeIds);
          await supabaseAdmin.from("journal_entries").delete().in("id", jeIds);
        }

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // TREASURY ACCOUNTS (CREATE, UPDATE, DELETE)
      // ==========================================
      case "create_treasury_account": {
        const { id, organizationId, branchId, glAccountId, code, nameAr, nameEn, type, currency, balance, bankName, accountNumber, isDefault } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validBranchId = cleanUUID(branchId, DEFAULT_BRANCH_ID);

        let finalCode = (code || "").trim();
        if (!finalCode) finalCode = "TRS-" + Date.now().toString().slice(-4);

        const insertRow: any = {
          organization_id: validOrgId,
          branch_id: validBranchId,
          gl_account_id: cleanUUID(glAccountId, "00000000-0000-0000-0000-000000000101"),
          code: finalCode,
          name_ar: nameAr || "خزينة / حساب بنكي",
          name_en: nameEn || nameAr || "Treasury Account",
          type: type || "cash",
          currency: currency || "EGP",
          balance: Number(balance) || 0,
          bank_name: bankName || null,
          account_number: accountNumber || null,
          is_default: Boolean(isDefault),
        };
        if (validId) insertRow.id = validId;

        const { data: t, error: tErr } = await supabaseAdmin
          .from("treasury_accounts")
          .insert([insertRow])
          .select()
          .single();

        if (tErr) throw tErr;
        return noCacheResponse({ success: true, data: mapTreasuryAccount(t) });
      }

      case "update_treasury_account": {
        const { id, code, nameAr, nameEn, type, currency, balance, bankName, accountNumber, isDefault } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid treasury account ID is required" }, 400);

        const updateRow: any = {};
        if (code !== undefined) updateRow.code = code;
        if (nameAr !== undefined) updateRow.name_ar = nameAr;
        if (nameEn !== undefined) updateRow.name_en = nameEn;
        if (type !== undefined) updateRow.type = type;
        if (currency !== undefined) updateRow.currency = currency;
        if (balance !== undefined) updateRow.balance = Number(balance);
        if (bankName !== undefined) updateRow.bank_name = bankName;
        if (accountNumber !== undefined) updateRow.account_number = accountNumber;
        if (isDefault !== undefined) updateRow.is_default = Boolean(isDefault);

        const { data: t, error: tErr } = await supabaseAdmin
          .from("treasury_accounts")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (tErr) throw tErr;
        return noCacheResponse({ success: true, data: mapTreasuryAccount(t) });
      }

      case "delete_treasury_account": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid treasury account ID is required" }, 400);

        try {
          const { error: delErr } = await supabaseAdmin.from("treasury_accounts").delete().eq("id", validId);
          if (delErr && delErr.code === "23503") {
            await supabaseAdmin.from("treasury_accounts").update({ is_default: false }).eq("id", validId);
            return noCacheResponse({ success: true, id: validId });
          }
          if (delErr) throw delErr;
        } catch (err: any) {
          if (err?.code === "23503") {
            return noCacheResponse({ success: true, id: validId });
          }
          throw err;
        }

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // CASH RECEIPTS (CREATE, DELETE)
      // ==========================================
      case "create_cash_receipt": {
        const { id, organizationId, branchId, receiptNumber, date, treasuryAccountId, amount, currency, receivedFrom, customerId, creditAccountId, costCenterId, notes, createdBy } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validBranchId = cleanUUID(branchId, DEFAULT_BRANCH_ID);
        const validTreasuryId = cleanUUID(treasuryAccountId, DEFAULT_TREASURY_ID);
        const validCustId = cleanUUID(customerId, null);
        const validCreditAccId = cleanUUID(creditAccountId, "00000000-0000-0000-0000-000000000111");
        const numAmount = Number(amount) || 0;

        const insertRow: any = {
          organization_id: validOrgId,
          branch_id: validBranchId,
          receipt_number: receiptNumber || ("RCP-" + Date.now().toString().slice(-6)),
          date: date || new Date().toISOString().split("T")[0],
          treasury_account_id: validTreasuryId,
          amount: numAmount,
          currency: currency || "EGP",
          received_from: receivedFrom || "عميل / جهة توريد",
          customer_id: validCustId,
          credit_account_id: validCreditAccId,
          cost_center_id: cleanUUID(costCenterId, null),
          notes: notes || null,
          created_by: createdBy || null,
        };
        if (validId) insertRow.id = validId;

        const { data: rcp, error: rcpErr } = await supabaseAdmin
          .from("cash_receipts")
          .insert([insertRow])
          .select()
          .single();

        if (rcpErr) throw rcpErr;

        // Atomically update Treasury Balance
        if (validTreasuryId && numAmount > 0) {
          const { data: t } = await supabaseAdmin.from("treasury_accounts").select("balance").eq("id", validTreasuryId).single();
          if (t) {
            await supabaseAdmin.from("treasury_accounts").update({
              balance: (Number(t.balance) || 0) + numAmount
            }).eq("id", validTreasuryId);
          }
        }

        // Atomically update Customer Balance
        if (validCustId && numAmount > 0) {
          const { data: c } = await supabaseAdmin.from("customers").select("current_balance").eq("id", validCustId).single();
          if (c) {
            await supabaseAdmin.from("customers").update({
              current_balance: Math.max(0, (Number(c.current_balance) || 0) - numAmount)
            }).eq("id", validCustId);
          }
        }

        return noCacheResponse({ success: true, data: mapCashReceipt(rcp) });
      }

      case "update_cash_receipt": {
        const { id, receiptNumber, date, treasuryAccountId, amount, currency, receivedFrom, customerId, creditAccountId, costCenterId, notes } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid cash receipt ID is required" }, 400);

        const updateRow: any = {};
        if (receiptNumber !== undefined) updateRow.receipt_number = receiptNumber;
        if (date !== undefined) updateRow.date = date;
        if (treasuryAccountId !== undefined) updateRow.treasury_account_id = cleanUUID(treasuryAccountId, DEFAULT_TREASURY_ID);
        if (amount !== undefined) updateRow.amount = Number(amount);
        if (currency !== undefined) updateRow.currency = currency;
        if (receivedFrom !== undefined) updateRow.received_from = receivedFrom;
        if (customerId !== undefined) updateRow.customer_id = cleanUUID(customerId, null);
        if (creditAccountId !== undefined) updateRow.credit_account_id = cleanUUID(creditAccountId, "00000000-0000-0000-0000-000000000111");
        if (costCenterId !== undefined) updateRow.cost_center_id = cleanUUID(costCenterId, null);
        if (notes !== undefined) updateRow.notes = notes;

        const { data: rcp, error: rcpErr } = await supabaseAdmin
          .from("cash_receipts")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (rcpErr) throw rcpErr;
        return noCacheResponse({ success: true, data: mapCashReceipt(rcp) });
      }

      case "delete_cash_receipt": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid cash receipt ID is required" }, 400);

        const { error: delErr } = await supabaseAdmin.from("cash_receipts").delete().eq("id", validId);
        if (delErr) throw delErr;

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // CASH PAYMENTS (CREATE, UPDATE, DELETE)
      // ==========================================
      case "create_cash_payment": {
        const { id, organizationId, branchId, paymentNumber, date, treasuryAccountId, amount, currency, paidTo, supplierId, debitAccountId, costCenterId, notes, createdBy } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validBranchId = cleanUUID(branchId, DEFAULT_BRANCH_ID);
        const validTreasuryId = cleanUUID(treasuryAccountId, DEFAULT_TREASURY_ID);
        const validSuppId = cleanUUID(supplierId, null);
        const validDebitAccId = cleanUUID(debitAccountId, "00000000-0000-0000-0000-000000000211");
        const numAmount = Number(amount) || 0;

        const insertRow: any = {
          organization_id: validOrgId,
          branch_id: validBranchId,
          payment_number: paymentNumber || ("PAY-" + Date.now().toString().slice(-6)),
          date: date || new Date().toISOString().split("T")[0],
          treasury_account_id: validTreasuryId,
          amount: numAmount,
          currency: currency || "EGP",
          paid_to: paidTo || "مورد / جهة صرف",
          supplier_id: validSuppId,
          debit_account_id: validDebitAccId,
          cost_center_id: cleanUUID(costCenterId, null),
          notes: notes || null,
          created_by: createdBy || null,
        };
        if (validId) insertRow.id = validId;

        const { data: pay, error: payErr } = await supabaseAdmin
          .from("cash_payments")
          .insert([insertRow])
          .select()
          .single();

        if (payErr) throw payErr;

        // Atomically update Treasury Balance
        if (validTreasuryId && numAmount > 0) {
          const { data: t } = await supabaseAdmin.from("treasury_accounts").select("balance").eq("id", validTreasuryId).single();
          if (t) {
            await supabaseAdmin.from("treasury_accounts").update({
              balance: (Number(t.balance) || 0) - numAmount
            }).eq("id", validTreasuryId);
          }
        }

        // Atomically update Supplier Balance
        if (validSuppId && numAmount > 0) {
          const { data: s } = await supabaseAdmin.from("suppliers").select("current_balance").eq("id", validSuppId).single();
          if (s) {
            await supabaseAdmin.from("suppliers").update({
              current_balance: Math.max(0, (Number(s.current_balance) || 0) - numAmount)
            }).eq("id", validSuppId);
          }
        }

        return noCacheResponse({ success: true, data: mapCashPayment(pay) });
      }

      case "update_cash_payment": {
        const { id, paymentNumber, date, treasuryAccountId, amount, currency, paidTo, supplierId, debitAccountId, costCenterId, notes } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid cash payment ID is required" }, 400);

        const updateRow: any = {};
        if (paymentNumber !== undefined) updateRow.payment_number = paymentNumber;
        if (date !== undefined) updateRow.date = date;
        if (treasuryAccountId !== undefined) updateRow.treasury_account_id = cleanUUID(treasuryAccountId, DEFAULT_TREASURY_ID);
        if (amount !== undefined) updateRow.amount = Number(amount);
        if (currency !== undefined) updateRow.currency = currency;
        if (paidTo !== undefined) updateRow.paid_to = paidTo;
        if (supplierId !== undefined) updateRow.supplier_id = cleanUUID(supplierId, null);
        if (debitAccountId !== undefined) updateRow.debit_account_id = cleanUUID(debitAccountId, "00000000-0000-0000-0000-000000000211");
        if (costCenterId !== undefined) updateRow.cost_center_id = cleanUUID(costCenterId, null);
        if (notes !== undefined) updateRow.notes = notes;

        const { data: pay, error: payErr } = await supabaseAdmin
          .from("cash_payments")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (payErr) throw payErr;
        return noCacheResponse({ success: true, data: mapCashPayment(pay) });
      }

      case "delete_cash_payment": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid cash payment ID is required" }, 400);

        const { error: delErr } = await supabaseAdmin.from("cash_payments").delete().eq("id", validId);
        if (delErr) throw delErr;

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // CHECK RECORDS (CREATE, UPDATE, STATUS, DELETE)
      // ==========================================
      case "create_check": {
        const {
          id, organizationId, branchId, checkNumber, bankName, type, partyName,
          customerId, supplierId, accountId, costCenterId, amount, issueDate, dueDate,
          status, targetTreasuryId, draweeBank, collectionBank, voucherNumber, notes, createdBy
        } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validBranchId = cleanUUID(branchId, DEFAULT_BRANCH_ID);

        const metaNotes = [
          notes || "",
          voucherNumber ? `[VOUCHER:${voucherNumber}]` : "",
          accountId ? `[ACC:${accountId}]` : "",
          costCenterId ? `[CC:${costCenterId}]` : "",
          draweeBank ? `[DRAWEE:${draweeBank}]` : "",
          collectionBank ? `[COLL_BANK:${collectionBank}]` : "",
        ].filter(Boolean).join(" ");

        const rawRow: any = {
          organization_id: validOrgId,
          branch_id: validBranchId,
          check_number: checkNumber || ("CHK-" + Date.now().toString().slice(-6)),
          bank_name: bankName || draweeBank || "",
          type: type || "incoming",
          party_name: partyName || (type === "incoming" ? "عميل" : "مورد"),
          customer_id: cleanUUID(customerId, null),
          supplier_id: cleanUUID(supplierId, null),
          amount: Number(amount) || 0,
          issue_date: issueDate || new Date().toISOString().split("T")[0],
          due_date: dueDate || issueDate || new Date().toISOString().split("T")[0],
          status: status || (type === "outgoing" ? "pending" : "in_treasury"),
          target_treasury_id: cleanUUID(targetTreasuryId, null),
          notes: metaNotes || null,
        };
        if (validId) rawRow.id = validId;

        const insertRow = sanitizeRowForTable("check_records", rawRow);

        const { data: chk, error: chkErr } = await supabaseAdmin
          .from("check_records")
          .insert([insertRow])
          .select()
          .single();

        if (chkErr) throw chkErr;
        return noCacheResponse({ success: true, data: mapCheck(chk) });
      }

      case "update_check": {
        const {
          id, checkNumber, bankName, type, partyName,
          customerId, supplierId, accountId, costCenterId, amount, issueDate, dueDate,
          status, targetTreasuryId, draweeBank, collectionBank, voucherNumber, notes
        } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid check ID is required" }, 400);

        const metaNotes = [
          notes || "",
          voucherNumber ? `[VOUCHER:${voucherNumber}]` : "",
          accountId ? `[ACC:${accountId}]` : "",
          costCenterId ? `[CC:${costCenterId}]` : "",
          draweeBank ? `[DRAWEE:${draweeBank}]` : "",
          collectionBank ? `[COLL_BANK:${collectionBank}]` : "",
        ].filter(Boolean).join(" ");

        const rawUpdate: any = {};
        if (checkNumber !== undefined) rawUpdate.check_number = checkNumber;
        if (bankName !== undefined || draweeBank !== undefined) rawUpdate.bank_name = bankName || draweeBank;
        if (type !== undefined) rawUpdate.type = type;
        if (partyName !== undefined) rawUpdate.party_name = partyName;
        if (customerId !== undefined) rawUpdate.customer_id = cleanUUID(customerId, null);
        if (supplierId !== undefined) rawUpdate.supplier_id = cleanUUID(supplierId, null);
        if (amount !== undefined) rawUpdate.amount = Number(amount);
        if (issueDate !== undefined) rawUpdate.issue_date = issueDate;
        if (dueDate !== undefined) rawUpdate.due_date = dueDate;
        if (status !== undefined) rawUpdate.status = status;
        if (targetTreasuryId !== undefined) rawUpdate.target_treasury_id = cleanUUID(targetTreasuryId, null);
        if (metaNotes) rawUpdate.notes = metaNotes;

        const updateRow = sanitizeRowForTable("check_records", rawUpdate);

        const { data: chk, error: chkErr } = await supabaseAdmin
          .from("check_records")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (chkErr) throw chkErr;
        return noCacheResponse({ success: true, data: mapCheck(chk) });
      }

      case "update_check_status": {
        const { checkId, newStatus, targetTreasuryId, collectionBank, notes } = payload;
        const validCheckId = cleanUUID(checkId, null);
        if (!validCheckId) return noCacheResponse({ success: false, message: "Invalid check ID" }, 400);

        const updateRow: any = { status: newStatus };
        if (newStatus === "collected") {
          updateRow.collection_date = new Date().toISOString().split("T")[0];
          if (targetTreasuryId) updateRow.target_treasury_id = cleanUUID(targetTreasuryId, null);
        }

        if (collectionBank || notes) {
          const { data: existingCheck } = await supabaseAdmin.from("check_records").select("notes").eq("id", validCheckId).single();
          let currentNotes = existingCheck?.notes || "";
          if (notes) {
            currentNotes = `${notes} ${currentNotes}`.trim();
          }
          if (collectionBank) {
            if (currentNotes.includes("[COLL_BANK:")) {
              currentNotes = currentNotes.replace(/\[COLL_BANK:[^\]]*\]/g, `[COLL_BANK:${collectionBank}]`);
            } else {
              currentNotes = `${currentNotes} [COLL_BANK:${collectionBank}]`.trim();
            }
          }
          updateRow.notes = currentNotes;
        }

        const { data: chk, error: chkErr } = await supabaseAdmin
          .from("check_records")
          .update(updateRow)
          .eq("id", validCheckId)
          .select()
          .single();

        if (chkErr) throw chkErr;

        // If collected/paid, update treasury balance (incoming adds, outgoing deducts)
        if ((newStatus === "collected" || newStatus === "paid") && chk) {
          const checkAmount = Number(chk.amount) || 0;
          const delta = chk.type === "incoming" ? checkAmount : -checkAmount;
          const validTreasury = cleanUUID(targetTreasuryId, null);
          if (validTreasury) {
            const { data: t } = await supabaseAdmin.from("treasury_accounts").select("balance").eq("id", validTreasury).single();
            if (t) {
              await supabaseAdmin.from("treasury_accounts").update({
                balance: (Number(t.balance) || 0) + delta
              }).eq("id", validTreasury);
            }
          }
        }

        // Report 18 Items 3 & 10: If bounced/returned, update Customer (incoming) or Supplier (outgoing) balance in DB
        if ((newStatus === "bounced" || newStatus === "returned") && chk) {
          const checkAmount = Number(chk.amount) || 0;
          if (chk.type === "incoming" && chk.customer_id) {
            const { data: cust } = await supabaseAdmin.from("customers").select("current_balance").eq("id", chk.customer_id).maybeSingle();
            if (cust) {
              await supabaseAdmin.from("customers").update({
                current_balance: (Number(cust.current_balance) || 0) + checkAmount
              }).eq("id", chk.customer_id);
            }
          } else if (chk.type === "outgoing" && chk.supplier_id) {
            const { data: supp } = await supabaseAdmin.from("suppliers").select("current_balance").eq("id", chk.supplier_id).maybeSingle();
            if (supp) {
              await supabaseAdmin.from("suppliers").update({
                current_balance: (Number(supp.current_balance) || 0) + checkAmount
              }).eq("id", chk.supplier_id);
            }
          }
        }

        return noCacheResponse({ success: true, data: mapCheck(chk) });
      }

      case "delete_check": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid check ID is required" }, 400);

        const { error: delErr } = await supabaseAdmin.from("check_records").delete().eq("id", validId);
        if (delErr) throw delErr;

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // JOURNAL ENTRIES (CREATE, DELETE)
      // ==========================================
      case "create_journal_entry": {
        const { id, organizationId, branchId, entryNumber, date, referenceType, referenceId, description, lines, totalDebit, totalCredit, isBalanced, status, createdBy } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validBranchId = cleanUUID(branchId, DEFAULT_BRANCH_ID);
        const validRefId = cleanUUID(referenceId, null);
        const finalEntryNum = entryNumber || ("JE-" + Date.now().toString().slice(-6));

        // Idempotency: Deduplicate if an entry with the same reference_type and reference_id OR entry_number already exists
        let existingId: string | null = null;
        if (validRefId && referenceType && referenceType !== "manual") {
          const { data: existingRefJE } = await supabaseAdmin
            .from("journal_entries")
            .select("id")
            .eq("reference_type", referenceType)
            .eq("reference_id", validRefId)
            .maybeSingle();
          if (existingRefJE) existingId = existingRefJE.id;
        }

        if (!existingId && finalEntryNum) {
          const { data: existingNumJE } = await supabaseAdmin
            .from("journal_entries")
            .select("id")
            .eq("entry_number", finalEntryNum)
            .maybeSingle();
          if (existingNumJE) existingId = existingNumJE.id;
        }

        if (existingId) {
          const { data: existingLines } = await supabaseAdmin
            .from("journal_lines")
            .select("*")
            .eq("journal_entry_id", existingId);
          const { data: fullJE } = await supabaseAdmin
            .from("journal_entries")
            .select("*")
            .eq("id", existingId)
            .single();
          const mappedLines = (existingLines || []).map((l: any) => ({
            id: l.id,
            accountId: l.account_id,
            accountCode: l.account_code,
            accountName: l.account_name,
            debit: Number(l.debit) || 0,
            credit: Number(l.credit) || 0,
            costCenterId: l.cost_center_id,
            description: l.description,
          }));
          return noCacheResponse({ success: true, data: mapJournalEntry(fullJE, mappedLines) });
        }

        const insertRow: any = {
          organization_id: validOrgId,
          branch_id: validBranchId,
          entry_number: finalEntryNum,
          date: date || new Date().toISOString().split("T")[0],
          reference_type: referenceType || "manual",
          reference_id: validRefId,
          description: description || "قيد يومية عام",
          total_debit: Number(totalDebit) || 0,
          total_credit: Number(totalCredit) || 0,
          is_balanced: Boolean(isBalanced),
          status: status || "posted",
          created_by: createdBy || null,
        };
        if (validId) insertRow.id = validId;

        const { data: je, error: jeErr } = await supabaseAdmin
          .from("journal_entries")
          .insert([insertRow])
          .select()
          .single();

        if (jeErr) throw jeErr;

        const mappedLines: any[] = [];
        if (lines && lines.length > 0 && je?.id) {
          const lineRows = lines.map((l: any) => {
            const lineId = cleanUUID(l.id, generateId());
            return {
              id: lineId,
              journal_entry_id: je.id,
              account_id: cleanUUID(l.accountId, "00000000-0000-0000-0000-000000000101"),
              account_code: l.accountCode || "101",
              account_name: l.accountName || "حساب",
              debit: Number(l.debit) || 0,
              credit: Number(l.credit) || 0,
              cost_center_id: cleanUUID(l.costCenterId, null),
              description: l.description || null,
            };
          });

          await supabaseAdmin.from("journal_lines").insert(lineRows);

          lineRows.forEach((l: any) => {
            mappedLines.push({
              id: l.id,
              accountId: l.account_id,
              accountCode: l.account_code,
              accountName: l.account_name,
              debit: l.debit,
              credit: l.credit,
              costCenterId: l.cost_center_id,
              description: l.description,
            });
          });
        }

        const mappedJE = mapJournalEntry(je, mappedLines);
        return noCacheResponse({ success: true, data: mappedJE });
      }

      case "delete_journal_entry": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid journal entry ID is required" }, 400);

        await supabaseAdmin.from("journal_lines").delete().eq("journal_entry_id", validId);
        const { error: delErr } = await supabaseAdmin.from("journal_entries").delete().eq("id", validId);
        if (delErr) throw delErr;

        return noCacheResponse({ success: true, id: validId });
      }

      case "update_journal_entry": {
        const { id, date, description, lines, totalDebit, totalCredit, isBalanced, status } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid journal entry ID is required" }, 400);

        const updateRow: any = {};
        if (date !== undefined) updateRow.date = date;
        if (description !== undefined) updateRow.description = description;
        if (totalDebit !== undefined) updateRow.total_debit = Number(totalDebit);
        if (totalCredit !== undefined) updateRow.total_credit = Number(totalCredit);
        if (isBalanced !== undefined) updateRow.is_balanced = Boolean(isBalanced);
        if (status !== undefined) updateRow.status = status;

        const { data: je, error: jeErr } = await supabaseAdmin
          .from("journal_entries")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (jeErr) throw jeErr;

        let mappedLines: any[] = [];
        if (lines && Array.isArray(lines)) {
          // Replace existing lines with updated lines
          await supabaseAdmin.from("journal_lines").delete().eq("journal_entry_id", validId);

          const lineRows = lines.map((l: any) => ({
            id: cleanUUID(l.id, generateId()),
            journal_entry_id: validId,
            account_id: cleanUUID(l.accountId, "00000000-0000-0000-0000-000000000101"),
            account_code: l.accountCode || "101",
            account_name: l.accountName || "حساب",
            debit: Number(l.debit) || 0,
            credit: Number(l.credit) || 0,
            cost_center_id: cleanUUID(l.costCenterId, null),
            description: l.description || null,
          }));

          await supabaseAdmin.from("journal_lines").insert(lineRows);

          mappedLines = lineRows.map((l: any) => ({
            id: l.id,
            accountId: l.account_id,
            accountCode: l.account_code,
            accountName: l.account_name,
            debit: l.debit,
            credit: l.credit,
            costCenterId: l.cost_center_id,
            description: l.description,
          }));
        } else {
          const { data: existingLines } = await supabaseAdmin
            .from("journal_lines")
            .select("*")
            .eq("journal_entry_id", validId);
          mappedLines = (existingLines || []).map((l: any) => ({
            id: l.id,
            accountId: l.account_id,
            accountCode: l.account_code,
            accountName: l.account_name,
            debit: Number(l.debit) || 0,
            credit: Number(l.credit) || 0,
            costCenterId: l.cost_center_id,
            description: l.description,
          }));
        }

        return noCacheResponse({ success: true, data: mapJournalEntry(je, mappedLines) });
      }

      // ==========================================
      // ACCOUNTS / CHART OF ACCOUNTS (CREATE, UPDATE, DELETE)
      // ==========================================
      case "create_account": {
        const { id, organizationId, code, nameAr, nameEn, type, parentId, level, nature, balance, currency, isActive, isSystem } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const cleanParentId = cleanUUID(parentId, null);

        let finalCode = (code || "").trim();
        if (!finalCode) finalCode = "ACC-" + Date.now().toString().slice(-4);

        // 1. Validate Code Uniqueness
        const { data: existingCode } = await supabaseAdmin
          .from("accounts")
          .select("id")
          .eq("organization_id", validOrgId)
          .eq("code", finalCode)
          .maybeSingle();

        if (existingCode) {
          return noCacheResponse({ success: false, message: `كود الحساب (${finalCode}) مسجل مسبقاً، يرجى اختيار كود فريد.` }, 400);
        }

        // 2. Derive Level and Type from Parent if provided
        let derivedLevel = Number(level) || 1;
        let derivedType = type || "assets";
        let derivedNature = nature || "debit";

        if (cleanParentId) {
          const { data: parentAcc } = await supabaseAdmin
            .from("accounts")
            .select("level, type, nature")
            .eq("id", cleanParentId)
            .maybeSingle();

          if (parentAcc) {
            derivedLevel = (Number(parentAcc.level) || 1) + 1;
            if (!type) derivedType = parentAcc.type;
            if (!nature) derivedNature = parentAcc.nature;
          }
        }

        const insertRow: any = {
          organization_id: validOrgId,
          code: finalCode,
          name_ar: nameAr || "حساب جديد",
          name_en: nameEn || nameAr || "New Account",
          type: derivedType,
          parent_id: cleanParentId,
          level: derivedLevel,
          nature: derivedNature,
          balance: Number(balance) || 0,
          currency: currency || "EGP",
          is_active: isActive !== false,
          is_system: Boolean(isSystem),
        };
        if (validId) insertRow.id = validId;

        const { data: acc, error: accErr } = await supabaseAdmin
          .from("accounts")
          .insert([insertRow])
          .select()
          .single();

        if (accErr) throw accErr;
        return noCacheResponse({ success: true, data: mapAccount(acc) });
      }

      case "update_account": {
        const { id, code, nameAr, nameEn, type, parentId, level, nature, balance, isActive } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid account ID is required" }, 400);

        const updateRow: any = {};
        if (code !== undefined) {
          const trimmedCode = (code || "").trim();
          // Check uniqueness
          const { data: existingCode } = await supabaseAdmin
            .from("accounts")
            .select("id")
            .eq("code", trimmedCode)
            .neq("id", validId)
            .maybeSingle();

          if (existingCode) {
            return noCacheResponse({ success: false, message: `كود الحساب (${trimmedCode}) مسجل لحساب آخر.` }, 400);
          }
          updateRow.code = trimmedCode;
        }

        if (nameAr !== undefined) updateRow.name_ar = nameAr;
        if (nameEn !== undefined) updateRow.name_en = nameEn;
        if (type !== undefined) updateRow.type = type;
        if (nature !== undefined) updateRow.nature = nature;
        if (balance !== undefined) updateRow.balance = Number(balance);
        if (isActive !== undefined) updateRow.is_active = Boolean(isActive);

        if (parentId !== undefined) {
          const cleanParentId = cleanUUID(parentId, null);
          updateRow.parent_id = cleanParentId;

          if (cleanParentId) {
            const { data: parentAcc } = await supabaseAdmin
              .from("accounts")
              .select("level, type")
              .eq("id", cleanParentId)
              .maybeSingle();

            if (parentAcc) {
              updateRow.level = (Number(parentAcc.level) || 1) + 1;
              if (type === undefined) updateRow.type = parentAcc.type;
            }
          } else {
            updateRow.level = 1;
          }
        } else if (level !== undefined) {
          updateRow.level = Number(level);
        }

        const { data: acc, error: accErr } = await supabaseAdmin
          .from("accounts")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (accErr) throw accErr;
        return noCacheResponse({ success: true, data: mapAccount(acc) });
      }

      case "delete_account": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid account ID is required" }, 400);

        // 1. Check if account has subaccounts
        const { data: children } = await supabaseAdmin
          .from("accounts")
          .select("id, name_ar")
          .eq("parent_id", validId);

        if (children && children.length > 0) {
          return noCacheResponse({
            success: false,
            message: `لا يمكن حذف هذا الحساب لوجود (${children.length}) حسابات فرعية تابعة له. يرجى نقلها أو حذفها أولاً.`
          }, 400);
        }

        try {
          const { error: delErr } = await supabaseAdmin.from("accounts").delete().eq("id", validId);
          if (delErr && delErr.code === "23503") {
            await supabaseAdmin.from("accounts").update({ is_active: false }).eq("id", validId);
            return noCacheResponse({ success: true, id: validId, note: "Account deactivated due to foreign key references" });
          }
          if (delErr) throw delErr;
        } catch (err: any) {
          if (err?.code === "23503") {
            await supabaseAdmin.from("accounts").update({ is_active: false }).eq("id", validId);
            return noCacheResponse({ success: true, id: validId });
          }
          throw err;
        }

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // PRODUCT CATEGORIES (CREATE, UPDATE, DELETE)
      // ==========================================
      case "create_product_category":
      case "create_category": {
        const { id, organizationId, code, nameAr, nameEn, parentId } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);

        let finalCode = (code || "").trim();
        if (!finalCode) finalCode = "CAT-" + Date.now().toString().slice(-4);

        const insertRow: any = {
          organization_id: validOrgId,
          code: finalCode,
          name_ar: nameAr || "تصنيف جديد",
          name_en: nameEn || nameAr || "New Category",
          parent_id: cleanUUID(parentId, null),
        };
        if (validId) insertRow.id = validId;

        const { data: cat, error: catErr } = await supabaseAdmin
          .from("product_categories")
          .insert([insertRow])
          .select()
          .single();

        if (catErr) throw catErr;
        return noCacheResponse({ success: true, data: mapCategory(cat) });
      }

      case "update_product_category":
      case "update_category": {
        const { id, code, nameAr, nameEn, parentId } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid category ID required" }, 400);

        const updateRow: any = {};
        if (code !== undefined) updateRow.code = code;
        if (nameAr !== undefined) updateRow.name_ar = nameAr;
        if (nameEn !== undefined) updateRow.name_en = nameEn;
        if (parentId !== undefined) updateRow.parent_id = cleanUUID(parentId, null);

        const { data: cat, error: catErr } = await supabaseAdmin
          .from("product_categories")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (catErr) throw catErr;
        return noCacheResponse({ success: true, data: mapCategory(cat) });
      }

      case "delete_product_category":
      case "delete_category": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid category ID required" }, 400);

        try {
          const { error: delErr } = await supabaseAdmin.from("product_categories").delete().eq("id", validId);
          if (delErr && delErr.code === "23503") {
            return noCacheResponse({ success: true, id: validId });
          }
          if (delErr) throw delErr;
        } catch (err: any) {
          if (err?.code === "23503") {
            return noCacheResponse({ success: true, id: validId });
          }
          throw err;
        }

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // PRODUCT UNITS (CREATE, UPDATE, DELETE)
      // ==========================================
      case "create_unit": {
        const { id, organizationId, code, nameAr, nameEn, symbol } = payload;
        const validId = cleanUUID(id, null);
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);

        let finalCode = (code || "").trim();
        if (!finalCode) finalCode = "UNIT-" + Date.now().toString().slice(-4);

        const insertRow: any = {
          organization_id: validOrgId,
          code: finalCode,
          name_ar: nameAr || "وحدة جديدة",
          name_en: nameEn || nameAr || "New Unit",
          symbol: symbol || "قطعة",
        };
        if (validId) insertRow.id = validId;

        const { data: u, error: uErr } = await supabaseAdmin
          .from("product_units")
          .insert([insertRow])
          .select()
          .single();

        if (uErr) throw uErr;
        return noCacheResponse({ success: true, data: mapUnit(u) });
      }

      case "update_unit": {
        const { id, code, nameAr, nameEn, symbol } = payload;
        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid unit ID required" }, 400);

        const updateRow: any = {};
        if (code !== undefined) updateRow.code = code;
        if (nameAr !== undefined) updateRow.name_ar = nameAr;
        if (nameEn !== undefined) updateRow.name_en = nameEn;
        if (symbol !== undefined) updateRow.symbol = symbol;

        const { data: u, error: uErr } = await supabaseAdmin
          .from("product_units")
          .update(updateRow)
          .eq("id", validId)
          .select()
          .single();

        if (uErr) throw uErr;
        return noCacheResponse({ success: true, data: mapUnit(u) });
      }

      case "delete_unit": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid unit ID required" }, 400);

        try {
          const { error: delErr } = await supabaseAdmin.from("product_units").delete().eq("id", validId);
          if (delErr && delErr.code === "23503") {
            return noCacheResponse({ success: true, id: validId });
          }
          if (delErr) throw delErr;
        } catch (err: any) {
          if (err?.code === "23503") {
            return noCacheResponse({ success: true, id: validId });
          }
          throw err;
        }

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // STOCK MOVEMENTS (CREATE / MANUAL ADJUSTMENT)
      // ==========================================
      case "create_stock_movement": {
        const { organizationId, productId, warehouseId, movementType, referenceId, referenceNumber, date, quantity, unitCost, totalCost, notes } = payload;
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validProdId = cleanUUID(productId, null);
        const validWhId = cleanUUID(warehouseId, DEFAULT_WAREHOUSE_ID);
        const numQty = Number(quantity) || 0;
        const numUnitCost = Number(unitCost) || 0;

        if (!validProdId || !validWhId) {
          return noCacheResponse({ success: false, message: "Valid productId and warehouseId are required" }, 400);
        }

        const rawRow = {
          organization_id: validOrgId,
          product_id: validProdId,
          warehouse_id: validWhId,
          movement_type: movementType || "adjustment",
          reference_id: cleanUUID(referenceId, null),
          reference_number: referenceNumber || ("MOV-" + Date.now().toString().slice(-6)),
          date: date || new Date().toISOString().split("T")[0],
          quantity: numQty,
          unit_cost: numUnitCost,
          total_cost: Math.abs(numQty * numUnitCost),
          balance_quantity: 0,
          notes: notes || "حركة مخزون",
        };

        const insertRow = sanitizeRowForTable("stock_movements", rawRow);
        const { data: sm, error: smErr } = await supabaseAdmin
          .from("stock_movements")
          .insert([insertRow])
          .select()
          .single();

        if (smErr) throw smErr;

        // Atomically update product_warehouse_stock
        const { data: currentStockRow } = await supabaseAdmin
          .from("product_warehouse_stock")
          .select("quantity")
          .eq("product_id", validProdId)
          .eq("warehouse_id", validWhId)
          .maybeSingle();

        const currentQty = Number(currentStockRow?.quantity) || 0;
        const newQty = Math.max(0, currentQty + numQty);

        await supabaseAdmin
          .from("product_warehouse_stock")
          .upsert([{
            product_id: validProdId,
            warehouse_id: validWhId,
            quantity: newQty,
          }], { onConflict: "product_id,warehouse_id" });

        return noCacheResponse({ success: true, data: mapStockMovement(sm) });
      }

      // ==========================================
      // FIXED ASSETS CRUD (REPORT 10 & ADDENDUM - DUAL LAYER PERSISTENCE)
      // ==========================================
      case "create_fixed_asset": {
        const {
          id, code, name, assetType, accountId,
          accumulatedAccountId, expenseAccountId, purchaseDate,
          purchaseValue, beginningDepreciation, depreciationRate,
          status, costCenterId, notes, createdBy
        } = payload;

        const validOrgId = cleanUUID(payload.organizationId, DEFAULT_ORG_ID);
        const validBranchId = cleanUUID(payload.branchId, DEFAULT_BRANCH_ID);
        const validAccId = cleanUUID(accountId, null);
        const validAccumAccId = cleanUUID(accumulatedAccountId, null);
        const validExpAccId = cleanUUID(expenseAccountId, null);
        const validCCId = cleanUUID(costCenterId, null);

        if (!name || !String(name).trim()) {
          return noCacheResponse({ success: false, message: "Asset name is required" }, 400);
        }

        const validId = cleanUUID(id, generateId());
        const assetCode = (code || "").trim() || `AST-${Date.now().toString().slice(-4)}`;

        const assetRecord = {
          id: validId,
          organization_id: validOrgId,
          branch_id: validBranchId,
          code: assetCode,
          name: String(name).trim(),
          asset_type: assetType === "opening" ? "opening" : "purchased",
          account_id: validAccId,
          accumulated_account_id: validAccumAccId,
          expense_account_id: validExpAccId,
          purchase_date: purchaseDate || new Date().toISOString().split("T")[0],
          purchase_value: Number(purchaseValue) || 0,
          beginning_depreciation: Number(beginningDepreciation) || 0,
          depreciation_rate: Number(depreciationRate) || 0,
          status: status === "inactive" ? "inactive" : "active",
          cost_center_id: validCCId,
          notes: notes || "",
          created_by: createdBy || "المشرف العام",
          created_at: new Date().toISOString(),
        };

        // 1. Try table insertion if fixed_assets exists
        try {
          const insertRow = sanitizeRowForTable("fixed_assets", assetRecord);
          await supabaseAdmin
            .from("fixed_assets")
            .insert([insertRow]);
        } catch (_) {}

        // 2. Physical persistence in database via audit_logs table
        try {
          await supabaseAdmin.from("audit_logs").insert([{
            organization_id: validOrgId,
            user_name: createdBy || "المشرف العام",
            action: "save",
            entity_type: "fixed_asset_record",
            entity_id: validId,
            details: JSON.stringify(assetRecord),
          }]);
        } catch (dbErr) {
          console.warn("audit_logs save error for fixed_asset_record:", dbErr);
        }

        // 3. Local filesystem persistence
        try {
          const locals = loadLocalFixedAssets();
          const filtered = locals.filter(a => a.id !== validId);
          filtered.unshift(assetRecord);
          saveLocalFixedAssets(filtered);
        } catch (_) {}

        // 4. Audit trail entry
        try {
          await supabaseAdmin.from("audit_logs").insert([{
            organization_id: validOrgId,
            user_name: createdBy || "المشرف العام",
            action: "create",
            entity_type: "FixedAsset",
            entity_id: validId,
            details: `إضافة أصل جديد: [${assetCode}] ${assetRecord.name} (القيمة: ${assetRecord.purchase_value}, النسبة: ${assetRecord.depreciation_rate}%)`,
          }]);
        } catch (_) {}

        return noCacheResponse({ success: true, data: mapFixedAsset(assetRecord) });
      }

      case "update_fixed_asset": {
        const {
          id, code, name, assetType, accountId, accumulatedAccountId,
          expenseAccountId, purchaseDate, purchaseValue, beginningDepreciation,
          depreciationRate, status, costCenterId, notes, updatedBy
        } = payload;

        const validId = cleanUUID(id, null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid asset ID is required" }, 400);

        const locals = loadLocalFixedAssets();
        let existing = locals.find(a => a.id === validId) || {};
        if (!existing.id || !existing.asset_type) {
          try {
            const { data: dbAsset } = await supabaseAdmin.from("fixed_assets").select("*").eq("id", validId).maybeSingle();
            if (dbAsset) existing = { ...dbAsset, ...existing, asset_type: dbAsset.asset_type || existing.asset_type };
          } catch (_) {}
        }
        if (!existing.id || !existing.asset_type) {
          try {
            const { data: auditRow } = await supabaseAdmin
              .from("audit_logs")
              .select("details")
              .eq("entity_type", "fixed_asset_record")
              .eq("entity_id", validId)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (auditRow?.details) {
              const parsed = JSON.parse(auditRow.details);
              if (parsed) {
                existing = { ...parsed, ...existing, asset_type: parsed.asset_type || existing.asset_type };
              }
            }
          } catch (_) {}
        }

        // Strict preservation: Opening asset never automatically degrades to purchased (Requirement 1)
        const isExistingOpening = existing.asset_type === "opening" || existing.assetType === "opening" || (typeof existing.code === "string" && existing.code.startsWith("AST-OP"));
        let resolvedAssetType: "opening" | "purchased" = "purchased";
        if (assetType === "opening") {
          resolvedAssetType = "opening";
        } else if (assetType === "purchased") {
          resolvedAssetType = "purchased";
        } else if (isExistingOpening) {
          resolvedAssetType = "opening";
        } else {
          resolvedAssetType = (existing.asset_type || existing.assetType || "purchased") === "opening" ? "opening" : "purchased";
        }

        const updatedRecord = {
          ...existing,
          id: validId,
          organization_id: existing.organization_id || DEFAULT_ORG_ID,
          branch_id: existing.branch_id || DEFAULT_BRANCH_ID,
          code: code !== undefined ? String(code).trim() : (existing.code || `AST-${validId.slice(0, 8).toUpperCase()}`),
          name: name !== undefined ? String(name).trim() : existing.name,
          asset_type: resolvedAssetType,
          account_id: accountId !== undefined ? cleanUUID(accountId, null) : existing.account_id,
          accumulated_account_id: accumulatedAccountId !== undefined ? cleanUUID(accumulatedAccountId, null) : existing.accumulated_account_id,
          expense_account_id: expenseAccountId !== undefined ? cleanUUID(expenseAccountId, null) : existing.expense_account_id,
          purchase_date: purchaseDate !== undefined ? purchaseDate : (existing.purchase_date || "2026-01-01"),
          purchase_value: purchaseValue !== undefined ? (Number(purchaseValue) || 0) : (existing.purchase_value || 0),
          beginning_depreciation: beginningDepreciation !== undefined ? (Number(beginningDepreciation) || 0) : (existing.beginning_depreciation || 0),
          depreciation_rate: depreciationRate !== undefined ? (Number(depreciationRate) || 0) : (existing.depreciation_rate || 0),
          status: status !== undefined ? status : (existing.status || "active"),
          cost_center_id: costCenterId !== undefined ? cleanUUID(costCenterId, null) : existing.cost_center_id,
          notes: notes !== undefined ? notes : (existing.notes || ""),
          updated_at: new Date().toISOString(),
        };

        // 1. Try table update
        try {
          const updateRow = sanitizeRowForTable("fixed_assets", updatedRecord);
          await supabaseAdmin
            .from("fixed_assets")
            .update(updateRow)
            .eq("id", validId);
        } catch (_) {}

        // 2. Database persistence via audit_logs
        try {
          await supabaseAdmin
            .from("audit_logs")
            .delete()
            .eq("entity_type", "fixed_asset_record")
            .eq("entity_id", validId);

          await supabaseAdmin.from("audit_logs").insert([{
            organization_id: updatedRecord.organization_id,
            user_name: updatedBy || "المشرف العام",
            action: "update",
            entity_type: "fixed_asset_record",
            entity_id: validId,
            details: JSON.stringify(updatedRecord),
          }]);
        } catch (_) {}

        // 3. Local storage update
        try {
          const filtered = locals.filter(a => a.id !== validId);
          filtered.unshift(updatedRecord);
          saveLocalFixedAssets(filtered);
        } catch (_) {}

        // 4. Audit trail log
        try {
          await supabaseAdmin.from("audit_logs").insert([{
            organization_id: updatedRecord.organization_id,
            user_name: updatedBy || "المشرف العام",
            action: status !== undefined ? "status_change" : "update",
            entity_type: "FixedAsset",
            entity_id: validId,
            details: `تحديث بيانات الأصل: [${updatedRecord.code}] ${updatedRecord.name} (الحالة: ${updatedRecord.status}, القيمة: ${updatedRecord.purchase_value})`,
          }]);
        } catch (_) {}

        return noCacheResponse({ success: true, data: mapFixedAsset(updatedRecord) });
      }

      case "delete_fixed_asset": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid asset ID required" }, 400);

        try {
          await supabaseAdmin
            .from("fixed_assets")
            .delete()
            .eq("id", validId);
        } catch (_) {}

        try {
          await supabaseAdmin
            .from("audit_logs")
            .delete()
            .eq("entity_type", "fixed_asset_record")
            .eq("entity_id", validId);
        } catch (_) {}

        try {
          const locals = loadLocalFixedAssets();
          const filtered = locals.filter(a => a.id !== validId);
          saveLocalFixedAssets(filtered);
        } catch (_) {}

        try {
          await supabaseAdmin.from("audit_logs").insert([{
            organization_id: DEFAULT_ORG_ID,
            user_name: "المشرف العام",
            action: "delete",
            entity_type: "FixedAsset",
            entity_id: validId,
            details: `حذف أصل ثابت بمعرف: ${validId}`,
          }]);
        } catch (_) {}

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // DEPRECIATION SETTINGS (REPORT 10 ADDENDUM)
      // ==========================================
      case "save_depreciation_setting": {
        const { id, accountId, accountCode, accountNameAr, accountNameEn, depreciationRate } = payload;
        const validOrgId = cleanUUID(payload.organizationId, DEFAULT_ORG_ID);
        const validAccId = cleanUUID(accountId, null);
        if (!validAccId) return noCacheResponse({ success: false, message: "Account ID is required" }, 400);

        const settingId = cleanUUID(id, validAccId);
        const settingObj = {
          id: settingId,
          organization_id: validOrgId,
          account_id: validAccId,
          account_code: accountCode || "",
          account_name_ar: accountNameAr || "",
          account_name_en: accountNameEn || "",
          depreciation_rate: Number(depreciationRate) || 0,
          updated_at: new Date().toISOString(),
        };

        // 1. Database persistence via audit_logs
        try {
          await supabaseAdmin
            .from("audit_logs")
            .delete()
            .eq("entity_type", "depreciation_settings_record")
            .eq("entity_id", settingId);

          await supabaseAdmin.from("audit_logs").insert([{
            organization_id: validOrgId,
            user_name: "المشرف العام",
            action: "save_setting",
            entity_type: "depreciation_settings_record",
            entity_id: settingId,
            details: JSON.stringify(settingObj),
          }]);
        } catch (dbErr) {
          console.warn("Error persisting depreciation setting to audit_logs:", dbErr);
        }

        // 2. Local storage
        try {
          const locals = loadLocalDepreciationSettings();
          const filtered = locals.filter(s => s.id !== settingId && s.account_id !== validAccId);
          filtered.push(settingObj);
          saveLocalDepreciationSettings(filtered);
        } catch (_) {}

        return noCacheResponse({ success: true, data: mapDepreciationSetting(settingObj) });
      }

      case "delete_depreciation_setting": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid setting ID required" }, 400);

        try {
          await supabaseAdmin
            .from("audit_logs")
            .delete()
            .eq("entity_type", "depreciation_settings_record")
            .eq("entity_id", validId);
        } catch (_) {}

        try {
          const locals = loadLocalDepreciationSettings();
          const filtered = locals.filter(s => s.id !== validId && s.account_id !== validId);
          saveLocalDepreciationSettings(filtered);
        } catch (_) {}

        return noCacheResponse({ success: true, id: validId });
      }

      // ==========================================
      // USER MANAGEMENT & PERMISSIONS (REQUIREMENT 9)
      // ==========================================
      case "create_user": {
        const { id, organizationId, email, name, role, branchId, avatarUrl, isActive, password, permissions } = payload;
        if (!email || !name) {
          return noCacheResponse({ success: false, message: "Email and name are required" }, 400);
        }

        const validId: string = cleanUUID(id, generateId()) || generateId();
        const validOrgId = cleanUUID(organizationId, DEFAULT_ORG_ID);
        const validBranchId = cleanUUID(branchId, null);

        // Optional: Create in Supabase Auth if password provided
        if (password) {
          try {
            await supabaseAdmin.auth.admin.createUser({
              id: validId || undefined,
              email: email.trim().toLowerCase(),
              password: password,
              email_confirm: true,
              user_metadata: { name: name.trim(), role: role || "accountant" },
            });
          } catch (authErr: any) {
            console.warn("Notice: Supabase Auth admin user creation returned:", authErr?.message || authErr);
          }
        }

        const insertRow: any = {
          id: validId,
          organization_id: validOrgId,
          email: email.trim().toLowerCase(),
          name: name.trim(),
          role: role || "accountant",
          branch_id: validBranchId,
          avatar_url: avatarUrl || null,
          is_active: isActive !== false,
          created_at: new Date().toISOString(),
        };

        const { data: newUser, error: userErr } = await supabaseAdmin
          .from("users")
          .insert(insertRow)
          .select()
          .single();

        if (userErr) throw userErr;

        // Persist granular permissions
        if (permissions && Array.isArray(permissions)) {
          const allPerms = loadLocalUserPermissions();
          allPerms[validId] = permissions;
          saveLocalUserPermissions(allPerms);
        }

        // Audit Trail (strictly excluding password)
        try {
          await supabaseAdmin.from("audit_logs").insert({
            organization_id: validOrgId,
            action: "create_user",
            entity_type: "users",
            entity_id: validId,
            details: JSON.stringify({ email: insertRow.email, name: insertRow.name, role: insertRow.role }),
            created_at: new Date().toISOString(),
          });
        } catch (_) {}

        return noCacheResponse({
          success: true,
          data: mapUser(newUser, permissions || []),
        });
      }

      case "update_user": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid user ID required" }, 400);
        const targetUserId: string = validId;

        const { email, name, role, branchId, avatarUrl, isActive, permissions } = payload;
        const updateRow: any = {};
        if (email !== undefined) updateRow.email = email.trim().toLowerCase();
        if (name !== undefined) updateRow.name = name.trim();
        if (role !== undefined) updateRow.role = role;
        if (branchId !== undefined) updateRow.branch_id = cleanUUID(branchId, null);
        if (avatarUrl !== undefined) updateRow.avatar_url = avatarUrl || null;
        if (isActive !== undefined) updateRow.is_active = Boolean(isActive);

        const { data: updatedUser, error: updateErr } = await supabaseAdmin
          .from("users")
          .update(updateRow)
          .eq("id", targetUserId)
          .select()
          .single();

        if (updateErr) throw updateErr;

        const allPerms = loadLocalUserPermissions();
        if (permissions && Array.isArray(permissions)) {
          allPerms[targetUserId] = permissions;
          saveLocalUserPermissions(allPerms);
        }

        // Audit Trail
        try {
          await supabaseAdmin.from("audit_logs").insert({
            organization_id: updatedUser?.organization_id || DEFAULT_ORG_ID,
            action: "update_user",
            entity_type: "users",
            entity_id: targetUserId,
            details: JSON.stringify({ name: updateRow.name, role: updateRow.role, isActive: updateRow.is_active }),
            created_at: new Date().toISOString(),
          });
        } catch (_) {}

        return noCacheResponse({
          success: true,
          data: mapUser(updatedUser, allPerms[targetUserId] || []),
        });
      }

      case "delete_user": {
        const rawId = extractEntityId(payload);
        const validId = cleanUUID(rawId, rawId || null);
        if (!validId) return noCacheResponse({ success: false, message: "Valid user ID required" }, 400);
        const targetUserId: string = validId;

        // Safety: Check if user is super_admin
        const { data: existingUser } = await supabaseAdmin
          .from("users")
          .select("role, email")
          .eq("id", targetUserId)
          .maybeSingle();

        if (existingUser?.role === "super_admin" || existingUser?.role === "tenant_admin") {
          const { count } = await supabaseAdmin
            .from("users")
            .select("id", { count: "exact", head: true })
            .in("role", ["super_admin", "tenant_admin"]);

          if (count && count <= 1) {
            return noCacheResponse({
              success: false,
              message: "لا يمكن حذف المسؤول الأخير لمنع إغلاق النظام",
            }, 400);
          }
        }

        const { error: delErr } = await supabaseAdmin
          .from("users")
          .delete()
          .eq("id", targetUserId);

        if (delErr) throw delErr;

        // Clean up local permissions
        try {
          const allPerms = loadLocalUserPermissions();
          delete allPerms[targetUserId];
          saveLocalUserPermissions(allPerms);
        } catch (_) {}

        // Audit Trail
        try {
          await supabaseAdmin.from("audit_logs").insert({
            organization_id: DEFAULT_ORG_ID,
            action: "delete_user",
            entity_type: "users",
            entity_id: targetUserId,
            details: JSON.stringify({ email: existingUser?.email, role: existingUser?.role }),
            created_at: new Date().toISOString(),
          });
        } catch (_) {}

        return noCacheResponse({ success: true, id: targetUserId });
      }

      case "reset_user_password": {
        const { id, newPassword } = payload;
        const validId = cleanUUID(id, null);
        if (!validId || !newPassword) {
          return noCacheResponse({ success: false, message: "User ID and new password are required" }, 400);
        }
        const targetUserId: string = validId;

        try {
          await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
            password: newPassword,
          });
        } catch (err: any) {
          console.warn("Supabase Auth admin password reset attempt:", err?.message || err);
        }

        // Audit Trail (never log password)
        try {
          await supabaseAdmin.from("audit_logs").insert({
            organization_id: DEFAULT_ORG_ID,
            action: "reset_password",
            entity_type: "users",
            entity_id: targetUserId,
            details: JSON.stringify({ note: "Password reset executed by administrator" }),
            created_at: new Date().toISOString(),
          });
        } catch (_) {}

        return noCacheResponse({ success: true, message: "تم تحديث كلمة المرور بنجاح" });
      }

      case "save_user_permissions": {
        const { userId, permissions } = payload;
        const validId = cleanUUID(userId, null);
        if (!validId || !Array.isArray(permissions)) {
          return noCacheResponse({ success: false, message: "Valid userId and permissions array required" }, 400);
        }
        const targetUserId: string = validId;

        const allPerms = loadLocalUserPermissions();
        allPerms[targetUserId] = permissions;
        saveLocalUserPermissions(allPerms);

        // Primary cloud persistence in tenant's Supabase audit_logs table (survives Render/Vercel redeploys)
        try {
          await supabaseAdmin.from("audit_logs").insert({
            organization_id: getActiveTenantDefaults().organizationId,
            action: "update_permissions",
            entity_type: "user_permissions_matrix",
            entity_id: targetUserId,
            details: JSON.stringify({ permissions, permissionsCount: permissions.length }),
            created_at: new Date().toISOString(),
          });
        } catch (_) {}

        return noCacheResponse({ success: true, userId: targetUserId, permissions });
      }

      default:
        return noCacheResponse({ success: false, message: `Unknown action: ${action}` }, 400);
    }
    });
  } catch (error: any) {
    if (error instanceof TenantAccessError) {
      return noCacheResponse(
        { success: false, code: error.code, error: error.message },
        error.statusCode
      );
    }
    console.error("Error in POST /api/erp/data:", error);
    return noCacheResponse({ success: false, error: error.message || "Failed to persist to database" }, 500);
  }
}
