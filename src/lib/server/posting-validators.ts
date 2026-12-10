import crypto from "crypto";
import { ArabicBusinessError } from "@/lib/server/erp-errors";
import { roundMoney, addMoney, subMoney, sumMoney, extractTaggedJson, stripTaggedJson } from "@/lib/money";

if (typeof window !== "undefined") {
  throw new Error("SECURITY_VIOLATION: posting-validators.ts is strictly server-only.");
}

export interface InvoiceAllocationInput {
  invoiceId: string;
  invoiceNumber?: string;
  amount: number;
}

export function stripAllocTagFromNotes(rawNotes: string | null | undefined): string | null {
  const clean = stripTaggedJson(rawNotes, "ALLOC").trim();
  return clean || null;
}

export function extractLegacyAllocTagFromNotes(notes?: string | null): InvoiceAllocationInput[] {
  const parsed = extractTaggedJson<any>(notes, "ALLOC");
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((x: any) => x?.invoiceId && Number(x.amount) > 0)
    .map((x: any) => ({
      invoiceId: String(x.invoiceId),
      invoiceNumber: x.invoiceNumber ? String(x.invoiceNumber) : undefined,
      amount: roundMoney(x.amount),
    }));
}

export function isMissingTableOrColumnErr(err: any): boolean {
  const msg = String(err?.message || err || "").toLowerCase();
  const code = String(err?.code || "");
  return (
    msg.includes("schema cache") ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    code === "PGRST205" ||
    code === "PGRST204" ||
    code === "42P01" ||
    code === "42703"
  );
}

/**
 * Checks whether an account in COA is a postable leaf (has no child accounts).
 * Checks both `parent_id`/`parentId` and numeric code-prefix descendants so even
 * rows seeded without parent_id cannot be mistaken for leaf accounts.
 */
export function isLeafAccount(acc: any, allAccounts: any[]): boolean {
  if (!acc) return false;
  const accId = acc.id;
  const accCode = String(acc.code || "").trim();
  for (const sub of allAccounts || []) {
    if (!sub || sub.id === accId) continue;
    const subParentId = sub.parent_id ?? sub.parentId;
    if (subParentId && subParentId === accId) {
      return false;
    }
    const subCode = String(sub.code || "").trim();
    if (!subParentId && accCode && subCode && subCode !== accCode && subCode.startsWith(accCode) && subCode.length > accCode.length) {
      return false;
    }
  }
  return true;
}

/**
 * Central guard (N5): rejects any journal line posting to a parent (non-leaf) account
 * or an unknown account, throwing an ArabicBusinessError.
 */
export function assertLeafAccountsForJournalLines(
  lines: Array<{
    accountId?: string | null;
    account_id?: string | null;
    accountCode?: string | null;
    account_code?: string | null;
    debit?: number | null;
    credit?: number | null;
  }>,
  allAccounts: any[]
): void {
  if (!Array.isArray(lines) || !Array.isArray(allAccounts) || allAccounts.length === 0) return;

  const byId = new Map<string, any>();
  const byCode = new Map<string, any>();
  for (const a of allAccounts) {
    if (a?.id) byId.set(a.id, a);
    if (a?.code) byCode.set(String(a.code).trim(), a);
  }

  for (const l of lines) {
    const dr = roundMoney(l.debit || 0);
    const cr = roundMoney(l.credit || 0);
    if (dr === 0 && cr === 0) continue;

    const accId = l.accountId || l.account_id;
    const accCode = String(l.accountCode || l.account_code || "").trim();
    const matched = (accId && byId.get(accId)) || (accCode && byCode.get(accCode)) || null;

    if (!matched) {
      throw new ArabicBusinessError(
        `الحساب المحدد في القيد (${accCode || accId || "غير معروف"}) غير موجود في دليل الحسابات.`,
        400,
        "ACCOUNT_NOT_FOUND"
      );
    }

    if (!isLeafAccount(matched, allAccounts)) {
      const displayName = matched.name_ar || matched.nameAr || matched.code;
      throw new ArabicBusinessError(
        `لا يمكن الترحيل على الحساب الرئيسي غير التفصيلي "${matched.code} - ${displayName}" لأنه يضم حسابات فرعية. يجب الترحيل على حساب فرعي تفصيلي فقط.`,
        400,
        "NON_LEAF_ACCOUNT_POSTING"
      );
    }
  }
}

