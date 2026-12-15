#!/usr/bin/env node
/**
 * Repair script for Step 3:
 * Recalculates customers.current_balance, suppliers.current_balance, treasury_accounts.balance,
 * and accounts.balance across ALL registered tenants directly from posted `journal_lines`.
 *
 * Usage:
 *   node scripts/repair_balances_from_ledger.js --dry-run   (default; prints per-tenant diff without writing)
 *   node scripts/repair_balances_from_ledger.js --apply     (writes computed balances to each tenant DB)
 */

const fs = require("fs");
const path = require("path");
const ts = require("typescript");
const Module = require("module");

const ROOT = path.resolve(__dirname, "..");
const srcRoot = path.join(ROOT, "src");

for (const envName of [".env.production.local", ".env.local", ".env"]) {
  const envPath = path.join(ROOT, envName);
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

const crypto = require("crypto");
const { CentralControlPlane } = require("../src/lib/saas/control-plane.ts");
const { TenantConnectionManager } = require("../src/lib/saas/tenant-connection-manager.ts");
const { computeAllBalancesFromLedger } = require("../src/lib/server/ledger-balances.ts");
const { roundMoney } = require("../src/lib/money.ts");

async function main() {
  const applyMode = process.argv.includes("--apply");
  const tenantArg = (process.argv.find((a) => a.startsWith("--tenant=")) || "").slice("--tenant=".length).trim().toLowerCase();
  const schemaArg = (process.argv.find((a) => a.startsWith("--schema=")) || "").slice("--schema=".length).trim().toLowerCase();
  console.log(`=== Mokhalasa Balance Repair from Journal (${applyMode ? "APPLY MODE" : "DRY-RUN MODE"}) ===`);

  await CentralControlPlane.ensureReady(true);
  const diag = CentralControlPlane.getStorageDiagnostics();
  console.log(`Control Plane Storage: ${diag.mode} (centralSupabaseConfigured=${diag.centralSupabaseConfigured})\n`);
  const state = CentralControlPlane.getState();

  const companies = state.companies.filter((c) => {
    if (!tenantArg) return true;
    return (
      String(c.id).toLowerCase() === tenantArg ||
      String(c.companySlug || "").toLowerCase().includes(tenantArg) ||
      String(c.companyCode || "").toLowerCase().includes(tenantArg) ||
      String(c.companyName || "").toLowerCase().includes(tenantArg)
    );
  });

  for (const company of companies) {
    const dbReg = state.databaseRegistry.find((d) => d.companyId === company.id);
    console.log(`\n--------------------------------------------------`);
    console.log(`Tenant: ${company.companyName} (${company.companySlug} | ${company.id})`);
    console.log(`Connection: mode=${dbReg?.connectionMode || "unknown"}, schema=${schemaArg || dbReg?.schemaName || "public"}`);
    if (dbReg?.connectionMode === "isolated_tenant_partition" && !diag.centralSupabaseConfigured) {
      console.log(`  [WARNING] Using LOCAL JSON partition (CENTRAL_SUPABASE_URL is not configured in .env). For live schema_per_tenant DBs (e.g. tenant_el_nour), set CENTRAL_SUPABASE_URL & CENTRAL_SUPABASE_SERVICE_ROLE_KEY.`);
    }
    try {
      let client = TenantConnectionManager.getClientForCompany(company.id);
      if (schemaArg && process.env.CENTRAL_SUPABASE_URL && process.env.CENTRAL_SUPABASE_SERVICE_ROLE_KEY) {
        const { createClient } = require("@supabase/supabase-js");
        client = createClient(process.env.CENTRAL_SUPABASE_URL, process.env.CENTRAL_SUPABASE_SERVICE_ROLE_KEY, {
          db: { schema: schemaArg },
          auth: { autoRefreshToken: false, persistSession: false },
        });
      }
      const isMissingTableErr = (err) => {
        const msg = String(err?.message || err || "");
        return msg.includes("schema cache") || msg.includes("does not exist") || err?.code === "PGRST205" || err?.code === "42P01";
      };

      const safeFetch = async (table, cols, optional = false) => {
        const res = await client.from(table).select(cols);
        if (res?.error) {
          if (optional && isMissingTableErr(res.error)) return { data: [], error: null };
          throw new Error(`${table}: ${res.error.message || JSON.stringify(res.error)}`);
        }
        return res;
      };

      const [
        accountsRes,
        jeRes,
        jlRes,
        custRes,
        suppRes,
        trRes,
        salesRes,
        sretRes,
        purchRes,
        pretRes,
        rcpRes,
        payRes,
        chkRes,
      ] = await Promise.all([
        safeFetch("accounts", "*"),
        safeFetch("journal_entries", "id,entry_number,date,reference_type,reference_id,description,status"),
        safeFetch("journal_lines", "id,journal_entry_id,account_id,account_code,debit,credit,description"),
        safeFetch("customers", "id,code,name_ar,name_en,current_balance"),
        safeFetch("suppliers", "id,code,name_ar,name_en,current_balance"),
        safeFetch("treasury_accounts", "id,code,name_ar,type,gl_account_id,balance,is_default"),
        safeFetch("sales_invoices", "id,customer_id,treasury_account_id,notes").catch(() =>
          safeFetch("sales_invoices", "id,customer_id,notes")
        ),
        safeFetch("sales_returns", "id,customer_id,treasury_account_id", true),
        safeFetch("purchase_invoices", "id,supplier_id"),
        safeFetch("purchase_returns", "id,supplier_id,treasury_account_id", true),
        safeFetch("cash_receipts", "id,treasury_account_id,customer_id"),
        safeFetch("cash_payments", "id,treasury_account_id,supplier_id"),
        safeFetch("check_records", "id,customer_id,supplier_id,target_treasury_id,notes", true),
      ]);

      const computed = computeAllBalancesFromLedger({
        accounts: accountsRes.data || [],
        journalEntries: jeRes.data || [],
        journalLines: jlRes.data || [],
        customers: custRes.data || [],
        suppliers: suppRes.data || [],
        treasuryAccounts: trRes.data || [],
        salesInvoices: salesRes.data || [],
        salesReturns: sretRes.data || [],
        purchaseInvoices: purchRes.data || [],
        purchaseReturns: pretRes.data || [],
        cashReceipts: rcpRes.data || [],
        cashPayments: payRes.data || [],
        checks: chkRes.data || [],
      });

      const diffs = [];
      const auditInserts = [];
      const orgFallback = custRes.data?.[0]?.organization_id || suppRes.data?.[0]?.organization_id || accountsRes.data?.[0]?.organization_id || company.id;

      for (const c of custRes.data || []) {
        const stored = roundMoney(c.current_balance);
        const ledger = roundMoney(computed.customerBalances[c.id] ?? 0);
        if (Math.abs(stored - ledger) > 0.005) {
          diffs.push({ table: "customers", id: c.id, label: `${c.code} ${c.name_ar}`, stored, ledger });
          if (applyMode) {
            const { error: uErr } = await client.from("customers").update({ current_balance: ledger }).eq("id", c.id);
            if (uErr) throw uErr;
            auditInserts.push({
              id: crypto.randomUUID(),
              organization_id: orgFallback,
              user_name: "repair_balances_from_ledger",
              action: "update",
              entity_type: "customer",
              entity_id: c.id,
              details: JSON.stringify({ summary: `مزامنة رصيد العميل ${c.name_ar} مع الأستاذ`, before: { current_balance: stored }, after: { current_balance: ledger } }),
              created_at: new Date().toISOString(),
            });
          }
        }
      }

      for (const s of suppRes.data || []) {
        const stored = roundMoney(s.current_balance);
        const ledger = roundMoney(computed.supplierBalances[s.id] ?? 0);
        if (Math.abs(stored - ledger) > 0.005) {
          diffs.push({ table: "suppliers", id: s.id, label: `${s.code} ${s.name_ar}`, stored, ledger });
          if (applyMode) {
            const { error: uErr } = await client.from("suppliers").update({ current_balance: ledger }).eq("id", s.id);
            if (uErr) throw uErr;
            auditInserts.push({
              id: crypto.randomUUID(),
              organization_id: orgFallback,
              user_name: "repair_balances_from_ledger",
              action: "update",
              entity_type: "supplier",
              entity_id: s.id,
              details: JSON.stringify({ summary: `مزامنة رصيد المورد ${s.name_ar} مع الأستاذ`, before: { current_balance: stored }, after: { current_balance: ledger } }),
              created_at: new Date().toISOString(),
            });
          }
        }
      }

      for (const t of trRes.data || []) {
        const stored = roundMoney(t.balance);
        const ledger = roundMoney(computed.treasuryBalances[t.id] ?? 0);
        if (Math.abs(stored - ledger) > 0.005) {
          diffs.push({ table: "treasury_accounts", id: t.id, label: `${t.code || t.type} ${t.name_ar}`, stored, ledger });
          if (applyMode) {
            const { error: uErr } = await client.from("treasury_accounts").update({ balance: ledger }).eq("id", t.id);
            if (uErr) throw uErr;
            auditInserts.push({
              id: crypto.randomUUID(),
              organization_id: orgFallback,
              user_name: "repair_balances_from_ledger",
              action: "update",
              entity_type: "treasury_account",
              entity_id: t.id,
              details: JSON.stringify({ summary: `مزامنة رصيد الخزينة/البنك ${t.name_ar} مع الأستاذ`, before: { balance: stored }, after: { balance: ledger } }),
              created_at: new Date().toISOString(),
            });
          }
        }
      }

      for (const a of accountsRes.data || []) {
        const stored = roundMoney(a.balance);
        const ledger = roundMoney(computed.accountTotals[a.id]?.balance ?? 0);
        if (Math.abs(stored - ledger) > 0.005) {
          diffs.push({ table: "accounts", id: a.id, label: `${a.code} ${a.name_ar}`, stored, ledger });
          if (applyMode) {
            const { error: uErr } = await client.from("accounts").update({ balance: ledger }).eq("id", a.id);
            if (uErr) throw uErr;
            auditInserts.push({
              id: crypto.randomUUID(),
              organization_id: orgFallback,
              user_name: "repair_balances_from_ledger",
              action: "update",
              entity_type: "account",
              entity_id: a.id,
              details: JSON.stringify({ summary: `مزامنة رصيد الحساب ${a.code} ${a.name_ar} مع الأستاذ`, before: { balance: stored }, after: { balance: ledger } }),
              created_at: new Date().toISOString(),
            });
          }
        }
      }

      if (applyMode && auditInserts.length > 0) {
        const { error: aErr } = await client.from("audit_logs").insert(auditInserts);
        if (aErr) console.warn("  Audit log write notice:", aErr.message);
      }

      console.log(`Summary: Ledger AR=${computed.summary.totalLedgerAR} (Unattributed=${computed.summary.unattributedAR}), Ledger AP=${computed.summary.totalLedgerAP} (Unattributed=${computed.summary.unattributedAP}), Ledger Cash=${computed.summary.totalLedgerCash}`);
      if (diffs.length === 0) {
        console.log("  No discrepancies found.");
      } else {
        console.log(`  Found ${diffs.length} discrepancies (${applyMode ? "UPDATED" : "WOULD UPDATE"}):`);
        for (const d of diffs) {
          console.log(`    [${d.table}] ${d.label}: stored=${d.stored} -> ledger=${d.ledger}`);
        }
      }
    } catch (err) {
      console.error(`  Error inspecting tenant ${company.companySlug}:`, err.message || err);
    }
  }

  console.log("\nDone.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
