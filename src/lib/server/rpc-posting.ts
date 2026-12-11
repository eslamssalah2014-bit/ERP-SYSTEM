import { PoolClient } from "pg";
import { ZodTypeAny } from "zod";
import { ArabicBusinessError, mapDatabaseErrorToArabic } from "@/lib/server/erp-errors";
import { assertSafeSchemaName, withTenantTransaction } from "@/lib/server/pg-pool";
import {
  cashVoucherPayloadSchema,
  deleteIdSchema,
  partyOpeningPayloadSchema,
  posShiftPayloadSchema,
  productOpeningStockPayloadSchema,
  purchaseInvoicePayloadSchema,
  returnPayloadSchema,
  salesInvoicePayloadSchema,
  stockAdjustmentPayloadSchema,
} from "@/lib/server/rpc-schemas";

if (typeof window !== "undefined") {
  throw new Error("SECURITY_VIOLATION: rpc-posting.ts is strictly server-only.");
}

function parseDetailJson(detail: unknown): Record<string, any> {
  if (!detail || typeof detail !== "string") return {};
  try {
    return JSON.parse(detail);
  } catch {
    return {};
  }
}

/**
 * Translates structured PostgreSQL P0001 custom error keys & schema constraint errors
 * into exact Arabic user-facing messages (`ArabicBusinessError`).
 */
