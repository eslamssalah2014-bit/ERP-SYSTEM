#!/usr/bin/env node
/**
 * Repair script for N5:
 * Finds any posted or draft `journal_lines` referencing a parent (non-leaf) account
 * (for example group account `3101` instead of leaf `3101001`) and moves them to the
 * appropriate active leaf account.
 *
 * Usage:
 *   node scripts/repair_non_leaf_journal_lines.js --dry-run          (default: read-only diff)
 *   node scripts/repair_non_leaf_journal_lines.js --apply --confirm  (requires BOTH flags to mutate DB)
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

const { CentralControlPlane } = require("../src/lib/saas/control-plane.ts");
const { TenantConnectionManager } = require("../src/lib/saas/tenant-connection-manager.ts");
const { roundMoney } = require("../src/lib/money.ts");
const {
  isLeafAccount,
  resolveOpeningEquityAccount,
} = require("../src/lib/server/posting-validators.ts");

function resolveTargetLeaf(parentAcc, entry, allAccounts) {
  const code = String(parentAcc?.code || "");
  if (
    code === "3101" ||
    code === "3" ||
    code === "31" ||
    String(entry?.reference_type || "") === "opening_balance"
  ) {
    const openingLeaf = resolveOpeningEquityAccount(allAccounts);
    if (openingLeaf) return openingLeaf;
  }

  const descendants = allAccounts
    .filter((a) => {
      if (!a || a.id === parentAcc.id) return false;
      const aCode = String(a.code || "");
      const isChild =
        String(a.parent_id || a.parentId || "") === String(parentAcc.id) ||
        (code && aCode.startsWith(code) && aCode.length > code.length);
      return isChild && isLeafAccount(a, allAccounts);
    })
    .sort((a, b) => String(a.code || "").localeCompare(String(b.code || "")));

  return descendants[0] || null;
}

async function main() {
  const applyRequested = process.argv.includes("--apply");
  const confirmed = process.argv.includes("--confirm");
  const applyMode = applyRequested && confirmed;

  if (applyRequested && !confirmed) {
    console.error("REFUSED: --apply requires explicit --confirm flag.");
    process.exit(1);
  }

  const tenantArg = (process.argv.find((a) => a.startsWith("--tenant=")) || "")
    .slice("--tenant=".length)
    .trim()
    .toLowerCase();

  console.log(
    `=== Mokhalasa N5 Repair: Non-Leaf Journal Lines (${applyMode ? "APPLY MODE" : "DRY-RUN MODE"}) ===`
  );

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

  if (companies.length === 0) {
    console.log("No tenants registered in Control Plane (0 companies). Nothing to inspect.");
    return;
  }

  let totalLinesFound = 0;

  for (const company of companies) {
    const dbReg = state.databaseRegistry.find((d) => d.companyId === company.id);
    console.log(`\n--------------------------------------------------`);
    console.log(`Tenant: ${company.companyName} (${company.companySlug} | ${company.id})`);
    console.log(`Schema: ${dbReg?.schemaName || "local"} | Version: ${dbReg?.schemaVersion || "unknown"}`);

    try {
      const client = TenantConnectionManager.getClientForCompany(company.id);
      const [accRes, jeRes, jlRes] = await Promise.all([
        client.from("accounts").select("id,code,name_ar,name_en,parent_id,type,level,is_active"),
        client.from("journal_entries").select("id,entry_number,date,reference_type,reference_id,status"),
        client.from("journal_lines").select("id,journal_entry_id,account_id,account_code,debit,credit,description"),
      ]);

      if (accRes.error) throw new Error(`accounts: ${accRes.error.message}`);
      if (jeRes.error) throw new Error(`journal_entries: ${jeRes.error.message}`);
      if (jlRes.error) throw new Error(`journal_lines: ${jlRes.error.message}`);

      const accounts = accRes.data || [];
      const accById = new Map(accounts.map((a) => [a.id, a]));
      const accByCode = new Map(accounts.map((a) => [String(a.code || ""), a]));
      const jeById = new Map((jeRes.data || []).map((j) => [j.id, j]));

      const lineFixes = [];
      for (const jl of jlRes.data || []) {
        const acc = accById.get(jl.account_id) || accByCode.get(String(jl.account_code || ""));
        if (!acc) continue;
        if (isLeafAccount(acc, accounts)) continue;

        const je = jeById.get(jl.journal_entry_id);
        const target = resolveTargetLeaf(acc, je, accounts);
        lineFixes.push({
          lineId: jl.id,
          entryNumber: je?.entry_number || jl.journal_entry_id,
          entryDate: je?.date || "",
          referenceType: je?.reference_type || "",
          fromAccountId: acc.id,
          fromAccountCode: acc.code,
          fromAccountName: acc.name_ar,
          toAccountId: target?.id || null,
          toAccountCode: target?.code || null,
          toAccountName: target?.name_ar || null,
          debit: roundMoney(Number(jl.debit || 0)),
          credit: roundMoney(Number(jl.credit || 0)),
        });
      }

      console.log(`  Non-leaf journal lines found: ${lineFixes.length}`);
      for (const f of lineFixes) {
        console.log(
          `    - ${f.entryNumber} (${f.entryDate}) [${f.fromAccountCode} ${f.fromAccountName}] -> [${
            f.toAccountCode || "UNRESOLVED"
          } ${f.toAccountName || ""}] Dr=${f.debit} Cr=${f.credit}`
        );
      }

      if (applyMode && lineFixes.length > 0) {
        for (const f of lineFixes) {
          if (!f.toAccountId || !f.toAccountCode) {
            throw new Error(`Cannot resolve leaf account for ${f.entryNumber} (${f.fromAccountCode})`);
          }
          const { error: upErr } = await client
            .from("journal_lines")
            .update({
              account_id: f.toAccountId,
              account_code: f.toAccountCode,
            })
            .eq("id", f.lineId);
          if (upErr) throw new Error(`journal_lines update ${f.lineId}: ${upErr.message}`);
        }
      }

      totalLinesFound += lineFixes.length;
    } catch (err) {
      console.error(`  [ERROR] Failed on tenant ${company.companySlug}:`, err?.message || err);
    }
  }

  console.log(`\n==================================================`);
  console.log(`Summary (${applyMode ? "APPLIED" : "DRY-RUN"}): ${totalLinesFound} non-leaf journal lines detected.`);
  if (!applyMode && totalLinesFound > 0) {
    console.log("Re-run with --apply --confirm only after explicit user approval.");
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
