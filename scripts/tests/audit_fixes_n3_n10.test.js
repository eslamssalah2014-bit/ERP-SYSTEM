// Audit Fixes N3-N10 & UI-1 Test Suite (using real signup + GET /api/erp/data bootstrap):
// 1. Allocation > voucher amount rejected (receipts & payments)
// 2. Allocation > remaining invoice due rejected (respecting returnedAmount)
// 3. Customer & supplier opening balance creates/replaces a balanced JE on leaf accounts (1102001/2101001 vs 3101001)
// 4. Posting to a parent (non-leaf) account (e.g. 3101) rejected server-side; product opening stock uses leaf 3101001
// 5. POS invoice keeps CUST-POS (walk-in) and open posShiftId; shift close computes from linked shift invoices
// 6. Sales & purchase returns update original invoice returnedAmount & status and block excess return qty
// 7. Stock adjustment document (ADJ-YYYY-0001) posts 4201002/5203001 vs 1103001 + audit log; direct qty edit blocked after movements
// 8. N8 & N10: Income Statement periodic COGS matches GL after purchase returns/adjustments; Trial Balance opening column populated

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

// Force isolated local partition for unit test determinism
delete process.env.CENTRAL_SUPABASE_URL;
delete process.env.CENTRAL_SUPABASE_SERVICE_ROLE_KEY;

