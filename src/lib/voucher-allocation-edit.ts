import { roundMoney } from "@/lib/money";

export interface AllocationEntryInput {
  invoiceId: string;
  amount: number;
}

export function getSavedVoucherAllocationsByInvoice(
  existingAllocations?: Array<{ invoiceId?: string | null; amount?: number | null }> | null
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const a of existingAllocations || []) {
    if (!a?.invoiceId) continue;
    const amt = roundMoney(Number(a.amount) || 0);
    if (amt > 0) {
      map[a.invoiceId] = roundMoney((map[a.invoiceId] || 0) + amt);
    }
  }
  return map;
}

/**
 * On create, the maximum allocatable amount is `invoice.dueAmount`.
 * On edit, the invoice's `dueAmount` already reflects the voucher's currently saved allocation,
 * so the true maximum is `remainingDue + existingVoucherAllocationOnInvoice`.
 */
export function getEffectiveMaxAllocationForInvoice(
  invoiceDueAmount: number | null | undefined,
  existingVoucherAllocationOnInvoice = 0
): number {
  const rem = Math.max(0, roundMoney(Number(invoiceDueAmount) || 0));
  const own = Math.max(0, roundMoney(Number(existingVoucherAllocationOnInvoice) || 0));
  return roundMoney(rem + own);
}

export function validateVoucherAllocationForm(params: {
  isAr: boolean;
  voucherAmount: number;
  allocations: AllocationEntryInput[];
  invoicesById: Map<string, { invoiceNumber?: string; dueAmount?: number }>;
  savedVoucherAllocsByInvoice: Record<string, number>;
}): { valid: true } | { valid: false; errorMessage: string } {
  const { isAr, voucherAmount, allocations, invoicesById, savedVoucherAllocsByInvoice } = params;
  const roundedVoucherAmt = roundMoney(Number(voucherAmount) || 0);
  const allocTotal = roundMoney(allocations.reduce((s, a) => s + roundMoney(a.amount || 0), 0));

  if (roundedVoucherAmt <= 0) {
    return {
      valid: false,
      errorMessage: isAr ? "يرجى إدخال مبلغ صحيح أكبر من الصفر" : "Please enter a valid amount greater than 0",
    };
  }

  for (const entry of allocations) {
    const amt = roundMoney(entry.amount || 0);
    if (amt <= 0) continue;
    const inv = invoicesById.get(entry.invoiceId);
    if (!inv) continue;
    const maxDue = getEffectiveMaxAllocationForInvoice(inv.dueAmount, savedVoucherAllocsByInvoice[entry.invoiceId] || 0);
    if (amt > maxDue + 0.005) {
      return {
        valid: false,
        errorMessage: isAr
          ? `المبلغ المخصص للفاتورة ${inv.invoiceNumber || entry.invoiceId} (${amt.toFixed(2)}) يتجاوز الحد الأقصى المتاح (${maxDue.toFixed(2)}).`
          : `Allocated amount for invoice ${inv.invoiceNumber || entry.invoiceId} (${amt.toFixed(2)}) exceeds available maximum (${maxDue.toFixed(2)}).`,
      };
    }
  }

  if (allocTotal > roundedVoucherAmt + 0.005) {
    return {
      valid: false,
      errorMessage: isAr
        ? `مجموع التوزيعات على الفواتير (${allocTotal.toFixed(2)}) يتجاوز قيمة السند (${roundedVoucherAmt.toFixed(2)}).`
        : `Allocations total (${allocTotal.toFixed(2)}) exceeds voucher amount (${roundedVoucherAmt.toFixed(2)}).`,
    };
  }

  return { valid: true };
}