/**
 * Resolves a leaf account strictly in priority code order (never using `||` inside a single `.find()`,
 * which previously caused parent `3101` to win over `3101001` depending on DB row order).
 */
export function resolveLeafAccountByPriority(
  allAccounts: any[],
  priorityCodes: string[],
  fallbackType?: string
): any | null {
  const leafAccounts = (allAccounts || []).filter((a) => isLeafAccount(a, allAccounts));
  for (const code of priorityCodes) {
    const exactLeaf = leafAccounts.find((a) => String(a.code || "").trim() === code);
    if (exactLeaf) return exactLeaf;
  }
  if (fallbackType) {
    const typeLeaf = leafAccounts.find((a) => a.type === fallbackType);
    if (typeLeaf) return typeLeaf;
  }
  return null;
}

/**
 * Canonical opening-balance equity leaf account used across products, customers, and suppliers.
 */
export function resolveOpeningEquityAccount(allAccounts: any[]): any | null {
  return resolveLeafAccountByPriority(allAccounts, ["3101001", "3102001", "3101002"], "equity");
}

/**
 * Validates and inserts a balanced journal entry + lines with strict leaf-account enforcement.
 */
export async function insertValidatedJournalEntry(
  supabase: any,
  params: {
    id?: string;
    organizationId: string;
    branchId?: string | null;
    entryNumber: string;
    date: string;
    referenceType: string;
    referenceId?: string | null;
    description: string;
    createdBy?: string | null;
    status?: string;
    lines: Array<{
      id?: string;
      account_id: string;
      account_code: string;
      account_name: string;
      debit: number;
      credit: number;
      cost_center_id?: string | null;
      description?: string | null;
    }>;
  },
  accountsCache?: any[]
) {
  let accounts = accountsCache;
  if (!accounts) {
    const { data } = await supabase.from("accounts").select("*");
    accounts = data || [];
  }

  assertLeafAccountsForJournalLines(params.lines, accounts!);

  const normalizedLines = params.lines.map((l) => ({
    id: l.id || crypto.randomUUID(),
    account_id: l.account_id,
    account_code: l.account_code,
    account_name: l.account_name,
    debit: roundMoney(l.debit),
    credit: roundMoney(l.credit),
    cost_center_id: l.cost_center_id || null,
    description: l.description || null,
  }));

  const totalDebit = sumMoney(normalizedLines.map((l) => l.debit));
  const totalCredit = sumMoney(normalizedLines.map((l) => l.credit));
  const isBalanced = Math.abs(subMoney(totalDebit, totalCredit)) < 0.01;

  if (!isBalanced && (params.status || "posted") !== "draft") {
    throw new ArabicBusinessError(
      `القيد المحاسبي (${params.entryNumber}) غير متزن: إجمالي المدين (${totalDebit.toFixed(2)}) لا يساوي إجمالي الدائن (${totalCredit.toFixed(2)}).`,
      400,
      "UNBALANCED_JOURNAL_ENTRY"
    );
  }

  const jeId = params.id || crypto.randomUUID();
  const { data: createdJE, error: jeErr } = await supabase
    .from("journal_entries")
    .insert([{
      id: jeId,
      organization_id: params.organizationId,
      branch_id: params.branchId || null,
      entry_number: params.entryNumber,
      date: params.date,
      reference_type: params.referenceType,
      reference_id: params.referenceId || null,
      description: params.description,
      total_debit: totalDebit,
      total_credit: totalCredit,
      is_balanced: isBalanced,
      status: params.status || "posted",
      created_by: params.createdBy || "النظام",
    }])
    .select()
    .single();

  if (jeErr || !createdJE) throw jeErr || new Error("Failed to insert journal entry");

  const lineRows = normalizedLines.map((l) => ({
    ...l,
    journal_entry_id: createdJE.id,
  }));

  if (lineRows.length > 0) {
    const { error: jlErr } = await supabase.from("journal_lines").insert(lineRows);
    if (jlErr) {
      await supabase.from("journal_entries").delete().eq("id", createdJE.id);
      throw jlErr;
    }
  }

  return { entry: createdJE, lines: lineRows };
}

/**
 * Reconciles (creates, replaces, or deletes) the opening balance journal entry for a customer or supplier.
 */
