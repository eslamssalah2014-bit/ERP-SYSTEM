// Step 4 Test: Inventory opening stock, stock adjustments (gain/loss, never COGS),
// manual inventory JE block, and Inventory vs GL 1103001 reconciliation = 0.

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
const { computeInventoryGLReconciliation } = require("../../src/lib/accounting-engine.ts");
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
  const slug = `test-inv-${testCompanyId.slice(0, 6)}`;
  const now = new Date().toISOString();

  const tempCompany = {
    id: testCompanyId,
    companyCode: `company-inv-${testCompanyId.slice(0, 4)}`,
    companyName: "Test Inventory GL Co",
    companySlug: slug,
    legalName: "Test Inventory GL Co",
    taxNumber: "123",
    commercialRegister: "",
    companyEmail: `inv@${slug}.com`,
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
  const tempDb = {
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
  };
  const tempMembership = {
    id: crypto.randomUUID(),
    userId: SUPER_ADMIN_USER_ID,
    companyId: testCompanyId,
    roleId: state.roles[0].id,
    roleCode: "super_admin",
    status: "active",
    isDefaultCompany: false,
    joinedAt: now,
    updatedAt: now,
  };

  state.companies.push(tempCompany);
  state.databaseRegistry.push(tempDb);
  state.memberships.push({
    ...tempMembership,
    membershipStatus: "active",
    createdAt: now,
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
  const orgId = snap.tables.organizations[0]?.id || testCompanyId;
  const whId = snap.tables.warehouses[0]?.id;
  const catId = snap.tables.product_categories[0]?.id;
  const unitId = snap.tables.product_units[0]?.id;
  const accounts = snap.tables.accounts || [];
  const invAcc = accounts.find((a) => a.code === "1103001");
  const cashAcc = accounts.find((a) => a.code === "1101001");
  const cogsAcc = accounts.find((a) => a.code === "5101001");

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
    // 1. Create product with opening warehouse stock: 10 units * 50 = 500 EGP -> must create Dr 1103001 / Cr Equity JE
    const prodRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_product",
        payload: {
          organizationId: orgId,
          sku: "HONEY-500",
          nameAr: "عسل نحل 500 جم",
          nameEn: "Honey 500g",
          categoryId: catId,
          unitId: unitId,
          costPrice: 50,
          sellingPrice: 80,
          taxRate: 14,
          minStockLevel: 3,
          warehouseStock: { [whId]: 10 },
        },
      })
    );
    const prodJson = await prodRes.json();
    assert(prodRes.status === 200 && prodJson.success, "create_product with opening stock succeeded");
    const prodId = prodJson.data.id;

    const snap1 = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const obJE = (snap1.tables.journal_entries || []).find(
      (j) => j.reference_id === prodId && j.reference_type === "opening_balance"
    );
    assert(Boolean(obJE), "Opening stock created a journal entry in journal_entries");
    const obLines = (snap1.tables.journal_lines || []).filter((l) => l.journal_entry_id === obJE.id);
    const obDrInv = obLines.find((l) => l.account_code === "1103001" && Number(l.debit) > 0);
    const obCrEq = obLines.find((l) => String(l.account_code).startsWith("3") && Number(l.credit) > 0);
    assert(Number(obDrInv?.debit) === 500, `Opening stock JE debits Inventory 1103001 by 500 (got ${obDrInv?.debit})`);
    assert(Number(obCrEq?.credit) === 500, `Opening stock JE credits Equity 3xxx by 500 (got ${obCrEq?.credit})`);

    // 2. Positive stock adjustment (+5 units * 50 = +250 EGP): Dr 1103001 / Cr Inventory Gain (revenue), NEVER 5101001 COGS
    const adjPosRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_stock_movement",
        payload: {
          organizationId: orgId,
          productId: prodId,
          warehouseId: whId,
          movementType: "adjustment",
          referenceNumber: "ADJ-POS-001",
          date: now.slice(0, 10),
          quantity: 5,
          unitCost: 50,
          notes: "زيادة جردية",
        },
      })
    );
    const adjPosJson = await adjPosRes.json();
    assert(adjPosRes.status === 200 && adjPosJson.success, "Positive stock adjustment saved");

    const snap2 = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const adjPosJE = (snap2.tables.journal_entries || []).find(
      (j) => j.reference_id === adjPosJson.data.id && j.reference_type === "adjustment"
    );
    assert(Boolean(adjPosJE), "Positive stock adjustment created JE in ledger");
    const posLines = (snap2.tables.journal_lines || []).filter((l) => l.journal_entry_id === adjPosJE.id);
    const posDrInv = posLines.find((l) => l.account_code === "1103001" && Number(l.debit) > 0);
    const posCr = posLines.find((l) => Number(l.credit) > 0);
    assert(Number(posDrInv?.debit) === 250, `Positive adjustment debits Inventory by 250 (got ${posDrInv?.debit})`);
    assert(
      posCr && String(posCr.account_code) !== "5101001" && Number(posCr.credit) === 250,
      `Positive adjustment credits Inventory Gain (NOT 5101001 COGS), credited ${posCr?.account_code}`
    );

    // 3. Negative stock adjustment (-2 units * 50 = -100 EGP): Dr Inventory Loss (expense != 5101001) / Cr 1103001
    const adjNegRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_stock_movement",
        payload: {
          organizationId: orgId,
          productId: prodId,
          warehouseId: whId,
          movementType: "adjustment",
          referenceNumber: "ADJ-NEG-001",
          date: now.slice(0, 10),
          quantity: -2,
          unitCost: 50,
          notes: "عجز جردي",
        },
      })
    );
    const adjNegJson = await adjNegRes.json();
    assert(adjNegRes.status === 200 && adjNegJson.success, "Negative stock adjustment saved");

    const snap3 = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const adjNegJE = (snap3.tables.journal_entries || []).find(
      (j) => j.reference_id === adjNegJson.data.id && j.reference_type === "adjustment"
    );
    assert(Boolean(adjNegJE), "Negative stock adjustment created JE in ledger");
    const negLines = (snap3.tables.journal_lines || []).filter((l) => l.journal_entry_id === adjNegJE.id);
    const negDr = negLines.find((l) => Number(l.debit) > 0);
    const negCrInv = negLines.find((l) => l.account_code === "1103001" && Number(l.credit) > 0);
    assert(
      negDr && String(negDr.account_code) !== "5101001" && Number(negDr.debit) === 100,
      `Negative adjustment debits Inventory Loss (NOT 5101001 COGS), debited ${negDr?.account_code}`
    );
    assert(Number(negCrInv?.credit) === 100, `Negative adjustment credits Inventory by 100 (got ${negCrInv?.credit})`);

    // Ensure COGS 5101001 was NEVER touched by adjustments
    const cogsLines = (snap3.tables.journal_lines || []).filter((l) => l.account_code === cogsAcc?.code);
    assert(cogsLines.length === 0, `COGS 5101001 has 0 adjustment lines (got ${cogsLines.length})`);

    // 4. Block manual JE directly hitting 1103001 Inventory without item link
    const manualInvRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_journal_entry",
        payload: {
          organizationId: orgId,
          entryNumber: "JE-BAD-INV",
          date: now.slice(0, 10),
          referenceType: "manual",
          description: "قيد يدوي مباشر على المخزون",
          totalDebit: 1000,
          totalCredit: 1000,
          isBalanced: true,
          status: "posted",
          lines: [
            { accountId: invAcc.id, accountCode: "1103001", accountName: invAcc.name_ar, debit: 1000, credit: 0 },
            { accountId: cashAcc.id, accountCode: "1101001", accountName: cashAcc.name_ar, debit: 0, credit: 1000 },
          ],
        },
      })
    );
    const manualInvJson = await manualInvRes.json();
    assert(
      manualInvRes.status >= 400 && !manualInvJson.success,
      "Unlinked manual JE hitting 1103001 Inventory is blocked on server"
    );

    // 5. Inventory vs GL reconciliation helper reports 0 difference: 13 units * 50 = 650 vs GL 1103001 = 650
    const getRes = await erpRoute.GET(makeReq("http://localhost/api/erp/data", "GET", headers));
    const getJson = await getRes.json();
    assert(typeof computeInventoryGLReconciliation === "function", "computeInventoryGLReconciliation exported");
    const recon = computeInventoryGLReconciliation({
      products: getJson.data.products,
      accounts: getJson.data.accounts,
      journalEntries: getJson.data.journalEntries,
      categories: getJson.data.categories,
    });
    assert(recon.totalItemValue === 650, `Item inventory value = 650 (got ${recon.totalItemValue})`);
    assert(recon.glInventoryBalance === 650, `GL 1103001 balance = 650 (got ${recon.glInventoryBalance})`);
    assert(Math.abs(recon.difference) < 0.01, `Inventory vs GL reconciliation difference = 0 (got ${recon.difference})`);

    console.log("ALL STEP 4 TESTS PASSED");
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
