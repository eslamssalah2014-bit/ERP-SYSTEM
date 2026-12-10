// Step 2 Test: POS Cash/Card/Credit/Split Payment GL & Treasury Posting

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
  const slug = `test-pos-${testCompanyId.slice(0, 6)}`;
  const now = new Date().toISOString();

  const tempCompany = {
    id: testCompanyId,
    companyCode: `company-pos-${testCompanyId.slice(0, 4)}`,
    companyName: "Test POS Co",
    companySlug: slug,
    legalName: "Test POS Co",
    taxNumber: "123",
    commercialRegister: "",
    companyEmail: `pos@${slug}.com`,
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

  // Add VAT Output account 2102002 if missing in baseline seed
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
  const prodId = crypto.randomUUID();
  const whId = snap.tables.warehouses[0].id;
  const branchId = snap.tables.branches[0].id;
  const cashSafe = snap.tables.treasury_accounts.find((t) => t.type === "cash" || t.type === "cash_box");
  const bankAcc = snap.tables.treasury_accounts.find((t) => t.type === "bank" || t.type === "bank_account");

  snap.tables.customers.push({
    id: custId,
    organization_id: testCompanyId,
    code: "C-POS",
    name_ar: "عميل نقدي",
    name_en: "POS Cust",
    current_balance: 0,
    status: "active",
    created_at: now,
  });
  snap.tables.products.push({
    id: prodId,
    organization_id: testCompanyId,
    sku: "SKU-P1",
    name_ar: "صنف بوز",
    name_en: "POS Item",
    cost_price: 40,
    selling_price: 100,
    tax_rate: 14,
    min_stock_level: 1,
    status: "active",
    created_at: now,
  });
  snap.tables.product_warehouse_stock.push({
    product_id: prodId,
    warehouse_id: whId,
    quantity: 50,
    reserved_quantity: 0,
  });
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
    // Open a POS shift if pos_shifts exists in later steps (seed cleanly in case Step 7 runs later)
    const currSnap = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    currSnap.tables.pos_shifts = currSnap.tables.pos_shifts || [];
    currSnap.tables.pos_shifts.push({
      id: crypto.randomUUID(),
      organization_id: testCompanyId,
      branch_id: branchId,
      treasury_account_id: cashSafe.id,
      user_id: SUPER_ADMIN_USER_ID,
      user_name: "Admin",
      opening_balance: 0,
      status: "open",
      opened_at: now,
    });
    IsolatedTenantDatabaseEngine.saveSnapshot(testCompanyId, currSnap);

    // 1. CASH POS SALE: 114 EGP
    const resCash = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: testCompanyId,
          branchId,
          invoiceType: "tax_invoice",
          invoiceNumber: "POS-2026-0001",
          date: now.slice(0, 10),
          dueDate: now.slice(0, 10),
          customerId: custId,
          customerName: "عميل نقدي",
          warehouseId: whId,
          status: "paid",
          paymentMethod: "cash",
          treasuryAccountId: cashSafe.id,
          items: [
            {
              productId: prodId,
              productName: "صنف بوز",
              warehouseId: whId,
              quantity: 1,
              unitPrice: 100,
              costPrice: 40,
              taxRate: 14,
              taxAmount: 14,
              total: 114,
            },
          ],
          subtotal: 100,
          discountTotal: 0,
          taxTotal: 14,
          grandTotal: 114,
          paidAmount: 114,
          dueAmount: 0,
          notes: "نقطة بيع كاشير سريعة (POS)",
        },
      })
    );
    const jCash = await resCash.json();
    assert(resCash.status === 200 && jCash.success, "Cash POS sale saved");

    let dbAfterCash = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const jeCash = dbAfterCash.tables.journal_entries.find((j) => j.reference_id === jCash.data.id);
    const linesCash = dbAfterCash.tables.journal_lines.filter((l) => l.journal_entry_id === jeCash.id);
    const drCashBox = linesCash.find((l) => l.account_code === "1101001" && Number(l.debit) > 0);
    const drArCash = linesCash.find((l) => l.account_code === "1102001" && Number(l.debit) > 0);
    assert(Boolean(drCashBox) && Number(drCashBox.debit) === 114, `Cash POS debits 1101001 by 114 (got ${drCashBox?.debit || 0})`);
    assert(!drArCash, "Cash POS does NOT debit 1102001 Customers");

    const updatedSafe = dbAfterCash.tables.treasury_accounts.find((t) => t.id === cashSafe.id);
    assert(Number(updatedSafe.balance) === 114, `Safe balance increased to 114 (got ${updatedSafe.balance})`);

    // 2. CARD POS SALE: 228 EGP
    const resCard = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: testCompanyId,
          branchId,
          invoiceType: "tax_invoice",
          invoiceNumber: "POS-2026-0002",
          date: now.slice(0, 10),
          dueDate: now.slice(0, 10),
          customerId: custId,
          customerName: "عميل نقدي",
          warehouseId: whId,
          status: "paid",
          paymentMethod: "card",
          treasuryAccountId: bankAcc.id,
          items: [
            {
              productId: prodId,
              productName: "صنف بوز",
              warehouseId: whId,
              quantity: 2,
              unitPrice: 100,
              costPrice: 40,
              taxRate: 14,
              taxAmount: 28,
              total: 228,
            },
          ],
          subtotal: 200,
          discountTotal: 0,
          taxTotal: 28,
          grandTotal: 228,
          paidAmount: 228,
          dueAmount: 0,
          notes: "نقطة بيع كاشير سريعة (POS)",
        },
      })
    );
    const jCard = await resCard.json();
    assert(resCard.status === 200 && jCard.success, "Card POS sale saved");
    const dbAfterCard = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const jeCard = dbAfterCard.tables.journal_entries.find((j) => j.reference_id === jCard.data.id);
    const linesCard = dbAfterCard.tables.journal_lines.filter((l) => l.journal_entry_id === jeCard.id);
    const drCardLine = linesCard.find((l) => l.account_code === "1101002" && Number(l.debit) > 0);
    assert(Boolean(drCardLine) && Number(drCardLine.debit) === 228, "Card POS debits 1101002 Bank/Card clearing by 228");
    const updatedBank = dbAfterCard.tables.treasury_accounts.find((t) => t.id === bankAcc.id);
    assert(Number(updatedBank.balance) === 228, `Bank balance increased to 228 (got ${updatedBank.balance})`);

    // 3. CREDIT POS SALE: 57 EGP
    const resCredit = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: testCompanyId,
          branchId,
          invoiceType: "tax_invoice",
          invoiceNumber: "POS-2026-0003",
          date: now.slice(0, 10),
          dueDate: now.slice(0, 10),
          customerId: custId,
          customerName: "عميل نقدي",
          warehouseId: whId,
          status: "unpaid",
          paymentMethod: "credit",
          items: [
            {
              productId: prodId,
              productName: "صنف بوز",
              warehouseId: whId,
              quantity: 1,
              unitPrice: 50,
              costPrice: 40,
              taxRate: 14,
              taxAmount: 7,
              total: 57,
            },
          ],
          subtotal: 50,
          discountTotal: 0,
          taxTotal: 7,
          grandTotal: 57,
          paidAmount: 0,
          dueAmount: 57,
          notes: "نقطة بيع كاشير سريعة (POS)",
        },
      })
    );
    const jCredit = await resCredit.json();
    assert(resCredit.status === 200 && jCredit.success, "Credit POS sale saved");
    const dbAfterCredit = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const jeCredit = dbAfterCredit.tables.journal_entries.find((j) => j.reference_id === jCredit.data.id);
    const linesCredit = dbAfterCredit.tables.journal_lines.filter((l) => l.journal_entry_id === jeCredit.id);
    const drCreditAr = linesCredit.find((l) => l.account_code === "1102001" && Number(l.debit) > 0);
    assert(Boolean(drCreditAr) && Number(drCreditAr.debit) === 57, "Credit POS debits 1102001 Customers by 57");

    // 4. SPLIT POS SALE: 100 cash + 50 card + 78 credit = 228 EGP
    const resSplit = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: testCompanyId,
          branchId,
          invoiceType: "tax_invoice",
          invoiceNumber: "POS-2026-0004",
          date: now.slice(0, 10),
          dueDate: now.slice(0, 10),
          customerId: custId,
          customerName: "عميل نقدي",
          warehouseId: whId,
          status: "partially_paid",
          paymentMethod: "split",
          treasuryAccountId: cashSafe.id,
          paymentSplits: [
            { method: "cash", amount: 100, treasuryAccountId: cashSafe.id },
            { method: "card", amount: 50, treasuryAccountId: bankAcc.id },
            { method: "credit", amount: 78 },
          ],
          items: [
            {
              productId: prodId,
              productName: "صنف بوز",
              warehouseId: whId,
              quantity: 2,
              unitPrice: 100,
              costPrice: 40,
              taxRate: 14,
              taxAmount: 28,
              total: 228,
            },
          ],
          subtotal: 200,
          discountTotal: 0,
          taxTotal: 28,
          grandTotal: 228,
          paidAmount: 150,
          dueAmount: 78,
          notes: "نقطة بيع كاشير سريعة (POS)",
        },
      })
    );
    const jSplit = await resSplit.json();
    assert(resSplit.status === 200 && jSplit.success, "Split POS sale saved");
    const dbFinal = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const jeSplit = dbFinal.tables.journal_entries.find((j) => j.reference_id === jSplit.data.id);
    const linesSplit = dbFinal.tables.journal_lines.filter((l) => l.journal_entry_id === jeSplit.id);
    const spCash = linesSplit.find((l) => l.account_code === "1101001" && Number(l.debit) > 0);
    const spCard = linesSplit.find((l) => l.account_code === "1101002" && Number(l.debit) > 0);
    const spAr = linesSplit.find((l) => l.account_code === "1102001" && Number(l.debit) > 0);
    assert(Number(spCash?.debit) === 100, "Split POS debits cash safe GL by 100");
    assert(Number(spCard?.debit) === 50, "Split POS debits card/bank GL by 50");
    assert(Number(spAr?.debit) === 78, "Split POS debits customer AR GL by 78");

    const finalSafe = dbFinal.tables.treasury_accounts.find((t) => t.id === cashSafe.id);
    const finalBank = dbFinal.tables.treasury_accounts.find((t) => t.id === bankAcc.id);
    assert(Number(finalSafe.balance) === 214, `Final safe balance is 114 + 100 = 214 (got ${finalSafe.balance})`);
    assert(Number(finalBank.balance) === 278, `Final bank balance is 228 + 50 = 278 (got ${finalBank.balance})`);

    console.log("ALL STEP 2 TESTS PASSED");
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
