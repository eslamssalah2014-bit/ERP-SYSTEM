#!/usr/bin/env node
/**
 * Repair script for Step 4:
 * Audits Inventory value vs GL 1103001 across ALL registered tenants, identifies:
 *   1. Unposted opening stock (OB-*) movements with missing JE
 *   2. Incorrect COGS (5101001) stock adjustments (JV-ADJ-*)
 *   3. Unlinked manual / opening lines on Inventory GL (1103001)
 *
 * Prints proposed correcting entries per tenant.
 * Usage:
 *   node scripts/repair_inventory_gl.js --dry-run          (default; prints diff & proposed entries only)
 *   node scripts/repair_inventory_gl.js --apply --confirm  (requires BOTH flags to post correcting JEs)
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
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
const { roundMoney, addMoney, subMoney, mulMoney } = require("../src/lib/money.ts");

const r2 = (n) => roundMoney(n);

async function main() {
  const applyMode = process.argv.includes("--apply") && process.argv.includes("--confirm");
  const tenantArg = (process.argv.find((a) => a.startsWith("--tenant=")) || "").slice("--tenant=".length).trim().toLowerCase();
  const schemaArg = (process.argv.find((a) => a.startsWith("--schema=")) || "").slice("--schema=".length).trim().toLowerCase();
  console.log(`=== Mokhalasa Inventory vs GL Audit & Repair (${applyMode ? "APPLY MODE" : "DRY-RUN MODE"}) ===`);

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
      console.log(`  [WARNING] Using LOCAL JSON partition (CENTRAL_SUPABASE_URL is not configured in .env).`);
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

      const [accsRes, prodRes, stockRes, smRes, jeRes, jlRes] = await Promise.all([
        client.from("accounts").select("*"),
        client.from("products").select("id,sku,name_ar,cost_price"),
        client.from("product_warehouse_stock").select("product_id,warehouse_id,quantity"),
        client.from("stock_movements").select("id,product_id,movement_type,reference_id,reference_number,date,quantity,unit_cost,total_cost,notes"),
        client.from("journal_entries").select("id,entry_number,date,reference_type,reference_id,description,status,organization_id,branch_id"),
        client.from("journal_lines").select("id,journal_entry_id,account_id,account_code,account_name,debit,credit,description"),
      ]);
      for (const r of [accsRes, prodRes, stockRes, smRes, jeRes, jlRes]) {
        if (r?.error) throw new Error(r.error.message || JSON.stringify(r.error));
      }

      const accounts = accsRes.data || [];
      const products = prodRes.data || [];
      const stockRows = stockRes.data || [];
      const movements = smRes.data || [];
      const jes = jeRes.data || [];
      const lines = jlRes.data || [];

      const invAcc = accounts.find((a) => a.code === "1103001" || a.code === "1103" || a.code === "1130");
      const invAccIds = new Set(accounts.filter((a) => a.code === "1103001" || a.code === "1103" || a.code === "1130").map((a) => a.id));
      const cogsAcc = accounts.find((a) => a.code === "5101001" || a.code === "5101");
      const eqAcc = accounts.find((a) => a.code === "3102001" || a.code === "3102" || a.code === "3101001" || a.code === "3101") || accounts.find((a) => a.type === "equity");

      const prodMap = new Map(products.map((p) => [p.id, p]));
      const jeMap = new Map(jes.map((j) => [j.id, j]));

      // 1. Item-level stock value
      const qtyByProd = new Map();
      for (const s of stockRows) {
        qtyByProd.set(s.product_id, (qtyByProd.get(s.product_id) || 0) + (Number(s.quantity) || 0));
      }
      let totalItemValue = 0;
      for (const p of products) {
        const qty = qtyByProd.get(p.id) || 0;
        totalItemValue = addMoney(totalItemValue, mulMoney(qty, roundMoney(p.cost_price)));
      }
      totalItemValue = r2(totalItemValue);

      // 2. GL 1103001 balance + suspicious entries
      let glDr = 0;
      let glCr = 0;
      const unlinkedLines = [];
      for (const l of lines) {
        const je = jeMap.get(l.journal_entry_id);
        if (!je || je.status === "draft" || je.status === "cancelled") continue;
        const c = String(l.account_code || "");
        if (!invAccIds.has(l.account_id) && c !== "1103001" && c !== "1103" && c !== "1130") continue;
        const dr = roundMoney(l.debit);
        const cr = roundMoney(l.credit);
        glDr = addMoney(glDr, dr);
        glCr = addMoney(glCr, cr);

        const refType = String(je.reference_type || "manual");
        const isLinkedType = ["opening_balance", "adjustment", "sales_invoice", "sales_return", "purchase_invoice", "purchase_return"].includes(refType);
        if (!isLinkedType && !/\[ITEM:[^\]]+\]/.test(`${l.description || ""} ${je.description || ""}`) && (dr > 0 || cr > 0)) {
          unlinkedLines.push({ entryNumber: je.entry_number, date: je.date, referenceType: refType, debit: dr, credit: cr, description: l.description || je.description });
        }
      }
      const glInvBalance = r2(glDr - glCr);
      const diff = r2(totalItemValue - glInvBalance);

      // 3. Unposted OB-* opening stock movements
      const jeRefIds = new Set(jes.map((j) => j.reference_id).filter(Boolean));
      const obMovs = movements.filter((m) => m.movement_type === "opening_balance" || String(m.reference_number || "").startsWith("OB-"));
      const unpostedOB = obMovs.filter((m) => {
        const val = Math.abs(Number(m.total_cost) || Number(m.quantity) * (Number(prodMap.get(m.product_id)?.cost_price) || 0));
        return val > 0 && !jeRefIds.has(m.product_id) && !jeRefIds.has(m.id);
      });

      // 4. Adjustments that hit COGS 5101001 incorrectly
      const badCogsAdj = [];
      for (const je of jes) {
        if (je.reference_type !== "adjustment" && !String(je.entry_number || "").startsWith("JV-ADJ-")) continue;
        const jLines = lines.filter((l) => l.journal_entry_id === je.id);
        const cogsLine = jLines.find((l) => l.account_code === "5101001" || (cogsAcc && l.account_id === cogsAcc.id));
        if (cogsLine) {
          badCogsAdj.push({ entryNumber: je.entry_number, date: je.date, debit: Number(cogsLine.debit) || 0, credit: Number(cogsLine.credit) || 0 });
        }
      }

      console.log(`  Item Valuation = ${totalItemValue} | GL ${invAcc?.code || "1103001"} = ${glInvBalance} | Difference = ${diff}`);
      console.log(`  Unposted OB stock movements: ${unpostedOB.length} (value = ${r2(unpostedOB.reduce((s, m) => s + Math.abs(Number(m.total_cost) || Number(m.quantity) * (Number(prodMap.get(m.product_id)?.cost_price) || 0)), 0))})`);
      console.log(`  Adjustments hitting COGS 5101001 wrongly: ${badCogsAdj.length}`);
      for (const b of badCogsAdj) {
        console.log(`    - ${b.entryNumber} (${b.date}): COGS dr=${b.debit} cr=${b.credit}`);
      }
      console.log(`  Unlinked manual/opening JE lines on 1103001: ${unlinkedLines.length}`);
      for (const u of unlinkedLines) {
        console.log(`    - ${u.entryNumber} [${u.referenceType}] (${u.date}): dr=${u.debit} cr=${u.credit} | ${u.description}`);
      }

      if (Math.abs(diff) > 0.01 && invAcc && eqAcc) {
        const isPos = diff > 0;
        const absDiff = Math.abs(diff);
        console.log(`  PROPOSED CORRECTING ENTRY (${applyMode ? "POSTING NOW" : "PREVIEW ONLY — run with --apply --confirm to post"}):`);
        console.log(`    ${isPos ? "Dr" : "Cr"} ${invAcc.code} ${invAcc.name_ar}: ${absDiff}`);
        console.log(`    ${isPos ? "Cr" : "Dr"} ${eqAcc.code} ${eqAcc.name_ar}: ${absDiff}`);

        if (applyMode) {
          const jeId = crypto.randomUUID();
          const orgId = company.id;
          const today = new Date().toISOString().split("T")[0];
          const { data: branchRow } = await client.from("branches").select("id").limit(1).maybeSingle();
          const branchId = branchRow?.id || jes[0]?.branch_id || null;
          await client.from("journal_entries").insert([{
            id: jeId,
            organization_id: jes[0]?.organization_id || orgId,
            branch_id: branchId,
            entry_number: `JV-RECON-INV-${Date.now().toString().slice(-5)}`,
            date: today,
            reference_type: "adjustment",
            description: `قيد تسوية ومطابقة المخزون مع الأستاذ العام (فرق ${diff})`,
            total_debit: absDiff,
            total_credit: absDiff,
            is_balanced: true,
            status: "posted",
            created_by: "repair_inventory_gl",
          }]);
          await client.from("journal_lines").insert([
            {
              id: crypto.randomUUID(),
              journal_entry_id: jeId,
              account_id: invAcc.id,
              account_code: invAcc.code,
              account_name: invAcc.name_ar,
              debit: isPos ? absDiff : 0,
              credit: isPos ? 0 : absDiff,
              description: "تسوية رصيد حساب المخزون ليطابق تقييم الأصناف",
            },
            {
              id: crypto.randomUUID(),
              journal_entry_id: jeId,
              account_id: eqAcc.id,
              account_code: eqAcc.code,
              account_name: eqAcc.name_ar,
              debit: isPos ? 0 : absDiff,
              credit: isPos ? absDiff : 0,
              description: "تسوية فروق مطابقة المخزون بالأرصدة الافتتاحية",
            },
          ]);
          console.log("    -> Correcting entry posted.");
        }
      } else {
        console.log("  No inventory vs GL discrepancy.");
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
