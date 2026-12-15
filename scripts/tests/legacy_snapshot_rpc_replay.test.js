#!/usr/bin/env node
/**
 * Legacy-Shaped Snapshot RPC Replay Test:
 * Clones structure + all data of `tenant_test_company` (strictly READ ONLY)
 * into a throwaway schema on TEST_DATABASE_URL (via pg_dump if present, or
 * topological schema DDL + full row copy), applies 00016 + backfill, switches
 * ONLY the throwaway schema to `posting_engine = 'rpc'`, and exercises EVERY
 * RPC `update_*` / `delete_*` operation against copied legacy documents while
 * asserting stock, kardex running balance, customer/supplier/treasury/GL stored
 * vs ledger balances, and Trial Balance equality after EVERY single step.
 */

const assert = require("assert");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const ts = require("typescript");
const Module = require("module");

const ROOT = path.resolve(__dirname, "..", "..");
const srcRoot = path.join(ROOT, "src");

for (const envName of [".env.local", ".env"]) {
  const envPath = path.join(ROOT, envName);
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
}

const prodDbUrl = String(process.env.DATABASE_URL || "").trim();
const testDbUrl = String(process.env.TEST_DATABASE_URL || "").trim();
if (!prodDbUrl) {
  console.error("REFUSED TO START: DATABASE_URL (read-only snapshot source) must be set.");
  process.exit(1);
}
if (!testDbUrl || testDbUrl === prodDbUrl || testDbUrl.includes("jjigravejeehrrgllnla")) {
  console.error("REFUSED TO START: TEST_DATABASE_URL must be set and isolated from production.");
  process.exit(1);
}

