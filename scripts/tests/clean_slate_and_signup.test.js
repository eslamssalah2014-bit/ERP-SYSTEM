/**
 * Clean-Slate Platform & Fresh Signup Verification Suite
 * Covers:
 * 1) CentralControlPlane clean-slate init has 0 companies & only super_admin
 * 2) Unknown/missing tenant header/token never falls back to any default company (4xx Arabic error)
 * 3) Super admin logs in with 0 companies -> lands cleanly, /api/saas/control-plane & /api/health healthy
 * 4) Automatic migration runner upgrades behind tenants to 00011 and flags failures cleanly for Retry
 * 5) Fresh signup via /api/saas/signup -> latest schema 00011 -> immediately posts:
 *    sales invoice, cash POS sale, purchase invoice, linked receipt, linked payment
 */
const assert = require("assert");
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
// Isolate control-plane unit tests from live Central Supabase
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

const {
  CentralControlPlane,
  SUPER_ADMIN_USER_ID,
} = require("../../src/lib/saas/control-plane.ts");
const { TenantMigrationService } = require("../../src/lib/saas/tenant-connection-manager.ts");
const { IsolatedTenantDatabaseEngine } = require("../../src/lib/saas/isolated-tenant-db.ts");
const authRoute = require("../../src/app/api/saas/auth/route.ts");
const signupRoute = require("../../src/app/api/saas/signup/route.ts");
const cpRoute = require("../../src/app/api/saas/control-plane/route.ts");
const healthRoute = require("../../src/app/api/health/route.ts");
const erpRoute = require("../../src/app/api/erp/data/route.ts");

