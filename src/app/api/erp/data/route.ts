import { NextResponse } from "next/server";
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
import { buildInitialAccountsForOrg, buildInitialTreasuryAccountsForOrg } from "@/lib/seed-data";
import { ArabicBusinessError, mapDatabaseErrorToArabic } from "@/lib/server/erp-errors";
import { ensureUserInTenantUsersTable, resolveValidTenantUserId } from "@/lib/server/tenant-user-sync";
import { roundMoney, addMoney, subMoney, sumMoney } from "@/lib/money";
import { syncStoredBalancesFromJournal, computeAllBalancesFromLedger } from "@/lib/server/ledger-balances";
import { parseModuleQueryParams, queryERPModule } from "@/lib/server/module-query";
import {
  assertLeafAccountsForJournalLines,
  calculateInvoiceFinancialState,
  extractInitialPaidOnInvoice,
  extractLegacyAllocTagFromNotes,
  fetchVoucherAllocationsMap,
  isLeafAccount,
  isMissingTableOrColumnErr,
  persistVoucherAllocationsAndRecomputeInvoices,
  recomputeSingleInvoiceFromDB,
  reconcilePartyOpeningJournal,
  resolveLeafAccountByPriority,
  resolveOpeningEquityAccount,
  stripAllocTagFromNotes,
  validateVoucherAllocations,
} from "@/lib/server/posting-validators";
import {
  deleteJournalEntriesByIdsAtomic,
  insertJournalEntryWithLinesAtomic,
  updateJournalEntryWithLinesAtomic,
} from "@/lib/server/atomic-journal";
import {
  releaseSequentialDocumentNumberAtomic,
  resolveSequentialDocumentNumberAtomic,
  type DocumentPrefix,
} from "@/lib/server/atomic-sequences";
import { executeAtomicRpcAction, mapRpcErrorToArabic, supportsRpcAction } from "@/lib/server/rpc-posting";
import fs from "fs";
import path from "path";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const getTenantOrgIdFallback = () => getActiveTenantDefaults().organizationId;
const getTenantBranchIdFallback = () => getActiveTenantDefaults().branchId || null;
const getTenantWarehouseIdFallback = () => getActiveTenantDefaults().warehouseId || null;
const getTenantCategoryIdFallback = () => getActiveTenantDefaults().categoryId || null;
const getTenantUnitIdFallback = () => getActiveTenantDefaults().unitId || null;
const getTenantTreasuryIdFallback = () => getActiveTenantDefaults().treasuryId || null;

async function resolveDefaultPosCustomerId(supabase: any, orgId: string): Promise<string> {
  const { data: posCust } = await supabase
    .from("customers")
    .select("id")
    .eq("organization_id", orgId)
    .in("code", ["CUST-POS", "CUST-POS-CASH"])
    .limit(1)
    .maybeSingle();
  if (posCust?.id) return posCust.id;

  // Never pick a random regular customer as the walk-in POS fallback: create CUST-POS if missing.
  const walkInId = generateId();
  const { error: insErr } = await supabase.from("customers").insert([{
    id: walkInId,
    organization_id: orgId,
    code: "CUST-POS",
    name_ar: "عميل نقدي عام (نقاط البيع)",
    name_en: "Walk-in Cash Customer",
    mobile: "",
    city: "",
    tax_number: "",
    credit_limit: 0,
    payment_terms_days: 0,
    opening_balance: 0,
    current_balance: 0,
    status: "active",
  }]);
  if (insErr) {
    // Fallback without opening_balance for legacy pre-00011 schemas
    await supabase.from("customers").insert([{
      id: walkInId,
      organization_id: orgId,
      code: "CUST-POS",
      name_ar: "عميل نقدي عام (نقاط البيع)",
      name_en: "Walk-in Cash Customer",
      mobile: "",
      city: "",
      tax_number: "",
      credit_limit: 0,
      payment_terms_days: 0,
      current_balance: 0,
      status: "active",
    }]);
  }
  return walkInId;
}

// Persistent tenant-scoped dual-layer storage for Fixed Assets, Depreciation Settings & User Permissions
const DATA_DIR = path.join(process.cwd(), "data");

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    } catch (_) { }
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
  } catch (_) { }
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
  } catch (_) { }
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
  } catch (_) { }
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
    "opening_balance", "current_balance", "status", "created_at"
  ],
  suppliers: [
    "id", "organization_id", "code", "name_ar", "name_en",
    "mobile", "email", "address", "tax_number", "bank_name",
    "bank_iban", "opening_balance", "current_balance", "status", "created_at"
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
    "sales_rep_id", "sales_rep_name", "warehouse_id", "pos_shift_id", "treasury_account_id", "status",
    "subtotal", "discount_total", "tax_total", "grand_total",
    "paid_amount", "returned_amount", "initial_paid_amount", "due_amount", "qr_code_payload", "notes",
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
    "paid_amount", "returned_amount", "initial_paid_amount", "due_amount", "notes", "created_by", "created_at"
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

function extractPosPayFromNotes(rawNotes: string | null | undefined): {
  paymentMethod?: "cash" | "card" | "credit" | "split";
  treasuryAccountId?: string;
  paymentSplits?: Array<{ method: "cash" | "card" | "credit"; amount: number; treasuryAccountId?: string }>;
} {
  if (!rawNotes) return {};
  const m = /\[POSPAY:(\{[^\]]*\})\]/.exec(rawNotes);
  if (!m) return {};
  try {
    return JSON.parse(m[1]);
  } catch {
    return {};
  }
}

function isCashTreasuryType(t: any): boolean {
  return t?.type === "cash" || t?.type === "cash_box";
}

function isBankTreasuryType(t: any): boolean {
  return t?.type === "bank" || t?.type === "bank_account";
}

function resolveSalesPaymentSplits(params: {
  paymentMethod?: string;
  treasuryAccountId?: string;
  cardTreasuryId?: string;
  paymentSplits?: any[];
  status?: string;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  treasuries: any[];
  fallbackCashTreasuryId?: string | null;
}): {
  paymentMethod: "cash" | "card" | "credit" | "split";
  treasuryAccountId?: string;
  paymentSplits: Array<{ method: "cash" | "card" | "credit"; amount: number; treasuryAccountId?: string }>;
} {
  const {
    paymentMethod,
    treasuryAccountId,
    cardTreasuryId,
    paymentSplits,
    status,
    grandTotal,
    paidAmount,
    dueAmount,
    treasuries,
    fallbackCashTreasuryId,
  } = params;

  const defaultCash =
    treasuries.find((t) => isCashTreasuryType(t) && t.is_default) ||
    treasuries.find(isCashTreasuryType) ||
    (fallbackCashTreasuryId ? treasuries.find((t) => t.id === fallbackCashTreasuryId) : undefined);
  const defaultBank =
    treasuries.find((t) => isBankTreasuryType(t) && t.is_default) ||
    treasuries.find(isBankTreasuryType);

  const resolveTreasury = (candId: string | undefined, kind: "cash" | "card"): string | undefined => {
    if (candId) {
      const exact = treasuries.find((t) => t.id === candId);
      if (exact) return exact.id;
    }
    if (kind === "card") return defaultBank?.id || defaultCash?.id || undefined;
    return defaultCash?.id || undefined;
  };

  if (Array.isArray(paymentSplits) && paymentSplits.length > 0) {
    const normalizedSplits: Array<{ method: "cash" | "card" | "credit"; amount: number; treasuryAccountId?: string }> = [];
    for (const sp of paymentSplits) {
      const amt = Number(sp?.amount) || 0;
      if (amt <= 0) continue;
      const m = sp?.method === "card" ? "card" : sp?.method === "cash" ? "cash" : "credit";
      if (m === "credit") {
        normalizedSplits.push({ method: "credit", amount: amt });
      } else {
        const tid = resolveTreasury(sp?.treasuryAccountId || (m === "card" ? cardTreasuryId : treasuryAccountId), m);
        normalizedSplits.push({ method: m, amount: amt, treasuryAccountId: tid });
      }
    }
    if (normalizedSplits.length > 0) {
      const splitSum = normalizedSplits.reduce((s, x) => s + x.amount, 0);
      if (Math.abs(splitSum - grandTotal) > 0.05) {
        throw new ArabicBusinessError("مجموع مبالغ الدفع المقسم لا يساوي إجمالي الفاتورة.", 400, "INVALID_SPLIT_TOTAL");
      }
      const primaryMethod =
        paymentMethod === "split" || normalizedSplits.length > 1
          ? "split"
          : normalizedSplits[0].method;
      return {
        paymentMethod: primaryMethod,
        treasuryAccountId: normalizedSplits.find((s) => s.treasuryAccountId)?.treasuryAccountId,
        paymentSplits: normalizedSplits,
      };
    }
  }

  const paid = Math.min(grandTotal, Math.max(0, Number(paidAmount) || 0));
  const explicitFullCashOrCard =
    (paymentMethod === "cash" || paymentMethod === "card") &&
    (Number(dueAmount) || 0) <= 0.005;
  const effPaid = (status === "paid" || explicitFullCashOrCard) && paid <= 0 ? grandTotal : paid;
  const effDue = Math.max(0, grandTotal - effPaid);

  if (paymentMethod === "cash" || ((status === "paid" || status === "partially_paid") && effPaid > 0 && paymentMethod !== "card" && paymentMethod !== "credit")) {
    const cashTid = resolveTreasury(treasuryAccountId, "cash");
    const splits: Array<{ method: "cash" | "card" | "credit"; amount: number; treasuryAccountId?: string }> = [];
    if (effPaid > 0) splits.push({ method: "cash", amount: effPaid, treasuryAccountId: cashTid });
    if (effDue > 0.005) splits.push({ method: "credit", amount: effDue });
    return { paymentMethod: effDue > 0.005 ? "split" : "cash", treasuryAccountId: cashTid, paymentSplits: splits };
  }

  if (paymentMethod === "card") {
    const cardTid = resolveTreasury(cardTreasuryId || treasuryAccountId, "card");
    const splits: Array<{ method: "cash" | "card" | "credit"; amount: number; treasuryAccountId?: string }> = [];
    if (effPaid > 0) splits.push({ method: "card", amount: effPaid, treasuryAccountId: cardTid });
    if (effDue > 0.005) splits.push({ method: "credit", amount: effDue });
    return { paymentMethod: effDue > 0.005 ? "split" : "card", treasuryAccountId: cardTid, paymentSplits: splits };
  }

  const creditAmt = grandTotal > 0 ? grandTotal : Number(dueAmount) || 0;
  return {
    paymentMethod: "credit",
    paymentSplits: creditAmt > 0 ? [{ method: "credit", amount: creditAmt }] : [],
  };
}

// ==========================================
// AUTOMATIC JOURNAL POSTING HELPER (GL / TRIAL BALANCE PERSISTENCE)
// ==========================================
async function autoPostDocumentJournal(
  docType: "sales_invoice" | "purchase_invoice" | "sales_return" | "purchase_return",
  doc: any,
  items: any[],
  validOrgId: string,
  validBranchId: string,
  salesPaymentSplits?: Array<{ method: "cash" | "card" | "credit"; amount: number; treasuryAccountId?: string }>
) {
  if (!supabaseAdmin) return;
  try {
    const [{ data: accountsList }, { data: treasuriesList }] = await Promise.all([
      supabaseAdmin.from("accounts").select("*"),
      supabaseAdmin.from("treasury_accounts").select("*"),
    ]);
    const accounts = accountsList || [];
    const treasuries = treasuriesList || [];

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
      await deleteJournalEntriesByIdsAtomic(supabaseAdmin, existingJEs.map((j: any) => j.id));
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

    // Helper: strictly resolve postable leaf accounts in priority order (N5)
    const findAccByCodeOrder = (codes: string[], fallbackType?: string) => {
      return resolveLeafAccountByPriority(accounts, codes, fallbackType);
    };

    const arAcc = findAccByCodeOrder(["1102001", "1102", "1120"], "assets") || { id: "00000000-0000-0000-0001-000001102001", code: "1102001", name_ar: "العملاء (Customers)" };
    const salesAcc = findAccByCodeOrder(["4101001", "4101", "4100"], "revenue") || { id: "00000000-0000-0000-0001-000004101001", code: "4101001", name_ar: "مبيعات جملة (Wholesale Sales)" };
    const vatOutAcc = findAccByCodeOrder(["2102002", "2103001", "2102", "2103", "2130", "2100"], "liabilities") || { id: "00000000-0000-0000-0001-000002102002", code: "2102002", name_ar: "ضرائب مستحقة (Taxes Payable / VAT Output)" };
    const cogsAcc = findAccByCodeOrder(["5101001", "5101", "5100"], "expense") || { id: "00000000-0000-0000-0001-000005101001", code: "5101001", name_ar: "مشتريات البضاعة (Purchases)" };
    const invAcc = findAccByCodeOrder(["1103001", "1103", "1130"], "assets") || { id: "00000000-0000-0000-0001-000001103001", code: "1103001", name_ar: "مخزون البضائع التامة (Finished Goods Inventory)" };
    const vatInAcc = findAccByCodeOrder(["1105002", "1105", "1140"], "assets") || { id: "00000000-0000-0000-0001-000001105002", code: "1105002", name_ar: "ضريبة القيمة المضافة - مدخلات (VAT Input Tax)" };
    const apAcc = findAccByCodeOrder(["2101001", "2101", "2110"], "liabilities") || { id: "00000000-0000-0000-0001-000002101001", code: "2101001", name_ar: "الموردون (Suppliers)" };
    const treasuryAcc = findAccByCodeOrder(["1101001", "1101002", "1101", "1110", "1115"], "assets") || { id: "00000000-0000-0000-0001-000001101001", code: "1101001", name_ar: "صندوق رئيسي (Main Cash)" };

    if (docType === "sales_invoice") {
      description = `إثبات مبيعات ومخزون فاتورة ${doc.invoice_number} للعميل ${doc.customer_name}`;

      const parsedPay = extractPosPayFromNotes(doc.notes);
      const splits =
        salesPaymentSplits && salesPaymentSplits.length > 0
          ? salesPaymentSplits
          : parsedPay.paymentSplits && parsedPay.paymentSplits.length > 0
            ? parsedPay.paymentSplits
            : resolveSalesPaymentSplits({
              paymentMethod: parsedPay.paymentMethod,
              treasuryAccountId: doc.treasury_account_id || parsedPay.treasuryAccountId,
              status: doc.status,
              grandTotal,
              paidAmount: Number(doc.paid_amount) || 0,
              dueAmount: Number(doc.due_amount) || 0,
              treasuries,
            }).paymentSplits;

      const findTreasuryGlAcc = (treasuryId: string | undefined, kind: "cash" | "card") => {
        const chosen =
          (treasuryId ? treasuries.find((t: any) => t.id === treasuryId) : undefined) ||
          (kind === "cash"
            ? treasuries.find((t: any) => isCashTreasuryType(t) && t.is_default) || treasuries.find(isCashTreasuryType)
            : treasuries.find((t: any) => isBankTreasuryType(t) && t.is_default) || treasuries.find(isBankTreasuryType));
        if (chosen?.gl_account_id) {
          const gl = accounts.find((a: any) => a.id === chosen.gl_account_id);
          if (gl) return { gl, treasuryId: chosen.id as string | undefined };
        }
        if (kind === "card") {
          return {
            gl: findAccByCodeOrder(["1101002", "1101", "1115"], "assets") || treasuryAcc,
            treasuryId: chosen?.id as string | undefined,
          };
        }
        return {
          gl: findAccByCodeOrder(["1101001", "1101", "1110"], "assets") || treasuryAcc,
          treasuryId: chosen?.id as string | undefined,
        };
      };

      if (splits.length > 0) {
        for (const sp of splits) {
          const amt = Number(sp.amount) || 0;
          if (amt <= 0) continue;
          if (sp.method === "cash") {
            const { gl: cashGl, treasuryId: resolvedCashTrId } = findTreasuryGlAcc(sp.treasuryAccountId, "cash");
            const subTag = resolvedCashTrId ? `[SUB:treas_${resolvedCashTrId}] ` : "";
            lines.push({
              account_id: cashGl.id,
              account_code: cashGl.code,
              account_name: cashGl.name_ar,
              debit: amt,
              credit: 0,
              description: `${subTag}تحصيل نقدي فاتورة مبيعات ${doc.invoice_number} - ${doc.customer_name}`,
            });
          } else if (sp.method === "card") {
            const { gl: cardGl, treasuryId: resolvedCardTrId } = findTreasuryGlAcc(sp.treasuryAccountId, "card");
            const subTag = resolvedCardTrId ? `[SUB:treas_${resolvedCardTrId}] ` : "";
            lines.push({
              account_id: cardGl.id,
              account_code: cardGl.code,
              account_name: cardGl.name_ar,
              debit: amt,
              credit: 0,
              description: `${subTag}تحصيل شبكة/بطاقة فاتورة مبيعات ${doc.invoice_number} - ${doc.customer_name}`,
            });
          } else {
            lines.push({
              account_id: arAcc.id,
              account_code: arAcc.code,
              account_name: arAcc.name_ar,
              debit: amt,
              credit: 0,
              description: `استحقاق فاتورة مبيعات ${doc.invoice_number} - ${doc.customer_name}`,
            });
          }
        }
      } else {
        lines.push({
          account_id: arAcc.id,
          account_code: arAcc.code,
          account_name: arAcc.name_ar,
          debit: grandTotal,
          credit: 0,
          description: `استحقاق فاتورة مبيعات ${doc.invoice_number} - ${doc.customer_name}`
        });
      }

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
    const pendingJeId = generateId();

    const lineRows = lines.map((l: any) => ({
      id: generateId(),
      journal_entry_id: pendingJeId,
      account_id: cleanUUID(l.account_id, "00000000-0000-0000-0000-000000000101"),
      account_code: l.account_code,
      account_name: l.account_name,
      debit: roundMoney(l.debit),
      credit: roundMoney(l.credit),
      description: l.description,
    }));
    if (lineRows.length > 0) {
      assertLeafAccountsForJournalLines(lineRows, accounts);
    }

    await insertJournalEntryWithLinesAtomic(
      supabaseAdmin,
      {
        id: pendingJeId,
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
        created_by: doc.created_by || "النظام",
      },
      lineRows,
      docType
    );
  } catch (err) {
    console.error("autoPostDocumentJournal error:", err);
    throw err;
  }
}

async function postVoucherJournal(
  kind: "cash_receipt" | "cash_payment",
  doc: any,
  validOrgId: string,
  validBranchId: string
): Promise<any | null> {
  if (!supabaseAdmin || !doc?.id) return null;

  const [{ data: accountsList }, { data: treasuriesList }] = await Promise.all([
    supabaseAdmin.from("accounts").select("*"),
    supabaseAdmin.from("treasury_accounts").select("*"),
  ]);
  const accounts = accountsList || [];
  const treasuries = treasuriesList || [];

  const chosenTreasury = treasuries.find((t: any) => t.id === doc.treasury_account_id) || treasuries[0];
  if (!chosenTreasury) {
    throw new ArabicBusinessError("لم يتم العثور على الخزينة أو الحساب البنكي المختار.", 400, "TREASURY_NOT_FOUND");
  }
  const isBankTreasury = chosenTreasury.type === "bank" || chosenTreasury.type === "bank_account";
  const treasuryGlCandidate = chosenTreasury.gl_account_id && accounts.find((a: any) => a.id === chosenTreasury.gl_account_id);
  const treasuryGlAcc =
    (treasuryGlCandidate && isLeafAccount(treasuryGlCandidate, accounts) ? treasuryGlCandidate : null) ||
    resolveLeafAccountByPriority(accounts, isBankTreasury ? ["1101002", "1101001"] : ["1101001", "1101002"], "assets") ||
    accounts.find((a: any) => isLeafAccount(a, accounts));

  const treasTag = `[SUB:treas_${chosenTreasury.id}]`;

  const counterId = kind === "cash_receipt" ? doc.credit_account_id : doc.debit_account_id;
  const partyCodeFallback = kind === "cash_receipt" ? ["1102001", "1120"] : ["2101001", "2110"];
  const explicitCounter = counterId ? accounts.find((a: any) => a.id === counterId) : null;
  if (explicitCounter && !isLeafAccount(explicitCounter, accounts)) {
    throw new ArabicBusinessError(
      `لا يمكن الترحيل على الحساب الرئيسي غير التفصيلي "${explicitCounter.code} - ${explicitCounter.name_ar}" لأنه يضم حسابات فرعية.`,
      400,
      "NON_LEAF_ACCOUNT_POSTING"
    );
  }
  const counterAcc =
    explicitCounter ||
    resolveLeafAccountByPriority(accounts, partyCodeFallback, kind === "cash_receipt" ? "assets" : "liabilities") ||
    accounts.find((a: any) => isLeafAccount(a, accounts));

  if (!treasuryGlAcc || !counterAcc) return null;

  const entryNumber = kind === "cash_receipt" ? `JV-RCP-${doc.receipt_number}` : `JV-PAY-${doc.payment_number}`;
  const amount = Number(doc.amount) || 0;

  // Idempotent clean of previous JE with same reference_id or entry_number
  const { data: existingJEs } = await supabaseAdmin
    .from("journal_entries")
    .select("id")
    .or(`reference_id.eq.${doc.id},entry_number.eq.${entryNumber}`);

  if (existingJEs && existingJEs.length > 0) {
    await deleteJournalEntriesByIdsAtomic(supabaseAdmin, existingJEs.map((j: any) => j.id));
  }

  const partySubTag =
    kind === "cash_receipt" && doc.customer_id
      ? `[SUB:cust_${doc.customer_id}] `
      : kind === "cash_payment" && doc.supplier_id
        ? `[SUB:supp_${doc.supplier_id}] `
        : "";

  const desc =
    kind === "cash_receipt"
      ? `قيد سند قبض ${doc.receipt_number} من ${doc.received_from}`
      : `قيد سند صرف ${doc.payment_number} إلى ${doc.paid_to}`;

  const pendingJeId = generateId();
  const lineRows =
    kind === "cash_receipt"
      ? [
        {
          id: generateId(),
          journal_entry_id: pendingJeId,
          account_id: treasuryGlAcc.id,
          account_code: treasuryGlAcc.code,
          account_name: treasuryGlAcc.name_ar,
          debit: amount,
          credit: 0,
          cost_center_id: null,
          description: `${treasTag} سند قبض ${doc.receipt_number} - ${chosenTreasury.name_ar} من ${doc.received_from}`,
        },
        {
          id: generateId(),
          journal_entry_id: pendingJeId,
          account_id: counterAcc.id,
          account_code: counterAcc.code,
          account_name: counterAcc.name_ar,
          debit: 0,
          credit: amount,
          cost_center_id: cleanUUID(doc.cost_center_id, null),
          description: `${partySubTag}سداد وسند قبض ${doc.receipt_number} - ${doc.received_from}`,
        },
      ]
      : [
        {
          id: generateId(),
          journal_entry_id: pendingJeId,
          account_id: counterAcc.id,
          account_code: counterAcc.code,
          account_name: counterAcc.name_ar,
          debit: amount,
          credit: 0,
          cost_center_id: cleanUUID(doc.cost_center_id, null),
          description: `${partySubTag}سند صرف ${doc.payment_number} لصالح ${doc.paid_to}`,
        },
        {
          id: generateId(),
          journal_entry_id: pendingJeId,
          account_id: treasuryGlAcc.id,
          account_code: treasuryGlAcc.code,
          account_name: treasuryGlAcc.name_ar,
          debit: 0,
          credit: amount,
          cost_center_id: null,
          description: `${treasTag} صرف نقدي سند رقم ${doc.payment_number} من ${chosenTreasury.name_ar}`,
        },
      ];

  assertLeafAccountsForJournalLines(lineRows, accounts);
  const { entry: createdJE } = await insertJournalEntryWithLinesAtomic(
    supabaseAdmin,
    {
      id: pendingJeId,
      organization_id: validOrgId,
      branch_id: validBranchId,
      entry_number: entryNumber,
      date: doc.date || new Date().toISOString().split("T")[0],
      reference_type: kind,
      reference_id: doc.id,
      description: desc,
      total_debit: amount,
      total_credit: amount,
      is_balanced: true,
      status: "posted",
      created_by: doc.created_by || "النظام",
    },
    lineRows,
    kind
  );

  return mapJournalEntry(
    createdJE,
    lineRows.map((l) => ({
      id: l.id,
      accountId: l.account_id,
      accountCode: l.account_code,
      accountName: l.account_name,
      debit: l.debit,
      credit: l.credit,
      costCenterId: l.cost_center_id || undefined,
      description: l.description,
    }))
  );
}

// ==========================================
// STEP 7: BUSINESS RULE HELPERS (POLICIES, POS SHIFTS, ALLOCATIONS, KARDEX RUNNING BALANCES)
// ==========================================

function isMissingRelationErr(err: any): boolean {
  const msg = String(err?.message || err || "");
  return msg.includes("schema cache") || msg.includes("does not exist") || err?.code === "PGRST205" || err?.code === "42P01";
}

async function getTenantBusinessPolicies(orgId: string | null): Promise<{ allowNegativeStock: boolean; allowNegativeTreasury: boolean }> {
  const safeOrgId = orgId || getTenantOrgIdFallback();
  if (!supabaseAdmin || !safeOrgId) return { allowNegativeStock: false, allowNegativeTreasury: false };
  let allowNegativeStock = false;
  let allowNegativeTreasury = false;
  try {
    const { data: org } = await supabaseAdmin.from("organizations").select("*").eq("id", safeOrgId).maybeSingle();
    if (org) {
      if (org.allow_negative_stock !== undefined) allowNegativeStock = Boolean(org.allow_negative_stock);
      if (org.allow_negative_treasury !== undefined) allowNegativeTreasury = Boolean(org.allow_negative_treasury);
    }
    const { data: policyAudits } = await supabaseAdmin
      .from("audit_logs")
      .select("details,created_at")
      .eq("entity_type", "tenant_business_policies")
      .eq("entity_id", safeOrgId)
      .order("created_at", { ascending: false })
      .limit(1);
    if (policyAudits && policyAudits[0]?.details) {
      const parsed = JSON.parse(policyAudits[0].details);
      if (parsed.allowNegativeStock !== undefined) allowNegativeStock = Boolean(parsed.allowNegativeStock);
      if (parsed.allowNegativeTreasury !== undefined) allowNegativeTreasury = Boolean(parsed.allowNegativeTreasury);
    }
  } catch {
    // defaults false
  }
  return { allowNegativeStock, allowNegativeTreasury };
}

async function saveTenantBusinessPolicies(
  orgId: string | null,
  policies: { allowNegativeStock?: boolean; allowNegativeTreasury?: boolean },
  userName?: string
) {
  const safeOrgId = orgId || getTenantOrgIdFallback();
  if (!supabaseAdmin || !safeOrgId) return;
  const current = await getTenantBusinessPolicies(safeOrgId);
  const next = {
    allowNegativeStock: policies.allowNegativeStock !== undefined ? Boolean(policies.allowNegativeStock) : current.allowNegativeStock,
    allowNegativeTreasury: policies.allowNegativeTreasury !== undefined ? Boolean(policies.allowNegativeTreasury) : current.allowNegativeTreasury,
  };
  try {
    await supabaseAdmin.from("organizations").update({
      allow_negative_stock: next.allowNegativeStock,
      allow_negative_treasury: next.allowNegativeTreasury,
    } as any).eq("id", safeOrgId);
  } catch {
    // Older Postgres schema falls back cleanly to audit_logs policy record
  }
  await supabaseAdmin.from("audit_logs").insert([{
    id: generateId(),
    organization_id: safeOrgId,
    user_name: userName || "النظام",
    action: "save_policy",
    entity_type: "tenant_business_policies",
    entity_id: safeOrgId,
    details: JSON.stringify(next),
    created_at: new Date().toISOString(),
  }]);
}

async function listPosShifts(orgId: string): Promise<any[]> {
  if (!supabaseAdmin) return [];
  try {
    const res = await supabaseAdmin.from("pos_shifts").select("*").eq("organization_id", orgId).order("opened_at", { ascending: false });
    if (!res.error && Array.isArray(res.data)) {
      return res.data;
    }
    if (res.error && !isMissingRelationErr(res.error)) throw res.error;
  } catch (e: any) {
    if (!isMissingRelationErr(e)) throw e;
  }
  // Fallback storage via audit_logs for legacy tenant DBs without pos_shifts table
  const { data: logs } = await supabaseAdmin
    .from("audit_logs")
    .select("*")
    .eq("entity_type", "pos_shift_record")
    .order("created_at", { ascending: false });
  const latestById = new Map<string, any>();
  for (const row of logs || []) {
    try {
      const parsed = JSON.parse(row.details || "{}");
      const sid = parsed.id || row.entity_id;
      if (sid && !latestById.has(sid) && (!parsed.organization_id || parsed.organization_id === orgId)) {
        latestById.set(sid, parsed);
      }
    } catch { }
  }
  return Array.from(latestById.values());
}

function getFiscalYearOpeningDate(fiscalYearStart?: string, refDate?: string): string {
  const year = (refDate || new Date().toISOString().split("T")[0]).slice(0, 4);
  const mmdd = fiscalYearStart && /^\d{2}-\d{2}$/.test(fiscalYearStart) ? fiscalYearStart : "01-01";
  return `${year}-${mmdd}`;
}

async function recalculateProductStockMovementRunningBalances(productId: string, warehouseId?: string | null) {
  if (!supabaseAdmin || !productId) return;
  let query = supabaseAdmin.from("stock_movements").select("*").eq("product_id", productId);
  if (warehouseId) query = query.eq("warehouse_id", warehouseId);
  const { data: movs } = await query;
  if (!movs || movs.length === 0) return;

  // Group by warehouse_id so each warehouse maintains exact running balance
  const byWh = new Map<string, any[]>();
  for (const m of movs) {
    const k = m.warehouse_id || "default";
    const list = byWh.get(k) || [];
    list.push(m);
    byWh.set(k, list);
  }

  for (const [, list] of byWh.entries()) {
    list.sort((a, b) => {
      const da = String(a.date || "");
      const db = String(b.date || "");
      if (da !== db) return da.localeCompare(db);
      if (a.movement_type === "opening_balance" && b.movement_type !== "opening_balance") return -1;
      if (b.movement_type === "opening_balance" && a.movement_type !== "opening_balance") return 1;
      return String(a.created_at || "").localeCompare(String(b.created_at || ""));
    });

    let running = 0;
    for (const m of list) {
      running = Math.round((running + (Number(m.quantity) || 0)) * 10000) / 10000;
      if (Math.abs((Number(m.balance_quantity) || 0) - running) > 0.0001) {
        await supabaseAdmin
          .from("stock_movements")
          .update({ balance_quantity: running })
          .eq("id", m.id);
      }
    }
  }
}

export interface InvoiceAllocationEntry {
  invoiceId: string;
  amount: number;
}

function extractAllocationsFromNotes(notes?: string | null): InvoiceAllocationEntry[] {
  if (!notes) return [];
  const m = /\[ALLOC:(\[[^\]]*\])\]/.exec(notes);
  if (!m) return [];
  try {
    const parsed = JSON.parse(m[1]);
    return Array.isArray(parsed)
      ? parsed.filter((x: any) => x?.invoiceId && Number(x.amount) > 0).map((x: any) => ({ invoiceId: String(x.invoiceId), amount: Number(x.amount) }))
      : [];
  } catch {
    return [];
  }
}

