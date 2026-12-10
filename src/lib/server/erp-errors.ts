if (typeof window !== "undefined") {
  throw new Error("SECURITY_VIOLATION: erp-errors.ts is strictly server-only.");
}

/**
 * Known Arabic business-rule error (safe to show verbatim to end users).
 */
export class ArabicBusinessError extends Error {
  public code: string;
  public statusCode: number;
  public userMessage: string;

  constructor(userMessage: string, statusCode = 400, code = "BUSINESS_RULE_ERROR") {
    super(userMessage);
    this.name = "ArabicBusinessError";
    this.code = code;
    this.statusCode = statusCode;
    this.userMessage = userMessage;
  }
}

/**
 * Logs full technical error server-side and returns a clean Arabic user-facing message.
 * Never exposes SQL errors, Postgres constraint names, stack traces, or raw JSON.
 */
export function mapDatabaseErrorToArabic(error: any, action?: string): string {
  console.error(`[ERP DB Error] action=${action || "unknown"}:`, {
    message: error?.message,
    code: error?.code,
    details: error?.details,
    hint: error?.hint,
  });

  if (error instanceof ArabicBusinessError) {
    return error.userMessage;
  }

  const pgCode = String(error?.code || "");
  const isSalesAction =
    action === "create_sales_invoice" ||
    action === "create_sales_return" ||
    action === "pos_checkout";
  const isPurchaseAction =
    action === "create_purchase_invoice" || action === "create_purchase_return";

  if (pgCode === "23505") {
    return "رقم المستند أو الكود مسجل بالفعل، برجاء المحاولة مرة أخرى.";
  }

  if (pgCode === "23503") {
    if (isSalesAction) {
      return "تعذر حفظ الفاتورة، برجاء التحقق من بيانات العميل والمندوب والمخزن أو التواصل مع الدعم.";
    }
    if (isPurchaseAction) {
      return "تعذر حفظ فاتورة المشتريات، برجاء التحقق من بيانات المورد والمخزن أو التواصل مع الدعم.";
    }
    if (action?.startsWith("delete_")) {
      return "لا يمكن حذف هذا السجل لارتباطه بحركات أو مستندات مسجلة في النظام.";
    }
    return "تعذر إتمام العملية لارتباط السجل ببيانات غير متوفرة، برجاء المحاولة مرة أخرى أو التواصل مع الدعم.";
  }

  if (pgCode === "23514" || pgCode === "23502" || pgCode === "22P02") {
    if (isSalesAction) {
      return "تعذر حفظ الفاتورة لوجود بيانات غير مكتملة أو غير صالحة، برجاء المراجعة والمحاولة مرة أخرى.";
    }
    return "البيانات المدخلة غير مكتملة أو غير صالحة، برجاء المراجعة والمحاولة مرة أخرى.";
  }

  if (isSalesAction) {
    return "تعذر حفظ الفاتورة، برجاء المحاولة مرة أخرى أو التواصل مع الدعم.";
  }
  if (isPurchaseAction) {
    return "تعذر حفظ فاتورة المشتريات، برجاء المحاولة مرة أخرى أو التواصل مع الدعم.";
  }
  if (action === "create_cash_receipt") {
    return "تعذر حفظ سند القبض، برجاء المحاولة مرة أخرى أو التواصل مع الدعم.";
  }
  if (action === "create_cash_payment") {
    return "تعذر حفظ سند الصرف، برجاء المحاولة مرة أخرى أو التواصل مع الدعم.";
  }
  if (action === "create_journal_entry" || action === "update_journal_entry") {
    return "تعذر حفظ القيد المحاسبي، برجاء المحاولة مرة أخرى أو التواصل مع الدعم.";
  }

  return "تعذر إتمام العملية وحفظ البيانات، برجاء المحاولة مرة أخرى أو التواصل مع الدعم.";
}