function makeReq(url, method = "GET", headers = {}, body = null) {
  return new Request(url, {
    method,
    headers: new Headers({ "Content-Type": "application/json", ...headers }),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

(async () => {
  const registryPath = path.join(ROOT, "data", "control-plane", "central_registry.json");
  const hadRegistry = fs.existsSync(registryPath);
  const originalRegistryRaw = hadRegistry ? fs.readFileSync(registryPath, "utf8") : null;
  const createdTenantDirs = [];

  try {
    // Force a true clean-slate initial control plane state
    if (fs.existsSync(registryPath)) {
      fs.unlinkSync(registryPath);
    }
    const cleanState = await CentralControlPlane.ensureReady(true);

    // 1. Clean-slate assertions
    console.log("--- [1] Clean-slate state (0 companies) ---");
    assert.strictEqual(cleanState.companies.length, 0, "Expected 0 companies on clean slate");
    assert.strictEqual(cleanState.users.length, 1, "Expected only super_admin user");
    assert.strictEqual(cleanState.users[0].id, SUPER_ADMIN_USER_ID);
    assert.strictEqual(cleanState.users[0].platformRole, "super_admin");
    assert.ok(cleanState.roles.length > 0, "Expected platform roles seeded");
    assert.ok(cleanState.plans.length > 0, "Expected subscription plans seeded");
    console.log("  PASS: 0 companies, only super_admin + roles + plans");

    // 2. Super-admin login with 0 companies
    console.log("--- [2] Super-admin login with 0 companies ---");
    const loginRes = await authRoute.POST(
      makeReq("http://localhost:3000/api/saas/auth", "POST", {}, {
        action: "login",
        email: "admin@sanaderp.com",
        password: "Sanad@2026",
      })
    );
    const loginJson = await loginRes.json();
    assert.strictEqual(loginRes.status, 200, "Super admin login must succeed with 0 companies");
    assert.strictEqual(loginJson.success, true);
    assert.strictEqual(loginJson.activeCompany, null);
    assert.strictEqual(loginJson.user.platformRole, "super_admin");
    const adminToken = loginJson.token;

    const sessionRes = await authRoute.GET(
      makeReq("http://localhost:3000/api/saas/auth", "GET", {
        "x-sanad-session-token": adminToken,
      })
    );
    const sessionJson = await sessionRes.json();
    assert.strictEqual(sessionRes.status, 200);
    assert.strictEqual(sessionJson.authenticated, true);
    assert.strictEqual(sessionJson.activeCompany, null);
    assert.deepStrictEqual(sessionJson.memberships, []);

    const cpRes = await cpRoute.GET(
      makeReq("http://localhost:3000/api/saas/control-plane", "GET", {
        "x-sanad-session-token": adminToken,
      })
    );
    const cpJson = await cpRes.json();
    assert.strictEqual(cpRes.status, 200);
    assert.strictEqual(cpJson.metrics.totalCompanies, 0);

    const healthRes = await healthRoute.GET();
    const healthJson = await healthRes.json();
    assert.strictEqual(healthRes.status, 200);
    assert.strictEqual(healthJson.status, "healthy");
    console.log("  PASS: admin login, GET auth, /api/saas/control-plane, /api/health all healthy with 0 companies");

    // 3. Unknown / missing tenant never falls back to a default company
    console.log("--- [3] Strict tenant resolution (no default fallback) ---");
    const noTenantRes = await erpRoute.GET(
      makeReq("http://localhost:3000/api/erp/data", "GET", {
        "x-sanad-session-token": adminToken,
      })
    );
    const noTenantJson = await noTenantRes.json();
    assert.ok(noTenantRes.status >= 400 && noTenantRes.status < 500, "Missing tenant must return 4xx");
    assert.strictEqual(noTenantJson.code, "TENANT_CONTEXT_REQUIRED");
    assert.ok(/[\u0600-\u06FF]/.test(noTenantJson.error), "Error message must be in Arabic");

    const unknownTenantRes = await erpRoute.GET(
      makeReq("http://localhost:3000/api/erp/data", "GET", {
        "x-sanad-session-token": adminToken,
        "x-sanad-company-id": "non-existent-tenant-999",
      })
    );
    const unknownTenantJson = await unknownTenantRes.json();
    assert.ok(unknownTenantRes.status >= 400 && unknownTenantRes.status < 500, "Unknown tenant must return 4xx");
    assert.ok(["COMPANY_NOT_FOUND", "TENANT_CONTEXT_REQUIRED"].includes(unknownTenantJson.code));
    assert.ok(/[\u0600-\u06FF]/.test(unknownTenantJson.error), "Error message must be in Arabic");
    console.log("  PASS: Missing & unknown tenants rejected with 4xx Arabic errors");

    // 4. Sign up a brand-new company -> latest schema 00012 -> post all 5 documents immediately
    console.log("--- [4] Brand-new signup -> schema 00012 -> 5 immediate postings ---");
    const slug = `fresh-test-${Date.now()}`;
    const signupRes = await signupRoute.POST(
      makeReq("http://localhost:3000/api/saas/signup", "POST", {}, {
        companyName: "شركة التجربة الطازجة",
        companySlug: slug,
        adminFullName: "مدير التجربة",
        adminEmail: `owner-${Date.now()}@fresh-test.local`,
        adminPassword: "Fresh@2026",
        planCode: "business",
        billingCycle: "monthly",
        startTrial: true,
        currency: "EGP",
      })
    );
    const signupJson = await signupRes.json();
    assert.strictEqual(signupRes.status, 200, `Signup failed: ${JSON.stringify(signupJson)}`);
    assert.strictEqual(signupJson.success, true);

    const newCompanyId = signupJson.company.id;
    createdTenantDirs.push(path.join(ROOT, "data", "tenants", newCompanyId));

    const expectedLatestVersion =
      CentralControlPlane.getState().migrationRegistry.slice(-1)[0]?.versionNumber || "00013";
    const dbReg = CentralControlPlane.getState().databaseRegistry.find(
      (d) => d.companyId === newCompanyId
    );
    assert.strictEqual(dbReg.schemaVersion, expectedLatestVersion, `New company must start at latest schema ${expectedLatestVersion}`);

    // Extract session token from Set-Cookie
    const setCookieHeader = signupRes.headers.get("set-cookie") || "";
    const tokMatch = /sanad_session_token=([^;]+)/.exec(setCookieHeader);
    assert.ok(tokMatch && tokMatch[1], "Signup must issue session cookie");
    const freshToken = decodeURIComponent(tokMatch[1]);
    const freshHeaders = {
      "x-sanad-session-token": freshToken,
      "x-sanad-company-id": newCompanyId,
    };

    // Hydrate / bootstrap baseline entities
    const getRes = await erpRoute.GET(makeReq("http://localhost:3000/api/erp/data", "GET", freshHeaders));
    const getJson = await getRes.json();
    assert.strictEqual(getRes.status, 200);
    const erpData = getJson.data;
    const whId = erpData.warehouses[0].id;
    const cashSafe = erpData.treasuryAccounts.find((t) => t.type === "cash_box") || erpData.treasuryAccounts[0];

    // Create a product with stock 50, a customer, and a supplier
    const prodRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", freshHeaders, {
        action: "create_product",
        payload: {
          sku: "FRESH-001",
          nameAr: "زيت زيتون بكر",
          costPrice: 100,
          sellingPrice: 200,
          taxRate: 14,
          warehouseStock: { [whId]: 50 },
        },
      })
    );
    const prodJson = await prodRes.json();
    assert.strictEqual(prodRes.status, 200, `Product failed: ${JSON.stringify(prodJson)}`);
    const prodId = prodJson.data.id;

    const custRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", freshHeaders, {
        action: "create_customer",
        payload: { nameAr: "عميل بداية نظيفة", mobile: "01055551111" },
      })
    );
    const custJson = await custRes.json();
    assert.strictEqual(custRes.status, 200);
    const custId = custJson.data.id;

    const suppRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", freshHeaders, {
        action: "create_supplier",
        payload: { nameAr: "مورد بداية نظيفة", mobile: "01055552222" },
      })
    );
    const suppJson = await suppRes.json();
    assert.strictEqual(suppRes.status, 200);
    const suppId = suppJson.data.id;

    // 4a. Sales Invoice (credit)
    const sinvRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", freshHeaders, {
        action: "create_sales_invoice",
        payload: {
          date: "2026-12-10",
          customerId: custId,
          customerName: "عميل بداية نظيفة",
          warehouseId: whId,
          status: "unpaid",
          subtotal: 400,
          taxTotal: 56,
          grandTotal: 456,
          paidAmount: 0,
          dueAmount: 456,
          items: [{ productId: prodId, productName: "زيت زيتون بكر", warehouseId: whId, quantity: 2, unitPrice: 200, costPrice: 100, taxRate: 14, taxAmount: 56, total: 456 }],
        },
      })
    );
    const sinvJson = await sinvRes.json();
    assert.strictEqual(sinvRes.status, 200, `Sales invoice failed: ${JSON.stringify(sinvJson)}`);
    const salesInvId = sinvJson.data.id;

    // 4b. Open POS shift + Cash POS sale
    const shiftRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", freshHeaders, {
        action: "open_pos_shift",
        payload: { treasuryAccountId: cashSafe.id, openingBalance: 0 },
      })
    );
    assert.strictEqual(shiftRes.status, 200, "Opening POS shift failed");

    const posRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", freshHeaders, {
        action: "create_sales_invoice",
        payload: {
          source: "pos",
          invoiceNumber: "POS-NEW-1",
          date: "2026-12-10",
          warehouseId: whId,
          status: "paid",
          paymentMethod: "cash",
          treasuryAccountId: cashSafe.id,
          subtotal: 200,
          taxTotal: 28,
          grandTotal: 228,
          paidAmount: 228,
          dueAmount: 0,
          items: [{ productId: prodId, productName: "زيت زيتون بكر", warehouseId: whId, quantity: 1, unitPrice: 200, costPrice: 100, taxRate: 14, taxAmount: 28, total: 228 }],
        },
      })
    );
    const posJson = await posRes.json();
    assert.strictEqual(posRes.status, 200, `POS sale failed: ${JSON.stringify(posJson)}`);

    // 4c. Purchase Invoice (unpaid)
    const pinvRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", freshHeaders, {
        action: "create_purchase_invoice",
        payload: {
          date: "2026-12-10",
          supplierId: suppId,
          supplierName: "مورد بداية نظيفة",
          warehouseId: whId,
          status: "unpaid",
          subtotal: 500,
          taxTotal: 70,
          grandTotal: 570,
          paidAmount: 0,
          dueAmount: 570,
          items: [{ productId: prodId, productName: "زيت زيتون بكر", warehouseId: whId, quantity: 5, unitCost: 100, taxRate: 14, taxAmount: 70, total: 570 }],
        },
      })
    );
    const pinvJson = await pinvRes.json();
    assert.strictEqual(pinvRes.status, 200, `Purchase invoice failed: ${JSON.stringify(pinvJson)}`);
    const purchInvId = pinvJson.data.id;

    // 4d. Linked Receipt against sales invoice
    const rcpRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", freshHeaders, {
        action: "create_cash_receipt",
        payload: {
          date: "2026-12-10",
          treasuryAccountId: cashSafe.id,
          amount: 456,
          receivedFrom: "عميل بداية نظيفة",
          customerId: custId,
          invoiceAllocations: [{ invoiceId: salesInvId, amount: 456 }],
        },
      })
    );
    const rcpJson = await rcpRes.json();
    assert.strictEqual(rcpRes.status, 200, `Receipt failed: ${JSON.stringify(rcpJson)}`);

    // 4e. Linked Payment against purchase invoice
    const payRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", freshHeaders, {
        action: "create_cash_payment",
        payload: {
          date: "2026-12-10",
          treasuryAccountId: cashSafe.id,
          amount: 570,
          paidTo: "مورد بداية نظيفة",
          supplierId: suppId,
          invoiceAllocations: [{ invoiceId: purchInvId, amount: 570 }],
        },
      })
    );
    const payJson = await payRes.json();
    assert.strictEqual(payRes.status, 200, `Payment failed: ${JSON.stringify(payJson)}`);

    const postHydrate = await (
      await erpRoute.GET(makeReq("http://localhost:3000/api/erp/data", "GET", freshHeaders))
    ).json();
    const updatedSInv = postHydrate.data.salesInvoices.find((i) => i.id === salesInvId);
    const updatedPInv = postHydrate.data.purchaseInvoices.find((i) => i.id === purchInvId);
    assert.strictEqual(updatedSInv.status, "paid", "Sales invoice must become paid after receipt");
    assert.strictEqual(updatedPInv.status, "paid", "Purchase invoice must become paid after payment");
    console.log("  PASS: Fresh company posted Sales, POS, Purchase, Receipt, Payment cleanly");

    // 5. Automatic migration runner + failed flag test
    console.log("--- [5] Automatic migration runner & Retry flag ---");
    const stateBeforeMig = CentralControlPlane.getState();
    const regRow = stateBeforeMig.databaseRegistry.find((d) => d.companyId === newCompanyId);
    regRow.schemaVersion = "00010";
    stateBeforeMig.tenantMigrationHistory = stateBeforeMig.tenantMigrationHistory.filter(
      (h) => !(h.companyId === newCompanyId && Number(h.migrationVersion) >= 11)
    );
    CentralControlPlane.saveState(stateBeforeMig);

    const migSummary = await TenantMigrationService.runAllPendingMigrations({
      actorEmail: "boot-test@mokhalasa.local",
    });
    assert.strictEqual(migSummary.migrated.length, 1, "Auto-migration runner must upgrade behind tenant");
    assert.strictEqual(
      CentralControlPlane.getState().databaseRegistry.find((d) => d.companyId === newCompanyId).schemaVersion,
      expectedLatestVersion
    );

    // Boot runner (onlySchemaPerTenant: true) must skip dedicated_supabase tenants completely
    const stateDed = CentralControlPlane.getState();
    const regDed = stateDed.databaseRegistry.find((d) => d.companyId === newCompanyId);
    regDed.schemaVersion = "00009";
    regDed.connectionMode = "dedicated_supabase";
    CentralControlPlane.saveState(stateDed);

    const bootSkipDed = await TenantMigrationService.runAllPendingMigrations({
      actorEmail: "boot-test@mokhalasa.local",
      onlySchemaPerTenant: true,
    });
    assert.strictEqual(bootSkipDed.migrated.length, 0, "Boot migration runner must skip dedicated_supabase");
    assert.strictEqual(bootSkipDed.failed.length, 0, "Boot migration runner must not touch dedicated_supabase");

    // Simulate a failing schema_per_tenant migration (missing Central DB creds in unit test)
    const stateBeforeFail = CentralControlPlane.getState();
    const regFail = stateBeforeFail.databaseRegistry.find((d) => d.companyId === newCompanyId);
    regFail.schemaVersion = "00011";
    regFail.connectionMode = "schema_per_tenant";
    regFail.lastMigrationStatus = "idle";
    stateBeforeFail.tenantMigrationHistory = stateBeforeFail.tenantMigrationHistory.filter(
      (h) => !(h.companyId === newCompanyId && Number(h.migrationVersion) >= 12)
    );
    CentralControlPlane.saveState(stateBeforeFail);

    const failSummary = await TenantMigrationService.runAllPendingMigrations({
      actorEmail: "boot-test@mokhalasa.local",
      onlySchemaPerTenant: true,
    });
    assert.strictEqual(failSummary.failed.length, 1, "Failing schema_per_tenant migration must be captured in failed[]");
    const regAfterFail = CentralControlPlane.getState().databaseRegistry.find((d) => d.companyId === newCompanyId);
    assert.strictEqual(regAfterFail.lastMigrationStatus, "failed", "Failing migration must flag lastMigrationStatus=failed");
    console.log("  PASS: Boot migration runner restricts to schema_per_tenant, skips dedicated_supabase, & flags failures cleanly");

    console.log("\nALL CLEAN-SLATE & FRESH SIGNUP CHECKS PASSED!");
  } finally {
    // Restore original local control plane registry & remove temp tenant folder
    for (const dir of createdTenantDirs) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
        IsolatedTenantDatabaseEngine.clearCache?.(path.basename(dir));
      } catch {}
    }
    if (hadRegistry && originalRegistryRaw !== null) {
      fs.writeFileSync(registryPath, originalRegistryRaw, "utf8");
    } else if (!hadRegistry && fs.existsSync(registryPath)) {
      fs.unlinkSync(registryPath);
    }
  }
})().catch((err) => {
  console.error("CLEAN SLATE TEST FAILED:", err);
  process.exit(1);
});
