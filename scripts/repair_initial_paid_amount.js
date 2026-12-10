#!/usr/bin/env node
/**
 * Backfill script for `initial_paid_amount` on `sales_invoices` and `purchase_invoices`:
 *
 * - For every tenant, inspects every invoice where `initial_paid_amount = 0` (excluding draft / cancelled / quotation / purchase_order):
 *   1) If `sales_invoices.notes` contains `[POSPAY:...]`:
 *      Computes initial_paid_amount = sum of cash/card `paymentSplits` amounts (or `grand_total` if `paymentMethod` is `cash`/`card` without splits),
 *      rounded to 2 decimals and capped at `grand_total`.
 *   2) Non-POS `sales_invoices` paid at creation (no cash/card POSPAY splits):
 *      Derives from `journal_lines` cash/bank debits (`1101*`) on the invoice's own JE, OR `paid_amount` / `status='paid'` when zero voucher allocations exist.
 *   3) `purchase_invoices` paid at creation:
 *      Derives from `paid_amount` (or `grand_total` when `status='paid'` and `paid_amount=0`) when zero voucher allocations exist.
 *
 * Never mutates `notes`. Idempotent. Dry-run by default.
 *
 * Usage:
 *   node scripts/repair_initial_paid_amount.js --dry-run
 *   node scripts/repair_initial_paid_amount.js --apply --confirm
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
const {
  roundMoney,
  sumMoney,
  addMoney,
  extractTaggedJson,
} = require("../src/lib/money.ts");
const { extractLegacyAllocTagFromNotes } = require("../src/lib/server/posting-validators.ts");

function derivePosPayInitialPaid(inv) {
  const grandTotal = Math.max(0, roundMoney(inv.grand_total || 0));
  const parsed = extractTaggedJson(inv.notes, "POSPAY");
  if (!parsed || typeof parsed !== "object") {
    return { hasPosPayTag: false, amount: 0, paymentMethod: null };
  }
  const splits = Array.isArray(parsed.paymentSplits) ? parsed.paymentSplits : [];
  if (splits.length > 0) {
    const paidFromSplits = sumMoney(
      splits
        .filter((sp) => sp?.method === "cash" || sp?.method === "card")
        .map((sp) => roundMoney(sp?.amount || 0))
    );
    return {
      hasPosPayTag: true,
      amount: Math.min(grandTotal, Math.max(0, paidFromSplits)),
      paymentMethod: parsed.paymentMethod || null,
    };
  }
  if (parsed.paymentMethod === "cash" || parsed.paymentMethod === "card") {
    return {
      hasPosPayTag: true,
      amount: grandTotal,
      paymentMethod: parsed.paymentMethod,
    };
  }
  return {
    hasPosPayTag: true,
    amount: 0,
    paymentMethod: parsed.paymentMethod || null,
  };
}

function collectAllocSumsByInvoice(voucherRows, dbAllocs, kind) {
  const sums = new Map();
  const seenVoucherIds = new Set();

  for (const a of dbAllocs || []) {
    const vt = String(a.voucher_type || "");
    if (kind === "sales" && vt !== "cash_receipt" && vt !== "receipt") continue;
    if (kind === "purchase" && vt !== "cash_payment" && vt !== "payment") continue;
    if (!a.invoice_id) continue;
    const amt = roundMoney(a.amount || 0);
    if (amt > 0) {
      sums.set(a.invoice_id, addMoney(sums.get(a.invoice_id) || 0, amt));
      seenVoucherIds.add(a.voucher_id);
    }
  }

  for (const v of voucherRows || []) {
    if (seenVoucherIds.has(v.id)) continue;
    const legacy = extractLegacyAllocTagFromNotes(v.notes);
    for (const al of legacy || []) {
      if (!al?.invoiceId) continue;
      const amt = roundMoney(al.amount || 0);
      if (amt > 0) {
        sums.set(al.invoiceId, addMoney(sums.get(al.invoiceId) || 0, amt));
      }
    }
  }

  return sums;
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
    `=== Mokhalasa Backfill: initial_paid_amount (${applyMode ? "APPLY MODE" : "DRY-RUN MODE"}) ===`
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

  let totalPosBackfills = 0;
  let totalNonPosSalesBackfills = 0;
  let totalPurchaseBackfills = 0;

  for (const company of companies) {
    const dbReg = state.databaseRegistry.find((d) => d.companyId === company.id);
    console.log(`\n--------------------------------------------------`);
    console.log(`Tenant: ${company.companyName} (${company.companySlug} | ${company.id})`);
    console.log(`Schema: ${dbReg?.schemaName || "local"} | Version: ${dbReg?.schemaVersion || "unknown"}`);

    try {
      const client = TenantConnectionManager.getClientForCompany(company.id);

      const [salesRes, purchRes, rcpRes, payRes, allocRes, jeRes, jlRes] = await Promise.all([
        client.from("sales_invoices").select("id,invoice_number,date,grand_total,paid_amount,initial_paid_amount,status,notes"),
        client.from("purchase_invoices").select("id,invoice_number,date,grand_total,paid_amount,initial_paid_amount,status,notes"),
        client.from("cash_receipts").select("id,notes"),
        client.from("cash_payments").select("id,notes"),
        client.from("voucher_allocations").select("*"),
        client.from("journal_entries").select("id,reference_type,reference_id,status").eq("reference_type", "sales_invoice"),
        client.from("journal_lines").select("journal_entry_id,account_code,debit"),
      ]);

      for (const [label, res] of [
        ["sales_invoices", salesRes],
        ["purchase_invoices", purchRes],
        ["cash_receipts", rcpRes],
        ["cash_payments", payRes],
        ["voucher_allocations", allocRes],
        ["journal_entries", jeRes],
        ["journal_lines", jlRes],
      ]) {
        if (res.error) throw new Error(`${label}: ${res.error.message}`);
      }

      const salesAllocSums = collectAllocSumsByInvoice(rcpRes.data, allocRes.data, "sales");
      const purchAllocSums = collectAllocSumsByInvoice(payRes.data, allocRes.data, "purchase");

      // Map sales_invoice_id -> sum of cash/bank debits (1101*) posted directly by the sales invoice JE
      const jeIdToInvId = new Map();
      for (const je of jeRes.data || []) {
        if (je.status === "cancelled" || !je.reference_id) continue;
        jeIdToInvId.set(je.id, je.reference_id);
      }
      const cashDebitBySalesInv = new Map();
      for (const jl of jlRes.data || []) {
        const invId = jeIdToInvId.get(jl.journal_entry_id);
        if (!invId) continue;
        if (String(jl.account_code || "").startsWith("1101") && Number(jl.debit || 0) > 0) {
          cashDebitBySalesInv.set(
            invId,
            addMoney(cashDebitBySalesInv.get(invId) || 0, roundMoney(jl.debit))
          );
        }
      }

      const posUpdates = [];
      const nonPosSalesUpdates = [];
      const purchaseUpdates = [];

      for (const inv of salesRes.data || []) {
        const status = String(inv.status || "unpaid");
        if (status === "draft" || status === "cancelled") continue;
        if (String(inv.notes || "").includes("[TYPE:quotation]")) continue;
        if (roundMoney(inv.initial_paid_amount || 0) > 0) continue;

        const grandTotal = Math.max(0, roundMoney(inv.grand_total || 0));
        if (grandTotal <= 0) continue;

        const posInfo = derivePosPayInitialPaid(inv);
        if (posInfo.hasPosPayTag) {
          if (posInfo.amount > 0) {
            posUpdates.push({
              id: inv.id,
              invoiceNumber: inv.invoice_number,
              grandTotal,
              oldInitialPaid: roundMoney(inv.initial_paid_amount || 0),
              newInitialPaid: posInfo.amount,
              source: `[POSPAY:${posInfo.paymentMethod || "splits"}]`,
            });
          }
          continue;
        }

        // Non-POS sales invoice without [POSPAY:...] tag
        const jeCash = Math.min(grandTotal, roundMoney(cashDebitBySalesInv.get(inv.id) || 0));
        const allocSum = roundMoney(salesAllocSums.get(inv.id) || 0);
        const storedPaid = roundMoney(inv.paid_amount || 0);
        let derived = 0;
        let sourceField = "";

        if (jeCash > 0) {
          derived = jeCash;
          sourceField = "journal_lines (1101* debit on sales_invoice JE)";
        } else if (allocSum === 0 && (storedPaid > 0 || status === "paid")) {
          derived = Math.min(grandTotal, storedPaid > 0 ? storedPaid : grandTotal);
          sourceField = storedPaid > 0 ? "sales_invoices.paid_amount (0 allocations)" : "sales_invoices.status='paid' (0 allocations)";
        }

        if (derived > 0) {
          nonPosSalesUpdates.push({
            id: inv.id,
            invoiceNumber: inv.invoice_number,
            grandTotal,
            oldInitialPaid: roundMoney(inv.initial_paid_amount || 0),
            newInitialPaid: derived,
            source: sourceField,
          });
        }
      }

      for (const pinv of purchRes.data || []) {
        const status = String(pinv.status || "unpaid");
        if (status === "draft" || status === "cancelled") continue;
        if (String(pinv.notes || "").includes("[TYPE:purchase_order]")) continue;
        if (roundMoney(pinv.initial_paid_amount || 0) > 0) continue;

        const grandTotal = Math.max(0, roundMoney(pinv.grand_total || 0));
        if (grandTotal <= 0) continue;

        const allocSum = roundMoney(purchAllocSums.get(pinv.id) || 0);
        const storedPaid = roundMoney(pinv.paid_amount || 0);
        if (allocSum === 0 && (storedPaid > 0 || status === "paid")) {
          const derived = Math.min(grandTotal, storedPaid > 0 ? storedPaid : grandTotal);
          const sourceField =
            storedPaid > 0
              ? "purchase_invoices.paid_amount (0 allocations)"
              : "purchase_invoices.status='paid' (0 allocations)";
          purchaseUpdates.push({
            id: pinv.id,
            invoiceNumber: pinv.invoice_number,
            grandTotal,
            oldInitialPaid: roundMoney(pinv.initial_paid_amount || 0),
            newInitialPaid: derived,
            source: sourceField,
          });
        }
      }

      console.log(`  POS / [POSPAY] sales invoices to backfill: ${posUpdates.length}`);
      for (const u of posUpdates) {
        console.log(
          `    - [sales] ${u.invoiceNumber}: initial_paid_amount ${u.oldInitialPaid.toFixed(2)} -> ${u.newInitialPaid.toFixed(2)} (grandTotal=${u.grandTotal.toFixed(2)}, source=${u.source})`
        );
      }

      console.log(`  Non-POS sales invoices paid at creation to backfill: ${nonPosSalesUpdates.length}`);
      for (const u of nonPosSalesUpdates) {
        console.log(
          `    - [sales-non-pos] ${u.invoiceNumber}: initial_paid_amount ${u.oldInitialPaid.toFixed(2)} -> ${u.newInitialPaid.toFixed(2)} (grandTotal=${u.grandTotal.toFixed(2)}, source=${u.source})`
        );
      }

      console.log(`  Purchase invoices paid at creation to backfill: ${purchaseUpdates.length}`);
      for (const u of purchaseUpdates) {
        console.log(
          `    - [purchase] ${u.invoiceNumber}: initial_paid_amount ${u.oldInitialPaid.toFixed(2)} -> ${u.newInitialPaid.toFixed(2)} (grandTotal=${u.grandTotal.toFixed(2)}, source=${u.source})`
        );
      }

      if (applyMode) {
        for (const u of [...posUpdates, ...nonPosSalesUpdates]) {
          const { error: upErr } = await client
            .from("sales_invoices")
            .update({ initial_paid_amount: u.newInitialPaid })
            .eq("id", u.id);
          if (upErr) throw new Error(`sales_invoices update ${u.invoiceNumber}: ${upErr.message}`);
        }
        for (const u of purchaseUpdates) {
          const { error: upErr } = await client
            .from("purchase_invoices")
            .update({ initial_paid_amount: u.newInitialPaid })
            .eq("id", u.id);
          if (upErr) throw new Error(`purchase_invoices update ${u.invoiceNumber}: ${upErr.message}`);
        }
      }

      totalPosBackfills += posUpdates.length;
      totalNonPosSalesBackfills += nonPosSalesUpdates.length;
      totalPurchaseBackfills += purchaseUpdates.length;
    } catch (err) {
      console.error(`  [ERROR] Failed on tenant ${company.companySlug}:`, err?.message || err);
    }
  }

  console.log(`\n==================================================`);
  console.log(
    `Summary (${applyMode ? "APPLIED" : "DRY-RUN"}): POS/POSPAY=${totalPosBackfills}, non-POS sales=${totalNonPosSalesBackfills}, purchase=${totalPurchaseBackfills}.`
  );
  if (!applyMode && (totalPosBackfills + totalNonPosSalesBackfills + totalPurchaseBackfills > 0)) {
    console.log("Re-run with --apply --confirm only after explicit user approval.");
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