export async function reconcilePartyOpeningJournal(
  supabase: any,
  params: {
    partyType: "customer" | "supplier";
    partyId: string;
    partyCode: string;
    partyName: string;
    openingBalance: number;
    openingDate: string;
    organizationId: string;
    branchId?: string | null;
    createdBy?: string | null;
  }
) {
  const amount = roundMoney(params.openingBalance);
  const entryNumber = `JV-OB-${params.partyType === "customer" ? "CUST" : "SUPP"}-${params.partyCode || params.partyId.slice(0, 6)}`;

  // Remove any previous opening balance JE for this party
  const { data: existingJEs } = await supabase
    .from("journal_entries")
    .select("id")
    .eq("reference_type", "opening_balance")
    .eq("reference_id", params.partyId);

  const idsToDelete = new Set<string>((existingJEs || []).map((j: any) => j.id));
  const { data: byNumJEs } = await supabase
    .from("journal_entries")
    .select("id")
    .eq("entry_number", entryNumber);
  for (const j of byNumJEs || []) idsToDelete.add(j.id);

  if (idsToDelete.size > 0) {
    const idArr = Array.from(idsToDelete);
    await supabase.from("journal_lines").delete().in("journal_entry_id", idArr);
    await supabase.from("journal_entries").delete().in("id", idArr);
  }

  if (Math.abs(amount) < 0.01) {
    return null;
  }

  const { data: accountsList } = await supabase.from("accounts").select("*");
  const accounts = accountsList || [];
  const controlAcc =
    params.partyType === "customer"
      ? resolveLeafAccountByPriority(accounts, ["1102001", "1120"], "assets")
      : resolveLeafAccountByPriority(accounts, ["2101001", "2110"], "liabilities");
  const equityAcc = resolveOpeningEquityAccount(accounts);

  if (!controlAcc || !equityAcc) {
    throw new ArabicBusinessError(
      "تعذر العثور على الحساب التفصيلي للذمم أو الأرصدة الافتتاحية في شجرة الحسابات.",
      400,
      "OPENING_ACCOUNT_MISSING"
    );
  }

  const subTag = params.partyType === "customer" ? `[SUB:cust_${params.partyId}]` : `[SUB:supp_${params.partyId}]`;
  const absAmt = Math.abs(amount);
  const isPositiveDebitForCustomer = params.partyType === "customer" && amount > 0;
  const isNegativeDebitForSupplier = params.partyType === "supplier" && amount < 0;
  const controlIsDebit = isPositiveDebitForCustomer || isNegativeDebitForSupplier;

  const lines = controlIsDebit
    ? [
        {
          account_id: controlAcc.id,
          account_code: controlAcc.code,
          account_name: controlAcc.name_ar,
          debit: absAmt,
          credit: 0,
          description: `${subTag} رصيد أول المدة - ${params.partyName} (${params.partyCode})`,
        },
        {
          account_id: equityAcc.id,
          account_code: equityAcc.code,
          account_name: equityAcc.name_ar,
          debit: 0,
          credit: absAmt,
          description: `مقابل رصيد أول المدة - ${params.partyName}`,
        },
      ]
    : [
        {
          account_id: equityAcc.id,
          account_code: equityAcc.code,
          account_name: equityAcc.name_ar,
          debit: absAmt,
          credit: 0,
          description: `مقابل رصيد أول المدة - ${params.partyName}`,
        },
        {
          account_id: controlAcc.id,
          account_code: controlAcc.code,
          account_name: controlAcc.name_ar,
          debit: 0,
          credit: absAmt,
          description: `${subTag} رصيد أول المدة - ${params.partyName} (${params.partyCode})`,
        },
      ];

  const partyLabel = params.partyType === "customer" ? "العميل" : "المورد";
  return insertValidatedJournalEntry(
    supabase,
    {
      organizationId: params.organizationId,
      branchId: params.branchId,
      entryNumber,
      date: params.openingDate,
      referenceType: "opening_balance",
      referenceId: params.partyId,
      description: `قيد رصيد أول المدة (${partyLabel}: ${params.partyName})`,
      createdBy: params.createdBy || "النظام",
      lines,
    },
    accounts
  );
}

/**
 * Fetches stored allocations map by voucherId from `voucher_allocations`,
 * falling back to legacy `[ALLOC:...]` in notes when `voucher_allocations` is absent or empty.
 */
