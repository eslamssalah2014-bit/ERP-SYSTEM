/**
 * Step 8 Verification Test:
 * 1) /api/erp/modules/[module] & /api/erp/data?module=... server-side filtering + pagination
 * 2) Payload reduction vs full dump
 * 3) Control-plane migration registry includes 00011 and detects behind-latest-migration tenants
 */
const assert = require("assert");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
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
// Keep control plane local & deterministic inside unit tests
process.env.CENTRAL_SUPABASE_URL = "";
process.env.CENTRAL_SUPABASE_SERVICE_ROLE_KEY = "";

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
  return mod._compile(outputText, filename);
};
require.extensions[".tsx"] = require.extensions[".ts"];

const { CentralControlPlane, SUPER_ADMIN_USER_ID } = require("../../src/lib/saas/control-plane.ts");
const { TenantSecretVault } = require("../../src/lib/saas/secret-vault.ts");
const { TenantMigrationService, TenantConnectionManager } = require("../../src/lib/saas/tenant-connection-manager.ts");
const { IsolatedTenantDatabaseEngine } = require("../../src/lib/saas/isolated-tenant-db.ts");
const { GET: getModule } = require("../../src/app/api/erp/modules/[module]/route.ts");
const { GET: getERP, POST: postERP } = require("../../src/app/api/erp/data/route.ts");
const { GET: getControlPlane } = require("../../src/app/api/saas/control-plane/route.ts");

