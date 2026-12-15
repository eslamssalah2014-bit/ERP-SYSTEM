import { roundMoney, addMoney, subMoney, extractTaggedJson } from "@/lib/money";

if (typeof window !== "undefined") {
  throw new Error("SECURITY_VIOLATION: ledger-balances.ts is strictly server-only.");
}

export interface ComputedBalancesResult {
  accountTotals: Record<string, { debit: number; credit: number; balance: number }>;
  customerBalances: Record<string, number>;
  supplierBalances: Record<string, number>;
  treasuryBalances: Record<string, number>;
  summary: {
    totalLedgerAR: number;
    totalAttributedAR: number;
    unattributedAR: number;
    totalLedgerAP: number;
    totalAttributedAP: number;
    unattributedAP: number;
    totalLedgerCash: number;
  };
}

function round4(n: number): number {
  return roundMoney(n);
}

function parsePosPaySplitsFromNotes(rawNotes: string | null | undefined): Array<{
  method: "cash" | "card" | "credit";
  amount: number;
  treasuryAccountId?: string;
}> {
  const parsed = extractTaggedJson<any>(rawNotes, "POSPAY");
  return Array.isArray(parsed?.paymentSplits) ? parsed.paymentSplits : [];
}

function isDebitNormalAccount(acc: any): boolean {
  const t = String(acc?.type || "").toLowerCase();
  if (t === "assets" || t === "asset" || t === "expense" || t === "expenses") return true;
  if (t === "liabilities" || t === "liability" || t === "equity" || t === "revenue") return false;
  return String(acc?.nature || "debit").toLowerCase() !== "credit";
}

function extractSubLedgerTag(text: string): { kind: "cust" | "supp" | "treas"; id: string } | null {
  if (!text) return null;
  const custMatch = /\[SUB:cust_([0-9a-fA-F-]{36})(?::[^\]]*)?\]/.exec(text);
  if (custMatch) return { kind: "cust", id: custMatch[1] };
  const suppMatch = /\[SUB:supp_([0-9a-fA-F-]{36})(?::[^\]]*)?\]/.exec(text);
  if (suppMatch) return { kind: "supp", id: suppMatch[1] };
  const treasMatch = /\[SUB:treas_([0-9a-fA-F-]{36})(?::[^\]]*)?\]/.exec(text);
  if (treasMatch) return { kind: "treas", id: treasMatch[1] };
  return null;
}

/**
 * Computes every GL account, customer, supplier, and treasury balance directly
 * from posted `journal_entries` + `journal_lines` (single source of truth).
 */