export async function fetchVoucherAllocationsMap(
  supabase: any,
  voucherType: "cash_receipt" | "cash_payment",
  vouchers: any[]
): Promise<Record<string, InvoiceAllocationInput[]>> {
  const result: Record<string, InvoiceAllocationInput[]> = {};
  for (const v of vouchers || []) {
    if (!v?.id) continue;
    const legacy = extractLegacyAllocTagFromNotes(v.notes);
    if (legacy.length > 0) result[v.id] = legacy;
  }

  try {
    const { data: rows, error } = await supabase
      .from("voucher_allocations")
      .select("voucher_id, invoice_id, invoice_number, amount")
      .eq("voucher_type", voucherType);
    if (!error && Array.isArray(rows)) {
      const byVoucher = new Map<string, InvoiceAllocationInput[]>();
      for (const r of rows) {
        if (!r.voucher_id || !r.invoice_id) continue;
        const arr = byVoucher.get(r.voucher_id) || [];
        arr.push({
          invoiceId: String(r.invoice_id),
          invoiceNumber: r.invoice_number ? String(r.invoice_number) : undefined,
          amount: roundMoney(r.amount),
        });
        byVoucher.set(r.voucher_id, arr);
      }
      for (const [vid, allocs] of byVoucher.entries()) {
        result[vid] = allocs;
      }
    }
  } catch (e: any) {
    if (!isMissingTableOrColumnErr(e)) throw e;
  }

  return result;
}

/**
 * Computes initial_paid_amount on an invoice (cash/card paid directly on the invoice at creation,
 * excluding any separate voucher allocations).
 */
export function extractInitialPaidOnInvoice(inv: any, kind: "sales" | "purchase"): number {
  if (inv?.initial_paid_amount !== undefined && inv?.initial_paid_amount !== null) {
    return roundMoney(inv.initial_paid_amount);
  }
  if (kind === "sales" && inv?.notes) {
    const parsed = extractTaggedJson<any>(inv.notes, "POSPAY");
    const splits = Array.isArray(parsed?.paymentSplits) ? parsed.paymentSplits : [];
    if (splits.length > 0) {
      return sumMoney(
        splits
          .filter((sp: any) => sp.method === "cash" || sp.method === "card")
          .map((sp: any) => roundMoney(sp.amount))
      );
    }
    if (
      parsed?.paymentMethod === "cash" ||
      parsed?.paymentMethod === "card"
    ) {
      return roundMoney(inv.grand_total);
    }
  }
  return 0;
}

/**
 * Computes invoice paidAmount / dueAmount / status strictly from:
 * - grandTotal
 * - returnedAmount (sum of linked returns)
 * - initialPaidAmount (cash/card paid directly at checkout) + sum of stored voucher allocations
 */
export function calculateInvoiceFinancialState(params: {
  grandTotal: number;
  returnedAmount: number;
  initialPaidAmount: number;
  allocatedAmount: number;
}): {
  paidAmount: number;
  returnedAmount: number;
  dueAmount: number;
  status: "paid" | "partially_paid" | "unpaid" | "returned";
} {
  const grandTotal = roundMoney(params.grandTotal);
  const returnedAmount = Math.min(grandTotal, Math.max(0, roundMoney(params.returnedAmount)));
  const maxSettleable = Math.max(0, subMoney(grandTotal, returnedAmount));
  const rawPaid = addMoney(Math.max(0, roundMoney(params.initialPaidAmount)), Math.max(0, roundMoney(params.allocatedAmount)));
  const paidAmount = Math.min(maxSettleable, rawPaid);
  const dueAmount = Math.max(0, subMoney(maxSettleable, paidAmount));

  let status: "paid" | "partially_paid" | "unpaid" | "returned";
  if (grandTotal > 0 && returnedAmount >= grandTotal - 0.01) {
    status = "returned";
  } else if (dueAmount <= 0.01) {
    status = "paid";
  } else if (paidAmount > 0.01) {
    status = "partially_paid";
  } else {
    status = "unpaid";
  }

  return { paidAmount, returnedAmount, dueAmount, status };
}

/**
 * Validates voucher allocations server-side (N3):
 * - Rejects negative amounts or sum(allocations) > voucherAmount.
 * - Rejects any allocation > invoice remaining due (grandTotal - returnedAmount - paidByOthers).
 * Returns normalized allocations enriched with invoiceNumber.
 */