function makeReq(url, method = "GET", body = null, headers = {}) {
  return new Request(url, {
    method,
    headers: new Headers({ "Content-Type": "application/json", ...headers }),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

(async () => {
  await CentralControlPlane.ensureReady();
  const originalRegistry = CentralControlPlane.getState();
  const savedRegistryJson = JSON.stringify(originalRegistry);

  const testCompanyId = crypto.randomUUID();
  const slug = `test-step8-${testCompanyId.slice(0, 6)}`;
  const now = new Date().toISOString();

  try {
    const state = CentralControlPlane.getState();
    const tempCompany = {
      id: testCompanyId,
      companyCode: `company-s8-${testCompanyId.slice(0, 4)}`,
      companyName: "Step8 Perf Co",
      companySlug: slug,
      legalName: "Step8 Perf Co",
      taxNumber: "123456",
      commercialRegister: "",
      companyEmail: `s8@${slug}.local`,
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
    state.companies.push(tempCompany);
    state.databaseRegistry.push(tempDb);
    state.memberships.push({
      id: crypto.randomUUID(),
      userId: SUPER_ADMIN_USER_ID,
      companyId: testCompanyId,
      roleId: state.roles[0].id,
      roleCode: "super_admin",
      status: "active",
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
    CentralControlPlane.saveState(state);

    const snap = IsolatedTenantDatabaseEngine.ensureInitialized(tempCompany, {
      id: SUPER_ADMIN_USER_ID,
      email: "admin@sanaderp.com",
      fullName: "Admin",
    });
    const orgId = snap.tables.organizations[0]?.id || testCompanyId;
    const branchId = snap.tables.branches[0]?.id;
    const whId = snap.tables.warehouses[0]?.id;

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

    // Seed 12 products and 15 sales invoices
    const prodIds = [];
    for (let i = 1; i <= 12; i++) {
      const pRes = await (await postERP(makeReq("http://localhost:3000/api/erp/data", "POST", {
        action: "create_product",
        payload: {
          organizationId: orgId,
          sku: `S8-P-${i}`,
          nameAr: i === 5 ? `عسل نحل خاص ${i}` : `صنف أداء ${i}`,
          costPrice: 20,
          sellingPrice: 40,
          warehouseStock: {},
        },
      }, headers))).json();
      assert(pRes.success, `create_product ${i} failed: ${pRes.error}`);
      prodIds.push(pRes.data.id);
    }

    const custRes = await (await postERP(makeReq("http://localhost:3000/api/erp/data", "POST", {
      action: "create_customer",
      payload: { organizationId: orgId, code: "C-S8", nameAr: "عميل الأداء" },
    }, headers))).json();
    assert(custRes.success, `create_customer failed: ${custRes.error}`);

    // Put stock in warehouse so invoices succeed under negative-stock block
    for (let i = 1; i <= 15; i++) {
      const invDate = i <= 5 ? "2026-02-10" : "2026-06-15";
      const invRes = await (await postERP(makeReq("http://localhost:3000/api/erp/data", "POST", {
        action: "create_sales_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          warehouseId: whId,
          invoiceNumber: i === 7 ? "INV-TARGET-777" : undefined,
          invoiceType: "quotation",
          customerId: custRes.data.id,
          customerName: i === 7 ? "عميل خاص مميز" : "عميل الأداء",
          date: invDate,
          dueDate: invDate,
          items: [{
            productId: prodIds[0],
            productName: "صنف أداء 1",
            sku: "S8-P-1",
            quantity: 1,
            unitPrice: 100,
            taxRate: 14,
            taxAmount: 14,
            discount: 0,
            total: 114,
          }],
          subtotal: 100,
          taxTotal: 14,
          grandTotal: 114,
          status: i % 3 === 0 ? "paid" : "unpaid",
          paidAmount: i % 3 === 0 ? 114 : 0,
          dueAmount: i % 3 === 0 ? 0 : 114,
        },
      }, headers))).json();
      assert(invRes.success, `create_sales_invoice ${i} failed: ${invRes.error}`);
    }

    const fullText = await (await getERP(makeReq("http://localhost:3000/api/erp/data", "GET", null, headers))).text();
    const modRes = await getModule(
      makeReq("http://localhost:3000/api/erp/modules/sales_invoices?page=1&limit=5", "GET", null, headers),
      { params: Promise.resolve({ module: "sales_invoices" }) }
    );
    const modText = await modRes.text();
    const modJson = JSON.parse(modText);

    assert.strictEqual(modJson.success, true);
    assert.strictEqual(modJson.items.length, 5, "Expected page limit 5");
    assert.strictEqual(modJson.pagination.total, 15, "Expected total 15 sales invoices");
    assert.strictEqual(modJson.pagination.totalPages, 3, "Expected 3 total pages");
    assert(modText.length < fullText.length, `Expected modular payload (${modText.length}) < full dump (${fullText.length})`);
    console.log(`  PASS: /api/erp/modules/sales_invoices paginated 5/15 (${modText.length}B vs full ${fullText.length}B)`);

    const searchJson = await (await getModule(
      makeReq("http://localhost:3000/api/erp/modules/sales_invoices?search=INV-TARGET-777&page=1&limit=10", "GET", null, headers),
      { params: Promise.resolve({ module: "sales_invoices" }) }
    )).json();
    assert.strictEqual(searchJson.items.length, 1);
    assert.strictEqual(searchJson.items[0].invoiceNumber, "INV-TARGET-777");
    console.log("  PASS: Server-side search filter returned exact target invoice");

    const prodMod = await (await getModule(
      makeReq("http://localhost:3000/api/erp/modules/products?search=%D8%AE%D8%A7%D8%B5&page=1&limit=5", "GET", null, headers),
      { params: Promise.resolve({ module: "products" }) }
    )).json();
    assert.strictEqual(prodMod.items.length, 1);
    console.log("  PASS: Products server-side search filter matched unique product");

    const auditMod = await (await getERP(
      makeReq("http://localhost:3000/api/erp/data?module=audit_logs&page=1&limit=7", "GET", null, headers)
    )).json();
    assert.strictEqual(auditMod.success, true);
    assert.strictEqual(auditMod.items.length, 7);
    assert(auditMod.pagination.total >= 20, `Expected >=20 audit rows, got ${auditMod.pagination.total}`);
    console.log(`  PASS: /api/erp/data?module=audit_logs returned 7 of ${auditMod.pagination.total} rows`);

    // 2. Behind-latest-migration alert & migration registry verification
    const curState = CentralControlPlane.getState();
    assert(curState.migrationRegistry.some((m) => m.versionNumber === "00011"), "Expected 00011 in migrationRegistry");

    const dbReg = curState.databaseRegistry.find((d) => d.companyId === testCompanyId);
    dbReg.schemaVersion = "00009";
    curState.tenantMigrationHistory = curState.tenantMigrationHistory.filter((h) => h.companyId !== testCompanyId);
    for (const m of curState.migrationRegistry.filter((m) => Number(m.versionNumber) <= 9)) {
      curState.tenantMigrationHistory.push({
        id: crypto.randomUUID(),
        companyId: testCompanyId,
        migrationVersion: m.versionNumber,
        migrationName: m.migrationName,
        executionMode: "baseline_seed",
        status: "succeeded",
        executionTimeMs: 10,
        checksumSha256: m.checksumSha256,
        logs: "baseline",
        executedBy: SUPER_ADMIN_USER_ID,
        executedAt: now,
      });
    }
    CentralControlPlane.saveState(curState);

    const cpJson = await (await getControlPlane(makeReq("http://localhost:3000/api/saas/control-plane", "GET", null, headers))).json();
    const targetComp = cpJson.companies.find((c) => c.id === testCompanyId);
    assert.strictEqual(targetComp.isBehindLatestMigration, true, "Expected isBehindLatestMigration=true");
    assert(targetComp.pendingMigrationsCount >= 2, `Expected >=2 pending (00010, 00011), got ${targetComp.pendingMigrationsCount}`);
    console.log(`  PASS: Control plane flags tenant behind latest migration (pending=${targetComp.pendingMigrationsCount})`);

    // Run pending migrations up to latest
    const expectedLatest = curState.migrationRegistry[curState.migrationRegistry.length - 1]?.versionNumber;
    const migRes = await TenantMigrationService.runTenantMigrations({
      companyId: testCompanyId,
      executionMode: "production",
      actorEmail: "admin@sanaderp.com",
    });
    assert.strictEqual(migRes.currentSchemaVersion, expectedLatest);
    console.log(`  PASS: TenantMigrationService upgraded behind tenant v00009 -> v${expectedLatest}`);

    console.log("ALL STEP 8 TESTS PASSED");
  } finally {
    TenantConnectionManager.evictCompanyConnection(testCompanyId);
    const tenantDir = path.join(ROOT, "data", "tenants", testCompanyId);
    if (fs.existsSync(tenantDir)) {
      try { fs.rmSync(tenantDir, { recursive: true, force: true }); } catch {}
    }
    CentralControlPlane.saveState(JSON.parse(savedRegistryJson));
  }
})().catch((err) => {
  console.error("STEP 8 TEST FAILED:", err);
  process.exit(1);
});
