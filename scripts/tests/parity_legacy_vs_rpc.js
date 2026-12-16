/**
 * Parity Harness & 00013 Trigger Verification:
 *   Legacy Posting Engine (on real Postgres 00013 schema)
 *   vs
 *   Atomic PostgreSQL (00013) RPC Engine (on real Postgres 00013 schema)
 *
 * Covers:
 *   1) Canonical 10-step scenario across BOTH engines on real Postgres 00013 schemas:
 *      - opening stock: SKU-A 50x100, SKU-B 100x20
 *      - customer opening 1,000; supplier opening 2,000
 *      - purchase A 10x100 +14%
 *      - sales A 5x150 +14% credit
 *      - POS cash B 2x30 +14% (grandTotal 68.40, VAT 8.40, open POS shift)
 *      - payment 50 allocated to PINV-2026-0001
 *      - receipt 300 allocated to INV-2026-0001
 *      - sales return A 1 (+14%); purchase return A 2 (+14%)
 *      - adjustments: B -3, A +2
 *      - delete/void of receipt RCP-2026-0001 and purchase return PRET-2026-0001
 *      Asserts Diff count === 0 across: journalLines (incl. POS VAT 8.40), stockBalances,
 *      Kardex movements & running balance per movement, invoices, customer & supplier statements,
 *      treasuries, Trial Balance, Balance Sheet, and Income Statement (rev 860, cogs 440,
 *      grossProfit 420, inventoryLoss 60, netProfit 360 — zero nulls).
 *   2) _trg_stock_nonneg_guard + allow_negative_stock ON vs OFF (on 00013 schema).
 *   3) Legacy non-RPC flows against 00013 schema + triggers:
 *      - manual journal entry create / update / delete (single-transaction atomic JE helper)
 *      - checks create / update / collect / delete
 *      - fixed asset create / depreciation setting / depreciation JE
 *      - period closing + closing JE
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
  console.error("REFUSED TO START: TEST_DATABASE_URL must be set (parity harness must never run against production DATABASE_URL).");
  process.exit(1);
}
if (prodDbUrl && testDbUrl === prodDbUrl) {
  console.error("REFUSED TO START: TEST_DATABASE_URL must NOT equal production DATABASE_URL.");
  process.exit(1);
}
process.env.DATABASE_URL = testDbUrl;

// Never touch the live central Supabase control plane during harness runs.
delete process.env.CENTRAL_SUPABASE_URL;
delete process.env.CENTRAL_SUPABASE_SERVICE_ROLE_KEY;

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
const { CentralControlPlane } = require("../../src/lib/saas/control-plane.ts");
const { TenantConnectionManager } = require("../../src/lib/saas/tenant-connection-manager.ts");
const {
  computeTrialBalance,
  computeBalanceSheet,
  computeIncomeStatement,
} = require("../../src/lib/accounting-engine.ts");
const { computeAllBalancesFromLedger } = require("../../src/lib/server/ledger-balances.ts");
const { executeAtomicRpcAction } = require("../../src/lib/server/rpc-posting.ts");
const {
  resolveSequentialDocumentNumberAtomic,
  releaseSequentialDocumentNumberAtomic,
} = require("../../src/lib/server/atomic-sequences.ts");
const signupRoute = require("../../src/app/api/saas/signup/route.ts");
const erpRoute = require("../../src/app/api/erp/data/route.ts");

function makeReq(url, method = "POST", headers = {}, body = null) {
  return new Request(url, {
    method,
    headers: new Headers({ "Content-Type": "application/json", ...headers }),
    body: body ? JSON.stringify(body) : undefined,
  });
}

function rnd2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function quoteIdent(ident) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(String(ident || ""))) {
    throw new Error(`Unsafe SQL identifier: ${ident}`);
  }
  return `"${ident}"`;
}

function normalizePgResultRows(res) {
  const fields = res.fields || [];
  return (res.rows || []).map((row) => {
    const out = {};
    for (const f of fields) {
      const k = f.name;
      const v = row[k];
      if (v === null || v === undefined) {
        out[k] = v;
      } else if (f.dataTypeID === 1082 && v instanceof Date) {
        // Postgres DATE comes back as local-midnight JS Date; preserve exact calendar date
        const y = v.getFullYear();
        const m = String(v.getMonth() + 1).padStart(2, "0");
        const d = String(v.getDate()).padStart(2, "0");
        out[k] = `${y}-${m}-${d}`;
      } else if (v instanceof Date) {
        out[k] = v.toISOString();
      } else if (f.dataTypeID === 1700 || f.dataTypeID === 20 || f.dataTypeID === 21 || f.dataTypeID === 23) {
        out[k] = Number(v);
      } else {
        out[k] = v;
      }
    }
    return out;
  });
}

/**
 * Lightweight PostgREST-compatible adapter backed directly by real PostgreSQL (`pg` Pool)
 * pinned to `schemaName` so legacy `route.ts` executes every query, trigger, CHECK constraint,
 * and atomic JE transaction against a real Postgres 00013 tenant schema.
 */