export async function validateVoucherAllocations(
  supabase: any,
  params: {
    voucherType: "cash_receipt" | "cash_payment";
    voucherId?: string | null;
    voucherAmount: number;
    allocations: Array<{ invoiceId: string; amount: number }>;
  }
): Promise<InvoiceAllocationInput[]> {
  const voucherAmt = roundMoney(params.voucherAmount);
  if (voucherAmt <= 0) {
    throw new ArabicBusinessError("يجب أن يكون مبلغ السند أكبر من الصفر.", 400, "INVALID_VOUCHER_AMOUNT");
  }

  const mergedMap = new Map<string, number>();
  for (const raw of params.allocations || []) {
    if (!raw?.invoiceId) continue;
    const amt = roundMoney(raw.amount);
    if (amt < 0) {
      throw new ArabicBusinessError("لا يمكن أن تكون قيمة التوزيع على الفاتورة سالبة.", 400, "NEGATIVE_ALLOCATION");
    }
    if (amt === 0) continue;
    mergedMap.set(String(raw.invoiceId), addMoney(mergedMap.get(String(raw.invoiceId)) || 0, amt));
  }

  const normalized = Array.from(mergedMap.entries()).map(([invoiceId, amount]) => ({ invoiceId, amount }));
  if (normalized.length === 0) return [];

  const totalAllocated = sumMoney(normalized.map((a) => a.amount));
  if (totalAllocated > voucherAmt + 0.005) {
    throw new ArabicBusinessError(
      `مجموع التوزيعات على الفواتير (${totalAllocated.toFixed(2)}) يتجاوز قيمة السند (${voucherAmt.toFixed(2)}).`,
      400,
      "ALLOCATION_EXCEEDS_VOUCHER"
    );
  }

  const kind: "sales" | "purchase" = params.voucherType === "cash_receipt" ? "sales" : "purchase";
  const invTable = kind === "sales" ? "sales_invoices" : "purchase_invoices";
  const retTable = kind === "sales" ? "sales_returns" : "purchase_returns";
  const voucherTable = kind === "sales" ? "cash_receipts" : "cash_payments";

  const [{ data: vouchersList }, { data: returnsList }] = await Promise.all([
    supabase.from(voucherTable).select("id, notes"),
    supabase.from(retTable).select("id, original_invoice_id, grand_total"),
  ]);

  const allocsByVoucher = await fetchVoucherAllocationsMap(supabase, params.voucherType, vouchersList || []);

  const enriched: InvoiceAllocationInput[] = [];
  for (const item of normalized) {
    const { data: inv } = await supabase
      .from(invTable)
      .select("*")
      .eq("id", item.invoiceId)
      .maybeSingle();

    if (!inv) {
      throw new ArabicBusinessError("الفاتورة المحددة للتسوية غير موجودة.", 400, "INVOICE_NOT_FOUND");
    }

    const otherAllocated = sumMoney(
      Object.entries(allocsByVoucher)
        .filter(([vid]) => !params.voucherId || vid !== params.voucherId)
        .flatMap(([, list]) => list)
        .filter((a) => a.invoiceId === item.invoiceId)
        .map((a) => a.amount)
    );

    const linkedReturned = sumMoney(
      (returnsList || [])
        .filter((r: any) => r.original_invoice_id === item.invoiceId)
        .map((r: any) => roundMoney(r.grand_total))
    );
    const effectiveReturned = Math.max(roundMoney(inv.returned_amount || 0), linkedReturned);
    const initialPaid = extractInitialPaidOnInvoice(inv, kind);
    const grandTotal = roundMoney(inv.grand_total);
    const remainingDue = Math.max(0, subMoney(subMoney(grandTotal, effectiveReturned), addMoney(initialPaid, otherAllocated)));

    if (item.amount > remainingDue + 0.005) {
      throw new ArabicBusinessError(
        `المبلغ المخصص للفاتورة ${inv.invoice_number} (${item.amount.toFixed(2)}) يتجاوز المتبقي المستحق عليها (${remainingDue.toFixed(2)}).`,
        400,
        "ALLOCATION_EXCEEDS_INVOICE_DUE"
      );
    }

    enriched.push({
      invoiceId: item.invoiceId,
      invoiceNumber: inv.invoice_number,
      amount: item.amount,
    });
  }

  return enriched;
}

/**
 * Replaces allocations for a voucher in `voucher_allocations` and recomputes all affected invoices
 * (`paid_amount`, `returned_amount`, `due_amount`, `status`).
 */
