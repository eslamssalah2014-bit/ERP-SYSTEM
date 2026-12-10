#!/usr/bin/env node
/**
 * Repair script for N3 & UI 1:
 * 1) Migrates legacy `[ALLOC:[...]]` tags out of cash_receipts.notes / cash_payments.notes
 *    into the `voucher_allocations` table (capping allocations if sum > voucher.amount)
 *    and strips `[ALLOC:...]` tags from notes.
 * 2) Recomputes `returned_amount`, `paid_amount`, `due_amount`, and `status` for every
 *    sales_invoice and purchase_invoice across all tenants from `voucher_allocations` + returns.
 *
 * Usage:
 *   node scripts/repair_voucher_allocations.js --dry-run          (default: read-only diff)
 *   node scripts/repair_voucher_allocations.js --apply --confirm  (requires BOTH flags to mutate DB)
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
const { roundMoney, addMoney, subMoney } = require("../src/lib/money.ts");
const {
  extractLegacyAllocTagFromNotes,
  stripAllocTagFromNotes,
  calculateInvoiceFinancialState,
  extractInitialPaidOnInvoice,
} = require("../src/lib/server/posting-validators.ts");

function isMissingTableErr(err) {
  const msg = String(err?.message || err || "");
  if (msg.toLowerCase().includes("column ")) return false;
  return (
    msg.includes("schema cache") ||
    msg.includes("relation ") && msg.includes("does not exist") ||
    err?.code === "PGRST205" ||
    err?.code === "42P01"
  );
}

async function safeFetch(client, table, cols, optional = false) {
  const res = await client.from(table).select(cols);
  if (res?.error) {
    if (optional && isMissingTableErr(res.error)) return { data: [], tableMissing: true };
    throw new Error(`${table}: ${res.error.message || JSON.stringify(res.error)}`);
  }
  return { data: res.data || [], tableMissing: false };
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
    `=== Mokhalasa N3 Repair: Voucher Allocations & Invoice Status (${applyMode ? "APPLY MODE" : "DRY-RUN MODE"}) ===`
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

  let totalVouchersMigrated = 0;
  let totalInvoicesChanged = 0;

  for (const company of companies) {
    const dbReg = state.databaseRegistry.find((d) => d.companyId === company.id);
    console.log(`\n--------------------------------------------------`);
    console.log(`Tenant: ${company.companyName} (${company.companySlug} | ${company.id})`);
    console.log(`Schema: ${dbReg?.schemaName || "local"} | Version: ${dbReg?.schemaVersion || "unknown"}`);

    try {
      const client = TenantConnectionManager.getClientForCompany(company.id);

      const [
        rcpRes,
        payRes,
        allocRes,
        salesRes,
        purchRes,
        sretRes,
        pretRes,
      ] = await Promise.all([
        safeFetch(client, "cash_receipts", "id,organization_id,receipt_number,amount,notes,customer_id"),
        safeFetch(client, "cash_payments", "id,organization_id,payment_number,amount,notes,supplier_id"),
        safeFetch(client, "voucher_allocations", "id,organization_id,voucher_type,voucher_id,invoice_id,invoice_number,amount", true),
        safeFetch(client, "sales_invoices", "*"),
        safeFetch(client, "purchase_invoices", "*"),
        safeFetch(client, "sales_returns", "id,original_invoice_id,grand_total,status", true),
        safeFetch(client, "purchase_returns", "id,original_invoice_id,grand_total,status", true),
      ]);

      const salesInvById = new Map((salesRes.data || []).map((inv) => [inv.id, inv]));
      const purchInvById = new Map((purchRes.data || []).map((inv) => [inv.id, inv]));

      const existingAllocs = allocRes.data;
      const allocsByVoucher = new Map();
      for (const a of existingAllocs) {
        const key = `${a.voucher_type}:${a.voucher_id}`;
        if (!allocsByVoucher.has(key)) allocsByVoucher.set(key, []);
        allocsByVoucher.get(key).push(a);
      }

      const voucherChanges = [];
      const effectiveAllocations = [...existingAllocs];

      const scanVouchers = (rows, voucherType, numberField, invMap) => {
        for (const v of rows) {
          const legacyAllocs = extractLegacyAllocTagFromNotes(v.notes);
          const cleanedNotes = stripAllocTagFromNotes(v.notes);
          const hasTag = String(v.notes || "").includes("[ALLOC:");
          if (!hasTag && legacyAllocs.length === 0) continue;

          const existingForV = allocsByVoucher.get(`${voucherType}:${v.id}`) || [];
          let remainingBudget = roundMoney(Number(v.amount || 0));
          const normalizedToInsert = [];

          if (existingForV.length === 0 && legacyAllocs.length > 0 && v.status !== "cancelled") {
            for (const al of legacyAllocs) {
              const reqAmt = roundMoney(Number(al.amount || 0));
              if (reqAmt <= 0 || remainingBudget <= 0) continue;
              const capped = roundMoney(Math.min(reqAmt, remainingBudget));
              remainingBudget = subMoney(remainingBudget, capped);
              const matchedInv = invMap.get(al.invoiceId);
              const orgId = v.organization_id || matchedInv?.organization_id || company.id;
              normalizedToInsert.push({
                id: crypto.randomUUID(),
                organization_id: orgId,
                voucher_type: voucherType,
                voucher_id: v.id,
                invoice_id: al.invoiceId,
                invoice_number: matchedInv?.invoice_number || al.invoiceNumber || null,
                amount: capped,
                cappedFrom: capped < reqAmt ? reqAmt : null,
              });
            }
          }

          effectiveAllocations.push(...normalizedToInsert);
          voucherChanges.push({
            voucherType,
            voucherId: v.id,
            voucherNumber: v[numberField],
            voucherAmount: roundMoney(Number(v.amount || 0)),
            inserts: normalizedToInsert,
            cleanedNotes,
          });
        }
      };

      scanVouchers(rcpRes.data, "cash_receipt", "receipt_number", salesInvById);
      scanVouchers(payRes.data, "cash_payment", "payment_number", purchInvById);

      console.log(`  Legacy [ALLOC:...] vouchers found: ${voucherChanges.length}`);
      for (const vc of voucherChanges) {
        const totalIns = roundMoney(vc.inserts.reduce((s, x) => addMoney(s, x.amount), 0));
        console.log(
          `    - ${vc.voucherType} ${vc.voucherNumber} (amt=${vc.voucherAmount}): insert=${vc.inserts.length} rows (${totalIns}), clean notes="${vc.cleanedNotes || ""}"`
        );
      }

      if (applyMode && voucherChanges.length > 0) {
        if (allocRes.tableMissing) {
          throw new Error("voucher_allocations table missing; apply migration 00012 first.");
        }
        for (const vc of voucherChanges) {
          if (vc.inserts.length > 0) {
            const payload = vc.inserts.map(({ cappedFrom, ...row }) => row);
            const { error: insErr } = await client.from("voucher_allocations").insert(payload);
            if (insErr) throw new Error(`voucher_allocations insert: ${insErr.message}`);
          }
          const table = vc.voucherType === "cash_receipt" ? "cash_receipts" : "cash_payments";
          const { error: upErr } = await client
            .from(table)
            .update({ notes: vc.cleanedNotes })
            .eq("id", vc.voucherId);
          if (upErr) throw new Error(`${table} notes cleanup: ${upErr.message}`);
        }
      }
      totalVouchersMigrated += voucherChanges.length;

      // Build maps of active voucher ids, returned amounts, and invoice allocations
      const activeReceiptIds = new Set(rcpRes.data.filter((r) => r.status !== "cancelled").map((r) => r.id));
      const activePaymentIds = new Set(payRes.data.filter((p) => p.status !== "cancelled").map((p) => p.id));

      const allocSumBySalesInv = new Map();
      const allocSumByPurchInv = new Map();
      for (const a of effectiveAllocations) {
        if ((a.voucher_type === "cash_receipt" || a.voucher_type === "receipt") && activeReceiptIds.has(a.voucher_id)) {
          allocSumBySalesInv.set(
            a.invoice_id,
            addMoney(allocSumBySalesInv.get(a.invoice_id) || 0, roundMoney(Number(a.amount || 0)))
          );
        }
        if ((a.voucher_type === "cash_payment" || a.voucher_type === "payment") && activePaymentIds.has(a.voucher_id)) {
          allocSumByPurchInv.set(
            a.invoice_id,
            addMoney(allocSumByPurchInv.get(a.invoice_id) || 0, roundMoney(Number(a.amount || 0)))
          );
        }
      }

      const retSumBySalesInv = new Map();
      for (const r of sretRes.data) {
        if (r.status === "cancelled" || !r.original_invoice_id) continue;
        retSumBySalesInv.set(
          r.original_invoice_id,
          addMoney(retSumBySalesInv.get(r.original_invoice_id) || 0, roundMoney(Number(r.grand_total || 0)))
        );
      }

      const retSumByPurchInv = new Map();
      for (const r of pretRes.data) {
        if (r.status === "cancelled" || !r.original_invoice_id) continue;
        retSumByPurchInv.set(
          r.original_invoice_id,
          addMoney(retSumByPurchInv.get(r.original_invoice_id) || 0, roundMoney(Number(r.grand_total || 0)))
        );
      }

      const invoiceDiffs = [];
      const inspectInvoices = (rows, kind) => {
        const allocMap = kind === "sales" ? allocSumBySalesInv : allocSumByPurchInv;
        const retMap = kind === "sales" ? retSumBySalesInv : retSumByPurchInv;
        for (const inv of rows) {
          const allocated = roundMoney(allocMap.get(inv.id) || 0);
          const returnedAmount = roundMoney(retMap.get(inv.id) || 0);
          const initialPaid = extractInitialPaidOnInvoice(inv, kind);
          const stateCalc = calculateInvoiceFinancialState({
            grandTotal: Number(inv.grand_total || 0),
            returnedAmount,
            initialPaidAmount: initialPaid,
            allocatedAmount: allocated,
          });

          const curPaid = roundMoney(Number(inv.paid_amount || 0));
          const curRet = roundMoney(Number(inv.returned_amount || 0));
          const curDue = roundMoney(Number(inv.due_amount ?? inv.grand_total ?? 0));
          const curStatus = String(inv.status || "unpaid");

          if (
            curStatus !== "cancelled" &&
            curStatus !== "draft" &&
            (curPaid !== stateCalc.paidAmount ||
              curRet !== stateCalc.returnedAmount ||
              curDue !== stateCalc.dueAmount ||
              curStatus !== stateCalc.status)
          ) {
            invoiceDiffs.push({
              kind,
              id: inv.id,
              invoiceNumber: inv.invoice_number,
              before: {
                paidAmount: curPaid,
                returnedAmount: curRet,
                dueAmount: curDue,
                status: curStatus,
              },
              after: stateCalc,
              initialPaidAmount: initialPaid,
            });
          }
        }
      };

      inspectInvoices(salesRes.data, "sales");
      inspectInvoices(purchRes.data, "purchase");

      console.log(`  Invoices needing recomputation: ${invoiceDiffs.length}`);
      for (const d of invoiceDiffs) {
        console.log(
          `    - [${d.kind}] ${d.invoiceNumber}: paid ${d.before.paidAmount} -> ${d.after.paidAmount}, ret ${d.before.returnedAmount} -> ${d.after.returnedAmount}, due ${d.before.dueAmount} -> ${d.after.dueAmount}, status ${d.before.status} -> ${d.after.status}`
        );
      }

      if (applyMode && invoiceDiffs.length > 0) {
        for (const d of invoiceDiffs) {
          const table = d.kind === "sales" ? "sales_invoices" : "purchase_invoices";
          const { error: upErr } = await client
            .from(table)
            .update({
              returned_amount: d.after.returnedAmount,
              initial_paid_amount: d.initialPaidAmount,
              paid_amount: d.after.paidAmount,
              due_amount: d.after.dueAmount,
              status: d.after.status,
            })
            .eq("id", d.id);
          if (upErr) throw new Error(`${table} update ${d.invoiceNumber}: ${upErr.message}`);
        }
      }
      totalInvoicesChanged += invoiceDiffs.length;
    } catch (err) {
      console.error(`  [ERROR] Failed on tenant ${company.companySlug}:`, err?.message || err);
    }
  }

  console.log(`\n==================================================`);
  console.log(
    `Summary (${applyMode ? "APPLIED" : "DRY-RUN"}): ${totalVouchersMigrated} vouchers with legacy [ALLOC], ${totalInvoicesChanged} invoices needing recomputation.`
  );
  if (!applyMode && (totalVouchersMigrated > 0 || totalInvoicesChanged > 0)) {
    console.log("Re-run with --apply --confirm only after explicit user approval.");
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
