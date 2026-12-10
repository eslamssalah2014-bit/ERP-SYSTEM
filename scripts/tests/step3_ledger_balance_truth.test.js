// Step 3 Test: One source of truth for balances (customers, suppliers, treasuries, accounts)

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const ts = require("typescript");
const Module = require("module");

const ROOT = path.resolve(__dirname, "..", "..");
const srcRoot = path.join(ROOT, "src");

const envPath = path.join(ROOT, ".env.local");
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, "utf8")
    .split("\n")
    .forEach((line) => {
      const t = line.trim();
      if (!t || t.startsWith("#")) return;
      const i = t.indexOf("=");
      if (i > 0 && !process.env[t.slice(0, i).trim()]) {
        process.env[t.slice(0, i).trim()] = t.slice(i + 1).trim();
      }
    });
}

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith("@/")) {
    const base = path.join(srcRoot, request.slice(2));
    for (const ext of ["", ".ts", ".tsx", ".js", "/index.ts"]) {
      if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) {
        return base + ext;
      }
    }
  }
  if ((request.startsWith("./") || request.startsWith("../")) && parent?.filename) {
    const base = path.resolve(path.dirname(parent.filename), request);
    for (const ext of ["", ".ts", ".tsx", ".js", "/index.ts"]) {
      if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) {
        return base + ext;
      }
    }
  }
  return origResolve.call(this, request, parent, isMain, options);
};

require.extensions[".ts"] = function (mod, filename) {
  const src = fs.readFileSync(filename, "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
    },
    fileName: filename,
  });
  mod._compile(outputText, filename);
};

const { CentralControlPlane, SUPER_ADMIN_USER_ID } = require("../../src/lib/saas/control-plane.ts");
const { TenantSecretVault } = require("../../src/lib/saas/secret-vault.ts");
const { TenantConnectionManager } = require("../../src/lib/saas/tenant-connection-manager.ts");
const { IsolatedTenantDatabaseEngine } = require("../../src/lib/saas/isolated-tenant-db.ts");
const erpRoute = require("../../src/app/api/erp/data/route.ts");

function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`  PASS: ${msg}`);
}

