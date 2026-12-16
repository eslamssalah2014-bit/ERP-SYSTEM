#!/usr/bin/env node
/**
 * Repair script for `stock_movements.total_cost` sign/value mismatches
 * (e.g. product quantity adjustments where negative qty stored +total_cost).
 *
 * Scans every active `schema_per_tenant` schema (and optionally a named `--schema=...`)
 * for rows where:
 *   SIGN(quantity) <> SIGN(total_cost)   (when quantity <> 0 AND unit_cost > 0)
 *   OR ABS(ROUND((quantity * unit_cost)::numeric, 2) - ROUND(total_cost::numeric, 2)) > 0.01
 *
 * Also prints SUM(stock_movements.total_cost) vs Inventory Valuation (`SUM(qty * cost_price)`)
 * before and after repair.
 *
 * Default mode: --dry-run (strictly read-only).
 * Apply mode:   node scripts/repair_stock_movement_total_cost.js --apply --confirm
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Pool } = require("pg");

const ROOT = path.resolve(__dirname, "..");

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

const r2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const quoteIdent = (id) => `"${String(id).replace(/"/g, '""')}"`;

async function repairStockMovementTotalCostForSchema(pool, schemaName, opts = {}) {
  const apply = Boolean(opts.apply);
  const safeSchema = quoteIdent(schemaName);
  const client = await pool.connect();

  try {
    await client.query(apply ? "BEGIN" : "BEGIN READ ONLY");

    const anomRes = await client.query(`
      SELECT sm.id, sm.organization_id, sm.product_id, p.sku, p.name_ar,
             sm.movement_type, sm.reference_number, sm.date,
             sm.quantity::numeric AS quantity,
             sm.unit_cost::numeric AS unit_cost,
             sm.total_cost::numeric AS total_cost,
             ROUND((sm.quantity * sm.unit_cost)::numeric, 2) AS expected_total_cost
        FROM ${safeSchema}.stock_movements sm
        LEFT JOIN ${safeSchema}.products p ON p.id = sm.product_id
       WHERE (
               sm.quantity <> 0
               AND sm.unit_cost <> 0
               AND SIGN(sm.quantity) <> SIGN(sm.total_cost)
             )
          OR ABS(ROUND((sm.quantity * sm.unit_cost)::numeric, 2) - ROUND(sm.total_cost::numeric, 2)) > 0.01
       ORDER BY sm.date ASC, sm.created_at ASC, sm.id ASC
    `);

    const sumBeforeRes = await client.query(`
      SELECT ROUND(COALESCE(SUM(total_cost), 0)::numeric, 2) AS mov_total_cost
        FROM ${safeSchema}.stock_movements
    `);
    const valRes = await client.query(`
      SELECT ROUND(COALESCE(SUM(pws.quantity * p.cost_price), 0)::numeric, 2) AS inv_val
        FROM ${safeSchema}.product_warehouse_stock pws
        JOIN ${safeSchema}.products p ON p.id = pws.product_id
    `);

    const beforeMovSum = Number(sumBeforeRes.rows[0]?.mov_total_cost || 0);
    const invVal = Number(valRes.rows[0]?.inv_val || 0);
    const anomalies = (anomRes.rows || []).map((r) => ({
      id: r.id,
      organizationId: r.organization_id,
      sku: r.sku || "",
      nameAr: r.name_ar || "",
      movementType: r.movement_type,
      referenceNumber: r.reference_number,
      date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date || "").slice(0, 10),
      quantity: Number(r.quantity),
      unitCost: Number(r.unit_cost),
      oldTotalCost: Number(r.total_cost),
      expectedTotalCost: Number(r.expected_total_cost),
    }));

    let afterMovSum = beforeMovSum;
    if (apply && anomalies.length > 0) {
      for (const a of anomalies) {
        await client.query(
          `UPDATE ${safeSchema}.stock_movements SET total_cost = $1 WHERE id = $2`,
          [a.expectedTotalCost, a.id]
        );
        await client.query(
          `INSERT INTO ${safeSchema}.audit_logs (id, organization_id, user_name, action, entity_type, entity_id, details)
           VALUES ($1, $2, 'System Repair', 'repair', 'stock_movement', $3, $4)`,
          [
            crypto.randomUUID(),
            a.organizationId,
            a.id,
            `إصلاح إشارة/قيمة total_cost لحركة المخزون ${a.referenceNumber} (${a.sku}): qty=${a.quantity}, unitCost=${a.unitCost}, total_cost: ${a.oldTotalCost} -> ${a.expectedTotalCost}`,
          ]
        );
      }
      const sumAfterRes = await client.query(`
        SELECT ROUND(COALESCE(SUM(total_cost), 0)::numeric, 2) AS mov_total_cost
          FROM ${safeSchema}.stock_movements
      `);
      afterMovSum = Number(sumAfterRes.rows[0]?.mov_total_cost || 0);
    } else if (!apply) {
      const delta = anomalies.reduce((s, a) => s + (a.expectedTotalCost - a.oldTotalCost), 0);
      afterMovSum = r2(beforeMovSum + delta);
    }

    await client.query("COMMIT");
    return {
      schemaName,
      anomalies,
      beforeMovSum,
      afterMovSum,
      inventoryValuation: invVal,
      diffAfter: r2(afterMovSum - invVal),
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
      const regRes = await pool.query(`
        SELECT schema_name
          FROM public.tenant_database_registry
         WHERE connection_mode = 'schema_per_tenant'
           AND schema_name LIKE 'tenant\\_%' ESCAPE '\\'
         ORDER BY schema_name
      `);
      targetSchemas = regRes.rows.map((r) => r.schema_name);
    }

    console.log(`=== Mokhalasa Repair: stock_movements.total_cost (${apply ? "APPLY MODE" : "DRY-RUN MODE"}) ===`);
    let totalRepaired = 0;

    for (const s of targetSchemas) {
      const res = await repairStockMovementTotalCostForSchema(pool, s, { apply });
      totalRepaired += res.anomalies.length;
      console.log(`Schema: ${s}`);
      console.log(`  Anomalies (${res.anomalies.length}):`);
      for (const a of res.anomalies) {
        console.log(
          `    - ${a.referenceNumber} [${a.sku}] (${a.date}, ${a.movementType}): qty=${a.quantity}, unitCost=${a.unitCost}, total_cost: ${a.oldTotalCost} -> ${a.expectedTotalCost}`
        );
      }
      console.log(
        `  sum(stock_movements.total_cost): before=${res.beforeMovSum}, after=${res.afterMovSum} | inventory_valuation=${res.inventoryValuation} | diff=${res.diffAfter}`
      );
    }
    console.log(`Summary (${apply ? "APPLIED" : "DRY-RUN"}): anomalies=${totalRepaired}`);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error("REPAIR FAILED:", err);
    process.exit(1);
  });
}

module.exports = { repairStockMovementTotalCostForSchema };