function encodeAllocationsInNotes(rawNotes: string | null | undefined, allocations?: InvoiceAllocationEntry[]): string | null {
  const clean = String(rawNotes || "").replace(/\[ALLOC:\[[^\]]*\]\]/g, "").trim();
  const valid = (allocations || []).filter((a) => a?.invoiceId && Number(a.amount) > 0);
  if (valid.length === 0) return clean || null;
  return `${clean} [ALLOC:${JSON.stringify(valid)}]`.trim();
}

async function applyInvoiceAllocations(
  kind: "sales" | "purchase",
  allocations: InvoiceAllocationEntry[],
  sign: 1 | -1
) {
  if (!supabaseAdmin || !allocations || allocations.length === 0) return;
  const table = kind === "sales" ? "sales_invoices" : "purchase_invoices";
  for (const alloc of allocations) {
    if (!alloc.invoiceId || !alloc.amount) continue;
    const { data: inv } = await supabaseAdmin
      .from(table)
      .select("id, grand_total, paid_amount, due_amount, status")
      .eq("id", alloc.invoiceId)
      .maybeSingle();
    if (!inv) continue;

    const grand = roundMoney(inv.grand_total);
    const prevPaid = roundMoney(inv.paid_amount);
    const nextPaid = Math.min(grand, Math.max(0, addMoney(prevPaid, sign * roundMoney(alloc.amount))));
    const nextDue = Math.max(0, subMoney(grand, nextPaid));
    const nextStatus = nextDue <= 0.01 ? "paid" : nextPaid > 0.01 ? "partially_paid" : "unpaid";

    const { error: updErr } = await supabaseAdmin
      .from(table)
      .update({
        paid_amount: nextPaid,
        due_amount: nextDue,
        status: nextStatus,
      })
      .eq("id", inv.id);
    if (updErr) throw updErr;
  }
}

async function resolveInventoryGlAccount(accounts: any[]) {
  return (
    resolveLeafAccountByPriority(accounts, ["1103001", "1130"], "assets") ||
    accounts.find((a: any) => a.type === "assets" && String(a.name_ar || "").includes("مخزون") && isLeafAccount(a, accounts))
  );
}

async function ensureOrFindInventoryCounterAccount(
  accounts: any[],
  kind: "opening_equity" | "inv_gain" | "inv_loss",
  orgId: string
) {
  if (!supabaseAdmin) return null;
  if (kind === "opening_equity") {
    return resolveOpeningEquityAccount(accounts);
  }

  if (kind === "inv_gain") {
    const existingGain =
      resolveLeafAccountByPriority(accounts, ["4201002", "4201001"]) ||
      accounts.find(
        (a: any) =>
          a.type === "revenue" &&
          String(a.name_ar || "").includes("مخزون") &&
          a.code !== "5101001" &&
          isLeafAccount(a, accounts)
      ) ||
      accounts.find((a: any) => a.type === "revenue" && String(a.code || "").startsWith("42") && isLeafAccount(a, accounts));
    if (existingGain) return existingGain;

    const revParent =
      accounts.find((a: any) => a.code === "4201" || a.code === "4200" || a.code === "42") ||
      accounts.find((a: any) => a.code === "4000" || a.code === "4");
    const { data: createdGain } = await supabaseAdmin
      .from("accounts")
      .insert([{
        id: generateId(),
        organization_id: orgId,
        code: "4201002",
        name_ar: "أرباح وفروق جرد المخزون",
        name_en: "Inventory Adjustment Gains",
        type: "revenue",
        parent_id: revParent?.id || null,
        level: 4,
        balance: 0,
        is_active: true,
      }])
      .select()
      .single();
    if (createdGain) {
      accounts.push(createdGain);
      return createdGain;
    }
    return accounts.find((a: any) => a.type === "revenue" && isLeafAccount(a, accounts)) || null;
  }

  // kind === "inv_loss" — NEVER COGS 5101001
  const existingLoss =
    resolveLeafAccountByPriority(accounts, ["5203001"]) ||
    accounts.find(
      (a: any) =>
        a.type === "expense" &&
        !String(a.code || "").startsWith("5101") &&
        isLeafAccount(a, accounts) &&
        (String(a.name_ar || "").includes("عجز") || String(a.name_ar || "").includes("تلف") || String(a.name_ar || "").includes("خسائر مخزون"))
    );
  if (existingLoss) return existingLoss;

  const expParent =
    accounts.find((a: any) => a.code === "5203" || a.code === "5200" || a.code === "52") ||
    accounts.find((a: any) => a.code === "5000" || a.code === "5");
  const { data: createdLoss } = await supabaseAdmin
    .from("accounts")
    .insert([{
      id: generateId(),
      organization_id: orgId,
      code: "5203001",
      name_ar: "خسائر وعجز وتلف المخزون",
      name_en: "Inventory Shrinkage & Adjustment Losses",
      type: "expense",
      parent_id: expParent?.id || null,
      level: 4,
      balance: 0,
      is_active: true,
    }])
    .select()
    .single();
  if (createdLoss) {
    accounts.push(createdLoss);
    return createdLoss;
  }
  return accounts.find((a: any) => a.type === "expense" && !String(a.code || "").startsWith("5101") && isLeafAccount(a, accounts)) || null;
}

async function postInventoryJournal(params: {
  kind: "opening_balance" | "adjustment";
  referenceId: string;
  referenceNumber: string;
  date: string;
  productId: string;
  productName: string;
  sku: string;
  quantityDelta: number;
  unitCost: number;
  organizationId: string;
  branchId: string;
  createdBy?: string | null;
  notes?: string | null;
}): Promise<any | null> {
  if (!supabaseAdmin) return null;
  const totalAmount = Math.round(Math.abs(params.quantityDelta) * Math.abs(params.unitCost) * 100) / 100;
  if (totalAmount <= 0) return null;

  const { data: accountsList } = await supabaseAdmin.from("accounts").select("*");
  const accounts = accountsList || [];
  const invAcc = await resolveInventoryGlAccount(accounts);
  if (!invAcc) return null;

  const isAddition = params.kind === "opening_balance" || params.quantityDelta > 0;
  const counterKind =
    params.kind === "opening_balance" ? "opening_equity" : isAddition ? "inv_gain" : "inv_loss";
  const counterAcc = await ensureOrFindInventoryCounterAccount(accounts, counterKind, params.organizationId);
  if (!counterAcc) return null;

  // Idempotency check per referenceType + referenceId
  const { data: existingJE } = await supabaseAdmin
    .from("journal_entries")
    .select("id")
    .eq("reference_type", params.kind)
    .eq("reference_id", params.referenceId)
    .maybeSingle();
  if (existingJE?.id) return null;

  const prefix = params.kind === "opening_balance" ? "JV-OB" : "JV-ADJ";
  const entryNumber = `${prefix}-${params.sku || "PRD"}-${Date.now().toString().slice(-4)}`;
  const description =
    params.kind === "opening_balance"
      ? `قيد إثبات رصيد مخزون أول المدة للصنف ${params.productName} (${params.sku})`
      : `تسوية جردية (${isAddition ? "زيادة" : "عجز"}) للصنف ${params.productName}: ${params.notes || ""}`.trim();

  const itemTag = `[ITEM:${params.productId}]`;
  const pendingJeId = generateId();
  const lineRows = isAddition
    ? [
      {
        id: generateId(),
        journal_entry_id: pendingJeId,
        account_id: invAcc.id,
        account_code: invAcc.code,
        account_name: invAcc.name_ar,
        debit: totalAmount,
        credit: 0,
        cost_center_id: null,
        description: `${itemTag} ${params.kind === "opening_balance" ? "إثبات مخزون أول المدة" : "زيادة جردية للمخزون"} - ${params.productName} (${params.sku})`,
      },
      {
        id: generateId(),
        journal_entry_id: pendingJeId,
        account_id: counterAcc.id,
        account_code: counterAcc.code,
        account_name: counterAcc.name_ar,
        debit: 0,
        credit: totalAmount,
        cost_center_id: null,
        description: `${itemTag} ${params.kind === "opening_balance" ? "مقابل أرصدة افتتاحية للمخزون" : "أرباح وفروق جرد المخزون"} (${params.sku})`,
      },
    ]
    : [
      {
        id: generateId(),
        journal_entry_id: pendingJeId,
        account_id: counterAcc.id,
        account_code: counterAcc.code,
        account_name: counterAcc.name_ar,
        debit: totalAmount,
        credit: 0,
        cost_center_id: null,
        description: `${itemTag} خسائر وعجز جردي للمخزون - ${params.productName} (${params.sku})`,
      },
      {
        id: generateId(),
        journal_entry_id: pendingJeId,
        account_id: invAcc.id,
        account_code: invAcc.code,
        account_name: invAcc.name_ar,
        debit: 0,
        credit: totalAmount,
        cost_center_id: null,
        description: `${itemTag} تخفيض أصل المخزون بالتسوية (${params.sku})`,
      },
    ];

  assertLeafAccountsForJournalLines(lineRows, accounts);

  const { entry: createdJE } = await insertJournalEntryWithLinesAtomic(
    supabaseAdmin,
    {
      id: pendingJeId,
      organization_id: params.organizationId,
      branch_id: params.branchId,
      entry_number: entryNumber,
      date: params.date || new Date().toISOString().split("T")[0],
      reference_type: params.kind,
      reference_id: params.referenceId,
      description,
      total_debit: totalAmount,
      total_credit: totalAmount,
      is_balanced: true,
      status: "posted",
      created_by: params.createdBy || "النظام",
    },
    lineRows,
    params.kind
  );

  return mapJournalEntry(
    createdJE,
    lineRows.map((l) => ({
      id: l.id,
      accountId: l.account_id,
      accountCode: l.account_code,
      accountName: l.account_name,
      debit: l.debit,
      credit: l.credit,
      costCenterId: l.cost_center_id || undefined,
      description: l.description,
    }))
  );
}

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
    allowNegativeStock: Boolean(o.allow_negative_stock),
    allowNegativeTreasury: Boolean(o.allow_negative_treasury),
    address: o.address || undefined,
    logoUrl: o.logo_url || undefined,
    planTier: o.plan_tier || "enterprise",
    postingEngine: o.posting_engine === "rpc" ? "rpc" : "legacy",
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

  const resolvedOpening = c.opening_balance !== undefined && c.opening_balance !== null
    ? Number(c.opening_balance) || 0
    : 0;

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
    openingBalance: Number(s.opening_balance) || 0,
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

function mapCashReceipt(r: any, explicitAllocations?: InvoiceAllocationEntry[]) {
  if (!r) return null;
  const allocs = explicitAllocations !== undefined ? explicitAllocations : extractLegacyAllocTagFromNotes(r.notes);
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
    notes: stripAllocTagFromNotes(r.notes) || "",
    invoiceAllocations: allocs,
    createdBy: r.created_by || "",
    createdAt: r.created_at,
  };
}

