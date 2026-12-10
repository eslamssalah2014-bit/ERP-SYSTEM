/**
 * FINAL E2E CHECK (el-nour & Zad models + optional live read-only diagnostics)
 * Verifies all 6 documents end-to-end:
 * 1. Sales invoice
 * 2. Cash POS sale (with open shift)
 * 3. Purchase invoice
 * 4. Receipt (linked to sales invoice)
 * 5. Payment (linked to purchase invoice)
 * 6. Positive stock adjustment
 * Confirms: balanced JEs, stock & Kardex running balance, customer/supplier/treasury == ledger,
 * invoice paid status updated, 6 audit rows, balanced Trial Balance, balanced Balance Sheet, Inv vs GL == 0.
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
const { TenantConnectionManager } = require("../../src/lib/saas/tenant-connection-manager.ts");
const { IsolatedTenantDatabaseEngine } = require("../../src/lib/saas/isolated-tenant-db.ts");
const { GET: getERP, POST: postERP } = require("../../src/app/api/erp/data/route.ts");
const {
  computeTrialBalance,
  computeIncomeStatement,
  computeBalanceSheet,
  computeInventoryGLReconciliation,
} = require("../../src/lib/accounting-engine.ts");
const { computeAllBalancesFromLedger } = require("../../src/lib/server/ledger-balances.ts");

function makeReq(url, method = "POST", headers = {}, body = null) {
  return new Request(url, {
    method,
    headers: new Headers({ "Content-Type": "application/json", ...headers }),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

async function runSixDocumentSuite(tenantLabel, missingRepUser = false) {
  const state = CentralControlPlane.getState();
  const testCompanyId = crypto.randomUUID();
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const slug = `e2e-${tenantLabel}-${testCompanyId.slice(0, 5)}`;

  const tempCompany = {
    id: testCompanyId,
    companyCode: `e2e-${tenantLabel}`,
    companyName: `E2E Clone (${tenantLabel})`,
    companySlug: slug,
    legalName: `E2E Clone (${tenantLabel})`,
    taxNumber: "300999888",
    commercialRegister: "101010",
    companyEmail: `e2e@${slug}.local`,
    companyPhone: "",
    companyAddress: "القاهرة",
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
  // Simulate el-nour's exact missing tenant user FK hazard if requested
  if (missingRepUser) {
    snap.tables.users = [];
    IsolatedTenantDatabaseEngine.saveSnapshot(testCompanyId, snap);
  }

  const orgId = snap.tables.organizations[0]?.id || testCompanyId;
  const branchId = snap.tables.branches[0]?.id;
  const whId = snap.tables.warehouses[0]?.id;
  const catId = snap.tables.product_categories[0]?.id;
  const unitId = snap.tables.product_units[0]?.id;
  const safe = snap.tables.treasury_accounts.find((t) => t.type === "cash" || t.type === "cash_box") || snap.tables.treasury_accounts[0];
  const accounts = snap.tables.accounts || [];
  const capAcc = accounts.find((a) => a.code === "3101");
  const arAcc = accounts.find((a) => a.code === "1102001");
  const apAcc = accounts.find((a) => a.code === "2101001");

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
    // Seed initial capital cash 10,000 EGP + Customer + Supplier + Product (qty 10 @ cost 50)
    const call = async (action, payload) => {
      const res = await postERP(makeReq("http://localhost:3000/api/erp/data", "POST", headers, { action, payload }));
      const json = await res.json();
      assert(res.status === 200 && json.success, `${action} failed (${res.status}): ${JSON.stringify(json)}`);
      return json;
    };

    await call("create_journal_entry", {
      organizationId: orgId,
      branchId,
      date: today,
      description: "رأس مال افتتاحي نقدي",
      lines: [
        { accountId: safe.gl_account_id, accountCode: "1101001", accountName: "النقدية بالخزينة الرئيسية", debit: 10000, credit: 0, description: `[SUB:treas_${safe.id}] إيداع رأس مال` },
        { accountId: capAcc.id, accountCode: capAcc.code, accountName: capAcc.name_ar, debit: 0, credit: 10000, description: "رأس المال" },
      ],
      totalDebit: 10000,
      totalCredit: 10000,
      isBalanced: true,
      status: "posted",
    });

    const prod = (await call("create_product", {
      organizationId: orgId,
      sku: "E2E-001",
      nameAr: "عسل سدر نهائي",
      categoryId: catId,
      unitId,
      costPrice: 50,
      sellingPrice: 100,
      warehouseStock: { [whId]: 10 }, // value = 500
    })).data;

    const cust = (await call("create_customer", {
      organizationId: orgId,
      code: "CUST-E2E",
      nameAr: "عميل التحقق النهائي",
    })).data;

    const supp = (await call("create_supplier", {
      organizationId: orgId,
      code: "SUPP-E2E",
      nameAr: "مورد التحقق النهائي",
    })).data;

    // 1. Sales invoice (credit, 2 units @ 100 + 14% VAT = 228) — pass missing salesRepId to test el-nour fix!
    const salesInv = (await call("create_sales_invoice", {
      organizationId: orgId,
      branchId,
      warehouseId: whId,
      invoiceType: "tax_invoice",
      customerId: cust.id,
      customerName: cust.nameAr,
      salesRepId: missingRepUser ? crypto.randomUUID() : undefined,
      date: today,
      dueDate: today,
      status: "unpaid",
      items: [{
        productId: prod.id, productName: prod.nameAr, sku: prod.sku,
        warehouseId: whId, quantity: 2, unitPrice: 100, costPrice: 50, taxRate: 14, taxAmount: 28, total: 228,
      }],
      subtotal: 200, taxTotal: 28, grandTotal: 228, paidAmount: 0, dueAmount: 228,
    })).data;

    // 2. Open POS shift + Cash POS sale (1 unit @ 100 + 14% VAT = 114)
    await call("open_pos_shift", { treasuryAccountId: safe.id, openingBalance: 10000 });
    const posInv = (await call("create_sales_invoice", {
      organizationId: orgId,
      branchId,
      warehouseId: whId,
      source: "pos",
      invoiceType: "tax_invoice",
      paymentMethod: "cash",
      treasuryAccountId: safe.id,
      customerId: cust.id,
      customerName: cust.nameAr,
      salesRepId: missingRepUser ? crypto.randomUUID() : undefined,
      date: today,
      dueDate: today,
      status: "paid",
      items: [{
        productId: prod.id, productName: prod.nameAr, sku: prod.sku,
        warehouseId: whId, quantity: 1, unitPrice: 100, costPrice: 50, taxRate: 14, taxAmount: 14, total: 114,
      }],
      subtotal: 100, taxTotal: 14, grandTotal: 114, paidAmount: 114, dueAmount: 0,
      notes: "(POS) مبيعات كاشير",
    })).data;

    // 3. Purchase invoice (5 units @ cost 50, 0% VAT for clean valuation math -> total 250)
    const purchInv = (await call("create_purchase_invoice", {
      organizationId: orgId,
      branchId,
      warehouseId: whId,
      invoiceType: "purchase_invoice",
      supplierId: supp.id,
      supplierName: supp.nameAr,
      date: today,
      dueDate: today,
      status: "unpaid",
      items: [{
        productId: prod.id, productName: prod.nameAr, sku: prod.sku,
        warehouseId: whId, quantity: 5, unitCost: 50, taxRate: 0, taxAmount: 0, total: 250,
      }],
      subtotal: 250, taxTotal: 0, grandTotal: 250, paidAmount: 0, dueAmount: 250,
    })).data;

    // 4. Receipt linked to Sales Invoice (partial/full 228 -> marks salesInv paid!)
    const receipt = (await call("create_cash_receipt", {
      organizationId: orgId,
      branchId,
      date: today,
      treasuryAccountId: safe.id,
      amount: 228,
      receivedFrom: cust.nameAr,
      customerId: cust.id,
      creditAccountId: arAcc.id,
      invoiceAllocations: [{ invoiceId: salesInv.id, invoiceNumber: salesInv.invoiceNumber, amount: 228 }],
    })).data;

    // 5. Payment linked to Purchase Invoice (150 out of 250 -> partially_paid!)
    const payment = (await call("create_cash_payment", {
      organizationId: orgId,
      branchId,
      date: today,
      treasuryAccountId: safe.id,
      amount: 150,
      paidTo: supp.nameAr,
      supplierId: supp.id,
      debitAccountId: apAcc.id,
      invoiceAllocations: [{ invoiceId: purchInv.id, invoiceNumber: purchInv.invoiceNumber, amount: 150 }],
    })).data;

    // 6. Positive stock adjustment (+3 units @ 50 = +150 -> qty: 10 - 2 - 1 + 5 + 3 = 15, val = 750)
    const adj = (await call("create_stock_movement", {
      organizationId: orgId,
      productId: prod.id,
      warehouseId: whId,
      movementType: "adjustment",
      referenceNumber: "ADJ-E2E-01",
      date: today,
      quantity: 3,
      unitCost: 50,
      totalCost: 150,
      notes: "تسوية جرد موجبة نهائية",
    })).data;

    // Fetch full hydrated state via GET /api/erp/data
    const erpRes = await getERP(makeReq("http://localhost:3000/api/erp/data", "GET", headers));
    const erpJson = await erpRes.json();
    assert(erpJson.success);
    const data = erpJson.data;

    // Verify balanced JEs for all 6 documents
    const docRefs = [salesInv.id, posInv.id, purchInv.id, receipt.id, payment.id, adj.id];
    const jes = data.journalEntries;
    for (const refId of docRefs) {
      const je = jes.find((j) => j.referenceId === refId);
      assert(je, `Missing JE for doc ${refId}`);
      assert(je.isBalanced && Math.abs(je.totalDebit - je.totalCredit) < 0.01, `JE ${je.entryNumber} unbalanced!`);
    }

    // Verify Kardex running balances & product qty
    const prodAfter = data.products.find((p) => p.id === prod.id);
    const finalQty = prodAfter.warehouseStock[whId];
    assert.strictEqual(finalQty, 15, `Expected final stock qty 15, got ${finalQty}`);
    const prodMovs = data.stockMovements.filter((m) => m.productId === prod.id);
    assert.strictEqual(prodMovs.length, 5, `Expected 5 movements, got ${prodMovs.length}`);
    const rawSnap = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const chronologicalBalances = [...rawSnap.tables.stock_movements]
      .filter((m) => m.product_id === prod.id)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .map((m) => Number(m.balance_quantity));
    assert.deepStrictEqual(chronologicalBalances, [10, 8, 7, 12, 15], `Expected Kardex running balance [10,8,7,12,15], got ${JSON.stringify(chronologicalBalances)}`);

    // Verify ledger-matched customer, supplier, treasury
    const custAfter = data.customers.find((c) => c.id === cust.id);
    const suppAfter = data.suppliers.find((s) => s.id === supp.id);
    const safeAfter = data.treasuryAccounts.find((t) => t.id === safe.id);
    const rawLedger = computeAllBalancesFromLedger({
      accounts: rawSnap.tables.accounts,
      journalEntries: rawSnap.tables.journal_entries,
      journalLines: rawSnap.tables.journal_lines,
      customers: rawSnap.tables.customers,
      suppliers: rawSnap.tables.suppliers,
      treasuryAccounts: rawSnap.tables.treasury_accounts,
      salesInvoices: rawSnap.tables.sales_invoices,
      purchaseInvoices: rawSnap.tables.purchase_invoices,
      cashReceipts: rawSnap.tables.cash_receipts,
      cashPayments: rawSnap.tables.cash_payments,
    });
    assert.strictEqual(custAfter.currentBalance, 0, `Expected customer balance 0 after full receipt, got ${custAfter.currentBalance}`);
    assert.strictEqual(custAfter.currentBalance, rawLedger.customerBalances[cust.id]);
    assert.strictEqual(suppAfter.currentBalance, 100, `Expected supplier balance 100 (250-150), got ${suppAfter.currentBalance}`);
    assert.strictEqual(suppAfter.currentBalance, rawLedger.supplierBalances[supp.id]);
    // Treasury: 10000 cap + 114 POS + 228 receipt - 150 payment = 10192
    assert.strictEqual(safeAfter.balance, 10192, `Expected safe balance 10192, got ${safeAfter.balance}`);
    assert.strictEqual(safeAfter.balance, rawLedger.treasuryBalances[safe.id]);

    // Verify invoice paid status updates
    const updatedSalesInv = data.salesInvoices.find((i) => i.id === salesInv.id);
    const updatedPurchInv = data.purchaseInvoices.find((i) => i.id === purchInv.id);
    assert.strictEqual(updatedSalesInv.status, "paid");
    assert.strictEqual(updatedSalesInv.paidAmount, 228);
    assert.strictEqual(updatedPurchInv.status, "partially_paid");
    assert.strictEqual(updatedPurchInv.paidAmount, 150);

    // Verify 6 audit rows exist (fetch via module API or DB snapshot so limit doesn't miss)
    const rawAudits = rawSnap.tables.audit_logs;
    const auditedIds = new Set(rawAudits.map((a) => a.entity_id));
    for (const refId of docRefs) {
      assert(auditedIds.has(refId), `Missing audit row for ${refId}`);
    }

    // Verify Trial Balance, Balance Sheet, Income Statement, Inventory vs GL
    const tb = computeTrialBalance(data.accounts, data.journalEntries, { level: "all" });
    assert(tb.isBalanced, "Trial balance must balance!");
    const pnl = computeIncomeStatement(data.accounts, data.journalEntries, data.products, data.purchaseInvoices, data.stockMovements);
    const bs = computeBalanceSheet(data.accounts, data.journalEntries);
    if (!bs.isBalanced) {
      console.error("BS DEBUG:", {
        totalAssets: bs.totalAssets,
        totalCurrentAssets: bs.totalCurrentAssets,
        totalLiabilities: bs.totalLiabilities,
        totalEquityBeforeProfit: bs.totalEquityBeforeProfit,
        bsNetIncome: bs.netIncome,
        pnlNetIncome: pnl.netIncome,
        totalLiabEq: bs.totalLiabilitiesAndEquity,
        jes: data.journalEntries.map((j) => ({ num: j.entryNumber, ref: j.referenceType, td: j.totalDebit, tc: j.totalCredit, lines: j.lines.map((l) => `${l.accountCode}(${l.debit}/${l.credit})`) })),
        acc42: data.accounts.filter((a) => String(a.code).startsWith("42") || String(a.code).startsWith("5203")).map((a) => ({ id: a.id, code: a.code, type: a.type, bal: a.balance })),
      });
    }
    assert(bs.isBalanced, "Balance sheet must balance!");
    assert(Math.abs(bs.netIncome - pnl.netIncome) < 0.01, `BS netIncome (${bs.netIncome}) !== P&L (${pnl.netIncome})`);
    const invRec = computeInventoryGLReconciliation({
      products: data.products,
      accounts: data.accounts,
      journalEntries: data.journalEntries,
      categories: data.categories,
    });
    assert.strictEqual(invRec.totalItemValue, 750, `Expected item inventory valuation 750, got ${invRec.totalItemValue}`);
    assert.strictEqual(invRec.glInventoryBalance, 750, `Expected GL inventory 750, got ${invRec.glInventoryBalance}`);
    assert.strictEqual(invRec.difference, 0, `Expected Inv vs GL difference 0, got ${invRec.difference}`);

    return {
      tenantLabel,
      salesInvNumber: updatedSalesInv.invoiceNumber,
      posInvNumber: posInv.invoiceNumber,
      purchInvNumber: updatedPurchInv.invoiceNumber,
      receiptNumber: receipt.receiptNumber,
      paymentNumber: payment.paymentNumber,
      kardexRunningBalances: chronologicalBalances,
      adjQty: finalQty,
      safeBalance: safeAfter.balance,
      customerBalance: custAfter.currentBalance,
      supplierBalance: suppAfter.currentBalance,
      trialBalanceEndingDebit: tb.totalEndingDebit,
      trialBalanceEndingCredit: tb.totalEndingCredit,
      bsTotalAssets: bs.totalAssets,
      bsTotalLiabEq: bs.totalLiabilitiesAndEquity,
      bsNetIncome: bs.netIncome,
      invValue: invRec.totalItemValue,
      glInventory: invRec.glInventoryBalance,
      invGlDiff: invRec.difference,
      auditCount: rawAudits.length,
    };
  } finally {
    TenantConnectionManager.evictCompanyConnection(testCompanyId);
    const tenantDir = path.join(ROOT, "data", "tenants", testCompanyId);
    if (fs.existsSync(tenantDir)) {
      try { fs.rmSync(tenantDir, { recursive: true, force: true }); } catch {}
    }
  }
}

(async () => {
  await CentralControlPlane.ensureReady();
  const savedRegistryJson = JSON.stringify(CentralControlPlane.getState());
  try {
    const elNourSummary = await runSixDocumentSuite("el-nour", true);
    console.log("EL-NOUR E2E SUMMARY:", JSON.stringify(elNourSummary));
    const zadSummary = await runSixDocumentSuite("Zad", false);
    console.log("ZAD E2E SUMMARY:", JSON.stringify(zadSummary));
    console.log("FINAL E2E CHECK PASSED");
  } finally {
    CentralControlPlane.saveState(JSON.parse(savedRegistryJson));
  }
})().catch((err) => {
  console.error("FINAL E2E CHECK FAILED:", err);
  process.exit(1);
});
