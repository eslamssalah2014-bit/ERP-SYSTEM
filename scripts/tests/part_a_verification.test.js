// Part A Verification Suite:
// - Item 2: Collision-free document numbering per document type & fiscal year (skipping existing numbers & ignoring legacy 6-digit randoms)
// - Item 3: Money precision (integer minor units / 2-decimal rounding at line level, noisy 4-decimal sums -> .50 exact)
// - Item 4: v00011 migration gate (refuses posting with 409 Arabic error when schemaVersion < 11)
// - Item 6c: Email/password login + Google OAuth callback both upsert user into tenant `users` table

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

const { CentralControlPlane } = require("../../src/lib/saas/control-plane.ts");
const { TenantSecretVault } = require("../../src/lib/saas/secret-vault.ts");
const { TenantConnectionManager } = require("../../src/lib/saas/tenant-connection-manager.ts");
const { IsolatedTenantDatabaseEngine } = require("../../src/lib/saas/isolated-tenant-db.ts");
const { roundMoney, addMoney, subMoney, calcLineAmounts } = require("../../src/lib/money.ts");
const { computeAllBalancesFromLedger } = require("../../src/lib/server/ledger-balances.ts");
const erpRoute = require("../../src/app/api/erp/data/route.ts");
const authRoute = require("../../src/app/api/saas/auth/route.ts");
const googleCallbackRoute = require("../../src/app/api/saas/auth/google/callback/route.ts");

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