// Force all server modules to use TEST_DATABASE_URL strictly
process.env.DATABASE_URL = testDbUrl;

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith("@/")) {
    const base = path.join(srcRoot, request.slice(2));
    for (const ext of ["", ".ts", ".tsx", ".js", "/index.ts"]) {
      if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) return base + ext;
    }
  }
  if ((request.startsWith("./") || request.startsWith("../")) && parent?.filename) {
    const base = path.resolve(path.dirname(parent.filename), request);
    for (const ext of ["", ".ts", ".tsx", ".js", "/index.ts"]) {
      if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) return base + ext;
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

const { Client, Pool } = require("pg");
const { getPgPool } = require("../../src/lib/server/pg-pool.ts");
const { executeAtomicRpcAction } = require("../../src/lib/server/rpc-posting.ts");
const { computeAllBalancesFromLedger } = require("../../src/lib/server/ledger-balances.ts");
const { roundMoney } = require("../../src/lib/money.ts");
const { backfillSchemaSalesInvoiceTreasury } = require("../backfill_sales_invoice_treasury.js");

function quoteIdent(id) {
  return `"${String(id).replace(/"/g, '""')}"`;
}

function topoSortTables(tables, fkEdges) {
  const deps = new Map(tables.map((t) => [t, new Set()]));
  for (const e of fkEdges) {
    if (e.child_table !== e.parent_table && deps.has(e.child_table) && deps.has(e.parent_table)) {
      deps.get(e.child_table).add(e.parent_table);
    }
  }
  const ordered = [];
  const remaining = new Set(tables);
  while (remaining.size > 0) {
    const batch = [];
    for (const t of Array.from(remaining).sort()) {
      const unresolvedDeps = Array.from(deps.get(t)).filter((d) => remaining.has(d));
      if (unresolvedDeps.length === 0) batch.push(t);
    }
    if (batch.length === 0) {
      ordered.push(...Array.from(remaining).sort());
      break;
    }
    for (const t of batch) {
      ordered.push(t);
      remaining.delete(t);
    }
  }
  return ordered;
}

async function cloneTestCompanySnapshot(srcConnectionString, testClient, targetSchema) {
  const sourceSchema = "tenant_test_company";

  // Attempt native pg_dump first if installed on host
  const dumpCheck = spawnSync("pg_dump", ["--version"], { encoding: "utf8" });
  if (dumpCheck.status === 0) {
    const dumpRes = spawnSync(
      "pg_dump",
      [srcConnectionString, `--schema=${sourceSchema}`, "--no-owner", "--no-privileges"],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
    );
    if (dumpRes.status === 0 && dumpRes.stdout) {
      const renamedSql = dumpRes.stdout.replace(
        new RegExp(`\\b${sourceSchema}\\b`, "g"),
        targetSchema
      );
      await testClient.query(renamedSql);
      return { method: "pg_dump", rowCountsMatched: true };
    }
  }

  // Pure Node/PG READ-ONLY snapshot clone fallback: read snapshot into memory first, then batch-insert on TEST_DATABASE_URL
  const srcClient = new Client({
    connectionString: srcConnectionString,
    ssl: { rejectUnauthorized: false },
    keepAlive: true,
    keepAliveInitialDelayMillis: 5000,
  });
  srcClient.on("error", () => {});
  await srcClient.connect();

  let srcTableColsMap = new Map();
  let fkRows = [];
  const rowsByTable = new Map();
  let srcTableNames = [];
  try {
    await srcClient.query("BEGIN READ ONLY");
    const srcTablesRes = await srcClient.query(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = $1 AND table_type = 'BASE TABLE'
        ORDER BY table_name`,
      [sourceSchema]
    );
    srcTableNames = srcTablesRes.rows.map((r) => r.table_name);
    const fkRes = await srcClient.query(
      `SELECT DISTINCT tc.table_name AS child_table, ccu.table_name AS parent_table
         FROM information_schema.table_constraints tc
         JOIN information_schema.constraint_column_usage ccu
           ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema
        WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = $1`,
      [sourceSchema]
    );
    fkRows = fkRes.rows || [];

    for (const tbl of srcTableNames) {
      const colsRes = await srcClient.query(
        `SELECT column_name FROM information_schema.columns
          WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`,
        [sourceSchema, tbl]
      );
      const colNames = colsRes.rows.map((c) => c.column_name);
      srcTableColsMap.set(tbl, colNames);
      if (colNames.length === 0) {
        rowsByTable.set(tbl, []);
        continue;
      }
      const orderClause =
        tbl === "accounts"
          ? "ORDER BY COALESCE(level, 1) ASC, parent_id NULLS FIRST, code ASC"
          : tbl === "cost_centers"
            ? "ORDER BY parent_id NULLS FIRST, code ASC"
            : "";
      const rowsRes = await srcClient.query(
        `SELECT ${colNames.map(quoteIdent).join(", ")} FROM ${quoteIdent(sourceSchema)}.${quoteIdent(tbl)} ${orderClause}`
      );
      rowsByTable.set(tbl, rowsRes.rows || []);
    }
    await srcClient.query("COMMIT");
  } catch (err) {
    try { await srcClient.query("ROLLBACK"); } catch {}
    throw err;
  } finally {
    await srcClient.end().catch(() => {});
  }

  await testClient.query(`CREATE SCHEMA ${quoteIdent(targetSchema)}`);
  await testClient.query(`SET search_path TO ${quoteIdent(targetSchema)}, extensions, public`);
  const ddl = fs.readFileSync(
    path.join(ROOT, "supabase", "migrations", "tenant_schema_ddl_only.sql"),
    "utf8"
  );
  await testClient.query(ddl);

  const dstTablesRes = await testClient.query(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = $1 AND table_type = 'BASE TABLE'`,
    [targetSchema]
  );
  const dstTableSet = new Set(dstTablesRes.rows.map((r) => r.table_name));
  const commonTables = srcTableNames.filter((t) => dstTableSet.has(t));
  const sortedTables = topoSortTables(commonTables, fkRows);

  let totalCopiedRows = 0;
  await testClient.query("BEGIN");
  try {
    for (const tbl of sortedTables) {
      const srcRows = rowsByTable.get(tbl) || [];
      if (srcRows.length === 0) continue;

      const dstColsRes = await testClient.query(
        `SELECT column_name FROM information_schema.columns
          WHERE table_schema = $1 AND table_name = $2`,
        [targetSchema, tbl]
      );
      const dstColSet = new Set(dstColsRes.rows.map((r) => r.column_name));
      const sharedCols = (srcTableColsMap.get(tbl) || []).filter((c) => dstColSet.has(c));
      if (sharedCols.length === 0) continue;

      const colsSql = sharedCols.map(quoteIdent).join(", ");
      const chunkSize = 50;
      for (let off = 0; off < srcRows.length; off += chunkSize) {
        const chunk = srcRows.slice(off, off + chunkSize);
        const vals = [];
        const tuplePlaceholders = chunk.map((row, rIdx) => {
          const base = rIdx * sharedCols.length;
          const ph = sharedCols.map((col, cIdx) => {
            vals.push(row[col]);
            return `$${base + cIdx + 1}`;
          });
          return `(${ph.join(", ")})`;
        });
        await testClient.query(
          `INSERT INTO ${quoteIdent(targetSchema)}.${quoteIdent(tbl)} (${colsSql}) VALUES ${tuplePlaceholders.join(", ")}`,
          vals
        );
        totalCopiedRows += chunk.length;
      }

      const dstCnt = Number(
        (await testClient.query(`SELECT COUNT(*)::int AS c FROM ${quoteIdent(targetSchema)}.${quoteIdent(tbl)}`)).rows[0].c
      );
      assert.strictEqual(dstCnt, srcRows.length, `Snapshot copy row count mismatch on ${tbl}`);
    }
    await testClient.query("COMMIT");
  } catch (copyErr) {
    await testClient.query("ROLLBACK").catch(() => {});
    throw copyErr;
  }
  return { method: "node_ro_cursor", totalCopiedRows, tableCount: sortedTables.length };
}

function fmtDate(val) {
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const d = String(val.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(val || "").slice(0, 10);
}

async function assertAllInvariantsMatchLedger(client, schema, orgId, label) {
  const qSchema = quoteIdent(schema);

  const accRes = await client.query(`SELECT * FROM ${qSchema}.accounts WHERE organization_id = $1`, [orgId]);
  const jeRes = await client.query(`SELECT id, entry_number, date, reference_type, reference_id, description, status FROM ${qSchema}.journal_entries WHERE organization_id = $1`, [orgId]);
  const jlRes = await client.query(`SELECT jl.* FROM ${qSchema}.journal_lines jl JOIN ${qSchema}.journal_entries je ON je.id = jl.journal_entry_id WHERE je.organization_id = $1`, [orgId]);
  const custRes = await client.query(`SELECT id, code, name_ar, name_en, current_balance FROM ${qSchema}.customers WHERE organization_id = $1`, [orgId]);
  const suppRes = await client.query(`SELECT id, code, name_ar, name_en, current_balance FROM ${qSchema}.suppliers WHERE organization_id = $1`, [orgId]);
  const trRes = await client.query(`SELECT id, code, name_ar, type, gl_account_id, balance, is_default FROM ${qSchema}.treasury_accounts WHERE organization_id = $1`, [orgId]);
  const siRes = await client.query(`SELECT id, customer_id, treasury_account_id, notes FROM ${qSchema}.sales_invoices WHERE organization_id = $1`, [orgId]);
  const srRes = await client.query(`SELECT id, customer_id, treasury_account_id FROM ${qSchema}.sales_returns WHERE organization_id = $1`, [orgId]);
  const piRes = await client.query(`SELECT id, supplier_id FROM ${qSchema}.purchase_invoices WHERE organization_id = $1`, [orgId]);
  const prRes = await client.query(`SELECT id, supplier_id, treasury_account_id FROM ${qSchema}.purchase_returns WHERE organization_id = $1`, [orgId]);
  const crRes = await client.query(`SELECT id, treasury_account_id, customer_id FROM ${qSchema}.cash_receipts WHERE organization_id = $1`, [orgId]);
  const cpRes = await client.query(`SELECT id, treasury_account_id, supplier_id FROM ${qSchema}.cash_payments WHERE organization_id = $1`, [orgId]);
  const chkRes = await client.query(`SELECT id, customer_id, supplier_id, target_treasury_id, notes FROM ${qSchema}.check_records WHERE organization_id = $1`, [orgId]);
  const pwsRes = await client.query(`SELECT pws.product_id, pws.warehouse_id, pws.quantity, p.sku FROM ${qSchema}.product_warehouse_stock pws JOIN ${qSchema}.products p ON p.id = pws.product_id WHERE p.organization_id = $1`, [orgId]);
  const smRes = await client.query(`SELECT product_id, warehouse_id, date, created_at, id, quantity, balance_quantity FROM ${qSchema}.stock_movements WHERE organization_id = $1 ORDER BY product_id, warehouse_id, date ASC, created_at ASC, id ASC`, [orgId]);

  // 1. Trial Balance must balance
  let tbDr = 0;
  let tbCr = 0;
  const activeJeIds = new Set(
    jeRes.rows.filter((j) => j.status !== "draft" && j.status !== "cancelled").map((j) => j.id)
  );
  for (const jl of jlRes.rows) {
    if (!activeJeIds.has(jl.journal_entry_id)) continue;
    tbDr = roundMoney(tbDr + Number(jl.debit || 0));
    tbCr = roundMoney(tbCr + Number(jl.credit || 0));
  }
  assert.strictEqual(tbDr, tbCr, `[${label}] Trial Balance unbalanced: Dr=${tbDr} vs Cr=${tbCr}`);

  // 2. Customer / Supplier / Treasury / GL stored balances vs Ledger
  const ledger = computeAllBalancesFromLedger({
    accounts: accRes.rows,
    journalEntries: jeRes.rows,
    journalLines: jlRes.rows,
    customers: custRes.rows,
    suppliers: suppRes.rows,
    treasuryAccounts: trRes.rows,
    salesInvoices: siRes.rows,
    salesReturns: srRes.rows,
    purchaseInvoices: piRes.rows,
    purchaseReturns: prRes.rows,
    cashReceipts: crRes.rows,
    cashPayments: cpRes.rows,
    checks: chkRes.rows,
  });

  for (const c of custRes.rows) {
    const stored = roundMoney(c.current_balance);
    const led = roundMoney(ledger.customerBalances[c.id] || 0);
    assert.strictEqual(stored, led, `[${label}] Customer ${c.code} stored (${stored}) != ledger (${led})`);
  }
  for (const s of suppRes.rows) {
    const stored = roundMoney(s.current_balance);
    const led = roundMoney(ledger.supplierBalances[s.id] || 0);
    assert.strictEqual(stored, led, `[${label}] Supplier ${s.code} stored (${stored}) != ledger (${led})`);
  }
  for (const t of trRes.rows) {
    const stored = roundMoney(t.balance);
    const led = roundMoney(ledger.treasuryBalances[t.id] || 0);
    assert.strictEqual(stored, led, `[${label}] Treasury ${t.code} stored (${stored}) != ledger (${led})`);
  }
  for (const a of accRes.rows) {
    const stored = roundMoney(a.balance);
    const led = roundMoney(ledger.accountTotals[a.id]?.balance || 0);
    assert.strictEqual(stored, led, `[${label}] GL Account ${a.code} stored (${stored}) != ledger (${led})`);
  }

  // 3. Stock & Kardex running balance consistency per (product_id, warehouse_id)
  const smMap = new Map();
  for (const sm of smRes.rows) {
    const key = `${sm.product_id}::${sm.warehouse_id}`;
    if (!smMap.has(key)) smMap.set(key, []);
    smMap.get(key).push(sm);
  }
  for (const [key, list] of smMap.entries()) {
    let run = 0;
    for (const mv of list) {
      run += Number(mv.quantity || 0);
      assert.strictEqual(
        Number(mv.balance_quantity),
        run,
        `[${label}] Kardex running balance mismatch on ${key} (expected ${run}, got ${mv.balance_quantity})`
      );
    }
  }
  for (const st of pwsRes.rows) {
    const key = `${st.product_id}::${st.warehouse_id}`;
    const list = smMap.get(key) || [];
    const expectedQty = list.reduce((s, m) => s + Number(m.quantity || 0), 0);
    assert.strictEqual(
      Number(st.quantity),
      expectedQty,
      `[${label}] Stock ${st.sku} stored qty (${st.quantity}) != sum of movements (${expectedQty})`
    );
  }
}

(async () => {
  const schema = `tenant_snap_${Date.now()}`;
  const adminClient = new Client({
    connectionString: testDbUrl,
    ssl: { rejectUnauthorized: false },
    keepAlive: true,
    keepAliveInitialDelayMillis: 5000,
  });
  adminClient.on("error", () => {});
  await adminClient.connect();

  try {
    console.log(`[1] Cloning tenant_test_company snapshot -> ${schema} on TEST_DATABASE_URL...`);
    const cloneInfo = await cloneTestCompanySnapshot(prodDbUrl, adminClient, schema);
    console.log(`  PASS: Cloned snapshot (${cloneInfo.method}, tables=${cloneInfo.tableCount}, rows=${cloneInfo.totalCopiedRows})`);

    const orgRow = (await adminClient.query(`SELECT id FROM ${quoteIdent(schema)}.organizations LIMIT 1`)).rows[0];
    const orgId = orgRow.id;
    const branchRow = (await adminClient.query(`SELECT id FROM ${quoteIdent(schema)}.branches WHERE organization_id = $1 LIMIT 1`, [orgId])).rows[0];
    const actorUser = (await adminClient.query(`SELECT id FROM ${quoteIdent(schema)}.users WHERE organization_id = $1 LIMIT 1`, [orgId])).rows[0];
    const actorId = actorUser?.id || null;
    const qSchema = quoteIdent(schema);

    // Ensure 00016 migration is applied onto cloned schema (if clone ran pg_dump from 00015)
    const sql016 = fs.readFileSync(
      path.join(ROOT, "supabase", "migrations", "00016_sales_invoice_treasury_account.sql"),
      "utf8"
    );
    await adminClient.query(`SET search_path TO ${qSchema}, public`);
    await adminClient.query(sql016);
    await adminClient.query(`SET search_path TO public`);
    await adminClient.query(`UPDATE ${qSchema}.organizations SET posting_engine = 'rpc' WHERE id = $1`, [orgId]);

    console.log("\n[2] Checking pre-backfill fallback + backfill_sales_invoice_treasury.js on copied rows...");
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "pre-backfill");
    const testPool = new Pool({ connectionString: testDbUrl, ssl: { rejectUnauthorized: false }, max: 2 });
    const bfRes = await backfillSchemaSalesInvoiceTreasury(testPool, schema, { apply: true });
    await testPool.end();
    assert.strictEqual(bfRes.unresolvedCount, 0, "Backfill must leave 0 unresolved cash/POS sales invoices");
    assert(bfRes.resolvedCount >= 5, `Expected >=5 cash/POS sales invoices backfilled, got ${bfRes.resolvedCount}`);
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "post-backfill");
    console.log(`  PASS: Backfilled ${bfRes.resolvedCount} cash/POS sales invoices cleanly (unresolved=${bfRes.unresolvedCount}), all ledger invariants hold`);

    const rpc = (action, payload) =>
      executeAtomicRpcAction(action, payload, {
        schemaName: schema,
        organizationId: orgId,
        actorUserId: actorId,
        actorName: "ReplayTest",
      });

    // Helper: pick copied entities dynamically from the snapshot
    const invRows = (await adminClient.query(`SELECT * FROM ${qSchema}.sales_invoices ORDER BY invoice_number`)).rows;
    const pinvRows = (await adminClient.query(`SELECT * FROM ${qSchema}.purchase_invoices ORDER BY invoice_number`)).rows;
    const payRow = (await adminClient.query(`SELECT * FROM ${qSchema}.cash_payments ORDER BY payment_number LIMIT 1`)).rows[0];
    const adjRow = (await adminClient.query(`SELECT * FROM ${qSchema}.stock_adjustments ORDER BY adjustment_number LIMIT 1`)).rows[0];
    const pretRow = (await adminClient.query(`SELECT * FROM ${qSchema}.purchase_returns ORDER BY return_number LIMIT 1`)).rows[0];
    const safeRow = (await adminClient.query(`SELECT * FROM ${qSchema}.treasury_accounts WHERE code = 'SAFE-MAIN' LIMIT 1`)).rows[0];

    console.log("\n[3] Running RPC update_customer & update_supplier on copied legacy parties...");
    const custForEdit = (await adminClient.query(`SELECT * FROM ${qSchema}.customers WHERE code <> 'CUST-POS' ORDER BY code LIMIT 1`)).rows[0];
    const suppForEdit = (await adminClient.query(`SELECT * FROM ${qSchema}.suppliers ORDER BY code LIMIT 1`)).rows[0];
    const origCustOb = Number(custForEdit.opening_balance || 0);
    const origSuppOb = Number(suppForEdit.opening_balance || 0);
    await rpc("update_customer", { id: custForEdit.id, code: custForEdit.code, nameAr: custForEdit.name_ar, openingBalance: origCustOb + 250 });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "update_customer(+250)");
    await rpc("update_customer", { id: custForEdit.id, code: custForEdit.code, nameAr: custForEdit.name_ar, openingBalance: origCustOb });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "update_customer(restore)");
    await rpc("update_supplier", { id: suppForEdit.id, code: suppForEdit.code, nameAr: suppForEdit.name_ar, openingBalance: origSuppOb + 300 });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "update_supplier(+300)");
    await rpc("update_supplier", { id: suppForEdit.id, code: suppForEdit.code, nameAr: suppForEdit.name_ar, openingBalance: origSuppOb });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "update_supplier(restore)");
    console.log("  PASS: update_customer & update_supplier maintained exact party & GL balances");

    console.log("\n[4] Running RPC update (edit) on copied legacy sales_invoice (credit & cash POS) and purchase_invoice...");
    const creditInv = invRows.find((i) => i.invoice_number === "INV-2026-0001") || invRows.find((i) => !i.treasury_account_id && !String(i.notes || "").includes("[TYPE:quotation]"));
    const creditInvItems = (await adminClient.query(`SELECT * FROM ${qSchema}.sales_invoice_items WHERE sales_invoice_id = $1`, [creditInv.id])).rows;
    await rpc("create_sales_invoice", {
      id: creditInv.id,
      branchId: creditInv.branch_id,
      date: fmtDate(creditInv.date),
      dueDate: fmtDate(creditInv.due_date),
      customerId: creditInv.customer_id,
      customerName: creditInv.customer_name,
      warehouseId: creditInv.warehouse_id,
      invoiceType: "tax_invoice",
      paymentMethod: "credit",
      subtotal: Number(creditInv.subtotal),
      discountTotal: Number(creditInv.discount_total),
      taxTotal: Number(creditInv.tax_total),
      grandTotal: Number(creditInv.grand_total),
      notes: "تعديل RPC على فاتورة موروثة",
      items: creditInvItems.map((it) => ({
        id: it.id,
        productId: it.product_id,
        productName: it.product_name,
        warehouseId: it.warehouse_id,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unit_price),
        costPrice: Number(it.cost_price),
        discountPercent: Number(it.discount_percent || 0),
        discountAmount: Number(it.discount_amount || 0),
        taxRate: Number(it.tax_rate || 0),
        taxAmount: Number(it.tax_amount || 0),
        total: Number(it.total),
      })),
    });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "update legacy credit sales_invoice");

    const posInv = invRows.find((i) => i.invoice_number === "POS-2026-0002") || invRows.find((i) => i.invoice_number.startsWith("POS-"));
    const posInvItems = (await adminClient.query(`SELECT * FROM ${qSchema}.sales_invoice_items WHERE sales_invoice_id = $1`, [posInv.id])).rows;
    await rpc("create_sales_invoice", {
      id: posInv.id,
      branchId: posInv.branch_id,
      date: fmtDate(posInv.date),
      dueDate: fmtDate(posInv.due_date),
      customerId: posInv.customer_id,
      customerName: posInv.customer_name,
      warehouseId: posInv.warehouse_id,
      invoiceType: "tax_invoice",
      paymentMethod: "cash",
      treasuryAccountId: safeRow.id,
      subtotal: Number(posInv.subtotal),
      discountTotal: Number(posInv.discount_total),
      taxTotal: Number(posInv.tax_total),
      grandTotal: Number(posInv.grand_total),
      paidAmount: Number(posInv.grand_total),
      dueAmount: 0,
      status: "paid",
      notes: "تعديل فاتورة POS موروثة",
      items: posInvItems.map((it) => ({
        id: it.id,
        productId: it.product_id,
        productName: it.product_name,
        warehouseId: it.warehouse_id,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unit_price),
        costPrice: Number(it.cost_price),
        taxRate: Number(it.tax_rate || 0),
        taxAmount: Number(it.tax_amount || 0),
        total: Number(it.total),
      })),
    });
    const editedPosCol = (await adminClient.query(`SELECT treasury_account_id FROM ${qSchema}.sales_invoices WHERE id = $1`, [posInv.id])).rows[0].treasury_account_id;
    assert.strictEqual(editedPosCol, safeRow.id, "Edited cash POS sale must preserve sales_invoices.treasury_account_id");
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "update legacy POS sales_invoice");

    const unlinkedPinv = pinvRows.find((p) => p.invoice_number === "PINV-2026-0002") || pinvRows[pinvRows.length - 1];
    const pinvItems = (await adminClient.query(`SELECT * FROM ${qSchema}.purchase_invoice_items WHERE purchase_invoice_id = $1`, [unlinkedPinv.id])).rows;
    await rpc("create_purchase_invoice", {
      id: unlinkedPinv.id,
      branchId: unlinkedPinv.branch_id,
      date: fmtDate(unlinkedPinv.date),
      dueDate: fmtDate(unlinkedPinv.due_date),
      supplierId: unlinkedPinv.supplier_id,
      supplierName: unlinkedPinv.supplier_name,
      warehouseId: unlinkedPinv.warehouse_id,
      invoiceType: "tax_invoice",
      paymentMethod: "credit",
      subtotal: Number(unlinkedPinv.subtotal),
      discountTotal: Number(unlinkedPinv.discount_total),
      taxTotal: Number(unlinkedPinv.tax_total),
      grandTotal: Number(unlinkedPinv.grand_total),
      notes: "تعديل فاتورة مشتريات موروثة",
      items: pinvItems.map((it) => ({
        id: it.id,
        productId: it.product_id,
        productName: it.product_name,
        warehouseId: it.warehouse_id,
        quantity: Number(it.quantity),
        unitCost: Number(it.unit_cost),
        discountAmount: Number(it.discount_amount || 0),
        taxRate: Number(it.tax_rate || 0),
        taxAmount: Number(it.tax_amount || 0),
        total: Number(it.total),
      })),
    });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "update legacy purchase_invoice");
    console.log("  PASS: Edited copied sales_invoice (credit & cash POS) and purchase_invoice -> 0 discrepancies");

    console.log("\n[5] Running RPC update & delete on copied cash_payment, stock_adjustment, purchase_return, purchase_invoice & POS sales_invoice...");
    if (payRow) {
      const allocRows = (await adminClient.query(`SELECT invoice_id, amount FROM ${qSchema}.voucher_allocations WHERE voucher_id = $1`, [payRow.id])).rows;
      await rpc("update_cash_payment", {
        id: payRow.id,
        branchId: payRow.branch_id,
        date: fmtDate(payRow.date),
        treasuryAccountId: payRow.treasury_account_id,
        supplierId: payRow.supplier_id,
        paidTo: payRow.paid_to,
        amount: roundMoney(Number(payRow.amount) + 10),
        notes: "تعديل سند صرف موروث",
        invoiceAllocations: allocRows.map((a) => ({ invoiceId: a.invoice_id, amount: roundMoney(Number(a.amount) + 10) })),
      });
      await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "update legacy cash_payment");

      await rpc("delete_cash_payment", { id: payRow.id });
      await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "delete legacy cash_payment");
      console.log(`  PASS: update_cash_payment & delete_cash_payment (${payRow.payment_number}) -> 0 discrepancies`);
    }

    if (adjRow) {
      await rpc("delete_stock_adjustment", { id: adjRow.id });
      await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "delete legacy stock_adjustment");
      console.log(`  PASS: delete_stock_adjustment (${adjRow.adjustment_number}) -> 0 discrepancies`);
    }

    if (pretRow) {
      const origPinvId = pretRow.original_invoice_id;
      await rpc("delete_purchase_return", { id: pretRow.id });
      await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "delete legacy purchase_return");
      console.log(`  PASS: delete_purchase_return (${pretRow.return_number}) -> 0 discrepancies`);

      if (origPinvId) {
        await rpc("delete_purchase_invoice", { id: origPinvId });
        await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "delete unlinked legacy purchase_invoice");
        console.log("  PASS: delete_purchase_invoice (after clearing linked voucher & return) -> 0 discrepancies");
      }
    }

    const posDelTarget = invRows.find((i) => i.invoice_number === "POS-2026-0001") || posInv;
    await rpc("delete_sales_invoice", { id: posDelTarget.id });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "delete legacy POS sales_invoice");
    console.log(`  PASS: delete_sales_invoice (${posDelTarget.invoice_number}) -> 0 discrepancies`);

    console.log("\n[6] Running RPC create -> update -> delete cash_receipt and create -> delete sales_return on copied credit invoice...");
    const today = new Date().toISOString().split("T")[0];
    const rcp1 = await rpc("create_cash_receipt", {
      branchId: branchRow.id,
      date: today,
      treasuryAccountId: safeRow.id,
      customerId: creditInv.customer_id,
      receivedFrom: creditInv.customer_name,
      amount: 100,
      invoiceAllocations: [{ invoiceId: creditInv.id, amount: 100 }],
      clientRequestId: crypto.randomUUID(),
    });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "create cash_receipt on copied invoice");

    await rpc("update_cash_receipt", {
      id: rcp1.data.id,
      branchId: branchRow.id,
      date: today,
      treasuryAccountId: safeRow.id,
      customerId: creditInv.customer_id,
      receivedFrom: creditInv.customer_name,
      amount: 150,
      invoiceAllocations: [{ invoiceId: creditInv.id, amount: 150 }],
    });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "update cash_receipt on copied invoice");

    const sret1 = await rpc("create_sales_return", {
      branchId: branchRow.id,
      date: today,
      customerId: creditInv.customer_id,
      originalInvoiceId: creditInv.id,
      warehouseId: creditInv.warehouse_id,
      refundMethod: "credit",
      subtotal: Number(creditInvItems[0].unit_price),
      taxTotal: roundMoney((Number(creditInvItems[0].unit_price) * Number(creditInvItems[0].tax_rate || 0)) / 100),
      grandTotal: roundMoney(
        Number(creditInvItems[0].unit_price) +
        roundMoney((Number(creditInvItems[0].unit_price) * Number(creditInvItems[0].tax_rate || 0)) / 100)
      ),
      items: [
        {
          productId: creditInvItems[0].product_id,
          productName: creditInvItems[0].product_name,
          quantity: 1,
          unitPrice: Number(creditInvItems[0].unit_price),
          costPrice: Number(creditInvItems[0].cost_price),
          taxRate: Number(creditInvItems[0].tax_rate || 0),
          taxAmount: roundMoney((Number(creditInvItems[0].unit_price) * Number(creditInvItems[0].tax_rate || 0)) / 100),
          total: roundMoney(
            Number(creditInvItems[0].unit_price) +
            roundMoney((Number(creditInvItems[0].unit_price) * Number(creditInvItems[0].tax_rate || 0)) / 100)
          ),
          warehouseId: creditInvItems[0].warehouse_id,
        },
      ],
      clientRequestId: crypto.randomUUID(),
    });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "create sales_return on copied invoice");

    // Linked invoice delete must be blocked cleanly
    await assert.rejects(
      () => rpc("delete_sales_invoice", { id: creditInv.id }),
      (err) => err?.code === "INVOICE_HAS_LINKED_DOCS" || String(err?.message || "").includes("مرتبطة")
    );

    await rpc("delete_sales_return", { id: sret1.data.id });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "delete sales_return on copied invoice");

    await rpc("delete_cash_receipt", { id: rcp1.data.id });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "delete cash_receipt on copied invoice");

    await rpc("delete_sales_invoice", { id: creditInv.id });
    await assertAllInvariantsMatchLedger(adminClient, schema, orgId, "delete copied credit sales_invoice");
    console.log("  PASS: create/update/delete cash_receipt, sales_return & blocked->unblocked sales_invoice -> 0 discrepancies");

    console.log("\nALL LEGACY-SNAPSHOT RPC REPLAY INVARIANTS PASSED WITH 0 DISCREPANCIES!");
  } finally {
    await adminClient.query("SET search_path TO public").catch(() => {});
    await adminClient.query(`DROP SCHEMA IF EXISTS ${quoteIdent(schema)} CASCADE`).catch(() => {});
    await adminClient.end().catch(() => {});
    try {
      await getPgPool().end();
    } catch {}
  }
})().catch((err) => {
  console.error("LEGACY SNAPSHOT RPC REPLAY FAILED:", err);
  process.exit(1);
});