const { CentralControlPlane } = require("../../src/lib/saas/control-plane.ts");
const { TenantConnectionManager } = require("../../src/lib/saas/tenant-connection-manager.ts");
const { IsolatedTenantDatabaseEngine } = require("../../src/lib/saas/isolated-tenant-db.ts");
const { computeIncomeStatement, computeGeneralLedgerSummary } = require("../../src/lib/accounting-engine.ts");
const { recomputeSingleInvoiceFromDB } = require("../../src/lib/server/posting-validators.ts");
const signupRoute = require("../../src/app/api/saas/signup/route.ts");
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
  const stateSnapshot = JSON.stringify(CentralControlPlane.getState());
  const year = new Date().getFullYear().toString();
  const slug = `audit-n3-n10-${Date.now()}`;
  let testCompanyId = null;

  try {
    const signupRes = await signupRoute.POST(
      makeReq("http://localhost:3000/api/saas/signup", "POST", {}, {
        companyName: "شركة اختبار تدقيق N3-N10",
        companySlug: slug,
        adminFullName: "مدير الاختبار",
        adminEmail: `owner-${Date.now()}@audit-n3-n10.local`,
        adminPassword: "Audit@2026",
        planCode: "business",
        billingCycle: "monthly",
        startTrial: true,
        currency: "EGP",
      })
    );
    const signupJson = await signupRes.json();
    assert(signupRes.status === 200 && signupJson.success, `Fresh tenant signup succeeded`);
    testCompanyId = signupJson.company.id;

    const setCookieHeader = signupRes.headers.get("set-cookie") || "";
    const tokMatch = /sanad_session_token=([^;]+)/.exec(setCookieHeader);
    assert(Boolean(tokMatch && tokMatch[1]), "Signup issued session cookie");
    const token = decodeURIComponent(tokMatch[1]);

    const headers = {
      "x-sanad-session-token": token,
      "x-sanad-company-id": testCompanyId,
    };

    const getRes = await erpRoute.GET(makeReq("http://localhost:3000/api/erp/data", "GET", headers));
    const erpData = (await getRes.json()).data;
    const orgId = erpData.organization.id;
    const branchId = erpData.branches[0]?.id;
    const whId = erpData.warehouses[0]?.id;
    const catId = erpData.categories[0]?.id;
    const unitId = erpData.units[0]?.id;
    const safe = erpData.treasuryAccounts.find((t) => t.type === "cash_box" || t.type === "cash") || erpData.treasuryAccounts[0];

    // Ensure full 4-level leaf accounts exist in isolated snapshot just like Postgres schema_per_tenant
    const seedSnap = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const parent3101 = seedSnap.tables.accounts.find((a) => a.code === "3101");
    const parent5101 = seedSnap.tables.accounts.find((a) => a.code === "5101");
    const nowIso = new Date().toISOString();
    const extraAccounts = [
      { id: crypto.randomUUID(), organization_id: orgId, code: "3101001", name_ar: "رأس المال", name_en: "Capital", type: "equity", parent_id: parent3101?.id || null, is_system: true, is_active: true, balance: 0, created_at: nowIso },
      { id: crypto.randomUUID(), organization_id: orgId, code: "5101001", name_ar: "تكلفة البضاعة المباعة", name_en: "COGS", type: "expense", parent_id: parent5101?.id || null, is_system: true, is_active: true, balance: 0, created_at: nowIso },
      { id: crypto.randomUUID(), organization_id: orgId, code: "4201002", name_ar: "فائض وأرباح جرد المخزون", name_en: "Inventory Gain", type: "revenue", parent_id: null, is_system: true, is_active: true, balance: 0, created_at: nowIso },
      { id: crypto.randomUUID(), organization_id: orgId, code: "5203001", name_ar: "عجز وخسائر جرد المخزون", name_en: "Inventory Loss", type: "expense", parent_id: null, is_system: true, is_active: true, balance: 0, created_at: nowIso },
    ];
    for (const acc of extraAccounts) {
      if (!seedSnap.tables.accounts.some((a) => a.code === acc.code)) {
        seedSnap.tables.accounts.push(acc);
      }
    }
    seedSnap.tables.voucher_allocations = seedSnap.tables.voucher_allocations || [];
    seedSnap.tables.stock_adjustments = seedSnap.tables.stock_adjustments || [];
    seedSnap.tables.stock_adjustment_items = seedSnap.tables.stock_adjustment_items || [];
    IsolatedTenantDatabaseEngine.saveSnapshot(testCompanyId, seedSnap);

    const parentEquityAcc = seedSnap.tables.accounts.find((a) => a.code === "3101");
    const leafEquityAcc = seedSnap.tables.accounts.find((a) => a.code === "3101001");
    const invAcc = seedSnap.tables.accounts.find((a) => a.code === "1103001");

    // 1. N5: Reject posting to a parent (non-leaf) account (e.g., 3101)
    assert(Boolean(parentEquityAcc && leafEquityAcc), "Seeded COA has parent 3101 & leaf 3101001");
    const nonLeafRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_journal_entry",
        payload: {
          date: `${year}-01-01`,
          description: "Test Non-Leaf Posting",
          status: "posted",
          lines: [
            { accountId: invAcc.id, debit: 500, credit: 0 },
            { accountId: parentEquityAcc.id, debit: 0, credit: 500 },
          ],
        },
      })
    );
    assert(nonLeafRes.status === 400, `Posting to parent account 3101 rejected with 400 (got ${nonLeafRes.status})`);

    // Verify first product opening stock posts ONLY to leaf 3101001 (never 3101)
    const prodRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_product",
        payload: {
          organizationId: orgId,
          sku: "HONEY-500",
          nameAr: "عسل نحل 500 جم",
          nameEn: "Honey 500g",
          categoryId: catId,
          unitId,
          costPrice: 100,
          sellingPrice: 150,
          taxRate: 14,
          minStockLevel: 5,
          warehouseStock: { [whId]: 50 }, // 50 * 100 = 5,000
        },
      })
    );
    assert(prodRes.status === 200, "First product with opening stock created cleanly");
    const prodId = (await prodRes.json()).data.id;

    const snapAfterProd = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const obProdParentLines = (snapAfterProd.tables.journal_lines || []).filter(
      (l) => l.account_id === parentEquityAcc.id || l.account_code === "3101"
    );
    assert(obProdParentLines.length === 0, "Zero journal lines posted to parent account 3101 for product opening stock");
    const leafObLines = (snapAfterProd.tables.journal_lines || []).filter(
      (l) => l.account_code === "3101001" && Number(l.credit) === 5000
    );
    assert(leafObLines.length === 1, "First product opening stock (5,000) credited to leaf account 3101001");

    // 2. N4: Customer & supplier opening balance creates JE & persists across edits
    const custRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_customer",
        payload: {
          organizationId: orgId,
          nameAr: "عميل رصيد افتتاحي",
          openingBalance: 1000,
          creditLimit: 50000,
        },
      })
    );
    const custJson = await custRes.json();
    assert(custRes.status === 200, `Customer with opening balance 1,000 created (got ${custRes.status})`);
    const custId = custJson.data.id;
    assert(Number(custJson.data.openingBalance) === 1000, `Customer openingBalance persisted = 1000 (got ${custJson.data.openingBalance})`);
    assert(Number(custJson.data.currentBalance) === 1000, `Customer currentBalance derived from ledger = 1000 (got ${custJson.data.currentBalance})`);

    const snapAfterCust = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const custObEntries = (snapAfterCust.tables.journal_entries || []).filter(
      (j) => j.reference_id === custId && j.reference_type === "opening_balance"
    );
    assert(custObEntries.length === 1 && custObEntries[0].date === `${year}-01-01`, "Customer opening entry created dated fiscal-year start");

    // Edit opening balance 1000 -> 1500: must replace old entry, NOT duplicate!
    const custUpRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "update_customer",
        payload: { id: custId, openingBalance: 1500 },
      })
    );
    const custUpJson = await custUpRes.json();
    assert(custUpRes.status === 200 && Number(custUpJson.data.currentBalance) === 1500, "Editing customer openingBalance updated ledger balance to 1500");
    const snapAfterCustUp = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const custObEntriesAfter = (snapAfterCustUp.tables.journal_entries || []).filter(
      (j) => j.reference_id === custId && j.reference_type === "opening_balance"
    );
    assert(custObEntriesAfter.length === 1, `Customer still has exactly 1 opening entry after edit (got ${custObEntriesAfter.length})`);

    // Supplier opening balance = 2000
    const suppRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_supplier",
        payload: { organizationId: orgId, nameAr: "مورد رصيد افتتاحي", openingBalance: 2000 },
      })
    );
    const suppJson = await suppRes.json();
    assert(suppRes.status === 200 && Number(suppJson.data.openingBalance) === 2000 && Number(suppJson.data.currentBalance) === 2000, "Supplier openingBalance (2000) persisted & in ledger");
    const suppId = suppJson.data.id;

    // 3. Create Sales Invoice (5 x 150 + 14% VAT = 855) and Purchase Invoice (10 x 100 + 14% VAT = 1,140)
    const sinvRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          customerId: custId,
          warehouseId: whId,
          date: `${year}-03-10`,
          items: [{ productId: prodId, productName: "عسل نحل 500 جم", warehouseId: whId, quantity: 5, unitPrice: 150, costPrice: 100, taxRate: 14, taxAmount: 105, total: 855 }],
          subtotal: 750,
          taxTotal: 105,
          grandTotal: 855,
          paidAmount: 0,
        },
      })
    );
    const sinvId = (await sinvRes.json()).data.id;
    assert(sinvRes.status === 200, "Sales invoice INV (855) created");

    const pinvRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_purchase_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          supplierId: suppId,
          warehouseId: whId,
          date: `${year}-03-11`,
          items: [{ productId: prodId, productName: "عسل نحل 500 جم", warehouseId: whId, quantity: 10, unitCost: 100, taxRate: 14, taxAmount: 140, total: 1140 }],
          subtotal: 1000,
          taxTotal: 140,
          grandTotal: 1140,
          paidAmount: 0,
        },
      })
    );
    const pinvId = (await pinvRes.json()).data.id;
    assert(pinvRes.status === 200, "Purchase invoice PINV (1140) created");

    // 4. N7: Sales Return (1 unit = 171) & Purchase Return (2 units = 228) update returnedAmount, dueAmount, status & block excess
    const excessRetRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_sales_return",
        payload: {
          organizationId: orgId,
          branchId,
          originalInvoiceId: sinvId,
          customerId: custId,
          warehouseId: whId,
          date: `${year}-03-12`,
          refundMethod: "customer_balance",
          items: [{ productId: prodId, productName: "عسل نحل 500 جم", warehouseId: whId, quantity: 6, unitPrice: 150, costPrice: 100, taxRate: 14, taxAmount: 126, total: 1026 }],
          subtotal: 900,
          taxTotal: 126,
          grandTotal: 1026,
        },
      })
    );
    assert(excessRetRes.status === 400, `Excess sales return qty (6 > 5) rejected with 400 (got ${excessRetRes.status})`);

    const sretRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_sales_return",
        payload: {
          organizationId: orgId,
          branchId,
          originalInvoiceId: sinvId,
          customerId: custId,
          warehouseId: whId,
          date: `${year}-03-12`,
          refundMethod: "customer_balance",
          items: [{ productId: prodId, productName: "عسل نحل 500 جم", warehouseId: whId, quantity: 1, unitPrice: 150, costPrice: 100, taxRate: 14, taxAmount: 21, total: 171 }],
          subtotal: 150,
          taxTotal: 21,
          grandTotal: 171,
        },
      })
    );
    assert(sretRes.status === 200, "Sales return (171) created");

    const pretRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_purchase_return",
        payload: {
          organizationId: orgId,
          branchId,
          originalInvoiceId: pinvId,
          supplierId: suppId,
          warehouseId: whId,
          date: `${year}-03-13`,
          refundMethod: "supplier_balance",
          items: [{ productId: prodId, productName: "عسل نحل 500 جم", warehouseId: whId, quantity: 2, unitCost: 100, taxRate: 14, taxAmount: 28, total: 228 }],
          subtotal: 200,
          taxTotal: 28,
          grandTotal: 228,
        },
      })
    );
    assert(pretRes.status === 200, "Purchase return (228) created");

    const snapAfterReturns = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const updatedSinv = snapAfterReturns.tables.sales_invoices.find((i) => i.id === sinvId);
    const updatedPinv = snapAfterReturns.tables.purchase_invoices.find((i) => i.id === pinvId);
    assert(Number(updatedSinv.returned_amount) === 171 && Number(updatedSinv.due_amount) === 684, `Sales invoice updated: returned=171, due=684 (got ${updatedSinv.returned_amount}/${updatedSinv.due_amount})`);
    assert(Number(updatedPinv.returned_amount) === 228 && Number(updatedPinv.due_amount) === 912, `Purchase invoice updated: returned=228, due=912 (got ${updatedPinv.returned_amount}/${updatedPinv.due_amount})`);

    // 5. N3 & UI 1: Allocation > voucher amount rejected; Allocation > remaining invoice due rejected; clean notes stored
    const overVoucherRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_cash_receipt",
        payload: {
          organizationId: orgId,
          branchId,
          customerId: custId,
          treasuryAccountId: safe.id,
          date: `${year}-03-14`,
          amount: 300,
          invoiceAllocations: [{ invoiceId: sinvId, amount: 855 }],
          notes: "تحصيل جزئي",
        },
      })
    );
    assert(overVoucherRes.status === 400, `Receipt allocation (855) > voucher amount (300) rejected with 400 (got ${overVoucherRes.status})`);

    const overDueRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_cash_receipt",
        payload: {
          organizationId: orgId,
          branchId,
          customerId: custId,
          treasuryAccountId: safe.id,
          date: `${year}-03-14`,
          amount: 855,
          invoiceAllocations: [{ invoiceId: sinvId, amount: 855 }], // remaining is 684 after 171 return!
          notes: "تحصيل زائد عن المتبقي",
        },
      })
    );
    assert(overDueRes.status === 400, `Receipt allocation (855) > remaining due (684) rejected with 400 (got ${overDueRes.status})`);

    const validRcpRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_cash_receipt",
        payload: {
          organizationId: orgId,
          branchId,
          customerId: custId,
          treasuryAccountId: safe.id,
          date: `${year}-03-14`,
          amount: 300,
          invoiceAllocations: [{ invoiceId: sinvId, amount: 300 }],
          notes: "تحصيل نقدي نظيف",
        },
      })
    );
    const validRcpJson = await validRcpRes.json();
    assert(validRcpRes.status === 200, `Valid receipt (300 allocated to INV) saved (got ${validRcpRes.status}: ${JSON.stringify(validRcpJson)})`);
    assert(!String(validRcpJson.data.notes || "").includes("[ALLOC:"), "UI-1: Stored receipt notes contain zero [ALLOC:...] tags");

    const snapAfterRcp = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const allocRows = (snapAfterRcp.tables.voucher_allocations || []).filter((a) => a.voucher_id === validRcpJson.data.id);
    assert(allocRows.length === 1 && Number(allocRows[0].amount) === 300, "Allocation persisted in voucher_allocations table");
    const sinvAfterRcp = snapAfterRcp.tables.sales_invoices.find((i) => i.id === sinvId);
    assert(Number(sinvAfterRcp.paid_amount) === 300 && Number(sinvAfterRcp.due_amount) === 384 && sinvAfterRcp.status === "partially_paid", `INV after 300 receipt & 171 return: paid=300, due=384, status=partially_paid (got ${sinvAfterRcp.paid_amount}/${sinvAfterRcp.due_amount}/${sinvAfterRcp.status})`);

    // 6. N6: Open POS shift + POS cash sale keeps CUST-POS walk-in customer & posShiftId
    const openShiftRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "open_pos_shift",
        payload: { warehouseId: whId, treasuryAccountId: safe.id, openingCash: 100 },
      })
    );
    assert(openShiftRes.status === 200, "POS shift opened");
    const shiftId = (await openShiftRes.json()).data.id;

    const posRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          isPos: true,
          posShiftId: shiftId,
          customerId: "walk_in_cash",
          warehouseId: whId,
          treasuryAccountId: safe.id,
          paymentMethod: "cash",
          date: `${year}-03-15`,
          items: [{ productId: prodId, productName: "عسل نحل 500 جم", warehouseId: whId, quantity: 1, unitPrice: 150, costPrice: 100, taxRate: 14, taxAmount: 21, total: 171 }],
          subtotal: 150,
          taxTotal: 21,
          grandTotal: 171,
          paidAmount: 171,
        },
      })
    );
    const posJson = await posRes.json();
    assert(posRes.status === 200, "POS sale saved");
    assert(posJson.data.customerId !== custId && (posJson.data.customerName || "").includes("نقدي"), `POS kept CUST-POS walk-in customer instead of ${custId}`);
    assert(posJson.data.posShiftId === shiftId, `POS invoice recorded posShiftId=${shiftId}`);

    const closeShiftRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "close_pos_shift",
        payload: { shiftId, actualCash: 271 },
      })
    );
    const closedShiftJson = await closeShiftRes.json();
    assert(closeShiftRes.status === 200 && Number(closedShiftJson.data.cash_sales) === 171 && Number(closedShiftJson.data.invoice_count) === 1, `POS shift close summed linked shift cash sales = 171 (got ${closedShiftJson.data?.cash_sales})`);

    // 7. N9: Stock Adjustment document posts ADJ-YYYY-0001 + 4201002 + audit log, & direct edit qty is blocked
    const directQtyRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "update_product",
        payload: { id: prodId, warehouseStock: { [whId]: 999 } },
      })
    );
    assert(directQtyRes.status === 400, `Direct stock edit via update_product rejected after movements (got ${directQtyRes.status})`);

    // Current stock of HONEY-500: +50 (OB) - 5 (INV) + 10 (PINV) + 1 (SRET) - 2 (PRET) - 1 (POS) = 53
    const adjRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_stock_adjustment",
        payload: {
          organizationId: orgId,
          branchId,
          date: `${year}-03-16`,
          warehouseId: whId,
          reason: "جرد دوري",
          notes: "زيادة جرد وحدتين",
          items: [{ productId: prodId, countedQuantity: 55, unitCost: 100 }], // +2 units = +200 EGP gain
        },
      })
    );
    const adjJson = await adjRes.json();
    assert(adjRes.status === 200 && adjJson.data.adjustmentNumber.startsWith(`ADJ-${year}-`), `Stock adjustment ${adjJson.data?.adjustmentNumber} created`);

    const snapAfterAdj = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const adjAudit = (snapAfterAdj.tables.audit_logs || []).find((a) => a.entity_type === "stock_adjustment" && a.entity_id === adjJson.data.id);
    assert(Boolean(adjAudit), "Audit log row created for stock adjustment");
    const gainLine = (snapAfterAdj.tables.journal_lines || []).find(
      (l) => l.account_code === "4201002" && Number(l.credit) === 200
    );
    assert(Boolean(gainLine), "Positive stock adjustment credited 4201002 (200 EGP)");

    // 8. N8 & N10: Income statement periodic COGS matches GL 5101001 & Trial Balance shows opening entries
    const hydratedRes = await erpRoute.GET(makeReq("http://localhost:3000/api/erp/data", "GET", headers));
    const hydrated = (await hydratedRes.json()).data;
    const isStmt = computeIncomeStatement(
      hydrated.accounts,
      hydrated.journalEntries,
      hydrated.products,
      hydrated.purchaseInvoices,
      hydrated.stockMovements,
      {
        dateFrom: `${year}-01-01`,
        dateTo: `${year}-12-31`,
        purchaseReturns: hydrated.purchaseReturns,
      }
    );
    assert(
      Math.abs(isStmt.periodicCOGS - isStmt.totalCOGS) < 0.01,
      `N8: Periodic COGS (${isStmt.periodicCOGS}) === GL COGS (${isStmt.totalCOGS}) after returns & stock adjustment`
    );

    const tb = computeGeneralLedgerSummary(
      hydrated.accounts,
      hydrated.journalEntries,
      `${year}-01-01`,
      `${year}-12-31`
    );
    assert(
      tb.totalOpeningDebit > 0 && Math.abs(tb.totalOpeningDebit - tb.totalOpeningCredit) < 0.01,
      `N10: Trial balance opening column balanced (${tb.totalOpeningDebit} === ${tb.totalOpeningCredit})`
    );
    assert(
      Math.abs(tb.totalEndingDebit - tb.totalEndingCredit) < 0.01,
      `N10: Trial balance closing debit === credit (${tb.totalEndingDebit} === ${tb.totalEndingCredit})`
    );

    // 9. initial_paid_amount persistence: POS cash sale & paid-at-creation sales invoice stay "paid"
    //    after recompute, receipt on another invoice, and partial return on the same invoice
    const reopenShiftRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "open_pos_shift",
        payload: { warehouseId: whId, treasuryAccountId: safe.id, openingCash: 0 },
      })
    );
    assert(reopenShiftRes.status === 200, "Second POS shift opened for initial_paid test");
    const shift2Id = (await reopenShiftRes.json()).data.id;

    const posPaidRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          isPos: true,
          posShiftId: shift2Id,
          customerId: "walk_in_cash",
          warehouseId: whId,
          treasuryAccountId: safe.id,
          paymentMethod: "cash",
          date: `${year}-03-17`,
          items: [{ productId: prodId, productName: "عسل نحل 500 جم", warehouseId: whId, quantity: 2, unitPrice: 150, costPrice: 100, taxRate: 14, taxAmount: 42, total: 342 }],
          subtotal: 300,
          taxTotal: 42,
          grandTotal: 342,
        },
      })
    );
    const posPaidJson = await posPaidRes.json();
    assert(posPaidRes.status === 200 && posPaidJson.data.status === "paid", `POS cash sale persisted status=paid (got ${posPaidJson.data?.status})`);

    const directPaidInvRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_sales_invoice",
        payload: {
          organizationId: orgId,
          branchId,
          customerId: custId,
          warehouseId: whId,
          status: "paid",
          date: `${year}-03-17`,
          items: [{ productId: prodId, productName: "عسل نحل 500 جم", warehouseId: whId, quantity: 2, unitPrice: 150, costPrice: 100, taxRate: 14, taxAmount: 42, total: 342 }],
          subtotal: 300,
          taxTotal: 42,
          grandTotal: 342,
          paidAmount: 342,
          dueAmount: 0,
        },
      })
    );
    const directPaidInvJson = await directPaidInvRes.json();
    assert(directPaidInvRes.status === 200 && directPaidInvJson.data.status === "paid", `Sales invoice paid at creation persisted status=paid (got ${directPaidInvJson.data?.status})`);

    const snapInitCheck = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const posRowInit = snapInitCheck.tables.sales_invoices.find((i) => i.id === posPaidJson.data.id);
    const dirRowInit = snapInitCheck.tables.sales_invoices.find((i) => i.id === directPaidInvJson.data.id);
    assert(Number(posRowInit.initial_paid_amount) === 342, `POS cash sale saved initial_paid_amount=342 (got ${posRowInit.initial_paid_amount})`);
    assert(Number(dirRowInit.initial_paid_amount) === 342, `Paid-at-creation invoice saved initial_paid_amount=342 (got ${dirRowInit.initial_paid_amount})`);

    // 9a. Receipt allocated to another invoice (INV)
    const otherRcpRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_cash_receipt",
        payload: {
          organizationId: orgId,
          branchId,
          customerId: custId,
          treasuryAccountId: safe.id,
          date: `${year}-03-17`,
          amount: 50,
          invoiceAllocations: [{ invoiceId: sinvId, amount: 50 }],
          notes: "تحصيل فاتورة أخرى",
        },
      })
    );
    assert(otherRcpRes.status === 200, "Receipt on another invoice succeeded");

    // 9b. Explicit recomputeSingleInvoiceFromDB on both paid-at-creation invoices
    const tenantDb = TenantConnectionManager.getClientForCompany(testCompanyId);
    const rPos = await recomputeSingleInvoiceFromDB(tenantDb, "sales", posPaidJson.data.id);
    const rDir = await recomputeSingleInvoiceFromDB(tenantDb, "sales", directPaidInvJson.data.id);
    assert(rPos?.status === "paid" && Number(rPos.paidAmount) === 342 && Number(rPos.dueAmount) === 0, `POS cash sale stayed paid after recompute & unrelated receipt (status=${rPos?.status}, paid=${rPos?.paidAmount})`);
    assert(rDir?.status === "paid" && Number(rDir.paidAmount) === 342 && Number(rDir.dueAmount) === 0, `Paid-at-creation invoice stayed paid after recompute & unrelated receipt (status=${rDir?.status}, paid=${rDir?.paidAmount})`);

    // 9c. Partial return on the same POS invoice and on the same paid-at-creation sales invoice
    const posRetRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_sales_return",
        payload: {
          organizationId: orgId,
          branchId,
          originalInvoiceId: posPaidJson.data.id,
          customerId: posPaidJson.data.customerId,
          warehouseId: whId,
          refundMethod: "treasury",
          treasuryAccountId: safe.id,
          date: `${year}-03-18`,
          items: [{ productId: prodId, productName: "عسل نحل 500 جم", quantity: 1, unitPrice: 150, costPrice: 100, taxRate: 14, taxAmount: 21, total: 171 }],
          subtotal: 150,
          taxTotal: 21,
          grandTotal: 171,
        },
      })
    );
    assert(posRetRes.status === 200, "Partial return on POS cash sale succeeded");

    const dirRetRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_sales_return",
        payload: {
          organizationId: orgId,
          branchId,
          originalInvoiceId: directPaidInvJson.data.id,
          customerId: custId,
          warehouseId: whId,
          refundMethod: "treasury",
          treasuryAccountId: safe.id,
          date: `${year}-03-18`,
          items: [{ productId: prodId, productName: "عسل نحل 500 جم", quantity: 1, unitPrice: 150, costPrice: 100, taxRate: 14, taxAmount: 21, total: 171 }],
          subtotal: 150,
          taxTotal: 21,
          grandTotal: 171,
        },
      })
    );
    assert(dirRetRes.status === 200, "Partial return on paid-at-creation invoice succeeded");

    const snapAfterPaidReturns = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const posAfterRet = snapAfterPaidReturns.tables.sales_invoices.find((i) => i.id === posPaidJson.data.id);
    const dirAfterRet = snapAfterPaidReturns.tables.sales_invoices.find((i) => i.id === directPaidInvJson.data.id);
    assert(
      posAfterRet.status === "paid" && Number(posAfterRet.returned_amount) === 171 && Number(posAfterRet.paid_amount) === 171 && Number(posAfterRet.due_amount) === 0,
      `POS cash sale kept status=paid after same-invoice partial return (status=${posAfterRet.status}, paid=${posAfterRet.paid_amount}, ret=${posAfterRet.returned_amount}, due=${posAfterRet.due_amount})`
    );
    assert(
      dirAfterRet.status === "paid" && Number(dirAfterRet.returned_amount) === 171 && Number(dirAfterRet.paid_amount) === 171 && Number(dirAfterRet.due_amount) === 0,
      `Paid-at-creation invoice kept status=paid after same-invoice partial return (status=${dirAfterRet.status}, paid=${dirAfterRet.paid_amount}, ret=${dirAfterRet.returned_amount}, due=${dirAfterRet.due_amount})`
    );

    // =========================================================================
    // REGRESSION: UI Receipt/Payment Edit Allocation Cap & Signed total_cost
    // =========================================================================
    console.log("\n--- Testing Edit Allocation Cap UI Helpers & Stock Decrease total_cost Sign ---");
    const {
      getEffectiveMaxAllocationForInvoice,
      validateVoucherAllocationForm,
    } = require("../../src/lib/voucher-allocation-edit.ts");

    // Repro: INV-2026-0007 (912), RCP-2026-0006 saved 500 -> remaining due = 412.
    // On edit, max must be 412 + 500 = 912 (NOT capped at 412!).
    const editMax = getEffectiveMaxAllocationForInvoice(412, 500);
    assert(editMax === 912, `Expected edit max 412 + 500 = 912, got ${editMax}`);

    const map912 = new Map([["inv-7", { invoiceNumber: "INV-2026-0007", dueAmount: 412 }]]);
    const ok600 = validateVoucherAllocationForm({
      isAr: true,
      voucherAmount: 600,
      allocations: [{ invoiceId: "inv-7", amount: 600 }],
      invoicesById: map912,
      savedVoucherAllocsByInvoice: { "inv-7": 500 },
    });
    assert(ok600.valid === true, "Editing allocation from 500 -> 600 on 912 invoice (due 412) must pass validation");

    const bad950 = validateVoucherAllocationForm({
      isAr: true,
      voucherAmount: 950,
      allocations: [{ invoiceId: "inv-7", amount: 950 }],
      invoicesById: map912,
      savedVoucherAllocsByInvoice: { "inv-7": 500 },
    });
    assert(
      bad950.valid === false && bad950.errorMessage.includes("912.00") && bad950.errorMessage.includes("يتجاوز"),
      `Expected Arabic max-exceeded error for 950 > 912, got: ${JSON.stringify(bad950)}`
    );

    // Kardex sign regression: create_stock_movement with negative qty must store negative total_cost
    const negSmRes = await erpRoute.POST(
      makeReq("http://localhost:3000/api/erp/data", "POST", headers, {
        action: "create_stock_movement",
        payload: {
          organizationId: orgId,
          productId: prodId,
          warehouseId: whId,
          movementType: "adjustment",
          referenceNumber: "ADJ-PROD-002-9968",
          date: `${year}-03-19`,
          quantity: -3,
          unitCost: 20,
          notes: "تسوية جردية بالعجز (-3)",
        },
      })
    );
    const negSmJson = await negSmRes.json();
    assert(negSmRes.status === 200 && negSmJson.success, `create_stock_movement(-3) failed: ${JSON.stringify(negSmJson)}`);
    assert(
      Number(negSmJson.data?.totalCost) === -60,
      `Negative adjustment qty=-3, unitCost=20 must return totalCost=-60, got ${negSmJson.data?.totalCost}`
    );
    const snapNegSm = IsolatedTenantDatabaseEngine.loadSnapshot(testCompanyId);
    const savedNegSm = snapNegSm.tables.stock_movements.find((m) => m.id === negSmJson.data.id);
    assert(
      Number(savedNegSm?.total_cost) === -60,
      `Persisted stock_movements.total_cost must be -60 (not +60), got ${savedNegSm?.total_cost}`
    );
    console.log("  PASS: Edit allocation cap (412+500=912) + Arabic error + negative total_cost (-60) verified");

    console.log("\nALL AUDIT FIXES (N3-N10 & UI-1) TESTS PASSED!");
  } finally {
    if (testCompanyId) {
      TenantConnectionManager.evictCompanyConnection(testCompanyId);
      const tenantDir = path.join(ROOT, "data", "tenants", testCompanyId);
      if (fs.existsSync(tenantDir)) fs.rmSync(tenantDir, { recursive: true, force: true });
    }
    CentralControlPlane.saveState(JSON.parse(stateSnapshot));
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