function createPgSupabaseClient(pool, schemaName) {
  const safeSchema = quoteIdent(schemaName);

  function buildWhere(filters, params) {
    if (!filters || filters.length === 0) return "";
    const parts = filters.map((f) => {
      if (f.kind === "or") {
        const sub = f.clauses.map((c) => {
          const col = quoteIdent(c.col);
          if (c.op === "is" && c.val === "null") return `${col} IS NULL`;
          params.push(c.op === "ilike" || c.op === "like" ? c.val.replace(/\*/g, "%") : c.val);
          const sqlOp = c.op === "ilike" ? "::text ILIKE" : c.op === "like" ? "::text LIKE" : c.op === "neq" ? " <>" : c.op === "gte" ? " >=" : c.op === "lte" ? " <=" : c.op === "gt" ? " >" : c.op === "lt" ? " <" : " =";
          return `${col}${sqlOp} $${params.length}`;
        });
        return `(${sub.join(" OR ")})`;
      }
      const col = quoteIdent(f.col);
      if (f.op === "eq") {
        if (f.val === null) return `${col} IS NULL`;
        params.push(f.val);
        return `${col} = $${params.length}`;
      }
      if (f.op === "neq") {
        if (f.val === null) return `${col} IS NOT NULL`;
        params.push(f.val);
        return `${col} <> $${params.length}`;
      }
      if (f.op === "in") {
        if (!Array.isArray(f.val) || f.val.length === 0) return "FALSE";
        params.push(f.val);
        return `${col} = ANY($${params.length})`;
      }
      if (f.op === "gte") {
        params.push(f.val);
        return `${col} >= $${params.length}`;
      }
      if (f.op === "lte") {
        params.push(f.val);
        return `${col} <= $${params.length}`;
      }
      if (f.op === "gt") {
        params.push(f.val);
        return `${col} > $${params.length}`;
      }
      if (f.op === "lt") {
        params.push(f.val);
        return `${col} < $${params.length}`;
      }
      if (f.op === "ilike") {
        params.push(f.val);
        return `${col}::text ILIKE $${params.length}`;
      }
      throw new Error(`Unsupported operator: ${f.op}`);
    });
    return "WHERE " + parts.join(" AND ");
  }

  class PgQueryBuilder {
    constructor(table) {
      this.table = quoteIdent(table);
      this.op = "select";
      this.selectOpts = {};
      this.payload = null;
      this.upsertOpts = {};
      this.filters = [];
      this.orders = [];
      this.limitVal = null;
      this.offsetVal = null;
      this.expectSingle = false;
      this.expectMaybeSingle = false;
      this.wantReturn = false;
    }
    select(_cols = "*", opts = {}) {
      if (this.op === "select") this.selectOpts = opts || {};
      this.wantReturn = true;
      return this;
    }
    insert(rows) {
      this.op = "insert";
      this.payload = Array.isArray(rows) ? rows : [rows];
      return this;
    }
    update(obj) {
      this.op = "update";
      this.payload = obj;
      return this;
    }
    upsert(rows, opts = {}) {
      this.op = "upsert";
      this.payload = Array.isArray(rows) ? rows : [rows];
      this.upsertOpts = opts || {};
      return this;
    }
    delete() {
      this.op = "delete";
      return this;
    }
    eq(col, val) { this.filters.push({ kind: "cmp", op: "eq", col, val }); return this; }
    neq(col, val) { this.filters.push({ kind: "cmp", op: "neq", col, val }); return this; }
    in(col, val) { this.filters.push({ kind: "cmp", op: "in", col, val }); return this; }
    gte(col, val) { this.filters.push({ kind: "cmp", op: "gte", col, val }); return this; }
    lte(col, val) { this.filters.push({ kind: "cmp", op: "lte", col, val }); return this; }
    gt(col, val) { this.filters.push({ kind: "cmp", op: "gt", col, val }); return this; }
    lt(col, val) { this.filters.push({ kind: "cmp", op: "lt", col, val }); return this; }
    ilike(col, val) { this.filters.push({ kind: "cmp", op: "ilike", col, val }); return this; }
    or(expr) {
      const clauses = String(expr || "")
        .split(",")
        .map((seg) => seg.trim())
        .filter(Boolean)
        .map((seg) => {
          const m = /^([^.]+)\.(eq|neq|ilike|like|gte|lte|gt|lt|is)\.(.*)$/.exec(seg);
          if (!m) throw new Error(`Unsupported or() segment: ${seg}`);
          return { col: m[1], op: m[2], val: m[3] };
        });
      this.filters.push({ kind: "or", clauses });
      return this;
    }
    order(col, opts = {}) {
      this.orders.push({ col: quoteIdent(col), asc: opts?.ascending !== false });
      return this;
    }
    limit(n) { this.limitVal = Number(n); return this; }
    range(from, to) {
      this.offsetVal = Number(from) || 0;
      this.limitVal = Math.max(1, (Number(to) || 0) - this.offsetVal + 1);
      return this;
    }
    single() { this.expectSingle = true; this.wantReturn = true; return this; }
    maybeSingle() { this.expectMaybeSingle = true; this.wantReturn = true; return this; }

    async _exec() {
      const isTransientSock = (e) =>
        ["ECONNRESET", "EPIPE", "ETIMEDOUT", "ECONNREFUSED"].includes(String(e?.code || "")) ||
        /ECONNRESET|Connection terminated|query read timeout/i.test(String(e?.message || ""));
      for (let attempt = 1; attempt <= 2; attempt++) {
        const client = await pool.connect();
        let sockFailed = false;
        try {
          await client.query(`SET search_path = ${safeSchema}, extensions, public`);
        const params = [];

        if (this.op === "select") {
          const whereSql = buildWhere(this.filters, params);
          if (this.selectOpts?.head && this.selectOpts?.count === "exact") {
            const cRes = await client.query(`SELECT COUNT(*)::int AS c FROM ${safeSchema}.${this.table} ${whereSql}`, params);
            return { data: null, count: cRes.rows[0]?.c || 0, error: null };
          }
          const orderSql = this.orders.length > 0 ? "ORDER BY " + this.orders.map((o) => `${o.col} ${o.asc ? "ASC" : "DESC"}`).join(", ") : "";
          const limitSql = this.limitVal !== null ? `LIMIT ${this.limitVal}` : "";
          const offsetSql = this.offsetVal !== null ? `OFFSET ${this.offsetVal}` : "";
          const res = await client.query(`SELECT * FROM ${safeSchema}.${this.table} ${whereSql} ${orderSql} ${limitSql} ${offsetSql}`, params);
          const rows = normalizePgResultRows(res);
          const count = this.selectOpts?.count === "exact" ? rows.length : null;
          if (this.expectSingle) {
            if (rows.length !== 1) return { data: null, error: { code: "PGRST116", message: `Expected 1 row, got ${rows.length}` } };
            return { data: rows[0], count, error: null };
          }
          if (this.expectMaybeSingle) {
            return { data: rows[0] || null, count, error: null };
          }
          return { data: rows, count, error: null };
        }

        if (this.op === "insert" || this.op === "upsert") {
          const rows = this.payload || [];
          if (rows.length === 0) return { data: this.expectSingle || this.expectMaybeSingle ? null : [], error: null };
          const allColsSet = new Set();
          for (const r of rows) {
            for (const [k, v] of Object.entries(r)) {
              if (v !== undefined) allColsSet.add(k);
            }
          }
          const cols = Array.from(allColsSet);
          const quotedCols = cols.map(quoteIdent);
          const valuesSql = rows.map((r) => {
            const ph = cols.map((c) => {
              const v = r[c];
              if (v === undefined) return "DEFAULT";
              params.push(v);
              return `$${params.length}`;
            });
            return `(${ph.join(", ")})`;
          }).join(", ");

          let conflictSql = "";
          if (this.op === "upsert") {
            const targetCols = String(this.upsertOpts?.onConflict || "id")
              .split(",")
              .map((s) => quoteIdent(s.trim()));
            const updateCols = cols.filter((c) => !targetCols.includes(quoteIdent(c)));
            if (updateCols.length > 0) {
              conflictSql = `ON CONFLICT (${targetCols.join(", ")}) DO UPDATE SET ${updateCols.map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`).join(", ")}`;
            } else {
              conflictSql = `ON CONFLICT (${targetCols.join(", ")}) DO NOTHING`;
            }
          }

          const sql = `INSERT INTO ${safeSchema}.${this.table} (${quotedCols.join(", ")}) VALUES ${valuesSql} ${conflictSql} RETURNING *`;
          const res = await client.query(sql, params);
          const outRows = normalizePgResultRows(res);
          if (this.expectSingle) return { data: outRows[0] || null, error: null };
          if (this.expectMaybeSingle) return { data: outRows[0] || null, error: null };
          return { data: outRows, error: null };
        }

        if (this.op === "update") {
          const entries = Object.entries(this.payload || {}).filter(([, v]) => v !== undefined);
          if (entries.length === 0) return { data: null, error: null };
          const setSql = entries.map(([k, v]) => {
            params.push(v);
            return `${quoteIdent(k)} = $${params.length}`;
          }).join(", ");
          const whereSql = buildWhere(this.filters, params);
          const res = await client.query(`UPDATE ${safeSchema}.${this.table} SET ${setSql} ${whereSql} RETURNING *`, params);
          const outRows = normalizePgResultRows(res);
          if (this.expectSingle) return { data: outRows[0] || null, error: null };
          if (this.expectMaybeSingle) return { data: outRows[0] || null, error: null };
          return { data: outRows, error: null };
        }

        if (this.op === "delete") {
          const whereSql = buildWhere(this.filters, params);
          const res = await client.query(`DELETE FROM ${safeSchema}.${this.table} ${whereSql} RETURNING *`, params);
          const outRows = normalizePgResultRows(res);
          return { data: outRows, error: null };
        }
        return { data: null, error: null };
      } catch (err) {
        if (isTransientSock(err)) {
          sockFailed = true;
          if (attempt === 1 && this.op === "select") continue;
        }
        return {
          data: null,
          error: {
            message: err?.message || String(err),
            code: err?.code,
            details: err?.detail,
            hint: err?.hint,
          },
        };
      } finally {
        client.release(sockFailed);
      }
      }
    }

    then(resolve, reject) {
      return this._exec().then(resolve, reject);
    }
  }

  return {
    __connectionMode: "schema_per_tenant",
    __schemaName: schemaName,
    from(table) {
      return new PgQueryBuilder(table);
    },
  };
}

async function seedSchemaFromBaseline(client, schemaName, legacyErpData, companyUser, postingEngine) {
  const org = legacyErpData.organization;
  const branch = legacyErpData.branches[0];
  const wh = legacyErpData.warehouses[0];
  const cat = legacyErpData.categories[0];
  const unit = legacyErpData.units[0];
  const custPos = legacyErpData.customers.find((c) => c.code === "CUST-POS");

  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", extensions, public`);
  const ddlSql = fs.readFileSync(
    path.join(ROOT, "supabase", "migrations", "tenant_schema_ddl_only.sql"),
    "utf8"
  );
  await client.query(ddlSql);

  await client.query(
    `INSERT INTO organizations (id, name_ar, name_en, tax_number, country, currency, default_vat_rate, allow_negative_stock, allow_negative_treasury, posting_engine, fiscal_year_start)
     VALUES ($1, $2, $3, $4, $5, $6, $7, false, false, $8, '01-01')`,
    [org.id, org.nameAr, org.nameEn, org.taxNumber || "300000000000003", org.country || "EG", org.currency || "EGP", org.defaultVatRate ?? 14, postingEngine]
  );

  await client.query(
    `INSERT INTO branches (id, organization_id, code, name_ar, name_en, city, is_headquarters)
     VALUES ($1, $2, $3, $4, $5, $6, true)`,
    [branch.id, org.id, branch.code, branch.nameAr, branch.nameEn, branch.city || "القاهرة"]
  );

  if (companyUser) {
    await client.query(
      `INSERT INTO users (id, organization_id, branch_id, email, name, role, is_active)
       VALUES ($1, $2, $3, $4, $5, 'tenant_admin', true) ON CONFLICT (id) DO NOTHING`,
      [companyUser.id, org.id, branch.id, companyUser.email, companyUser.fullName]
    );
  }

  await client.query(
    `INSERT INTO warehouses (id, organization_id, branch_id, code, name_ar, name_en, is_default)
     VALUES ($1, $2, $3, $4, $5, $6, true)`,
    [wh.id, org.id, branch.id, wh.code, wh.nameAr, wh.nameEn]
  );

  await client.query(
    `INSERT INTO product_categories (id, organization_id, code, name_ar, name_en)
     VALUES ($1, $2, $3, $4, $5)`,
    [cat.id, org.id, cat.code, cat.nameAr, cat.nameEn]
  );

  await client.query(
    `INSERT INTO product_units (id, organization_id, code, name_ar, name_en, symbol)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [unit.id, org.id, unit.code, unit.nameAr, unit.nameEn, unit.symbol || "قطعة"]
  );

  const accounts = [...legacyErpData.accounts].sort((a, b) => (a.level || 1) - (b.level || 1));
  for (const a of accounts) {
    await client.query(
      `INSERT INTO accounts (id, organization_id, code, name_ar, name_en, type, parent_id, level, is_active, balance)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, 0)`,
      [a.id, org.id, a.code, a.nameAr, a.nameEn || a.nameAr, a.type, a.parentId || null, a.level || 1]
    );
  }

  for (let i = 0; i < legacyErpData.treasuryAccounts.length; i++) {
    const t = legacyErpData.treasuryAccounts[i];
    const tCode = t.code || t.accountNumber || (t.type === "bank" || t.type === "bank_account" ? `BANK-${i + 1}` : `SAFE-${i + 1}`);
    await client.query(
      `INSERT INTO treasury_accounts (id, organization_id, branch_id, code, name_ar, name_en, type, currency, balance, gl_account_id, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9, $10)`,
      [t.id, org.id, t.branchId || branch.id, tCode, t.nameAr, t.nameEn || t.nameAr, t.type, t.currency || "EGP", t.glAccountId, Boolean(t.isDefault)]
    );
  }

  if (custPos) {
    await client.query(
      `INSERT INTO customers (id, organization_id, code, name_ar, name_en, mobile, city, tax_number, credit_limit, payment_terms_days, opening_balance, current_balance, status)
       VALUES ($1, $2, $3, $4, $5, NULL, $6, NULL, 0, 0, 0, 0, 'active')`,
      [custPos.id, org.id, custPos.code, custPos.nameAr, custPos.nameEn, custPos.city || ""]
    );
  }
}

function buildPartnerStatementSnapshot(kind, { parties, invoices, returnsList, vouchers }) {
  return parties
    .filter((p) => p.code !== "CUST-POS")
    .map((p) => {
      const opening = rnd2(p.openingBalance);
      const txs = [];
      if (opening !== 0) {
        txs.push({
          date: "2026-01-01",
          createdAt: "1970-01-01T00:00:00.000Z",
          type: "opening_balance",
          ref: "OPENING",
          debit: kind === "customer" ? (opening > 0 ? opening : 0) : (opening < 0 ? Math.abs(opening) : 0),
          credit: kind === "customer" ? (opening < 0 ? Math.abs(opening) : 0) : (opening > 0 ? opening : 0),
        });
      }
      if (kind === "customer") {
        invoices.filter((i) => i.customerId === p.id && i.invoiceType !== "quotation").forEach((i) => {
          const arPortion = i.paymentSplits && i.paymentSplits.length > 0
            ? i.paymentSplits.filter((s) => s.method === "credit").reduce((s, x) => s + Number(x.amount || 0), 0)
            : i.paymentMethod === "cash" || i.paymentMethod === "card" ? 0
            : Number(i.grandTotal) || 0;
          if (arPortion > 0) {
            txs.push({ date: i.date, createdAt: i.createdAt || "", type: "invoice", ref: i.invoiceNumber, debit: rnd2(arPortion), credit: 0 });
          }
        });
        returnsList.filter((r) => r.customerId === p.id).forEach((r) => {
          txs.push({ date: r.date, createdAt: r.createdAt || "", type: "return", ref: r.returnNumber, debit: 0, credit: rnd2(r.grandTotal) });
        });
        vouchers.filter((v) => v.customerId === p.id).forEach((v) => {
          txs.push({ date: v.date, createdAt: v.createdAt || "", type: "receipt", ref: v.receiptNumber, debit: 0, credit: rnd2(v.amount) });
        });
      } else {
        invoices.filter((i) => i.supplierId === p.id && i.invoiceType !== "purchase_order").forEach((i) => {
          txs.push({ date: i.date, createdAt: i.createdAt || "", type: "invoice", ref: i.invoiceNumber, debit: 0, credit: rnd2(i.grandTotal) });
        });
        returnsList.filter((r) => r.supplierId === p.id).forEach((r) => {
          txs.push({ date: r.date, createdAt: r.createdAt || "", type: "return", ref: r.returnNumber, debit: rnd2(r.grandTotal), credit: 0 });
        });
        vouchers.filter((v) => v.supplierId === p.id).forEach((v) => {
          txs.push({ date: v.date, createdAt: v.createdAt || "", type: "payment", ref: v.paymentNumber, debit: rnd2(v.amount), credit: 0 });
        });
      }
      txs.sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")) || a.ref.localeCompare(b.ref));
      let running = 0;
      const rows = txs.map(({ createdAt: _ca, ...t }) => {
        running = rnd2(running + (kind === "customer" ? (t.debit - t.credit) : (t.credit - t.debit)));
        return { ...t, runningBalance: running };
      });
      return {
        code: p.code,
        openingBalance: opening,
        totalDebit: rnd2(rows.reduce((s, r) => s + r.debit, 0)),
        totalCredit: rnd2(rows.reduce((s, r) => s + r.credit, 0)),
        closingBalance: running,
        transactions: rows,
      };
    });
}

async function fetchSchemaSnapshot(client, schemaName, orgId) {
  await client.query(`SET search_path TO "${schemaName}", pg_temp`);

  const q = async (sql, params = []) => (await client.query(sql, params)).rows;
  const orgs = await q(`SELECT * FROM organizations WHERE id = $1`, [orgId]);
  const accounts = await q(`SELECT * FROM accounts WHERE organization_id = $1 ORDER BY code`, [orgId]);
  const treasuries = await q(`SELECT * FROM treasury_accounts WHERE organization_id = $1 ORDER BY code`, [orgId]);
  const customers = await q(`SELECT * FROM customers WHERE organization_id = $1 ORDER BY code`, [orgId]);
  const suppliers = await q(`SELECT * FROM suppliers WHERE organization_id = $1 ORDER BY code`, [orgId]);
  const products = await q(`SELECT * FROM products WHERE organization_id = $1 ORDER BY sku`, [orgId]);
  const pws = await q(`SELECT pws.*, p.sku FROM product_warehouse_stock pws JOIN products p ON p.id = pws.product_id ORDER BY p.sku`);
  const movements = await q(
    `SELECT sm.*, to_char(sm.date, 'YYYY-MM-DD') AS date_str, p.sku
       FROM stock_movements sm LEFT JOIN products p ON p.id = sm.product_id
      WHERE sm.organization_id = $1
      ORDER BY p.sku, sm.date ASC, sm.created_at ASC, sm.id ASC`,
    [orgId]
  );
  const jes = await q(`SELECT *, to_char(date, 'YYYY-MM-DD') AS date_str FROM journal_entries WHERE organization_id = $1 ORDER BY date, entry_number`, [orgId]);
  const jlines = await q(`SELECT jl.* FROM journal_lines jl JOIN journal_entries je ON je.id = jl.journal_entry_id WHERE je.organization_id = $1`, [orgId]);
  const salesInvs = await q(`SELECT *, to_char(date, 'YYYY-MM-DD') AS date_str FROM sales_invoices WHERE organization_id = $1 ORDER BY invoice_number`, [orgId]);
  const purchInvs = await q(`SELECT *, to_char(date, 'YYYY-MM-DD') AS date_str FROM purchase_invoices WHERE organization_id = $1 ORDER BY invoice_number`, [orgId]);
  const salesRets = await q(`SELECT *, to_char(date, 'YYYY-MM-DD') AS date_str FROM sales_returns WHERE organization_id = $1 ORDER BY return_number`, [orgId]);
  const purchRets = await q(`SELECT *, to_char(date, 'YYYY-MM-DD') AS date_str FROM purchase_returns WHERE organization_id = $1 ORDER BY return_number`, [orgId]);
  const receipts = await q(`SELECT *, to_char(date, 'YYYY-MM-DD') AS date_str FROM cash_receipts WHERE organization_id = $1 ORDER BY receipt_number`, [orgId]);
  const payments = await q(`SELECT *, to_char(date, 'YYYY-MM-DD') AS date_str FROM cash_payments WHERE organization_id = $1 ORDER BY payment_number`, [orgId]);
  const allocs = await q(`SELECT * FROM voucher_allocations WHERE organization_id = $1`, [orgId]);
  const adjs = await q(`SELECT * FROM stock_adjustments WHERE organization_id = $1 ORDER BY adjustment_number`, [orgId]);
  const shifts = await q(`SELECT * FROM pos_shifts WHERE organization_id = $1 ORDER BY opened_at`, [orgId]);

  const linesByJe = {};
  for (const l of jlines) {
    if (!linesByJe[l.journal_entry_id]) linesByJe[l.journal_entry_id] = [];
    linesByJe[l.journal_entry_id].push({
      id: l.id,
      accountId: l.account_id,
      accountCode: l.account_code,
      accountName: l.account_name,
      debit: Number(l.debit) || 0,
      credit: Number(l.credit) || 0,
      description: l.description || "",
    });
  }

  const mappedJEs = jes.map((j) => ({
    id: j.id,
    organizationId: j.organization_id,
    branchId: j.branch_id,
    entryNumber: j.entry_number,
    date: j.date_str || String(j.date).slice(0, 10),
    referenceType: j.reference_type,
    referenceId: j.reference_id,
    description: j.description,
    totalDebit: Number(j.total_debit) || 0,
    totalCredit: Number(j.total_credit) || 0,
    status: j.status,
    lines: linesByJe[j.id] || [],
  }));

  const mappedAccounts = accounts.map((a) => ({
    id: a.id,
    organizationId: a.organization_id,
    code: a.code,
    nameAr: a.name_ar,
    nameEn: a.name_en,
    type: a.type,
    parentId: a.parent_id,
    level: a.level,
    balance: Number(a.balance) || 0,
  }));

  const mappedProducts = products.map((p) => {
    const whStock = {};
    for (const s of pws.filter((x) => x.product_id === p.id)) {
      whStock[s.warehouse_id] = Number(s.quantity) || 0;
    }
    return {
      id: p.id,
      sku: p.sku,
      nameAr: p.name_ar,
      costPrice: Number(p.cost_price) || 0,
      sellingPrice: Number(p.selling_price) || 0,
      warehouseStock: whStock,
    };
  });

  const ledgerBalances = computeAllBalancesFromLedger({
    accounts,
    journalEntries: jes,
    journalLines: jlines,
    customers,
    suppliers,
    treasuryAccounts: treasuries,
    salesInvoices: salesInvs,
    salesReturns: salesRets,
    purchaseInvoices: purchInvs,
    purchaseReturns: purchRets,
    cashReceipts: receipts,
    cashPayments: payments,
    checks: [],
  });

  const mappedCustomers = customers.map((c) => ({
    id: c.id,
    code: c.code,
    nameAr: c.name_ar,
    openingBalance: rnd2(c.opening_balance),
    storedBalance: rnd2(c.current_balance),
    ledgerBalance: rnd2(ledgerBalances.customerBalances[c.id] ?? 0),
  }));
  const mappedSuppliers = suppliers.map((s) => ({
    id: s.id,
    code: s.code,
    nameAr: s.name_ar,
    openingBalance: rnd2(s.opening_balance),
    storedBalance: rnd2(s.current_balance),
    ledgerBalance: rnd2(ledgerBalances.supplierBalances[s.id] ?? 0),
  }));

  const mappedSalesInvs = salesInvs.map((i) => {
    const posPayMatch = /\[POSPAY:(\{.*?\})\]/.exec(i.notes || "");
    let paymentSplits = undefined;
    let paymentMethod = "credit";
    if (posPayMatch) {
      try {
        const parsed = JSON.parse(posPayMatch[1]);
        paymentMethod = parsed.paymentMethod || paymentMethod;
        paymentSplits = parsed.paymentSplits;
      } catch {}
    }
    return {
      id: i.id,
      date: i.date_str,
      createdAt: i.created_at instanceof Date ? i.created_at.toISOString() : String(i.created_at || ""),
      customerId: i.customer_id,
      invoiceType: (i.notes || "").includes("[TYPE:quotation]") ? "quotation" : "tax_invoice",
      invoiceNumber: i.invoice_number,
      paymentMethod,
      paymentSplits,
      grandTotal: rnd2(i.grand_total),
      paidAmount: rnd2(i.paid_amount),
      returnedAmount: rnd2(i.returned_amount),
      dueAmount: rnd2(i.due_amount),
      status: i.status,
      hasPosShift: Boolean(i.pos_shift_id),
    };
  });
  const mappedPurchInvs = purchInvs.map((i) => ({
    id: i.id,
    date: i.date_str,
    createdAt: i.created_at instanceof Date ? i.created_at.toISOString() : String(i.created_at || ""),
    supplierId: i.supplier_id,
    invoiceType: (i.notes || "").includes("[TYPE:purchase_order]") ? "purchase_order" : "purchase_invoice",
    invoiceNumber: i.invoice_number,
    grandTotal: rnd2(i.grand_total),
    paidAmount: rnd2(i.paid_amount),
    returnedAmount: rnd2(i.returned_amount),
    dueAmount: rnd2(i.due_amount),
    status: i.status,
  }));
  const mappedSalesRets = salesRets.map((r) => ({
    id: r.id, date: r.date_str, createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at || ""), customerId: r.customer_id, returnNumber: r.return_number, grandTotal: rnd2(r.grand_total),
  }));
  const mappedPurchRets = purchRets.map((r) => ({
    id: r.id, date: r.date_str, createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at || ""), supplierId: r.supplier_id, returnNumber: r.return_number, grandTotal: rnd2(r.grand_total),
  }));
  const mappedReceipts = receipts.map((r) => ({
    id: r.id, date: r.date_str, createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at || ""), customerId: r.customer_id, receiptNumber: r.receipt_number, amount: rnd2(r.amount),
  }));
  const mappedPayments = payments.map((p) => ({
    id: p.id, date: p.date_str, createdAt: p.created_at instanceof Date ? p.created_at.toISOString() : String(p.created_at || ""), supplierId: p.supplier_id, paymentNumber: p.payment_number, amount: rnd2(p.amount),
  }));

  const kardexMovements = [...movements].map((m) => ({
    sku: m.sku,
    date: m.date_str,
    movementType: m.movement_type,
    quantity: Number(m.quantity),
    unitCost: rnd2(m.unit_cost),
    totalCost: rnd2(m.total_cost),
    balanceQuantity: Number(m.balance_quantity),
  }));

  const kardexBySku = {};
  for (const m of kardexMovements) {
    if (!kardexBySku[m.sku]) kardexBySku[m.sku] = [];
    kardexBySku[m.sku].push({
      type: m.movementType,
      qty: m.quantity,
      balanceQty: m.balanceQuantity,
    });
  }

  const incomeStmt = computeIncomeStatement(mappedAccounts, mappedJEs, mappedProducts);
  const invLossRow = (incomeStmt.expenses || []).find((e) => e.code === "5203001");

  return {
    org: orgs[0],
    treasuries: [...treasuries]
      .sort((a, b) => String(a.name_ar || "").localeCompare(String(b.name_ar || "")))
      .map((t) => ({
        nameAr: t.name_ar,
        storedBalance: rnd2(t.balance),
        ledgerBalance: rnd2(ledgerBalances.treasuryBalances[t.id] ?? 0),
      })),
    customers: mappedCustomers.map(({ id: _id, ...rest }) => rest),
    suppliers: mappedSuppliers.map(({ id: _id, ...rest }) => rest),
    customerStatements: buildPartnerStatementSnapshot("customer", {
      parties: mappedCustomers,
      invoices: mappedSalesInvs,
      returnsList: mappedSalesRets,
      vouchers: mappedReceipts,
    }),
    supplierStatements: buildPartnerStatementSnapshot("supplier", {
      parties: mappedSuppliers,
      invoices: mappedPurchInvs,
      returnsList: mappedPurchRets,
      vouchers: mappedPayments,
    }),
    stockBalances: pws.map((s) => ({ sku: s.sku, qty: Number(s.quantity) || 0 })),
    stockMovements: [...kardexMovements].sort((a, b) =>
      String(a.sku || "").localeCompare(String(b.sku || "")) ||
      String(a.movementType || "").localeCompare(String(b.movementType || "")) ||
      Number(a.quantity) - Number(b.quantity) ||
      Number(a.balanceQuantity) - Number(b.balanceQuantity)
    ),
    kardexBySku,
    journalEntries: mappedJEs,
    salesInvoices: mappedSalesInvs.map((i) => ({
      invoiceNumber: i.invoiceNumber,
      grandTotal: i.grandTotal,
      paidAmount: i.paidAmount,
      returnedAmount: i.returnedAmount,
      dueAmount: i.dueAmount,
      status: i.status,
      hasPosShift: i.hasPosShift,
    })),
    purchaseInvoices: mappedPurchInvs.map((i) => ({
      invoiceNumber: i.invoiceNumber,
      grandTotal: i.grandTotal,
      paidAmount: i.paidAmount,
      returnedAmount: i.returnedAmount,
      dueAmount: i.dueAmount,
      status: i.status,
    })),
    salesReturns: mappedSalesRets.map((r) => ({ returnNumber: r.returnNumber, grandTotal: r.grandTotal })),
    purchaseReturns: mappedPurchRets.map((r) => ({ returnNumber: r.returnNumber, grandTotal: r.grandTotal })),
    cashReceipts: mappedReceipts.map((r) => ({ receiptNumber: r.receiptNumber, amount: r.amount })),
    cashPayments: mappedPayments.map((p) => ({ paymentNumber: p.paymentNumber, amount: p.amount })),
    adjustmentsCount: adjs.length,
    allocationsCount: allocs.length,
    shiftsCount: shifts.length,
    trialBalance: computeTrialBalance(mappedAccounts, mappedJEs),
    balanceSheet: computeBalanceSheet(mappedAccounts, mappedJEs),
    incomeStatement: {
      totalRevenue: rnd2(incomeStmt.totalRevenue),
      totalCOGS: rnd2(incomeStmt.totalCOGS),
      grossProfit: rnd2(incomeStmt.grossProfit),
      inventoryLoss: rnd2(invLossRow?.balance || 0),
      totalExpenses: rnd2(incomeStmt.totalExpenses),
      netProfit: rnd2(incomeStmt.netIncome),
    },
  };
}

function normalizeJournalSignatures(jes) {
  return [...jes]
    .map((je) => {
      const lines = [...(je.lines || [])]
        .map((l) => `${l.accountCode}:${rnd2(l.debit).toFixed(2)}:${rnd2(l.credit).toFixed(2)}`)
        .sort();
      return {
        date: String(je.date).slice(0, 10),
        referenceType: je.referenceType,
        totalDebit: rnd2(je.totalDebit),
        totalCredit: rnd2(je.totalCredit),
        lines,
      };
    })
    .sort((a, b) =>
      `${a.date}|${a.referenceType}|${a.lines.join(",")}`.localeCompare(
        `${b.date}|${b.referenceType}|${b.lines.join(",")}`
      )
    );
}

(async () => {
  await CentralControlPlane.ensureReady();
  const savedRegistry = JSON.stringify(CentralControlPlane.getState());
  const tsNow = Date.now();
  const slug = `parity-legacy-${tsNow}`;
  const legacySchema = `tenant_parity_legacy_${tsNow}`;
  const rpcSchema = `tenant_parity_rpc_${tsNow}`;
  const pgPool = getPgPool();
  const withPg = async (fn) => {
    const isSock = (e) =>
      ["ECONNRESET", "EPIPE", "ETIMEDOUT", "ECONNREFUSED"].includes(String(e?.code || "")) ||
      /ECONNRESET|Connection terminated|query read timeout/i.test(String(e?.message || ""));
    for (let attempt = 1; attempt <= 2; attempt++) {
      const c = await pgPool.connect();
      let failedSock = false;
      try {
        return await fn(c);
      } catch (e) {
        if (isSock(e)) {
          failedSock = true;
          if (attempt === 1) continue;
        }
        throw e;
      } finally {
        c.release(failedSock);
      }
    }
  };

  let legacyCompanyId = null;
  const origGetClientForCompany = TenantConnectionManager.getClientForCompany.bind(TenantConnectionManager);

  try {
    // 1. Signup throwaway company to obtain baseline seed & auth session
    const signupRes = await signupRoute.POST(
      makeReq("http://localhost:3000/api/saas/signup", "POST", {}, {
        companyName: "شركة تطابق الليجاسي",
        companySlug: slug,
        adminFullName: "مدير التطابق",
        adminEmail: `parity-${tsNow}@test.local`,
        adminPassword: "Parity@2026",
        planCode: "business",
        billingCycle: "monthly",
        startTrial: true,
        currency: "EGP",
      })
    );
    const signupJson = await signupRes.json();
    assert.strictEqual(signupRes.status, 200, `Signup failed: ${JSON.stringify(signupJson)}`);
    legacyCompanyId = signupJson.company.id;

    const tokMatch = /sanad_session_token=([^;]+)/.exec(signupRes.headers.get("set-cookie") || "");
    const headers = {
      "x-sanad-session-token": decodeURIComponent(tokMatch[1]),
      "x-sanad-company-id": legacyCompanyId,
    };

    const initGetRes = await erpRoute.GET(makeReq("http://localhost:3000/api/erp/data", "GET", headers));
    const initData = (await initGetRes.json()).data;

    const orgId = initData.organization.id;
    const branchId = initData.branches[0].id;
    const whId = initData.warehouses[0].id;
    const catId = initData.categories[0].id;
    const unitId = initData.units[0].id;
    const mainSafe = initData.treasuryAccounts.find((t) => t.type === "cash" || t.type === "cash_box");
    const custPos = initData.customers.find((c) => c.code === "CUST-POS");
    const user = CentralControlPlane.getState().users.find((u) => u.id === signupJson.user.id);

    // 2. Provision BOTH schemas in real Postgres with 00013..00016 DDL + all backstop triggers!
    await withPg((c) => seedSchemaFromBaseline(c, legacySchema, initData, user, "legacy"));
    await withPg((c) => seedSchemaFromBaseline(c, rpcSchema, initData, user, "rpc"));
    console.log("  Seeded legacy & rpc schemas, running steps A..J...");

    // Configure control-plane state locally for schema_per_tenant + route TenantConnectionManager
    // for legacyCompanyId straight to real Postgres legacySchema (with 00013 triggers active).
    const st = CentralControlPlane.getState();
    const regRow = (st.databaseRegistry || []).find((r) => r.companyId === legacyCompanyId);
    if (regRow) {
      regRow.connectionMode = "schema_per_tenant";
      regRow.schemaName = legacySchema;
      regRow.schemaVersion = "00016";
    }
    CentralControlPlane.saveState(st);

    const legacyPgSupabase = createPgSupabaseClient(pgPool, legacySchema);
    TenantConnectionManager.getClientForCompany = (cid) => {
      if (cid === legacyCompanyId) return legacyPgSupabase;
      return origGetClientForCompany(cid);
    };

    const today = new Date().toISOString().split("T")[0];
    const execLegacy = async (action, payload) => {
      const r = await erpRoute.POST(makeReq("http://localhost:3000/api/erp/data", "POST", headers, { action, payload }));
      const j = await r.json();
      assert.strictEqual(r.status, 200, `Legacy ${action} failed: ${JSON.stringify(j)}`);
      assert.strictEqual(j.success, true, `Legacy ${action} not success: ${JSON.stringify(j)}`);
      return j;
    };
    const execLegacyExpectErr = async (action, payload) => {
      const r = await erpRoute.POST(makeReq("http://localhost:3000/api/erp/data", "POST", headers, { action, payload }));
      const j = await r.json();
      return { status: r.status, body: j };
    };
    const execRpc = async (action, payload) => {
      return executeAtomicRpcAction(action, payload, {
        schemaName: rpcSchema,
        organizationId: orgId,
        actorUserId: user?.id || null,
        actorName: user?.fullName || "مدير التطابق",
        tenantSchemaVersion: "00016",
      });
    };

    async function runBoth(action, payloadFn) {
      const pL = typeof payloadFn === "function" ? payloadFn("legacy") : payloadFn;
      const pR = typeof payloadFn === "function" ? payloadFn("rpc") : payloadFn;
      const resL = await execLegacy(action, { ...pL, organizationId: orgId, branchId });
      const resR = await execRpc(action, { ...pR, organizationId: orgId, branchId });
      return { legacy: resL, rpc: resR };
    }

    console.log("Running canonical parity scenario across Legacy (Postgres 00013 schema) & RPC (Postgres 00013 schema)...");

    // Step A: Open POS shift
    await runBoth("open_pos_shift", {
      treasuryAccountId: mainSafe.id,
      openingBalance: 0,
      notes: "وردية اختبار التطابق",
      clientRequestId: crypto.randomUUID(),
    });

    // Step B: Opening stock -> Product A 50x100 (14%), Product B 100x20 (14%)
    const prodA = await runBoth("create_product", {
      sku: "SKU-A",
      nameAr: "صنف أ",
      nameEn: "Product A",
      categoryId: catId,
      unitId,
      costPrice: 100,
      sellingPrice: 150,
      taxRate: 14,
      minStockLevel: 5,
      warehouseStock: { [whId]: 50 },
      clientRequestId: crypto.randomUUID(),
    });
    const prodB = await runBoth("create_product", {
      sku: "SKU-B",
      nameAr: "صنف ب",
      nameEn: "Product B",
      categoryId: catId,
      unitId,
      costPrice: 20,
      sellingPrice: 30,
      taxRate: 14,
      minStockLevel: 5,
      warehouseStock: { [whId]: 100 },
      clientRequestId: crypto.randomUUID(),
    });

    // Step C: Customer opening 1,000; Supplier opening 2,000
    const cust1 = await runBoth("create_customer", {
      code: "CUST-0001",
      nameAr: "عميل التطابق",
      nameEn: "Parity Customer",
      mobile: "+201111111111",
      openingBalance: 1000,
      clientRequestId: crypto.randomUUID(),
    });
    const supp1 = await runBoth("create_supplier", {
      code: "SUPP-0001",
      nameAr: "مورد التطابق",
      nameEn: "Parity Supplier",
      mobile: "+201222222222",
      openingBalance: 2000,
      clientRequestId: crypto.randomUUID(),
    });

    // Step D: Purchase A 10x100 + 14%
    const pinv1 = await runBoth("create_purchase_invoice", (mode) => ({
      date: today,
      dueDate: today,
      supplierId: supp1[mode].data.id,
      supplierName: "مورد التطابق",
      warehouseId: whId,
      status: "unpaid",
      subtotal: 1000,
      discountTotal: 0,
      taxTotal: 140,
      grandTotal: 1140,
      paidAmount: 0,
      dueAmount: 1140,
      items: [
        {
          productId: prodA[mode].data.id,
          productName: "صنف أ",
          sku: "SKU-A",
          quantity: 10,
          unitCost: 100,
          taxRate: 14,
          taxAmount: 140,
          total: 1140,
          warehouseId: whId,
        },
      ],
      clientRequestId: crypto.randomUUID(),
    }));

    // Step E: Sales A 5x150 + 14% credit
    const inv1 = await runBoth("create_sales_invoice", (mode) => ({
      invoiceType: "tax_invoice",
      date: today,
      dueDate: today,
      customerId: cust1[mode].data.id,
      customerName: "عميل التطابق",
      warehouseId: whId,
      status: "unpaid",
      paymentMethod: "credit",
      subtotal: 750,
      discountTotal: 0,
      taxTotal: 105,
      grandTotal: 855,
      paidAmount: 0,
      dueAmount: 855,
      items: [
        {
          productId: prodA[mode].data.id,
          productName: "صنف أ",
          sku: "SKU-A",
          quantity: 5,
          unitPrice: 150,
          costPrice: 100,
          taxRate: 14,
          taxAmount: 105,
          total: 855,
          warehouseId: whId,
        },
      ],
      clientRequestId: crypto.randomUUID(),
    }));

    // Step F: POS cash B 2x30 + 14% VAT = 68.40 (VAT output 8.40)
    await runBoth("post_pos_sale", (mode) => ({
      isPos: true,
      date: today,
      dueDate: today,
      customerId: custPos.id,
      customerName: custPos.nameAr,
      warehouseId: whId,
      status: "paid",
      paymentMethod: "cash",
      treasuryAccountId: mainSafe.id,
      paymentSplits: [{ method: "cash", amount: 68.4, treasuryAccountId: mainSafe.id }],
      subtotal: 60,
      discountTotal: 0,
      taxTotal: 8.4,
      grandTotal: 68.4,
      paidAmount: 68.4,
      dueAmount: 0,
      items: [
        {
          productId: prodB[mode].data.id,
          productName: "صنف ب",
          sku: "SKU-B",
          quantity: 2,
          unitPrice: 30,
          costPrice: 20,
          taxRate: 14,
          taxAmount: 8.4,
          total: 68.4,
          warehouseId: whId,
        },
      ],
      clientRequestId: crypto.randomUUID(),
    }));

    // Step G: Payment 50 allocated to the purchase
    await runBoth("create_cash_payment", (mode) => ({
      date: today,
      treasuryAccountId: mainSafe.id,
      supplierId: supp1[mode].data.id,
      paidTo: "مورد التطابق",
      amount: 50,
      invoiceAllocations: [{ invoiceId: pinv1[mode].data.id, amount: 50 }],
      clientRequestId: crypto.randomUUID(),
    }));

    // Step H: Receipt 300 allocated to the sale
    const rcp1 = await runBoth("create_cash_receipt", (mode) => ({
      date: today,
      treasuryAccountId: mainSafe.id,
      customerId: cust1[mode].data.id,
      receivedFrom: "عميل التطابق",
      amount: 300,
      invoiceAllocations: [{ invoiceId: inv1[mode].data.id, amount: 300 }],
      clientRequestId: crypto.randomUUID(),
    }));

    // Step I: Sales return A 1; Purchase return A 2
    await runBoth("create_sales_return", (mode) => ({
      date: today,
      customerId: cust1[mode].data.id,
      originalInvoiceId: inv1[mode].data.id,
      warehouseId: whId,
      refundMethod: "credit",
      subtotal: 150,
      taxTotal: 21,
      grandTotal: 171,
      items: [
        {
          productId: prodA[mode].data.id,
          productName: "صنف أ",
          sku: "SKU-A",
          quantity: 1,
          unitPrice: 150,
          costPrice: 100,
          taxRate: 14,
          taxAmount: 21,
          total: 171,
          warehouseId: whId,
        },
      ],
      clientRequestId: crypto.randomUUID(),
    }));

    const pret1 = await runBoth("create_purchase_return", (mode) => ({
      date: today,
      supplierId: supp1[mode].data.id,
      originalInvoiceId: pinv1[mode].data.id,
      warehouseId: whId,
      refundMethod: "credit",
      subtotal: 200,
      taxTotal: 28,
      grandTotal: 228,
      items: [
        {
          productId: prodA[mode].data.id,
          productName: "صنف أ",
          sku: "SKU-A",
          quantity: 2,
          unitCost: 100,
          taxRate: 14,
          taxAmount: 28,
          total: 228,
          warehouseId: whId,
        },
      ],
      clientRequestId: crypto.randomUUID(),
    }));

    // Step J: Stock adjustments -> B -3 (98 -> 95), A +2 (54 -> 56)
    await runBoth("create_stock_adjustment", (mode) => ({
      date: today,
      warehouseId: whId,
      reason: "عجز جرد فعلي B",
      items: [{ productId: prodB[mode].data.id, productName: "صنف ب", sku: "SKU-B", countedQuantity: 95 }],
      clientRequestId: crypto.randomUUID(),
    }));
    await runBoth("create_stock_adjustment", (mode) => ({
      date: today,
      warehouseId: whId,
      reason: "زيادة جرد فعلي A",
      items: [{ productId: prodA[mode].data.id, productName: "صنف أ", sku: "SKU-A", countedQuantity: 56 }],
      clientRequestId: crypto.randomUUID(),
    }));

    // Step K: Delete/void one receipt (rcp1) and one return (pret1)
    await runBoth("delete_cash_receipt", (mode) => ({ id: rcp1[mode].data.id }));
    await runBoth("delete_purchase_return", (mode) => ({ id: pret1[mode].data.id }));

    // Step L (8b): Deleting an invoice with linked voucher_allocations or returns MUST be blocked in BOTH engines
    const blockMsg = "لا يمكن حذف الفاتورة لوجود سندات أو مرتجعات مرتبطة بها — احذفها أولاً";
    const legDelSalesBlocked = await execLegacyExpectErr("delete_sales_invoice", { id: inv1.legacy.data.id });
    assert.strictEqual(legDelSalesBlocked.status, 400, `Legacy delete_sales_invoice with return must be 400: ${JSON.stringify(legDelSalesBlocked)}`);
    assert.strictEqual(legDelSalesBlocked.body?.error, blockMsg);

    let rpcSalesErr = null;
    try {
      await execRpc("delete_sales_invoice", { id: inv1.rpc.data.id });
    } catch (e) {
      rpcSalesErr = e;
    }
    assert.ok(rpcSalesErr, "RPC delete_sales_invoice with return must reject");
    assert.strictEqual(rpcSalesErr.message || rpcSalesErr.userMessage, blockMsg);

    const legDelPurchBlocked = await execLegacyExpectErr("delete_purchase_invoice", { id: pinv1.legacy.data.id });
    assert.strictEqual(legDelPurchBlocked.status, 400, `Legacy delete_purchase_invoice with allocation must be 400: ${JSON.stringify(legDelPurchBlocked)}`);
    assert.strictEqual(legDelPurchBlocked.body?.error, blockMsg);

    let rpcPurchErr = null;
    try {
      await execRpc("delete_purchase_invoice", { id: pinv1.rpc.data.id });
    } catch (e) {
      rpcPurchErr = e;
    }
    assert.ok(rpcPurchErr, "RPC delete_purchase_invoice with allocation must reject");
    assert.strictEqual(rpcPurchErr.message || rpcPurchErr.userMessage, blockMsg);

    // Snapshot & Compare BOTH real Postgres 00013/00014 schemas directly
    const snapLegacy = await withPg((c) => fetchSchemaSnapshot(c, legacySchema, orgId));
    const snapRpc = await withPg((c) => fetchSchemaSnapshot(c, rpcSchema, orgId));

    const diffs = [];
    const checkEq = (label, a, b) => {
      const ja = JSON.stringify(a);
      const jb = JSON.stringify(b);
      if (ja !== jb) {
        diffs.push({ label, legacy: a, rpc: b });
      }
    };

    checkEq("journalLines", normalizeJournalSignatures(snapLegacy.journalEntries), normalizeJournalSignatures(snapRpc.journalEntries));
    checkEq("stockBalances", snapLegacy.stockBalances, snapRpc.stockBalances);
    checkEq("stockMovements", snapLegacy.stockMovements, snapRpc.stockMovements);
    checkEq("kardexBySku", snapLegacy.kardexBySku, snapRpc.kardexBySku);
    checkEq("salesInvoices", snapLegacy.salesInvoices, snapRpc.salesInvoices);
    checkEq("purchaseInvoices", snapLegacy.purchaseInvoices, snapRpc.purchaseInvoices);
    checkEq("salesReturns", snapLegacy.salesReturns, snapRpc.salesReturns);
    checkEq("purchaseReturns", snapLegacy.purchaseReturns, snapRpc.purchaseReturns);
    checkEq("cashReceipts", snapLegacy.cashReceipts, snapRpc.cashReceipts);
    checkEq("cashPayments", snapLegacy.cashPayments, snapRpc.cashPayments);
    checkEq("customers", snapLegacy.customers, snapRpc.customers);
    checkEq("suppliers", snapLegacy.suppliers, snapRpc.suppliers);
    checkEq("customerStatements", snapLegacy.customerStatements, snapRpc.customerStatements);
    checkEq("supplierStatements", snapLegacy.supplierStatements, snapRpc.supplierStatements);
    checkEq("treasuries", snapLegacy.treasuries, snapRpc.treasuries);
    checkEq("trialBalance", {
      isBalanced: snapLegacy.trialBalance.isBalanced,
      totalOpeningDebit: rnd2(snapLegacy.trialBalance.totalOpeningDebit),
      totalOpeningCredit: rnd2(snapLegacy.trialBalance.totalOpeningCredit),
      totalPeriodDebit: rnd2(snapLegacy.trialBalance.totalPeriodDebit),
      totalPeriodCredit: rnd2(snapLegacy.trialBalance.totalPeriodCredit),
      totalEndingDebit: rnd2(snapLegacy.trialBalance.totalEndingDebit),
      totalEndingCredit: rnd2(snapLegacy.trialBalance.totalEndingCredit),
    }, {
      isBalanced: snapRpc.trialBalance.isBalanced,
      totalOpeningDebit: rnd2(snapRpc.trialBalance.totalOpeningDebit),
      totalOpeningCredit: rnd2(snapRpc.trialBalance.totalOpeningCredit),
      totalPeriodDebit: rnd2(snapRpc.trialBalance.totalPeriodDebit),
      totalPeriodCredit: rnd2(snapRpc.trialBalance.totalPeriodCredit),
      totalEndingDebit: rnd2(snapRpc.trialBalance.totalEndingDebit),
      totalEndingCredit: rnd2(snapRpc.trialBalance.totalEndingCredit),
    });
    checkEq("balanceSheet", {
      totalAssets: rnd2(snapLegacy.balanceSheet.totalAssets),
      totalLiabilities: rnd2(snapLegacy.balanceSheet.totalLiabilities),
      totalEquity: rnd2(snapLegacy.balanceSheet.totalEquity),
      isBalanced: snapLegacy.balanceSheet.isBalanced,
    }, {
      totalAssets: rnd2(snapRpc.balanceSheet.totalAssets),
      totalLiabilities: rnd2(snapRpc.balanceSheet.totalLiabilities),
      totalEquity: rnd2(snapRpc.balanceSheet.totalEquity),
      isBalanced: snapRpc.balanceSheet.isBalanced,
    });
    checkEq("incomeStatement", snapLegacy.incomeStatement, snapRpc.incomeStatement);

    // Explicit scalar invariants check (Blocker 1 & 2)
    assert.strictEqual(diffs.length, 0, `PARITY DIFF DETECTED (${diffs.length}): ${JSON.stringify(diffs, null, 2)}`);
    assert.strictEqual(snapLegacy.incomeStatement.totalRevenue, 860, "Expected totalRevenue 860");
    assert.strictEqual(snapLegacy.incomeStatement.totalCOGS, 440, "Expected totalCOGS 440");
    assert.strictEqual(snapLegacy.incomeStatement.grossProfit, 420, "Expected grossProfit 420");
    assert.strictEqual(snapLegacy.incomeStatement.inventoryLoss, 60, "Expected inventoryLoss 60");
    assert.strictEqual(snapLegacy.incomeStatement.netProfit, 360, "Expected netProfit 360");

    const posLegacy = snapLegacy.salesInvoices.find((x) => x.invoiceNumber === "POS-2026-0001");
    const posRpc = snapRpc.salesInvoices.find((x) => x.invoiceNumber === "POS-2026-0001");
    assert.strictEqual(posLegacy.grandTotal, 68.4, "Legacy POS grandTotal must be 68.40");
    assert.strictEqual(posRpc.grandTotal, 68.4, "RPC POS grandTotal must be 68.40");

    const posJeLegacy = snapLegacy.journalEntries.find((j) => j.entryNumber.includes("POS-2026-0001"));
    const posJeRpc = snapRpc.journalEntries.find((j) => j.entryNumber.includes("POS-2026-0001"));
    const isVatOut = (l) => ["2102002", "2103001", "2102001"].includes(l.accountCode);
    const vatLegacy = rnd2((posJeLegacy.lines.find(isVatOut) || {}).credit || 0);
    const vatRpc = rnd2((posJeRpc.lines.find(isVatOut) || {}).credit || 0);
    assert.strictEqual(vatLegacy, 8.4, "Legacy POS VAT output must be 8.40");
    assert.strictEqual(vatRpc, 8.4, "RPC POS VAT output must be 8.40");

    // Step 8c assertion: supplier statement rows ordered by date, then created_at (PINV before PAY)
    const suppStmtTxs = snapRpc.supplierStatements[0]?.transactions || [];
    const pinvIdx = suppStmtTxs.findIndex((t) => t.ref === "PINV-2026-0001");
    const payIdx = suppStmtTxs.findIndex((t) => t.ref === "PAY-2026-0001");
    assert(pinvIdx > 0 && payIdx > pinvIdx, `Expected PINV-2026-0001 before PAY-2026-0001 ordered by created_at, got ${JSON.stringify(suppStmtTxs)}`);

    console.log("\n=== PARITY HARNESS OUTPUT (legacy@00013 vs rpc@00013) ===");
    console.log("Diff count: 0 (EMPTY DIFF)");
    console.log("Journal entries compared:", snapRpc.journalEntries.length);
    console.log("POS-2026-0001 VAT output:", JSON.stringify({ legacy: vatLegacy, rpc: vatRpc }));
    console.log("Stock balances:", JSON.stringify(snapRpc.stockBalances));
    console.log("Kardex running balance per movement:", JSON.stringify(snapRpc.kardexBySku));
    console.log("Sales invoices:", JSON.stringify(snapRpc.salesInvoices));
    console.log("Purchase invoices:", JSON.stringify(snapRpc.purchaseInvoices));
    console.log("Customer Statement (CUST-0001):", JSON.stringify(snapRpc.customerStatements));
    console.log("Supplier Statement (SUPP-0001):", JSON.stringify(snapRpc.supplierStatements));
    console.log("Treasuries:", JSON.stringify(snapRpc.treasuries));
    console.log("Trial Balance:", JSON.stringify({
      isBalanced: snapRpc.trialBalance.isBalanced,
      openingDr: rnd2(snapRpc.trialBalance.totalOpeningDebit),
      openingCr: rnd2(snapRpc.trialBalance.totalOpeningCredit),
      periodDr: rnd2(snapRpc.trialBalance.totalPeriodDebit),
      periodCr: rnd2(snapRpc.trialBalance.totalPeriodCredit),
      endingDr: rnd2(snapRpc.trialBalance.totalEndingDebit),
      endingCr: rnd2(snapRpc.trialBalance.totalEndingCredit),
    }));
    console.log("Balance Sheet:", JSON.stringify({
      assets: rnd2(snapRpc.balanceSheet.totalAssets),
      liabilities: rnd2(snapRpc.balanceSheet.totalLiabilities),
      equity: rnd2(snapRpc.balanceSheet.totalEquity),
      isBalanced: snapRpc.balanceSheet.isBalanced,
    }));
    console.log("Income Statement:", JSON.stringify(snapRpc.incomeStatement));

    // =========================================================================
    // BLOCKER 3a: _trg_stock_nonneg_guard respects allow_negative_stock ON / OFF
    // =========================================================================
    console.log("\n=== BLOCKER 3a: _trg_stock_nonneg_guard allow_negative_stock test ===");
    // 1) OFF -> negative stock MUST be rejected in both DB trigger and RPC
    await withPg(async (c) => {
      await c.query(`SET search_path TO "${legacySchema}", pg_temp`);
      await c.query(`UPDATE organizations SET allow_negative_stock = FALSE WHERE id = $1`, [orgId]);
    });
    let offTriggerRejected = false;
    try {
      await withPg(async (c) => {
        await c.query(`SET search_path TO "${legacySchema}", pg_temp`);
        await c.query(`UPDATE product_warehouse_stock SET quantity = -5 WHERE product_id = $1 AND warehouse_id = $2`, [prodB.legacy.data.id, whId]);
      });
    } catch (err) {
      offTriggerRejected = err?.code === "P0001" && err?.message === "INSUFFICIENT_STOCK";
    }
    assert.strictEqual(offTriggerRejected, true, "_trg_stock_nonneg_guard must reject negative stock when allow_negative_stock=false");

    const offSaleLegacy = await execLegacyExpectErr("create_sales_invoice", {
      organizationId: orgId, branchId, invoiceType: "tax_invoice", date: today, dueDate: today,
      customerId: cust1.legacy.data.id, customerName: "عميل التطابق", warehouseId: whId,
      status: "unpaid", paymentMethod: "credit", subtotal: 15000, discountTotal: 0, taxTotal: 2100, grandTotal: 17100, paidAmount: 0, dueAmount: 17100,
      items: [{ productId: prodB.legacy.data.id, productName: "صنف ب", quantity: 999, unitPrice: 15.015, costPrice: 20, taxRate: 14, taxAmount: 2100, total: 17100, warehouseId: whId }],
      clientRequestId: crypto.randomUUID(),
    });
    assert.strictEqual(offSaleLegacy.status, 400, `Legacy oversell with allow_negative_stock=false must return 400, got ${JSON.stringify(offSaleLegacy)}`);

    // 2) ON -> negative stock MUST pass both trigger and sale
    await withPg(async (c) => {
      await c.query(`SET search_path TO "${legacySchema}", pg_temp`);
      await c.query(`UPDATE organizations SET allow_negative_stock = TRUE WHERE id = $1`, [orgId]);
    });
    await execLegacy("create_sales_invoice", {
      organizationId: orgId, branchId, invoiceType: "tax_invoice", date: today, dueDate: today,
      customerId: cust1.legacy.data.id, customerName: "عميل التطابق", warehouseId: whId,
      status: "unpaid", paymentMethod: "credit", subtotal: 3000, discountTotal: 0, taxTotal: 420, grandTotal: 3420, paidAmount: 0, dueAmount: 3420,
      items: [{ productId: prodB.legacy.data.id, productName: "صنف ب", quantity: 100, unitPrice: 30, costPrice: 20, taxRate: 14, taxAmount: 420, total: 3420, warehouseId: whId }],
      clientRequestId: crypto.randomUUID(),
    });
    const negRow = await withPg(async (c) => (await c.query(`SELECT quantity FROM "${legacySchema}".product_warehouse_stock WHERE product_id = $1 AND warehouse_id = $2`, [prodB.legacy.data.id, whId])).rows[0]);
    assert.strictEqual(Number(negRow.quantity), -5, `Expected -5 after selling 100 from 95 with allow_negative_stock=true, got ${negRow.quantity}`);

    // Test RPC with allow_negative_stock = true on rpcSchema as well
    await withPg(async (c) => {
      await c.query(`SET search_path TO "${rpcSchema}", pg_temp`);
      await c.query(`UPDATE organizations SET allow_negative_stock = TRUE WHERE id = $1`, [orgId]);
    });
    await execRpc("create_sales_invoice", {
      organizationId: orgId, branchId, invoiceType: "tax_invoice", date: today, dueDate: today,
      customerId: cust1.rpc.data.id, customerName: "عميل التطابق", warehouseId: whId,
      status: "unpaid", paymentMethod: "credit", subtotal: 3000, discountTotal: 0, taxTotal: 420, grandTotal: 3420, paidAmount: 0, dueAmount: 3420,
      items: [{ productId: prodB.rpc.data.id, productName: "صنف ب", quantity: 100, unitPrice: 30, costPrice: 20, taxRate: 14, taxAmount: 420, total: 3420, warehouseId: whId }],
      clientRequestId: crypto.randomUUID(),
    });
    const rpcNegRow = await withPg(async (c) => (await c.query(`SELECT quantity FROM "${rpcSchema}".product_warehouse_stock WHERE product_id = $1 AND warehouse_id = $2`, [prodB.rpc.data.id, whId])).rows[0]);
    assert.strictEqual(Number(rpcNegRow.quantity), -5, `RPC expected -5 with allow_negative_stock=true, got ${rpcNegRow.quantity}`);
    console.log("  PASS: allow_negative_stock=false rejected; allow_negative_stock=true allowed (-5) in BOTH legacy & rpc with 00013 triggers");

    // =========================================================================
    // BLOCKER 3b: Existing non-RPC legacy flows on 00013 Postgres schema
    // =========================================================================
    console.log("\n=== BLOCKER 3b: Non-RPC legacy flows against 00013 schema ===");
    const isLeafAcc = (acc) => !initData.accounts.some((c) => c.parentId === acc.id);
    const leafList = initData.accounts.filter(isLeafAcc);
    const bankAcc = leafList.find((a) => a.code === "1101002");
    const cashAcc = leafList.find((a) => a.code === "1101001");
    const capAcc = leafList.find((a) => a.code === "3101001") || leafList.find((a) => a.code === "3101");
    const deprExpAcc = leafList.find((a) => a.code.startsWith("52")) || capAcc;
    const accumDeprAcc = leafList.find((a) => a.code.startsWith("1202")) || bankAcc;
    const assetAcc = leafList.find((a) => a.code.startsWith("1201")) || bankAcc;

    // 1. Manual Journal Entry: create -> update -> delete (plus reject unbalanced manual JE at header CHECK & deferred line trigger)
    const unbalHeaderRes = await execLegacyExpectErr("create_journal_entry", {
      organizationId: orgId, branchId, date: today, description: "قيد غير متوازن",
      totalDebit: 500, totalCredit: 400, isBalanced: false, status: "posted",
      lines: [
        { accountId: cashAcc.id, accountCode: cashAcc.code, accountName: cashAcc.nameAr, debit: 500, credit: 0 },
        { accountId: capAcc.id, accountCode: capAcc.code, accountName: capAcc.nameAr, debit: 0, credit: 400 },
      ],
    });
    assert.strictEqual(unbalHeaderRes.status, 400, `Unbalanced manual JE header must return 400, got ${JSON.stringify(unbalHeaderRes)}`);

    const unbalLinesRes = await execLegacyExpectErr("create_journal_entry", {
      organizationId: orgId, branchId, date: today, description: "قيد سطور غير متزنة",
      totalDebit: 500, totalCredit: 500, isBalanced: true, status: "posted",
      lines: [
        { accountId: cashAcc.id, accountCode: cashAcc.code, accountName: cashAcc.nameAr, debit: 500, credit: 0 },
        { accountId: capAcc.id, accountCode: capAcc.code, accountName: capAcc.nameAr, debit: 0, credit: 400 },
      ],
    });
    assert.strictEqual(unbalLinesRes.status, 400, `Unbalanced manual JE lines must be rejected by 00013 trigger, got ${JSON.stringify(unbalLinesRes)}`);
    assert.strictEqual(unbalLinesRes.body.code, "UNBALANCED_JOURNAL_ENTRY");

    const jeCreate = await execLegacy("create_journal_entry", {
      organizationId: orgId, branchId, date: today, description: "قيد يدوي تجريبي",
      totalDebit: 250, totalCredit: 250, isBalanced: true, status: "posted",
      lines: [
        { accountId: bankAcc.id, accountCode: bankAcc.code, accountName: bankAcc.nameAr, debit: 250, credit: 0 },
        { accountId: cashAcc.id, accountCode: cashAcc.code, accountName: cashAcc.nameAr, debit: 0, credit: 250 },
      ],
    });
    const jeUpd = await execLegacy("update_journal_entry", {
      id: jeCreate.data.id, date: today, description: "قيد يدوي محدث",
      totalDebit: 400, totalCredit: 400, isBalanced: true, status: "posted",
      lines: [
        { accountId: bankAcc.id, accountCode: bankAcc.code, accountName: bankAcc.nameAr, debit: 400, credit: 0 },
        { accountId: cashAcc.id, accountCode: cashAcc.code, accountName: cashAcc.nameAr, debit: 0, credit: 400 },
      ],
    });
    assert.strictEqual(rnd2(jeUpd.data.totalDebit), 400, "Manual JE update totalDebit should be 400");
    await execLegacy("delete_journal_entry", { id: jeCreate.data.id });
    console.log("  PASS: Manual JE create -> update -> delete (plus unbalanced trigger reject)");

    // 2. Checks lifecycle: create -> update -> collect -> delete
    const chkCreate = await execLegacy("create_check", {
      organizationId: orgId, branchId, checkNumber: "CHK-0001", bankName: "CIB",
      type: "incoming", partyName: "عميل التطابق", customerId: cust1.legacy.data.id,
      amount: 120, issueDate: today, dueDate: today, targetTreasuryId: mainSafe.id, notes: "اختبار شيك",
    });
    await execLegacy("update_check", { id: chkCreate.data.id, notes: "شيك محدث" });
    await execLegacy("update_check_status", { checkId: chkCreate.data.id, newStatus: "collected", targetTreasuryId: mainSafe.id });
    await execLegacy("delete_check", { id: chkCreate.data.id });
    console.log("  PASS: Checks create -> update -> collect -> delete");

    // 3. Fixed Asset + Depreciation Setting + Depreciation JE
    const astCreate = await execLegacy("create_fixed_asset", {
      organizationId: orgId, branchId, code: "AST-001", name: "سيارة توصيل",
      assetType: "purchased", accountId: assetAcc.id, accumulatedAccountId: accumDeprAcc.id,
      expenseAccountId: deprExpAcc.id, purchaseDate: "2026-01-01", purchaseValue: 100000,
      beginningDepreciation: 0, depreciationRate: 20, status: "active",
    });
    assert.ok(astCreate.data.id, "Fixed asset should be created");
    await execLegacy("save_depreciation_setting", {
      organizationId: orgId, accountId: assetAcc.id, accountCode: assetAcc.code,
      accountNameAr: assetAcc.nameAr, depreciationRate: 20,
    });
    const deprJe = await execLegacy("create_journal_entry", {
      organizationId: orgId, branchId, date: today, referenceType: "depreciation", referenceId: astCreate.data.id,
      description: "قيد إهلاك أصل ثابت", totalDebit: 1666.67, totalCredit: 1666.67, isBalanced: true, status: "posted",
      lines: [
        { accountId: deprExpAcc.id, accountCode: deprExpAcc.code, accountName: deprExpAcc.nameAr, debit: 1666.67, credit: 0 },
        { accountId: accumDeprAcc.id, accountCode: accumDeprAcc.code, accountName: accumDeprAcc.nameAr, debit: 0, credit: 1666.67 },
      ],
    });
    await execLegacy("delete_journal_entry", { id: deprJe.data.id });
    console.log("  PASS: Fixed asset create + depreciation setting + depreciation JE");

    // 4. Period Closing + Closing JE
    const pc = await execLegacy("create_period_closing", {
      organizationId: orgId, fiscalYear: 2026, closingDate: today, netProfit: 360,
    });
    assert.strictEqual(pc.success, true);
    const closeJe = await execLegacy("create_journal_entry", {
      organizationId: orgId, branchId, date: today, referenceType: "period_closing",
      description: "قيد إقفال السنة المالية 2026", totalDebit: 360, totalCredit: 360, isBalanced: true, status: "posted",
      lines: [
        { accountId: bankAcc.id, accountCode: bankAcc.code, accountName: bankAcc.nameAr, debit: 360, credit: 0 },
        { accountId: capAcc.id, accountCode: capAcc.code, accountName: capAcc.nameAr, debit: 0, credit: 360 },
      ],
    });
    await execLegacy("delete_journal_entry", { id: closeJe.data.id });
    console.log("  PASS: Period closing + closing JE on 00013 schema");

    // =========================================================================
    // STEP 3 AUDIT FIX: Monotonic Document Numbering in BOTH Legacy & RPC
    // =========================================================================
    console.log("\n=== STEP 3 FIX: Monotonic numbering (no deleted reuse, no rollback burn) in Legacy & RPC ===");
    const yrStr = today.slice(0, 4);
    for (const mode of [
      { label: "legacy", run: execLegacy, runErr: execLegacyExpectErr, cid: cust1.legacy.data.id, pid: prodA.legacy.data.id, trId: mainSafe.id },
      {
        label: "rpc",
        run: execRpc,
        runErr: async (a, p) => {
          let failed = false;
          try {
            const res = await execRpc(a, p);
            if (!res?.success) failed = true;
          } catch {
            failed = true;
          }
          assert.strictEqual(failed, true, `[rpc] Expected error for action ${a}`);
        },
        cid: cust1.rpc.data.id,
        pid: prodA.rpc.data.id,
        trId: mainSafe.id,
      },
    ]) {
      const r1 = await mode.run("create_cash_receipt", {
        organizationId: orgId, branchId, receiptNumber: "", date: today,
        treasuryAccountId: mode.trId, customerId: mode.cid, receivedFrom: "عميل التطابق", amount: 25,
      });
      const rm = new RegExp(`^RCP-${yrStr}-(\\d+)$`).exec(r1.data.receiptNumber);
      assert.ok(rm, `[${mode.label}] expected sequential RCP number, got ${r1.data.receiptNumber}`);
      const baseN = parseInt(rm[1], 10);

      await mode.run("delete_cash_receipt", { id: r1.data.id });

      // Even if a client sends the deleted number explicitly, server must issue baseN + 1
      const r2Res = await mode.run("create_cash_receipt", {
        organizationId: orgId, branchId, receiptNumber: r1.data.receiptNumber, date: today,
        treasuryAccountId: mode.trId, customerId: mode.cid, receivedFrom: "عميل التطابق", amount: 25,
      });
      assert.strictEqual(
        r2Res.data.receiptNumber,
        `RCP-${yrStr}-${String(baseN + 1).padStart(4, "0")}`,
        `[${mode.label}] deleted ${r1.data.receiptNumber} must not be reused! got ${r2Res.data.receiptNumber}`
      );
      await mode.run("delete_cash_receipt", { id: r2Res.data.id });

      // Rolled-back sales invoice (insufficient stock when allow_negative_stock=false) must NOT burn sequence number
      await withPg(async (c) => {
        const sch = mode.label === "legacy" ? legacySchema : rpcSchema;
        await c.query(`SET search_path TO "${sch}", pg_temp`);
        await c.query(`UPDATE organizations SET allow_negative_stock = FALSE WHERE id = $1`, [orgId]);
      });
      const preFailInv = await mode.run("create_sales_invoice", {
        organizationId: orgId, branchId, invoiceType: "tax_invoice", invoiceNumber: "", date: today, dueDate: today,
        customerId: mode.cid, customerName: "عميل التطابق", warehouseId: whId,
        status: "unpaid", paymentMethod: "credit", subtotal: 30, discountTotal: 0, taxTotal: 0, grandTotal: 30, paidAmount: 0, dueAmount: 30,
        items: [{ productId: mode.pid, productName: "صنف ب", quantity: 1, unitPrice: 30, costPrice: 20, taxRate: 0, taxAmount: 0, total: 30, warehouseId: whId }],
        clientRequestId: crypto.randomUUID(),
      });
      const im = new RegExp(`^INV-${yrStr}-(\\d+)$`).exec(preFailInv.data.invoiceNumber);
      assert.ok(im, `[${mode.label}] expected INV sequence`);
      const baseInvN = parseInt(im[1], 10);

      // Force a failure (allow_negative_stock=false, qty 99999)
      await mode.runErr("create_sales_invoice", {
        organizationId: orgId, branchId, invoiceType: "tax_invoice", invoiceNumber: "", date: today, dueDate: today,
        customerId: mode.cid, customerName: "عميل التطابق", warehouseId: whId,
        status: "unpaid", paymentMethod: "credit", subtotal: 30, discountTotal: 0, taxTotal: 0, grandTotal: 30, paidAmount: 0, dueAmount: 30,
        items: [{ productId: mode.pid, productName: "صنف ب", quantity: 99999, unitPrice: 30, costPrice: 20, taxRate: 0, taxAmount: 0, total: 30, warehouseId: whId }],
        clientRequestId: crypto.randomUUID(),
      });

      const afterFailInv = await mode.run("create_sales_invoice", {
        organizationId: orgId, branchId, invoiceType: "tax_invoice", invoiceNumber: "", date: today, dueDate: today,
        customerId: mode.cid, customerName: "عميل التطابق", warehouseId: whId,
        status: "unpaid", paymentMethod: "credit", subtotal: 30, discountTotal: 0, taxTotal: 0, grandTotal: 30, paidAmount: 0, dueAmount: 30,
        items: [{ productId: mode.pid, productName: "صنف ب", quantity: 1, unitPrice: 30, costPrice: 20, taxRate: 0, taxAmount: 0, total: 30, warehouseId: whId }],
        clientRequestId: crypto.randomUUID(),
      });
      assert.strictEqual(
        afterFailInv.data.invoiceNumber,
        `INV-${yrStr}-${String(baseInvN + 1).padStart(4, "0")}`,
        `[${mode.label}] rolled-back invoice must not burn ${baseInvN + 1}, got ${afterFailInv.data.invoiceNumber}`
      );
      console.log(`  PASS [${mode.label}]: ${r1.data.receiptNumber} -> deleted -> ${r2Res.data.receiptNumber}; rollback did not burn INV (${preFailInv.data.invoiceNumber} -> fail -> ${afterFailInv.data.invoiceNumber})`);
    }

    // =========================================================================
    // ITEM 1a/1b/1c: Delete SRET / Sales Invoice / Stock Adjustment Reverses Stock, Kardex & Stored Balances (BOTH Engines)
    // =========================================================================
    console.log("\n=== ITEM 1: Delete SRET / Sales Invoice / Stock Adjustment Stock, Kardex & Balance Sync (Legacy & RPC) ===");
    for (const mode of [
      { label: "legacy", sch: legacySchema, run: execLegacy, cid: cust1.legacy.data.id, pid: prodA.legacy.data.id },
      { label: "rpc", sch: rpcSchema, run: execRpc, cid: cust1.rpc.data.id, pid: prodA.rpc.data.id },
    ]) {
      const readState = async () =>
        withPg(async (c) => {
          await c.query(`SET search_path TO "${mode.sch}", pg_temp`);
          const st = (await c.query(`SELECT quantity FROM product_warehouse_stock WHERE product_id = $1 AND warehouse_id = $2`, [mode.pid, whId])).rows[0];
          const kx = (await c.query(`SELECT movement_type, quantity, balance_quantity FROM stock_movements WHERE product_id = $1 AND warehouse_id = $2 ORDER BY date ASC, created_at ASC`, [mode.pid, whId])).rows;
          const cu = (await c.query(`SELECT current_balance FROM customers WHERE id = $1`, [mode.cid])).rows[0];
          return {
            qty: Number(st?.quantity || 0),
            kardex: kx.map((r) => `${r.movement_type}:${Number(r.quantity)}=>${Number(r.balance_quantity)}`),
            custBal: rnd2(cu?.current_balance || 0),
          };
        });

      const base = await readState();
      const sInv = await mode.run("create_sales_invoice", {
        organizationId: orgId, branchId, invoiceType: "tax_invoice", invoiceNumber: "", date: today, dueDate: today,
        customerId: mode.cid, customerName: "عميل التطابق", warehouseId: whId,
        status: "unpaid", paymentMethod: "credit", subtotal: 200, discountTotal: 0, taxTotal: 0, grandTotal: 200, paidAmount: 0, dueAmount: 200,
        items: [{ productId: mode.pid, productName: "صنف أ", quantity: 2, unitPrice: 100, costPrice: 100, taxRate: 0, taxAmount: 0, total: 200, warehouseId: whId }],
        clientRequestId: crypto.randomUUID(),
      });
      const preSret = await readState();
      assert.strictEqual(preSret.qty, base.qty - 2, `[${mode.label}] inv must decrement qty by 2`);
      assert.strictEqual(preSret.custBal, rnd2(base.custBal + 200), `[${mode.label}] inv must increment stored customer balance by 200`);

      const sRet = await mode.run("create_sales_return", {
        organizationId: orgId, branchId, originalInvoiceId: sInv.data.id, originalInvoiceNumber: sInv.data.invoiceNumber,
        date: today, customerId: mode.cid, customerName: "عميل التطابق", warehouseId: whId,
        subtotal: 100, taxTotal: 0, grandTotal: 100, refundMethod: "customer_balance",
        items: [{ productId: mode.pid, productName: "صنف أ", quantity: 1, unitPrice: 100, costPrice: 100, taxRate: 0, taxAmount: 0, total: 100, warehouseId: whId }],
        clientRequestId: crypto.randomUUID(),
      });
      const midSret = await readState();
      assert.strictEqual(midSret.qty, preSret.qty + 1, `[${mode.label}] SRET must increment stock by 1`);
      assert.strictEqual(midSret.custBal, rnd2(preSret.custBal - 100), `[${mode.label}] SRET must lower stored customer balance by 100`);

      // Delete SRET -> stock, kardex, invoice, & stored balance must return to exact pre-return state!
      await mode.run("delete_sales_return", { id: sRet.data.id });
      const postDelSret = await readState();
      assert.strictEqual(postDelSret.qty, preSret.qty, `[${mode.label}] delete_sales_return must restore qty ${preSret.qty}, got ${postDelSret.qty}`);
      assert.deepStrictEqual(postDelSret.kardex, preSret.kardex, `[${mode.label}] delete_sales_return must restore exact kardex running balances`);
      assert.strictEqual(postDelSret.custBal, preSret.custBal, `[${mode.label}] delete_sales_return must restore stored custBal ${preSret.custBal}, got ${postDelSret.custBal}`);

      // Delete sales invoice -> stock, kardex, & stored balance must return to base state!
      await mode.run("delete_sales_invoice", { id: sInv.data.id });
      const postDelInv = await readState();
      assert.strictEqual(postDelInv.qty, base.qty, `[${mode.label}] delete_sales_invoice must restore qty ${base.qty}, got ${postDelInv.qty}`);
      assert.deepStrictEqual(postDelInv.kardex, base.kardex, `[${mode.label}] delete_sales_invoice must restore exact kardex`);
      assert.strictEqual(postDelInv.custBal, base.custBal, `[${mode.label}] delete_sales_invoice must re-sync stored custBal to ${base.custBal}, got ${postDelInv.custBal}`);

      // Create stock adjustment (+3) -> delete_stock_adjustment -> stock & kardex return to base state!
      const sAdj = await mode.run("create_stock_adjustment", {
        organizationId: orgId, branchId, warehouseId: whId, date: today, reason: "اختبار حذف تسوية",
        items: [{ productId: mode.pid, countedQuantity: base.qty + 3, unitCost: 100 }],
        clientRequestId: crypto.randomUUID(),
      });
      const midAdj = await readState();
      assert.strictEqual(midAdj.qty, base.qty + 3, `[${mode.label}] adjustment must add 3`);
      await mode.run("delete_stock_adjustment", { id: sAdj.data.id });
      const postDelAdj = await readState();
      assert.strictEqual(postDelAdj.qty, base.qty, `[${mode.label}] delete_stock_adjustment must reverse stock qty to ${base.qty}, got ${postDelAdj.qty}`);
      assert.deepStrictEqual(postDelAdj.kardex, base.kardex, `[${mode.label}] delete_stock_adjustment must restore exact kardex`);
      console.log(`  PASS [${mode.label}]: SRET delete, INV delete, & ADJ delete reversed stock, kardex & stored balances cleanly`);
    }

    // =========================================================================
    // ITEM 2: Legacy Sequence Release Compare-And-Set Race Test
    // =========================================================================
    console.log("\n=== ITEM 2: Legacy sequence release compare-and-set race test ===");
    const legacyPgRef = { __connectionMode: "schema_per_tenant", __schemaName: legacySchema };
    const seqA = await resolveSequentialDocumentNumberAtomic(legacyPgRef, { organizationId: orgId, prefix: "PAY", dateStr: today, requestedNumber: "" });
    const nSeqA = parseInt(seqA.documentNumber.split("-").pop(), 10);
    const seqB = await resolveSequentialDocumentNumberAtomic(legacyPgRef, { organizationId: orgId, prefix: "PAY", dateStr: today, requestedNumber: "" });
    const nSeqB = parseInt(seqB.documentNumber.split("-").pop(), 10);
    assert.strictEqual(nSeqB, nSeqA + 1, `Expected B to take N+1 (${nSeqA + 1}), got ${nSeqB}`);

    // A fails AFTER B already took N+1 -> CAS release MUST leave last_number at N+1!
    await releaseSequentialDocumentNumberAtomic(legacyPgRef, {
      organizationId: orgId, prefix: "PAY", fiscalYear: seqA.fiscalYear, documentNumber: seqA.documentNumber,
    });
    const seqAfterRace = await withPg(async (c) => {
      await c.query(`SET search_path TO "${legacySchema}", pg_temp`);
      return Number((await c.query(`SELECT last_number FROM document_sequences WHERE organization_id = $1 AND prefix = 'PAY' AND fiscal_year = $2`, [orgId, seqA.fiscalYear])).rows[0].last_number);
    });
    assert.strictEqual(seqAfterRace, nSeqB, `CAS release must leave last_number at ${nSeqB} when B already incremented, got ${seqAfterRace}`);

    const seqC = await resolveSequentialDocumentNumberAtomic(legacyPgRef, { organizationId: orgId, prefix: "PAY", dateStr: today, requestedNumber: "" });
    const nSeqC = parseInt(seqC.documentNumber.split("-").pop(), 10);
    assert.strictEqual(nSeqC, nSeqA + 2, `Next number after A failed & B took N+1 must be N+2 (${nSeqA + 2}), got ${nSeqC}`);

    // Uncontended release (D takes N+3, D fails alone) -> CAS decrements cleanly back to N+2, next gets N+3
    const seqD = await resolveSequentialDocumentNumberAtomic(legacyPgRef, { organizationId: orgId, prefix: "PAY", dateStr: today, requestedNumber: "" });
    await releaseSequentialDocumentNumberAtomic(legacyPgRef, {
      organizationId: orgId, prefix: "PAY", fiscalYear: seqD.fiscalYear, documentNumber: seqD.documentNumber,
    });
    const seqD2 = await resolveSequentialDocumentNumberAtomic(legacyPgRef, { organizationId: orgId, prefix: "PAY", dateStr: today, requestedNumber: "" });
    assert.strictEqual(seqD2.documentNumber, seqD.documentNumber, `Uncontended CAS release must allow reusing unissued ${seqD.documentNumber}, got ${seqD2.documentNumber}`);
    console.log(`  PASS: CAS sequence release verified (A=${seqA.documentNumber}, B=${seqB.documentNumber}, A failed -> gap kept, next C=${seqC.documentNumber}; uncontended D=${seqD.documentNumber} released cleanly)`);

    // =========================================================================
    // ITEM 3: Split POS Payment (cash -> SAFE, card -> BANK) + Delete (Legacy & RPC)
    // =========================================================================
    console.log("\n=== ITEM 3: Split POS payment attribution to two treasuries + delete (Legacy & RPC) ===");
    const mainBank = initData.treasuryAccounts.find((t) => t.type === "bank" || t.type === "bank_account");
    assert.ok(mainSafe && mainBank, "Expected both SAFE and BANK treasury accounts in parity tenant");
    for (const mode of [
      { label: "legacy", sch: legacySchema, pid: prodA.legacy.data.id, cid: cust1.legacy.data.id, run: execLegacy },
      { label: "rpc", sch: rpcSchema, pid: prodA.rpc.data.id, cid: cust1.rpc.data.id, run: execRpc },
    ]) {
      const readTreasuries = async () => withPg(async (c) => {
        await c.query(`SET search_path TO "${mode.sch}", pg_temp`);
        const trRows = (await c.query(`SELECT id, code, balance FROM treasury_accounts WHERE id = ANY($1) ORDER BY code`, [[mainSafe.id, mainBank.id]])).rows;
        const map = {};
        for (const r of trRows) map[r.id] = rnd2(r.balance);
        return map;
      });
      const beforeSplit = await readTreasuries();
      const splitInv = await mode.run("post_pos_sale", {
        isPos: true,
        organizationId: orgId,
        branchId,
        warehouseId: whId,
        date: today,
        dueDate: today,
        customerId: mode.cid,
        customerName: "عميل التطابق",
        invoiceType: "tax_invoice",
        paymentMethod: "split",
        treasuryAccountId: mainSafe.id,
        cardTreasuryId: mainBank.id,
        subtotal: 100,
        discountTotal: 0,
        taxTotal: 14,
        grandTotal: 114,
        paidAmount: 114,
        dueAmount: 0,
        status: "paid",
        paymentSplits: [
          { method: "cash", amount: 60, treasuryAccountId: mainSafe.id },
          { method: "card", amount: 54, treasuryAccountId: mainBank.id },
        ],
        items: [{ productId: mode.pid, productName: "صنف أ", sku: "SKU-A", quantity: 1, unitPrice: 100, costPrice: 100, taxRate: 14, taxAmount: 14, total: 114, warehouseId: whId }],
        clientRequestId: crypto.randomUUID(),
      });
      const invMetaCheck = await withPg(async (c) => {
        await c.query(`SET search_path TO "${mode.sch}", pg_temp`);
        const hdr = (await c.query(`SELECT treasury_account_id FROM sales_invoices WHERE id = $1`, [splitInv.data.id])).rows[0];
        const jls = (await c.query(`
          SELECT jl.debit, jl.description
            FROM journal_lines jl
            JOIN journal_entries je ON je.id = jl.journal_entry_id
           WHERE je.reference_id = $1 AND jl.debit > 0
        `, [splitInv.data.id])).rows;
        return { hdr, jls };
      });
      assert.strictEqual(invMetaCheck.hdr.treasury_account_id, mainSafe.id, `[${mode.label}] split POS stores primary cash treasury on header`);
      assert.ok(invMetaCheck.jls.some((l) => String(l.description || "").includes(`[SUB:treas_${mainSafe.id}]`) && rnd2(l.debit) === 60), `[${mode.label}] split POS cash JE line tagged with SAFE`);
      assert.ok(invMetaCheck.jls.some((l) => String(l.description || "").includes(`[SUB:treas_${mainBank.id}]`) && rnd2(l.debit) === 54), `[${mode.label}] split POS card JE line tagged with BANK`);
      const midSplit = await readTreasuries();
      assert.strictEqual(midSplit[mainSafe.id], rnd2(beforeSplit[mainSafe.id] + 60), `[${mode.label}] split POS cash portion must increase SAFE by +60`);
      assert.strictEqual(midSplit[mainBank.id], rnd2(beforeSplit[mainBank.id] + 54), `[${mode.label}] split POS card portion must increase BANK by +54`);

      await mode.run("delete_sales_invoice", { id: splitInv.data.id });
      const afterDelSplit = await readTreasuries();
      assert.strictEqual(afterDelSplit[mainSafe.id], beforeSplit[mainSafe.id], `[${mode.label}] deleting split POS must restore SAFE`);
      assert.strictEqual(afterDelSplit[mainBank.id], beforeSplit[mainBank.id], `[${mode.label}] deleting split POS must restore BANK`);
      console.log(`  PASS [${mode.label}]: Split POS payment (+60 SAFE, +54 BANK with per-line [SUB:treas_]) and delete reversed both treasuries accurately`);
    }

    // =========================================================================
    // ITEM 4: Voucher Edit Allocation Cap (remaining + own saved allocation) in Legacy & RPC
    // =========================================================================
    console.log("\n=== ITEM 4: Receipt/payment edit allocation cap (500 on 912 invoice -> edit to 600 allowed, 913 rejected) ===");
    for (const mode of [
      { label: "legacy", sch: legacySchema, pid: prodA.legacy.data.id, cid: cust1.legacy.data.id, sid: supp1.legacy.data.id, run: execLegacy, runErr: execLegacyExpectErr },
      {
        label: "rpc",
        sch: rpcSchema,
        pid: prodA.rpc.data.id,
        cid: cust1.rpc.data.id,
        sid: supp1.rpc.data.id,
        run: execRpc,
        runErr: async (a, p) => {
          let failed = false;
          try {
            const res = await execRpc(a, p);
            if (!res?.success) failed = true;
          } catch {
            failed = true;
          }
          assert.strictEqual(failed, true, `[rpc] Expected error for action ${a}`);
        },
      },
    ]) {
      const capInv = await mode.run("create_sales_invoice", {
        organizationId: orgId, branchId, warehouseId: whId, date: today, dueDate: today,
        customerId: mode.cid, customerName: "عميل التطابق", invoiceType: "tax_invoice", paymentMethod: "credit",
        subtotal: 800, discountTotal: 0, taxTotal: 112, grandTotal: 912, paidAmount: 0, dueAmount: 912, status: "unpaid",
        items: [{ productId: mode.pid, productName: "صنف أ", sku: "SKU-A", quantity: 1, unitPrice: 800, costPrice: 100, taxRate: 14, taxAmount: 112, total: 912, warehouseId: whId }],
        clientRequestId: crypto.randomUUID(),
      });
      const capRcp = await mode.run("create_cash_receipt", {
        organizationId: orgId, branchId, date: today, treasuryAccountId: mainSafe.id,
        customerId: mode.cid, receivedFrom: "عميل التطابق", amount: 500,
        invoiceAllocations: [{ invoiceId: capInv.data.id, amount: 500 }],
        clientRequestId: crypto.randomUUID(),
      });
      await mode.run("update_cash_receipt", {
        id: capRcp.data.id, organizationId: orgId, branchId, date: today, treasuryAccountId: mainSafe.id,
        customerId: mode.cid, receivedFrom: "عميل التطابق", amount: 600,
        invoiceAllocations: [{ invoiceId: capInv.data.id, amount: 600 }],
      });
      const invAfter600 = await withPg(async (c) => {
        await c.query(`SET search_path TO "${mode.sch}", pg_temp`);
        return (await c.query(`SELECT paid_amount, due_amount FROM sales_invoices WHERE id = $1`, [capInv.data.id])).rows[0];
      });
      assert.strictEqual(Number(invAfter600.paid_amount), 600, `[${mode.label}] edit allocation 500->600 must persist paid=600`);
      assert.strictEqual(Number(invAfter600.due_amount), 312, `[${mode.label}] remaining due must be 312`);

      await mode.runErr("update_cash_receipt", {
        id: capRcp.data.id, organizationId: orgId, branchId, date: today, treasuryAccountId: mainSafe.id,
        customerId: mode.cid, receivedFrom: "عميل التطابق", amount: 913,
        invoiceAllocations: [{ invoiceId: capInv.data.id, amount: 913 }],
      });

      // Keep capRcp (+600) in mainSafe until after supplier payment tests (capPay needs >= 300)
      // Same edit cap check for supplier payment -> purchase_invoice (credit 400 -> pay 200 -> edit 300)
      const capPinv = await mode.run("create_purchase_invoice", {
        organizationId: orgId, branchId, warehouseId: whId, date: today, dueDate: today,
        supplierId: mode.sid, supplierName: "مورد التطابق", invoiceType: "tax_invoice", paymentMethod: "credit",
        subtotal: 400, discountTotal: 0, taxTotal: 0, grandTotal: 400, paidAmount: 0, dueAmount: 400, status: "unpaid",
        items: [{ productId: mode.pid, productName: "صنف أ", quantity: 4, unitCost: 100, taxRate: 0, taxAmount: 0, total: 400, warehouseId: whId }],
        clientRequestId: crypto.randomUUID(),
      });
      const capPay = await mode.run("create_cash_payment", {
        organizationId: orgId, branchId, date: today, treasuryAccountId: mainSafe.id,
        supplierId: mode.sid, paidTo: "مورد التطابق", amount: 200,
        invoiceAllocations: [{ invoiceId: capPinv.data.id, amount: 200 }],
        clientRequestId: crypto.randomUUID(),
      });
      await mode.run("update_cash_payment", {
        id: capPay.data.id, organizationId: orgId, branchId, date: today, treasuryAccountId: mainSafe.id,
        supplierId: mode.sid, paidTo: "مورد التطابق", amount: 300,
        invoiceAllocations: [{ invoiceId: capPinv.data.id, amount: 300 }],
      });
      const pinvAfter300 = await withPg(async (c) => {
        await c.query(`SET search_path TO "${mode.sch}", pg_temp`);
        return (await c.query(`SELECT paid_amount, due_amount FROM purchase_invoices WHERE id = $1`, [capPinv.data.id])).rows[0];
      });
      assert.strictEqual(Number(pinvAfter300.paid_amount), 300, `[${mode.label}] edit payment 200->300 must persist paid=300`);
      assert.strictEqual(Number(pinvAfter300.due_amount), 100, `[${mode.label}] remaining due must be 100`);

      await mode.runErr("update_cash_payment", {
        id: capPay.data.id, organizationId: orgId, branchId, date: today, treasuryAccountId: mainSafe.id,
        supplierId: mode.sid, paidTo: "مورد التطابق", amount: 401,
        invoiceAllocations: [{ invoiceId: capPinv.data.id, amount: 401 }],
      });

      await mode.run("delete_cash_payment", { id: capPay.data.id });
      await mode.run("delete_purchase_invoice", { id: capPinv.data.id });
      await mode.run("delete_cash_receipt", { id: capRcp.data.id });
      await mode.run("delete_sales_invoice", { id: capInv.data.id });
      console.log(`  PASS [${mode.label}]: Receipt (500->600/912) & Payment (200->300/400) edit caps passed cleanly`);
    }

    console.log("\nALL PARITY & 00014 LEGACY TRIGGER CHECKS PASSED WITH 0 DIFF!");
  } finally {
    TenantConnectionManager.getClientForCompany = origGetClientForCompany;
    await withPg(async (c) => {
      await c.query("SET search_path TO public").catch(() => {});
      await c.query(`DROP SCHEMA IF EXISTS "${legacySchema}" CASCADE`).catch(() => {});
      await c.query(`DROP SCHEMA IF EXISTS "${rpcSchema}" CASCADE`).catch(() => {});
    }).catch(() => {});
    await pgPool.end().catch(() => {});

    if (legacyCompanyId) {
      TenantConnectionManager.evictCompanyConnection(legacyCompanyId);
      const dir = path.join(ROOT, "data", "tenants", legacyCompanyId);
      if (fs.existsSync(dir)) {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
      }
    }
    CentralControlPlane.saveState(JSON.parse(savedRegistry));
  }
})().catch((err) => {
  console.error("PARITY HARNESS FAILED:", err);
  process.exit(1);
});