(async () => {
  await CentralControlPlane.ensureReady();
  const savedRegistryJson = JSON.stringify(CentralControlPlane.getState());
  const testCompanyId = crypto.randomUUID();
  const testUserId = crypto.randomUUID();
  const testEmail = `parta-${testCompanyId.slice(0, 6)}@example.com`;
  const origFetch = global.fetch;
  const origGoogleClientId = process.env.GOOGLE_CLIENT_ID;
  const origGoogleSecret = process.env.GOOGLE_CLIENT_SECRET;

  try {
    // -------------------------------------------------------------
    // 0. Check Migration 00011 SQL content
    // -------------------------------------------------------------
    console.log("\n[0] Checking 00011_business_rules_and_sequences.sql...");
    const migSql = fs.readFileSync(
      path.join(ROOT, "supabase", "migrations", "00011_business_rules_and_sequences.sql"),
      "utf8"
    );
    assert(migSql.includes("CREATE TABLE IF NOT EXISTS document_sequences"), "00011 creates document_sequences table");
    assert(migSql.includes("CREATE OR REPLACE FUNCTION next_document_number"), "00011 defines next_document_number function");
    assert(migSql.includes("NUMERIC(18,2)"), "00011 widens money columns to NUMERIC(18,2)");

    // -------------------------------------------------------------
    // 1. Setup isolated tenant with Zad-like existing numbers
    // -------------------------------------------------------------
    const now = new Date().toISOString();
    const state = CentralControlPlane.getState();
    const adminRoleId = state.roles[0]?.id || crypto.randomUUID();
    const planId = state.plans[2]?.id || state.plans[0]?.id;

    state.users.push({
      id: testUserId,
      email: testEmail,
      fullName: "مستخدم اختبار الجزء أ",
      passwordHash: TenantSecretVault.hashPassword("SecretPass123!"),
      platformRole: "tenant_admin",
      accountStatus: "active",
      createdAt: now,
      updatedAt: now,
    });
    state.companies.push({
      id: testCompanyId,
      companyCode: `company-pa-${testCompanyId.slice(0, 4)}`,
      companyName: "شركة اختبار الجزء أ",
      companySlug: `test-parta-${testCompanyId.slice(0, 6)}`,
      legalName: "Part A Test Co",
      country: "EG",
      currency: "EGP",
      taxNumber: "",
      commercialRegister: "",
      companyStatus: "active",
      ownerUserId: testUserId,
      createdAt: now,
      updatedAt: now,
    });
    const dbRegEntry = {
      id: crypto.randomUUID(),
      companyId: testCompanyId,
      engineType: "supabase_postgres",
      connectionMode: "isolated_tenant_partition",
      schemaName: "public",
      schemaVersion: "00011",
      provisioningStatus: "ready",
      storageBucketPrefix: `tenant-${testCompanyId}`,
      region: "local",
      lastMigrationStatus: "succeeded",
      lastMigrationAt: now,
      createdAt: now,
      updatedAt: now,
    };
    state.databaseRegistry.push(dbRegEntry);
    state.memberships.push({
      id: crypto.randomUUID(),
      userId: testUserId,
      companyId: testCompanyId,
      roleId: adminRoleId,
      roleCode: "tenant_admin",
      status: "active",
      membershipStatus: "active",
      isDefaultCompany: true,
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    state.subscriptions.push({
      id: crypto.randomUUID(),
      companyId: testCompanyId,
      planId,
      status: "active",
      billingCycle: "annual",
      currentPeriodStart: now,
      currentPeriodEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
      autoRenew: true,
      usageMetrics: { activeUsers: 1, monthlyInvoices: 0, storageUsedMb: 0 },
      createdAt: now,
      updatedAt: now,
    });

    const snap = IsolatedTenantDatabaseEngine.ensureInitialized(
      state.companies.find((c) => c.id === testCompanyId),
      { id: testUserId, email: testEmail, fullName: "مستخدم اختبار الجزء أ" }
    );
    const orgId = snap.tables.organizations[0]?.id || testCompanyId;
    const branchId = snap.tables.branches[0]?.id;
    const whId = snap.tables.warehouses[0]?.id;
    const catId = snap.tables.product_categories[0]?.id;
    const unitId = snap.tables.product_units[0]?.id;
    const custId = snap.tables.customers[0]?.id;
    const suppId = snap.tables.suppliers[0]?.id;
    const safe = snap.tables.treasury_accounts.find((t) => t.type === "cash" || t.type === "cash_box") || snap.tables.treasury_accounts[0];
    const accounts = snap.tables.accounts || [];
    const arAcc = accounts.find((a) => a.code === "1102001");
    const apAcc = accounts.find((a) => a.code === "2101001");
    const cashAcc = accounts.find((a) => a.code === "1101001");
    const salesAcc = accounts.find((a) => a.code === "4101001");
    const invAcc = accounts.find((a) => a.code === "1103001");
    const equityAcc = accounts.find((a) => a.code === "3101001") || accounts.find((a) => String(a.code || "").startsWith("3") || a.type === "equity");

    // Seed product with sufficient stock
    const prodId = crypto.randomUUID();
    snap.tables.products.push({
      id: prodId,
      organization_id: orgId,
      category_id: catId,
      unit_id: unitId,
      sku: "PROD-PA-01",
      name_ar: "صنف اختبار الدقة",
      name_en: "Precision Test Item",
      cost_price: 50,
      selling_price: 100,
      tax_rate: 14,
      reorder_point: 5,
      stock_quantity: 100,
      status: "active",
    });
    snap.tables.product_warehouse_stock.push({
      id: crypto.randomUUID(),
      product_id: prodId,
      warehouse_id: whId,
      quantity: 100,
    });

    // Give safe opening cash balance 5,000 so cash payment won't trigger insufficient balance
    safe.balance = 5000;
    const obSafeJeId = crypto.randomUUID();
    snap.tables.journal_entries.push({
      id: obSafeJeId,
      organization_id: orgId,
      branch_id: branchId,
      entry_number: "JV-PA-OB-1",
      date: "2026-01-01",
      reference_type: "manual",
      description: "رصيد افتتاحي خزنة",
      total_debit: 5000,
      total_credit: 5000,
      is_balanced: true,
      status: "posted",
      created_at: now,
    });
    snap.tables.journal_lines.push(
      { id: crypto.randomUUID(), journal_entry_id: obSafeJeId, account_id: cashAcc.id, account_code: cashAcc.code, debit: 5000, credit: 0, sub_ledger_id: safe.id, description: "خزينة" },
      { id: crypto.randomUUID(), journal_entry_id: obSafeJeId, account_id: equityAcc.id, account_code: equityAcc.code, debit: 0, credit: 5000, description: "رأس المال" }
    );

    // Seed existing sequential & legacy random numbers like Zad (INV-2026-0001..0020 + INV-2026-0022 gap + INV-234993 + POS-501413 + PINV-2026-0001..0011 + RCP-536534 + PAY-594722)
    for (let i = 1; i <= 20; i++) {
      snap.tables.sales_invoices.push({
        id: crypto.randomUUID(),
        organization_id: orgId,
        branch_id: branchId,
        invoice_number: `INV-2026-${String(i).padStart(4, "0")}`,
        date: "2026-06-01",
        customer_id: custId,
        status: "paid",
        total_amount: 100,
        paid_amount: 100,
        due_amount: 0,
      });
    }
    snap.tables.sales_invoices.push(
      { id: crypto.randomUUID(), organization_id: orgId, branch_id: branchId, invoice_number: "INV-2026-0022", date: "2026-06-02", customer_id: custId, status: "paid", total_amount: 100, paid_amount: 100, due_amount: 0 },
      { id: crypto.randomUUID(), organization_id: orgId, branch_id: branchId, invoice_number: "INV-234993", date: "2026-06-02", customer_id: custId, status: "paid", total_amount: 100, paid_amount: 100, due_amount: 0 },
      { id: crypto.randomUUID(), organization_id: orgId, branch_id: branchId, invoice_number: "POS-501413", date: "2026-06-02", customer_id: custId, status: "paid", total_amount: 85.5, paid_amount: 85.5, due_amount: 0 }
    );
    for (let i = 1; i <= 11; i++) {
      snap.tables.purchase_invoices.push({
        id: crypto.randomUUID(),
        organization_id: orgId,
        branch_id: branchId,
        invoice_number: `PINV-2026-${String(i).padStart(4, "0")}`,
        date: "2026-06-01",
        supplier_id: suppId,
        status: "unpaid",
        total_amount: 200,
        paid_amount: 0,
        due_amount: 200,
      });
    }
    snap.tables.cash_receipts.push({
      id: crypto.randomUUID(),
      organization_id: orgId,
      branch_id: branchId,
      receipt_number: "RCP-536534",
      date: "2026-06-02",
      treasury_account_id: safe.id,
      customer_id: custId,
      amount: 100,
    });
    snap.tables.cash_payments.push({
      id: crypto.randomUUID(),
      organization_id: orgId,
      branch_id: branchId,
      payment_number: "PAY-594722",
      date: "2026-06-02",
      treasury_account_id: safe.id,
      supplier_id: suppId,
      amount: 100,
    });
    // Open POS shift
    snap.tables.pos_shifts = snap.tables.pos_shifts || [];
    snap.tables.pos_shifts.push({
      id: crypto.randomUUID(),
      organization_id: orgId,
      branch_id: branchId,
      opened_by: testEmail,
      opened_at: now,
      opening_balance: 5000,
      status: "open",
    });

    IsolatedTenantDatabaseEngine.saveSnapshot(testCompanyId, snap);

    const token = TenantSecretVault.signSessionToken({
      userId: testUserId,
      email: testEmail,
      platformRole: "tenant_admin",
      activeCompanyId: testCompanyId,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 3600000,
    });
    const headers = {
      Cookie: `sanad_session_token=${token}; sanad_active_company_id=${testCompanyId}`,
      "x-sanad-company-id": testCompanyId,
    };

    // -------------------------------------------------------------
    // 2. Test Item 4 — v00011 Migration Gate
    // -------------------------------------------------------------
    console.log("\n[1] Testing Item 4 (v00011 runtime gate)...");
    dbRegEntry.schemaVersion = "00010";
    const gateRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          date: "2026-06-15",
          customerId: custId,
          warehouseId: whId,
          items: [{ productId: prodId, quantity: 1, unitPrice: 100, taxRate: 14 }],
        },
      })
    );
    const gateJson = await gateRes.json();
    const gateMsg = gateJson.error || gateJson.message || "";
    assert(
      gateRes.status === 409 && gateJson.code === "TENANT_MIGRATION_REQUIRED" && String(gateMsg).includes("v00011"),
      `Behind v00010 tenant refused with HTTP 409 Arabic message (${gateRes.status}: ${gateMsg})`
    );
    dbRegEntry.schemaVersion = "00011";

    // -------------------------------------------------------------
    // 3. Test Item 2 — Collision-Free Sequence Generation
    // -------------------------------------------------------------
    console.log("\n[2] Testing Item 2 (collision-free sequences with existing docs)...");
    const postDoc = async (action, payload) => {
      const r = await erpRoute.POST(makeReq("http://localhost/api/erp/data", "POST", headers, { action, payload }));
      const j = await r.json();
      assert(r.status === 200 && j.success, `${action} succeeded (${JSON.stringify(j).slice(0, 120)})`);
      return j.data;
    };

    // Regular credit sales invoice #1 -> highest existing sequential is INV-2026-0022 -> must start at INV-2026-0023
    const s1 = await postDoc("create_sales_invoice", {
      organizationId: orgId,
      branchId,
      date: "2026-06-15",
      dueDate: "2026-07-15",
      customerId: custId,
      customerName: "عميل نقدي",
      warehouseId: whId,
      paymentMethod: "credit",
      status: "unpaid",
      subtotal: 100,
      taxAmount: 14,
      totalAmount: 114,
      paidAmount: 0,
      dueAmount: 114,
      items: [{ productId: prodId, description: "صنف اختبار الدقة", quantity: 1, unitPrice: 100, taxRate: 14, total: 114 }],
    });
    assert(s1.invoiceNumber === "INV-2026-0023", `First new sales invoice starts after highest existing (0022) -> INV-2026-0023 (got ${s1.invoiceNumber})`);

    // Inject an external/concurrent collision at INV-2026-0024 -> next invoice must skip 0024 -> INV-2026-0025
    const sCollSnap = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    sCollSnap.tables.sales_invoices.push({
      id: crypto.randomUUID(),
      organization_id: orgId,
      branch_id: branchId,
      invoice_number: "INV-2026-0024",
      date: "2026-06-15",
      customer_id: custId,
      status: "paid",
      total_amount: 100,
      paid_amount: 100,
      due_amount: 0,
    });
    IsolatedTenantDatabaseEngine.saveSnapshot(testCompanyId, sCollSnap);

    // Regular credit sales invoice #2 -> must SKIP INV-2026-0024 and assign INV-2026-0025
    const s2 = await postDoc("create_sales_invoice", {
      organizationId: orgId,
      branchId,
      date: "2026-06-15",
      dueDate: "2026-07-15",
      customerId: custId,
      customerName: "عميل نقدي",
      warehouseId: whId,
      paymentMethod: "credit",
      status: "unpaid",
      subtotal: 100,
      taxAmount: 14,
      totalAmount: 114,
      paidAmount: 0,
      dueAmount: 114,
      items: [{ productId: prodId, description: "صنف اختبار الدقة", quantity: 1, unitPrice: 100, taxRate: 14, total: 114 }],
    });
    assert(s2.invoiceNumber === "INV-2026-0025", `Second sales invoice skips collision INV-2026-0024 -> INV-2026-0025 (got ${s2.invoiceNumber})`);

    // POS cash sale -> ignores legacy POS-501413 -> POS-2026-0001
    const pos1 = await postDoc("create_sales_invoice", {
      organizationId: orgId,
      branchId,
      date: "2026-06-15",
      dueDate: "2026-06-15",
      customerId: custId,
      customerName: "عميل نقدي",
      warehouseId: whId,
      paymentMethod: "cash",
      treasuryAccountId: safe.id,
      status: "paid",
      subtotal: 100,
      taxAmount: 14,
      totalAmount: 114,
      paidAmount: 114,
      dueAmount: 0,
      notes: "نقطة بيع كاشير سريعة (POS)",
      items: [{ productId: prodId, description: "صنف اختبار الدقة", quantity: 1, unitPrice: 100, taxRate: 14, total: 114 }],
    });
    assert(pos1.invoiceNumber === "POS-2026-0001", `New POS sale gets POS-2026-0001, ignoring legacy POS-501413 (got ${pos1.invoiceNumber})`);

    // Purchase invoice -> expects PINV-2026-0012
    const pinv1 = await postDoc("create_purchase_invoice", {
      organizationId: orgId,
      branchId,
      date: "2026-06-15",
      dueDate: "2026-07-15",
      supplierId: suppId,
      supplierName: "مورد افتراضي",
      warehouseId: whId,
      status: "unpaid",
      subtotal: 50,
      taxAmount: 7,
      totalAmount: 57,
      paidAmount: 0,
      dueAmount: 57,
      items: [{ productId: prodId, description: "صنف اختبار الدقة", quantity: 1, unitCost: 50, taxRate: 14, total: 57 }],
    });
    assert(pinv1.invoiceNumber === "PINV-2026-0012", `New purchase invoice gets PINV-2026-0012 (got ${pinv1.invoiceNumber})`);

    // Cash receipt -> ignores legacy RCP-536534 -> RCP-2026-0001
    const rcp1 = await postDoc("create_cash_receipt", {
      organizationId: orgId,
      branchId,
      date: "2026-06-15",
      treasuryAccountId: safe.id,
      customerId: custId,
      receivedFrom: "عميل نقدي",
      amount: 50,
      notes: "سند قبض متسلسل",
    });
    assert(rcp1.receiptNumber === "RCP-2026-0001", `New receipt gets RCP-2026-0001, ignoring legacy RCP-536534 (got ${rcp1.receiptNumber})`);

    // Cash payment -> ignores legacy PAY-594722 -> PAY-2026-0001
    const pay1 = await postDoc("create_cash_payment", {
      organizationId: orgId,
      branchId,
      date: "2026-06-15",
      treasuryAccountId: safe.id,
      supplierId: suppId,
      paidTo: "مورد افتراضي",
      amount: 57,
      notes: "سند صرف متسلسل",
    });
    assert(pay1.paymentNumber === "PAY-2026-0001", `New payment gets PAY-2026-0001, ignoring legacy PAY-594722 (got ${pay1.paymentNumber})`);

    // Confirm legacy documents untouched
    const snapAfterSeq = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    assert(snapAfterSeq.tables.cash_receipts.some((r) => r.receipt_number === "RCP-536534"), "Legacy RCP-536534 untouched");
    assert(snapAfterSeq.tables.sales_invoices.some((s) => s.invoice_number === "POS-501413"), "Legacy POS-501413 untouched");

    // -------------------------------------------------------------
    // 4. Test Item 3 — Money Precision (Exact 2-decimal minor-unit math)
    // -------------------------------------------------------------
    console.log("\n[3] Testing Item 3 (money precision)...");
    assert(roundMoney(3174.9997) === 3175, `roundMoney(3174.9997) === 3175`);
    const calc = calcLineAmounts({ quantity: 3, unitPrice: 100.3333, taxRate: 14 });
    assert(calc.netAmount === 300.99 && calc.taxAmount === 42.14 && calc.total === 343.13, `Line math rounds cleanly (${JSON.stringify(calc)})`);
    assert(addMoney(20962.4997, 0) === 20962.5, `addMoney eliminates 4-decimal IEEE noise -> 20962.5`);

    const sampleCustId = "11111111-1111-4111-8111-111111111111";
    const precisionBalances = computeAllBalancesFromLedger({
      accounts: [{ id: "acc-ar", code: "1102001", name_ar: "العملاء", type: "assets", nature: "debit" }],
      customers: [{ id: sampleCustId, name_ar: "عميل أ" }],
      suppliers: [],
      treasuryAccounts: [],
      journalEntries: [{ id: "je-1", status: "posted", date: "2026-06-01" }],
      journalLines: [
        { id: "jl-1", journal_entry_id: "je-1", account_id: "acc-ar", account_code: "1102001", debit: 17787.5003, credit: 0, description: `[SUB:cust_${sampleCustId}]` },
        { id: "jl-2", journal_entry_id: "je-1", account_id: "acc-ar", account_code: "1102001", debit: 3174.9994, credit: 0, description: `[SUB:cust_${sampleCustId}]` },
      ],
    });
    assert(
      precisionBalances.customerBalances[sampleCustId] === 20962.5 && precisionBalances.accountTotals["acc-ar"].balance === 20962.5,
      `computeAllBalancesFromLedger returns exact 20962.5 (got cust=${precisionBalances.customerBalances[sampleCustId]}, acc=${precisionBalances.accountTotals["acc-ar"].balance})`
    );

    // -------------------------------------------------------------
    // 5. Test Item 6c — Email/Password Login & Google Callback User Upsert
    // -------------------------------------------------------------
    console.log("\n[4] Testing Item 6c (Email login & Google OAuth callback tenant user upsert)...");
    const wipeUser = () => {
      const s = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
      s.tables.users = [];
      IsolatedTenantDatabaseEngine.saveSnapshot(testCompanyId, s);
    };

    // 5a. Email/password POST /api/saas/auth
    wipeUser();
    const loginRes = await authRoute.POST(
      makeReq("http://localhost/api/saas/auth", "POST", {}, {
        action: "login",
        email: testEmail,
        password: "SecretPass123!",
        preferredCompanyId: testCompanyId,
      })
    );
    const loginJson = await loginRes.json();
    assert(loginRes.status === 200 && loginJson.success, `Email/password login succeeded (${loginRes.status})`);
    const usersAfterEmail = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId).tables.users || [];
    assert(
      usersAfterEmail.some((u) => u.id === testUserId && u.email === testEmail),
      "Email/password login upserted user into tenant users table"
    );

    // 5b. Google OAuth callback GET /api/saas/auth/google/callback
    wipeUser();
    process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
    const nonce = "parta_google_nonce_1234";
    const stateToken = TenantSecretVault.signShortLivedToken(
      { nonce, mode: "login", plan: "professional", cycle: "monthly" },
      600000
    );
    global.fetch = async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "mock-google-access-token" }), { status: 200 });
      }
      if (urlStr.includes("googleapis.com/oauth2/v2/userinfo")) {
        return new Response(JSON.stringify({ email: testEmail, name: "مستخدم جوجل" }), { status: 200 });
      }
      throw new Error(`Unexpected external fetch: ${urlStr}`);
    };
    const cbReq = new Request(
      `http://localhost/api/saas/auth/google/callback?code=mock-auth-code&state=${encodeURIComponent(stateToken)}`,
      {
        method: "GET",
        headers: new Headers({ Cookie: `mokhalasa_google_state=${nonce}` }),
      }
    );
    const cbRes = await googleCallbackRoute.GET(cbReq);
    const cbLoc = cbRes.headers.get("location") || "";
    const cbCookies = cbRes.headers.get("set-cookie") || "";
    assert(
      cbRes.status === 307 && !cbLoc.includes("error=") && cbCookies.includes("sanad_session_token="),
      `Google OAuth callback redirected with session cookie (${cbRes.status} -> ${cbLoc})`
    );
    const usersAfterGoogle = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId).tables.users || [];
    assert(
      usersAfterGoogle.some((u) => u.id === testUserId && u.email === testEmail),
      "Google OAuth callback upserted existing user into tenant users table"
    );

    console.log("\nALL PART A VERIFICATION TESTS PASSED");
  } finally {
    global.fetch = origFetch;
    if (origGoogleClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = origGoogleClientId;
    if (origGoogleSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = origGoogleSecret;

    TenantConnectionManager.evictCompanyConnection(testCompanyId);
    const tenantDir = path.join(ROOT, "data", "tenants", testCompanyId);
    if (fs.existsSync(tenantDir)) {
      try { fs.rmSync(tenantDir, { recursive: true, force: true }); } catch {}
    }
    CentralControlPlane.saveState(JSON.parse(savedRegistryJson));
  }
})().catch((err) => {
  console.error("PART A VERIFICATION FAILED:", err);
  process.exit(1);
});