export function mapRpcErrorToArabic(err: any, action: string): Error {
  if (err instanceof ArabicBusinessError) return err;

  if (err?.code === "P0001") {
    const key = String(err.message || "").trim();
    const d = parseDetailJson(err.detail);

    switch (key) {
      case "NO_OPEN_POS_SHIFT":
      case "POS_SHIFT_REQUIRED":
        return new ArabicBusinessError("يجب فتح وردية كاشير أولاً قبل تسجيل مبيعات نقطة البيع.", 400, key);
      case "POS_SHIFT_CLOSED":
        return new ArabicBusinessError("وردية الكاشير المحددة مغلقة بالفعل.", 400, key);
      case "PERIOD_CLOSED":
        return new ArabicBusinessError(
          `الفترة المحاسبية للتاريخ (${d.date || ""}) مغلقة ولا يمكن الترحيل عليها.`,
          400,
          key
        );
      case "INSUFFICIENT_STOCK":
        return new ArabicBusinessError(
          `الكمية المتاحة من الصنف (${d.productName || ""}) هي ${d.available ?? 0} فقط، والمطلوب ${d.requested ?? 0}. (يمكن السماح بالرصيد السالب من الإعدادات)`,
          400,
          key
        );
      case "NEGATIVE_STOCK_BLOCKED":
        return new ArabicBusinessError(
          `لا يمكن أن يصبح رصيد المخزون سالباً في المستودع (المتاح: ${d.available ?? 0}).`,
          400,
          key
        );
      case "INSUFFICIENT_TREASURY_BALANCE":
        return new ArabicBusinessError(
          `رصيد الخزينة/البنك (${d.treasuryName || "الخزينة"}: ${d.availableBalance ?? d.balance ?? 0}) لا يكفي لصرف مبلغ ${d.requestedAmount ?? d.requested ?? 0}.`,
          400,
          key
        );
      case "ALLOCATION_EXCEEDS_VOUCHER":
        return new ArabicBusinessError(
          `مجموع التوزيعات على الفواتير (${d.allocSum ?? 0}) يتجاوز مبلغ السند (${d.voucherAmount ?? 0}).`,
          400,
          key
        );
      case "ALLOCATION_EXCEEDS_INVOICE_DUE":
        return new ArabicBusinessError(
          `المبلغ المخصص (${d.allocated ?? 0}) يتجاوز المتبقي المستحق على الفاتورة ${d.invoiceNumber || ""} (${d.remaining ?? 0}).`,
          400,
          key
        );
      case "NEGATIVE_ALLOCATION":
        return new ArabicBusinessError("قيمة التخصيص على الفاتورة لا يمكن أن تكون سالبة.", 400, key);
      case "INVALID_VOUCHER_AMOUNT":
        return new ArabicBusinessError("يجب أن يكون مبلغ السند أكبر من صفر.", 400, key);
      case "INVOICE_NOT_FOUND":
        return new ArabicBusinessError("الفاتورة المحددة للتخصيص غير موجودة.", 400, key);
      case "ORIGINAL_INVOICE_NOT_FOUND":
        return new ArabicBusinessError("الفاتورة الأصلية المحددة غير موجودة.", 400, key);
      case "CANNOT_RETURN_QUOTATION":
        return new ArabicBusinessError("لا يمكن عمل مرتجع مبيعات على عرض أسعار.", 400, key);
      case "CANNOT_RETURN_PO":
        return new ArabicBusinessError("لا يمكن عمل مرتجع مشتريات على أمر شراء.", 400, key);
      case "ITEM_NOT_IN_ORIGINAL_INVOICE":
        return new ArabicBusinessError(`الصنف (${d.productName || ""}) غير موجود في الفاتورة الأصلية.`, 400, key);
      case "RETURN_QTY_EXCEEDS_INVOICE":
        return new ArabicBusinessError(
          `الكمية المرتجعة من (${d.productName || ""}) هي ${d.requested ?? 0} وتتجاوز المتاح للإرجاع (${d.remaining ?? 0}).`,
          400,
          key
        );
      case "NON_LEAF_ACCOUNT_POSTING":
        return new ArabicBusinessError(
          `لا يمكن الترحيل المحاسبي على الحساب الرئيسي (${d.accountCode || ""} ${d.accountName || ""})؛ يجب اختيار حساب فرعي نهائي فقط.`,
          400,
          key
        );
      case "UNBALANCED_JOURNAL_ENTRY":
        return new ArabicBusinessError(
          `القيد المحاسبي غير متوازن: إجمالي المدين (${d.totalDebit ?? 0}) لا يساوي إجمالي الدائن (${d.totalCredit ?? 0}).`,
          400,
          key
        );
      case "COA_ACCOUNTS_MISSING":
        return new ArabicBusinessError("شجرة الحسابات غير مكتملة، يرجى مراجعة الحسابات الافتراضية.", 400, key);
      case "WAREHOUSE_REQUIRED":
        return new ArabicBusinessError("يرجى تحديد المستودع لإتمام العملية.", 400, key);
      case "TREASURY_NOT_FOUND":
        return new ArabicBusinessError("الخزينة أو البنك المحدد غير موجود.", 400, key);
      case "CUSTOMER_NOT_FOUND":
        return new ArabicBusinessError("العميل المحدد غير موجود.", 400, key);
      case "SUPPLIER_NOT_FOUND":
        return new ArabicBusinessError("المورد المحدد غير موجود.", 400, key);
      case "PRODUCT_NOT_FOUND":
        return new ArabicBusinessError("الصنف المحدد غير موجود.", 400, key);
      case "DUPLICATE_CUSTOMER_NAME":
        return new ArabicBusinessError(`اسم العميل "${d.name || ""}" مسجل بالفعل.`, 400, key);
      case "DUPLICATE_CUSTOMER_MOBILE":
        return new ArabicBusinessError(`رقم الجوال "${d.mobile || ""}" مسجل بالفعل لعميل آخر.`, 400, key);
      case "DUPLICATE_CUSTOMER_TAX":
        return new ArabicBusinessError(`الرقم الضريبي "${d.taxNumber || ""}" مسجل بالفعل لعميل آخر.`, 400, key);
      case "DUPLICATE_SUPPLIER_NAME":
        return new ArabicBusinessError(`اسم المورد "${d.name || ""}" مسجل بالفعل.`, 400, key);
      case "DUPLICATE_SUPPLIER_MOBILE":
        return new ArabicBusinessError(`رقم الجوال "${d.mobile || ""}" مسجل بالفعل لمورد آخر.`, 400, key);
      case "DUPLICATE_SUPPLIER_TAX":
        return new ArabicBusinessError(`الرقم الضريبي "${d.taxNumber || ""}" مسجل بالفعل لمورد آخر.`, 400, key);
      case "ADJUSTMENT_REASON_REQUIRED":
        return new ArabicBusinessError("يرجى إدخال سبب تسوية المخزون.", 400, key);
      case "ADJUSTMENT_ITEMS_REQUIRED":
        return new ArabicBusinessError("يرجى إضافة صنف واحد على الأقل للتسوية.", 400, key);
      case "INVALID_COUNTED_QTY":
        return new ArabicBusinessError("الكمية الفعلية لا يمكن أن تكون سالبة.", 400, key);
      case "NO_ADJUSTMENT_DIFFERENCE":
        return new ArabicBusinessError("لا يوجد فروقات بين الكمية الدفترية والفعلية في المستند.", 400, key);
      case "INVALID_SPLIT_TOTAL":
        return new ArabicBusinessError(
          `مجموع مبالغ الدفع المقسم (${d.splitSum ?? 0}) يجب أن يساوي إجمالي الفاتورة (${d.grandTotal ?? 0}).`,
          400,
          key
        );
      case "INVOICE_HAS_LINKED_DOCS":
        return new ArabicBusinessError(
          "لا يمكن حذف الفاتورة لوجود سندات أو مرتجعات مرتبطة بها — احذفها أولاً",
          400,
          key
        );
      default:
        return new ArabicBusinessError(mapDatabaseErrorToArabic(err, action), 400, key || "BUSINESS_RULE_ERROR");
    }
  }

  if (err?.code === "23514") {
    const constraint = String(err?.constraint || err?.message || "");
    if (constraint.includes("balanced_journal")) {
      return new ArabicBusinessError(
        "القيد المحاسبي غير متوازن: إجمالي المدين يجب أن يساوي إجمالي الدائن.",
        400,
        "UNBALANCED_JOURNAL_ENTRY"
      );
    }
    return new ArabicBusinessError(
      "البيانات المدخلة لا تستوفي القيود المحاسبية المطلوبة (لا يمكن إدخال قيم سالبة أو غير متزنة).",
      400,
      "CHECK_CONSTRAINT_VIOLATION"
    );
  }

  return err;
}