function mapCashPayment(p: any, explicitAllocations?: InvoiceAllocationEntry[]) {
  if (!p) return null;
  const allocs = explicitAllocations !== undefined ? explicitAllocations : extractLegacyAllocTagFromNotes(p.notes);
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
    notes: stripAllocTagFromNotes(p.notes) || "",
    invoiceAllocations: allocs,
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

  const parsedPosPay = extractPosPayFromNotes(rawNotes);
  const shiftMatch = /\[SHIFT:([^\]]+)\]/.exec(rawNotes);
  const displayNotes = rawNotes
    .replace(/\[TYPE:[^\]]+\]/g, "")
    .replace(/\[DISC:[^\]]+\]/g, "")
    .replace(/\[POSPAY:\{[^\]]*\}\]/g, "")
    .replace(/\[SHIFT:[^\]]+\]/g, "")
    .trim();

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
    paymentMethod: parsedPosPay.paymentMethod,
    treasuryAccountId: inv.treasury_account_id || parsedPosPay.treasuryAccountId,
    paymentSplits: parsedPosPay.paymentSplits,
    items: items,
    subtotal: Number(inv.subtotal) || 0,
    discountType,
    discountValue,
    discountTotal: Number(inv.discount_total) || 0,
    taxTotal: Number(inv.tax_total) || 0,
    grandTotal: Number(inv.grand_total) || 0,
    paidAmount: Number(inv.paid_amount) || 0,
    returnedAmount: Number(inv.returned_amount) || 0,
    dueAmount: Number(inv.due_amount) || 0,
    posShiftId: inv.pos_shift_id || (shiftMatch ? shiftMatch[1] : undefined),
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
    returnedAmount: Number(inv.returned_amount) || 0,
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
    organizationId: log.organization_id || getTenantOrgIdFallback(),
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
    organizationId: closing.organization_id || getTenantOrgIdFallback(),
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
    organizationId: fa.organization_id || fa.organizationId || getTenantOrgIdFallback(),
    branchId: fa.branch_id || fa.branchId || getTenantBranchIdFallback() || "",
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
    organizationId: ds.organization_id || ds.organizationId || getTenantOrgIdFallback(),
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
        { id: generateId(), organization_id: orgId, code: "CAT-GEN", name_ar: "عام / منتجات رئيسية", name_en: "General Products" },
      ]);
    }

    const { count: unitCount } = await supabase.from("product_units").select("*", { count: "exact", head: true });
    if (!unitCount || unitCount === 0) {
      await supabase.from("product_units").insert([
        { id: generateId(), organization_id: orgId, code: "UNIT-PCS", name_ar: "قطعة", name_en: "Piece", symbol: "قطعة" },
        { id: generateId(), organization_id: orgId, code: "UNIT-BOX", name_ar: "كرتونة", name_en: "Box", symbol: "كرتونة" },
      ]);
    }

    const { count: custCount } = await supabase.from("customers").select("*", { count: "exact", head: true });
    if (!custCount || custCount === 0) {
      await supabase.from("customers").insert([{
        id: generateId(),
        organization_id: orgId,
        code: "CUST-POS",
        name_ar: "عميل نقدي نقاط البيع",
        name_en: "Walk-in POS Customer",
        mobile: "",
        city: "القاهرة",
        tax_number: "",
        credit_limit: 0,
        payment_terms_days: 0,
        current_balance: 0,
        status: "active",
      }]);
    }

    const { count: accCount } = await supabase.from("accounts").select("*", { count: "exact", head: true });
    if (!accCount || accCount === 0) {
      const formattedAccounts = buildInitialAccountsForOrg(orgId).map((a) => ({
        id: a.id,
        organization_id: a.organizationId,
        code: a.code,
        name_ar: a.nameAr,
        name_en: a.nameEn,
        type: a.type,
        parent_id: a.parentId || null,
        level: a.level,
        nature: a.nature,
        balance: 0,
        currency: company?.currency || a.currency || "EGP",
        is_active: a.isActive !== false,
        is_system: a.isSystem !== false,
      }));
      await supabase.from("accounts").upsert(formattedAccounts, { onConflict: "id" });
    }

    const { count: trCount } = await supabase.from("treasury_accounts").select("*", { count: "exact", head: true });
    if (!trCount || trCount === 0) {
      const formattedTreasuries = buildInitialTreasuryAccountsForOrg(orgId, branchId).map((t) => ({
        id: generateId(),
        organization_id: t.organizationId,
        branch_id: t.branchId,
        gl_account_id: t.glAccountId,
        code: t.code,
        name_ar: t.nameAr,
        name_en: t.nameEn,
        type: t.type,
        currency: company?.currency || t.currency || "EGP",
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
    console.warn("Tenant baseline ensure notice:", err);
  }
}

// ==========================================
// GET: FULL HYDRATION (ACROSS ALL MODULES)
// ==========================================
export async function GET(request: Request) {
  try {
    return await runWithTenantContext(request, async (tenantStore) => {
      await ensureBaselineEntities(supabaseAdmin, tenantStore);

      const reqUrl = new URL(request.url, "http://localhost:3000");
      const moduleParam = (reqUrl.searchParams.get("module") || "").trim();
      if (moduleParam) {
        const result = await queryERPModule(supabaseAdmin, moduleParam, parseModuleQueryParams(reqUrl));
        return noCacheResponse({ success: true, ...result });
      }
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
        supabaseAdmin.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(300),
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
          } catch (_) { }
        }
      } catch (_) { }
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

      // Fetch voucher allocations from normalized table (with fallback to legacy notes)
      const [rcpAllocsMap, payAllocsMap] = await Promise.all([
        fetchVoucherAllocationsMap(supabaseAdmin, "cash_receipt", cashReceiptsRes.data || []),
        fetchVoucherAllocationsMap(supabaseAdmin, "cash_payment", cashPaymentsRes.data || []),
      ]);

      // Map Cash Receipts
      const cashReceipts = (cashReceiptsRes.data || [])
        .map((r: any) => mapCashReceipt(r, rcpAllocsMap[r.id] || []))
        .filter(Boolean);

      // Map Cash Payments
      const cashPayments = (cashPaymentsRes.data || [])
        .map((p: any) => mapCashPayment(p, payAllocsMap[p.id] || []))
        .filter(Boolean);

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

      // Map Audit Logs (exclude internal JSON storage helper records)
      const internalAuditTypes = new Set([
        "fixed_asset_record",
        "depreciation_settings_record",
        "user_permissions_matrix",
      ]);
      const auditLogs = (auditLogsRes.data || [])
        .filter((l: any) => l && !internalAuditTypes.has(String(l.entity_type || "")))
        .map(mapAuditLog)
        .filter(Boolean);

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
      } catch (_) { }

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
              } catch (_) { }
            }
          }
        } catch (_) { }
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
      } catch (_) { }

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
            } catch (_) { }
          }
        }
      } catch (_) { }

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
      } catch (_) { }

      const ledgerBalances = computeAllBalancesFromLedger({
        accounts: accountsRes.data || [],
        journalEntries: journalEntriesRes.data || [],
        journalLines: journalLinesRes.data || [],
        customers: customersRes.data || [],
        suppliers: suppliersRes.data || [],
        treasuryAccounts: treasuryRes.data || [],
        salesInvoices: salesInvoicesRes.data || [],
        salesReturns: salesReturnsRes.data || [],
        purchaseInvoices: purchaseInvoicesRes.data || [],
        purchaseReturns: purchaseReturnsRes.data || [],
        cashReceipts: cashReceiptsRes.data || [],
        cashPayments: cashPaymentsRes.data || [],
        checks: checksRes.data || [],
      });

      const resolvedAccounts = accounts.map((a: any) => ({
        ...a,
        balance: ledgerBalances.accountTotals[a.id]?.balance ?? a.balance,
      }));
      const resolvedCustomers = customers.map((c: any) => ({
        ...c,
        currentBalance: ledgerBalances.customerBalances[c.id] ?? c.currentBalance,
      }));
      const resolvedSuppliers = suppliers.map((s: any) => ({
        ...s,
        currentBalance: ledgerBalances.supplierBalances[s.id] ?? s.currentBalance,
      }));
      const resolvedTreasuryAccounts = treasuryAccounts.map((t: any) => ({
        ...t,
        balance: ledgerBalances.treasuryBalances[t.id] ?? t.balance,
      }));

      const [businessPolicies, posShifts, stockAdjustmentsData] = await Promise.all([
        getTenantBusinessPolicies(organization?.id || tenantStore.defaults.organizationId),
        listPosShifts(organization?.id || tenantStore.defaults.organizationId),
        (async () => {
          try {
            const { data: adjRows, error: adjErr } = await supabaseAdmin
              .from("stock_adjustments")
              .select("*")
              .order("date", { ascending: false })
              .order("created_at", { ascending: false });
            if (adjErr || !adjRows) return [];
            const ids = adjRows.map((a: any) => a.id);
            const itemsRes = ids.length > 0
              ? await supabaseAdmin.from("stock_adjustment_items").select("*").in("stock_adjustment_id", ids)
              : { data: [] };
            const byAdj = new Map<string, any[]>();
            for (const it of itemsRes.data || []) {
              const arr = byAdj.get(it.stock_adjustment_id) || [];
              arr.push({
                id: it.id,
                productId: it.product_id,
                productName: it.product_name,
                sku: it.sku || "",
                systemQuantity: Number(it.system_quantity) || 0,
                countedQuantity: Number(it.counted_quantity) || 0,
                differenceQuantity: Number(it.difference_quantity) || 0,
                unitCost: Number(it.unit_cost) || 0,
                totalCost: Number(it.total_cost) || 0,
              });
              byAdj.set(it.stock_adjustment_id, arr);
            }
            return adjRows.map((a: any) => ({
              id: a.id,
              organizationId: a.organization_id,
              branchId: a.branch_id || undefined,
              adjustmentNumber: a.adjustment_number,
              date: a.date,
              warehouseId: a.warehouse_id,
              reason: a.reason,
              status: a.status || "posted",
              notes: a.notes || "",
              items: byAdj.get(a.id) || [],
              createdBy: a.created_by || "",
              createdAt: a.created_at,
            }));
          } catch {
            return [];
          }
        })(),
      ]);
      const organizationWithPolicies = organization
        ? {
          ...organization,
          allowNegativeStock: businessPolicies.allowNegativeStock,
          allowNegativeTreasury: businessPolicies.allowNegativeTreasury,
        }
        : organization;

      return noCacheResponse({
        success: true,
        data: {
          organization: organizationWithPolicies,
          posShifts,
          branches,
          users,
          userPermissions: localUserPermissions,
          products,
          categories,
          customerCategories,
          units,
          customers: resolvedCustomers,
          suppliers: resolvedSuppliers,
          salesInvoices,
          salesReturns,
          purchaseInvoices,
          purchaseReturns,
          warehouses,
          costCenters,
          accounts: resolvedAccounts,
          treasuryAccounts: resolvedTreasuryAccounts,
          cashReceipts,
          cashPayments,
          checks,
          journalEntries,
          stockMovements,
          auditLogs,
          fixedAssets,
          depreciationSettings,
          stockAdjustments: stockAdjustmentsData,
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
function isLegacyRandomNumber(numStr: string | null | undefined, prefix: string): boolean {
  if (!numStr || !String(numStr).trim()) return true;
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped}-\\d{6}$`).test(String(numStr).trim());
}

async function getNextSequentialNumber(
  prefix: DocumentPrefix,
  _tableName:
    | "sales_invoices"
    | "purchase_invoices"
    | "sales_returns"
    | "purchase_returns"
    | "cash_receipts"
    | "cash_payments"
    | "check_records"
    | "stock_movements"
    | "journal_entries"
    | "stock_adjustments",
  _numberColumn: string,
  orgId?: string | null,
  dateStr?: string | null,
  requestedNumber?: string | null
): Promise<string> {
  const effectiveOrgId = remapLegacyUuidForActiveTenant(orgId || null) || getActiveTenantDefaults().organizationId;
  const resolved = await resolveSequentialDocumentNumberAtomic(supabaseAdmin, {
    organizationId: effectiveOrgId,
    prefix,
    dateStr,
    requestedNumber,
  });
  return resolved.documentNumber;
}

// ==========================================
// POST: ATOMIC DB MUTATIONS (STANDARDIZED & PERSISTED)
// ==========================================
export async function POST(request: Request) {
  let currentAction: string | undefined;
  try {
    return await runWithTenantContext(request, async (tenantStore) => {
      if (!tenantStore.defaults.branchId || !tenantStore.defaults.warehouseId || !tenantStore.defaults.treasuryId) {
        await ensureBaselineEntities(supabaseAdmin, tenantStore);
      }
      const activeTenantOrgId = tenantStore.defaults.organizationId;
      const body = await request.json();
      const { action, payload } = body;
      currentAction = action;
      if (payload && typeof payload === "object" && !payload.organizationId) {
        payload.organizationId = activeTenantOrgId;
      }

      // Refuse posting documents on tenants behind v00011 with an explicit Arabic message (no 500s)
      const POSTING_GATED_ACTIONS = new Set([
        "create_sales_invoice",
        "post_pos_sale",
        "create_sales_return",
        "create_purchase_invoice",
        "create_purchase_return",
        "create_cash_receipt",
        "update_cash_receipt",
        "create_cash_payment",
        "update_cash_payment",
        "create_journal_entry",
        "update_journal_entry",
        "create_stock_movement",
        "create_stock_adjustment",
        "open_pos_shift",
        "close_pos_shift",
        "create_check",
        "update_check_status",
      ]);
      const tenantSchemaNum = Number(String(tenantStore.context.databaseRegistry.schemaVersion || "0").replace(/\D/g, "")) || 0;
      if (POSTING_GATED_ACTIONS.has(String(action)) && tenantSchemaNum < 11) {
        throw new ArabicBusinessError(
          `قاعدة بيانات الشركة على الإصدار v${tenantStore.context.databaseRegistry.schemaVersion || "00010"} وتحتاج إلى الترقية للإصدار v00011 قبل ترحيل المستندات. يرجى تشغيل ترقية قاعدة البيانات من لوحة الإدارة المركزية.`,
          409,
          "TENANT_MIGRATION_REQUIRED"
        );
      }

      // Ensure current logged-in Control Plane user exists in tenant `users` table (cached, idempotent)
      await ensureUserInTenantUsersTable({
        client: tenantStore.client,
        companyId: tenantStore.context.company.id,
        organizationId: activeTenantOrgId,
        defaultBranchId: tenantStore.defaults.branchId,
        user: tenantStore.context.user,
        membershipRoleCode: tenantStore.context.membership.roleCode,
      });

      const recordAuditLog = async (params: {
        entityType: string;
        entityId: string;
        action: "create" | "update" | "delete" | "post" | "cancel";
        summary: string;
        before?: any;
        after?: any;
        organizationId?: string | null;
      }) => {
        if (!supabaseAdmin) return;
        const validUserId = await resolveValidTenantUserId(supabaseAdmin, tenantStore.context.user.id);
        const timestamp = new Date().toISOString();
        const detailsPayload = JSON.stringify({
          summary: params.summary,
          tenantId: tenantStore.context.company.id,
          entityType: params.entityType,
          entityId: params.entityId,
          action: params.action,
          before: params.before ?? null,
          after: params.after ?? null,
          timestamp,
        });
        const row = sanitizeRowForTable("audit_logs", {
          id: generateId(),
          organization_id: params.organizationId || activeTenantOrgId,
          user_id: validUserId,
          user_name: tenantStore.context.user.fullName || tenantStore.context.user.email || "المستخدم",
          action: params.action,
          entity_type: params.entityType,
          entity_id: params.entityId,
          details: detailsPayload,
          created_at: timestamp,
        });
        const { error: audErr } = await supabaseAdmin.from("audit_logs").insert([row]);
        if (audErr) throw audErr;
      };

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

      if ((action === "create_sales_invoice" || action === "post_pos_sale") && plan?.maxMonthlyInvoices > 0) {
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

      // Per-tenant atomic RPC engine dispatch (migration 00013+ / schema_per_tenant)
      if (
        supportsRpcAction(String(action)) &&
        tenantStore.context.databaseRegistry.connectionMode === "schema_per_tenant" &&
        tenantStore.context.databaseRegistry.schemaName
      ) {
        let tenantPostingEngine: "legacy" | "rpc" = "legacy";
        try {
          const { data: orgEngineRow } = await supabaseAdmin
            .from("organizations")
            .select("posting_engine")
            .eq("id", activeTenantOrgId)
            .maybeSingle();
          if (orgEngineRow?.posting_engine === "rpc") {
            tenantPostingEngine = "rpc";
          }
        } catch {
          // Pre-00013 tenant schema without posting_engine column falls back to legacy
        }

        if (tenantPostingEngine === "rpc") {
          const actorUserId = await resolveValidTenantUserId(supabaseAdmin, tenantStore.context.user.id);
          const rpcResult = await executeAtomicRpcAction(String(action), payload, {
            schemaName: tenantStore.context.databaseRegistry.schemaName,
            organizationId: activeTenantOrgId,
            actorUserId,
            actorName: tenantStore.context.user.fullName || tenantStore.context.user.email || "النظام",
            tenantSchemaVersion: tenantStore.context.databaseRegistry.schemaVersion,
          });
          return noCacheResponse(rpcResult);
        }
      }

      switch (action) {
        // ==========================================
        // ORGANIZATION SETTINGS (UPDATE)
        // ==========================================
        case "update_organization": {
          const { id, nameAr, nameEn, taxNumber, commercialRegister, country, currency, defaultVatRate, allowNegativeStock, allowNegativeTreasury, address, logoUrl, postingEngine } = payload;
          const validId = cleanUUID(id, getTenantOrgIdFallback());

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
          if (postingEngine === "legacy" || postingEngine === "rpc") {
            if (postingEngine === "rpc" && tenantSchemaNum < 13) {
              throw new ArabicBusinessError(
                `لا يمكن تفعيل محرك الترحيل الذري (rpc) قبل ترقية قاعدة بيانات الشركة إلى الإصدار v00013.`,
                409,
                "TENANT_MIGRATION_REQUIRED"
              );
            }
            updateRow.posting_engine = postingEngine;
          }

          const { data: org, error: orgErr } = await supabaseAdmin
            .from("organizations")
            .update(updateRow)
            .eq("id", validId)
            .select()
            .single();

          if (orgErr) throw orgErr;
          if (allowNegativeStock !== undefined || allowNegativeTreasury !== undefined) {
            await saveTenantBusinessPolicies(
              validId,
              { allowNegativeStock, allowNegativeTreasury },
              tenantStore.context.user.fullName || "Admin"
            );
          }
          const policies = await getTenantBusinessPolicies(validId);
          return noCacheResponse({
            success: true,
            data: {
              ...mapOrganization(org),
              allowNegativeStock: policies.allowNegativeStock,
              allowNegativeTreasury: policies.allowNegativeTreasury,
            },
          });
        }

        // ==========================================
        // POS SHIFTS (OPEN / CLOSE)
        // ==========================================
        case "open_pos_shift": {
          const { organizationId, branchId, treasuryAccountId, openingBalance, notes } = payload || {};
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback()) || activeTenantOrgId;
          const validBranchId = cleanUUID(branchId, getTenantBranchIdFallback());
          const validTreasuryId = cleanUUID(treasuryAccountId, getTenantTreasuryIdFallback());
          const existingShifts = await listPosShifts(validOrgId);
          const openExisting = existingShifts.find((s: any) => s.status === "open");
          if (openExisting) {
            return noCacheResponse({ success: true, data: openExisting });
          }

          const shiftRow: any = {
            id: generateId(),
            organization_id: validOrgId,
            branch_id: validBranchId,
            treasury_account_id: validTreasuryId,
            user_id: await resolveValidTenantUserId(supabaseAdmin, tenantStore.context.user.id),
            user_name: tenantStore.context.user.fullName || tenantStore.context.user.email || "الكاشير",
            opening_balance: Number(openingBalance) || 0,
            closing_balance: null,
            status: "open",
            notes: notes || null,
            opened_at: new Date().toISOString(),
            closed_at: null,
          };

          let savedShift = shiftRow;
          let insertedDirect = false;
          try {
            const res = await supabaseAdmin.from("pos_shifts").insert([shiftRow]).select().single();
            if (!res.error && res.data) {
              savedShift = res.data;
              insertedDirect = true;
            } else if (res.error && !isMissingRelationErr(res.error)) {
              throw res.error;
            }
          } catch (e: any) {
            if (!isMissingRelationErr(e)) throw e;
          }
          if (!insertedDirect) {
            await supabaseAdmin.from("audit_logs").insert([{
              id: generateId(),
              organization_id: validOrgId,
              user_name: shiftRow.user_name,
              action: "open_shift",
              entity_type: "pos_shift_record",
              entity_id: shiftRow.id,
              details: JSON.stringify(shiftRow),
              created_at: shiftRow.opened_at,
            }]);
          }
          await recordAuditLog({
            entityType: "pos_shift",
            entityId: savedShift.id,
            action: "create",
            summary: `فتح وردية كاشير برصيد افتتاحي ${shiftRow.opening_balance}`,
            after: savedShift,
            organizationId: validOrgId,
          });
          return noCacheResponse({ success: true, data: savedShift });
        }

        case "close_pos_shift": {
          const { id, shiftId, closingBalance, notes } = payload || {};
          const targetId = cleanUUID(id || shiftId, null);
          const shifts = await listPosShifts(activeTenantOrgId);
          const openShift = targetId ? shifts.find((s: any) => s.id === targetId) : shifts.find((s: any) => s.status === "open");
          if (!openShift) {
            return noCacheResponse({ success: false, error: "لا توجد وردية مفتوحة لإغلاقها." }, 400);
          }
          const closedAt = new Date().toISOString();
          let shiftSales: any[] = [];
          try {
            const { data: sRows, error: sErr } = await supabaseAdmin
              .from("sales_invoices")
              .select("id, invoice_number, grand_total, paid_amount, due_amount, status, notes, pos_shift_id")
              .eq("pos_shift_id", openShift.id);
            if (!sErr && Array.isArray(sRows)) {
              shiftSales = sRows;
            }
          } catch {
            // Fallback for schemas without pos_shift_id column
          }
          if (shiftSales.length === 0) {
            const { data: allSales } = await supabaseAdmin
              .from("sales_invoices")
              .select("id, invoice_number, grand_total, paid_amount, due_amount, status, notes")
              .ilike("notes", `%[SHIFT:${openShift.id}]%`);
            shiftSales = allSales || [];
          }

          let shiftCashTotal = 0;
          let shiftCardTotal = 0;
          let shiftCreditTotal = 0;
          for (const inv of shiftSales) {
            const meta = extractPosPayFromNotes(inv.notes);
            if (Array.isArray(meta.paymentSplits) && meta.paymentSplits.length > 0) {
              for (const sp of meta.paymentSplits) {
                const amt = roundMoney(sp.amount);
                if (sp.method === "cash") shiftCashTotal = addMoney(shiftCashTotal, amt);
                else if (sp.method === "card") shiftCardTotal = addMoney(shiftCardTotal, amt);
                else if (sp.method === "credit") shiftCreditTotal = addMoney(shiftCreditTotal, amt);
              }
            } else {
              shiftCashTotal = addMoney(shiftCashTotal, roundMoney(inv.paid_amount));
              shiftCreditTotal = addMoney(shiftCreditTotal, roundMoney(inv.due_amount));
            }
          }
          const expectedClosingBalance = addMoney(roundMoney(openShift.opening_balance), shiftCashTotal);
          const resolvedClosingBalance =
            closingBalance !== undefined && closingBalance !== null
              ? roundMoney(closingBalance)
              : expectedClosingBalance;

          const updatedShift = {
            ...openShift,
            closing_balance: resolvedClosingBalance,
            expected_closing_balance: expectedClosingBalance,
            total_sales: sumMoney(shiftSales.map((s) => roundMoney(s.grand_total))),
            cash_sales: shiftCashTotal,
            card_sales: shiftCardTotal,
            credit_sales: shiftCreditTotal,
            invoice_count: shiftSales.length,
            status: "closed",
            notes: notes || openShift.notes || null,
            closed_at: closedAt,
          };

          let updatedDirect = false;
          try {
            const res = await supabaseAdmin
              .from("pos_shifts")
              .update({
                closing_balance: updatedShift.closing_balance,
                status: "closed",
                notes: updatedShift.notes,
                closed_at: closedAt,
              })
              .eq("id", openShift.id)
              .select()
              .single();
            if (!res.error && res.data) {
              updatedDirect = true;
            } else if (res.error && !isMissingRelationErr(res.error)) {
              throw res.error;
            }
          } catch (e: any) {
            if (!isMissingRelationErr(e)) throw e;
          }
          if (!updatedDirect) {
            await supabaseAdmin.from("audit_logs").insert([{
              id: generateId(),
              organization_id: activeTenantOrgId,
              user_name: tenantStore.context.user.fullName || "الكاشير",
              action: "close_shift",
              entity_type: "pos_shift_record",
              entity_id: openShift.id,
              details: JSON.stringify(updatedShift),
              created_at: closedAt,
            }]);
          }
          await recordAuditLog({
            entityType: "pos_shift",
            entityId: openShift.id,
            action: "update",
            summary: `إغلاق وردية الكاشير برصيد ختامي ${updatedShift.closing_balance}`,
            before: openShift,
            after: updatedShift,
          });
          return noCacheResponse({ success: true, data: updatedShift });
        }

        // ==========================================
        // PRODUCTS (CREATE, UPDATE, DELETE)
        // ==========================================
        case "create_product": {
          const { id, organizationId, sku, barcode, nameAr, nameEn, description, categoryId, unitId, costPrice, sellingPrice, taxRate, minStockLevel, status, warehouseStock, imageUrl } = payload;

          await ensureBaselineEntities(supabaseAdmin, tenantStore);

          const validId = cleanUUID(id, null);
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());
          const validCategoryId = cleanUUID(categoryId, getTenantCategoryIdFallback());
          const validUnitId = cleanUUID(unitId, getTenantUnitIdFallback());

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

          const finalStock: { [whId: string]: number } = {};
          let totalOpeningQty = 0;
          const openingDate = getFiscalYearOpeningDate(tenantStore.context.company.fiscalYearStart);
          const insertedMovIds: string[] = [];

          if (warehouseStock && Object.keys(warehouseStock).length > 0 && prod?.id) {
            const stockRows: any[] = [];
            const smRows: any[] = [];

            for (const [whId, qty] of Object.entries(warehouseStock)) {
              const validWhId = cleanUUID(whId, getTenantWarehouseIdFallback());
              const numQty = Number(qty) || 0;
              if (validWhId && numQty > 0) {
                totalOpeningQty += numQty;
                finalStock[validWhId] = numQty;
                stockRows.push({
                  product_id: prod.id,
                  warehouse_id: validWhId,
                  quantity: numQty,
                });

                const smId = generateId();
                insertedMovIds.push(smId);
                smRows.push(sanitizeRowForTable("stock_movements", {
                  id: smId,
                  organization_id: validOrgId,
                  product_id: prod.id,
                  warehouse_id: validWhId,
                  movement_type: "opening_balance",
                  reference_id: prod.id,
                  reference_number: `OB-${finalSku}`,
                  date: openingDate,
                  quantity: numQty,
                  unit_cost: Number(costPrice) || 0,
                  total_cost: numQty * (Number(costPrice) || 0),
                  balance_quantity: numQty,
                  notes: `[ITEM:${prod.id}][PARTNER:opening::رصيد افتتاحي] رصيد مخزون أول المدة`,
                }));
              }
            }
            if (stockRows.length > 0) {
              const { error: stockErr } = await supabaseAdmin
                .from("product_warehouse_stock")
                .upsert(stockRows, { onConflict: "product_id,warehouse_id" });
              if (stockErr) throw stockErr;
            }
            if (smRows.length > 0) {
              const { error: smErr } = await supabaseAdmin.from("stock_movements").insert(smRows);
              if (smErr) throw smErr;
            }
          }

          let mappedOBJournal: any = null;
          if (totalOpeningQty > 0 && (Number(costPrice) || 0) > 0 && prod?.id) {
            try {
              const validBranchId = tenantStore.defaults.branchId || getTenantBranchIdFallback() || "";
              mappedOBJournal = await postInventoryJournal({
                kind: "opening_balance",
                referenceId: prod.id,
                referenceNumber: `OB-${finalSku}`,
                date: openingDate,
                productId: prod.id,
                productName: prod.name_ar || nameAr || "صنف",
                sku: finalSku,
                quantityDelta: totalOpeningQty,
                unitCost: Number(costPrice) || 0,
                organizationId: validOrgId || getTenantOrgIdFallback(),
                branchId: validBranchId,
                createdBy: tenantStore.context.user.fullName || "النظام",
              });
              await syncStoredBalancesFromJournal(supabaseAdmin);
            } catch (jeErr) {
              if (insertedMovIds.length > 0) {
                await supabaseAdmin.from("stock_movements").delete().in("id", insertedMovIds);
              }
              await supabaseAdmin.from("product_warehouse_stock").delete().eq("product_id", prod.id);
              await supabaseAdmin.from("products").delete().eq("id", prod.id);
              throw jeErr;
            }
          }

          const mappedProd = mapProduct(prod, finalStock);
          await recordAuditLog({
            entityType: "product",
            entityId: prod.id,
            action: "create",
            summary: `إضافة صنف جديد: ${prod.name_ar} (${finalSku})`,
            after: mappedProd,
            organizationId: validOrgId,
          });
          return noCacheResponse({ success: true, data: mappedProd, journalEntry: mappedOBJournal });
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
          if (categoryId !== undefined) updateRow.category_id = cleanUUID(categoryId, getTenantCategoryIdFallback());
          if (unitId !== undefined) updateRow.unit_id = cleanUUID(unitId, getTenantUnitIdFallback());
          if (costPrice !== undefined) updateRow.cost_price = Number(costPrice);
          if (sellingPrice !== undefined) updateRow.selling_price = Number(sellingPrice);
          if (taxRate !== undefined) updateRow.tax_rate = Number(taxRate);
          if (minStockLevel !== undefined) updateRow.min_stock_level = Number(minStockLevel);
          if (status !== undefined) updateRow.status = status;
          if (imageUrl !== undefined) updateRow.description = (imageUrl && imageUrl.length < 500000) ? imageUrl : null;

          const { data: beforeProd } = await supabaseAdmin.from("products").select("*").eq("id", validId).maybeSingle();
          const { data: prod, error: prodErr } = await supabaseAdmin
            .from("products")
            .update(updateRow)
            .eq("id", validId)
            .select()
            .single();

          if (prodErr) throw prodErr;

          const { data: stockRows } = await supabaseAdmin
            .from("product_warehouse_stock")
            .select("*")
            .eq("product_id", validId);

          const currentStock: { [whId: string]: number } = {};
          (stockRows || []).forEach((row: any) => {
            currentStock[row.warehouse_id] = Number(row.quantity) || 0;
          });

          if (warehouseStock && Object.keys(warehouseStock).length > 0) {
            const { count: movCount } = await supabaseAdmin
              .from("stock_movements")
              .select("*", { count: "exact", head: true })
              .eq("product_id", validId);
            if ((movCount || 0) > 0) {
              const hasChangedQty = Object.entries(warehouseStock).some(([whId, qty]) => {
                const validWhId = cleanUUID(whId, getTenantWarehouseIdFallback());
                if (!validWhId) return false;
                return Math.abs((Number(qty) || 0) - (Number(currentStock[validWhId]) || 0)) > 0.0001;
              });
              if (hasChangedQty) {
                throw new ArabicBusinessError(
                  "لا يمكن تعديل كميات الصنف مباشرة بعد وجود حركات مخزنية عليه؛ يرجى استخدام شاشة تسوية المخزون لتسجيل فروقات الجرد.",
                  400,
                  "PRODUCT_QTY_LOCKED_USE_ADJUSTMENT"
                );
              }
            }
          }
          if (warehouseStock && Object.keys(warehouseStock).length > 0) {
            const upsertRows: any[] = [];
            for (const [whId, qty] of Object.entries(warehouseStock)) {
              const validWhId = cleanUUID(whId, getTenantWarehouseIdFallback());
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
              const { error: stockErr } = await supabaseAdmin
                .from("product_warehouse_stock")
                .upsert(upsertRows, { onConflict: "product_id,warehouse_id" });
              if (stockErr) throw stockErr;
            }
          }

          const mappedProd = mapProduct(prod, currentStock);
          await recordAuditLog({
            entityType: "product",
            entityId: validId,
            action: "update",
            summary: `تعديل بيانات الصنف: ${prod.name_ar} (${prod.sku})`,
            before: beforeProd || null,
            after: mappedProd,
          });
          return noCacheResponse({ success: true, data: mappedProd });
        }

        case "delete_product": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid product ID is required" }, 400);

          const { data: prevProd } = await supabaseAdmin.from("products").select("id, sku, name_ar").eq("id", validId).maybeSingle();
          try {
            await supabaseAdmin.from("product_warehouse_stock").delete().eq("product_id", validId);
            await supabaseAdmin.from("stock_movements").delete().eq("product_id", validId);
            const { error: delErr } = await supabaseAdmin.from("products").delete().eq("id", validId);
            if (delErr) {
              if (delErr.code === "23503") {
                await supabaseAdmin.from("products").update({ status: "inactive" }).eq("id", validId);
                await recordAuditLog({
                  entityType: "product",
                  entityId: validId,
                  action: "update",
                  summary: `تعطيل الصنف لوجود حركات مرتبطة: ${prevProd?.name_ar || validId}`,
                  before: prevProd || { id: validId },
                  after: { id: validId, status: "inactive" },
                });
                return noCacheResponse({ success: true, id: validId, status: "inactive" });
              }
              throw delErr;
            }
          } catch (err: any) {
            if (err?.code === "23503") {
              await supabaseAdmin.from("products").update({ status: "inactive" }).eq("id", validId);
              await recordAuditLog({
                entityType: "product",
                entityId: validId,
                action: "update",
                summary: `تعطيل الصنف لوجود حركات مرتبطة: ${prevProd?.name_ar || validId}`,
                before: prevProd || { id: validId },
                after: { id: validId, status: "inactive" },
              });
              return noCacheResponse({ success: true, id: validId, status: "inactive" });
            }
            throw err;
          }

          await recordAuditLog({
            entityType: "product",
            entityId: validId,
            action: "delete",
            summary: `حذف صنف: ${prevProd?.name_ar || validId}`,
            before: prevProd || { id: validId },
            after: null,
          });
          return noCacheResponse({ success: true, id: validId });
        }

        // ==========================================
        // STOCK MOVEMENTS
        // ==========================================
        case "update_stock_movement": {
          const { id, movementType, quantity, unitCost, totalCost, notes } = payload;
          const validId = cleanUUID(id, null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid stock movement ID required" }, 400);

          const { data: prevSm } = await supabaseAdmin.from("stock_movements").select("*").eq("id", validId).maybeSingle();
          const effQty = quantity !== undefined ? Number(quantity) : Number(prevSm?.quantity || 0);
          const effCost = unitCost !== undefined ? Number(unitCost) : Number(prevSm?.unit_cost || 0);
          const updateRow: any = {};
          if (movementType !== undefined) updateRow.movement_type = movementType;
          if (quantity !== undefined) updateRow.quantity = effQty;
          if (unitCost !== undefined) updateRow.unit_cost = effCost;
          if (totalCost !== undefined) {
            const tcNum = roundMoney(Number(totalCost));
            updateRow.total_cost = effQty < 0 && tcNum > 0 ? -tcNum : effQty > 0 && tcNum < 0 ? Math.abs(tcNum) : tcNum;
          } else if (quantity !== undefined || unitCost !== undefined) {
            updateRow.total_cost = roundMoney(effQty * effCost);
          }
          if (notes !== undefined) updateRow.notes = notes;

          const { data: sm, error: smErr } = await supabaseAdmin
            .from("stock_movements")
            .update(updateRow)
            .eq("id", validId)
            .select()
            .single();

          if (smErr) throw smErr;
          if (sm?.product_id) {
            await recalculateProductStockMovementRunningBalances(sm.product_id, sm.warehouse_id);
          }
          await recordAuditLog({
            entityType: "stock_movement",
            entityId: validId,
            action: "update",
            summary: `تعديل حركة مخزون (${sm?.movement_type || prevSm?.movement_type || validId})`,
            before: prevSm || { id: validId },
            after: sm,
            organizationId: sm?.organization_id || activeTenantOrgId,
          });
          return noCacheResponse({ success: true, data: mapStockMovement(sm) });
        }

        case "delete_stock_movement": {
          const validId = cleanUUID(payload?.id || payload, null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid stock movement ID required" }, 400);

          const { data: prevSm } = await supabaseAdmin.from("stock_movements").select("*").eq("id", validId).maybeSingle();
          const { error: delErr } = await supabaseAdmin.from("stock_movements").delete().eq("id", validId);
          if (delErr) throw delErr;
          if (prevSm?.product_id) {
            await recalculateProductStockMovementRunningBalances(prevSm.product_id, prevSm.warehouse_id);
          }
          await recordAuditLog({
            entityType: "stock_movement",
            entityId: validId,
            action: "delete",
            summary: `حذف حركة مخزون: ${validId}`,
            before: prevSm || { id: validId },
            after: null,
            organizationId: prevSm?.organization_id || activeTenantOrgId,
          });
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
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());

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

          const roundedOb = roundMoney(openingBalance);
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
            opening_balance: roundedOb,
            current_balance: roundMoney(finalBalance),
            status: status || "active",
          });

          let custRes = await supabaseAdmin
            .from("customers")
            .insert([insertRow])
            .select()
            .single();
          if (custRes.error && isMissingTableOrColumnErr(custRes.error)) {
            const legacyRow = { ...insertRow };
            delete legacyRow.opening_balance;
            custRes = await supabaseAdmin.from("customers").insert([legacyRow]).select().single();
          }
          const { data: cust, error: custErr } = custRes;
          if (custErr || !cust) throw custErr || new Error("Failed to create customer");

          if (roundedOb !== 0) {
            const openingDate = getFiscalYearOpeningDate(tenantStore.context.company.fiscalYearStart);
            await reconcilePartyOpeningJournal(supabaseAdmin, {
              partyType: "customer",
              partyId: cust.id,
              partyCode: cust.code,
              partyName: cust.name_ar,
              openingBalance: roundedOb,
              openingDate,
              organizationId: cust.organization_id || validOrgId,
              branchId: tenantStore.defaults.branchId || getTenantBranchIdFallback(),
              createdBy: tenantStore.context.user.fullName || "النظام",
            });
          }

          const ledgerAfterCreate = await syncStoredBalancesFromJournal(supabaseAdmin);
          const mappedCustCreate = mapCustomer(
            { ...cust, opening_balance: cust.opening_balance ?? roundedOb, current_balance: ledgerAfterCreate.customerBalances[cust.id] ?? roundedOb },
            payload.categoryName
          );

          await recordAuditLog({
            entityType: "customer",
            entityId: cust.id,
            action: "create",
            summary: `إضافة عميل: ${cust.name_ar} (${cust.code})`,
            after: mappedCustCreate,
            organizationId: cust.organization_id || validOrgId,
          });
          return noCacheResponse({ success: true, data: mappedCustCreate });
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
          if (openingBalance !== undefined) rawUpdate.opening_balance = roundMoney(openingBalance);
          if (status !== undefined) rawUpdate.status = status;

          const updateRow = sanitizeRowForTable("customers", rawUpdate);

          let custUpRes = await supabaseAdmin
            .from("customers")
            .update(updateRow)
            .eq("id", validId)
            .select()
            .single();
          if (custUpRes.error && isMissingTableOrColumnErr(custUpRes.error)) {
            const legacyRow = { ...updateRow };
            delete legacyRow.opening_balance;
            custUpRes = await supabaseAdmin.from("customers").update(legacyRow).eq("id", validId).select().single();
          }
          const { data: cust, error: custErr } = custUpRes;
          if (custErr || !cust) throw custErr || new Error("Failed to update customer");

          if (openingBalance !== undefined) {
            const openingDate = getFiscalYearOpeningDate(tenantStore.context.company.fiscalYearStart);
            await reconcilePartyOpeningJournal(supabaseAdmin, {
              partyType: "customer",
              partyId: cust.id,
              partyCode: cust.code,
              partyName: cust.name_ar,
              openingBalance: roundMoney(openingBalance),
              openingDate,
              organizationId: cust.organization_id || activeTenantOrgId,
              branchId: tenantStore.defaults.branchId || getTenantBranchIdFallback(),
              createdBy: tenantStore.context.user.fullName || "النظام",
            });
          }

          const ledgerAfterUpd = await syncStoredBalancesFromJournal(supabaseAdmin);
          const mappedCustUpd = mapCustomer(
            { ...cust, current_balance: ledgerAfterUpd.customerBalances[cust.id] ?? (Number(cust.current_balance) || 0) },
            payload.categoryName
          );

          await recordAuditLog({
            entityType: "customer",
            entityId: validId,
            action: "update",
            summary: `تحديث بيانات العميل: ${cust.name_ar}`,
            after: mappedCustUpd,
            organizationId: cust.organization_id || activeTenantOrgId,
          });
          return noCacheResponse({ success: true, data: mappedCustUpd });
        }

        case "delete_customer": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid customer ID is required" }, 400);

          const { data: prevCust } = await supabaseAdmin.from("customers").select("id, name_ar, code").eq("id", validId).maybeSingle();
          try {
            const { error: delErr } = await supabaseAdmin.from("customers").delete().eq("id", validId);
            if (delErr) {
              if (delErr.code === "23503") {
                await supabaseAdmin.from("customers").update({ status: "inactive" }).eq("id", validId);
                await recordAuditLog({
                  entityType: "customer",
                  entityId: validId,
                  action: "update",
                  summary: `تعطيل العميل لوجود فواتير مرتبطة: ${prevCust?.name_ar || validId}`,
                  before: prevCust || { id: validId },
                  after: { id: validId, status: "inactive" },
                });
                return noCacheResponse({ success: true, id: validId, status: "inactive" });
              }
              throw delErr;
            }
          } catch (err: any) {
            if (err?.code === "23503") {
              await supabaseAdmin.from("customers").update({ status: "inactive" }).eq("id", validId);
              await recordAuditLog({
                entityType: "customer",
                entityId: validId,
                action: "update",
                summary: `تعطيل العميل لوجود فواتير مرتبطة: ${prevCust?.name_ar || validId}`,
                before: prevCust || { id: validId },
                after: { id: validId, status: "inactive" },
              });
              return noCacheResponse({ success: true, id: validId, status: "inactive" });
            }
            throw err;
          }

          await recordAuditLog({
            entityType: "customer",
            entityId: validId,
            action: "delete",
            summary: `حذف عميل: ${prevCust?.name_ar || validId}`,
            before: prevCust || { id: validId },
            after: null,
          });
          return noCacheResponse({ success: true, id: validId });
        }

        // ==========================================
        // CUSTOMER CATEGORIES (CREATE, UPDATE, DELETE)
        // ==========================================
        case "create_customer_category": {
          const { id, organizationId, code, nameAr, nameEn, description } = payload;
          const validId = cleanUUID(id, null);
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());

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
              organizationId: getTenantOrgIdFallback(),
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
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());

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

          const roundedSuppOb = roundMoney(openingBalance);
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
            opening_balance: roundedSuppOb,
            current_balance: roundMoney(finalBalance),
            status: status || "active",
          });

          let suppRes = await supabaseAdmin
            .from("suppliers")
            .insert([insertRow])
            .select()
            .single();
          if (suppRes.error && isMissingTableOrColumnErr(suppRes.error)) {
            const legacyRow = { ...insertRow };
            delete legacyRow.opening_balance;
            suppRes = await supabaseAdmin.from("suppliers").insert([legacyRow]).select().single();
          }
          const { data: supp, error: suppErr } = suppRes;
          if (suppErr || !supp) throw suppErr || new Error("Failed to create supplier");

          if (roundedSuppOb !== 0) {
            const openingDate = getFiscalYearOpeningDate(tenantStore.context.company.fiscalYearStart);
            await reconcilePartyOpeningJournal(supabaseAdmin, {
              partyType: "supplier",
              partyId: supp.id,
              partyCode: supp.code,
              partyName: supp.name_ar,
              openingBalance: roundedSuppOb,
              openingDate,
              organizationId: supp.organization_id || validOrgId,
              branchId: tenantStore.defaults.branchId || getTenantBranchIdFallback(),
              createdBy: tenantStore.context.user.fullName || "النظام",
            });
          }

          const ledgerAfterSupp = await syncStoredBalancesFromJournal(supabaseAdmin);
          const mappedSuppCreate = mapSupplier(
            { ...supp, opening_balance: supp.opening_balance ?? roundedSuppOb, current_balance: ledgerAfterSupp.supplierBalances[supp.id] ?? roundedSuppOb }
          );

          await recordAuditLog({
            entityType: "supplier",
            entityId: supp.id,
            action: "create",
            summary: `إضافة مورد: ${supp.name_ar} (${supp.code})`,
            after: mappedSuppCreate,
            organizationId: supp.organization_id || validOrgId,
          });
          return noCacheResponse({ success: true, data: mappedSuppCreate });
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
          if (openingBalance !== undefined) rawUpdate.opening_balance = roundMoney(openingBalance);
          if (status !== undefined) rawUpdate.status = status;

          const updateRow = sanitizeRowForTable("suppliers", rawUpdate);

          let suppUpRes = await supabaseAdmin
            .from("suppliers")
            .update(updateRow)
            .eq("id", validId)
            .select()
            .single();
          if (suppUpRes.error && isMissingTableOrColumnErr(suppUpRes.error)) {
            const legacyRow = { ...updateRow };
            delete legacyRow.opening_balance;
            suppUpRes = await supabaseAdmin.from("suppliers").update(legacyRow).eq("id", validId).select().single();
          }
          const { data: supp, error: suppErr } = suppUpRes;
          if (suppErr || !supp) throw suppErr || new Error("Failed to update supplier");

          if (openingBalance !== undefined) {
            const openingDate = getFiscalYearOpeningDate(tenantStore.context.company.fiscalYearStart);
            await reconcilePartyOpeningJournal(supabaseAdmin, {
              partyType: "supplier",
              partyId: supp.id,
              partyCode: supp.code,
              partyName: supp.name_ar,
              openingBalance: roundMoney(openingBalance),
              openingDate,
              organizationId: supp.organization_id || activeTenantOrgId,
              branchId: tenantStore.defaults.branchId || getTenantBranchIdFallback(),
              createdBy: tenantStore.context.user.fullName || "النظام",
            });
          }

          const ledgerAfterSuppUpd = await syncStoredBalancesFromJournal(supabaseAdmin);
          const mappedSuppUpd = mapSupplier(
            { ...supp, current_balance: ledgerAfterSuppUpd.supplierBalances[supp.id] ?? (Number(supp.current_balance) || 0) }
          );

          await recordAuditLog({
            entityType: "supplier",
            entityId: validId,
            action: "update",
            summary: `تحديث بيانات المورد: ${supp.name_ar}`,
            after: mappedSuppUpd,
            organizationId: supp.organization_id || activeTenantOrgId,
          });
          return noCacheResponse({ success: true, data: mappedSuppUpd });
        }

        case "delete_supplier": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid supplier ID is required" }, 400);

          const { data: prevSupp } = await supabaseAdmin.from("suppliers").select("id, name_ar, code").eq("id", validId).maybeSingle();
          try {
            const { error: delErr } = await supabaseAdmin.from("suppliers").delete().eq("id", validId);
            if (delErr) {
              if (delErr.code === "23503") {
                await supabaseAdmin.from("suppliers").update({ status: "inactive" }).eq("id", validId);
                await recordAuditLog({
                  entityType: "supplier",
                  entityId: validId,
                  action: "update",
                  summary: `تعطيل المورد لوجود فواتير مرتبطة: ${prevSupp?.name_ar || validId}`,
                  before: prevSupp || { id: validId },
                  after: { id: validId, status: "inactive" },
                });
                return noCacheResponse({ success: true, id: validId, status: "inactive" });
              }
              throw delErr;
            }
          } catch (err: any) {
            if (err?.code === "23503") {
              await supabaseAdmin.from("suppliers").update({ status: "inactive" }).eq("id", validId);
              await recordAuditLog({
                entityType: "supplier",
                entityId: validId,
                action: "update",
                summary: `تعطيل المورد لوجود فواتير مرتبطة: ${prevSupp?.name_ar || validId}`,
                before: prevSupp || { id: validId },
                after: { id: validId, status: "inactive" },
              });
              return noCacheResponse({ success: true, id: validId, status: "inactive" });
            }
            throw err;
          }

          await recordAuditLog({
            entityType: "supplier",
            entityId: validId,
            action: "delete",
            summary: `حذف مورد: ${prevSupp?.name_ar || validId}`,
            before: prevSupp || { id: validId },
            after: null,
          });
          return noCacheResponse({ success: true, id: validId });
        }

        // ==========================================
        // WAREHOUSES (CREATE, UPDATE, DELETE)
        // ==========================================
        case "create_warehouse": {
          const { id, organizationId, branchId, code, nameAr, nameEn, location, managerName, managerPhone, isDefault } = payload;
          const validId = cleanUUID(id, null);
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());
          const validBranchId = cleanUUID(branchId, getTenantBranchIdFallback());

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
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());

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
        case "post_pos_sale":
          if (payload && typeof payload === "object") {
            payload.isPos = true;
          }
        // fall through to create_sales_invoice
        case "create_sales_invoice": {
          const {
            id, organizationId, branchId, invoiceType, invoiceNumber, date, dueDate, customerId,
            customerName, customerTaxNumber, salesRepId, salesRepName, warehouseId,
            status, paymentMethod, treasuryAccountId, cardTreasuryId, paymentSplits,
            items, subtotal, discountType, discountValue, discountTotal, taxTotal,
            grandTotal, paidAmount, dueAmount, notes, createdBy, shiftId, posShiftId
          } = payload;

          const validId = cleanUUID(id, null);
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback()) || getTenantOrgIdFallback();
          const validBranchId = cleanUUID(branchId, getTenantBranchIdFallback());
          const validWhId = cleanUUID(warehouseId, getTenantWarehouseIdFallback());
          let validCustId = cleanUUID(customerId, null);
          let resolvedCustName = customerName;
          if (validCustId && validCustId !== "00000000-0000-0000-0000-000000000099") {
            const { data: custMatch } = await supabaseAdmin
              .from("customers")
              .select("id, name_ar")
              .eq("id", validCustId)
              .maybeSingle();
            if (!custMatch) validCustId = null;
            else if (!resolvedCustName) resolvedCustName = custMatch.name_ar;
          } else {
            validCustId = null;
          }
          if (!validCustId) {
            validCustId = await resolveDefaultPosCustomerId(supabaseAdmin, validOrgId);
            const { data: posCustRow } = await supabaseAdmin
              .from("customers")
              .select("name_ar")
              .eq("id", validCustId)
              .maybeSingle();
            if (!resolvedCustName || resolvedCustName === "عميل نقدي عام (نقاط البيع)") {
              resolvedCustName = posCustRow?.name_ar || "عميل نقدي عام (نقاط البيع)";
            }
          }
          const candidateRepId = cleanUUID(salesRepId, null);
          // sales_rep_id is optional: only send if the user exists in tenant's `users` table, else NULL
          const validRepId = await resolveValidTenantUserId(supabaseAdmin, candidateRepId);

          let existingSalesRow: any = null;
          if (validId) {
            const { data: exRow } = await supabaseAdmin
              .from("sales_invoices")
              .select("*")
              .eq("id", validId)
              .maybeSingle();
            existingSalesRow = exRow;
          }

          const existingTypeMatch = /\[TYPE:([^\]]+)\]/.exec(existingSalesRow?.notes || "");
          const existingInvType = existingTypeMatch ? existingTypeMatch[1] : undefined;
          const invType = invoiceType || existingInvType || "tax_invoice";
          const isPosSale =
            payload.isPos === true ||
            payload.source === "pos" ||
            Boolean(posShiftId || shiftId) ||
            String(invoiceNumber || "").startsWith("POS-") ||
            String(notes || "").includes("(POS)");
          const effDate = date || new Date().toISOString().split("T")[0];

          // 1. POS shift enforcement & shift linkage (N6)
          let linkedPosShiftId: string | null = cleanUUID(posShiftId || shiftId, null) || existingSalesRow?.pos_shift_id || null;
          if (isPosSale && invType !== "quotation") {
            const shifts = await listPosShifts(validOrgId || activeTenantOrgId);
            const openShift = linkedPosShiftId
              ? shifts.find((s: any) => s.id === linkedPosShiftId && s.status === "open") || shifts.find((s: any) => s.status === "open")
              : shifts.find((s: any) => s.status === "open");
            if (!openShift) {
              throw new ArabicBusinessError(
                "لا توجد وردية كاشير مفتوحة حالياً. يرجى فتح وردية جديدة من شاشة نقطة البيع قبل إتمام البيع.",
                400,
                "POS_SHIFT_REQUIRED"
              );
            }
            linkedPosShiftId = openShift.id;
          }

          // 2. Tenant business policies + default VAT + negative stock check
          const [policies, orgRowRes] = await Promise.all([
            getTenantBusinessPolicies(validOrgId || activeTenantOrgId),
            supabaseAdmin.from("organizations").select("default_vat_rate").eq("id", validOrgId || activeTenantOrgId).maybeSingle(),
          ]);
          const orgDefaultVat =
            orgRowRes.data?.default_vat_rate !== null &&
              orgRowRes.data?.default_vat_rate !== undefined &&
              !isNaN(Number(orgRowRes.data.default_vat_rate))
              ? Number(orgRowRes.data.default_vat_rate)
              : 14;

          let previousSalesItems: any[] = [];
          if (validId) {
            const { data: prevItRows } = await supabaseAdmin
              .from("sales_invoice_items")
              .select("product_id, warehouse_id, quantity")
              .eq("sales_invoice_id", validId);
            previousSalesItems = prevItRows || [];
          }

          if (invType !== "quotation" && Array.isArray(items) && items.length > 0 && !policies.allowNegativeStock) {
            const neededByKey = new Map<string, { productId: string; warehouseId: string; productName: string; qty: number }>();
            for (const it of items) {
              const pId = cleanUUID(it.productId || it.product_id, null);
              const wId = cleanUUID(it.warehouseId || it.warehouse_id, validWhId);
              if (!pId || !wId) continue;
              const key = `${pId}:${wId}`;
              const cur = neededByKey.get(key) || { productId: pId, warehouseId: wId, productName: it.productName || it.product_name || "صنف", qty: 0 };
              cur.qty += Number(it.quantity) || 0;
              neededByKey.set(key, cur);
            }
            for (const [, reqItem] of neededByKey.entries()) {
              const { data: stockRow } = await supabaseAdmin
                .from("product_warehouse_stock")
                .select("quantity")
                .eq("product_id", reqItem.productId)
                .eq("warehouse_id", reqItem.warehouseId)
                .maybeSingle();
              const existingPrevQty =
                existingInvType !== "quotation"
                  ? previousSalesItems
                    .filter((p) => p.product_id === reqItem.productId && p.warehouse_id === reqItem.warehouseId)
                    .reduce((s, p) => s + (Number(p.quantity) || 0), 0)
                  : 0;
              const availableQty = (Number(stockRow?.quantity) || 0) + existingPrevQty;
              if (reqItem.qty > availableQty + 0.0001) {
                throw new ArabicBusinessError(
                  `الكمية المطلوبة من الصنف "${reqItem.productName}" (${reqItem.qty}) تتجاوز الرصيد المتاح بالمستودع (${availableQty}).`,
                  400,
                  "INSUFFICIENT_STOCK"
                );
              }
            }
          }

          const { data: tenantTreasuries } = await supabaseAdmin
            .from("treasury_accounts")
            .select("id, type, is_default, gl_account_id, balance")
            .eq("organization_id", validOrgId);

          const resolvedPay = resolveSalesPaymentSplits({
            paymentMethod,
            treasuryAccountId: cleanUUID(treasuryAccountId, null) || undefined,
            cardTreasuryId: cleanUUID(cardTreasuryId, null) || undefined,
            paymentSplits,
            status: status || "unpaid",
            grandTotal: Number(grandTotal) || 0,
            paidAmount: Number(paidAmount) || 0,
            dueAmount: Number(dueAmount) || 0,
            treasuries: tenantTreasuries || [],
            fallbackCashTreasuryId: tenantStore.defaults.treasuryId,
          });

          const cleanRawNotes = String(notes || "")
            .replace(/\[TYPE:[^\]]*\]/g, "")
            .replace(/\[DISC:[^\]]*\]/g, "")
            .replace(/\[POSPAY:\{[^\]]*\}\]/g, "")
            .replace(/\[SHIFT:[^\]]*\]/g, "")
            .trim();
          const payTag =
            invType !== "quotation" && resolvedPay.paymentSplits.length > 0
              ? `[POSPAY:${JSON.stringify(resolvedPay)}]`
              : "";
          const shiftTag = isPosSale && linkedPosShiftId ? `[SHIFT:${linkedPosShiftId}]` : "";
          const taggedNotes = `[TYPE:${invType}][DISC:${discountType || "percentage"}:${Number(discountValue) || 0}]${payTag}${shiftTag} ${cleanRawNotes}`.trim();

          let finalInvoiceNumber = (invoiceNumber || existingSalesRow?.invoice_number || "").trim();
          const numPrefix: DocumentPrefix = invType === "quotation" ? "QUOT" : isPosSale ? "POS" : "INV";
          let seqAllocSales: { documentNumber: string; fiscalYear: number; allocatedByCounter: boolean } | null = null;
          if (!existingSalesRow) {
            seqAllocSales = await resolveSequentialDocumentNumberAtomic(supabaseAdmin, {
              organizationId: validOrgId,
              prefix: numPrefix,
              dateStr: effDate,
              requestedNumber: finalInvoiceNumber,
            });
            finalInvoiceNumber = seqAllocSales.documentNumber;
          }

          const initialPaidAtCreation =
            invType === "quotation"
              ? 0
              : Math.min(
                roundMoney(grandTotal),
                sumMoney(
                  resolvedPay.paymentSplits
                    .filter((sp) => sp.method === "cash" || sp.method === "card")
                    .map((sp) => roundMoney(sp.amount))
                )
              );
          const resolvedNewPaid = existingSalesRow
            ? roundMoney(paidAmount)
            : initialPaidAtCreation;
          const resolvedNewDue = existingSalesRow
            ? roundMoney(dueAmount)
            : Math.max(0, subMoney(roundMoney(grandTotal), resolvedNewPaid));
          const resolvedNewStatus = existingSalesRow
            ? status || "unpaid"
            : invType === "quotation"
              ? status || "draft"
              : resolvedNewDue <= 0.01 && roundMoney(grandTotal) > 0
                ? "paid"
                : resolvedNewPaid > 0.01
                  ? "partially_paid"
                  : status === "draft"
                    ? "draft"
                    : "unpaid";

          const insertRow: any = sanitizeRowForTable("sales_invoices", {
            id: validId || undefined,
            organization_id: validOrgId,
            branch_id: validBranchId,
            invoice_number: finalInvoiceNumber,
            date: date || new Date().toISOString().split("T")[0],
            due_date: dueDate || date || new Date().toISOString().split("T")[0],
            customer_id: validCustId,
            customer_name: resolvedCustName || "عميل نقدي",
            customer_tax_number: customerTaxNumber || null,
            sales_rep_id: validRepId,
            sales_rep_name: salesRepName || null,
            warehouse_id: validWhId,
            pos_shift_id: isPosSale && invType !== "quotation" ? linkedPosShiftId : null,
            treasury_account_id: invType !== "quotation" && initialPaidAtCreation > 0 ? cleanUUID(resolvedPay.treasuryAccountId, null) : null,
            status: resolvedNewStatus,
            subtotal: roundMoney(subtotal),
            discount_total: roundMoney(discountTotal),
            tax_total: roundMoney(taxTotal),
            grand_total: roundMoney(grandTotal),
            paid_amount: resolvedNewPaid,
            returned_amount: roundMoney(existingSalesRow?.returned_amount || 0),
            initial_paid_amount: existingSalesRow ? extractInitialPaidOnInvoice(existingSalesRow, "sales") : initialPaidAtCreation,
            due_amount: resolvedNewDue,
            notes: taggedNotes || null,
            created_by: createdBy || null,
          });

          let inv: any = null;
          const mappedItems: any[] = [];
          try {
            let invUpRes = await supabaseAdmin
              .from("sales_invoices")
              .upsert([insertRow], { onConflict: "id" })
              .select()
              .single();
            if (invUpRes.error && isMissingTableOrColumnErr(invUpRes.error)) {
              const legacyRow = { ...insertRow };
              delete legacyRow.pos_shift_id;
              delete legacyRow.treasury_account_id;
              delete legacyRow.returned_amount;
              delete legacyRow.initial_paid_amount;
              invUpRes = await supabaseAdmin.from("sales_invoices").upsert([legacyRow], { onConflict: "id" }).select().single();
            }
            inv = invUpRes.data;
            if (invUpRes.error) throw invUpRes.error;

          if (validId && inv?.id) {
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

                const newQty = policies.allowNegativeStock
                  ? (Number(currentStockRow?.quantity) || 0) - it.quantity
                  : Math.max(0, (Number(currentStockRow?.quantity) || 0) - it.quantity);
                await supabaseAdmin
                  .from("product_warehouse_stock")
                  .upsert([{
                    product_id: it.product_id,
                    warehouse_id: it.warehouse_id,
                    quantity: newQty,
                  }], { onConflict: "product_id,warehouse_id" });

                await recalculateProductStockMovementRunningBalances(it.product_id, it.warehouse_id);
              }
            }
          }

          // Atomically update customer & treasury balances in PostgreSQL (only for non-quotations; apply delta on edit)
          if (invType !== "quotation") {
            const prevWasPosting = Boolean(existingSalesRow && existingInvType !== "quotation");
            const parsePosPay = (rawNotes?: string | null) => {
              const m = /\[POSPAY:(\{[^\]]*\})\]/.exec(rawNotes || "");
              if (!m) return null;
              try { return JSON.parse(m[1]); } catch { return null; }
            };
            const prevPayMeta = prevWasPosting ? parsePosPay(existingSalesRow?.notes) : null;
            const prevSplitsRaw: Array<{ method: string; amount: number; treasuryAccountId?: string }> =
              Array.isArray(prevPayMeta?.paymentSplits) ? prevPayMeta.paymentSplits : [];
            const prevSplits =
              prevSplitsRaw.length > 0
                ? prevSplitsRaw
                : prevWasPosting && existingSalesRow?.treasury_account_id && Number(existingSalesRow?.initial_paid_amount) > 0
                  ? [{ method: "cash", amount: Number(existingSalesRow.initial_paid_amount), treasuryAccountId: existingSalesRow.treasury_account_id }]
                  : [];
            const prevCreditDue = prevWasPosting
              ? (prevSplits.length > 0
                ? prevSplits.filter((sp) => sp.method === "credit").reduce((s, sp) => s + (Number(sp.amount) || 0), 0)
                : (existingSalesRow.status === "unpaid" || existingSalesRow.status === "partially_paid")
                  ? Number(existingSalesRow.due_amount) || 0
                  : 0)
              : 0;
            const nextCreditDue =
              resolvedPay.paymentSplits.length > 0
                ? resolvedPay.paymentSplits.filter((sp) => sp.method === "credit").reduce((s, sp) => s + (Number(sp.amount) || 0), 0)
                : (status === "unpaid" || status === "partially_paid")
                  ? Number(dueAmount) || Number(grandTotal) || 0
                  : 0;

            if (validCustId) {
              if (prevWasPosting && existingSalesRow.customer_id && existingSalesRow.customer_id !== validCustId && prevCreditDue > 0) {
                const { data: prevCust } = await supabaseAdmin
                  .from("customers")
                  .select("current_balance")
                  .eq("id", existingSalesRow.customer_id)
                  .maybeSingle();
                if (prevCust) {
                  await supabaseAdmin
                    .from("customers")
                    .update({ current_balance: Math.max(0, (Number(prevCust.current_balance) || 0) - prevCreditDue) })
                    .eq("id", existingSalesRow.customer_id);
                }
              }

              const custDelta = prevWasPosting && existingSalesRow.customer_id === validCustId ? nextCreditDue - prevCreditDue : nextCreditDue;
              if (Math.abs(custDelta) > 0.0001) {
                const { data: currentCust } = await supabaseAdmin
                  .from("customers")
                  .select("current_balance")
                  .eq("id", validCustId)
                  .maybeSingle();
                if (currentCust) {
                  await supabaseAdmin
                    .from("customers")
                    .update({
                      current_balance: Math.max(0, (Number(currentCust.current_balance) || 0) + custDelta),
                    })
                    .eq("id", validCustId);
                }
              }
            }

            // Update treasury_accounts.balance for each cash / card payment split
            const treasuryDeltas = new Map<string, number>();
            for (const prevSp of prevSplits) {
              if ((prevSp.method === "cash" || prevSp.method === "card") && prevSp.treasuryAccountId) {
                treasuryDeltas.set(
                  prevSp.treasuryAccountId,
                  (treasuryDeltas.get(prevSp.treasuryAccountId) || 0) - (Number(prevSp.amount) || 0)
                );
              }
            }
            for (const nextSp of resolvedPay.paymentSplits) {
              if ((nextSp.method === "cash" || nextSp.method === "card") && nextSp.treasuryAccountId) {
                treasuryDeltas.set(
                  nextSp.treasuryAccountId,
                  (treasuryDeltas.get(nextSp.treasuryAccountId) || 0) + (Number(nextSp.amount) || 0)
                );
              }
            }
            for (const [tid, trDelta] of treasuryDeltas.entries()) {
              if (Math.abs(trDelta) < 0.0001) continue;
              const { data: trRow } = await supabaseAdmin
                .from("treasury_accounts")
                .select("balance")
                .eq("id", tid)
                .maybeSingle();
              if (trRow) {
                await supabaseAdmin
                  .from("treasury_accounts")
                  .update({ balance: (Number(trRow.balance) || 0) + trDelta })
                  .eq("id", tid);
              }
            }
          }

          // Auto-post live journal entry to General Ledger & Trial Balance (non-quotations)
          if (invType !== "quotation" && inv?.id) {
            await autoPostDocumentJournal(
              "sales_invoice",
              inv,
              mappedItems,
              validOrgId || getTenantOrgIdFallback(),
              validBranchId || getTenantBranchIdFallback() || "",
              resolvedPay.paymentSplits
            );
            if (existingSalesRow) {
              const recomputed = await recomputeSingleInvoiceFromDB(supabaseAdmin, "sales", inv.id);
              if (recomputed) {
                inv.paid_amount = recomputed.paidAmount;
                inv.returned_amount = recomputed.returnedAmount;
                inv.due_amount = recomputed.dueAmount;
                inv.status = recomputed.status;
              }
            }
            await syncStoredBalancesFromJournal(supabaseAdmin);
          }
          } catch (salesPostErr) {
            if (!existingSalesRow) {
              if (inv?.id) {
                try { await supabaseAdmin.from("stock_movements").delete().eq("reference_id", inv.id); } catch {}
                try { await supabaseAdmin.from("sales_invoice_items").delete().eq("sales_invoice_id", inv.id); } catch {}
                try { await supabaseAdmin.from("sales_invoices").delete().eq("id", inv.id); } catch {}
              }
              if (seqAllocSales?.allocatedByCounter) {
                await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                  organizationId: validOrgId,
                  prefix: numPrefix,
                  fiscalYear: seqAllocSales.fiscalYear,
                  documentNumber: finalInvoiceNumber,
                });
              }
            }
            throw salesPostErr;
          }

          const mappedInvoice = mapSalesInvoice(inv, mappedItems);
          await recordAuditLog({
            entityType: "sales_invoice",
            entityId: inv.id,
            action: existingSalesRow ? "update" : invType === "quotation" ? "create" : "post",
            summary: `${invType === "quotation" ? "عرض سعر" : "فاتورة مبيعات"} رقم ${inv.invoice_number} — ${inv.customer_name} (${Number(inv.grand_total) || 0})`,
            before: existingSalesRow || null,
            after: mappedInvoice,
            organizationId: validOrgId,
          });
          return noCacheResponse({ success: true, data: mappedInvoice });
        }

        case "delete_sales_invoice": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid sales invoice ID is required" }, 400);

          // Check whether record being deleted is a quotation (non-posting)
          const { data: delInvRow } = await supabaseAdmin
            .from("sales_invoices")
            .select("id, notes, customer_id, warehouse_id, status, due_amount")
            .eq("id", validId)
            .maybeSingle();

          const [{ data: linkedAllocs }, { data: linkedReturns }] = await Promise.all([
            supabaseAdmin
              .from("voucher_allocations")
              .select("id")
              .in("voucher_type", ["cash_receipt", "receipt"])
              .eq("invoice_id", validId)
              .limit(1),
            supabaseAdmin
              .from("sales_returns")
              .select("id, status")
              .eq("original_invoice_id", validId),
          ]);
          const hasActiveSalesRet = (linkedReturns || []).some((r: any) => String(r?.status || "completed") !== "cancelled");
          if ((linkedAllocs && linkedAllocs.length > 0) || hasActiveSalesRet) {
            throw new ArabicBusinessError(
              "لا يمكن حذف الفاتورة لوجود سندات أو مرتجعات مرتبطة بها — احذفها أولاً",
              400,
              "INVOICE_HAS_LINKED_DOCS"
            );
          }

          const isDeletingQuotation = Boolean(delInvRow?.notes && delInvRow.notes.includes("[TYPE:quotation]"));

          // 1. Restore product warehouse stock before deleting (ONLY for actual invoices, NEVER quotations)
          const { data: oldItems } = await supabaseAdmin
            .from("sales_invoice_items")
            .select("product_id, warehouse_id, quantity")
            .eq("sales_invoice_id", validId);

          const affectedSalesPairs: Array<{ pid: string; wid: string }> = [];
          if (!isDeletingQuotation && oldItems && oldItems.length > 0) {
            for (const it of oldItems) {
              const effWh = it.warehouse_id || delInvRow?.warehouse_id || getTenantWarehouseIdFallback();
              if (it.product_id && effWh) {
                const { data: currStock } = await supabaseAdmin
                  .from("product_warehouse_stock")
                  .select("quantity")
                  .eq("product_id", it.product_id)
                  .eq("warehouse_id", effWh)
                  .maybeSingle();

                const restoredQty = (Number(currStock?.quantity) || 0) + Number(it.quantity);
                await supabaseAdmin
                  .from("product_warehouse_stock")
                  .upsert([{
                    product_id: it.product_id,
                    warehouse_id: effWh,
                    quantity: restoredQty,
                  }], { onConflict: "product_id,warehouse_id" });
                affectedSalesPairs.push({ pid: it.product_id, wid: effWh });
              }
            }
          }

          await supabaseAdmin.from("sales_invoice_items").delete().eq("sales_invoice_id", validId);
          await supabaseAdmin.from("stock_movements").delete().eq("reference_id", validId);

          // Clean up journal lines & entries
          const { data: oldJEs } = await supabaseAdmin.from("journal_entries").select("id").eq("reference_id", validId);
          if (oldJEs && oldJEs.length > 0) {
            await deleteJournalEntriesByIdsAtomic(supabaseAdmin, oldJEs.map((j: any) => j.id));
          }

          const { error: delErr } = await supabaseAdmin.from("sales_invoices").delete().eq("id", validId);
          if (delErr) throw delErr;

          for (const pair of affectedSalesPairs) {
            await recalculateProductStockMovementRunningBalances(pair.pid, pair.wid);
          }
          await syncStoredBalancesFromJournal(supabaseAdmin);

          await recordAuditLog({
            entityType: "sales_invoice",
            entityId: validId,
            action: "delete",
            summary: `حذف فاتورة مبيعات / عرض سعر (${validId})`,
            before: delInvRow || null,
          });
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
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback()) || getTenantOrgIdFallback();
          const validBranchId = cleanUUID(branchId, getTenantBranchIdFallback());
          const validWhId = cleanUUID(warehouseId, getTenantWarehouseIdFallback());
          const validOriginalInvId = cleanUUID(originalInvoiceId, null);
          let validCustId = cleanUUID(customerId, null);
          if (!validCustId) validCustId = await resolveDefaultPosCustomerId(supabaseAdmin, validOrgId);
          const numGrandTotal = roundMoney(grandTotal);

          // N7: Validate return quantity against original sales invoice minus prior returns
          if (validOriginalInvId) {
            const { data: origInv } = await supabaseAdmin
              .from("sales_invoices")
              .select("id, invoice_number, notes, customer_id")
              .eq("id", validOriginalInvId)
              .maybeSingle();
            if (!origInv) {
              throw new ArabicBusinessError("فاتورة المبيعات الأصلية غير موجودة.", 400, "ORIGINAL_INVOICE_NOT_FOUND");
            }
            if (origInv.notes && origInv.notes.includes("[TYPE:quotation]")) {
              throw new ArabicBusinessError("لا يمكن عمل مرتجع مبيعات على عرض سعر.", 400, "CANNOT_RETURN_QUOTATION");
            }
            const [{ data: origItems }, { data: priorReturns }] = await Promise.all([
              supabaseAdmin.from("sales_invoice_items").select("product_id, product_name, quantity").eq("sales_invoice_id", validOriginalInvId),
              supabaseAdmin.from("sales_returns").select("id").eq("original_invoice_id", validOriginalInvId),
            ]);
            const priorReturnIds = (priorReturns || []).map((r: any) => r.id).filter((rid: string) => !validId || rid !== validId);
            let priorRetItems: any[] = [];
            if (priorReturnIds.length > 0) {
              const { data: pri } = await supabaseAdmin
                .from("sales_return_items")
                .select("product_id, quantity")
                .in("sales_return_id", priorReturnIds);
              priorRetItems = pri || [];
            }
            const soldByProd = new Map<string, number>();
            for (const oi of origItems || []) {
              if (!oi.product_id) continue;
              soldByProd.set(oi.product_id, (soldByProd.get(oi.product_id) || 0) + (Number(oi.quantity) || 0));
            }
            const returnedByProd = new Map<string, number>();
            for (const pi of priorRetItems) {
              if (!pi.product_id) continue;
              returnedByProd.set(pi.product_id, (returnedByProd.get(pi.product_id) || 0) + (Number(pi.quantity) || 0));
            }
            const requestedByProd = new Map<string, { qty: number; name: string }>();
            for (const it of items || []) {
              const pid = cleanUUID(it.productId || it.product_id, null);
              if (!pid) continue;
              const cur = requestedByProd.get(pid) || { qty: 0, name: it.productName || "صنف" };
              cur.qty += Number(it.quantity) || 0;
              requestedByProd.set(pid, cur);
            }
            for (const [pid, reqInfo] of requestedByProd.entries()) {
              const soldQty = soldByProd.get(pid) || 0;
              const alreadyRet = returnedByProd.get(pid) || 0;
              const remainingReturnable = Math.max(0, soldQty - alreadyRet);
              if (soldQty <= 0) {
                throw new ArabicBusinessError(
                  `الصنف "${reqInfo.name}" غير مدرج في فاتورة المبيعات الأصلية ${origInv.invoice_number}.`,
                  400,
                  "ITEM_NOT_IN_ORIGINAL_INVOICE"
                );
              }
              if (reqInfo.qty > remainingReturnable + 0.0001) {
                throw new ArabicBusinessError(
                  `الكمية المرتجعة من الصنف "${reqInfo.name}" (${reqInfo.qty}) تتجاوز الكمية المتاحة للإرجاع (${remainingReturnable}) من الفاتورة ${origInv.invoice_number}.`,
                  400,
                  "RETURN_QTY_EXCEEDS_INVOICE"
                );
              }
            }
          }

          const retDate = date || new Date().toISOString().split("T")[0];
          const seqAllocSret = await resolveSequentialDocumentNumberAtomic(supabaseAdmin, {
            organizationId: validOrgId,
            prefix: "SRET",
            dateStr: retDate,
            requestedNumber: (returnNumber || "").trim(),
          });
          const finalReturnNum = seqAllocSret.documentNumber;

          const insertRow: any = {
            organization_id: validOrgId,
            branch_id: validBranchId,
            return_number: finalReturnNum,
            original_invoice_id: validOriginalInvId,
            original_invoice_number: originalInvoiceNumber || null,
            date: retDate,
            customer_id: validCustId,
            customer_name: customerName || "عميل",
            warehouse_id: validWhId,
            subtotal: roundMoney(subtotal),
            tax_total: roundMoney(taxTotal),
            grand_total: numGrandTotal,
            refund_method: refundMethod || "customer_balance",
            treasury_account_id: cleanUUID(treasuryAccountId, null),
            status: status || "completed",
            notes: notes || null,
            created_by: createdBy || null,
          };
          if (validId) insertRow.id = validId;

          const { data: sret, error: retErr } = await supabaseAdmin
            .from("sales_returns")
            .insert([insertRow])
            .select()
            .single();
          if (retErr || !sret) {
            if (seqAllocSret.allocatedByCounter) {
              await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                organizationId: validOrgId,
                prefix: "SRET",
                fiscalYear: seqAllocSret.fiscalYear,
                documentNumber: finalReturnNum,
              });
            }
            throw retErr || new Error("Failed to insert sales return");
          }

          const mappedItems: any[] = [];
          try {
            if (items && items.length > 0 && sret?.id) {
              const itemRows = items.map((it: any) => {
                const rawRate = it.taxRate !== undefined ? it.taxRate : it.tax_rate;
                const parsedRate = (rawRate !== undefined && rawRate !== null && !isNaN(Number(rawRate))) ? Number(rawRate) : 14;
                const parsedTaxAmt = roundMoney(it.taxAmount);
                return {
                  id: cleanUUID(it.id, generateId()),
                  sales_return_id: sret.id,
                  product_id: cleanUUID(it.productId, null),
                  product_name: it.productName || "صنف",
                  warehouse_id: cleanUUID(it.warehouseId, validWhId),
                  quantity: Number(it.quantity) || 1,
                  unit_price: roundMoney(it.unitPrice),
                  cost_price: roundMoney(it.costPrice),
                  tax_rate: parsedTaxAmt === 0 ? 0 : parsedRate,
                  tax_amount: parsedTaxAmt,
                  total: roundMoney(it.total),
                };
              });

              const { error: sriErr } = await supabaseAdmin.from("sales_return_items").insert(itemRows);
              if (sriErr) throw sriErr;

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

                  await recalculateProductStockMovementRunningBalances(it.product_id, it.warehouse_id);
                }
              }
            }

            // Adjust Customer Balance or Treasury
            if (validCustId && (refundMethod === "customer_balance" || !refundMethod)) {
              const { data: c } = await supabaseAdmin.from("customers").select("current_balance").eq("id", validCustId).maybeSingle();
              if (c) {
                await supabaseAdmin.from("customers").update({
                  current_balance: subMoney(Number(c.current_balance) || 0, numGrandTotal)
                }).eq("id", validCustId);
              }
            } else if (refundMethod === "treasury" && treasuryAccountId) {
              const validTr = cleanUUID(treasuryAccountId, getTenantTreasuryIdFallback());
              if (validTr) {
                const { data: t } = await supabaseAdmin.from("treasury_accounts").select("balance").eq("id", validTr).maybeSingle();
                if (t) {
                  await supabaseAdmin.from("treasury_accounts").update({
                    balance: subMoney(Number(t.balance) || 0, numGrandTotal)
                  }).eq("id", validTr);
                }
              }
            }

            // Auto-post live journal entry for sales return & recompute original invoice (N7)
            if (sret?.id) {
              await autoPostDocumentJournal("sales_return", sret, mappedItems, validOrgId || getTenantOrgIdFallback(), validBranchId || getTenantBranchIdFallback() || "");
              if (validOriginalInvId) {
                await recomputeSingleInvoiceFromDB(supabaseAdmin, "sales", validOriginalInvId);
              }
              await syncStoredBalancesFromJournal(supabaseAdmin);
            }
          } catch (sretPostErr) {
            try { await supabaseAdmin.from("stock_movements").delete().eq("reference_id", sret.id); } catch {}
            try { await supabaseAdmin.from("sales_return_items").delete().eq("sales_return_id", sret.id); } catch {}
            try { await supabaseAdmin.from("sales_returns").delete().eq("id", sret.id); } catch {}
            if (seqAllocSret.allocatedByCounter) {
              await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                organizationId: validOrgId,
                prefix: "SRET",
                fiscalYear: seqAllocSret.fiscalYear,
                documentNumber: finalReturnNum,
              });
            }
            throw sretPostErr;
          }

          const mappedRet = mapSalesReturn(sret, mappedItems);
          if (sret?.id) {
            await recordAuditLog({
              entityType: "sales_return",
              entityId: sret.id,
              action: "post",
              summary: `مرتجع مبيعات رقم ${sret.return_number} — ${sret.customer_name} (${numGrandTotal})`,
              after: mappedRet,
              organizationId: validOrgId,
            });
          }
          return noCacheResponse({ success: true, data: mappedRet });
        }

        case "delete_sales_return": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid sales return ID is required" }, 400);

          const [{ data: prevSRet }, { data: oldSRetItems }, { data: oldSRetMovs }] = await Promise.all([
            supabaseAdmin
              .from("sales_returns")
              .select("id, original_invoice_id, return_number, warehouse_id")
              .eq("id", validId)
              .maybeSingle(),
            supabaseAdmin
              .from("sales_return_items")
              .select("product_id, warehouse_id, quantity")
              .eq("sales_return_id", validId),
            supabaseAdmin
              .from("stock_movements")
              .select("product_id, warehouse_id, quantity")
              .eq("reference_id", validId),
          ]);

          const revSources =
            oldSRetItems && oldSRetItems.length > 0
              ? oldSRetItems
              : (oldSRetMovs || []).map((m: any) => ({
                  product_id: m.product_id,
                  warehouse_id: m.warehouse_id,
                  quantity: Math.abs(Number(m.quantity) || 0),
                }));

          const affectedSretPairs: Array<{ pid: string; wid: string }> = [];
          for (const it of revSources) {
            const effWh = it.warehouse_id || prevSRet?.warehouse_id || getTenantWarehouseIdFallback();
            if (it.product_id && effWh) {
              const { data: currStock } = await supabaseAdmin
                .from("product_warehouse_stock")
                .select("quantity")
                .eq("product_id", it.product_id)
                .eq("warehouse_id", effWh)
                .maybeSingle();
              const revertedQty = (Number(currStock?.quantity) || 0) - (Number(it.quantity) || 0);
              const { error: revStockErr } = await supabaseAdmin
                .from("product_warehouse_stock")
                .upsert([{ product_id: it.product_id, warehouse_id: effWh, quantity: revertedQty }], { onConflict: "product_id,warehouse_id" });
              if (revStockErr) throw revStockErr;
              affectedSretPairs.push({ pid: it.product_id, wid: effWh });
            }
          }

          await supabaseAdmin.from("sales_return_items").delete().eq("sales_return_id", validId);
          await supabaseAdmin.from("stock_movements").delete().eq("reference_id", validId);
          await supabaseAdmin.from("sales_returns").delete().eq("id", validId);

          const { data: oldJEs } = await supabaseAdmin.from("journal_entries").select("id").eq("reference_id", validId);
          if (oldJEs && oldJEs.length > 0) {
            await deleteJournalEntriesByIdsAtomic(supabaseAdmin, oldJEs.map((j: any) => j.id));
          }

          for (const pair of affectedSretPairs) {
            await recalculateProductStockMovementRunningBalances(pair.pid, pair.wid);
          }

          if (prevSRet?.original_invoice_id) {
            await recomputeSingleInvoiceFromDB(supabaseAdmin, "sales", prevSRet.original_invoice_id);
          }
          await syncStoredBalancesFromJournal(supabaseAdmin);
          await recordAuditLog({
            entityType: "sales_return",
            entityId: validId,
            action: "delete",
            summary: `حذف مرتجع مبيعات: ${prevSRet?.return_number || validId}`,
            before: prevSRet || { id: validId },
            after: null,
          });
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
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());
          const validBranchId = cleanUUID(branchId, getTenantBranchIdFallback());
          const validWhId = cleanUUID(warehouseId, getTenantWarehouseIdFallback());
          const validSuppId = cleanUUID(supplierId, null);

          let existingPurchaseRow: any = null;
          if (validId) {
            const { data: exPRow } = await supabaseAdmin
              .from("purchase_invoices")
              .select("*")
              .eq("id", validId)
              .maybeSingle();
            existingPurchaseRow = exPRow;
          }

          const existingPTypeMatch = /\[TYPE:([^\]]+)\]/.exec(existingPurchaseRow?.notes || "");
          const existingPType = existingPTypeMatch ? existingPTypeMatch[1] : undefined;
          const pType = invoiceType || existingPType || "purchase_invoice";

          const purDate = date || new Date().toISOString().split("T")[0];
          let finalInvoiceNumber = (invoiceNumber || existingPurchaseRow?.invoice_number || "").trim();
          const numPrefix: DocumentPrefix = pType === "purchase_order" ? "PO" : "PINV";
          let seqAllocPurch: { documentNumber: string; fiscalYear: number; allocatedByCounter: boolean } | null = null;
          if (!existingPurchaseRow) {
            seqAllocPurch = await resolveSequentialDocumentNumberAtomic(supabaseAdmin, {
              organizationId: validOrgId,
              prefix: numPrefix,
              dateStr: purDate,
              requestedNumber: finalInvoiceNumber,
            });
            finalInvoiceNumber = seqAllocPurch.documentNumber;
          }

          const cleanRawPNotes = String(notes || "").replace(/\[TYPE:[^\]]*\]/g, "").replace(/\[DISC:[^\]]*\]/g, "").trim();
          const taggedNotes = `[TYPE:${pType}][DISC:${discountType || "percentage"}:${Number(discountValue) || 0}] ${cleanRawPNotes}`.trim();

          const initialPaidOnPurchase =
            pType === "purchase_order"
              ? 0
              : Math.min(
                roundMoney(grandTotal),
                Math.max(
                  0,
                  status === "paid" && roundMoney(paidAmount) <= 0
                    ? roundMoney(grandTotal)
                    : roundMoney(paidAmount)
                )
              );
          const resolvedPurchPaid = existingPurchaseRow ? roundMoney(paidAmount) : initialPaidOnPurchase;
          const resolvedPurchDue = existingPurchaseRow
            ? roundMoney(dueAmount)
            : Math.max(0, subMoney(roundMoney(grandTotal), resolvedPurchPaid));
          const resolvedPurchStatus = existingPurchaseRow
            ? status || "unpaid"
            : pType === "purchase_order"
              ? status || "draft"
              : resolvedPurchDue <= 0.01 && roundMoney(grandTotal) > 0
                ? "paid"
                : resolvedPurchPaid > 0.01
                  ? "partially_paid"
                  : status === "draft"
                    ? "draft"
                    : "unpaid";

          const insertRow: any = sanitizeRowForTable("purchase_invoices", {
            id: validId || undefined,
            organization_id: validOrgId,
            branch_id: validBranchId,
            invoice_number: finalInvoiceNumber,
            supplier_invoice_ref: supplierInvoiceRef || null,
            date: purDate,
            due_date: dueDate || purDate,
            supplier_id: validSuppId,
            supplier_name: supplierName || "مورد",
            supplier_tax_number: supplierTaxNumber || null,
            warehouse_id: validWhId,
            status: resolvedPurchStatus,
            subtotal: roundMoney(subtotal),
            discount_total: roundMoney(discountTotal),
            tax_total: roundMoney(taxTotal),
            grand_total: roundMoney(grandTotal),
            paid_amount: resolvedPurchPaid,
            returned_amount: roundMoney(existingPurchaseRow?.returned_amount || 0),
            initial_paid_amount: existingPurchaseRow ? extractInitialPaidOnInvoice(existingPurchaseRow, "purchase") : initialPaidOnPurchase,
            due_amount: resolvedPurchDue,
            notes: taggedNotes || null,
            created_by: createdBy || null,
          });

          let pinv: any = null;
          const mappedItems: any[] = [];
          try {
            let pInvRes = await supabaseAdmin
              .from("purchase_invoices")
              .upsert([insertRow], { onConflict: "id" })
              .select()
              .single();
            if (pInvRes.error && isMissingTableOrColumnErr(pInvRes.error)) {
              const legacyRow = { ...insertRow };
              delete legacyRow.returned_amount;
              delete legacyRow.initial_paid_amount;
              pInvRes = await supabaseAdmin.from("purchase_invoices").upsert([legacyRow], { onConflict: "id" }).select().single();
            }
            pinv = pInvRes.data;
            if (pInvRes.error) throw pInvRes.error;

          if (validId && pinv?.id) {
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

                await recalculateProductStockMovementRunningBalances(effectivePId, effectiveWId);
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
            await autoPostDocumentJournal("purchase_invoice", pinv, mappedItems, validOrgId || getTenantOrgIdFallback(), validBranchId || getTenantBranchIdFallback() || "");
            if (existingPurchaseRow) {
              const recomputed = await recomputeSingleInvoiceFromDB(supabaseAdmin, "purchase", pinv.id);
              if (recomputed) {
                pinv.paid_amount = recomputed.paidAmount;
                pinv.returned_amount = recomputed.returnedAmount;
                pinv.due_amount = recomputed.dueAmount;
                pinv.status = recomputed.status;
              }
            }
            await syncStoredBalancesFromJournal(supabaseAdmin);
          }
          } catch (purchPostErr) {
            if (!existingPurchaseRow) {
              if (pinv?.id) {
                try { await supabaseAdmin.from("stock_movements").delete().eq("reference_id", pinv.id); } catch {}
                try { await supabaseAdmin.from("purchase_invoice_items").delete().eq("purchase_invoice_id", pinv.id); } catch {}
                try { await supabaseAdmin.from("purchase_invoices").delete().eq("id", pinv.id); } catch {}
              }
              if (seqAllocPurch?.allocatedByCounter) {
                await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                  organizationId: validOrgId,
                  prefix: numPrefix,
                  fiscalYear: seqAllocPurch.fiscalYear,
                  documentNumber: finalInvoiceNumber,
                });
              }
            }
            throw purchPostErr;
          }

          const mappedPInv = mapPurchaseInvoice(pinv, mappedItems);
          await recordAuditLog({
            entityType: "purchase_invoice",
            entityId: pinv.id,
            action: existingPurchaseRow ? "update" : pType === "purchase_order" ? "create" : "post",
            summary: `${pType === "purchase_order" ? "أمر شراء" : "فاتورة مشتريات"} رقم ${pinv.invoice_number} — ${pinv.supplier_name} (${Number(pinv.grand_total) || 0})`,
            before: existingPurchaseRow || null,
            after: mappedPInv,
            organizationId: validOrgId,
          });
          return noCacheResponse({ success: true, data: mappedPInv });
        }

        case "delete_purchase_invoice": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid purchase invoice ID is required" }, 400);

          const { data: delPRow } = await supabaseAdmin
            .from("purchase_invoices")
            .select("id, notes, supplier_id, warehouse_id, status, due_amount")
            .eq("id", validId)
            .maybeSingle();

          const [{ data: linkedPurchAllocs }, { data: linkedPurchReturns }] = await Promise.all([
            supabaseAdmin
              .from("voucher_allocations")
              .select("id")
              .in("voucher_type", ["cash_payment", "payment"])
              .eq("invoice_id", validId)
              .limit(1),
            supabaseAdmin
              .from("purchase_returns")
              .select("id, status")
              .eq("original_invoice_id", validId),
          ]);
          const hasActivePurchRet = (linkedPurchReturns || []).some((r: any) => String(r?.status || "completed") !== "cancelled");
          if ((linkedPurchAllocs && linkedPurchAllocs.length > 0) || hasActivePurchRet) {
            throw new ArabicBusinessError(
              "لا يمكن حذف الفاتورة لوجود سندات أو مرتجعات مرتبطة بها — احذفها أولاً",
              400,
              "INVOICE_HAS_LINKED_DOCS"
            );
          }

          const isDeletingPO = Boolean(delPRow?.notes && delPRow.notes.includes("[TYPE:purchase_order]"));

          const { data: oldItems } = await supabaseAdmin
            .from("purchase_invoice_items")
            .select("product_id, warehouse_id, quantity")
            .eq("purchase_invoice_id", validId);

          const affectedPurchPairs: Array<{ pid: string; wid: string }> = [];
          if (!isDeletingPO && oldItems && oldItems.length > 0) {
            for (const it of oldItems) {
              const effWh = it.warehouse_id || delPRow?.warehouse_id || getTenantWarehouseIdFallback();
              if (it.product_id && effWh) {
                const { data: currStock } = await supabaseAdmin
                  .from("product_warehouse_stock")
                  .select("quantity")
                  .eq("product_id", it.product_id)
                  .eq("warehouse_id", effWh)
                  .maybeSingle();

                const revertedQty = (Number(currStock?.quantity) || 0) - Number(it.quantity);
                const { error: revPurErr } = await supabaseAdmin
                  .from("product_warehouse_stock")
                  .upsert([{
                    product_id: it.product_id,
                    warehouse_id: effWh,
                    quantity: revertedQty,
                  }], { onConflict: "product_id,warehouse_id" });
                if (revPurErr) throw revPurErr;
                affectedPurchPairs.push({ pid: it.product_id, wid: effWh });
              }
            }
          }

          await supabaseAdmin.from("purchase_invoice_items").delete().eq("purchase_invoice_id", validId);
          await supabaseAdmin.from("stock_movements").delete().eq("reference_id", validId);

          const { data: oldJEs } = await supabaseAdmin.from("journal_entries").select("id").eq("reference_id", validId);
          if (oldJEs && oldJEs.length > 0) {
            await deleteJournalEntriesByIdsAtomic(supabaseAdmin, oldJEs.map((j: any) => j.id));
          }

          const { error: delErr } = await supabaseAdmin.from("purchase_invoices").delete().eq("id", validId);
          if (delErr) throw delErr;

          for (const pair of affectedPurchPairs) {
            await recalculateProductStockMovementRunningBalances(pair.pid, pair.wid);
          }
          await syncStoredBalancesFromJournal(supabaseAdmin);
          await recordAuditLog({
            entityType: "purchase_invoice",
            entityId: validId,
            action: "delete",
            summary: `حذف فاتورة مشتريات / أمر شراء (${validId})`,
            before: delPRow || null,
          });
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
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback()) || getTenantOrgIdFallback();
          const validBranchId = cleanUUID(branchId, getTenantBranchIdFallback());
          const validWhId = cleanUUID(warehouseId, getTenantWarehouseIdFallback());
          const validSuppId = cleanUUID(supplierId, null);
          const validOriginalInvId = cleanUUID(originalInvoiceId, null);
          const numGrandTotal = roundMoney(grandTotal);

          // N7: Validate return quantity against original purchase invoice minus prior returns
          if (validOriginalInvId) {
            const { data: origInv } = await supabaseAdmin
              .from("purchase_invoices")
              .select("id, invoice_number, notes, supplier_id")
              .eq("id", validOriginalInvId)
              .maybeSingle();
            if (!origInv) {
              throw new ArabicBusinessError("فاتورة المشتريات الأصلية غير موجودة.", 400, "ORIGINAL_INVOICE_NOT_FOUND");
            }
            if (origInv.notes && origInv.notes.includes("[TYPE:purchase_order]")) {
              throw new ArabicBusinessError("لا يمكن عمل مرتجع مشتريات على أمر شراء غير مفوتر.", 400, "CANNOT_RETURN_PO");
            }
            const [{ data: origItems }, { data: priorReturns }] = await Promise.all([
              supabaseAdmin.from("purchase_invoice_items").select("product_id, product_name, quantity").eq("purchase_invoice_id", validOriginalInvId),
              supabaseAdmin.from("purchase_returns").select("id").eq("original_invoice_id", validOriginalInvId),
            ]);
            const priorReturnIds = (priorReturns || []).map((r: any) => r.id).filter((rid: string) => !validId || rid !== validId);
            let priorRetItems: any[] = [];
            if (priorReturnIds.length > 0) {
              const { data: pri } = await supabaseAdmin
                .from("purchase_return_items")
                .select("product_id, quantity")
                .in("purchase_return_id", priorReturnIds);
              priorRetItems = pri || [];
            }
            const boughtByProd = new Map<string, number>();
            for (const oi of origItems || []) {
              if (!oi.product_id) continue;
              boughtByProd.set(oi.product_id, (boughtByProd.get(oi.product_id) || 0) + (Number(oi.quantity) || 0));
            }
            const returnedByProd = new Map<string, number>();
            for (const pi of priorRetItems) {
              if (!pi.product_id) continue;
              returnedByProd.set(pi.product_id, (returnedByProd.get(pi.product_id) || 0) + (Number(pi.quantity) || 0));
            }
            const requestedByProd = new Map<string, { qty: number; name: string }>();
            for (const it of items || []) {
              const pid = cleanUUID(it.productId || it.product_id, null);
              if (!pid) continue;
              const cur = requestedByProd.get(pid) || { qty: 0, name: it.productName || "صنف" };
              cur.qty += Number(it.quantity) || 0;
              requestedByProd.set(pid, cur);
            }
            for (const [pid, reqInfo] of requestedByProd.entries()) {
              const boughtQty = boughtByProd.get(pid) || 0;
              const alreadyRet = returnedByProd.get(pid) || 0;
              const remainingReturnable = Math.max(0, boughtQty - alreadyRet);
              if (boughtQty <= 0) {
                throw new ArabicBusinessError(
                  `الصنف "${reqInfo.name}" غير مدرج في فاتورة المشتريات الأصلية ${origInv.invoice_number}.`,
                  400,
                  "ITEM_NOT_IN_ORIGINAL_INVOICE"
                );
              }
              if (reqInfo.qty > remainingReturnable + 0.0001) {
                throw new ArabicBusinessError(
                  `الكمية المرتجعة من الصنف "${reqInfo.name}" (${reqInfo.qty}) تتجاوز الكمية المتاحة للإرجاع (${remainingReturnable}) من الفاتورة ${origInv.invoice_number}.`,
                  400,
                  "RETURN_QTY_EXCEEDS_INVOICE"
                );
              }
            }
          }

          const retDate = date || new Date().toISOString().split("T")[0];
          const seqAllocPret = await resolveSequentialDocumentNumberAtomic(supabaseAdmin, {
            organizationId: validOrgId,
            prefix: "PRET",
            dateStr: retDate,
            requestedNumber: (returnNumber || "").trim(),
          });
          const finalReturnNum = seqAllocPret.documentNumber;

          const insertRow: any = {
            organization_id: validOrgId,
            branch_id: validBranchId,
            return_number: finalReturnNum,
            original_invoice_id: validOriginalInvId,
            original_invoice_number: originalInvoiceNumber || null,
            date: retDate,
            supplier_id: validSuppId,
            supplier_name: supplierName || "مورد",
            warehouse_id: validWhId,
            subtotal: roundMoney(subtotal),
            tax_total: roundMoney(taxTotal),
            grand_total: numGrandTotal,
            refund_method: refundMethod || "supplier_balance",
            treasury_account_id: cleanUUID(treasuryAccountId, null),
            status: status || "completed",
            notes: notes || null,
            created_by: createdBy || null,
          };
          if (validId) insertRow.id = validId;

          const { data: pret, error: retErr } = await supabaseAdmin
            .from("purchase_returns")
            .insert([insertRow])
            .select()
            .single();
          if (retErr || !pret) {
            if (seqAllocPret.allocatedByCounter) {
              await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                organizationId: validOrgId,
                prefix: "PRET",
                fiscalYear: seqAllocPret.fiscalYear,
                documentNumber: finalReturnNum,
              });
            }
            throw retErr || new Error("Failed to insert purchase return");
          }

          const mappedItems: any[] = [];
          try {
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

                await recalculateProductStockMovementRunningBalances(it.product_id, it.warehouse_id);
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
            const validTreasury = cleanUUID(treasuryAccountId, getTenantTreasuryIdFallback());
            const { data: t } = await supabaseAdmin.from("treasury_accounts").select("balance").eq("id", validTreasury).single();
            if (t) {
              await supabaseAdmin.from("treasury_accounts").update({
                balance: (Number(t.balance) || 0) + numGrandTotal
              }).eq("id", validTreasury);
            }
          }

          // Auto-post live journal entry for purchase return
          if (pret?.id) {
            await autoPostDocumentJournal("purchase_return", pret, mappedItems, validOrgId || getTenantOrgIdFallback(), validBranchId || getTenantBranchIdFallback() || "");
          }

          // Auto-post live journal entry for purchase return & recompute original invoice (N7)
            if (pret?.id) {
              await autoPostDocumentJournal("purchase_return", pret, mappedItems, validOrgId || getTenantOrgIdFallback(), validBranchId || getTenantBranchIdFallback() || "");
              if (validOriginalInvId) {
                await recomputeSingleInvoiceFromDB(supabaseAdmin, "purchase", validOriginalInvId);
              }
              await syncStoredBalancesFromJournal(supabaseAdmin);
            }
          } catch (pretPostErr) {
            try { await supabaseAdmin.from("stock_movements").delete().eq("reference_id", pret.id); } catch {}
            try { await supabaseAdmin.from("purchase_return_items").delete().eq("purchase_return_id", pret.id); } catch {}
            try { await supabaseAdmin.from("purchase_returns").delete().eq("id", pret.id); } catch {}
            if (seqAllocPret.allocatedByCounter) {
              await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                organizationId: validOrgId,
                prefix: "PRET",
                fiscalYear: seqAllocPret.fiscalYear,
                documentNumber: finalReturnNum,
              });
            }
            throw pretPostErr;
          }

          const mappedPRet = mapPurchaseReturn(pret, mappedItems);
          if (pret?.id) {
            await recordAuditLog({
              entityType: "purchase_return",
              entityId: pret.id,
              action: "post",
              summary: `مرتجع مشتريات رقم ${pret.return_number} — ${pret.supplier_name} (${numGrandTotal})`,
              after: mappedPRet,
              organizationId: validOrgId,
            });
          }
          return noCacheResponse({ success: true, data: mappedPRet });
        }

        case "delete_purchase_return": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid purchase return ID is required" }, 400);

          const [{ data: prevPRet }, { data: oldPRetItems }, { data: oldPRetMovs }] = await Promise.all([
            supabaseAdmin
              .from("purchase_returns")
              .select("id, original_invoice_id, return_number, warehouse_id")
              .eq("id", validId)
              .maybeSingle(),
            supabaseAdmin
              .from("purchase_return_items")
              .select("product_id, warehouse_id, quantity")
              .eq("purchase_return_id", validId),
            supabaseAdmin
              .from("stock_movements")
              .select("product_id, warehouse_id, quantity")
              .eq("reference_id", validId),
          ]);

          const revPRetSources =
            oldPRetItems && oldPRetItems.length > 0
              ? oldPRetItems
              : (oldPRetMovs || []).map((m: any) => ({
                  product_id: m.product_id,
                  warehouse_id: m.warehouse_id,
                  quantity: Math.abs(Number(m.quantity) || 0),
                }));

          const affectedPretPairs: Array<{ pid: string; wid: string }> = [];
          for (const it of revPRetSources) {
            const effWh = it.warehouse_id || prevPRet?.warehouse_id || getTenantWarehouseIdFallback();
            if (it.product_id && effWh) {
              const { data: currStock } = await supabaseAdmin
                .from("product_warehouse_stock")
                .select("quantity")
                .eq("product_id", it.product_id)
                .eq("warehouse_id", effWh)
                .maybeSingle();
              const restoredQty = (Number(currStock?.quantity) || 0) + (Number(it.quantity) || 0);
              await supabaseAdmin
                .from("product_warehouse_stock")
                .upsert([{ product_id: it.product_id, warehouse_id: effWh, quantity: restoredQty }], { onConflict: "product_id,warehouse_id" });
              affectedPretPairs.push({ pid: it.product_id, wid: effWh });
            }
          }

          try {
            await supabaseAdmin.from("purchase_return_items").delete().eq("purchase_return_id", validId);
            await supabaseAdmin.from("purchase_returns").delete().eq("id", validId);
          } catch (e) {
            console.warn("purchase_returns delete skipped:", e);
          }
          await supabaseAdmin.from("stock_movements").delete().eq("reference_id", validId);

          for (const pair of affectedPretPairs) {
            await recalculateProductStockMovementRunningBalances(pair.pid, pair.wid);
          }

          // Clean up journal lines & entries
          const { data: oldJEs } = await supabaseAdmin.from("journal_entries").select("id").eq("reference_id", validId);
          if (oldJEs && oldJEs.length > 0) {
            await deleteJournalEntriesByIdsAtomic(supabaseAdmin, oldJEs.map((j: any) => j.id));
          }

          if (prevPRet?.original_invoice_id) {
            await recomputeSingleInvoiceFromDB(supabaseAdmin, "purchase", prevPRet.original_invoice_id);
          }
          await syncStoredBalancesFromJournal(supabaseAdmin);
          await recordAuditLog({
            entityType: "purchase_return",
            entityId: validId,
            action: "delete",
            summary: `حذف مرتجع مشتريات: ${validId}`,
            before: { id: validId },
            after: null,
          });
          return noCacheResponse({ success: true, id: validId });
        }

        // ==========================================
        // TREASURY ACCOUNTS (CREATE, UPDATE, DELETE)
        // ==========================================
        case "create_treasury_account": {
          const { id, organizationId, branchId, glAccountId, code, nameAr, nameEn, type, currency, balance, bankName, accountNumber, isDefault } = payload;
          const validId = cleanUUID(id, null);
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());
          const validBranchId = cleanUUID(branchId, getTenantBranchIdFallback());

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
          await recordAuditLog({
            entityType: "treasury_account",
            entityId: t.id,
            action: "create",
            summary: `إضافة حساب خزينة/بنك: ${t.name_ar} (${t.code})`,
            after: { id: t.id, code: t.code, nameAr: t.name_ar, type: t.type },
            organizationId: t.organization_id || validOrgId,
          });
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
          await recordAuditLog({
            entityType: "treasury_account",
            entityId: validId,
            action: "update",
            summary: `تحديث حساب خزينة/بنك: ${t.name_ar}`,
            after: { id: t.id, code: t.code, nameAr: t.name_ar },
            organizationId: t.organization_id || activeTenantOrgId,
          });
          return noCacheResponse({ success: true, data: mapTreasuryAccount(t) });
        }

        case "delete_treasury_account": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid treasury account ID is required" }, 400);

          const { data: prevT } = await supabaseAdmin.from("treasury_accounts").select("id, name_ar, code").eq("id", validId).maybeSingle();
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

          await recordAuditLog({
            entityType: "treasury_account",
            entityId: validId,
            action: "delete",
            summary: `حذف حساب خزينة/بنك: ${prevT?.name_ar || validId}`,
            before: prevT || { id: validId },
            after: null,
          });
          return noCacheResponse({ success: true, id: validId });
        }

        // ==========================================
        // CASH RECEIPTS (CREATE, UPDATE, DELETE) — Server-side JE + ledger balance sync
        // ==========================================
        case "create_cash_receipt": {
          const { id, organizationId, branchId, receiptNumber, date, treasuryAccountId, amount, currency, receivedFrom, customerId, creditAccountId, costCenterId, notes, createdBy, invoiceAllocations } = payload;
          const validId = cleanUUID(id, null);
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());
          const validBranchId = cleanUUID(branchId, getTenantBranchIdFallback());
          const validTreasuryId = cleanUUID(treasuryAccountId, getTenantTreasuryIdFallback());
          const validCustId = cleanUUID(customerId, null);
          const numAmount = roundMoney(amount);
          const rcpDate = date || new Date().toISOString().split("T")[0];

          const { data: treasRow } = await supabaseAdmin
            .from("treasury_accounts")
            .select("id, name_ar, type, gl_account_id, balance")
            .eq("id", validTreasuryId)
            .maybeSingle();
          if (!treasRow) {
            throw new ArabicBusinessError("الخزينة أو الحساب البنكي المختار غير موجود.", 400, "TREASURY_NOT_FOUND");
          }

          // Resolve valid credit account in tenant COA (leaf accounts only; fallback to 1102001 Customers)
          const { data: rcpAccounts } = await supabaseAdmin.from("accounts").select("id, code, parent_id, type");
          const allRcpAccs = rcpAccounts || [];
          let validCreditAccId = cleanUUID(creditAccountId, null);
          if (validCreditAccId) {
            const accMatch = allRcpAccs.find((a: any) => a.id === validCreditAccId);
            if (!accMatch || !isLeafAccount(accMatch, allRcpAccs)) validCreditAccId = null;
          }
          if (!validCreditAccId) {
            const resolved = resolveLeafAccountByPriority(
              allRcpAccs,
              validCustId ? ["1102001", "1120", "1102"] : ["4101001", "1102001"],
              validCustId ? "assets" : "revenue"
            );
            validCreditAccId = resolved?.id || null;
          }

          const rawAllocList: InvoiceAllocationEntry[] = Array.isArray(invoiceAllocations) ? invoiceAllocations : [];
          const validatedAllocs = await validateVoucherAllocations(supabaseAdmin, {
            voucherType: "cash_receipt",
            voucherId: null,
            voucherAmount: numAmount,
            allocations: rawAllocList,
          });

          const seqAllocRcp = await resolveSequentialDocumentNumberAtomic(supabaseAdmin, {
            organizationId: validOrgId,
            prefix: "RCP",
            dateStr: rcpDate,
            requestedNumber: (receiptNumber || "").trim(),
          });
          const finalReceiptNum = seqAllocRcp.documentNumber;

          const cleanNotes = stripAllocTagFromNotes(notes);

          const insertRow: any = {
            organization_id: validOrgId,
            branch_id: validBranchId,
            receipt_number: finalReceiptNum,
            date: rcpDate,
            treasury_account_id: validTreasuryId,
            amount: numAmount,
            currency: currency || "EGP",
            received_from: receivedFrom || "عميل / جهة توريد",
            customer_id: validCustId,
            credit_account_id: validCreditAccId,
            cost_center_id: cleanUUID(costCenterId, null),
            notes: cleanNotes,
            created_by: createdBy || null,
          };
          if (validId) insertRow.id = validId;

          const { data: rcp, error: rcpErr } = await supabaseAdmin
            .from("cash_receipts")
            .insert([insertRow])
            .select()
            .single();

          if (rcpErr) {
            if (seqAllocRcp.allocatedByCounter) {
              await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                organizationId: validOrgId,
                prefix: "RCP",
                fiscalYear: seqAllocRcp.fiscalYear,
                documentNumber: finalReceiptNum,
              });
            }
            throw rcpErr;
          }

          let mappedJE: any = null;
          let appliedAllocs = false;
          const mappedRcp = mapCashReceipt(rcp, validatedAllocs);
          try {
            mappedJE = await postVoucherJournal("cash_receipt", rcp, validOrgId || getTenantOrgIdFallback(), validBranchId || getTenantBranchIdFallback() || "");
            if (validatedAllocs.length > 0) {
              await persistVoucherAllocationsAndRecomputeInvoices(supabaseAdmin, {
                organizationId: validOrgId || activeTenantOrgId,
                voucherType: "cash_receipt",
                voucherId: rcp.id,
                allocations: validatedAllocs,
              });
              appliedAllocs = true;
            }
            await syncStoredBalancesFromJournal(supabaseAdmin);
            await recordAuditLog({
              entityType: "cash_receipt",
              entityId: rcp.id,
              action: "create",
              summary: `سند قبض رقم ${rcp.receipt_number} بمبلغ ${numAmount} من ${rcp.received_from}`,
              after: mappedRcp,
              organizationId: validOrgId,
            });
          } catch (postErr) {
            if (appliedAllocs) {
              await persistVoucherAllocationsAndRecomputeInvoices(supabaseAdmin, {
                organizationId: validOrgId || activeTenantOrgId,
                voucherType: "cash_receipt",
                voucherId: rcp.id,
                allocations: [],
                previousInvoiceIds: validatedAllocs.map((a) => a.invoiceId),
              }).catch(() => { });
            }
            if (mappedJE?.id) {
              await deleteJournalEntriesByIdsAtomic(supabaseAdmin, [mappedJE.id]);
            }
            if (rcp?.id) {
              await supabaseAdmin.from("cash_receipts").delete().eq("id", rcp.id);
            }
            if (seqAllocRcp.allocatedByCounter) {
              await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                organizationId: validOrgId,
                prefix: "RCP",
                fiscalYear: seqAllocRcp.fiscalYear,
                documentNumber: finalReceiptNum,
              });
            }
            throw postErr;
          }

          return noCacheResponse({ success: true, data: mappedRcp, journalEntry: mappedJE });
        }

        case "update_cash_receipt": {
          const { id, receiptNumber, date, treasuryAccountId, amount, currency, receivedFrom, customerId, creditAccountId, costCenterId, notes, invoiceAllocations } = payload;
          const validId = cleanUUID(id, null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid cash receipt ID is required" }, 400);

          const { data: prevRcp } = await supabaseAdmin.from("cash_receipts").select("*").eq("id", validId).maybeSingle();
          if (!prevRcp) return noCacheResponse({ success: false, message: "سند القبض غير موجود" }, 404);
          const prevAllocsMap = await fetchVoucherAllocationsMap(supabaseAdmin, "cash_receipt", [prevRcp]);
          const prevAllocs = prevAllocsMap[validId] || [];

          const nextAmount = amount !== undefined ? roundMoney(amount) : roundMoney(prevRcp.amount);
          const nextRawAllocs = invoiceAllocations !== undefined ? invoiceAllocations : prevAllocs;
          const validatedAllocs = await validateVoucherAllocations(supabaseAdmin, {
            voucherType: "cash_receipt",
            voucherId: validId,
            voucherAmount: nextAmount,
            allocations: Array.isArray(nextRawAllocs) ? nextRawAllocs : [],
          });

          const updateRow: any = {};
          if (receiptNumber !== undefined) updateRow.receipt_number = receiptNumber;
          if (date !== undefined) updateRow.date = date;
          if (treasuryAccountId !== undefined) {
            const nextTrId = cleanUUID(treasuryAccountId, getTenantTreasuryIdFallback());
            const { data: treasRow } = await supabaseAdmin.from("treasury_accounts").select("id").eq("id", nextTrId).maybeSingle();
            if (!treasRow) throw new ArabicBusinessError("الخزينة أو الحساب البنكي المختار غير موجود.", 400, "TREASURY_NOT_FOUND");
            updateRow.treasury_account_id = nextTrId;
          }
          if (amount !== undefined) updateRow.amount = nextAmount;
          if (currency !== undefined) updateRow.currency = currency;
          if (receivedFrom !== undefined) updateRow.received_from = receivedFrom;
          if (customerId !== undefined) updateRow.customer_id = cleanUUID(customerId, null);
          if (creditAccountId !== undefined) updateRow.credit_account_id = cleanUUID(creditAccountId, null);
          if (costCenterId !== undefined) updateRow.cost_center_id = cleanUUID(costCenterId, null);
          updateRow.notes = stripAllocTagFromNotes(notes !== undefined ? notes : prevRcp?.notes);

          const { data: rcp, error: rcpErr } = await supabaseAdmin
            .from("cash_receipts")
            .update(updateRow)
            .eq("id", validId)
            .select()
            .single();

          if (rcpErr) throw rcpErr;

          await persistVoucherAllocationsAndRecomputeInvoices(supabaseAdmin, {
            organizationId: rcp.organization_id || activeTenantOrgId,
            voucherType: "cash_receipt",
            voucherId: validId,
            allocations: validatedAllocs,
            previousInvoiceIds: prevAllocs.map((a) => a.invoiceId),
          });

          const mappedJE = await postVoucherJournal(
            "cash_receipt",
            rcp,
            rcp.organization_id || getTenantOrgIdFallback(),
            rcp.branch_id || getTenantBranchIdFallback() || ""
          );
          await syncStoredBalancesFromJournal(supabaseAdmin);
          const mappedRcp = mapCashReceipt(rcp, validatedAllocs);
          await recordAuditLog({
            entityType: "cash_receipt",
            entityId: validId,
            action: "update",
            summary: `تعديل سند قبض رقم ${rcp.receipt_number} (${Number(rcp.amount) || 0})`,
            before: mapCashReceipt(prevRcp, prevAllocs),
            after: mappedRcp,
          });
          return noCacheResponse({ success: true, data: mappedRcp, journalEntry: mappedJE });
        }

        case "delete_cash_receipt": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid cash receipt ID is required" }, 400);

          const { data: prevRcp } = await supabaseAdmin.from("cash_receipts").select("*").eq("id", validId).maybeSingle();
          const prevAllocsMap = prevRcp ? await fetchVoucherAllocationsMap(supabaseAdmin, "cash_receipt", [prevRcp]) : {};
          const prevAllocs = prevAllocsMap[validId] || [];

          const { data: oldJEs } = await supabaseAdmin.from("journal_entries").select("id").eq("reference_id", validId);
          if (oldJEs && oldJEs.length > 0) {
            await deleteJournalEntriesByIdsAtomic(supabaseAdmin, oldJEs.map((j: any) => j.id));
          }

          const { error: delErr } = await supabaseAdmin.from("cash_receipts").delete().eq("id", validId);
          if (delErr) throw delErr;

          await persistVoucherAllocationsAndRecomputeInvoices(supabaseAdmin, {
            organizationId: prevRcp?.organization_id || activeTenantOrgId,
            voucherType: "cash_receipt",
            voucherId: validId,
            allocations: [],
            previousInvoiceIds: prevAllocs.map((a) => a.invoiceId),
          });

          await syncStoredBalancesFromJournal(supabaseAdmin);
          await recordAuditLog({
            entityType: "cash_receipt",
            entityId: validId,
            action: "delete",
            summary: `حذف سند قبض رقم ${prevRcp?.receipt_number || validId}`,
            before: mapCashReceipt(prevRcp, prevAllocs),
          });
          return noCacheResponse({ success: true, id: validId });
        }

        // ==========================================
        // CASH PAYMENTS (CREATE, UPDATE, DELETE) — Server-side JE + ledger balance sync
        // ==========================================
        case "create_cash_payment": {
          const { id, organizationId, branchId, paymentNumber, date, treasuryAccountId, amount, currency, paidTo, supplierId, debitAccountId, costCenterId, notes, createdBy, invoiceAllocations, allowNegativeOverride } = payload;
          const validId = cleanUUID(id, null);
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());
          const validBranchId = cleanUUID(branchId, getTenantBranchIdFallback());
          const validTreasuryId = cleanUUID(treasuryAccountId, getTenantTreasuryIdFallback());
          const validSuppId = cleanUUID(supplierId, null);
          const numAmount = Number(amount) || 0;
          const payDate = date || new Date().toISOString().split("T")[0];

          const [{ data: treasRow }, policies, ledgerState] = await Promise.all([
            supabaseAdmin.from("treasury_accounts").select("id, name_ar, type, gl_account_id, balance").eq("id", validTreasuryId).maybeSingle(),
            getTenantBusinessPolicies(validOrgId || activeTenantOrgId),
            syncStoredBalancesFromJournal(supabaseAdmin),
          ]);
          if (!treasRow) {
            throw new ArabicBusinessError("الخزينة أو الحساب البنكي المختار غير موجود.", 400, "TREASURY_NOT_FOUND");
          }
          const availableTreasBal = ledgerState.treasuryBalances[treasRow.id] ?? (Number(treasRow.balance) || 0);
          if (numAmount > availableTreasBal + 0.0001 && !policies.allowNegativeTreasury && !allowNegativeOverride) {
            throw new ArabicBusinessError(
              `رصيد الخزينة / البنك (${treasRow.name_ar}) هو ${availableTreasBal.toFixed(2)} ولا يكفي لصرف مبلغ ${numAmount.toFixed(2)}.`,
              400,
              "INSUFFICIENT_TREASURY_BALANCE"
            );
          }

          // Resolve valid debit account in tenant COA (leaf accounts only; fallback to 2101001 Suppliers or 5202001/5201001 Expense)
          const { data: payAccounts } = await supabaseAdmin.from("accounts").select("id, code, parent_id, type");
          const allPayAccs = payAccounts || [];
          let validDebitAccId = cleanUUID(debitAccountId, null);
          if (validDebitAccId) {
            const accMatch = allPayAccs.find((a: any) => a.id === validDebitAccId);
            if (!accMatch || !isLeafAccount(accMatch, allPayAccs)) validDebitAccId = null;
          }
          if (!validDebitAccId) {
            const resolved = resolveLeafAccountByPriority(
              allPayAccs,
              validSuppId ? ["2101001", "2110", "2101"] : ["5201001", "5202001", "5201", "2101001"],
              validSuppId ? "liabilities" : "expense"
            );
            validDebitAccId = resolved?.id || null;
          }

          const rawAllocList: InvoiceAllocationEntry[] = Array.isArray(invoiceAllocations) ? invoiceAllocations : [];
          const validatedAllocs = await validateVoucherAllocations(supabaseAdmin, {
            voucherType: "cash_payment",
            voucherId: null,
            voucherAmount: roundMoney(numAmount),
            allocations: rawAllocList,
          });

          const seqAllocPay = await resolveSequentialDocumentNumberAtomic(supabaseAdmin, {
            organizationId: validOrgId,
            prefix: "PAY",
            dateStr: payDate,
            requestedNumber: (paymentNumber || "").trim(),
          });
          const finalPayNum = seqAllocPay.documentNumber;

          const cleanNotes = stripAllocTagFromNotes(notes);

          const insertRow: any = {
            organization_id: validOrgId,
            branch_id: validBranchId,
            payment_number: finalPayNum,
            date: payDate,
            treasury_account_id: validTreasuryId,
            amount: roundMoney(numAmount),
            currency: currency || "EGP",
            paid_to: paidTo || "مورد / جهة صرف",
            supplier_id: validSuppId,
            debit_account_id: validDebitAccId,
            cost_center_id: cleanUUID(costCenterId, null),
            notes: cleanNotes,
            created_by: createdBy || null,
          };
          if (validId) insertRow.id = validId;

          const { data: pay, error: payErr } = await supabaseAdmin
            .from("cash_payments")
            .insert([insertRow])
            .select()
            .single();

          if (payErr) {
            if (seqAllocPay.allocatedByCounter) {
              await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                organizationId: validOrgId,
                prefix: "PAY",
                fiscalYear: seqAllocPay.fiscalYear,
                documentNumber: finalPayNum,
              });
            }
            throw payErr;
          }

          let mappedJE: any = null;
          let appliedAllocs = false;
          const mappedPay = mapCashPayment(pay, validatedAllocs);
          try {
            mappedJE = await postVoucherJournal("cash_payment", pay, validOrgId || getTenantOrgIdFallback(), validBranchId || getTenantBranchIdFallback() || "");
            if (validatedAllocs.length > 0) {
              await persistVoucherAllocationsAndRecomputeInvoices(supabaseAdmin, {
                organizationId: validOrgId || activeTenantOrgId,
                voucherType: "cash_payment",
                voucherId: pay.id,
                allocations: validatedAllocs,
              });
              appliedAllocs = true;
            }
            await syncStoredBalancesFromJournal(supabaseAdmin);
            await recordAuditLog({
              entityType: "cash_payment",
              entityId: pay.id,
              action: "create",
              summary: `سند صرف رقم ${pay.payment_number} بمبلغ ${roundMoney(numAmount)} لصالح ${pay.paid_to}`,
              after: mappedPay,
              organizationId: validOrgId,
            });
          } catch (postErr) {
            if (appliedAllocs) {
              await persistVoucherAllocationsAndRecomputeInvoices(supabaseAdmin, {
                organizationId: validOrgId || activeTenantOrgId,
                voucherType: "cash_payment",
                voucherId: pay.id,
                allocations: [],
                previousInvoiceIds: validatedAllocs.map((a) => a.invoiceId),
              }).catch(() => { });
            }
            if (mappedJE?.id) {
              await deleteJournalEntriesByIdsAtomic(supabaseAdmin, [mappedJE.id]);
            }
            if (pay?.id) {
              await supabaseAdmin.from("cash_payments").delete().eq("id", pay.id);
            }
            if (seqAllocPay.allocatedByCounter) {
              await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                organizationId: validOrgId,
                prefix: "PAY",
                fiscalYear: seqAllocPay.fiscalYear,
                documentNumber: finalPayNum,
              });
            }
            throw postErr;
          }

          return noCacheResponse({ success: true, data: mappedPay, journalEntry: mappedJE });
        }

        case "update_cash_payment": {
          const { id, paymentNumber, date, treasuryAccountId, amount, currency, paidTo, supplierId, debitAccountId, costCenterId, notes, invoiceAllocations, allowNegativeOverride } = payload;
          const validId = cleanUUID(id, null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid cash payment ID is required" }, 400);

          const { data: prevPay } = await supabaseAdmin.from("cash_payments").select("*").eq("id", validId).maybeSingle();
          if (!prevPay) return noCacheResponse({ success: false, message: "سند الصرف غير موجود" }, 404);
          const prevAllocsMap = await fetchVoucherAllocationsMap(supabaseAdmin, "cash_payment", [prevPay]);
          const prevAllocs = prevAllocsMap[validId] || [];

          const targetTrId = treasuryAccountId !== undefined ? cleanUUID(treasuryAccountId, getTenantTreasuryIdFallback()) : prevPay?.treasury_account_id;
          const targetAmt = amount !== undefined ? roundMoney(amount) : roundMoney(prevPay?.amount);
          const [{ data: treasRow }, policies, ledgerState] = await Promise.all([
            supabaseAdmin.from("treasury_accounts").select("id, name_ar, balance").eq("id", targetTrId).maybeSingle(),
            getTenantBusinessPolicies(prevPay?.organization_id || activeTenantOrgId),
            syncStoredBalancesFromJournal(supabaseAdmin),
          ]);
          if (!treasRow) throw new ArabicBusinessError("الخزينة أو الحساب البنكي المختار غير موجود.", 400, "TREASURY_NOT_FOUND");
          const existingSameTrRefund = prevPay && prevPay.treasury_account_id === targetTrId ? (Number(prevPay.amount) || 0) : 0;
          const availBal = (ledgerState.treasuryBalances[targetTrId] ?? (Number(treasRow.balance) || 0)) + existingSameTrRefund;
          if (targetAmt > availBal + 0.0001 && !policies.allowNegativeTreasury && !allowNegativeOverride) {
            throw new ArabicBusinessError(
              `رصيد الخزينة / البنك (${treasRow.name_ar}) هو ${availBal.toFixed(2)} ولا يكفي لصرف مبلغ ${targetAmt.toFixed(2)}.`,
              400,
              "INSUFFICIENT_TREASURY_BALANCE"
            );
          }

          const nextRawAllocs = invoiceAllocations !== undefined ? invoiceAllocations : prevAllocs;
          const validatedAllocs = await validateVoucherAllocations(supabaseAdmin, {
            voucherType: "cash_payment",
            voucherId: validId,
            voucherAmount: targetAmt,
            allocations: Array.isArray(nextRawAllocs) ? nextRawAllocs : [],
          });

          const updateRow: any = {};
          if (paymentNumber !== undefined) updateRow.payment_number = paymentNumber;
          if (date !== undefined) updateRow.date = date;
          if (treasuryAccountId !== undefined) updateRow.treasury_account_id = targetTrId;
          if (amount !== undefined) updateRow.amount = targetAmt;
          if (currency !== undefined) updateRow.currency = currency;
          if (paidTo !== undefined) updateRow.paid_to = paidTo;
          if (supplierId !== undefined) updateRow.supplier_id = cleanUUID(supplierId, null);
          if (debitAccountId !== undefined) updateRow.debit_account_id = cleanUUID(debitAccountId, null);
          if (costCenterId !== undefined) updateRow.cost_center_id = cleanUUID(costCenterId, null);
          updateRow.notes = stripAllocTagFromNotes(notes !== undefined ? notes : prevPay?.notes);

          const { data: pay, error: payErr } = await supabaseAdmin
            .from("cash_payments")
            .update(updateRow)
            .eq("id", validId)
            .select()
            .single();

          if (payErr) throw payErr;

          await persistVoucherAllocationsAndRecomputeInvoices(supabaseAdmin, {
            organizationId: pay.organization_id || activeTenantOrgId,
            voucherType: "cash_payment",
            voucherId: validId,
            allocations: validatedAllocs,
            previousInvoiceIds: prevAllocs.map((a) => a.invoiceId),
          });

          const mappedJE = await postVoucherJournal(
            "cash_payment",
            pay,
            pay.organization_id || getTenantOrgIdFallback(),
            pay.branch_id || getTenantBranchIdFallback() || ""
          );
          await syncStoredBalancesFromJournal(supabaseAdmin);
          const mappedPay = mapCashPayment(pay, validatedAllocs);
          await recordAuditLog({
            entityType: "cash_payment",
            entityId: validId,
            action: "update",
            summary: `تعديل سند صرف رقم ${pay.payment_number} (${Number(pay.amount) || 0})`,
            before: mapCashPayment(prevPay, prevAllocs),
            after: mappedPay,
          });
          return noCacheResponse({ success: true, data: mappedPay, journalEntry: mappedJE });
        }

        case "delete_cash_payment": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid cash payment ID is required" }, 400);

          const { data: prevPay } = await supabaseAdmin.from("cash_payments").select("*").eq("id", validId).maybeSingle();
          const prevAllocsMap = prevPay ? await fetchVoucherAllocationsMap(supabaseAdmin, "cash_payment", [prevPay]) : {};
          const prevAllocs = prevAllocsMap[validId] || [];

          const { data: oldJEs } = await supabaseAdmin.from("journal_entries").select("id").eq("reference_id", validId);
          if (oldJEs && oldJEs.length > 0) {
            await deleteJournalEntriesByIdsAtomic(supabaseAdmin, oldJEs.map((j: any) => j.id));
          }

          const { error: delErr } = await supabaseAdmin.from("cash_payments").delete().eq("id", validId);
          if (delErr) throw delErr;

          await persistVoucherAllocationsAndRecomputeInvoices(supabaseAdmin, {
            organizationId: prevPay?.organization_id || activeTenantOrgId,
            voucherType: "cash_payment",
            voucherId: validId,
            allocations: [],
            previousInvoiceIds: prevAllocs.map((a) => a.invoiceId),
          });

          await syncStoredBalancesFromJournal(supabaseAdmin);
          await recordAuditLog({
            entityType: "cash_payment",
            entityId: validId,
            action: "delete",
            summary: `حذف سند صرف رقم ${prevPay?.payment_number || validId}`,
            before: mapCashPayment(prevPay, prevAllocs),
          });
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
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());
          const validBranchId = cleanUUID(branchId, getTenantBranchIdFallback());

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
          const mappedCheck = mapCheck(chk);
          await recordAuditLog({
            entityType: "check_record",
            entityId: chk.id,
            action: "create",
            summary: `تسجيل شيك رقم ${chk.check_number} بمبلغ ${chk.amount} (${chk.party_name})`,
            after: mappedCheck,
            organizationId: chk.organization_id || activeTenantOrgId,
          });
          return noCacheResponse({ success: true, data: mappedCheck });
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
          const mappedCheck = mapCheck(chk);
          await recordAuditLog({
            entityType: "check_record",
            entityId: chk.id,
            action: "update",
            summary: `تعديل شيك رقم ${chk.check_number} بمبلغ ${chk.amount}`,
            after: mappedCheck,
            organizationId: chk.organization_id || activeTenantOrgId,
          });
          return noCacheResponse({ success: true, data: mappedCheck });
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

          const mappedCheck = mapCheck(chk);
          await recordAuditLog({
            entityType: "check_record",
            entityId: chk.id,
            action: "update",
            summary: `تعديل شيك رقم ${chk.check_number} بمبلغ ${chk.amount}`,
            after: mappedCheck,
            organizationId: chk.organization_id || activeTenantOrgId,
          });
          return noCacheResponse({ success: true, data: mappedCheck });
        }

        case "delete_check": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid check ID is required" }, 400);

          const { data: prevCheck } = await supabaseAdmin.from("check_records").select("id, check_number, amount, type").eq("id", validId).maybeSingle();
          const { data: oldCheckJEs } = await supabaseAdmin.from("journal_entries").select("id").eq("reference_id", validId);
          if (oldCheckJEs && oldCheckJEs.length > 0) {
            await deleteJournalEntriesByIdsAtomic(supabaseAdmin, oldCheckJEs.map((j: any) => j.id));
          }
          const { error: delErr } = await supabaseAdmin.from("check_records").delete().eq("id", validId);
          if (delErr) throw delErr;
          await syncStoredBalancesFromJournal(supabaseAdmin);

          await recordAuditLog({
            entityType: "check",
            entityId: validId,
            action: "delete",
            summary: `حذف شيك رقم: ${prevCheck?.check_number || validId}`,
            before: prevCheck || { id: validId },
            after: null,
          });
          return noCacheResponse({ success: true, id: validId });
        }

        // ==========================================
        // JOURNAL ENTRIES (CREATE, DELETE)
        // ==========================================
        case "create_journal_entry": {
          const { id, organizationId, branchId, entryNumber, date, referenceType, referenceId, description, lines, totalDebit, totalCredit, isBalanced, status, createdBy, allowUnlinkedInventoryLine } = payload;
          const validId = cleanUUID(id, null);
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());
          const validBranchId = cleanUUID(branchId, getTenantBranchIdFallback());
          const validRefId = cleanUUID(referenceId, null);
          const jeDate = date || new Date().toISOString().split("T")[0];
          let finalEntryNum = (entryNumber || "").trim();
          const effRefType = referenceType || "manual";

          // N5: Central leaf-account enforcement & Step 4 unlinked inventory check BEFORE any insert
          const { data: allAccs } = await supabaseAdmin.from("accounts").select("*");
          const accountsList = allAccs || [];
          if (Array.isArray(lines) && lines.length > 0) {
            assertLeafAccountsForJournalLines(lines, accountsList);
          }

          // Step 4 rule: Block manual journal entries hitting the Inventory control account (1103001/1103/1130)
          // unless explicitly linked to items/movements or system-generated.
          if (effRefType === "manual" && !allowUnlinkedInventoryLine && Array.isArray(lines)) {
            const invAccIds = new Set(
              accountsList
                .filter((a: any) => a.code === "1103001" || a.code === "1103" || a.code === "1130")
                .map((a: any) => a.id)
            );
            const hasUnlinkedInv = lines.some((l: any) => {
              const c = String(l.accountCode || l.account_code || "");
              const isInv = invAccIds.has(l.accountId) || c === "1103001" || c === "1103" || c === "1130";
              const linked = Boolean(validRefId) || /\[ITEM:[^\]]+\]/.test(`${l.description || ""} ${description || ""}`);
              return isInv && !linked && (Number(l.debit) > 0 || Number(l.credit) > 0);
            });
            if (hasUnlinkedInv) {
              throw new ArabicBusinessError(
                "لا يُسمح بقيد يدوي مباشر على حساب المخزون (1103001) بدون ربطه بأصناف أو حركات مخزنية — استخدم شاشة المخزون أو التسويات الجردية لضمان مطابقة الأستاذ العام.",
                400,
                "UNLINKED_INVENTORY_JE"
              );
            }
          }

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

          const seqAllocJe = await resolveSequentialDocumentNumberAtomic(supabaseAdmin, {
            organizationId: validOrgId,
            prefix: "JE",
            dateStr: jeDate,
            requestedNumber: finalEntryNum,
          });
          finalEntryNum = seqAllocJe.documentNumber;

          const pendingJeId = validId || generateId();
          const lineRows = (Array.isArray(lines) ? lines : []).map((l: any) => ({
            id: cleanUUID(l.id, generateId()),
            journal_entry_id: pendingJeId,
            account_id: cleanUUID(l.accountId, "00000000-0000-0000-0000-000000000101"),
            account_code: l.accountCode || "101",
            account_name: l.accountName || "حساب",
            debit: Number(l.debit) || 0,
            credit: Number(l.credit) || 0,
            cost_center_id: cleanUUID(l.costCenterId, null),
            description: l.description || null,
          }));

          let je: any;
          try {
            const res = await insertJournalEntryWithLinesAtomic(
              supabaseAdmin,
              {
                id: pendingJeId,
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
              },
              lineRows,
              "create_journal_entry"
            );
            je = res.entry;
          } catch (jeErr) {
            if (seqAllocJe.allocatedByCounter) {
              await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                organizationId: validOrgId,
                prefix: "JE",
                fiscalYear: seqAllocJe.fiscalYear,
                documentNumber: finalEntryNum,
              });
            }
            throw jeErr;
          }

          const mappedLines = lineRows.map((l: any) => ({
            id: l.id,
            accountId: l.account_id,
            accountCode: l.account_code,
            accountName: l.account_name,
            debit: l.debit,
            credit: l.credit,
            costCenterId: l.cost_center_id,
            description: l.description,
          }));

          const mappedJE = mapJournalEntry(je, mappedLines);
          await syncStoredBalancesFromJournal(supabaseAdmin);
          await recordAuditLog({
            entityType: "journal_entry",
            entityId: je.id,
            action: je.status === "cancelled" ? "cancel" : "post",
            summary: `قيد يومية رقم ${je.entry_number} (${je.total_debit}) — ${je.description}`,
            after: mappedJE,
            organizationId: validOrgId,
          });
          return noCacheResponse({ success: true, data: mappedJE });
        }

        case "delete_journal_entry": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid journal entry ID is required" }, 400);

          const { data: prevJE } = await supabaseAdmin.from("journal_entries").select("*").eq("id", validId).maybeSingle();
          await deleteJournalEntriesByIdsAtomic(supabaseAdmin, [validId]);

          await syncStoredBalancesFromJournal(supabaseAdmin);
          await recordAuditLog({
            entityType: "journal_entry",
            entityId: validId,
            action: "delete",
            summary: `حذف قيد يومية رقم ${prevJE?.entry_number || validId}`,
            before: prevJE || null,
          });
          return noCacheResponse({ success: true, id: validId });
        }

        case "update_journal_entry": {
          const { id, date, description, lines, totalDebit, totalCredit, isBalanced, status } = payload;
          const validId = cleanUUID(id, null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid journal entry ID is required" }, 400);

          if (lines && Array.isArray(lines) && lines.length > 0) {
            const { data: allAccs } = await supabaseAdmin.from("accounts").select("*");
            assertLeafAccountsForJournalLines(lines, allAccs || []);
          }

          const updateRow: any = {};
          if (date !== undefined) updateRow.date = date;
          if (description !== undefined) updateRow.description = description;
          if (totalDebit !== undefined) updateRow.total_debit = Number(totalDebit);
          if (totalCredit !== undefined) updateRow.total_credit = Number(totalCredit);
          if (isBalanced !== undefined) updateRow.is_balanced = Boolean(isBalanced);
          if (status !== undefined) updateRow.status = status;

          const lineRows =
            lines && Array.isArray(lines)
              ? lines.map((l: any) => ({
                  id: cleanUUID(l.id, generateId()),
                  journal_entry_id: validId,
                  account_id: cleanUUID(l.accountId, "00000000-0000-0000-0000-000000000101"),
                  account_code: l.accountCode || "101",
                  account_name: l.accountName || "حساب",
                  debit: Number(l.debit) || 0,
                  credit: Number(l.credit) || 0,
                  cost_center_id: cleanUUID(l.costCenterId, null),
                  description: l.description || null,
                }))
              : null;

          const je = await updateJournalEntryWithLinesAtomic(
            supabaseAdmin,
            validId,
            updateRow,
            lineRows,
            "update_journal_entry"
          );

          let mappedLines: any[] = [];
          if (lineRows !== null) {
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

          const mappedJE = mapJournalEntry(je, mappedLines);
          await syncStoredBalancesFromJournal(supabaseAdmin);
          return noCacheResponse({ success: true, data: mappedJE });
        }

        // ==========================================
        // ACCOUNTS / CHART OF ACCOUNTS (CREATE, UPDATE, DELETE)
        // ==========================================
        case "create_account": {
          const { id, organizationId, code, nameAr, nameEn, type, parentId, level, nature, balance, currency, isActive, isSystem } = payload;
          const validId = cleanUUID(id, null);
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());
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
          await recordAuditLog({
            entityType: "account",
            entityId: acc.id,
            action: "create",
            summary: `إضافة حساب: ${acc.code} ${acc.name_ar}`,
            after: { id: acc.id, code: acc.code, nameAr: acc.name_ar, type: acc.type },
            organizationId: acc.organization_id || validOrgId,
          });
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
          await recordAuditLog({
            entityType: "account",
            entityId: validId,
            action: "update",
            summary: `تحديث حساب: ${acc.code} ${acc.name_ar}`,
            after: { id: acc.id, code: acc.code, nameAr: acc.name_ar, isActive: acc.is_active },
            organizationId: acc.organization_id || activeTenantOrgId,
          });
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
          try {
            const { data: prevAcc } = await supabaseAdmin.from("accounts").select("id, code, name_ar").eq("id", validId).maybeSingle();
            const { error: delErr } = await supabaseAdmin.from("accounts").delete().eq("id", validId);
            if (delErr && delErr.code === "23503") {
              await supabaseAdmin.from("accounts").update({ is_active: false }).eq("id", validId);
              await recordAuditLog({
                entityType: "account",
                entityId: validId,
                action: "update",
                summary: `تعطيل حساب لوجود قيود مرتبطة: ${prevAcc?.code || validId}`,
                before: prevAcc || { id: validId },
                after: { id: validId, isActive: false },
              });
              return noCacheResponse({ success: true, id: validId, note: "Account deactivated due to foreign key references" });
            }
            if (delErr) throw delErr;
            await recordAuditLog({
              entityType: "account",
              entityId: validId,
              action: "delete",
              summary: `حذف حساب: ${prevAcc?.code || validId} ${prevAcc?.name_ar || ""}`.trim(),
              before: prevAcc || { id: validId },
              after: null,
            });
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
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());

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
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());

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
          const { organizationId, productId, warehouseId, movementType, referenceId, referenceNumber, date, quantity, unitCost, balanceQuantity, notes, skipWarehouseStockUpdate, skipJournal } = payload;
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());
          const validBranchId = tenantStore.defaults.branchId || getTenantBranchIdFallback() || "";
          const validProdId = cleanUUID(productId, null);
          const validWhId = cleanUUID(warehouseId, getTenantWarehouseIdFallback());
          const numQty = Number(quantity) || 0;
          const numUnitCost = Number(unitCost) || 0;

          if (!validProdId || !validWhId) {
            return noCacheResponse({ success: false, message: "Valid productId and warehouseId are required" }, 400);
          }

          const { data: prodRow } = await supabaseAdmin
            .from("products")
            .select("id, sku, name_ar, cost_price")
            .eq("id", validProdId)
            .maybeSingle();

          const { data: currentStockRow } = await supabaseAdmin
            .from("product_warehouse_stock")
            .select("quantity")
            .eq("product_id", validProdId)
            .eq("warehouse_id", validWhId)
            .maybeSingle();

          const prevQty = Number(currentStockRow?.quantity) || 0;
          const nextQty = skipWarehouseStockUpdate ? (balanceQuantity !== undefined ? Number(balanceQuantity) : prevQty) : prevQty + numQty;

          const effectiveCost = numUnitCost || Number(prodRow?.cost_price) || 0;
          const movType = movementType || "adjustment";
          const smDate =
            movType === "opening_balance" && !date
              ? getFiscalYearOpeningDate(tenantStore.context.company.fiscalYearStart)
              : date || new Date().toISOString().split("T")[0];
          const seqAllocMov = await resolveSequentialDocumentNumberAtomic(supabaseAdmin, {
            organizationId: validOrgId,
            prefix: "MOV",
            dateStr: smDate,
            requestedNumber: (referenceNumber || "").trim(),
          });
          const finalMovNum = seqAllocMov.documentNumber;

          const rawRow = {
            organization_id: validOrgId,
            product_id: validProdId,
            warehouse_id: validWhId,
            movement_type: movType,
            reference_id: cleanUUID(referenceId, null),
            reference_number: finalMovNum,
            date: smDate,
            quantity: numQty,
            unit_cost: effectiveCost,
            total_cost: roundMoney(numQty * effectiveCost),
            balance_quantity: nextQty,
            notes: notes || "حركة مخزون",
          };

          const insertRow = sanitizeRowForTable("stock_movements", rawRow);
          const { data: sm, error: smErr } = await supabaseAdmin
            .from("stock_movements")
            .insert([insertRow])
            .select()
            .single();

          if (smErr) throw smErr;

          if (!skipWarehouseStockUpdate) {
            await supabaseAdmin
              .from("product_warehouse_stock")
              .upsert([{
                product_id: validProdId,
                warehouse_id: validWhId,
                quantity: nextQty,
              }], { onConflict: "product_id,warehouse_id" });
          }

          await recalculateProductStockMovementRunningBalances(validProdId, validWhId);

          let mappedJE: any = null;
          if (!skipJournal && (movType === "adjustment" || movType === "opening_balance") && Math.abs(numQty * effectiveCost) > 0) {
            try {
              mappedJE = await postInventoryJournal({
                kind: movType === "opening_balance" ? "opening_balance" : "adjustment",
                referenceId: sm.id,
                referenceNumber: sm.reference_number,
                date: smDate,
                productId: validProdId,
                productName: prodRow?.name_ar || "صنف",
                sku: prodRow?.sku || "PRD",
                quantityDelta: numQty,
                unitCost: effectiveCost,
                organizationId: validOrgId || getTenantOrgIdFallback(),
                branchId: validBranchId,
                createdBy: tenantStore.context.user.fullName || "النظام",
                notes: sm.notes,
              });
              await syncStoredBalancesFromJournal(supabaseAdmin);
            } catch (jeErr) {
              await supabaseAdmin.from("stock_movements").delete().eq("id", sm.id);
              if (!skipWarehouseStockUpdate) {
                await supabaseAdmin
                  .from("product_warehouse_stock")
                  .upsert([{ product_id: validProdId, warehouse_id: validWhId, quantity: prevQty }], { onConflict: "product_id,warehouse_id" });
              }
              throw jeErr;
            }
          }

          const mappedSM = mapStockMovement(sm);
          await recordAuditLog({
            entityType: "stock_movement",
            entityId: sm.id,
            action: "create",
            summary: `حركة مخزون (${movType}) رقم ${sm.reference_number} كمية ${numQty}`,
            after: mappedSM,
            organizationId: validOrgId,
          });
          return noCacheResponse({ success: true, data: mappedSM, journalEntry: mappedJE });
        }

        // ==========================================
        // STOCK ADJUSTMENTS DOCUMENT (N9)
        // ==========================================
        case "create_stock_adjustment": {
          const { id, organizationId, branchId, adjustmentNumber, date, warehouseId, reason, notes, items, createdBy } = payload;
          const validId = cleanUUID(id, generateId());
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback()) || activeTenantOrgId;
          const validBranchId = cleanUUID(branchId, getTenantBranchIdFallback());
          const validWhId = cleanUUID(warehouseId, getTenantWarehouseIdFallback());
          const adjDate = date || new Date().toISOString().split("T")[0];
          const adjReason = String(reason || "").trim();

          if (!validWhId) {
            throw new ArabicBusinessError("يرجى اختيار المستودع لإجراء التسوية.", 400, "WAREHOUSE_REQUIRED");
          }
          if (!adjReason) {
            throw new ArabicBusinessError("يرجى إدخال سبب التسوية الجردية.", 400, "ADJUSTMENT_REASON_REQUIRED");
          }
          if (!Array.isArray(items) || items.length === 0) {
            throw new ArabicBusinessError("يرجى إضافة صنف واحد على الأقل للتسوية.", 400, "ADJUSTMENT_ITEMS_REQUIRED");
          }

          const policies = await getTenantBusinessPolicies(validOrgId);

          const resolvedLines: any[] = [];
          for (const rawLine of items) {
            const pid = cleanUUID(rawLine.productId || rawLine.product_id, null);
            if (!pid) continue;
            const { data: prodRow } = await supabaseAdmin
              .from("products")
              .select("id, sku, name_ar, cost_price")
              .eq("id", pid)
              .maybeSingle();
            if (!prodRow) {
              throw new ArabicBusinessError("أحد الأصناف المحددة في التسوية غير موجود.", 400, "PRODUCT_NOT_FOUND");
            }

            const { data: stockRow } = await supabaseAdmin
              .from("product_warehouse_stock")
              .select("quantity")
              .eq("product_id", pid)
              .eq("warehouse_id", validWhId)
              .maybeSingle();
            const systemQty = Number(stockRow?.quantity) || 0;
            const countedQty = Number(rawLine.countedQuantity ?? rawLine.counted_quantity);
            if (!Number.isFinite(countedQty)) {
              throw new ArabicBusinessError(`الكمية الفعلية المعدودة للصنف ${prodRow.name_ar} غير صالحة.`, 400, "INVALID_COUNTED_QTY");
            }
            if (countedQty < 0 && !policies.allowNegativeStock) {
              throw new ArabicBusinessError(
                `لا يمكن أن تكون الكمية المعدودة للصنف "${prodRow.name_ar}" سالبة (${countedQty}) حسب سياسة المخزون.`,
                400,
                "NEGATIVE_STOCK_BLOCKED"
              );
            }
            const diffQty = Math.round((countedQty - systemQty) * 10000) / 10000;
            if (Math.abs(diffQty) < 0.0001) continue;

            const unitCost = roundMoney(rawLine.unitCost ?? prodRow.cost_price ?? 0);
            const totalCost = roundMoney(Math.abs(diffQty) * unitCost);
            resolvedLines.push({
              id: generateId(),
              stock_adjustment_id: validId,
              product_id: pid,
              product_name: prodRow.name_ar,
              sku: prodRow.sku || "",
              system_quantity: systemQty,
              counted_quantity: countedQty,
              difference_quantity: diffQty,
              unit_cost: unitCost,
              total_cost: totalCost,
            });
          }

          if (resolvedLines.length === 0) {
            throw new ArabicBusinessError("لا توجد فروقات جردية بين رصيد النظام والكمية المعدودة.", 400, "NO_ADJUSTMENT_DIFFERENCE");
          }

          const seqAllocAdj = await resolveSequentialDocumentNumberAtomic(supabaseAdmin, {
            organizationId: validOrgId,
            prefix: "ADJ",
            dateStr: adjDate,
            requestedNumber: (adjustmentNumber || "").trim(),
          });
          const finalAdjNum = seqAllocAdj.documentNumber;

          // Insert document header & lines
          const { data: adjRow, error: adjErr } = await supabaseAdmin
            .from("stock_adjustments")
            .insert([{
              id: validId,
              organization_id: validOrgId,
              branch_id: validBranchId,
              adjustment_number: finalAdjNum,
              date: adjDate,
              warehouse_id: validWhId,
              reason: adjReason,
              status: "posted",
              notes: notes || null,
              created_by: createdBy || tenantStore.context.user.fullName || "النظام",
            }])
            .select()
            .single();
          if (adjErr) {
            if (seqAllocAdj.allocatedByCounter) {
              await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                organizationId: validOrgId,
                prefix: "ADJ",
                fiscalYear: seqAllocAdj.fiscalYear,
                documentNumber: finalAdjNum,
              });
            }
            throw adjErr;
          }

          const insertedSmIds: string[] = [];
          let createdJeId: string | null = null;
          try {
            const { error: adjItemsErr } = await supabaseAdmin.from("stock_adjustment_items").insert(resolvedLines);
            if (adjItemsErr) throw adjItemsErr;

            const { data: accountsList } = await supabaseAdmin.from("accounts").select("*");
            const accounts = accountsList || [];
            const invAcc = await resolveInventoryGlAccount(accounts);
            const gainAcc = await ensureOrFindInventoryCounterAccount(accounts, "inv_gain", validOrgId);
            const lossAcc = await ensureOrFindInventoryCounterAccount(accounts, "inv_loss", validOrgId);
            if (!invAcc || !gainAcc || !lossAcc) {
              throw new ArabicBusinessError("حسابات المخزون أو فروق الجرد غير مكتملة في شجرة الحسابات.", 400, "COA_ACCOUNTS_MISSING");
            }

            const jeLines: any[] = [];
            for (const ln of resolvedLines) {
              const smId = generateId();
              insertedSmIds.push(smId);
              const smRow = sanitizeRowForTable("stock_movements", {
                id: smId,
                organization_id: validOrgId,
                product_id: ln.product_id,
                warehouse_id: validWhId,
                movement_type: "adjustment",
                reference_id: adjRow.id,
                reference_number: adjRow.adjustment_number,
                date: adjDate,
                quantity: ln.difference_quantity,
                unit_cost: ln.unit_cost,
                total_cost: ln.difference_quantity >= 0 ? ln.total_cost : -ln.total_cost,
                balance_quantity: ln.counted_quantity,
                notes: `[ITEM:${ln.product_id}] تسوية مخزنية ${adjRow.adjustment_number}: ${adjReason}`,
              });
              const { error: smErr } = await supabaseAdmin.from("stock_movements").insert([smRow]);
              if (smErr) throw smErr;

              await supabaseAdmin
                .from("product_warehouse_stock")
                .upsert([{ product_id: ln.product_id, warehouse_id: validWhId, quantity: ln.counted_quantity }], { onConflict: "product_id,warehouse_id" });
              await recalculateProductStockMovementRunningBalances(ln.product_id, validWhId);

              if (ln.total_cost > 0) {
                const itemTag = `[ITEM:${ln.product_id}]`;
                if (ln.difference_quantity > 0) {
                  jeLines.push({
                    id: generateId(),
                    account_id: invAcc.id,
                    account_code: invAcc.code,
                    account_name: invAcc.name_ar,
                    debit: ln.total_cost,
                    credit: 0,
                    description: `${itemTag} زيادة جردية ${adjRow.adjustment_number} - ${ln.product_name} (${ln.sku})`,
                  });
                  jeLines.push({
                    id: generateId(),
                    account_id: gainAcc.id,
                    account_code: gainAcc.code,
                    account_name: gainAcc.name_ar,
                    debit: 0,
                    credit: ln.total_cost,
                    description: `${itemTag} أرباح وفروق جرد ${adjRow.adjustment_number} (${ln.sku})`,
                  });
                } else {
                  jeLines.push({
                    id: generateId(),
                    account_id: lossAcc.id,
                    account_code: lossAcc.code,
                    account_name: lossAcc.name_ar,
                    debit: ln.total_cost,
                    credit: 0,
                    description: `${itemTag} خسائر وعجز جرد ${adjRow.adjustment_number} - ${ln.product_name} (${ln.sku})`,
                  });
                  jeLines.push({
                    id: generateId(),
                    account_id: invAcc.id,
                    account_code: invAcc.code,
                    account_name: invAcc.name_ar,
                    debit: 0,
                    credit: ln.total_cost,
                    description: `${itemTag} تخفيض مخزون بالتسوية ${adjRow.adjustment_number} (${ln.sku})`,
                  });
                }
              }
            }

            let mappedJE: any = null;
            if (jeLines.length > 0) {
              assertLeafAccountsForJournalLines(jeLines, accounts);
              const totalDr = jeLines.reduce((s, l) => addMoney(s, l.debit), 0);
              const totalCr = jeLines.reduce((s, l) => addMoney(s, l.credit), 0);
              const pendingJeId = generateId();
              createdJeId = pendingJeId;
              const dbLines = jeLines.map((l) => ({ ...l, journal_entry_id: pendingJeId }));

              const { entry: createdJE } = await insertJournalEntryWithLinesAtomic(
                supabaseAdmin,
                {
                  id: pendingJeId,
                  organization_id: validOrgId,
                  branch_id: validBranchId,
                  entry_number: `JV-${adjRow.adjustment_number}`,
                  date: adjDate,
                  reference_type: "adjustment",
                  reference_id: adjRow.id,
                  description: `قيد تسوية مخزنية رقم ${adjRow.adjustment_number}: ${adjReason}`,
                  total_debit: totalDr,
                  total_credit: totalCr,
                  is_balanced: Math.abs(subMoney(totalDr, totalCr)) < 0.01,
                  status: "posted",
                  created_by: createdBy || tenantStore.context.user.fullName || "النظام",
                },
                dbLines,
                "create_stock_adjustment"
              );
              mappedJE = mapJournalEntry(createdJE, dbLines.map((l) => ({
                id: l.id,
                accountId: l.account_id,
                accountCode: l.account_code,
                accountName: l.account_name,
                debit: l.debit,
                credit: l.credit,
                description: l.description,
              })));
            }

            await syncStoredBalancesFromJournal(supabaseAdmin);

            const mappedAdj = {
              id: adjRow.id,
              organizationId: adjRow.organization_id,
              branchId: adjRow.branch_id || undefined,
              adjustmentNumber: adjRow.adjustment_number,
              date: adjRow.date,
              warehouseId: adjRow.warehouse_id,
              reason: adjRow.reason,
              status: adjRow.status,
              notes: adjRow.notes || "",
              items: resolvedLines.map((ln) => ({
                id: ln.id,
                productId: ln.product_id,
                productName: ln.product_name,
                sku: ln.sku,
                systemQuantity: ln.system_quantity,
                countedQuantity: ln.counted_quantity,
                differenceQuantity: ln.difference_quantity,
                unitCost: ln.unit_cost,
                totalCost: ln.total_cost,
              })),
              createdBy: adjRow.created_by || "",
              createdAt: adjRow.created_at,
            };

            await recordAuditLog({
              entityType: "stock_adjustment",
              entityId: adjRow.id,
              action: "post",
              summary: `مستند تسوية مخزون رقم ${adjRow.adjustment_number} (${resolvedLines.length} أصناف) — ${adjReason}`,
              after: mappedAdj,
              organizationId: validOrgId,
            });

            return noCacheResponse({ success: true, data: mappedAdj, journalEntry: mappedJE });
          } catch (err) {
            if (createdJeId) {
              await deleteJournalEntriesByIdsAtomic(supabaseAdmin, [createdJeId]).catch(() => { });
            }
            if (insertedSmIds.length > 0) {
              try { await supabaseAdmin.from("stock_movements").delete().in("id", insertedSmIds); } catch {}
            }
            for (const ln of resolvedLines) {
              try {
                await supabaseAdmin
                  .from("product_warehouse_stock")
                  .upsert([{ product_id: ln.product_id, warehouse_id: validWhId, quantity: ln.system_quantity }], { onConflict: "product_id,warehouse_id" });
              } catch {}
            }
            try { await supabaseAdmin.from("stock_adjustments").delete().eq("id", adjRow.id); } catch {}
            if (seqAllocAdj.allocatedByCounter) {
              await releaseSequentialDocumentNumberAtomic(supabaseAdmin, {
                organizationId: validOrgId,
                prefix: "ADJ",
                fiscalYear: seqAllocAdj.fiscalYear,
                documentNumber: finalAdjNum,
              });
            }
            throw err;
          }
        }

        case "delete_stock_adjustment": {
          const rawId = extractEntityId(payload);
          const validId = cleanUUID(rawId, rawId || null);
          if (!validId) return noCacheResponse({ success: false, message: "Valid stock adjustment ID is required" }, 400);

          const [{ data: prevAdj }, { data: oldAdjItems }, { data: oldAdjMovs }] = await Promise.all([
            supabaseAdmin.from("stock_adjustments").select("*").eq("id", validId).maybeSingle(),
            supabaseAdmin
              .from("stock_adjustment_items")
              .select("product_id, difference_quantity")
              .eq("stock_adjustment_id", validId),
            supabaseAdmin
              .from("stock_movements")
              .select("product_id, warehouse_id, quantity")
              .eq("reference_id", validId),
          ]);

          const revItems =
            oldAdjItems && oldAdjItems.length > 0
              ? oldAdjItems.map((it: any) => ({
                  product_id: it.product_id,
                  warehouse_id: prevAdj?.warehouse_id || getTenantWarehouseIdFallback(),
                  diff_qty: Number(it.difference_quantity) || 0,
                }))
              : (oldAdjMovs || []).map((m: any) => ({
                  product_id: m.product_id,
                  warehouse_id: m.warehouse_id || prevAdj?.warehouse_id || getTenantWarehouseIdFallback(),
                  diff_qty: Number(m.quantity) || 0,
                }));

          const affectedAdjPairs: Array<{ pid: string; wid: string }> = [];
          for (const it of revItems) {
            if (it.product_id && it.warehouse_id) {
              const { data: currStock } = await supabaseAdmin
                .from("product_warehouse_stock")
                .select("quantity")
                .eq("product_id", it.product_id)
                .eq("warehouse_id", it.warehouse_id)
                .maybeSingle();
              const revertedQty = (Number(currStock?.quantity) || 0) - it.diff_qty;
              const { error: revAdjErr } = await supabaseAdmin
                .from("product_warehouse_stock")
                .upsert([{ product_id: it.product_id, warehouse_id: it.warehouse_id, quantity: revertedQty }], { onConflict: "product_id,warehouse_id" });
              if (revAdjErr) throw revAdjErr;
              affectedAdjPairs.push({ pid: it.product_id, wid: it.warehouse_id });
            }
          }

          await supabaseAdmin.from("stock_adjustment_items").delete().eq("stock_adjustment_id", validId);
          await supabaseAdmin.from("stock_movements").delete().eq("reference_id", validId);

          const { data: oldAdjJEs } = await supabaseAdmin.from("journal_entries").select("id").eq("reference_id", validId);
          if (oldAdjJEs && oldAdjJEs.length > 0) {
            await deleteJournalEntriesByIdsAtomic(supabaseAdmin, oldAdjJEs.map((j: any) => j.id));
          }

          await supabaseAdmin.from("stock_adjustments").delete().eq("id", validId);

          for (const pair of affectedAdjPairs) {
            await recalculateProductStockMovementRunningBalances(pair.pid, pair.wid);
          }
          await syncStoredBalancesFromJournal(supabaseAdmin);

          await recordAuditLog({
            entityType: "stock_adjustment",
            entityId: validId,
            action: "delete",
            summary: `حذف تسوية مخزون: ${prevAdj?.adjustment_number || validId}`,
            before: prevAdj || { id: validId },
            after: null,
            organizationId: prevAdj?.organization_id || activeTenantOrgId,
          });
          return noCacheResponse({ success: true, id: validId });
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

          const validOrgId = cleanUUID(payload.organizationId, getTenantOrgIdFallback());
          const validBranchId = cleanUUID(payload.branchId, getTenantBranchIdFallback());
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
          } catch (_) { }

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
          } catch (_) { }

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
          } catch (_) { }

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
            } catch (_) { }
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
            } catch (_) { }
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
            organization_id: existing.organization_id || getTenantOrgIdFallback(),
            branch_id: existing.branch_id || getTenantBranchIdFallback() || "",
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
          } catch (_) { }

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
          } catch (_) { }

          // 3. Local storage update
          try {
            const filtered = locals.filter(a => a.id !== validId);
            filtered.unshift(updatedRecord);
            saveLocalFixedAssets(filtered);
          } catch (_) { }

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
          } catch (_) { }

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
          } catch (_) { }

          try {
            await supabaseAdmin
              .from("audit_logs")
              .delete()
              .eq("entity_type", "fixed_asset_record")
              .eq("entity_id", validId);
          } catch (_) { }

          try {
            const locals = loadLocalFixedAssets();
            const filtered = locals.filter(a => a.id !== validId);
            saveLocalFixedAssets(filtered);
          } catch (_) { }

          try {
            await supabaseAdmin.from("audit_logs").insert([{
              organization_id: getTenantOrgIdFallback(),
              user_name: "المشرف العام",
              action: "delete",
              entity_type: "FixedAsset",
              entity_id: validId,
              details: `حذف أصل ثابت بمعرف: ${validId}`,
            }]);
          } catch (_) { }

          return noCacheResponse({ success: true, id: validId });
        }

        // ==========================================
        // DEPRECIATION SETTINGS (REPORT 10 ADDENDUM)
        // ==========================================
        case "save_depreciation_setting": {
          const { id, accountId, accountCode, accountNameAr, accountNameEn, depreciationRate } = payload;
          const validOrgId = cleanUUID(payload.organizationId, getTenantOrgIdFallback());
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
          } catch (_) { }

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
          } catch (_) { }

          try {
            const locals = loadLocalDepreciationSettings();
            const filtered = locals.filter(s => s.id !== validId && s.account_id !== validId);
            saveLocalDepreciationSettings(filtered);
          } catch (_) { }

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
          const validOrgId = cleanUUID(organizationId, getTenantOrgIdFallback());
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
          } catch (_) { }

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
              organization_id: updatedUser?.organization_id || getTenantOrgIdFallback(),
              action: "update_user",
              entity_type: "users",
              entity_id: targetUserId,
              details: JSON.stringify({ name: updateRow.name, role: updateRow.role, isActive: updateRow.is_active }),
              created_at: new Date().toISOString(),
            });
          } catch (_) { }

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
          } catch (_) { }

          // Audit Trail
          try {
            await supabaseAdmin.from("audit_logs").insert({
              organization_id: getTenantOrgIdFallback(),
              action: "delete_user",
              entity_type: "users",
              entity_id: targetUserId,
              details: JSON.stringify({ email: existingUser?.email, role: existingUser?.role }),
              created_at: new Date().toISOString(),
            });
          } catch (_) { }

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
              organization_id: getTenantOrgIdFallback(),
              action: "reset_password",
              entity_type: "users",
              entity_id: targetUserId,
              details: JSON.stringify({ note: "Password reset executed by administrator" }),
              created_at: new Date().toISOString(),
            });
          } catch (_) { }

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
          } catch (_) { }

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
    if (error instanceof ArabicBusinessError) {
      return noCacheResponse(
        { success: false, code: error.code, error: error.userMessage },
        error.statusCode
      );
    }
    if (error?.code === "P0001") {
      const mapped = mapRpcErrorToArabic(error, currentAction || "unknown");
      if (mapped instanceof ArabicBusinessError) {
        return noCacheResponse(
          { success: false, code: mapped.code, error: mapped.userMessage },
          mapped.statusCode
        );
      }
    }
    const arabicError = mapDatabaseErrorToArabic(error, currentAction);
    return noCacheResponse({ success: false, error: arabicError }, 500);
  }
}