export function computeAllBalancesFromLedger(dataset: {
  accounts?: any[];
  journalEntries?: any[];
  journalLines?: any[];
  customers?: any[];
  suppliers?: any[];
  treasuryAccounts?: any[];
  salesInvoices?: any[];
  salesReturns?: any[];
  purchaseInvoices?: any[];
  purchaseReturns?: any[];
  cashReceipts?: any[];
  cashPayments?: any[];
  checks?: any[];
}): ComputedBalancesResult {
  const accounts = dataset.accounts || [];
  const journalEntries = dataset.journalEntries || [];
  const journalLines = dataset.journalLines || [];
  const customers = dataset.customers || [];
  const suppliers = dataset.suppliers || [];
  const treasuries = dataset.treasuryAccounts || [];

  const jeById = new Map<string, any>();
  for (const je of journalEntries) {
    if (je?.id && je.status !== "draft" && je.status !== "cancelled") {
      jeById.set(je.id, je);
    }
  }

  const accById = new Map<string, any>();
  for (const acc of accounts) {
    if (acc?.id) accById.set(acc.id, acc);
  }

  const salesById = new Map<string, any>();
  for (const s of dataset.salesInvoices || []) if (s?.id) salesById.set(s.id, s);

  const sretById = new Map<string, any>();
  for (const sr of dataset.salesReturns || []) if (sr?.id) sretById.set(sr.id, sr);

  const purchById = new Map<string, any>();
  for (const p of dataset.purchaseInvoices || []) if (p?.id) purchById.set(p.id, p);

  const pretById = new Map<string, any>();
  for (const pr of dataset.purchaseReturns || []) if (pr?.id) pretById.set(pr.id, pr);

  const rcpById = new Map<string, any>();
  for (const r of dataset.cashReceipts || []) if (r?.id) rcpById.set(r.id, r);

  const payById = new Map<string, any>();
  for (const p of dataset.cashPayments || []) if (p?.id) payById.set(p.id, p);

  const chkById = new Map<string, any>();
  const chkByVoucher = new Map<string, any[]>();
  for (const ch of dataset.checks || []) {
    if (ch?.id) chkById.set(ch.id, ch);
    const vMatch = /\[VOUCHER:([^\]]+)\]/.exec(ch?.notes || "");
    if (vMatch) {
      const list = chkByVoucher.get(vMatch[1]) || [];
      list.push(ch);
      chkByVoucher.set(vMatch[1], list);
    }
  }

  // Group treasuries by gl_account_id
  const treasuriesByGl = new Map<string, any[]>();
  const treasuryById = new Map<string, any>();
  const treasuryBalances: Record<string, number> = {};
  for (const tr of treasuries) {
    if (!tr?.id) continue;
    treasuryById.set(tr.id, tr);
    treasuryBalances[tr.id] = 0;
    if (tr.gl_account_id) {
      const list = treasuriesByGl.get(tr.gl_account_id) || [];
      list.push(tr);
      treasuriesByGl.set(tr.gl_account_id, list);
    }
  }

  const accountTotals: Record<string, { debit: number; credit: number; balance: number }> = {};
  for (const acc of accounts) {
    if (acc?.id) accountTotals[acc.id] = { debit: 0, credit: 0, balance: 0 };
  }

  const customerBalances: Record<string, number> = {};
  for (const c of customers) if (c?.id) customerBalances[c.id] = 0;

  const supplierBalances: Record<string, number> = {};
  for (const s of suppliers) if (s?.id) supplierBalances[s.id] = 0;

  // Prepare sorted partner name matchers (longest name first to avoid prefix collision)
  const customersByName = [...customers]
    .filter((c) => c?.name_ar || c?.name_en)
    .sort((a, b) => (b.name_ar || b.name_en || "").length - (a.name_ar || a.name_en || "").length);
  const suppliersByName = [...suppliers]
    .filter((s) => s?.name_ar || s?.name_en)
    .sort((a, b) => (b.name_ar || b.name_en || "").length - (a.name_ar || a.name_en || "").length);

  const matchPartyByText = (text: string, list: any[]): string | null => {
    const low = text.toLowerCase();
    for (const p of list) {
      const ar = (p.name_ar || "").trim().toLowerCase();
      const en = (p.name_en || "").trim().toLowerCase();
      if ((ar && ar.length >= 2 && low.includes(ar)) || (en && en.length >= 2 && low.includes(en))) {
        return p.id;
      }
    }
    return null;
  };

  let totalLedgerAR = 0;
  let totalAttributedAR = 0;
  let totalLedgerAP = 0;
  let totalAttributedAP = 0;
  let totalLedgerCash = 0;

  const isArControlLine = (code: string, acc: any): boolean => {
    if (code === "1102001" || code === "1102" || code === "1120") return true;
    return String(acc?.code || "") === "1102001";
  };
  const isApControlLine = (code: string, acc: any): boolean => {
    if (code === "2101001" || code === "2101" || code === "2110") return true;
    return String(acc?.code || "") === "2101001";
  };

  for (const line of journalLines) {
    const je = jeById.get(line.journal_entry_id);
    if (!je) continue; // Orphan or draft/cancelled entry line

    const debit = roundMoney(line.debit);
    const credit = roundMoney(line.credit);
    if (debit === 0 && credit === 0) continue;

    const acc = accById.get(line.account_id);
    const code = String(line.account_code || acc?.code || "");

    // 1. Account totals
    if (line.account_id) {
      if (!accountTotals[line.account_id]) {
        accountTotals[line.account_id] = { debit: 0, credit: 0, balance: 0 };
      }
      accountTotals[line.account_id].debit = addMoney(accountTotals[line.account_id].debit, debit);
      accountTotals[line.account_id].credit = addMoney(accountTotals[line.account_id].credit, credit);
    }

    const lineAndJeText = `${line.description || ""} ${je.description || ""}`;
    const subTag = extractSubLedgerTag(lineAndJeText);
    const refType = String(je.reference_type || "");
    const refId = je.reference_id ? String(je.reference_id) : "";

    // 2. Customer AR sub-ledger attribution (never count equity/revenue counterpart lines)
    if (isArControlLine(code, acc) || (subTag?.kind === "cust" && refType !== "opening_balance")) {
      const netDrCr = subMoney(debit, credit);
      totalLedgerAR = addMoney(totalLedgerAR, netDrCr);

      let custId: string | null = subTag?.kind === "cust" ? subTag.id : null;
      if (!custId && refId) {
        if (refType === "sales_invoice") custId = salesById.get(refId)?.customer_id || null;
        else if (refType === "sales_return") custId = sretById.get(refId)?.customer_id || null;
        else if (refType === "cash_receipt") custId = rcpById.get(refId)?.customer_id || null;
        else if (refType === "opening_balance" && custId === null && customers.some((c) => c.id === refId)) custId = refId;
        else if (
          refType === "receivable_check" ||
          refType === "check_bounced" ||
          refType === "check_collected" ||
          refType === "check_under_collection"
        ) {
          custId = chkById.get(refId)?.customer_id || null;
        }
      }
      if (!custId && refType === "check_voucher") {
        const voucherNum = String(je.entry_number || "").replace(/^JV-RCV-/, "");
        const voucherChecks = chkByVoucher.get(voucherNum);
        if (voucherChecks && voucherChecks.length > 0 && voucherChecks[0].customer_id) {
          custId = voucherChecks[0].customer_id;
        }
      }
      if (!custId) {
        custId = matchPartyByText(lineAndJeText, customersByName);
      }

      if (custId) {
        customerBalances[custId] = addMoney(customerBalances[custId] || 0, netDrCr);
        totalAttributedAR = addMoney(totalAttributedAR, netDrCr);
      }
    }

    // 3. Supplier AP sub-ledger attribution (never count equity/expense counterpart lines)
    if (isApControlLine(code, acc) || (subTag?.kind === "supp" && refType !== "opening_balance")) {
      const netCrDr = subMoney(credit, debit);
      totalLedgerAP = addMoney(totalLedgerAP, netCrDr);

      let suppId: string | null = subTag?.kind === "supp" ? subTag.id : null;
      if (!suppId && refId) {
        if (refType === "purchase_invoice") suppId = purchById.get(refId)?.supplier_id || null;
        else if (refType === "purchase_return") suppId = pretById.get(refId)?.supplier_id || null;
        else if (refType === "cash_payment") suppId = payById.get(refId)?.supplier_id || null;
        else if (refType === "opening_balance" && suppliers.some((s) => s.id === refId)) suppId = refId;
        else if (
          refType === "payable_check" ||
          refType === "check_bounced" ||
          refType === "check_collected"
        ) {
          suppId = chkById.get(refId)?.supplier_id || null;
        }
      }
      if (!suppId && refType === "check_voucher") {
        const voucherNum = String(je.entry_number || "").replace(/^JV-PCV-/, "");
        const voucherChecks = chkByVoucher.get(voucherNum);
        if (voucherChecks && voucherChecks.length > 0 && voucherChecks[0].supplier_id) {
          suppId = voucherChecks[0].supplier_id;
        }
      }
      if (!suppId) {
        suppId = matchPartyByText(lineAndJeText, suppliersByName);
      }

      if (suppId) {
        supplierBalances[suppId] = addMoney(supplierBalances[suppId] || 0, netCrDr);
        totalAttributedAP = addMoney(totalAttributedAP, netCrDr);
      }
    }

    // 4. Treasury sub-ledger attribution
    const glCandidates = line.account_id ? treasuriesByGl.get(line.account_id) || [] : [];
    const isCodeCashOrBank = code === "1101001" || code === "1101002";
    if (glCandidates.length > 0 || isCodeCashOrBank || subTag?.kind === "treas") {
      const netCash = subMoney(debit, credit);
      totalLedgerCash = addMoney(totalLedgerCash, netCash);

      let trId: string | null = subTag?.kind === "treas" ? subTag.id : null;
      if (!trId && refId) {
        if (refType === "cash_receipt") trId = rcpById.get(refId)?.treasury_account_id || null;
        else if (refType === "cash_payment") trId = payById.get(refId)?.treasury_account_id || null;
        else if (refType === "sales_invoice") {
          const inv = salesById.get(refId);
          if (inv?.treasury_account_id) {
            trId = inv.treasury_account_id;
          } else {
            // Fallback only for pre-00016 rows where treasury_account_id was not yet backfilled
            const splits = parsePosPaySplitsFromNotes(inv?.notes);
            const matchingSplit = splits.find((sp) => {
              if (!sp.treasuryAccountId) return false;
              const tObj = treasuryById.get(sp.treasuryAccountId);
              return tObj?.gl_account_id === line.account_id || (sp.method === "cash" && code === "1101001") || (sp.method === "card" && code === "1101002");
            });
            if (matchingSplit?.treasuryAccountId) trId = matchingSplit.treasuryAccountId;
          }
        } else if (refType === "sales_return") {
          trId = sretById.get(refId)?.treasury_account_id || null;
        } else if (refType === "purchase_return") {
          trId = pretById.get(refId)?.treasury_account_id || null;
        } else if (
          refType === "check_collected" ||
          refType === "check_bounced" ||
          refType === "receivable_check" ||
          refType === "payable_check"
        ) {
          trId = chkById.get(refId)?.target_treasury_id || null;
        }
      }

      if (trId) {
        const matchedTr = treasuryById.get(trId);
        // If voucher points to a treasury whose GL account differs from the posted JE line's GL account
        // (e.g. legacy RCP pointing to Safe while JE debited Bank 1101002), trust the GL line's treasury.
        if (matchedTr?.gl_account_id && line.account_id && matchedTr.gl_account_id !== line.account_id && glCandidates.length > 0) {
          trId = null;
        }
      }

      if (!trId && glCandidates.length === 1) {
        trId = glCandidates[0].id;
      } else if (!trId && glCandidates.length > 1) {
        const byName = glCandidates.find((t) =>
          lineAndJeText.toLowerCase().includes((t.name_ar || "").trim().toLowerCase())
        );
        trId = byName?.id || (glCandidates.find((t) => t.is_default) || glCandidates[0]).id;
      } else if (!trId && isCodeCashOrBank) {
        const byCode = treasuries.find((t) =>
          code === "1101001"
            ? t.type === "cash" || t.type === "cash_box"
            : t.type === "bank" || t.type === "bank_account"
        );
        if (byCode) trId = byCode.id;
      }

      if (trId && trId in treasuryBalances) {
        treasuryBalances[trId] = addMoney(treasuryBalances[trId] || 0, netCash);
      }
    }
  }

  // Finalize natural balance on all GL accounts
  for (const acc of accounts) {
    if (!acc?.id) continue;
    const entry = accountTotals[acc.id] || { debit: 0, credit: 0, balance: 0 };
    entry.balance = isDebitNormalAccount(acc)
      ? round4(entry.debit - entry.credit)
      : round4(entry.credit - entry.debit);
    accountTotals[acc.id] = entry;
  }

  return {
    accountTotals,
    customerBalances,
    supplierBalances,
    treasuryBalances,
    summary: {
      totalLedgerAR,
      totalAttributedAR,
      unattributedAR: round4(totalLedgerAR - totalAttributedAR),
      totalLedgerAP,
      totalAttributedAP,
      unattributedAP: round4(totalLedgerAP - totalAttributedAP),
      totalLedgerCash,
    },
  };
}