export async function persistVoucherAllocationsAndRecomputeInvoices(
  supabase: any,
  params: {
    organizationId: string;
    voucherType: "cash_receipt" | "cash_payment";
    voucherId: string;
    allocations: InvoiceAllocationInput[];
    previousInvoiceIds?: string[];
  }
) {
  const affectedInvoiceIds = new Set<string>(params.previousInvoiceIds || []);

  // Fetch existing DB allocations for this voucher so we also recompute invoices that were unlinked
  try {
    const { data: prevDbAllocs, error: selErr } = await supabase
      .from("voucher_allocations")
      .select("invoice_id")
      .eq("voucher_type", params.voucherType)
      .eq("voucher_id", params.voucherId);
    if (!selErr) {
      for (const row of prevDbAllocs || []) {
        if (row.invoice_id) affectedInvoiceIds.add(String(row.invoice_id));
      }
      await supabase
        .from("voucher_allocations")
        .delete()
        .eq("voucher_type", params.voucherType)
        .eq("voucher_id", params.voucherId);

      if (params.allocations.length > 0) {
        const rows = params.allocations.map((a) => ({
          id: crypto.randomUUID(),
          organization_id: params.organizationId,
          voucher_type: params.voucherType,
          voucher_id: params.voucherId,
          invoice_id: a.invoiceId,
          invoice_number: a.invoiceNumber || null,
          amount: roundMoney(a.amount),
        }));
        const { error: insErr } = await supabase.from("voucher_allocations").insert(rows);
        if (insErr && !isMissingTableOrColumnErr(insErr)) throw insErr;
      }
    }
  } catch (e: any) {
    if (!isMissingTableOrColumnErr(e)) throw e;
  }

  for (const a of params.allocations) affectedInvoiceIds.add(a.invoiceId);

  const kind: "sales" | "purchase" = params.voucherType === "cash_receipt" ? "sales" : "purchase";
  for (const invId of affectedInvoiceIds) {
    await recomputeSingleInvoiceFromDB(supabase, kind, invId);
  }
}

/**
 * Recomputes a single sales or purchase invoice's `returned_amount`, `paid_amount`, `due_amount`, and `status`
 * directly from stored `voucher_allocations` + linked returns + `initial_paid_amount`.
 */
export async function recomputeSingleInvoiceFromDB(
  supabase: any,
  kind: "sales" | "purchase",
  invoiceId: string
) {
  if (!invoiceId) return null;
  const invTable = kind === "sales" ? "sales_invoices" : "purchase_invoices";
  const retTable = kind === "sales" ? "sales_returns" : "purchase_returns";
  const voucherTable = kind === "sales" ? "cash_receipts" : "cash_payments";
  const voucherType = kind === "sales" ? "cash_receipt" : "cash_payment";

  const { data: inv } = await supabase.from(invTable).select("*").eq("id", invoiceId).maybeSingle();
  if (!inv) return null;

  const [{ data: vouchersList }, { data: returnsList }] = await Promise.all([
    supabase.from(voucherTable).select("id, notes"),
    supabase.from(retTable).select("id, original_invoice_id, grand_total").eq("original_invoice_id", invoiceId),
  ]);

  const allocsByVoucher = await fetchVoucherAllocationsMap(supabase, voucherType, vouchersList || []);
  const allocatedSum = sumMoney(
    Object.values(allocsByVoucher)
      .flat()
      .filter((a) => a.invoiceId === invoiceId)
      .map((a) => a.amount)
  );
  const returnedSum = sumMoney((returnsList || []).map((r: any) => roundMoney(r.grand_total)));
  const initialPaid = extractInitialPaidOnInvoice(inv, kind);

  const next = calculateInvoiceFinancialState({
    grandTotal: roundMoney(inv.grand_total),
    returnedAmount: returnedSum,
    initialPaidAmount: initialPaid,
    allocatedAmount: allocatedSum,
  });

  const updatePayload: Record<string, any> = {
    paid_amount: next.paidAmount,
    due_amount: next.dueAmount,
    status: next.status,
    returned_amount: next.returnedAmount,
  };

  const { error: updErr } = await supabase.from(invTable).update(updatePayload).eq("id", invoiceId);
  if (updErr && isMissingTableOrColumnErr(updErr)) {
    // Fallback for legacy schemas before v00012 added `returned_amount`
    await supabase.from(invTable).update({
      paid_amount: next.paidAmount,
      due_amount: next.dueAmount,
      status: next.status,
    }).eq("id", invoiceId);
  } else if (updErr) {
    throw updErr;
  }

  return next;
}
