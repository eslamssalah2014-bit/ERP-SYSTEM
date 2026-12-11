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
        tenantSchemaVersion: "00013",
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