export async function fetchAllBalancesFromLedger(
  client: any
): Promise<ComputedBalancesResult> {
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
    client.from("accounts").select("*"),
    client.from("journal_entries").select("id,entry_number,date,reference_type,reference_id,description,status"),
    client.from("journal_lines").select("id,journal_entry_id,account_id,account_code,debit,credit,description"),
    client.from("customers").select("id,name_ar,name_en,current_balance"),
    client.from("suppliers").select("id,name_ar,name_en,current_balance"),
    client.from("treasury_accounts").select("id,code,name_ar,type,gl_account_id,balance,is_default"),
    (async () => {
      const r = await client.from("sales_invoices").select("id,customer_id,treasury_account_id,notes");
      if (r?.error && (String(r.error.message || "").includes("treasury_account_id") || String(r.error.message || "").includes("does not exist"))) {
        return client.from("sales_invoices").select("id,customer_id,notes");
      }
      return r;
    })(),
    client.from("sales_returns").select("id,customer_id,treasury_account_id"),
    client.from("purchase_invoices").select("id,supplier_id"),
    client.from("purchase_returns").select("id,supplier_id,treasury_account_id"),
    client.from("cash_receipts").select("id,treasury_account_id,customer_id"),
    client.from("cash_payments").select("id,treasury_account_id,supplier_id"),
    client.from("check_records").select("id,customer_id,supplier_id,target_treasury_id,notes"),
  ]);

  return computeAllBalancesFromLedger({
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
}

/**
 * Fetches tenant tables via the tenant DB client and recalculates + syncs stored balance columns
 * (`customers.current_balance`, `suppliers.current_balance`, `treasury_accounts.balance`, `accounts.balance`)
 * directly from `journal_lines`.
 */
export async function syncStoredBalancesFromJournal(
  client: any
): Promise<ComputedBalancesResult> {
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
    client.from("accounts").select("*"),
    client.from("journal_entries").select("id,entry_number,date,reference_type,reference_id,description,status"),
    client.from("journal_lines").select("id,journal_entry_id,account_id,account_code,debit,credit,description"),
    client.from("customers").select("id,name_ar,name_en,current_balance"),
    client.from("suppliers").select("id,name_ar,name_en,current_balance"),
    client.from("treasury_accounts").select("id,code,name_ar,type,gl_account_id,balance,is_default"),
    (async () => {
      const r = await client.from("sales_invoices").select("id,customer_id,treasury_account_id,notes");
      if (r?.error && (String(r.error.message || "").includes("treasury_account_id") || String(r.error.message || "").includes("does not exist"))) {
        return client.from("sales_invoices").select("id,customer_id,notes");
      }
      return r;
    })(),
    client.from("sales_returns").select("id,customer_id,treasury_account_id"),
    client.from("purchase_invoices").select("id,supplier_id"),
    client.from("purchase_returns").select("id,supplier_id,treasury_account_id"),
    client.from("cash_receipts").select("id,treasury_account_id,customer_id"),
    client.from("cash_payments").select("id,treasury_account_id,supplier_id"),
    client.from("check_records").select("id,customer_id,supplier_id,target_treasury_id,notes"),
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

  // Update changed rows cleanly
  const updates: Promise<any>[] = [];

  for (const c of custRes.data || []) {
    const ledgerVal = computed.customerBalances[c.id] ?? 0;
    if (Math.abs((Number(c.current_balance) || 0) - ledgerVal) > 0.005) {
      updates.push(client.from("customers").update({ current_balance: ledgerVal }).eq("id", c.id));
    }
  }
  for (const s of suppRes.data || []) {
    const ledgerVal = computed.supplierBalances[s.id] ?? 0;
    if (Math.abs((Number(s.current_balance) || 0) - ledgerVal) > 0.005) {
      updates.push(client.from("suppliers").update({ current_balance: ledgerVal }).eq("id", s.id));
    }
  }
  for (const t of trRes.data || []) {
    const ledgerVal = computed.treasuryBalances[t.id] ?? 0;
    if (Math.abs((Number(t.balance) || 0) - ledgerVal) > 0.005) {
      updates.push(client.from("treasury_accounts").update({ balance: ledgerVal }).eq("id", t.id));
    }
  }
  for (const a of accountsRes.data || []) {
    const ledgerVal = computed.accountTotals[a.id]?.balance ?? 0;
    if (Math.abs((Number(a.balance) || 0) - ledgerVal) > 0.005) {
      updates.push(client.from("accounts").update({ balance: ledgerVal }).eq("id", a.id));
    }
  }

  if (updates.length > 0) {
    await Promise.all(updates);
  }

  return computed;
}
