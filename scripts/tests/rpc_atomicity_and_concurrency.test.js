/**
 * Real PostgreSQL Atomicity, Concurrency, Idempotency & Deadlock Test Suite
 *
 * Runs directly against a live PostgreSQL throwaway schema (`tenant_rpc_conc_<ts>`)
 * installed via `tenant_schema_ddl_only.sql` (including 00013 PL/pgSQL functions).
 *
 * Covers:
 *  1) Failure injection after journal insert -> 0 rows written, 0 number consumed
 *  2) Parallel race: 2 receipts allocating full remaining due of same invoice -> 1 wins, 1 rejects
 *  3) Parallel race: 2 POS sales on last 1 unit of stock -> 1 wins, 1 rejects
 *  4) Parallel race: 2 cash payments exceeding treasury balance -> 1 wins, 1 rejects
 *  5) 20 parallel invoices -> gapless sequential INV-YYYY-0001..0020
 *  6) Idempotency: duplicate clientRequestId returns existing doc cleanly with 1 DB row
 *  7) 30-second mixed parallel receipts & returns on overlapping invoices -> 0 deadlocks (40P01)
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
    .split(/\r?\n/)
    .forEach((line) => {
      const t = line.trim();
      if (!t || t.startsWith("#")) return;
      const i = t.indexOf("=");
      if (i > 0 && !process.env[t.slice(0, i).trim()]) {
        process.env[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
      }
    });
}

const testDbUrl = String(process.env.TEST_DATABASE_URL || "").trim();
const prodDbUrl = String(process.env.DATABASE_URL || "").trim();
if (!testDbUrl) {
  console.error("REFUSED TO START: TEST_DATABASE_URL must be set (concurrency suite must never run against production DATABASE_URL).");
  process.exit(1);
}
if (prodDbUrl && testDbUrl === prodDbUrl) {
  console.error("REFUSED TO START: TEST_DATABASE_URL must NOT equal production DATABASE_URL.");
  process.exit(1);
}
process.env.DATABASE_URL = testDbUrl;
const useTestSsl =
  !testDbUrl.includes("localhost") &&
  !testDbUrl.includes("127.0.0.1") &&
  !testDbUrl.includes("sslmode=disable");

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

const { Client } = require("pg");
const { getPgPool } = require("../../src/lib/server/pg-pool.ts");
const { executeAtomicRpcAction } = require("../../src/lib/server/rpc-posting.ts");
const { buildInitialAccountsForOrg, buildInitialTreasuryAccountsForOrg } = require("../../src/lib/seed-data.ts");

async function setupThrowawayTenant(client, schemaName) {
  const orgId = crypto.randomUUID();
  const branchId = crypto.randomUUID();
  const whId = crypto.randomUUID();
  const catId = crypto.randomUUID();
  const unitId = crypto.randomUUID();
  const userId = crypto.randomUUID();

  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", extensions, public`);
  const ddl = fs.readFileSync(
    path.join(ROOT, "supabase", "migrations", "tenant_schema_ddl_only.sql"),
    "utf8"
  );
  await client.query(ddl);

  await client.query(
    `INSERT INTO organizations (id, name_ar, name_en, tax_number, country, currency, default_vat_rate, allow_negative_stock, allow_negative_treasury, posting_engine, fiscal_year_start)
     VALUES ($1, 'شركة اختبار التزامن', 'Concurrency Co', '300111222333444', 'EG', 'EGP', 14, false, false, 'rpc', '01-01')`,
    [orgId]
  );
  await client.query(
    `INSERT INTO branches (id, organization_id, code, name_ar, name_en, city, is_headquarters)
     VALUES ($1, $2, 'HQ', 'الفرع الرئيسي', 'HQ', 'القاهرة', true)`,
    [branchId, orgId]
  );
  await client.query(
    `INSERT INTO users (id, organization_id, branch_id, email, name, role, is_active)
     VALUES ($1, $2, $3, 'conc@test.local', 'مستخدم التزامن', 'tenant_admin', true)`,
    [userId, orgId, branchId]
  );
  await client.query(
    `INSERT INTO warehouses (id, organization_id, branch_id, code, name_ar, name_en, is_default)
     VALUES ($1, $2, $3, 'WH-1', 'المخزن الرئيسي', 'Main WH', true)`,
    [whId, orgId, branchId]
  );
  await client.query(
    `INSERT INTO product_categories (id, organization_id, code, name_ar, name_en)
     VALUES ($1, $2, 'CAT-1', 'عام', 'General')`,
    [catId, orgId]
  );
  await client.query(
    `INSERT INTO product_units (id, organization_id, code, name_ar, name_en, symbol)
     VALUES ($1, $2, 'PCS', 'قطعة', 'Piece', 'قطعة')`,
    [unitId, orgId]
  );

  const accounts = buildInitialAccountsForOrg(orgId);
  for (const a of accounts) {
    await client.query(
      `INSERT INTO accounts (id, organization_id, code, name_ar, name_en, type, parent_id, level, is_active, balance)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, 0)`,
      [a.id, orgId, a.code, a.nameAr, a.nameEn || a.nameAr, a.type, a.parentId || null, a.level || 1]
    );
  }
  const accByCode = Object.fromEntries(accounts.map((a) => [a.code, a.id]));
  const treasuries = buildInitialTreasuryAccountsForOrg(orgId, branchId, accByCode);
  for (const t of treasuries) {
    await client.query(
      `INSERT INTO treasury_accounts (id, organization_id, branch_id, code, name_ar, name_en, type, currency, balance, gl_account_id, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9, $10)`,
      [t.id, orgId, branchId, t.code, t.nameAr, t.nameEn || t.nameAr, t.type, t.currency || "EGP", t.glAccountId, Boolean(t.isDefault)]
    );
  }

  return { orgId, branchId, whId, catId, unitId, userId, treasuries, accounts };
}

(async () => {
  const schema = `tenant_rpc_conc_${Date.now()}`;
  const adminClient = new Client({
    connectionString: testDbUrl,
    ssl: useTestSsl ? { rejectUnauthorized: false } : false,
  });
  adminClient.on("error", (err) => {
    console.warn("[Test adminClient warning]", err?.message || err);
  });
  await adminClient.connect();

  try {
    const base = await setupThrowawayTenant(adminClient, schema);
    const { orgId, branchId, whId, catId, unitId, userId, treasuries } = base;
    const safeId = treasuries.find((t) => t.type === "cash" || t.type === "cash_box").id;
    const today = new Date().toISOString().split("T")[0];
    const year = new Date().getFullYear();

    const rpc = (action, payload, extraCtx = {}) =>
      executeAtomicRpcAction(action, { ...payload, organizationId: orgId, branchId }, {
        schemaName: schema,
        organizationId: orgId,
        actorUserId: userId,
        actorName: "مستخدم التزامن",
        tenantSchemaVersion: "00014",
        ...extraCtx,
      });

    // Seed Customer, Supplier, Open Shift, and Products
    const cust = await rpc("create_customer", { code: "C-CONC", nameAr: "عميل التزامن", openingBalance: 0 });
    const supp = await rpc("create_supplier", { code: "S-CONC", nameAr: "مورد التزامن", openingBalance: 0 });
    await rpc("open_pos_shift", { treasuryAccountId: safeId, openingBalance: 0 });
    const prodLast = await rpc("create_product", {
      sku: "LAST-1",
      nameAr: "صنف أخير",
      categoryId: catId,
      unitId,
      costPrice: 50,
      sellingPrice: 100,
      taxRate: 0,
      warehouseStock: { [whId]: 1 },
    });
    const prodBulk = await rpc("create_product", {
      sku: "BULK-1",
      nameAr: "صنف متعدد",
      categoryId: catId,
      unitId,
      costPrice: 10,
      sellingPrice: 20,
      taxRate: 0,
      warehouseStock: { [whId]: 500 },
    });

    // =========================================================================
    // TEST 1: FAILURE INJECTION AFTER JOURNAL INSERT (ROLLBACK + GAPLESS SEQ)
    // =========================================================================
    console.log("\n[1] Testing Failure Injection After Journal Insert...");
    let invSeqBefore = await adminClient.query(`SELECT COALESCE((SELECT last_number FROM "${schema}".document_sequences WHERE organization_id=$1 AND prefix='INV' AND fiscal_year=$2), 0) AS n`, [orgId, year]);
    const countQuery = async (tbl) => Number((await adminClient.query(`SELECT COUNT(*) AS c FROM "${schema}".${tbl} WHERE organization_id=$1`, [orgId])).rows[0].c);
    const beforeCounts = {
      inv: await countQuery("sales_invoices"),
      je: await countQuery("journal_entries"),
      sm: await countQuery("stock_movements"),
      audit: await countQuery("audit_logs"),
    };

    let injectedFailed = false;
    try {
      await rpc("create_sales_invoice", {
        date: today,
        customerId: cust.data.id,
        warehouseId: whId,
        status: "unpaid",
        paymentMethod: "credit",
        subtotal: 20,
        taxTotal: 0,
        grandTotal: 20,
        items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 1, unitPrice: 20, taxRate: 0, total: 20, warehouseId: whId }],
        __injectFailureAfterJournal: true,
      }, { allowTestFailureInjection: true });
    } catch (e) {
      injectedFailed = true;
      console.log(`  Injected failure rolled back as expected: ${e.message}`);
    }
    assert.strictEqual(injectedFailed, true, "Failure injection must throw");

    assert.strictEqual(await countQuery("sales_invoices"), beforeCounts.inv, "No sales_invoices left behind");
    assert.strictEqual(await countQuery("journal_entries"), beforeCounts.je, "No journal_entries left behind");
    assert.strictEqual(await countQuery("stock_movements"), beforeCounts.sm, "No stock_movements left behind");
    assert.strictEqual(await countQuery("audit_logs"), beforeCounts.audit, "No audit_logs left behind");
    const invSeqAfterFail = await adminClient.query(`SELECT COALESCE((SELECT last_number FROM "${schema}".document_sequences WHERE organization_id=$1 AND prefix='INV' AND fiscal_year=$2), 0) AS n`, [orgId, year]);
    assert.strictEqual(Number(invSeqAfterFail.rows[0].n), Number(invSeqBefore.rows[0].n), "Rolled-back call did NOT consume sequence number");
    console.log("  PASS: Failure injection rolled back 100% of writes and preserved sequence number");

    // =========================================================================
    // TEST 2: 20 PARALLEL INVOICES -> GAPLESS SEQUENTIAL 0001..0020
    // =========================================================================
    console.log("\n[2] Testing 20 Parallel Invoices -> Sequential 0001..0020...");
    const parallel20 = await Promise.all(
      Array.from({ length: 20 }, (_, idx) =>
        rpc("create_sales_invoice", {
          date: today,
          customerId: cust.data.id,
          warehouseId: whId,
          status: "unpaid",
          paymentMethod: "credit",
          subtotal: 20,
          taxTotal: 0,
          grandTotal: 20,
          items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 1, unitPrice: 20, taxRate: 0, total: 20, warehouseId: whId }],
          clientRequestId: crypto.randomUUID(),
        })
      )
    );
    const nums20 = parallel20.map((r) => r.data.invoiceNumber).sort();
    const expected20 = Array.from({ length: 20 }, (_, i) => `INV-${year}-${String(i + 1).padStart(4, "0")}`);
    assert.deepStrictEqual(nums20, expected20, `Expected 0001..0020 gapless, got: ${nums20.join(", ")}`);
    console.log(`  PASS: 20 parallel invoices assigned exact gapless numbers (${nums20[0]} .. ${nums20[19]})`);

    // =========================================================================
    // TEST 3: PARALLEL RACE — TWO POS SALES OF THE LAST UNIT (qty=1)
    // =========================================================================
    console.log("\n[3] Testing Parallel Race: 2 POS Sales of Last 1 Unit...");
    const posRace = await Promise.allSettled([
      rpc("post_pos_sale", {
        isPos: true,
        date: today,
        warehouseId: whId,
        paymentMethod: "cash",
        treasuryAccountId: safeId,
        paymentSplits: [{ method: "cash", amount: 100, treasuryAccountId: safeId }],
        subtotal: 100,
        taxTotal: 0,
        grandTotal: 100,
        items: [{ productId: prodLast.data.id, productName: "صنف أخير", quantity: 1, unitPrice: 100, taxRate: 0, total: 100, warehouseId: whId }],
      }),
      rpc("post_pos_sale", {
        isPos: true,
        date: today,
        warehouseId: whId,
        paymentMethod: "cash",
        treasuryAccountId: safeId,
        paymentSplits: [{ method: "cash", amount: 100, treasuryAccountId: safeId }],
        subtotal: 100,
        taxTotal: 0,
        grandTotal: 100,
        items: [{ productId: prodLast.data.id, productName: "صنف أخير", quantity: 1, unitPrice: 100, taxRate: 0, total: 100, warehouseId: whId }],
      }),
    ]);
    const posWon = posRace.filter((r) => r.status === "fulfilled");
    const posLost = posRace.filter((r) => r.status === "rejected");
    assert.strictEqual(posWon.length, 1, `Expected 1 POS sale to win, got ${posWon.length}`);
    assert.strictEqual(posLost.length, 1, `Expected 1 POS sale to be rejected, got ${posLost.length}`);
    const lastQty = (await adminClient.query(`SELECT quantity FROM "${schema}".product_warehouse_stock WHERE product_id=$1 AND warehouse_id=$2`, [prodLast.data.id, whId])).rows[0].quantity;
    assert.strictEqual(Number(lastQty), 0, "Stock of last item must be exactly 0 (never negative)");
    console.log(`  PASS: POS last-unit race -> 1 succeeded, 1 rejected (${posLost[0].reason.message}), stock=0`);

    // =========================================================================
    // TEST 4: PARALLEL RACE — TWO RECEIPTS ALLOCATING FULL DUE OF SAME INVOICE
    // =========================================================================
    console.log("\n[4] Testing Parallel Race: 2 Receipts for Full Due of Same Invoice...");
    const targetInv = await rpc("create_sales_invoice", {
      date: today,
      customerId: cust.data.id,
      warehouseId: whId,
      status: "unpaid",
      paymentMethod: "credit",
      subtotal: 200,
      taxTotal: 0,
      grandTotal: 200,
      items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 10, unitPrice: 20, taxRate: 0, total: 200, warehouseId: whId }],
    });
    const rcpRace = await Promise.allSettled([
      rpc("create_cash_receipt", {
        date: today,
        treasuryAccountId: safeId,
        customerId: cust.data.id,
        amount: 200,
        invoiceAllocations: [{ invoiceId: targetInv.data.id, amount: 200 }],
      }),
      rpc("create_cash_receipt", {
        date: today,
        treasuryAccountId: safeId,
        customerId: cust.data.id,
        amount: 200,
        invoiceAllocations: [{ invoiceId: targetInv.data.id, amount: 200 }],
      }),
    ]);
    const rcpWon = rcpRace.filter((r) => r.status === "fulfilled");
    const rcpLost = rcpRace.filter((r) => r.status === "rejected");
    if (rcpWon.length !== 1) {
      console.error("  Receipt race rejections:", rcpLost.map((r) => r.reason?.message || r.reason));
    }
    assert.strictEqual(rcpWon.length, 1, `Expected 1 receipt to win, got ${rcpWon.length}`);
    assert.strictEqual(rcpLost.length, 1, `Expected 1 receipt to reject, got ${rcpLost.length}`);
    const invState = (await adminClient.query(`SELECT paid_amount, due_amount, status FROM "${schema}".sales_invoices WHERE id=$1`, [targetInv.data.id])).rows[0];
    assert.strictEqual(Number(invState.paid_amount), 200);
    assert.strictEqual(Number(invState.due_amount), 0);
    assert.strictEqual(invState.status, "paid");
    console.log(`  PASS: Full-due allocation race -> 1 succeeded, 1 rejected (${rcpLost[0].reason.message})`);

    // =========================================================================
    // TEST 5: PARALLEL RACE — TWO PAYMENTS EXCEEDING TREASURY BALANCE
    // =========================================================================
    console.log("\n[5] Testing Parallel Race: 2 Payments Exceeding Treasury Balance...");
    // Safe currently holds 100 (POS) + 200 (Receipt) = 300. Send two payments of 200 each -> 1 must win, 1 must fail.
    const payRace = await Promise.allSettled([
      rpc("create_cash_payment", { date: today, treasuryAccountId: safeId, supplierId: supp.data.id, amount: 200 }),
      rpc("create_cash_payment", { date: today, treasuryAccountId: safeId, supplierId: supp.data.id, amount: 200 }),
    ]);
    const payWon = payRace.filter((r) => r.status === "fulfilled");
    const payLost = payRace.filter((r) => r.status === "rejected");
    if (payWon.length !== 1) {
      console.error("  Payment race rejections:", payLost.map((r) => r.reason?.message || r.reason));
    }
    assert.strictEqual(payWon.length, 1, `Expected 1 payment to win, got ${payWon.length}`);
    assert.strictEqual(payLost.length, 1, `Expected 1 payment to reject, got ${payLost.length}`);
    const safeBal = Number((await adminClient.query(`SELECT balance FROM "${schema}".treasury_accounts WHERE id=$1`, [safeId])).rows[0].balance);
    assert.strictEqual(safeBal, 100, `Safe balance must be 300 - 200 = 100, got ${safeBal}`);
    console.log(`  PASS: Treasury overdraft race -> 1 succeeded, 1 rejected (${payLost[0].reason.message}), safe balance=100`);

    // =========================================================================
    // TEST 6: IDEMPOTENCY (DUPLICATE clientRequestId)
    // =========================================================================
    console.log("\n[6] Testing Idempotency (duplicate clientRequestId)...");
    const idempReqId = crypto.randomUUID();
    const idemp1 = await rpc("create_sales_invoice", {
      date: today,
      customerId: cust.data.id,
      warehouseId: whId,
      status: "unpaid",
      paymentMethod: "credit",
      subtotal: 40,
      taxTotal: 0,
      grandTotal: 40,
      items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 2, unitPrice: 20, taxRate: 0, total: 40, warehouseId: whId }],
      clientRequestId: idempReqId,
    });
    const idemp2 = await rpc("create_sales_invoice", {
      date: today,
      customerId: cust.data.id,
      warehouseId: whId,
      status: "unpaid",
      paymentMethod: "credit",
      subtotal: 40,
      taxTotal: 0,
      grandTotal: 40,
      items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 2, unitPrice: 20, taxRate: 0, total: 40, warehouseId: whId }],
      clientRequestId: idempReqId,
    });
    assert.strictEqual(idemp1.data.id, idemp2.data.id, "Idempotent replay must return same invoice ID");
    assert.strictEqual(idemp1.data.invoiceNumber, idemp2.data.invoiceNumber, "Idempotent replay must return same invoice number");
    assert.strictEqual(idemp2.idempotent, true, "Second response must be flagged idempotent=true");
    console.log(`  PASS: Duplicate clientRequestId returned single invoice ${idemp1.data.invoiceNumber}`);

    // =========================================================================
    // TEST 7: 30-SECOND PARALLEL MIXED RECEIPTS / RETURNS DEADLOCK STRESS TEST
    // =========================================================================
    console.log("\n[7] Running 30s Mixed Parallel Receipts & Returns Deadlock Stress Test...");
    const overlapInvoices = [];
    for (let i = 0; i < 4; i++) {
      const oInv = await rpc("create_sales_invoice", {
        date: today,
        customerId: cust.data.id,
        warehouseId: whId,
        status: "unpaid",
        paymentMethod: "credit",
        subtotal: 200,
        taxTotal: 0,
        grandTotal: 200,
        items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 10, unitPrice: 20, taxRate: 0, total: 200, warehouseId: whId }],
      });
      overlapInvoices.push(oInv.data.id);
    }

    const startMs = Date.now();
    const durationMs = 30000;
    let opsTotal = 0;
    let opsSuccess = 0;
    let opsBusinessRejected = 0;
    const unexpectedErrors = [];

    const runWorker = async (workerIdx) => {
      while (Date.now() - startMs < durationMs) {
        const invIdA = overlapInvoices[workerIdx % overlapInvoices.length];
        const invIdB = overlapInvoices[(workerIdx + 1) % overlapInvoices.length];
        opsTotal++;
        try {
          if (opsTotal % 3 === 0) {
            await rpc("create_sales_return", {
              date: today,
              customerId: cust.data.id,
              originalInvoiceId: invIdA,
              warehouseId: whId,
              refundMethod: "credit",
              subtotal: 20,
              taxTotal: 0,
              grandTotal: 20,
              items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 1, unitPrice: 20, taxRate: 0, total: 20, warehouseId: whId }],
            });
          } else {
            await rpc("create_cash_receipt", {
              date: today,
              treasuryAccountId: safeId,
              customerId: cust.data.id,
              amount: 10,
              invoiceAllocations: [
                { invoiceId: invIdA, amount: 5 },
                { invoiceId: invIdB, amount: 5 },
              ].sort((a, b) => a.invoiceId.localeCompare(b.invoiceId)).slice(0, workerIdx % 2 === 0 ? 2 : 1).map((x, i, arr) => arr.length === 1 ? { ...x, amount: 10 } : x),
            });
          }
          opsSuccess++;
        } catch (err) {
          if (err?.code === "40P01" || String(err?.message || "").toLowerCase().includes("deadlock")) {
            unexpectedErrors.push(`DEADLOCK(40P01): ${err.message}`);
          } else if (err?.name === "ArabicBusinessError") {
            opsBusinessRejected++;
          } else {
            unexpectedErrors.push(`UNEXPECTED(${err?.code || "ERR"}): ${err?.message}`);
          }
        }
      }
    };

    await Promise.all([runWorker(0), runWorker(1), runWorker(2), runWorker(3), runWorker(4), runWorker(5)]);
    assert.strictEqual(unexpectedErrors.length, 0, `Deadlock/unexpected errors occurred: ${unexpectedErrors.join("; ")}`);

    // Verify all JEs balanced after 30s concurrency barrage
    const unbalRes = await adminClient.query(
      `SELECT je.entry_number, ROUND(SUM(jl.debit), 2) AS dr, ROUND(SUM(jl.credit), 2) AS cr
         FROM "${schema}".journal_entries je
         JOIN "${schema}".journal_lines jl ON jl.journal_entry_id = je.id
        GROUP BY je.id, je.entry_number
       HAVING ROUND(SUM(jl.debit), 2) <> ROUND(SUM(jl.credit), 2)`
    );
    assert.strictEqual(unbalRes.rows.length, 0, `Found unbalanced JEs after concurrency test: ${JSON.stringify(unbalRes.rows)}`);

    console.log(`  PASS: 30s stress test completed (${opsTotal} concurrent ops: ${opsSuccess} committed, ${opsBusinessRejected} clean business rejections, 0 deadlocks, all JEs balanced)`);

    // =========================================================================
    // TEST 8 (Step 8a): update_cash_receipt & update_cash_payment (reallocate,
    //                   amount change, JE replacement, failure injection rollback)
    // =========================================================================
    console.log("\n[8] Testing update_cash_receipt & update_cash_payment reallocation + failure injection...");
    const suppUpd = await rpc("create_supplier", { code: "S-UPD", nameAr: "مورد التعديل", openingBalance: 0 });
    const invU1 = await rpc("create_sales_invoice", {
      date: today, customerId: cust.data.id, warehouseId: whId, status: "unpaid", paymentMethod: "credit",
      subtotal: 150, taxTotal: 0, grandTotal: 150,
      items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 3, unitPrice: 50, taxRate: 0, total: 150, warehouseId: whId }],
    });
    const invU2 = await rpc("create_sales_invoice", {
      date: today, customerId: cust.data.id, warehouseId: whId, status: "unpaid", paymentMethod: "credit",
      subtotal: 120, taxTotal: 0, grandTotal: 120,
      items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 2, unitPrice: 60, taxRate: 0, total: 120, warehouseId: whId }],
    });

    const safePreUpd = Number((await adminClient.query(`SELECT balance FROM "${schema}".treasury_accounts WHERE id = $1`, [safeId])).rows[0].balance);
    const rcpUpdInit = await rpc("create_cash_receipt", {
      date: today, treasuryAccountId: safeId, customerId: cust.data.id, receivedFrom: cust.data.nameAr, amount: 100,
      invoiceAllocations: [{ invoiceId: invU1.data.id, amount: 100 }],
    });
    // Failure injection on update_cash_receipt must roll back completely
    let updRcpInjErr = false;
    try {
      await rpc("update_cash_receipt", {
        id: rcpUpdInit.data.id, receiptNumber: rcpUpdInit.data.receiptNumber, date: today,
        treasuryAccountId: safeId, customerId: cust.data.id, receivedFrom: cust.data.nameAr, amount: 120,
        invoiceAllocations: [{ invoiceId: invU2.data.id, amount: 120 }],
        __injectFailureAfterJournal: true,
      }, { allowTestFailureInjection: true });
    } catch {
      updRcpInjErr = true;
    }
    assert.strictEqual(updRcpInjErr, true, "Injected failure during update_cash_receipt must abort transaction");
    const invU1AfterInj = (await adminClient.query(`SELECT paid_amount, due_amount, status FROM "${schema}".sales_invoices WHERE id = $1`, [invU1.data.id])).rows[0];
    assert.strictEqual(Number(invU1AfterInj.paid_amount), 100, "Failed receipt update must preserve old paid=100 on invU1");

    // Clean update_cash_receipt: change 100 -> 120 and re-allocate from invU1 -> invU2
    await rpc("update_cash_receipt", {
      id: rcpUpdInit.data.id, receiptNumber: rcpUpdInit.data.receiptNumber, date: today,
      treasuryAccountId: safeId, customerId: cust.data.id, receivedFrom: cust.data.nameAr, amount: 120,
      invoiceAllocations: [{ invoiceId: invU2.data.id, amount: 120 }],
    });
    const invU1After = (await adminClient.query(`SELECT paid_amount, due_amount, status FROM "${schema}".sales_invoices WHERE id = $1`, [invU1.data.id])).rows[0];
    const invU2After = (await adminClient.query(`SELECT paid_amount, due_amount, status FROM "${schema}".sales_invoices WHERE id = $1`, [invU2.data.id])).rows[0];
    const rcpJeRows = (await adminClient.query(`SELECT total_debit, total_credit FROM "${schema}".journal_entries WHERE reference_id = $1`, [rcpUpdInit.data.id])).rows;
    const safeAfterRcpUpd = Number((await adminClient.query(`SELECT balance FROM "${schema}".treasury_accounts WHERE id = $1`, [safeId])).rows[0].balance);
    assert.strictEqual(Number(invU1After.paid_amount), 0);
    assert.strictEqual(Number(invU1After.due_amount), 150);
    assert.strictEqual(invU1After.status, "unpaid");
    assert.strictEqual(Number(invU2After.paid_amount), 120);
    assert.strictEqual(Number(invU2After.due_amount), 0);
    assert.strictEqual(invU2After.status, "paid");
    assert.strictEqual(rcpJeRows.length, 1);
    assert.strictEqual(Number(rcpJeRows[0].total_debit), 120);
    assert.strictEqual(Math.round((safeAfterRcpUpd - safePreUpd) * 100) / 100, 120);

    // Purchase invoices + update_cash_payment
    const pinvU1 = await rpc("create_purchase_invoice", {
      date: today, supplierId: suppUpd.data.id, warehouseId: whId, status: "unpaid",
      subtotal: 150, taxTotal: 0, grandTotal: 150,
      items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 3, unitCost: 50, taxRate: 0, total: 150, warehouseId: whId }],
    });
    const pinvU2 = await rpc("create_purchase_invoice", {
      date: today, supplierId: suppUpd.data.id, warehouseId: whId, status: "unpaid",
      subtotal: 120, taxTotal: 0, grandTotal: 120,
      items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 2, unitCost: 60, taxRate: 0, total: 120, warehouseId: whId }],
    });
    const payUpdInit = await rpc("create_cash_payment", {
      date: today, treasuryAccountId: safeId, supplierId: suppUpd.data.id, paidTo: suppUpd.data.nameAr, amount: 40,
      invoiceAllocations: [{ invoiceId: pinvU1.data.id, amount: 40 }],
    });
    let updPayInjErr = false;
    try {
      await rpc("update_cash_payment", {
        id: payUpdInit.data.id, paymentNumber: payUpdInit.data.paymentNumber, date: today,
        treasuryAccountId: safeId, supplierId: suppUpd.data.id, paidTo: suppUpd.data.nameAr, amount: 60,
        invoiceAllocations: [{ invoiceId: pinvU2.data.id, amount: 60 }],
        __injectFailureAfterJournal: true,
      }, { allowTestFailureInjection: true });
    } catch {
      updPayInjErr = true;
    }
    assert.strictEqual(updPayInjErr, true, "Injected failure during update_cash_payment must abort");
    await rpc("update_cash_payment", {
      id: payUpdInit.data.id, paymentNumber: payUpdInit.data.paymentNumber, date: today,
      treasuryAccountId: safeId, supplierId: suppUpd.data.id, paidTo: suppUpd.data.nameAr, amount: 60,
      invoiceAllocations: [{ invoiceId: pinvU2.data.id, amount: 60 }],
    });
    const pinvU1After = (await adminClient.query(`SELECT paid_amount, due_amount, status FROM "${schema}".purchase_invoices WHERE id = $1`, [pinvU1.data.id])).rows[0];
    const pinvU2After = (await adminClient.query(`SELECT paid_amount, due_amount, status FROM "${schema}".purchase_invoices WHERE id = $1`, [pinvU2.data.id])).rows[0];
    const payJeRows = (await adminClient.query(`SELECT total_debit FROM "${schema}".journal_entries WHERE reference_id = $1`, [payUpdInit.data.id])).rows;
    const safeAfterPayUpd = Number((await adminClient.query(`SELECT balance FROM "${schema}".treasury_accounts WHERE id = $1`, [safeId])).rows[0].balance);
    const suppBalAfter = Number((await adminClient.query(`SELECT current_balance FROM "${schema}".suppliers WHERE id = $1`, [suppUpd.data.id])).rows[0].current_balance);
    assert.strictEqual(Number(pinvU1After.paid_amount), 0);
    assert.strictEqual(pinvU1After.status, "unpaid");
    assert.strictEqual(Number(pinvU2After.paid_amount), 60);
    assert.strictEqual(Number(pinvU2After.due_amount), 60);
    assert.strictEqual(pinvU2After.status, "partially_paid");
    assert.strictEqual(payJeRows.length, 1);
    assert.strictEqual(Number(payJeRows[0].total_debit), 60);
    assert.strictEqual(Math.round((safeAfterRcpUpd - safeAfterPayUpd) * 100) / 100, 60);
    assert.strictEqual(suppBalAfter, 210);
    console.log("  PASS: update_cash_receipt & update_cash_payment reallocated, recomputed both invoices, replaced JEs, synced balances & rolled back on failure");

    // =========================================================================
    // TEST 9 (Step 8b): delete_sales_invoice / delete_purchase_invoice blocked when linked docs exist
    // =========================================================================
    console.log("\n[9] Testing delete_sales_invoice & delete_purchase_invoice block on linked vouchers/returns...");
    const blockMsg = "لا يمكن حذف الفاتورة لوجود سندات أو مرتجعات مرتبطة بها — احذفها أولاً";
    let delSalesErr = null;
    try { await rpc("delete_sales_invoice", { id: invU2.data.id }); } catch (e) { delSalesErr = e; }
    assert.ok(delSalesErr && delSalesErr.userMessage === blockMsg, `Expected blocked sales delete, got ${delSalesErr?.userMessage}`);

    let delPurchErr = null;
    try { await rpc("delete_purchase_invoice", { id: pinvU2.data.id }); } catch (e) { delPurchErr = e; }
    assert.ok(delPurchErr && delPurchErr.userMessage === blockMsg, `Expected blocked purchase delete, got ${delPurchErr?.userMessage}`);

    // Once linked voucher is deleted first, invoice deletion succeeds
    await rpc("delete_cash_receipt", { id: rcpUpdInit.data.id });
    await rpc("delete_sales_invoice", { id: invU2.data.id });
    await rpc("delete_cash_payment", { id: payUpdInit.data.id });
    await rpc("delete_purchase_invoice", { id: pinvU2.data.id });
    console.log("  PASS: Invoice delete blocked while linked, allowed once linked voucher deleted");

    // =========================================================================
    // TEST 10 (Step 3 Audit Fix): Monotonic document numbering (never reuse deleted, never burn on rollback)
    // =========================================================================
    console.log("\n[10] Testing monotonic numbering on create -> delete -> create & zero burn on rollback (RPC)...");
    const yearNow = today.slice(0, 4);
    const seqCust = await rpc("create_customer", { code: "CUST-SEQ", nameAr: "عميل ترقيم", openingBalance: 0 });
    const rcpSeq1 = await rpc("create_cash_receipt", {
      date: today, treasuryAccountId: safeId, customerId: seqCust.data.id, receivedFrom: "عميل ترقيم", amount: 50,
    });
    const m1 = new RegExp(`^RCP-${yearNow}-(\\d+)$`).exec(rcpSeq1.data.receiptNumber);
    assert.ok(m1, `Expected sequential receipt number, got ${rcpSeq1.data.receiptNumber}`);
    const n1 = parseInt(m1[1], 10);

    // Delete receipt #1
    await rpc("delete_cash_receipt", { id: rcpSeq1.data.id });

    // Re-creating without number must NOT reuse deleted number n1
    const rcpSeq2 = await rpc("create_cash_receipt", {
      date: today, treasuryAccountId: safeId, customerId: seqCust.data.id, receivedFrom: "عميل ترقيم", amount: 50,
    });
    assert.strictEqual(
      rcpSeq2.data.receiptNumber,
      `RCP-${yearNow}-${String(n1 + 1).padStart(4, "0")}`,
      `Deleted receipt ${rcpSeq1.data.receiptNumber} must NOT be reused! Expected ${n1 + 1}, got ${rcpSeq2.data.receiptNumber}`
    );

    // Re-creating after delete while explicitly sending deleted number n1 must ALSO refuse reuse and advance to n1+2
    await rpc("delete_cash_receipt", { id: rcpSeq2.data.id });
    const rcpSeq3 = await rpc("create_cash_receipt", {
      receiptNumber: rcpSeq1.data.receiptNumber,
      date: today, treasuryAccountId: safeId, customerId: seqCust.data.id, receivedFrom: "عميل ترقيم", amount: 50,
    });
    assert.strictEqual(
      rcpSeq3.data.receiptNumber,
      `RCP-${yearNow}-${String(n1 + 2).padStart(4, "0")}`,
      `Explicit deleted number ${rcpSeq1.data.receiptNumber} must be rejected in favor of ${n1 + 2}, got ${rcpSeq3.data.receiptNumber}`
    );

    // Failure / rollback must NOT burn a sequence number
    let rcpRollbackErr = false;
    try {
      await rpc("create_cash_receipt", {
        date: today, treasuryAccountId: safeId, customerId: seqCust.data.id, receivedFrom: "عميل ترقيم", amount: 50,
        __injectFailureAfterJournal: true,
      }, { allowTestFailureInjection: true });
    } catch {
      rcpRollbackErr = true;
    }
    assert.strictEqual(rcpRollbackErr, true, "Failure injection must roll back receipt create");
    const rcpSeq4 = await rpc("create_cash_receipt", {
      date: today, treasuryAccountId: safeId, customerId: seqCust.data.id, receivedFrom: "عميل ترقيم", amount: 50,
    });
    assert.strictEqual(
      rcpSeq4.data.receiptNumber,
      `RCP-${yearNow}-${String(n1 + 3).padStart(4, "0")}`,
      `Rolled-back attempt must not burn ${n1 + 3}; expected ${n1 + 3}, got ${rcpSeq4.data.receiptNumber}`
    );
    await rpc("delete_cash_receipt", { id: rcpSeq3.data.id });
    await rpc("delete_cash_receipt", { id: rcpSeq4.data.id });
    console.log(`  PASS: RPC numbering advanced ${rcpSeq1.data.receiptNumber} -> deleted -> ${rcpSeq2.data.receiptNumber} -> deleted -> ${rcpSeq3.data.receiptNumber} -> rollback preserved -> ${rcpSeq4.data.receiptNumber}`);

    // =========================================================================
    // TEST 11 (Item 1c): RPC delete_sales_return / delete_sales_invoice / delete_stock_adjustment
    //                   reverses stock qty, kardex & stored current_balance
    // =========================================================================
    console.log("\n[11] Testing RPC delete_* stock, kardex & stored balance reversal...");
    const preDelInvQty = Number((await adminClient.query(`SELECT quantity FROM "${schema}".product_warehouse_stock WHERE product_id = $1 AND warehouse_id = $2`, [prodBulk.data.id, whId])).rows[0].quantity);
    const preDelInvCust = Number((await adminClient.query(`SELECT current_balance FROM "${schema}".customers WHERE id = $1`, [seqCust.data.id])).rows[0].current_balance);
    const dInv = await rpc("create_sales_invoice", {
      date: today, customerId: seqCust.data.id, warehouseId: whId, status: "unpaid", paymentMethod: "credit",
      subtotal: 200, taxTotal: 0, grandTotal: 200,
      items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 2, unitPrice: 100, taxRate: 0, total: 200, warehouseId: whId }],
    });
    const dSret = await rpc("create_sales_return", {
      originalInvoiceId: dInv.data.id, originalInvoiceNumber: dInv.data.invoiceNumber, date: today,
      customerId: seqCust.data.id, warehouseId: whId, subtotal: 100, taxTotal: 0, grandTotal: 100,
      refundMethod: "customer_balance",
      items: [{ productId: prodBulk.data.id, productName: "صنف متعدد", quantity: 1, unitPrice: 100, costPrice: 50, taxRate: 0, taxAmount: 0, total: 100, warehouseId: whId }],
    });
    const preDelKardex = (await adminClient.query(`SELECT balance_quantity FROM "${schema}".stock_movements WHERE product_id = $1 AND warehouse_id = $2 ORDER BY date ASC, created_at ASC`, [prodBulk.data.id, whId])).rows.map((r) => Number(r.balance_quantity));
    assert.strictEqual(preDelKardex[preDelKardex.length - 1], preDelInvQty - 1);

    await rpc("delete_sales_return", { id: dSret.data.id });
    const afterSretDelQty = Number((await adminClient.query(`SELECT quantity FROM "${schema}".product_warehouse_stock WHERE product_id = $1 AND warehouse_id = $2`, [prodBulk.data.id, whId])).rows[0].quantity);
    const afterSretDelCust = Number((await adminClient.query(`SELECT current_balance FROM "${schema}".customers WHERE id = $1`, [seqCust.data.id])).rows[0].current_balance);
    const afterSretDelInv = (await adminClient.query(`SELECT returned_amount, due_amount, status FROM "${schema}".sales_invoices WHERE id = $1`, [dInv.data.id])).rows[0];
    assert.strictEqual(afterSretDelQty, preDelInvQty - 2, "RPC delete_sales_return must reverse stock qty");
    assert.strictEqual(afterSretDelCust, preDelInvCust + 200, "RPC delete_sales_return must sync stored customer balance");
    assert.strictEqual(Number(afterSretDelInv.returned_amount), 0, "RPC delete_sales_return must recompute original invoice");

    await rpc("delete_sales_invoice", { id: dInv.data.id });
    const afterInvDelQty = Number((await adminClient.query(`SELECT quantity FROM "${schema}".product_warehouse_stock WHERE product_id = $1 AND warehouse_id = $2`, [prodBulk.data.id, whId])).rows[0].quantity);
    const afterInvDelCust = Number((await adminClient.query(`SELECT current_balance FROM "${schema}".customers WHERE id = $1`, [seqCust.data.id])).rows[0].current_balance);
    assert.strictEqual(afterInvDelQty, preDelInvQty, "RPC delete_sales_invoice must restore stock qty");
    assert.strictEqual(afterInvDelCust, preDelInvCust, "RPC delete_sales_invoice must sync stored customer balance");

    const dAdj = await rpc("create_stock_adjustment", {
      warehouseId: whId, date: today, reason: "اختبار حذف تسوية RPC",
      items: [{ productId: prodBulk.data.id, countedQuantity: preDelInvQty + 4, unitCost: 50 }],
    });
    await rpc("delete_stock_adjustment", { id: dAdj.data.id });
    const afterAdjDelQty = Number((await adminClient.query(`SELECT quantity FROM "${schema}".product_warehouse_stock WHERE product_id = $1 AND warehouse_id = $2`, [prodBulk.data.id, whId])).rows[0].quantity);
    assert.strictEqual(afterAdjDelQty, preDelInvQty, "RPC delete_stock_adjustment must restore stock qty");
    console.log("  PASS: RPC delete_sales_return, delete_sales_invoice & delete_stock_adjustment reversed stock, kardex & stored balances cleanly");

    console.log("\n[12] Testing _erp_sync_balances preserves legacy cash/POS sales_invoice without [SUB:treas_] tag...");
    const cashSafeRow = (await adminClient.query(
      `SELECT id, balance, gl_account_id FROM "${schema}".treasury_accounts WHERE organization_id = $1 AND type IN ('cash','cash_box') ORDER BY is_default DESC LIMIT 1`,
      [orgId]
    )).rows[0];
    const salesGlRow = (await adminClient.query(
      `SELECT id FROM "${schema}".accounts WHERE organization_id = $1 AND code = '4101001' LIMIT 1`,
      [orgId]
    )).rows[0];
    const preSafeBal12 = Number(cashSafeRow.balance);
    const legacyPosInvId = crypto.randomUUID();
    const legacyPosJeId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO "${schema}".sales_invoices (id, organization_id, branch_id, invoice_number, date, due_date, customer_id, customer_name, warehouse_id, subtotal, discount_total, tax_total, grand_total, paid_amount, due_amount, status, notes, created_by)
       VALUES ($1, $2, $3, 'POS-LEGACY-9001', $4, $4, $5, 'عميل تسلسل', $6, 150, 0, 0, 150, 150, 0, 'paid', '[POSPAY:cash]', $7)`,
      [legacyPosInvId, orgId, branchId, today, seqCust.data.id, whId, userId]
    );
    await adminClient.query("BEGIN");
    await adminClient.query(
      `INSERT INTO "${schema}".journal_entries (id, organization_id, branch_id, entry_number, date, description, reference_type, reference_id, total_debit, total_credit, is_balanced, status)
       VALUES ($1, $2, $3, 'JV-POS-LEGACY-9001', $4, 'Legacy POS sale without SUB tag', 'sales_invoice', $5, 150, 150, true, 'posted')`,
      [legacyPosJeId, orgId, branchId, today, legacyPosInvId]
    );
    await adminClient.query(
      `INSERT INTO "${schema}".journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
       VALUES
         ($1, $2, $3, '1101001', 'الخزينة الرئيسية', 150, 0, 'تحصيل نقدي فاتورة POS-LEGACY-9001'),
         ($4, $2, $5, '4101001', 'إيراد المبيعات', 0, 150, 'إيراد POS-LEGACY-9001')`,
      [crypto.randomUUID(), legacyPosJeId, cashSafeRow.gl_account_id, crypto.randomUUID(), salesGlRow.id]
    );
    await adminClient.query("COMMIT");
    await adminClient.query(`SELECT "${schema}"._erp_sync_balances($1)`, [orgId]);
    const afterSafeBal12 = Number((await adminClient.query(`SELECT balance FROM "${schema}".treasury_accounts WHERE id = $1`, [cashSafeRow.id])).rows[0].balance);
    assert.strictEqual(afterSafeBal12, Math.round((preSafeBal12 + 150) * 100) / 100, "_erp_sync_balances must preserve legacy cash/POS sales_invoice without [SUB:treas_] tag");
    console.log(`  PASS: _erp_sync_balances preserved legacy cash/POS sales_invoice (${preSafeBal12} -> ${afterSafeBal12})`);

    console.log("\nALL ATOMICITY, CONCURRENCY, IDEMPOTENCY & DEADLOCK TESTS PASSED!");
  } finally {
    await adminClient.query("SET search_path TO public").catch(() => {});
    await adminClient.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    await adminClient.end().catch(() => {});
    try {
      await getPgPool().end();
    } catch {}
  }
})().catch((err) => {
  console.error("CONCURRENCY SUITE FAILED:", err);
  process.exit(1);
});