function validateWithZod<T>(schema: ZodTypeAny, data: unknown, action: string): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    console.warn(`[RPC Shape Validation Failed] action=${action}:`, parsed.error.issues);
    throw new ArabicBusinessError(
      "البيانات المدخلة غير مكتملة أو غير صالحة، برجاء المراجعة والمحاولة مرة أخرى.",
      400,
      "INVALID_PAYLOAD_SHAPE"
    );
  }
  return parsed.data as T;
}

export interface RpcActionContext {
  schemaName: string;
  organizationId: string;
  actorUserId: string | null;
  actorName?: string | null;
  tenantSchemaVersion?: string | null;
  clientOverride?: PoolClient;
  allowTestFailureInjection?: boolean;
}

const RPC_ACTION_MAP: Record<
  string,
  {
    fnName: string;
    isDelete?: boolean;
    schema?: ZodTypeAny;
    partyType?: "customer" | "supplier";
    isUpdate?: boolean;
    forcePos?: boolean;
  }
> = {
  create_sales_invoice: { fnName: "post_sales_invoice", schema: salesInvoicePayloadSchema },
  post_pos_sale: { fnName: "post_pos_sale", schema: salesInvoicePayloadSchema, forcePos: true },
  create_purchase_invoice: { fnName: "post_purchase_invoice", schema: purchaseInvoicePayloadSchema },
  create_cash_receipt: { fnName: "post_cash_receipt", schema: cashVoucherPayloadSchema },
  update_cash_receipt: { fnName: "post_cash_receipt", schema: cashVoucherPayloadSchema },
  create_cash_payment: { fnName: "post_cash_payment", schema: cashVoucherPayloadSchema },
  update_cash_payment: { fnName: "post_cash_payment", schema: cashVoucherPayloadSchema },
  create_sales_return: { fnName: "post_sales_return", schema: returnPayloadSchema },
  create_purchase_return: { fnName: "post_purchase_return", schema: returnPayloadSchema },
  create_stock_adjustment: { fnName: "post_stock_adjustment", schema: stockAdjustmentPayloadSchema },
  create_product: { fnName: "post_product_opening_stock", schema: productOpeningStockPayloadSchema },
  create_customer: { fnName: "post_party_opening_balance", schema: partyOpeningPayloadSchema, partyType: "customer", isUpdate: false },
  update_customer: { fnName: "post_party_opening_balance", schema: partyOpeningPayloadSchema, partyType: "customer", isUpdate: true },
  create_supplier: { fnName: "post_party_opening_balance", schema: partyOpeningPayloadSchema, partyType: "supplier", isUpdate: false },
  update_supplier: { fnName: "post_party_opening_balance", schema: partyOpeningPayloadSchema, partyType: "supplier", isUpdate: true },
  open_pos_shift: { fnName: "open_pos_shift", schema: posShiftPayloadSchema },
  close_pos_shift: { fnName: "close_pos_shift", schema: posShiftPayloadSchema },
  delete_sales_invoice: { fnName: "delete_sales_invoice", isDelete: true },
  delete_purchase_invoice: { fnName: "delete_purchase_invoice", isDelete: true },
  delete_cash_receipt: { fnName: "delete_cash_receipt", isDelete: true },
  delete_cash_payment: { fnName: "delete_cash_payment", isDelete: true },
  delete_sales_return: { fnName: "delete_sales_return", isDelete: true },
  delete_purchase_return: { fnName: "delete_purchase_return", isDelete: true },
  delete_stock_adjustment: { fnName: "delete_stock_adjustment", isDelete: true },
};

