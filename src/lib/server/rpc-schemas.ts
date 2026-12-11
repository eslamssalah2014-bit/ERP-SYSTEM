import { z } from "zod";

if (typeof window !== "undefined") {
  throw new Error("SECURITY_VIOLATION: rpc-schemas.ts is strictly server-only.");
}

const blankToUndefined = (v: unknown) =>
  v === null || v === undefined || (typeof v === "string" && v.trim() === "") ? undefined : v;

const optionalId = z.preprocess(
  blankToUndefined,
  z.string().trim().min(1).max(128).nullable().optional()
);
const optionalUuid = z.preprocess(
  blankToUndefined,
  z.string().trim().uuid().optional()
);
const optionalNum = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
  z.number().finite().optional()
);
const nonNegNum = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? 0 : Number(v)),
  z.number().finite().min(0)
);

export const invoiceLineSchema = z.object({
  id: optionalId,
  productId: optionalId,
  productName: z.string().max(500).optional(),
  sku: z.string().max(150).optional(),
  quantity: z.preprocess((v) => Number(v ?? 0), z.number().finite().positive()),
  unitPrice: optionalNum,
  unitCost: optionalNum,
  costPrice: optionalNum,
  discountPercent: optionalNum,
  discountAmount: optionalNum,
  taxRate: optionalNum,
  taxAmount: optionalNum,
  total: optionalNum,
  warehouseId: optionalId,
});

export const paymentSplitSchema = z.object({
  method: z.enum(["cash", "card", "credit"]),
  amount: nonNegNum,
  treasuryAccountId: optionalId,
});

export const salesInvoicePayloadSchema = z
  .object({
    id: optionalId,
    organizationId: optionalId,
    branchId: optionalId,
    invoiceType: z.string().max(40).optional(),
    invoiceNumber: z.string().max(120).optional(),
    date: z.string().max(32).optional(),
    dueDate: z.string().max(32).optional(),
    customerId: optionalId,
    customerName: z.string().max(255).optional(),
    customerTaxNumber: z.string().max(100).optional(),
    salesRepId: optionalId,
    salesRepName: z.string().max(255).optional(),
    warehouseId: optionalId,
    status: z.string().max(40).optional(),
    paymentMethod: z.string().max(40).optional(),
    treasuryAccountId: optionalId,
    cardTreasuryId: optionalId,
    paymentSplits: z.array(paymentSplitSchema).optional(),
    items: z.array(invoiceLineSchema).min(1),
    subtotal: optionalNum,
    discountType: z.string().max(30).optional(),
    discountValue: optionalNum,
    discountTotal: optionalNum,
    taxTotal: optionalNum,
    grandTotal: optionalNum,
    paidAmount: optionalNum,
    dueAmount: optionalNum,
    notes: z.string().max(5000).nullable().optional(),
    createdBy: z.string().max(255).optional(),
    shiftId: optionalId,
    posShiftId: optionalId,
    isPos: z.boolean().optional(),
    source: z.string().max(40).optional(),
    clientRequestId: optionalUuid,
    client_request_id: optionalUuid,
  })
  .passthrough();

export const purchaseInvoicePayloadSchema = z
  .object({
    id: optionalId,
    organizationId: optionalId,
    branchId: optionalId,
    invoiceType: z.string().max(40).optional(),
    invoiceNumber: z.string().max(120).optional(),
    date: z.string().max(32).optional(),
    dueDate: z.string().max(32).optional(),
    supplierId: optionalId,
    supplierName: z.string().max(255).optional(),
    warehouseId: optionalId,
    status: z.string().max(40).optional(),
    items: z.array(invoiceLineSchema).min(1),
    subtotal: optionalNum,
    discountType: z.string().max(30).optional(),
    discountValue: optionalNum,
    discountTotal: optionalNum,
    taxTotal: optionalNum,
    grandTotal: optionalNum,
    paidAmount: optionalNum,
    dueAmount: optionalNum,
    notes: z.string().max(5000).nullable().optional(),
    createdBy: z.string().max(255).optional(),
    clientRequestId: optionalUuid,
    client_request_id: optionalUuid,
  })
  .passthrough();

export const allocationItemSchema = z.object({
  invoiceId: z.string().uuid(),
  invoiceNumber: z.string().max(120).optional(),
  amount: z.preprocess((v) => Number(v ?? 0), z.number().finite().positive()),
});

