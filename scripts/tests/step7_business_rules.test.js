// Step 7 Test: All 9 Business Rules
// 1. Payment/Receipt invoice allocations update paid_amount & status (and revert on delete)
// 2. Treasury insufficient-balance block (respecting allowNegativeTreasury)
// 3. Sales negative-stock block (respecting allowNegativeStock)
// 4. Default VAT (14%) fallback helper
// 5. POS requires an open shift before selling
// 6. Sequential document numbering (RCP-YYYY-0001, PAY-YYYY-0001, POS-YYYY-0001)
// 7. Voucher treasury consistency (voucher treasury === posted GL account)
// 8. Kardex opening date = YYYY-01-01 & sequential running balance_quantity per movement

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
  const slug = `test-rules-${testCompanyId.slice(0, 6)}`;
  const now = new Date().toISOString();
  const year = new Date().getFullYear().toString();

  const tempCompany = {
    id: testCompanyId,
    companyCode: `company-rul-${testCompanyId.slice(0, 4)}`,
    companyName: "Test Business Rules Co",
    companySlug: slug,
    legalName: "Test Business Rules Co",
    taxNumber: "123",
    commercialRegister: "",
    companyEmail: `rules@${slug}.com`,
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
  const custId = snap.tables.customers[0]?.id;
  const suppId = snap.tables.suppliers[0]?.id;
  const accounts = snap.tables.accounts || [];
  const cashAcc = accounts.find((a) => a.code === "1101001");
  const bankAcc = accounts.find((a) => a.code === "1101002");
  const arAcc = accounts.find((a) => a.code === "1102001");
  const safe = snap.tables.treasury_accounts.find((t) => t.type === "cash" || t.type === "cash_box") || snap.tables.treasury_accounts[0];
  let bank = snap.tables.treasury_accounts.find((t) => t.type === "bank" || t.type === "bank_account");
  if (!bank) {
    bank = {
      id: crypto.randomUUID(),
      organization_id: orgId,
      branch_id: branchId,
      gl_account_id: bankAcc.id,
      code: "BANK-MAIN",
      name_ar: "الحساب البنكي الرئيسي",
      name_en: "Main Bank",
      type: "bank_account",
      currency: "EGP",
      balance: 0,
      is_default: false,
    };
    snap.tables.treasury_accounts.push(bank);
    IsolatedTenantDatabaseEngine.saveSnapshot(testCompanyId, snap);
  }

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
    // 1. Opening product -> check opening movement date = YYYY-01-01 & balance_quantity = 10 & tax fallback 14%
    const prodRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_product",
        payload: {
          organizationId: orgId,
          sku: "RUL-1",
          nameAr: "صنف قواعد",
          categoryId: catId,
          unitId: unitId,
          costPrice: 50,
          sellingPrice: 100,
          warehouseStock: { [whId]: 10 },
        },
      })
    );
    const prodJson = await prodRes.json();
    assert(prodRes.status === 200 && prodJson.success, "Product created");
    assert(prodJson.data.taxRate === 14, `Product defaults to VAT 14% when omitted (got ${prodJson.data.taxRate})`);
    const prodId = prodJson.data.id;

    const snap1 = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const obMov = snap1.tables.stock_movements.find((m) => m.product_id === prodId && m.movement_type === "opening_balance");
    assert(obMov?.date === `${year}-01-01`, `Kardex opening balance dated ${year}-01-01 (got ${obMov?.date})`);
    assert(Number(obMov?.balance_quantity) === 10, `Opening balance_quantity = 10 (got ${obMov?.balance_quantity})`);

    // 2. POS without open shift MUST be blocked
    const posBlockedRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          source: "pos",
          invoiceNumber: "POS-501413",
          date: now.slice(0, 10),
          dueDate: now.slice(0, 10),
          customerId: custId,
          customerName: "عميل نقدي",
          warehouseId: whId,
          paymentMethod: "cash",
          treasuryAccountId: safe.id,
          items: [{ productId: prodId, productName: "صنف قواعد", warehouseId: whId, quantity: 1, unitPrice: 100, costPrice: 50, taxRate: 14, taxAmount: 14, total: 114 }],
          subtotal: 100,
          taxTotal: 14,
          grandTotal: 114,
          paidAmount: 114,
          dueAmount: 0,
        },
      })
    );
    const posBlockedJson = await posBlockedRes.json();
    assert(posBlockedRes.status >= 400 && !posBlockedJson.success, "POS sale rejected when no open shift exists");

    // Open POS shift -> retry POS sale with random POS-501413 -> verify sequential POS-YYYY-0001
    const shiftRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "open_pos_shift",
        payload: {
          organizationId: orgId,
          branchId,
          treasuryAccountId: safe.id,
          openingBalance: 0,
        },
      })
    );
    const shiftJson = await shiftRes.json();
    assert(shiftRes.status === 200 && shiftJson.success, "POS shift opened");

    const posOkRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          source: "pos",
          invoiceNumber: "POS-501413",
          date: `${year}-06-10`,
          dueDate: `${year}-06-10`,
          customerId: custId,
          customerName: "عميل نقدي",
          warehouseId: whId,
          paymentMethod: "cash",
          treasuryAccountId: safe.id,
          items: [{ productId: prodId, productName: "صنف قواعد", warehouseId: whId, quantity: 2, unitPrice: 100, costPrice: 50, taxRate: 14, taxAmount: 28, total: 228 }],
          subtotal: 200,
          taxTotal: 28,
          grandTotal: 228,
          paidAmount: 228,
          dueAmount: 0,
        },
      })
    );
    const posOkJson = await posOkRes.json();
    assert(posOkRes.status === 200 && posOkJson.success, "POS sale succeeded with open shift");
    assert(
      posOkJson.data.invoiceNumber === `POS-${year}-0001`,
      `POS random number replaced with sequential POS-${year}-0001 (got ${posOkJson.data.invoiceNumber})`
    );

    // 3. Negative stock block: remaining stock is 10 - 2 = 8. Selling 50 MUST fail!
    const negStockRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          invoiceType: "tax_invoice",
          date: `${year}-06-11`,
          dueDate: `${year}-06-11`,
          customerId: custId,
          customerName: "عميل",
          warehouseId: whId,
          items: [{ productId: prodId, productName: "صنف قواعد", warehouseId: whId, quantity: 50, unitPrice: 100, costPrice: 50, taxRate: 14, taxAmount: 700, total: 5700 }],
          subtotal: 5000,
          taxTotal: 700,
          grandTotal: 5700,
          paidAmount: 0,
          dueAmount: 5700,
        },
      })
    );
    const negStockJson = await negStockRes.json();
    assert(negStockRes.status >= 400 && !negStockJson.success, "Sales invoice exceeding available stock blocked cleanly");

    // 4. Purchase invoice + Treasury insufficient balance check + Payment allocation
    const purRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_purchase_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          invoiceNumber: "PINV-999111",
          date: `${year}-06-12`,
          dueDate: `${year}-06-12`,
          supplierId: suppId,
          supplierName: "مورد",
          warehouseId: whId,
          status: "unpaid",
          items: [{ productId: prodId, productName: "صنف قواعد", warehouseId: whId, quantity: 5, unitPrice: 50, taxRate: 14, taxAmount: 35, total: 285 }],
          subtotal: 250,
          taxTotal: 35,
          grandTotal: 285,
          paidAmount: 0,
          dueAmount: 285,
        },
      })
    );
    const purJson = await purRes.json();
    assert(purRes.status === 200 && purJson.success, "Purchase invoice saved");
    assert(purJson.data.invoiceNumber === `PINV-${year}-0001`, `Sequential PINV number issued (${purJson.data.invoiceNumber})`);
    const purId = purJson.data.id;

    // Treasury balance is currently 228 (from POS cash sale). Paying 500 from safe MUST be blocked!
    const overPayRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_cash_payment",
        payload: {
          organizationId: orgId,
          branchId,
          paymentNumber: "PAY-594722",
          date: `${year}-06-12`,
          treasuryAccountId: safe.id,
          amount: 500,
          paidTo: "مورد",
          supplierId: suppId,
        },
      })
    );
    const overPayJson = await overPayRes.json();
    assert(overPayRes.status >= 400 && !overPayJson.success, "Payment exceeding treasury balance (228 < 500) blocked");

    // Partial payment linked to purchase invoice: 100 EGP out of 285
    const payRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_cash_payment",
        payload: {
          organizationId: orgId,
          branchId,
          paymentNumber: "PAY-594722",
          date: `${year}-06-12`,
          treasuryAccountId: safe.id,
          amount: 100,
          paidTo: "مورد",
          supplierId: suppId,
          invoiceAllocations: [{ invoiceId: purId, amount: 100 }],
        },
      })
    );
    const payJson = await payRes.json();
    assert(payRes.status === 200 && payJson.success, "Allocated cash payment saved");
    assert(payJson.data.paymentNumber === `PAY-${year}-0001`, `Sequential PAY number issued (${payJson.data.paymentNumber})`);

    const snap2 = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const updatedPur = snap2.tables.purchase_invoices.find((p) => p.id === purId);
    assert(Number(updatedPur.paid_amount) === 100, `Purchase invoice paid_amount = 100 (got ${updatedPur.paid_amount})`);
    assert(updatedPur.status === "partially_paid", `Purchase invoice status = partially_paid (got ${updatedPur.status})`);

    // Deleting payment reverts invoice paid_amount to 0 and status to unpaid
    await erpRoute.POST(makeReq("http://localhost/api/erp/data", "POST", headers, { action: "delete_cash_payment", payload: { id: payJson.data.id } }));
    const snapAfterDelPay = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const revertedPur = snapAfterDelPay.tables.purchase_invoices.find((p) => p.id === purId);
    assert(Number(revertedPur.paid_amount) === 0 && revertedPur.status === "unpaid", "Deleting payment reverts invoice to unpaid / 0");

    // 5. Credit sales invoice + allocated receipt against Bank treasury (verifies allocation + treasury consistency + sequential RCP)
    const saleInvRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          invoiceType: "tax_invoice",
          date: `${year}-06-13`,
          dueDate: `${year}-06-13`,
          customerId: custId,
          customerName: "عميل آجل",
          warehouseId: whId,
          status: "unpaid",
          items: [{ productId: prodId, productName: "صنف قواعد", warehouseId: whId, quantity: 1, unitPrice: 100, costPrice: 50, taxRate: 14, taxAmount: 14, total: 114 }],
          subtotal: 100,
          taxTotal: 14,
          grandTotal: 114,
          paidAmount: 0,
          dueAmount: 114,
        },
      })
    );
    const saleInvJson = await saleInvRes.json();
    assert(saleInvRes.status === 200 && saleInvJson.success, "Credit sales invoice created");
    const saleInvId = saleInvJson.data.id;

    const rcpRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_cash_receipt",
        payload: {
          organizationId: orgId,
          branchId,
          receiptNumber: "RCP-536534",
          date: `${year}-06-14`,
          treasuryAccountId: bank.id,
          amount: 114,
          receivedFrom: "عميل آجل",
          customerId: custId,
          creditAccountId: arAcc.id,
          invoiceAllocations: [{ invoiceId: saleInvId, amount: 114 }],
        },
      })
    );
    const rcpJson = await rcpRes.json();
    assert(rcpRes.status === 200 && rcpJson.success, "Allocated receipt saved");
    assert(rcpJson.data.receiptNumber === `RCP-${year}-0001`, `Sequential RCP number issued (${rcpJson.data.receiptNumber})`);

    const snap3 = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const paidSale = snap3.tables.sales_invoices.find((s) => s.id === saleInvId);
    assert(Number(paidSale.paid_amount) === 114 && paidSale.status === "paid", "Receipt allocation marked sales invoice paid");

    const rcpJE = snap3.tables.journal_entries.find((j) => j.reference_id === rcpJson.data.id);
    const rcpDrLine = snap3.tables.journal_lines.find((l) => l.journal_entry_id === rcpJE.id && Number(l.debit) > 0);
    assert(rcpDrLine.account_id === bankAcc.id, `Receipt targeting Bank debits Bank GL ${bankAcc.code}, got ${rcpDrLine.account_code}`);

    // 6. Kardex running balance_quantity check on stock_movements:
    // +10 (OB) -> -2 (POS) -> +5 (Purchase) -> -1 (Credit Sale) = 10, 8, 13, 12
    const prodMovs = snap3.tables.stock_movements
      .filter((m) => m.product_id === prodId)
      .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.created_at || "").localeCompare(b.created_at || ""));
    assert(prodMovs.length === 4, `4 stock movements recorded (got ${prodMovs.length})`);
    assert(
      prodMovs.map((m) => Number(m.balance_quantity)).join(",") === "10,8,13,12",
      `Kardex stored running balance_quantity = [10,8,13,12], got [${prodMovs.map((m) => m.balance_quantity).join(",")}]`
    );

    // 7. Sequence non-reuse on create -> delete -> create + no burn on rollback (Legacy / Isolated DB)
    const delRcpRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "delete_cash_receipt",
        payload: { id: rcpJson.data.id },
      })
    );
    assert(delRcpRes.status === 200, "Deleted RCP-YYYY-0001 cleanly");

    // Failed attempt (exceeding invoice due) must NOT burn RCP-YYYY-0002
    const badRcpRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_cash_receipt",
        payload: {
          organizationId: testCompanyId,
          branchId,
          receiptNumber: "",
          date: `${year}-06-15`,
          treasuryAccountId: bank.id,
          amount: 100,
          receivedFrom: "عميل آجل",
          customerId: custId,
          creditAccountId: arAcc.id,
          invoiceAllocations: [{ invoiceId: saleInvId, amount: 9999 }],
        },
      })
    );
    assert(badRcpRes.status >= 400, "Over-allocated receipt rejected cleanly");

    // Creating again even with deleted number RCP-YYYY-0001 must advance to RCP-YYYY-0002
    const rcpNextRes = await erpRoute.POST(
      makeReq("http://localhost/api/erp/data", "POST", headers, {
        action: "create_cash_receipt",
        payload: {
          organizationId: testCompanyId,
          branchId,
          receiptNumber: `RCP-${year}-0001`,
          date: `${year}-06-15`,
          treasuryAccountId: bank.id,
          amount: 50,
          receivedFrom: "عميل آجل",
          customerId: custId,
          creditAccountId: arAcc.id,
        },
      })
    );
    const rcpNextJson = await rcpNextRes.json();
    assert(
      rcpNextRes.status === 200 && rcpNextJson.data.receiptNumber === `RCP-${year}-0002`,
      `After delete & rejected create, expected RCP-${year}-0002 (got ${rcpNextJson.data?.receiptNumber})`
    );

    console.log("ALL STEP 7 TESTS PASSED");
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