export function supportsRpcAction(action: string): boolean {
  return Boolean(RPC_ACTION_MAP[action]);
}

/**
 * Executes an ERP posting or delete/void operation inside the tenant's PostgreSQL
 * atomic PL/pgSQL function over a single BEGIN..COMMIT transaction.
 */
export async function executeAtomicRpcAction(
  action: string,
  rawPayload: any,
  ctx: RpcActionContext
): Promise<any> {
  const spec = RPC_ACTION_MAP[action];
  if (!spec) {
    throw new Error(`UNSUPPORTED_RPC_ACTION: ${action}`);
  }

  const versionNum = Number(String(ctx.tenantSchemaVersion || "0").replace(/\D/g, "")) || 0;
  if (versionNum > 0 && versionNum < 13) {
    throw new ArabicBusinessError(
      `قاعدة بيانات الشركة على الإصدار v${ctx.tenantSchemaVersion || "00012"} وتحتاج إلى الترقية للإصدار v00013 لتشغيل محرك الترحيل الذري.`,
      409,
      "TENANT_MIGRATION_REQUIRED"
    );
  }

  const safeSchema = assertSafeSchemaName(ctx.schemaName);

  try {
    if (spec.isDelete) {
      const entityId = typeof rawPayload === "string" ? rawPayload : rawPayload?.id;
      const valid = validateWithZod<{ id: string }>(deleteIdSchema, { id: entityId }, action);
      return await withTenantTransaction(
        safeSchema,
        async (client) => {
          const res = await client.query(
            `SELECT "${safeSchema}"."${spec.fnName}"($1::uuid, $2::uuid) AS res`,
            [valid.id, ctx.actorUserId]
          );
          return res.rows[0]?.res || { success: true, id: valid.id };
        },
        { clientOverride: ctx.clientOverride }
      );
    }

    const validatedPayload = spec.schema
      ? validateWithZod<Record<string, any>>(spec.schema, rawPayload || {}, action)
      : { ...(rawPayload || {}) };

    const enrichedPayload: Record<string, any> = {
      ...validatedPayload,
      organizationId: validatedPayload.organizationId || ctx.organizationId,
    };
    if (!ctx.allowTestFailureInjection) {
      delete enrichedPayload.__injectFailureAfterJournal;
    }

    if (!enrichedPayload.createdBy && ctx.actorName) {
      enrichedPayload.createdBy = ctx.actorName;
    }
    if (spec.partyType) {
      enrichedPayload.partyType = spec.partyType;
      enrichedPayload.isUpdate = Boolean(spec.isUpdate);
    }
    if (spec.forcePos) {
      enrichedPayload.isPos = true;
    }

    return await withTenantTransaction(
      safeSchema,
      async (client) => {
        const res = await client.query(
          `SELECT "${safeSchema}"."${spec.fnName}"($1::jsonb, $2::uuid) AS res`,
          [JSON.stringify(enrichedPayload), ctx.actorUserId]
        );
        return res.rows[0]?.res;
      },
      { clientOverride: ctx.clientOverride }
    );
  } catch (err: any) {
    throw mapRpcErrorToArabic(err, action);
  }
}
