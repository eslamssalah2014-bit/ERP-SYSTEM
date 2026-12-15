#!/usr/bin/env node
/**
 * Backfill `sales_invoices.treasury_account_id` from `[POSPAY:...]` notes JSON
 * for every active tenant (schema-per-tenant).
 *
 * - Default mode is `--dry-run` (strictly read-only).
 * - Requires `--apply --confirm` to execute writes.
 * - Handles pre-00016 schemas in `--dry-run` by treating `treasury_account_id` as NULL.
 * - Reports exact counts and lists any cash/POS rows that cannot be resolved (target: 0).
 *
 * Usage:
 *   node scripts/backfill_sales_invoice_treasury.js --dry-run
 *   node scripts/backfill_sales_invoice_treasury.js --apply --confirm
 */

const fs = require("fs");
const path = require("path");
const ts = require("typescript");
const Module = require("module");
const { Pool } = require("pg");

const ROOT = path.resolve(__dirname, "..");
const srcRoot = path.join(ROOT, "src");

for (const envName of [".env.production.local", ".env.local", ".env"]) {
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
  mod._compile(outputText, filename);
};

const { roundMoney, extractTaggedJson } = require("../src/lib/money.ts");

function quoteIdent(id) {
  return `"${String(id).replace(/"/g, '""')}"`;
}

async function backfillSchemaSalesInvoiceTreasury(pool, schemaName, opts = {}) {
  const apply = Boolean(opts.apply);
  const safeSchema = quoteIdent(schemaName);
  const client = await pool.connect();

  try {
    await client.query(apply ? "BEGIN" : "BEGIN READ ONLY");

    const colRes = await client.query(
      `SELECT 1 FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'sales_invoices' AND column_name = 'treasury_account_id'
        LIMIT 1`,
      [schemaName]
    );
    const hasTreasuryCol = colRes.rowCount > 0;
    if (apply && !hasTreasuryCol) {
      throw new Error(`Schema ${schemaName} is missing sales_invoices.treasury_account_id (apply migration 00016 first).`);
    }

    const treasRes = await client.query(
      `SELECT id, code, name_ar, type, gl_account_id, is_default FROM ${safeSchema}.treasury_accounts ORDER BY is_default DESC, created_at ASC`
    );
    const treasuries = treasRes.rows || [];
    const treasById = new Map(treasuries.map((t) => [t.id, t]));
    const cashTreasuries = treasuries.filter((t) => t.type === "cash" || t.type === "cash_box");
    const bankTreasuries = treasuries.filter((t) => t.type === "bank" || t.type === "bank_account");

    const invRes = await client.query(
      hasTreasuryCol
        ? `SELECT id, organization_id, invoice_number, date, status, grand_total, paid_amount, due_amount, initial_paid_amount, treasury_account_id, notes
             FROM ${safeSchema}.sales_invoices
            ORDER BY date ASC, created_at ASC`
        : `SELECT id, organization_id, invoice_number, date, status, grand_total, paid_amount, due_amount, initial_paid_amount, NULL::uuid AS treasury_account_id, notes
             FROM ${safeSchema}.sales_invoices
            ORDER BY date ASC, created_at ASC`
    );
    const invoices = invRes.rows || [];

    // Inspect JEs hitting cash/bank 1101* on sales_invoice so no non-POSPAY cash invoice slips through uncounted
    const cashJeRes = await client.query(
      `SELECT je.reference_id AS invoice_id, a.code AS account_code, jl.account_id, jl.debit, jl.description
         FROM ${safeSchema}.journal_lines jl
         JOIN ${safeSchema}.journal_entries je ON je.id = jl.journal_entry_id
         JOIN ${safeSchema}.accounts a ON a.id = jl.account_id
        WHERE je.reference_type = 'sales_invoice'
          AND COALESCE(je.status, 'posted') NOT IN ('cancelled', 'draft')
          AND COALESCE(jl.debit, 0) > 0
          AND (
            a.code LIKE '1101%' OR a.code IN ('1110', '1115')
            OR EXISTS (SELECT 1 FROM ${safeSchema}.treasury_accounts tx WHERE tx.gl_account_id = jl.account_id)
          )`
    );
    const cashJeByInv = new Map();
    for (const row of cashJeRes.rows || []) {
      if (!row.invoice_id) continue;
      if (!cashJeByInv.has(row.invoice_id)) cashJeByInv.set(row.invoice_id, []);
      cashJeByInv.get(row.invoice_id).push(row);
    }

    const updates = [];
    const unresolved = [];
    let alreadySet = 0;
    let skippedNonCashOrQuotation = 0;

    for (const inv of invoices) {
      const notes = String(inv.notes || "");
      const isQuotation = notes.includes("[TYPE:quotation]");
      if (isQuotation || inv.status === "draft" || inv.status === "cancelled") {
        skippedNonCashOrQuotation++;
        continue;
      }

      if (inv.treasury_account_id) {
        alreadySet++;
        continue;
      }

      const posPay = extractTaggedJson(notes, "POSPAY");
      const jeCashLines = cashJeByInv.get(inv.id) || [];

      const splits = Array.isArray(posPay?.paymentSplits) ? posPay.paymentSplits : [];
      const paidSplits = splits.filter(
        (sp) => (sp?.method === "cash" || sp?.method === "card") && roundMoney(sp?.amount || 0) > 0
      );
      const isPosOrCashSale =
        paidSplits.length > 0 ||
        posPay?.paymentMethod === "cash" ||
        posPay?.paymentMethod === "card" ||
        posPay?.paymentMethod === "split" ||
        jeCashLines.length > 0;

      if (!isPosOrCashSale) {
        skippedNonCashOrQuotation++;
        continue;
      }

      let resolvedTrId = null;
      let source = null;

      // 1. Direct treasuryAccountId inside [POSPAY:...] paymentSplits or top-level [POSPAY:...].treasuryAccountId
      for (const sp of paidSplits) {
        if (sp?.treasuryAccountId && treasById.has(sp.treasuryAccountId)) {
          resolvedTrId = sp.treasuryAccountId;
          source = "pospay_split_id";
          break;
        }
      }
      if (!resolvedTrId && posPay?.treasuryAccountId && treasById.has(posPay.treasuryAccountId)) {
        resolvedTrId = posPay.treasuryAccountId;
        source = "pospay_top_id";
      }

      // 2. Fallback inside [POSPAY:...] by payment method when single unambiguous treasury exists
      if (!resolvedTrId && posPay) {
        const firstMethod = paidSplits[0]?.method || (posPay.paymentMethod === "card" ? "card" : posPay.paymentMethod === "cash" ? "cash" : null);
        if (firstMethod === "cash" && cashTreasuries.length === 1) {
          resolvedTrId = cashTreasuries[0].id;
          source = "pospay_method_sole_cash";
        } else if (firstMethod === "card" && bankTreasuries.length === 1) {
          resolvedTrId = bankTreasuries[0].id;
          source = "pospay_method_sole_bank";
        }
      }

      if (resolvedTrId) {
        const trObj = treasById.get(resolvedTrId);
        updates.push({
          id: inv.id,
          invoiceNumber: inv.invoice_number,
          grandTotal: roundMoney(inv.grand_total),
          treasuryAccountId: resolvedTrId,
          treasuryCode: trObj?.code || resolvedTrId,
          source,
        });
      } else {
        unresolved.push({
          id: inv.id,
          invoiceNumber: inv.invoice_number,
          grandTotal: roundMoney(inv.grand_total),
          hasPosPay: Boolean(posPay),
          jeCashLineCount: jeCashLines.length,
          reason: posPay ? "POSPAY missing resolvable treasuryAccountId" : "Cash/bank JE exists without [POSPAY:...] tag",
        });
      }
    }

    if (apply && updates.length > 0) {
      for (const upd of updates) {
        await client.query(
          `UPDATE ${safeSchema}.sales_invoices SET treasury_account_id = $1 WHERE id = $2 AND treasury_account_id IS NULL`,
          [upd.treasuryAccountId, upd.id]
        );
      }
      const orgRows = (await client.query(`SELECT id FROM ${safeSchema}.organizations`)).rows || [];
      for (const orgRow of orgRows) {
        await client.query(`SELECT ${safeSchema}._erp_sync_balances($1)`, [orgRow.id]);
      }
    }

    await client.query("COMMIT");
    return {
      schemaName,
      hasTreasuryCol,
      totalSalesInvoices: invoices.length,
      alreadySet,
      skippedNonCashOrQuotation,
      resolvedCount: updates.length,
      unresolvedCount: unresolved.length,
      updates,
      unresolved,
    };
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch {}
    throw err;
  } finally {
    client.release();
  }
}