export const cashVoucherPayloadSchema = z
  .object({
    id: optionalId,
    organizationId: optionalId,
    branchId: optionalId,
    receiptNumber: z.string().max(120).optional(),
    paymentNumber: z.string().max(120).optional(),
    date: z.string().max(32).optional(),
    customerId: optionalId,
    supplierId: optionalId,
    partyName: z.string().max(255).optional(),
    category: z.string().max(60).optional(),
    treasuryAccountId: optionalId,
    expenseAccountId: optionalId,
    amount: z.preprocess((v) => Number(v ?? 0), z.number().finite().positive()),
    reference: z.string().max(255).nullable().optional(),
    notes: z.string().max(5000).nullable().optional(),
    invoiceAllocations: z.array(allocationItemSchema).optional(),
    allocations: z.array(allocationItemSchema).optional(),
    createdBy: z.string().max(255).optional(),
    clientRequestId: optionalUuid,
    client_request_id: optionalUuid,
  })
  .passthrough();

export const returnPayloadSchema = z
  .object({
    id: optionalId,
    organizationId: optionalId,
    branchId: optionalId,
    returnNumber: z.string().max(120).optional(),
    date: z.string().max(32).optional(),
    customerId: optionalId,
    supplierId: optionalId,
    originalInvoiceId: optionalId,
    warehouseId: optionalId,
    refundMethod: z.string().max(40).optional(),
    treasuryAccountId: optionalId,
    items: z.array(invoiceLineSchema).min(1),
    subtotal: optionalNum,
    taxTotal: optionalNum,
    grandTotal: optionalNum,
    reason: z.string().max(1000).nullable().optional(),
    notes: z.string().max(5000).nullable().optional(),
    createdBy: z.string().max(255).optional(),
    clientRequestId: optionalUuid,
    client_request_id: optionalUuid,
  })
  .passthrough();

export const stockAdjustmentLineSchema = z.object({
  productId: z.string().uuid(),
  productName: z.string().max(500).optional(),
  sku: z.string().max(150).optional(),
  countedQuantity: z.preprocess((v) => Number(v), z.number().finite().min(0)),
});

export const stockAdjustmentPayloadSchema = z
  .object({
    id: optionalId,
    organizationId: optionalId,
    branchId: optionalId,
    adjustmentNumber: z.string().max(120).optional(),
    date: z.string().max(32).optional(),
    warehouseId: z.string().uuid(),
    reason: z.string().trim().min(1).max(1000),
    notes: z.string().max(5000).nullable().optional(),
    items: z.array(stockAdjustmentLineSchema).min(1),
    createdBy: z.string().max(255).optional(),
    clientRequestId: optionalUuid,
    client_request_id: optionalUuid,
  })
  .passthrough();

export const productOpeningStockPayloadSchema = z
  .object({
    id: optionalId,
    organizationId: optionalId,
    branchId: optionalId,
    sku: z.string().max(120).optional(),
    barcode: z.string().max(120).nullable().optional(),
    nameAr: z.string().max(255).optional(),
    nameEn: z.string().max(255).optional(),
    costPrice: nonNegNum.optional(),
    sellingPrice: nonNegNum.optional(),
    taxRate: nonNegNum.optional(),
    minStockLevel: nonNegNum.optional(),
    categoryId: optionalId,
    unitId: optionalId,
    warehouseStock: z.record(z.string(), z.preprocess((v) => Number(v ?? 0), z.number().finite())).optional(),
    clientRequestId: optionalUuid,
    client_request_id: optionalUuid,
  })
  .passthrough();

export const partyOpeningPayloadSchema = z
  .object({
    id: optionalId,
    organizationId: optionalId,
    branchId: optionalId,
    code: z.string().max(100).optional(),
    nameAr: z.string().max(255).optional(),
    nameEn: z.string().max(255).optional(),
    mobile: z.string().max(80).nullable().optional(),
    email: z.string().max(255).nullable().optional(),
    address: z.string().max(1000).nullable().optional(),
    city: z.string().max(120).nullable().optional(),
    taxNumber: z.string().max(120).nullable().optional(),
    openingBalance: optionalNum,
    clientRequestId: optionalUuid,
    client_request_id: optionalUuid,
  })
  .passthrough();

export const posShiftPayloadSchema = z
  .object({
    id: optionalId,
    shiftId: optionalId,
    organizationId: optionalId,
    branchId: optionalId,
    treasuryAccountId: optionalId,
    openingBalance: optionalNum,
    openingCash: optionalNum,
    closingBalance: optionalNum,
    actualCash: optionalNum,
    notes: z.string().max(2000).nullable().optional(),
    clientRequestId: optionalUuid,
    client_request_id: optionalUuid,
  })
  .passthrough();

export const deleteIdSchema = z.object({
  id: z.string().uuid(),
});
