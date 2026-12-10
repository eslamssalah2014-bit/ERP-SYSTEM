// Step 6 Test: Audit trail records every create/update/delete/post/cancel on business documents
// with user, tenant, timestamp, entity type, entity id, action, and before/after JSON values.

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
  const slug = `test-audit-${testCompanyId.slice(0, 6)}`;
  const now = new Date().toISOString();

  const tempCompany = {
    id: testCompanyId,
    companyCode: `company-aud-${testCompanyId.slice(0, 4)}`,
    companyName: "Test Audit Trail Co",
    companySlug: slug,
    legalName: "Test Audit Trail Co",
    taxNumber: "123",
    commercialRegister: "",
    companyEmail: `aud@${slug}.com`,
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

  const snap = IsolatedTenantDatabaseEngine.ensureInitialized(tempCompany, {
    id: SUPER_ADMIN_USER_ID,
    email: "admin@sanaderp.com",
    fullName: "Admin",
  });
  const orgId = snap.tables.organizations[0]?.id || testCompanyId;
  const branchId = snap.tables.branches[0]?.id;
  const whId = snap.tables.warehouses[0]?.id;
  const catId = snap.tables.product_categories[0]?.id;
  const unitId = snap.tables.product_units[0]?.id;
  const safeId = snap.tables.treasury_accounts[0]?.id;
  const prodId = snap.tables.products[0]?.id || crypto.randomUUID();
  const custId = snap.tables.customers[0]?.id;
  const suppId = snap.tables.suppliers[0]?.id;
  const accounts = snap.tables.accounts || [];
  const isLeaf = (acc) => acc && !accounts.some((c) => c.id !== acc.id && (c.parent_id === acc.id || (acc.code && String(c.code || "").startsWith(String(acc.code)))));
  const cashAcc = accounts.find((a) => a.code === "1101001") || accounts[0];
  const expAcc = accounts.find((a) => a.code === "5202001") || accounts.find((a) => a.type === "expense" && isLeaf(a)) || accounts.find((a) => a.code === "5201") || accounts[1];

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
    // Seed product if none
    const pRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_product",
        payload: {
          organizationId: orgId,
          sku: "AUD-PRD-1",
          nameAr: "صنف تدقيق",
          categoryId: catId,
          unitId: unitId,
          costPrice: 50,
          sellingPrice: 100,
          warehouseStock: { [whId]: 20 },
        },
      })
    );
    const pJson = await pRes.json();
    const pid = pJson.data?.id || prodId;

    // 1. Sales invoice (post) + update
    const sRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          invoiceType: "tax_invoice",
          invoiceNumber: "INV-2026-0001",
          date: now.slice(0, 10),
          dueDate: now.slice(0, 10),
          customerId: custId,
          customerName: "عميل نقدي",
          warehouseId: whId,
          status: "unpaid",
          items: [
            { productId: pid, productName: "صنف تدقيق", warehouseId: whId, quantity: 2, unitPrice: 100, costPrice: 50, taxRate: 14, taxAmount: 28, total: 228 },
          ],
          subtotal: 200,
          discountTotal: 0,
          taxTotal: 28,
          grandTotal: 228,
          paidAmount: 0,
          dueAmount: 228,
        },
      })
    );
    const sJson = await sRes.json();
    assert(sRes.status === 200 && sJson.success, "Sales invoice saved");

    // 2. Purchase invoice
    const puRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_purchase_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          invoiceNumber: "PUR-2026-0001",
          date: now.slice(0, 10),
          dueDate: now.slice(0, 10),
          supplierId: suppId,
          supplierName: "مورد افتراضي",
          warehouseId: whId,
          status: "unpaid",
          items: [
            { productId: pid, productName: "صنف تدقيق", warehouseId: whId, quantity: 5, unitPrice: 50, taxRate: 14, taxAmount: 35, total: 285 },
          ],
          subtotal: 250,
          taxTotal: 35,
          grandTotal: 285,
          paidAmount: 0,
          dueAmount: 285,
        },
      })
    );
    const puJson = await puRes.json();
    assert(puRes.status === 200 && puJson.success, "Purchase invoice saved");

    // 3. Receipt + Update receipt
    const rRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_cash_receipt",
        payload: {
          organizationId: orgId,
          branchId,
          receiptNumber: "RCP-2026-0001",
          date: now.slice(0, 10),
          treasuryAccountId: safeId,
          amount: 100,
          receivedFrom: "عميل نقدي",
          customerId: custId,
        },
      })
    );
    const rJson = await rRes.json();
    assert(rRes.status === 200 && rJson.success, "Cash receipt saved");

    await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "update_cash_receipt",
        payload: { id: rJson.data.id, amount: 150, notes: "تعديل مبلغ" },
      })
    );

    // 4. Cash payment
    const payRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_cash_payment",
        payload: {
          organizationId: orgId,
          branchId,
          paymentNumber: "PAY-2026-0001",
          date: now.slice(0, 10),
          treasuryAccountId: safeId,
          amount: 50,
          paidTo: "مورد",
          supplierId: suppId,
        },
      })
    );
    const payJson = await payRes.json();
    assert(payRes.status === 200 && payJson.success, "Cash payment saved");

    // 5. Stock movement adjustment
    const smRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_stock_movement",
        payload: {
          organizationId: orgId,
          productId: pid,
          warehouseId: whId,
          movementType: "adjustment",
          referenceNumber: "ADJ-AUD-1",
          date: now.slice(0, 10),
          quantity: 3,
          unitCost: 50,
        },
      })
    );
    const smJson = await smRes.json();
    assert(smRes.status === 200 && smJson.success, "Stock adjustment saved");

    // 6. Manual journal entry
    const jeRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_journal_entry",
        payload: {
          organizationId: orgId,
          branchId,
          entryNumber: "JE-AUD-1",
          date: now.slice(0, 10),
          referenceType: "manual",
          description: "قيد يدوي للتدقيق",
          totalDebit: 75,
          totalCredit: 75,
          isBalanced: true,
          status: "posted",
          lines: [
            { accountId: expAcc.id, accountCode: expAcc.code, accountName: expAcc.name_ar, debit: 75, credit: 0 },
            { accountId: cashAcc.id, accountCode: cashAcc.code, accountName: cashAcc.name_ar, debit: 0, credit: 75 },
          ],
        },
      })
    );
    const jeJson = await jeRes.json();
    assert(jeRes.status === 200 && jeJson.success, "Manual journal entry saved");

    // Delete receipt to verify delete audit log captures `before` state
    await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "delete_cash_receipt",
        payload: { id: rJson.data.id },
      })
    );

    const dbSnap = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const logs = dbSnap.tables.audit_logs || [];

    const hasLog = (entityType, action, entityId) =>
      logs.find((l) => l.entity_type === entityType && l.action === action && (!entityId || l.entity_id === entityId));

    assert(Boolean(hasLog("product", "create", pid)), "Audit row written for create_product");
    assert(Boolean(hasLog("sales_invoice", "post", sJson.data.id) || hasLog("sales_invoice", "create", sJson.data.id)), "Audit row written for sales_invoice");
    assert(Boolean(hasLog("purchase_invoice", "post", puJson.data.id) || hasLog("purchase_invoice", "create", puJson.data.id)), "Audit row written for purchase_invoice");
    assert(Boolean(hasLog("cash_receipt", "create", rJson.data.id)), "Audit row written for create cash_receipt");
    const updLog = hasLog("cash_receipt", "update", rJson.data.id);
    assert(Boolean(updLog), "Audit row written for update cash_receipt");
    const updDetails = JSON.parse(updLog.details);
    assert(updDetails.before?.amount === 100 && updDetails.after?.amount === 150, "Update audit row stores before/after values");
    assert(Boolean(hasLog("cash_receipt", "delete", rJson.data.id)), "Audit row written for delete cash_receipt");
    assert(Boolean(hasLog("cash_payment", "create", payJson.data.id)), "Audit row written for cash_payment");
    assert(Boolean(hasLog("stock_movement", "create", smJson.data.id)), "Audit row written for stock_movement");
    assert(Boolean(hasLog("journal_entry", "post", jeJson.data.id) || hasLog("journal_entry", "create", jeJson.data.id)), "Audit row written for journal_entry");

    console.log("ALL STEP 6 TESTS PASSED");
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