async function runCli() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const confirm = args.includes("--confirm");
  const schemaArg = args.find((a) => a.startsWith("--schema="));
  const useTestDb = args.includes("--test-db");

  if (apply && !confirm) {
    console.error("REFUSING --apply without --confirm.");
    process.exit(1);
  }

  const dbUrl = useTestDb ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("Missing database connection string in .env.local.");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false }, max: 3 });
  try {
    let targetSchemas = [];
    if (schemaArg) {
      targetSchemas = [schemaArg.split("=")[1].trim()];
    } else {
      const regRes = await pool.query(
        `SELECT schema_name
           FROM public.tenant_database_registry
          WHERE connection_mode = 'schema_per_tenant'
            AND schema_name LIKE 'tenant\\_%' ESCAPE '\\'
          ORDER BY schema_name`
      );
      targetSchemas = regRes.rows.map((r) => r.schema_name);
    }

    console.log(`=== Mokhalasa Backfill: sales_invoices.treasury_account_id (${apply ? "APPLY MODE" : "DRY-RUN MODE"}) ===`);
    let totalUpdates = 0;
    let totalUnresolved = 0;

    for (const s of targetSchemas) {
      const res = await backfillSchemaSalesInvoiceTreasury(pool, s, { apply });
      totalUpdates += res.resolvedCount;
      totalUnresolved += res.unresolvedCount;
      console.log(`Schema: ${s} (hasTreasuryCol=${res.hasTreasuryCol})`);
      console.log(
        `  Total invoices=${res.totalSalesInvoices}, alreadySet=${res.alreadySet}, nonCash/skipped=${res.skippedNonCashOrQuotation}, ${apply ? "backfilled" : "wouldBackfill"}=${res.resolvedCount}, unresolved=${res.unresolvedCount}`
      );
      for (const u of res.updates) {
        console.log(`    - ${u.invoiceNumber} (total=${u.grandTotal}): -> ${u.treasuryCode} (${u.treasuryAccountId}) [${u.source}]`);
      }
      for (const x of res.unresolved) {
        console.log(`    ! UNRESOLVED ${x.invoiceNumber} (total=${x.grandTotal}): ${x.reason}`);
      }
    }
    console.log(`Summary (${apply ? "APPLIED" : "DRY-RUN"}): ${apply ? "backfilled" : "wouldBackfill"}=${totalUpdates}, unresolved=${totalUnresolved}`);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error("BACKFILL FAILED:", err);
    process.exit(1);
  });
}

module.exports = { backfillSchemaSalesInvoiceTreasury };