function makeReq(url, method = "POST", headers = {}, body = null) {
  return new Request(url, {
    method,
    headers: new Headers({ "Content-Type": "application/json", ...headers }),
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function run() {
  await CentralControlPlane.ensureReady();
  const state = CentralControlPlane.getState();

  const testCompanyId = crypto.randomUUID();
  const slug = `test-bal-${testCompanyId.slice(0, 6)}`;
  const now = new Date().toISOString();

  const tempCompany = {
    id: testCompanyId,
    companyCode: `company-bal-${testCompanyId.slice(0, 4)}`,
    companyName: "Test Balances Co",
    companySlug: slug,
    legalName: "Test Balances Co",
    taxNumber: "123",
    commercialRegister: "",
    companyEmail: `bal@${slug}.com`,
    companyPhone: "",
    companyAddress: "Cairo",
    currency: "EGP",
    timezone: "Africa/Cairo",
    fiscalYearStart: "01-01",
    language: "ar",
    companyStatus: "active",
    subscriptionPlanId: state.plans[2]?.id || state.plans[0].id,
    subscriptionStartDate: now,
    subscriptionEndDate: new Date(Date.now() + 30 * 86400000).toISOString(),
    isPrimaryProductionTenant: false,
    metadata: {},
    createdAt: now,
    updatedAt: now,
  };

  state.companies.push(tempCompany);
  state.databaseRegistry.push({
    id: crypto.randomUUID(),
    companyId: testCompanyId,
    supabaseProjectReference: `test-${slug}`,
    supabaseUrl: `https://${slug}.supabase.co`,
    databaseRegion: "local",
    databaseStatus: "connected",
    schemaVersion: "00011",
    applicationCompatibilityVersion: "2.5.0",
    storageBucketPrefix: `tenant-${testCompanyId}`,
    encryptedSecretId: "",
    connectionMode: "isolated_tenant_partition",
    lastHealthCheck: now,
    lastHealthLatencyMs: 1,
    lastMigrationStatus: "succeeded",
    lastMigrationAt: now,
    createdAt: now,
    updatedAt: now,
  });
  state.memberships.push({
    id: crypto.randomUUID(),
    userId: SUPER_ADMIN_USER_ID,
    companyId: testCompanyId,
    roleCode: "company_admin",
    membershipStatus: "active",
    isDefaultCompany: false,
    joinedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  state.subscriptions.push({
    id: crypto.randomUUID(),
    companyId: testCompanyId,
    planId: state.plans[2]?.id || state.plans[0].id,
    status: "active",
    billingCycle: "annual",
    currentPeriodStart: now,
    currentPeriodEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
    autoRenew: true,
    usageMetrics: { activeUsers: 1, monthlyInvoices: 0, storageUsedMb: 0 },
    createdAt: now,
    updatedAt: now,
  });

  const snap = IsolatedTenantDatabaseEngine.ensureInitialized(tempCompany, {
    id: SUPER_ADMIN_USER_ID,
    email: "admin@sanaderp.com",
    fullName: "Admin",
  });

  if (!snap.tables.accounts.some((a) => a.code === "2102002")) {
    snap.tables.accounts.push({
      id: crypto.randomUUID(),
      organization_id: testCompanyId,
      code: "2102002",
      name_ar: "ضريبة القيمة المضافة مخرجات",
      name_en: "VAT Output",
      type: "liabilities",
      balance: 0,
      is_system: true,
      is_active: true,
      created_at: now,
    });
  }

  const custId = crypto.randomUUID();
  const suppId = crypto.randomUUID();
  const safe = snap.tables.treasury_accounts.find((t) => t.type === "cash" || t.type === "cash_box");
  const arAcc = snap.tables.accounts.find((a) => a.code === "1102001");
  const apAcc = snap.tables.accounts.find((a) => a.code === "2101001");
  const cashAcc = snap.tables.accounts.find((a) => a.code === "1101001");
  const revAcc = snap.tables.accounts.find((a) => a.code === "4101001");
  const branchId = snap.tables.branches[0].id;

  // Simulate stale / corrupted stored balances (matching el-nour & Zad evidence!):
  // Stored: customer = 0, supplier = 33600, safe = 50000, accounts.balance = 0
  // Actual Journal:
  //   - Safe opening Dr 1101001 10,000 / Cr 3101 10,000
  //   - Supplier bill Cr 2101001 3,600 / Dr 1103001 3,600 (stored says 33,600!)
  //   - Advance receipt from customer: Dr 1101001 2,500 / Cr 1102001 2,500 -> customer should be -2,500 ("له")!
  snap.tables.customers.push({
    id: custId,
    organization_id: testCompanyId,
    code: "C-ADV",
    name_ar: "عميل دفعة مقدمة",
    name_en: "Advance Customer",
    current_balance: 9999, // Stale stored value!
    status: "active",
    created_at: now,
  });
  snap.tables.suppliers.push({
    id: suppId,
    organization_id: testCompanyId,
    code: "S-FF",
    name_ar: "فورست فوودز",
    name_en: "Forest Foods",
    current_balance: 33600, // Stale stored value!
    status: "active",
    created_at: now,
  });
  safe.balance = 50000; // Stale stored value!

  const rcpId = crypto.randomUUID();
  const pinvId = crypto.randomUUID();
  const je1Id = crypto.randomUUID();
  const je2Id = crypto.randomUUID();
  const je3Id = crypto.randomUUID();
  const capAcc = snap.tables.accounts.find((a) => a.code === "3101");
  const invAcc = snap.tables.accounts.find((a) => a.code === "1103001");

  snap.tables.cash_receipts.push({
    id: rcpId,
    organization_id: testCompanyId,
    branch_id: branchId,
    receipt_number: "RCP-2026-0001",
    date: now.slice(0, 10),
    treasury_account_id: safe.id,
    amount: 2500,
    currency: "EGP",
    received_from: "عميل دفعة مقدمة",
    customer_id: custId,
    credit_account_id: arAcc.id,
    created_at: now,
  });
  snap.tables.purchase_invoices.push({
    id: pinvId,
    organization_id: testCompanyId,
    branch_id: branchId,
    invoice_number: "PINV-2026-0001",
    date: now.slice(0, 10),
    due_date: now.slice(0, 10),
    supplier_id: suppId,
    supplier_name: "فورست فوودز",
    warehouse_id: snap.tables.warehouses[0].id,
    status: "unpaid",
    subtotal: 3600,
    discount_total: 0,
    tax_total: 0,
    grand_total: 3600,
    paid_amount: 0,
    due_amount: 3600,
    created_at: now,
  });
  snap.tables.journal_entries.push(
    {
      id: je1Id,
      organization_id: testCompanyId,
      branch_id: branchId,
      entry_number: "OPENING-2026",
      date: "2026-01-01",
      reference_type: "opening_entry",
      reference_id: null,
      description: "رصيد افتتاحي خزينة",
      total_debit: 10000,
      total_credit: 10000,
      is_balanced: true,
      status: "posted",
      created_at: now,
    },
    {
      id: je2Id,
      organization_id: testCompanyId,
      branch_id: branchId,
      entry_number: "JV-PURCHASE-PINV-2026-0001",
      date: now.slice(0, 10),
      reference_type: "purchase_invoice",
      reference_id: pinvId,
      description: "مشتريات فورست فوودز",
      total_debit: 3600,
      total_credit: 3600,
      is_balanced: true,
      status: "posted",
      created_at: now,
    },
    {
      id: je3Id,
      organization_id: testCompanyId,
      branch_id: branchId,
      entry_number: "JV-RCP-RCP-2026-0001",
      date: now.slice(0, 10),
      reference_type: "cash_receipt",
      reference_id: rcpId,
      description: "سند قبض من عميل دفعة مقدمة",
      total_debit: 2500,
      total_credit: 2500,
      is_balanced: true,
      status: "posted",
      created_at: now,
    }
  );
  snap.tables.journal_lines.push(
    { id: crypto.randomUUID(), journal_entry_id: je1Id, account_id: cashAcc.id, account_code: cashAcc.code, account_name: cashAcc.name_ar, debit: 10000, credit: 0, description: "رصيد خزينة" },
    { id: crypto.randomUUID(), journal_entry_id: je1Id, account_id: capAcc.id, account_code: capAcc.code, account_name: capAcc.name_ar, debit: 0, credit: 10000, description: "رأس المال" },
    { id: crypto.randomUUID(), journal_entry_id: je2Id, account_id: invAcc.id, account_code: invAcc.code, account_name: invAcc.name_ar, debit: 3600, credit: 0, description: "مخزون" },
    { id: crypto.randomUUID(), journal_entry_id: je2Id, account_id: apAcc.id, account_code: apAcc.code, account_name: apAcc.name_ar, debit: 0, credit: 3600, description: "استحقاق فورست فوودز" },
    { id: crypto.randomUUID(), journal_entry_id: je3Id, account_id: cashAcc.id, account_code: cashAcc.code, account_name: cashAcc.name_ar, debit: 2500, credit: 0, description: "إيداع بالخزينة" },
    { id: crypto.randomUUID(), journal_entry_id: je3Id, account_id: arAcc.id, account_code: arAcc.code, account_name: arAcc.name_ar, debit: 0, credit: 2500, description: "سداد عميل دفعة مقدمة" }
  );
  IsolatedTenantDatabaseEngine.saveSnapshot(testCompanyId, snap);

  const token = TenantSecretVault.signSessionToken({
    userId: SUPER_ADMIN_USER_ID,
    email: "admin@sanaderp.com",
    platformRole: "super_admin",
    activeCompanyId: testCompanyId,
    issuedAt: Date.now(),
    expiresAt: Date.now() + 3600000,
  });
  const headers = {
    "x-sanad-session-token": token,
    "x-sanad-company-id": testCompanyId,
  };

  try {
    // 1. GET /api/erp/data must return computed ledger balances, NOT stale DB values
    const getRes = await erpRoute.GET(makeReq("http://localhost/api/erp/data", "GET", headers));
    const getJson = await getRes.json();
    assert(getRes.status === 200 && getJson.success, "GET /api/erp/data succeeded");

    const returnedCust = getJson.data.customers.find((c) => c.id === custId);
    const returnedSupp = getJson.data.suppliers.find((s) => s.id === suppId);
    const returnedSafe = getJson.data.treasuryAccounts.find((t) => t.id === safe.id);
    const returnedCashAcc = getJson.data.accounts.find((a) => a.id === cashAcc.id);
    const returnedApAcc = getJson.data.accounts.find((a) => a.id === apAcc.id);

    assert(returnedCust.currentBalance === -2500, `Customer ledger balance = -2500 (له), got ${returnedCust.currentBalance}`);
    assert(returnedSupp.currentBalance === 3600, `Supplier ledger balance = 3600 (not stale 33600), got ${returnedSupp.currentBalance}`);
    assert(returnedSafe.balance === 12500, `Safe ledger balance = 12500 (not stale 50000), got ${returnedSafe.balance}`);
    assert(returnedCashAcc.balance === 12500, `Cash GL account balance = 12500 (not 0), got ${returnedCashAcc.balance}`);
    assert(returnedApAcc.balance === 3600, `AP GL account balance = 3600 (not 0), got ${returnedApAcc.balance}`);

    // 2. Posting a new cash receipt creates JE + updates stored balances in DB automatically
    const rcpRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_cash_receipt",
        payload: {
          organizationId: testCompanyId,
          branchId,
          receiptNumber: "RCP-2026-0002",
          date: now.slice(0, 10),
          treasuryAccountId: safe.id,
          amount: 500,
          currency: "EGP",
          receivedFrom: "عميل دفعة مقدمة",
          customerId: custId,
          creditAccountId: arAcc.id,
          notes: "دفعة إضافية",
          createdBy: "Admin",
        },
      })
    );
    const rcpJson = await rcpRes.json();
    assert(rcpRes.status === 200 && rcpJson.success, `create_cash_receipt succeeded (${JSON.stringify(rcpJson)})`);

    const afterRcpSnap = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const rcpId = rcpJson.data?.id;
    const rcpJE = (afterRcpSnap.tables.journal_entries || []).find((j) => j && j.reference_id === rcpId);
    assert(Boolean(rcpJE), `create_cash_receipt created journal entry on server in same operation (rcpJson=${JSON.stringify(rcpJson)})`);
    const dbCust = afterRcpSnap.tables.customers.find((c) => c && c.id === custId);
    assert(Number(dbCust.current_balance) === -3000, `Stored customer current_balance = -3000 (not clamped to 0), got ${dbCust.current_balance}`);
    const dbSafe = afterRcpSnap.tables.treasury_accounts.find((t) => t && t.id === safe.id);
    assert(Number(dbSafe.balance) === 13000, `Stored treasury balance synced to ledger 13000, got ${dbSafe.balance}`);

    console.log("ALL STEP 3 TESTS PASSED");
  } finally {
    TenantConnectionManager.evictCompanyConnection(testCompanyId);
    const tenantDir = path.join(ROOT, "data", "tenants", testCompanyId);
    if (fs.existsSync(tenantDir)) fs.rmSync(tenantDir, { recursive: true, force: true });
    const s = CentralControlPlane.getState();
    s.companies = s.companies.filter((c) => c.id !== testCompanyId);
    s.databaseRegistry = s.databaseRegistry.filter((d) => d.companyId !== testCompanyId);
    s.memberships = s.memberships.filter((m) => m.companyId !== testCompanyId);
    s.subscriptions = s.subscriptions.filter((sub) => sub.companyId !== testCompanyId);
    CentralControlPlane.saveState(s);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
