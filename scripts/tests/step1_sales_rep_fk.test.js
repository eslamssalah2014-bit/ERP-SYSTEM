// Step 1 Test: Sales posting fails with sales_invoices_sales_rep_id_fkey when logged-in control-plane
// user has no row in tenant's `users` table (e.g. tenant el-nour), and raw DB errors leak to response.
// Also verifies user upsert on login / switch_company and Arabic error mapping.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const ts = require("typescript");
const Module = require("module");

const ROOT = path.resolve(__dirname, "..", "..");
const srcRoot = path.join(ROOT, "src");

// Load .env.local if present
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
const authRoute = require("../../src/app/api/saas/auth/route.ts");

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

  // Create an isolated ephemeral test tenant mimicking el-nour (where super_admin is a member in control plane,
  // but has NO row in tenant's local `users` table yet).
  const testCompanyId = crypto.randomUUID();
  const slug = `test-elnour-${testCompanyId.slice(0, 6)}`;
  const ownerId = crypto.randomUUID();
  const now = new Date().toISOString();

  const tempCompany = {
    id: testCompanyId,
    companyCode: `company-test-${testCompanyId.slice(0, 4)}`,
    companyName: "Test El-Nour",
    companySlug: slug,
    legalName: "Test El-Nour",
    taxNumber: "123",
    commercialRegister: "",
    companyEmail: `ceo@${slug}.com`,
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

  // Initialize isolated DB with only `ownerId` in `users` (NOT SUPER_ADMIN_USER_ID!)
  const snap = IsolatedTenantDatabaseEngine.ensureInitialized(tempCompany, {
    id: ownerId,
    email: `ceo@${slug}.com`,
    fullName: "El-Nour CEO",
  });
  // Seed one customer and one product in the isolated DB
  const custId = crypto.randomUUID();
  const prodId = crypto.randomUUID();
  const whId = snap.tables.warehouses[0].id;
  const branchId = snap.tables.branches[0].id;
  snap.tables.customers.push({
    id: custId,
    organization_id: testCompanyId,
    code: "C-001",
    name_ar: "عميل اختبار",
    name_en: "Test Customer",
    current_balance: 0,
    status: "active",
    created_at: now,
  });
  snap.tables.products.push({
    id: prodId,
    organization_id: testCompanyId,
    sku: "SKU-T1",
    name_ar: "صنف اختبار",
    name_en: "Test Item",
    cost_price: 50,
    selling_price: 100,
    tax_rate: 14,
    min_stock_level: 1,
    status: "active",
    created_at: now,
  });
  snap.tables.product_warehouse_stock.push({
    product_id: prodId,
    warehouse_id: whId,
    quantity: 20,
    reserved_quantity: 0,
  });
  IsolatedTenantDatabaseEngine.saveSnapshot(testCompanyId, snap);

  // Wrap client's `.from("sales_invoices")` with strict PostgreSQL FK simulation:
  // `insert or update on table "sales_invoices" violates foreign key constraint "sales_invoices_sales_rep_id_fkey"`
  const client = TenantConnectionManager.getClientForCompany(testCompanyId);
  const origFrom = client.from.bind(client);
  client.from = function (tableName) {
    const qb = origFrom(tableName);
    if (tableName === "sales_invoices") {
      const origInsert = qb.insert.bind(qb);
      const origUpsert = qb.upsert.bind(qb);
      const checkFk = (payload) => {
        const rows = Array.isArray(payload) ? payload : [payload];
        const currentUsers = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId).tables.users || [];
        for (const r of rows) {
          if (r.sales_rep_id !== null && r.sales_rep_id !== undefined && r.sales_rep_id !== "") {
            const exists = currentUsers.some((u) => u.id === r.sales_rep_id);
            if (!exists) {
              return {
                message: 'insert or update on table "sales_invoices" violates foreign key constraint "sales_invoices_sales_rep_id_fkey"',
                code: "23503",
              };
            }
          }
        }
        return null;
      };
      qb.insert = (vals) => {
        const fkErr = checkFk(vals);
        if (fkErr) {
          return {
            select: () => ({ single: async () => ({ data: null, error: fkErr }), maybeSingle: async () => ({ data: null, error: fkErr }) }),
            then: (res) => Promise.resolve({ data: null, error: fkErr }).then(res),
          };
        }
        return origInsert(vals);
      };
      qb.upsert = (vals, opts) => {
        const fkErr = checkFk(vals);
        if (fkErr) {
          return {
            select: () => ({ single: async () => ({ data: null, error: fkErr }), maybeSingle: async () => ({ data: null, error: fkErr }) }),
            then: (res) => Promise.resolve({ data: null, error: fkErr }).then(res),
          };
        }
        return origUpsert(vals, opts);
      };
    }
    return qb;
  };

  try {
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

    // 1. Test sales invoice creation where client sends an unknown salesRepId (not in tenant users!)
    const unknownRepId = crypto.randomUUID();
    const res1 = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: testCompanyId,
          branchId,
          invoiceType: "tax_invoice",
          customerId: custId,
          customerName: "عميل اختبار",
          salesRepId: unknownRepId, // Foreign ID not in tenant users
          salesRepName: "Unknown Rep",
          warehouseId: whId,
          status: "unpaid",
          items: [
            {
              productId: prodId,
              productName: "صنف اختبار",
              warehouseId: whId,
              quantity: 2,
              unitPrice: 100,
              costPrice: 50,
              taxRate: 14,
              taxAmount: 28,
              total: 228,
            },
          ],
          subtotal: 200,
          discountTotal: 0,
          taxTotal: 28,
          grandTotal: 228,
          paidAmount: 0,
          dueAmount: 228,
          createdBy: "Admin",
        },
      })
    );
    const json1 = await res1.json();
    console.log("  create_sales_invoice result:", res1.status, JSON.stringify(json1).slice(0, 200));
    assert(res1.status === 200 && json1.success === true, "Sales invoice saves cleanly even if salesRepId is missing from tenant users");
    assert(json1.data.salesRepId === null || json1.data.salesRepId === undefined, "salesRepId falls back to null instead of failing FK");
    assert(
      (IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId).tables.users || []).some((u) => u.id === SUPER_ADMIN_USER_ID),
      "Logged-in user auto-synced into tenant users table"
    );

    // 2. Check no raw DB errors leak if FK / DB error ever triggers
    const origUsers = snap.tables.users;
    // Simulate unexpected DB error on insert
    const prevFrom2 = client.from;
    client.from = function (t) {
      if (t === "sales_invoices") {
        return {
          upsert: () => ({
            select: () => ({
              single: async () => ({
                data: null,
                error: { code: "23503", message: 'insert or update on table "sales_invoices" violates foreign key constraint "raw_secret_fk"' },
              }),
            }),
          }),
          select: origFrom(t).select.bind(origFrom(t)),
        };
      }
      return prevFrom2(t);
    };
    const resErr = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: testCompanyId,
          branchId,
          invoiceType: "tax_invoice",
          customerId: custId,
          customerName: "عميل اختبار",
          warehouseId: whId,
          status: "unpaid",
          items: [
            {
              productId: prodId,
              productName: "صنف اختبار",
              warehouseId: whId,
              quantity: 1,
              unitPrice: 100,
              costPrice: 50,
              taxRate: 14,
              taxAmount: 14,
              total: 114,
            },
          ],
          subtotal: 100,
          discountTotal: 0,
          taxTotal: 14,
          grandTotal: 114,
          paidAmount: 0,
          dueAmount: 114,
        },
      })
    );
    client.from = prevFrom2;
    const jsonErr = await resErr.json();
    assert(resErr.status >= 400 && !jsonErr.success, "DB error returns error response");
    const errStr = String(jsonErr.error || jsonErr.message || "");
    assert(!errStr.includes("violates foreign key") && !errStr.includes("raw_secret_fk"), "Raw DB error is NOT leaked to user");
    assert(errStr.includes("تعذر حفظ الفاتورة"), "User receives Arabic error message");

    // 3. Test switch_company upserts user into tenant `users` table
    const switchRes = await authRoute.POST(
      makeReq("http://localhost/api/saas/auth", "POST", headers, {
        action: "switch_company",
        companyId: testCompanyId,
      })
    );
    assert(switchRes.status === 200, "switch_company succeeded");
    const usersAfterSwitch = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId).tables.users || [];
    assert(
      usersAfterSwitch.some((u) => u.id === SUPER_ADMIN_USER_ID || u.email === "admin@sanaderp.com"),
      "switch_company upserts current user into tenant users table"
    );

    console.log("ALL STEP 1 TESTS PASSED");
  } finally {
    // Clean up ephemeral test tenant directory & in-memory state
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
