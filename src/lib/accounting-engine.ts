import {
  Account, AccountType, JournalEntry, JournalLine, SalesInvoice,
  PurchaseInvoice, SalesReturn, PurchaseReturn, CashReceipt, CashPayment, StockMovement,
  StockCardRecord, TrialBalanceRow, AgingBucket, Customer, Supplier,
  Product, ProductCategory, ProductUnit, Warehouse, StockBalanceReportRow,
  CheckRecord, TreasuryAccount, TreasuryStatementRow,
  FixedAsset, AssetDepreciationCalculation, AssetDepreciationReportRow
} from "@/types/erp";
import { roundMoney, addMoney, subMoney, mulMoney } from "@/lib/money";

// Helper: Check if account has no child accounts (postable leaf)
function isLeafAcc(acc: Account, accounts: Account[]): boolean {
  const code = String(acc.code || "").trim();
  return !accounts.some(
    (sub) =>
      sub.id !== acc.id &&
      (sub.parentId === acc.id ||
        (!sub.parentId && code && String(sub.code || "").trim().startsWith(code) && String(sub.code || "").trim() !== code))
  );
}

// Helper: Resolve postable leaf account by primary codes with backward compatibility
function findAccount(accounts: Account[], candidateCodes: string[], fallbackType?: string): Account {
  const leafAccounts = accounts.filter((a) => isLeafAcc(a, accounts));
  for (const c of candidateCodes) {
    const foundLeaf = leafAccounts.find((a) => a.code === c);
    if (foundLeaf) return foundLeaf;
  }
  for (const c of candidateCodes) {
    const found = accounts.find((a) => a.code === c);
    if (found) return found;
  }
  if (fallbackType) {
    const byTypeLeaf = leafAccounts.find((a) => a.type === fallbackType);
    if (byTypeLeaf) return byTypeLeaf;
    const byType = accounts.find((a) => a.type === fallbackType && a.level >= 3);
    if (byType) return byType;
    const byTypeAny = accounts.find((a) => a.type === fallbackType);
    if (byTypeAny) return byTypeAny;
  }
  return accounts[0] || {
    id: "00000000-0000-0000-0001-000001101001",
    organizationId: "",
    code: "1101001",
    nameAr: "صندوق رئيسي",
    nameEn: "Main Cash",
    type: "assets",
    level: 4,
    nature: "debit",
    balance: 0,
    currency: "EGP",
    isActive: true,
    isSystem: true
  };
}

export function generateSalesInvoiceJournal(
  invoice: SalesInvoice,
  accounts: Account[],
  cogsAmount: number = 0,
  treasuryAccounts: TreasuryAccount[] = []
): Omit<JournalEntry, "id"> {
  const arAccount = findAccount(accounts, ["1102001", "1102", "1120"], "assets");
  const cashFallbackAcc = findAccount(accounts, ["1101001", "1101", "1110"], "assets");
  const bankFallbackAcc = findAccount(accounts, ["1101002", "1101", "1115"], "assets");
  const salesAccount = findAccount(accounts, ["4101001", "4101", "4100"], "revenue");
  const vatOutAccount = findAccount(accounts, ["2102002", "2102", "2130", "2100"], "liabilities");
  const cogsAccount = findAccount(accounts, ["5101001", "5101", "5100"], "expense");
  const invAccount = findAccount(accounts, ["1103001", "1103", "1130"], "assets");

  const discount = Number(invoice.discountTotal) || 0;
  const netSalesAmount = Math.max(0, invoice.subtotal - discount);
  const grandTotal = Number(invoice.grandTotal) || 0;

  const findTreasuryGlAccount = (treasuryId: string | undefined, kind: "cash" | "card"): Account => {
    const isCashType = (t: TreasuryAccount) => t.type === "cash_box" || (t.type as string) === "cash";
    const isBankType = (t: TreasuryAccount) => t.type === "bank_account" || (t.type as string) === "bank";
    const chosen =
      (treasuryId ? treasuryAccounts.find((t) => t.id === treasuryId) : undefined) ||
      (kind === "cash"
        ? treasuryAccounts.find((t) => isCashType(t) && t.isDefault) || treasuryAccounts.find(isCashType)
        : treasuryAccounts.find((t) => isBankType(t) && t.isDefault) || treasuryAccounts.find(isBankType));
    if (chosen?.glAccountId) {
      const gl = accounts.find((a) => a.id === chosen.glAccountId);
      if (gl) return gl;
    }
    return kind === "card" ? bankFallbackAcc : cashFallbackAcc;
  };

  const lines: JournalLine[] = [];

  if (invoice.paymentSplits && invoice.paymentSplits.length > 0) {
    invoice.paymentSplits.forEach((sp, idx) => {
      const amt = Number(sp.amount) || 0;
      if (amt <= 0) return;
      if (sp.method === "cash") {
        const cashAcc = findTreasuryGlAccount(sp.treasuryAccountId || invoice.treasuryAccountId, "cash");
        lines.push({
          id: `jl_cash_${idx}`,
          accountId: cashAcc.id,
          accountCode: cashAcc.code,
          accountName: cashAcc.nameAr,
          debit: amt,
          credit: 0,
          description: `تحصيل نقدي فاتورة مبيعات ${invoice.invoiceNumber} - ${invoice.customerName}`,
        });
      } else if (sp.method === "card") {
        const cardAcc = findTreasuryGlAccount(sp.treasuryAccountId || invoice.treasuryAccountId, "card");
        lines.push({
          id: `jl_card_${idx}`,
          accountId: cardAcc.id,
          accountCode: cardAcc.code,
          accountName: cardAcc.nameAr,
          debit: amt,
          credit: 0,
          description: `تحصيل شبكة/بطاقة فاتورة مبيعات ${invoice.invoiceNumber} - ${invoice.customerName}`,
        });
      } else {
        lines.push({
          id: `jl_ar_${idx}`,
          accountId: arAccount.id,
          accountCode: arAccount.code,
          accountName: arAccount.nameAr,
          debit: amt,
          credit: 0,
          description: `استحقاق آجل فاتورة مبيعات ${invoice.invoiceNumber} - ${invoice.customerName}`,
        });
      }
    });
  } else if (invoice.paymentMethod === "cash" || ((invoice.status === "paid" || invoice.status === "partially_paid") && (Number(invoice.paidAmount) || 0) > 0 && invoice.paymentMethod !== "credit")) {
    const paidPortion = Math.min(grandTotal, Math.max(0, Number(invoice.paidAmount) || (invoice.status === "paid" ? grandTotal : 0)));
    const remDue = Math.max(0, grandTotal - paidPortion);
    const kind: "cash" | "card" = invoice.paymentMethod === "card" ? "card" : "cash";
    if (paidPortion > 0) {
      const targetAcc = findTreasuryGlAccount(invoice.treasuryAccountId, kind);
      lines.push({
        id: `jl_${kind}`,
        accountId: targetAcc.id,
        accountCode: targetAcc.code,
        accountName: targetAcc.nameAr,
        debit: paidPortion,
        credit: 0,
        description: `${kind === "card" ? "تحصيل شبكة/بطاقة" : "تحصيل نقدي"} فاتورة مبيعات ${invoice.invoiceNumber} - ${invoice.customerName}`,
      });
    }
    if (remDue > 0) {
      lines.push({
        id: "jl_ar",
        accountId: arAccount.id,
        accountCode: arAccount.code,
        accountName: arAccount.nameAr,
        debit: remDue,
        credit: 0,
        description: `استحقاق آجل فاتورة مبيعات ${invoice.invoiceNumber} - ${invoice.customerName}`,
      });
    }
  } else if (invoice.paymentMethod === "card") {
    const cardAcc = findTreasuryGlAccount(invoice.treasuryAccountId, "card");
    lines.push({
      id: "jl_card",
      accountId: cardAcc.id,
      accountCode: cardAcc.code,
      accountName: cardAcc.nameAr,
      debit: grandTotal,
      credit: 0,
      description: `تحصيل شبكة/بطاقة فاتورة مبيعات ${invoice.invoiceNumber} - ${invoice.customerName}`,
    });
  } else {
    lines.push({
      id: "jl_ar",
      accountId: arAccount.id,
      accountCode: arAccount.code,
      accountName: arAccount.nameAr,
      debit: grandTotal,
      credit: 0,
      description: `استحقاق فاتورة مبيعات ${invoice.invoiceNumber} - ${invoice.customerName}`,
    });
  }

  lines.push({
    id: "jl_rev",
    accountId: salesAccount.id,
    accountCode: salesAccount.code,
    accountName: salesAccount.nameAr,
    debit: 0,
    credit: netSalesAmount,
    description: `إيراد مبيعات بضاعة صافي فاتورة ${invoice.invoiceNumber}`,
  });

  if (invoice.taxTotal > 0) {
    lines.push({
      id: "jl_vat",
      accountId: vatOutAccount.id,
      accountCode: vatOutAccount.code,
      accountName: vatOutAccount.nameAr,
      debit: 0,
      credit: invoice.taxTotal,
      description: `ضريبة القيمة المضافة المستحقة (مخرجات) فاتورة ${invoice.invoiceNumber}`,
    });
  }

  if (cogsAmount > 0) {
    lines.push(
      {
        id: "jl_cogs",
        accountId: cogsAccount.id,
        accountCode: cogsAccount.code,
        accountName: cogsAccount.nameAr,
        debit: cogsAmount,
        credit: 0,
        description: `إثبات تكلفة البضاعة المباعة (COGS) فاتورة ${invoice.invoiceNumber}`,
      },
      {
        id: "jl_inv",
        accountId: invAccount.id,
        accountCode: invAccount.code,
        accountName: invAccount.nameAr,
        debit: 0,
        credit: cogsAmount,
        description: `صرف بضاعة من المخزن فاتورة ${invoice.invoiceNumber}`,
      }
    );
  }

  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);

  return {
    organizationId: invoice.organizationId,
    branchId: invoice.branchId,
    entryNumber: "JV-SALES-" + invoice.invoiceNumber,
    date: invoice.date,
    referenceType: "sales_invoice",
    referenceId: invoice.id,
    description: `إثبات مبيعات ومخزون فاتورة ${invoice.invoiceNumber} للعميل ${invoice.customerName}`,
    lines,
    totalDebit,
    totalCredit,
    isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
    status: "posted",
    createdBy: invoice.createdBy || "النظام",
  };
}

export function generatePurchaseInvoiceJournal(
  invoice: PurchaseInvoice,
  accounts: Account[]
): Omit<JournalEntry, "id"> {
  const invAccount = findAccount(accounts, ["1103001", "1103", "1130"], "assets");
  const vatInAccount = findAccount(accounts, ["1105002", "1105", "1140"], "assets");
  const apAccount = findAccount(accounts, ["2101001", "2101", "2110"], "liabilities");

  // Net Stock Cost = Amount Before Discount - Discount
  // Tax Base = Net Stock Cost
  // Final Total = Net Stock Cost + Tax
  const discount = Number(invoice.discountTotal) || 0;
  const netStockCost = Math.max(0, invoice.subtotal - discount);

  const lines: JournalLine[] = [
    {
      id: "jl_pinv_stock",
      accountId: invAccount.id,
      accountCode: invAccount.code,
      accountName: invAccount.nameAr,
      debit: netStockCost,
      credit: 0,
      description: `إضافة بضاعة للمخزن بالصافي فاتورة مشتريات ${invoice.invoiceNumber}`,
    },
  ];

  if (invoice.taxTotal > 0) {
    lines.push({
      id: "jl_pinv_vat",
      accountId: vatInAccount.id,
      accountCode: vatInAccount.code,
      accountName: vatInAccount.nameAr,
      debit: invoice.taxTotal,
      credit: 0,
      description: `ضريبة مدخلات قابلة للخصم فاتورة ${invoice.invoiceNumber}`,
    });
  }

  lines.push({
    id: "jl_pinv_ap",
    accountId: apAccount.id,
    accountCode: apAccount.code,
    accountName: apAccount.nameAr,
    debit: 0,
    credit: invoice.grandTotal,
    description: `استحقاق مورد فاتورة مشتريات ${invoice.invoiceNumber} - ${invoice.supplierName}`,
  });

  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);

  return {
    organizationId: invoice.organizationId,
    branchId: invoice.branchId,
    entryNumber: "JV-PURCHASE-" + invoice.invoiceNumber,
    date: invoice.date,
    referenceType: "purchase_invoice",
    referenceId: invoice.id,
    description: `إثبات توريد ومخزون فاتورة مشتريات ${invoice.invoiceNumber}`,
    lines,
    totalDebit,
    totalCredit,
    isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
    status: "posted",
    createdBy: invoice.createdBy || "النظام",
  };
}

export function generateSalesReturnJournal(
  salesReturn: SalesReturn,
  accounts: Account[],
  cogsAmount: number = 0
): Omit<JournalEntry, "id"> {
  const salesAccount = findAccount(accounts, ["4102001", "4102", "4100"], "revenue");
  const vatOutAccount = findAccount(accounts, ["2102002", "2102", "2130", "2100"], "liabilities");
  const arAccount = findAccount(accounts, ["1102001", "1102", "1120"], "assets");
  const treasuryAccount = findAccount(accounts, ["1101001", "1101002", "1101", "1110", "1115"], "assets");
  const cogsAccount = findAccount(accounts, ["5101001", "5101", "5100"], "expense");
  const invAccount = findAccount(accounts, ["1103001", "1103", "1130"], "assets");

  const creditAcc = salesReturn.refundMethod === "treasury" || salesReturn.refundMethod === "cash"
    ? treasuryAccount
    : arAccount;

  const lines: JournalLine[] = [
    {
      id: "jl_sret_rev",
      accountId: salesAccount.id,
      accountCode: salesAccount.code,
      accountName: salesAccount.nameAr,
      debit: salesReturn.subtotal,
      credit: 0,
      description: `مردودات مبيعات إشعار دائن ${salesReturn.returnNumber}`,
    },
  ];

  if (salesReturn.taxTotal > 0) {
    lines.push({
      id: "jl_sret_vat",
      accountId: vatOutAccount.id,
      accountCode: vatOutAccount.code,
      accountName: vatOutAccount.nameAr,
      debit: salesReturn.taxTotal,
      credit: 0,
      description: `تخفيض ضريبة القيمة المضافة لمرتجع مبيعات ${salesReturn.returnNumber}`,
    });
  }

  lines.push({
    id: "jl_sret_cr",
    accountId: creditAcc.id,
    accountCode: creditAcc.code,
    accountName: creditAcc.nameAr,
    debit: 0,
    credit: salesReturn.grandTotal,
    description: `تسوية مستحقات مرتجع مبيعات ${salesReturn.returnNumber} - ${salesReturn.customerName}`,
  });

  if (cogsAmount > 0) {
    lines.push(
      {
        id: "jl_sret_inv",
        accountId: invAccount.id,
        accountCode: invAccount.code,
        accountName: invAccount.nameAr,
        debit: cogsAmount,
        credit: 0,
        description: `إعادة إدخال بضاعة مرتجعة للمخزن ${salesReturn.returnNumber}`,
      },
      {
        id: "jl_sret_cogs",
        accountId: cogsAccount.id,
        accountCode: cogsAccount.code,
        accountName: cogsAccount.nameAr,
        debit: 0,
        credit: cogsAmount,
        description: `تخفيض تكلفة البضاعة المباعة لمرتجع ${salesReturn.returnNumber}`,
      }
    );
  }

  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);

  return {
    organizationId: salesReturn.organizationId,
    branchId: salesReturn.branchId,
    entryNumber: "JV-SRET-" + salesReturn.returnNumber,
    date: salesReturn.date,
    referenceType: "sales_return",
    referenceId: salesReturn.id,
    description: `إثبات قيد مرتجع مبيعات إشعار دائن ${salesReturn.returnNumber}`,
    lines,
    totalDebit,
    totalCredit,
    isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
    status: "posted",
    createdBy: salesReturn.createdBy || "النظام",
  };
}

export function generatePurchaseReturnJournal(
  purchaseReturn: PurchaseReturn,
  accounts: Account[]
): Omit<JournalEntry, "id"> {
  const apAccount = findAccount(accounts, ["2101001", "2101", "2110"], "liabilities");
  const treasuryAccount = findAccount(accounts, ["1101001", "1101002", "1101", "1110", "1115"], "assets");
  const invAccount = findAccount(accounts, ["1103001", "1103", "1130"], "assets");
  const vatInAccount = findAccount(accounts, ["1105002", "1105", "1140"], "assets");

  const debitAcc = purchaseReturn.refundMethod === "treasury" || purchaseReturn.refundMethod === "cash"
    ? treasuryAccount
    : apAccount;

  const lines: JournalLine[] = [
    {
      id: "jl_pret_dr",
      accountId: debitAcc.id,
      accountCode: debitAcc.code,
      accountName: debitAcc.nameAr,
      debit: purchaseReturn.grandTotal,
      credit: 0,
      description: `تسوية مستحقات مرتجع مشتريات إشعار مدين ${purchaseReturn.returnNumber} - ${purchaseReturn.supplierName}`,
    },
    {
      id: "jl_pret_inv",
      accountId: invAccount.id,
      accountCode: invAccount.code,
      accountName: invAccount.nameAr,
      debit: 0,
      credit: purchaseReturn.subtotal,
      description: `إخراج بضاعة مرتجعة من المخزن ${purchaseReturn.returnNumber}`,
    },
  ];

  if (purchaseReturn.taxTotal > 0) {
    lines.push({
      id: "jl_pret_vat",
      accountId: vatInAccount.id,
      accountCode: vatInAccount.code,
      accountName: vatInAccount.nameAr,
      debit: 0,
      credit: purchaseReturn.taxTotal,
      description: `تخفيض ضريبة المدخلات لمرتجع مشتريات ${purchaseReturn.returnNumber}`,
    });
  }

  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);

  return {
    organizationId: purchaseReturn.organizationId,
    branchId: purchaseReturn.branchId,
    entryNumber: "JV-PRET-" + purchaseReturn.returnNumber,
    date: purchaseReturn.date,
    referenceType: "purchase_return",
    referenceId: purchaseReturn.id,
    description: `إثبات قيد مرتجع مشتريات إشعار مدين ${purchaseReturn.returnNumber}`,
    lines,
    totalDebit,
    totalCredit,
    isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
    status: "posted",
    createdBy: purchaseReturn.createdBy || "النظام",
  };
}

export function generateOpeningStockJournal(
  organizationId: string,
  branchId: string,
  product: Product,
  totalOpeningQty: number,
  costPrice: number,
  accounts: Account[],
  createdBy: string,
  entryDate?: string
): Omit<JournalEntry, "id"> | null {
  const totalValue = Math.round(totalOpeningQty * costPrice * 100) / 100;
  if (totalValue <= 0) return null;

  const invAccount = findAccount(accounts, ["1103001", "1130"], "assets");
  const equityAccount = findAccount(accounts, ["3101001", "3102001", "3101002"], "equity");

  const lines: JournalLine[] = [
    {
      id: "jl_ob_inv",
      accountId: invAccount.id,
      accountCode: invAccount.code,
      accountName: invAccount.nameAr,
      debit: totalValue,
      credit: 0,
      description: `[ITEM:${product.id}] إثبات أصل مخزون أول المدة - الصنف: ${product.nameAr} (${product.sku}) - كمية ${totalOpeningQty}`,
    },
    {
      id: "jl_ob_eq",
      accountId: equityAccount.id,
      accountCode: equityAccount.code,
      accountName: equityAccount.nameAr,
      debit: 0,
      credit: totalValue,
      description: `[ITEM:${product.id}] أرصدة افتتاحية مقابل مخزون أول المدة (${product.sku})`,
    },
  ];

  return {
    organizationId,
    branchId,
    entryNumber: `JV-OB-${product.sku}-${Date.now().toString().slice(-4)}`,
    date: entryDate || new Date().toISOString().split("T")[0],
    referenceType: "opening_balance",
    referenceId: product.id,
    description: `قيد إثبات رصيد مخزون أول المدة للصنف ${product.nameAr} (${product.sku})`,
    lines,
    totalDebit: totalValue,
    totalCredit: totalValue,
    isBalanced: true,
    status: "posted",
    createdBy: createdBy || "النظام",
  };
}

export function generateStockAdjustmentJournal(
  organizationId: string,
  branchId: string,
  product: Product,
  quantityDiff: number,
  unitCost: number,
  accounts: Account[],
  createdBy: string,
  notes?: string
): Omit<JournalEntry, "id"> {
  const invAccount = findAccount(accounts, ["1103001", "1103", "1130"], "assets");
  const isAddition = quantityDiff > 0;
  // Step 4 rule: Positive stock adjustment credits Inventory Gain (other revenue),
  // negative stock adjustment debits Inventory Loss (operating loss expense) — NEVER COGS (5101001).
  const nonCogsRevenue = accounts.filter(a => a.type === "revenue" && a.code !== "5101001");
  const nonCogsExpense = accounts.filter(a => a.type === "expense" && !String(a.code).startsWith("5101"));
  const gainAccount =
    findAccount(nonCogsRevenue.length > 0 ? nonCogsRevenue : accounts, ["4201002", "4201001", "4201", "4200", "4102"], "revenue");
  const lossAccount =
    findAccount(nonCogsExpense.length > 0 ? nonCogsExpense : accounts, ["5203001", "5203", "5202005", "5202004", "5202"], "expense");

  const counterAccount = isAddition ? gainAccount : lossAccount;
  const totalAmount = Math.round(Math.abs(quantityDiff) * unitCost * 100) / 100;

  const lines: JournalLine[] = [
    {
      id: "jl_adj_1",
      accountId: isAddition ? invAccount.id : counterAccount.id,
      accountCode: isAddition ? invAccount.code : counterAccount.code,
      accountName: isAddition ? invAccount.nameAr : counterAccount.nameAr,
      debit: totalAmount,
      credit: 0,
      description: isAddition
        ? `[ITEM:${product.id}] تسوية زيادة مخزنية - الصنف ${product.nameAr} (${product.sku})`
        : `[ITEM:${product.id}] خسائر وعجز جردي للمخزون - الصنف ${product.nameAr} (${product.sku})`,
    },
    {
      id: "jl_adj_2",
      accountId: isAddition ? counterAccount.id : invAccount.id,
      accountCode: isAddition ? counterAccount.code : invAccount.code,
      accountName: isAddition ? counterAccount.nameAr : invAccount.nameAr,
      debit: 0,
      credit: totalAmount,
      description: isAddition
        ? `[ITEM:${product.id}] أرباح زيادة وفروق جرد المخزون (${product.sku})`
        : `[ITEM:${product.id}] تخفيض أصل المخزون بالتسوية (${product.sku})`,
    },
  ];

  return {
    organizationId,
    branchId,
    entryNumber: `JV-ADJ-${product.sku}-${Date.now().toString().slice(-4)}`,
    date: new Date().toISOString().split("T")[0],
    referenceType: "adjustment",
    referenceId: product.id,
    description: `تسوية جردية وتعديل رصيد الصنف ${product.nameAr}: ${notes || ""}`,
    lines,
    totalDebit: totalAmount,
    totalCredit: totalAmount,
    isBalanced: true,
    status: "posted",
    createdBy: createdBy || "النظام",
  };
}

export function generatePeriodClosingJournal(
  organizationId: string,
  branchId: string,
  periodLabel: string,
  closingDate: string,
  cogsAdjustmentAmount: number,
  accounts: Account[],
  createdBy: string
): Omit<JournalEntry, "id"> {
  const invAccount = findAccount(accounts, ["1103001", "1103", "1130"], "assets");
  const cogsAccount = findAccount(accounts, ["5101001", "5101", "5100"], "expense");
  const amount = Math.abs(cogsAdjustmentAmount);

  const lines: JournalLine[] = [
    {
      id: "jl_close_cogs",
      accountId: cogsAccount.id,
      accountCode: cogsAccount.code,
      accountName: cogsAccount.nameAr,
      debit: amount,
      credit: 0,
      description: `إثبات تكلفة البضاعة المباعة لإقفال فترة ${periodLabel}`,
    },
    {
      id: "jl_close_inv",
      accountId: invAccount.id,
      accountCode: invAccount.code,
      accountName: invAccount.nameAr,
      debit: 0,
      credit: amount,
      description: `تسوية رصيد مخزون آخر المدة لإقفال فترة ${periodLabel}`,
    },
  ];

  return {
    organizationId,
    branchId,
    entryNumber: `JV-CLOSE-${periodLabel.replace(/\s+/g, "_")}`,
    date: closingDate,
    referenceType: "period_closing",
    description: `قيد إقفال المخزون وتكلفة المبيعات للفترة ${periodLabel}`,
    lines,
    totalDebit: amount,
    totalCredit: amount,
    isBalanced: true,
    status: "posted",
    createdBy: createdBy || "النظام",
  };
}

export function generateReceiptJournal(
  receipt: CashReceipt,
  treasuryGlAccountId: string,
  accounts: Account[]
): Omit<JournalEntry, "id"> {
  const treasuryAccount = accounts.find(a => a.id === treasuryGlAccountId) || accounts[0];
  const creditAccount = accounts.find(a => a.id === receipt.creditAccountId) || accounts[0];

  const lines: JournalLine[] = [
    {
      id: "jl_rcp_dr",
      accountId: treasuryAccount.id,
      accountCode: treasuryAccount.code,
      accountName: treasuryAccount.nameAr,
      debit: receipt.amount,
      credit: 0,
      costCenterId: undefined, // Treasury/Cash/Bank is offsetting liquidity line
      description: `سند قبض ${receipt.receiptNumber} - مقبوضات من ${receipt.receivedFrom}`,
    },
    {
      id: "jl_rcp_cr",
      accountId: creditAccount.id,
      accountCode: creditAccount.code,
      accountName: creditAccount.nameAr,
      debit: 0,
      credit: receipt.amount,
      costCenterId: receipt.costCenterId, // Operational revenue/customer account line
      description: `سداد وسند قبض ${receipt.receiptNumber} - ${receipt.receivedFrom}`,
    },
  ];

  return {
    organizationId: receipt.organizationId,
    branchId: receipt.branchId,
    entryNumber: "JV-RCP-" + receipt.receiptNumber,
    date: receipt.date,
    referenceType: "cash_receipt",
    referenceId: receipt.id,
    description: `قيد سند قبض ${receipt.receiptNumber} من ${receipt.receivedFrom}`,
    lines,
    totalDebit: receipt.amount,
    totalCredit: receipt.amount,
    isBalanced: true,
    status: "posted",
    createdBy: receipt.createdBy,
  };
}

export function generatePaymentJournal(
  payment: CashPayment,
  treasuryGlAccountId: string,
  accounts: Account[]
): Omit<JournalEntry, "id"> {
  const debitAccount = accounts.find(a => a.id === payment.debitAccountId) || accounts[0];
  const treasuryAccount = accounts.find(a => a.id === treasuryGlAccountId) || accounts[0];

  const lines: JournalLine[] = [
    {
      id: "jl_pay_dr",
      accountId: debitAccount.id,
      accountCode: debitAccount.code,
      accountName: debitAccount.nameAr,
      debit: payment.amount,
      credit: 0,
      costCenterId: payment.costCenterId, // Operational expense/supplier account line
      description: `سند صرف ${payment.paymentNumber} لصالح ${payment.paidTo}`,
    },
    {
      id: "jl_pay_cr",
      accountId: treasuryAccount.id,
      accountCode: treasuryAccount.code,
      accountName: treasuryAccount.nameAr,
      debit: 0,
      credit: payment.amount,
      costCenterId: undefined, // Treasury/Cash/Bank is offsetting liquidity line
      description: `صرف نقدي سند رقم ${payment.paymentNumber}`,
    },
  ];

  return {
    organizationId: payment.organizationId,
    branchId: payment.branchId,
    entryNumber: "JV-PAY-" + payment.paymentNumber,
    date: payment.date,
    referenceType: "cash_payment",
    referenceId: payment.id,
    description: `قيد سند صرف ${payment.paymentNumber} إلى ${payment.paidTo}`,
    lines,
    totalDebit: payment.amount,
    totalCredit: payment.amount,
    isBalanced: true,
    status: "posted",
    createdBy: payment.createdBy,
  };
}

export function generateReceivableCheckJournal(
  check: CheckRecord,
  accounts: Account[]
): Omit<JournalEntry, "id"> {
  const notesRecAccount = check.accountId
    ? (accounts.find(a => a.id === check.accountId) || findAccount(accounts, ["1102002", "1102", "1120"], "assets"))
    : findAccount(accounts, ["1102002", "1102", "1120"], "assets");
  const arAccount = findAccount(accounts, ["1102001", "1102", "1120"], "assets");
  const amount = Number(check.amount) || 0;

  const lines: JournalLine[] = [
    {
      id: "jl_chk_dr",
      accountId: notesRecAccount.id,
      accountCode: notesRecAccount.code,
      accountName: notesRecAccount.nameAr,
      debit: amount,
      credit: 0,
      costCenterId: check.costCenterId,
      description: `استلام ورقة قبض شيك رقم ${check.checkNumber} - ${check.bankName || check.draweeBank || "مسحوب"}`,
    },
    {
      id: "jl_chk_cr",
      accountId: arAccount.id,
      accountCode: arAccount.code,
      accountName: arAccount.nameAr,
      debit: 0,
      credit: amount,
      costCenterId: check.costCenterId,
      description: `سداد عميل بورقة قبض ${check.checkNumber} - ${check.partyName}`,
    },
  ];

  return {
    organizationId: check.organizationId,
    branchId: check.branchId,
    entryNumber: "JV-CHK-IN-" + check.checkNumber,
    date: check.issueDate || new Date().toISOString().split("T")[0],
    referenceType: "receivable_check",
    referenceId: check.id,
    description: `إثبات استلام ورقة قبض شيك ${check.checkNumber} من ${check.partyName}`,
    lines,
    totalDebit: amount,
    totalCredit: amount,
    isBalanced: true,
    status: "posted",
    createdBy: check.createdBy || "النظام",
  };
}

/**
 * ITEM 2: Single Journal Entry for Multi-Check Receipt Voucher
 * Consolidates multiple checks within one voucher into ONE single journal entry
 * with detailed breakdown lines for each check.
 */
export function generateCheckReceiptVoucherJournal(
  voucherNumber: string,
  voucherDate: string,
  checks: Array<{
    id?: string;
    checkNumber: string;
    amount: number;
    draweeBank?: string;
    bankName?: string;
    dueDate?: string;
    accountId?: string;
    costCenterId?: string;
  }>,
  partyName: string,
  customerId: string | undefined,
  costCenterId: string | undefined,
  organizationId: string,
  branchId: string,
  accounts: Account[],
  createdBy?: string,
  notes?: string,
  partyAccountId?: string
): Omit<JournalEntry, "id"> {
  const defaultNotesRecAccount = findAccount(accounts, ["1102002", "1102", "1120"], "assets");
  const defaultArAccount = findAccount(accounts, ["1102001", "1102", "1120"], "assets");
  const counterAccount = (partyAccountId && accounts.find(a => a.id === partyAccountId)) || defaultArAccount;

  const lines: JournalLine[] = [];
  let totalVoucherAmount = 0;

  checks.forEach((chk, idx) => {
    const amt = Number(chk.amount) || 0;
    if (amt > 0) {
      totalVoucherAmount += amt;
      const recAcc = chk.accountId
        ? (accounts.find(a => a.id === chk.accountId) || defaultNotesRecAccount)
        : defaultNotesRecAccount;

      const bank = chk.draweeBank || chk.bankName || "البنك المسحوب عليه";
      lines.push({
        id: `jl_rcv_dr_${idx}_${chk.checkNumber}`,
        accountId: recAcc.id,
        accountCode: recAcc.code,
        accountName: recAcc.nameAr,
        debit: amt,
        credit: 0,
        // Requirement 12 D: Do not assign both sides of a journal entry to the same cost center automatically
        costCenterId: undefined,
        description: `أوراق قبض - شيك رقم ${chk.checkNumber} (${bank}) - استحقاق ${chk.dueDate || voucherDate}`,
      });
    }
  });

  // Add single consolidated credit line for the customer/party (Counterparty operational line receives the cost center)
  lines.push({
    id: "jl_rcv_cr_customer",
    accountId: counterAccount.id,
    accountCode: counterAccount.code,
    accountName: counterAccount.nameAr,
    debit: 0,
    credit: totalVoucherAmount,
    costCenterId: costCenterId,
    description: `سداد ${partyName} بموجب سند قبض شيكات رقم ${voucherNumber}`,
  });

  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);

  return {
    organizationId,
    branchId,
    entryNumber: `JV-RCV-${voucherNumber}`,
    date: voucherDate,
    referenceType: "check_voucher",
    referenceId: voucherNumber,
    description: `إثبات سند قبض شيكات رقم ${voucherNumber} بعدد (${checks.filter(c => c.amount > 0).length}) شيك من ${partyName} ${notes ? `(${notes})` : ""}`.trim(),
    lines,
    totalDebit,
    totalCredit,
    isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
    status: "posted",
    createdBy: createdBy || "النظام",
  };
}

/**
 * ITEM 9: Monthly Journal Entry Numbering Layer
 * Format: Month/Sequence (e.g. 1/1, 1/2, 2/1, 3/1...)
 * Resets sequence to 1 at the beginning of each calendar month.
 */
export function computeMonthlyJournalNumbers(
  entries: JournalEntry[]
): Record<string, string> {
  const result: Record<string, string> = {};
  const monthlyGroups: Record<string, JournalEntry[]> = {};

  // Sort all entries chronologically
  const sorted = [...entries].sort((a, b) => {
    const cmp = (a.date || "").localeCompare(b.date || "");
    if (cmp !== 0) return cmp;
    return (a.entryNumber || a.id || "").localeCompare(b.entryNumber || b.id || "");
  });

  sorted.forEach(entry => {
    const parts = (entry.date || "").split("-");
    const ym = parts.length >= 2 ? `${parts[0]}-${parts[1]}` : "2026-01";
    if (!monthlyGroups[ym]) monthlyGroups[ym] = [];
    monthlyGroups[ym].push(entry);
  });

  // For each month, assign sequence starting from 1
  Object.keys(monthlyGroups).forEach(ym => {
    const monthNum = parseInt(ym.split("-")[1], 10) || 1;
    const groupEntries = monthlyGroups[ym];
    groupEntries.forEach((entry, idx) => {
      const seq = idx + 1;
      const numStr = `${monthNum}/${seq}`;
      if (entry.id) result[entry.id] = numStr;
      if (entry.entryNumber) result[entry.entryNumber] = numStr;
    });
  });

  return result;
}

export function getMonthlyJournalNumber(
  entry: JournalEntry,
  allEntries: JournalEntry[]
): string {
  if (!entry) return "";
  const map = computeMonthlyJournalNumbers(allEntries);
  return map[entry.id] || map[entry.entryNumber] || "";
}

export function generateCheckStatusJournal(
  check: CheckRecord,
  newStatus: string,
  targetTreasuryOrBankId: string | undefined,
  accounts: Account[],
  treasuries: TreasuryAccount[] = [],
  costCenterId?: string
): Omit<JournalEntry, "id"> | null {
  const amount = Number(check.amount) || 0;
  if (amount <= 0) return null;

  const notesRecAcc = findAccount(accounts, ["1102002", "1102"], "assets");
  const underCollAcc = findAccount(accounts, ["1102003", "1102"], "assets");
  const bankCashAcc = targetTreasuryOrBankId
    ? (accounts.find(a => a.id === treasuries.find(t => t.id === targetTreasuryOrBankId)?.glAccountId) || findAccount(accounts, ["1101002", "1101"], "assets"))
    : findAccount(accounts, ["1101002", "1101"], "assets");
  const arAccount = findAccount(accounts, ["1102001", "1102"], "assets");
  const apAccount = findAccount(accounts, ["2101001", "2101", "2110"], "liabilities");
  const notesPayableAcc = check.accountId
    ? (accounts.find(a => a.id === check.accountId && a.code.startsWith("2101002")) || findAccount(accounts, ["2101002", "2101"], "liabilities"))
    : findAccount(accounts, ["2101002", "2101"], "liabilities");

  const today = new Date().toISOString().split("T")[0];
  const effectiveCostCenterId = costCenterId || check.costCenterId;

  // =========================================================
  // REPORT 18 ITEM 3: OUTGOING CHECKS (أوراق الدفع - شيكات الموردين)
  // =========================================================
  if (check.type === "outgoing") {
    // 1. Disbursed / Paid from Bank (صرف الشيك من البنك)
    if (newStatus === "collected" || newStatus === "paid" || newStatus === "cleared") {
      const lines: JournalLine[] = [
        {
          id: "jl_pchk_paid_dr",
          accountId: notesPayableAcc.id,
          accountCode: notesPayableAcc.code,
          accountName: notesPayableAcc.nameAr,
          debit: amount,
          credit: 0,
          costCenterId: undefined,
          description: `إقفال ورقة دفع شيك رقم ${check.checkNumber} بعد صرفها من البنك لصالح (${check.partyName})`,
        },
        {
          id: "jl_pchk_paid_cr",
          accountId: bankCashAcc.id,
          accountCode: bankCashAcc.code,
          accountName: bankCashAcc.nameAr,
          debit: 0,
          credit: amount,
          costCenterId: undefined,
          description: `خصم وصرف قيمة ورقة دفع شيك رقم ${check.checkNumber} من البنك لصالح (${check.partyName})`,
        },
      ];

      return {
        organizationId: check.organizationId,
        branchId: check.branchId,
        entryNumber: "JV-PCHK-PAID-" + check.checkNumber,
        date: today,
        referenceType: "check_collected",
        referenceId: check.id,
        description: `إثبات صرف ورقة دفع شيك رقم ${check.checkNumber} من البنك لصالح المورد (${check.partyName})`,
        lines,
        totalDebit: amount,
        totalCredit: amount,
        isBalanced: true,
        status: "posted",
        createdBy: "النظام",
      };
    }

    // 2. Rejected / Dishonored from Bank (رفض الصرف من البنك وإعادة تعلية رصيد المورد)
    if (newStatus === "bounced" || newStatus === "returned") {
      const supplierAccountLabel = check.partyName
        ? `${apAccount.nameAr} - ${check.partyName}`
        : apAccount.nameAr;

      const lines: JournalLine[] = [
        {
          id: "jl_pchk_ret_dr",
          accountId: notesPayableAcc.id,
          accountCode: notesPayableAcc.code,
          accountName: notesPayableAcc.nameAr,
          debit: amount,
          credit: 0,
          costCenterId: undefined,
          description: `إلغاء ورقة دفع شيك رقم ${check.checkNumber} لرفض صرفه من البنك`,
        },
        {
          id: "jl_pchk_ret_cr",
          accountId: apAccount.id,
          accountCode: apAccount.code,
          accountName: supplierAccountLabel,
          subaccountId: check.supplierId ? `supp_${check.supplierId}` : undefined,
          subaccountName: check.partyName,
          debit: 0,
          credit: amount,
          costCenterId: effectiveCostCenterId,
          description: `إعادة تعلية مديونية المورد (${check.partyName}) لرفض صرف الشيك رقم ${check.checkNumber} من البنك`,
        },
      ];

      return {
        organizationId: check.organizationId,
        branchId: check.branchId,
        entryNumber: "JV-PCHK-RET-" + check.checkNumber,
        date: today,
        referenceType: "check_bounced",
        referenceId: check.id,
        description: `إثبات رفض صرف ورقة دفع شيك رقم ${check.checkNumber} من البنك وإعادة قيده لحساب المورد ${check.partyName}`,
        lines,
        totalDebit: amount,
        totalCredit: amount,
        isBalanced: true,
        status: "posted",
        createdBy: "النظام",
      };
    }

    return null;
  }

  // =========================================================
  // INCOMING CHECKS (أوراق القبض - شيكات العملاء)
  // =========================================================
  if (newStatus === "under_collection") {
    const lines: JournalLine[] = [
      {
        id: "jl_stat_dr",
        accountId: underCollAcc.id,
        accountCode: underCollAcc.code,
        accountName: underCollAcc.nameAr,
        debit: amount,
        credit: 0,
        costCenterId: undefined,
        description: `إرسال شيك رقم ${check.checkNumber} للتحصيل بالبنك (برسم التحصيل)`,
      },
      {
        id: "jl_stat_cr",
        accountId: notesRecAcc.id,
        accountCode: notesRecAcc.code,
        accountName: notesRecAcc.nameAr,
        debit: 0,
        credit: amount,
        costCenterId: undefined,
        description: `إخراج ورقة قبض ${check.checkNumber} من الخزينة للتحصيل`,
      },
    ];

    return {
      organizationId: check.organizationId,
      branchId: check.branchId,
      entryNumber: "JV-CHK-COLL-" + check.checkNumber,
      date: today,
      referenceType: "check_under_collection",
      referenceId: check.id,
      description: `إثبات إرسال شيك ${check.checkNumber} برسم التحصيل (${check.partyName})`,
      lines,
      totalDebit: amount,
      totalCredit: amount,
      isBalanced: true,
      status: "posted",
      createdBy: "النظام",
    };
  }

  if (newStatus === "collected") {
    const creditAcc = (check.status === "in_treasury" || check.status === "pending") ? notesRecAcc : underCollAcc;
    const lines: JournalLine[] = [
      {
        id: "jl_stat_dr",
        accountId: bankCashAcc.id,
        accountCode: bankCashAcc.code,
        accountName: bankCashAcc.nameAr,
        debit: amount,
        credit: 0,
        // Requirement 12 D: Bank liquidity account must not receive operational cost center
        costCenterId: undefined,
        description: `إيداع قيمة شيك محصل رقم ${check.checkNumber} في الحساب البنكي (${check.partyName})`,
      },
      {
        id: "jl_stat_cr",
        accountId: creditAcc.id,
        accountCode: creditAcc.code,
        accountName: creditAcc.nameAr,
        debit: 0,
        credit: amount,
        costCenterId: undefined,
        description: `إقفال شيك رقم ${check.checkNumber} بعد نجاح التحصيل`,
      },
    ];

    return {
      organizationId: check.organizationId,
      branchId: check.branchId,
      entryNumber: "JV-CHK-PAID-" + check.checkNumber,
      date: today,
      referenceType: "check_collected",
      referenceId: check.id,
      description: `إثبات تحصيل وإيداع الشيك رقم ${check.checkNumber} بالبنك (${check.partyName})`,
      lines,
      totalDebit: amount,
      totalCredit: amount,
      isBalanced: true,
      status: "posted",
      createdBy: "النظام",
    };
  }

  if (newStatus === "bounced" || newStatus === "returned") {
    // Report 18 Item 10: Explicitly name the Customer Subaccount in the Debit line & Journal Entry
    const customerAccountLabel = check.partyName
      ? `${arAccount.nameAr} - ${check.partyName}`
      : arAccount.nameAr;
    const creditAcc = (check.status === "in_treasury" || check.status === "pending") ? notesRecAcc : underCollAcc;

    const lines: JournalLine[] = [
      {
        id: "jl_stat_dr",
        accountId: arAccount.id,
        accountCode: arAccount.code,
        accountName: customerAccountLabel,
        subaccountId: check.customerId ? `cust_${check.customerId}` : undefined,
        subaccountName: check.partyName,
        debit: amount,
        credit: 0,
        // Requirement 12 D: Only operational customer counterparty line receives the cost center
        costCenterId: effectiveCostCenterId,
        description: `إعادة إثبات مديونية العميل (${check.partyName}) لارتداد الشيك رقم ${check.checkNumber}`,
      },
      {
        id: "jl_stat_cr",
        accountId: creditAcc.id,
        accountCode: creditAcc.code,
        accountName: creditAcc.nameAr,
        debit: 0,
        credit: amount,
        costCenterId: undefined,
        description: `إلغاء شيك برسم التحصيل لارتداده رقم ${check.checkNumber} (${check.partyName})`,
      },
    ];

    return {
      organizationId: check.organizationId,
      branchId: check.branchId,
      entryNumber: "JV-CHK-RET-" + check.checkNumber,
      date: today,
      referenceType: "check_bounced",
      referenceId: check.id,
      description: `إثبات ارتداد ورفض الشيك رقم ${check.checkNumber} وإعادة قيده على حساب العميل ${check.partyName}`,
      lines,
      totalDebit: amount,
      totalCredit: amount,
      isBalanced: true,
      status: "posted",
      createdBy: "النظام",
    };
  }

  return null;
}

export function generatePayableCheckJournal(
  check: CheckRecord,
  accounts: Account[]
): Omit<JournalEntry, "id"> {
  const amount = Number(check.amount) || 0;
  const apAccount = findAccount(accounts, ["2101001", "2101", "2110"], "liabilities");
  const notesPayableAccount = check.accountId
    ? (accounts.find(a => a.id === check.accountId) || findAccount(accounts, ["2101002", "2101"], "liabilities"))
    : findAccount(accounts, ["2101002", "2101"], "liabilities");

  const lines: JournalLine[] = [
    {
      id: "jl_pchk_dr",
      accountId: apAccount.id,
      accountCode: apAccount.code,
      accountName: apAccount.nameAr,
      debit: amount,
      credit: 0,
      costCenterId: check.costCenterId,
      description: `سداد مستحقات مورد بشيك ورقة دفع ${check.checkNumber} - ${check.partyName}`,
    },
    {
      id: "jl_pchk_cr",
      accountId: notesPayableAccount.id,
      accountCode: notesPayableAccount.code,
      accountName: notesPayableAccount.nameAr,
      debit: 0,
      credit: amount,
      costCenterId: check.costCenterId,
      description: `إثبات ورقة دفع شيك آجل رقم ${check.checkNumber} مسحوب على ${check.bankName}`,
    },
  ];

  return {
    organizationId: check.organizationId,
    branchId: check.branchId,
    entryNumber: "JV-PCHK-" + check.checkNumber,
    date: check.issueDate || new Date().toISOString().split("T")[0],
    referenceType: "payable_check",
    referenceId: check.id,
    description: `إثبات إصدار ورقة دفع شيك ${check.checkNumber} للمورد ${check.partyName}`,
    lines,
    totalDebit: amount,
    totalCredit: amount,
    isBalanced: true,
    status: "posted",
    createdBy: check.createdBy || "النظام",
  };
}

/**
 * Requirement 13 E: Single Journal Entry for Multi-Check Payment Voucher
 * Consolidates multiple payable cheques within one voucher into ONE single journal entry
 * with detailed breakdown lines for each cheque.
 */
export function generateCheckPaymentVoucherJournal(
  voucherNumber: string,
  voucherDate: string,
  checks: Array<{
    id?: string;
    checkNumber: string;
    amount: number;
    draweeBank?: string;
    bankName?: string;
    dueDate?: string;
    accountId?: string;
    costCenterId?: string;
  }>,
  partyName: string,
  supplierId: string | undefined,
  costCenterId: string | undefined,
  organizationId: string,
  branchId: string,
  accounts: Account[],
  createdBy?: string,
  notes?: string,
  partyAccountId?: string
): Omit<JournalEntry, "id"> {
  const defaultApAccount = findAccount(accounts, ["2101001", "2101", "2110"], "liabilities");
  const defaultNotesPayableAccount = findAccount(accounts, ["2101002", "2101"], "liabilities");
  const debitAccount = (partyAccountId && accounts.find(a => a.id === partyAccountId)) || defaultApAccount;

  const lines: JournalLine[] = [];
  let totalVoucherAmount = 0;

  checks.forEach((chk, idx) => {
    const amt = Number(chk.amount) || 0;
    if (amt > 0) {
      totalVoucherAmount += amt;
      const npAcc = chk.accountId
        ? (accounts.find(a => a.id === chk.accountId) || defaultNotesPayableAccount)
        : defaultNotesPayableAccount;

      const bank = chk.draweeBank || chk.bankName || "البنك المسحوب عليه";
      lines.push({
        id: `jl_pay_cr_${idx}_${chk.checkNumber}`,
        accountId: npAcc.id,
        accountCode: npAcc.code,
        accountName: npAcc.nameAr,
        debit: 0,
        credit: amt,
        costCenterId: undefined, // Notes payable is liability holding line
        description: `أوراق دفع - شيك رقم ${chk.checkNumber} (${bank}) - استحقاق ${chk.dueDate || voucherDate}`,
      });
    }
  });

  // Single consolidated debit line for the supplier/payee (receives cost center)
  lines.unshift({
    id: "jl_pay_dr_party",
    accountId: debitAccount.id,
    accountCode: debitAccount.code,
    accountName: debitAccount.nameAr,
    debit: totalVoucherAmount,
    credit: 0,
    costCenterId: costCenterId,
    description: `سداد ${partyName} بموجب سند صرف شيكات رقم ${voucherNumber}`,
  });

  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);

  return {
    organizationId,
    branchId,
    entryNumber: `JV-PVR-${voucherNumber}`,
    date: voucherDate,
    referenceType: "check_payment_voucher",
    referenceId: voucherNumber,
    description: `إثبات سند صرف أوراق دفع رقم ${voucherNumber} بعدد (${checks.filter(c => c.amount > 0).length}) شيك إلى ${partyName} ${notes ? `(${notes})` : ""}`.trim(),
    lines,
    totalDebit,
    totalCredit,
    isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
    status: "posted",
    createdBy: createdBy || "النظام",
  };
}

export function computeTreasuryStatement(
  treasuryAccountId: string,
  fromDate: string | undefined,
  toDate: string | undefined,
  treasuryAccounts: TreasuryAccount[] = [],
  cashReceipts: CashReceipt[] = [],
  cashPayments: CashPayment[] = [],
  salesInvoices: SalesInvoice[] = [],
  purchaseInvoices: PurchaseInvoice[] = [],
  checks: CheckRecord[] = [],
  journalEntries: JournalEntry[] = [],
  accounts: Account[] = []
): {
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  rows: TreasuryStatementRow[];
} {
  const isAll = !treasuryAccountId || treasuryAccountId === "all";
  const targetTreasury = treasuryAccounts.find(t => t.id === treasuryAccountId);
  const targetGlAccountId = targetTreasury?.glAccountId;

  // 1. Calculate opening balance from official Opening Entry for Main Cash / Treasury
  let openingBal = 0;
  const openingEntry = journalEntries.find(e =>
    e.referenceType === "opening_entry" ||
    e.entryNumber?.startsWith("OPENING-") ||
    e.entryNumber?.startsWith("JV-OPENING-")
  );

  if (openingEntry) {
    openingEntry.lines.forEach(line => {
      const match = isAll
        ? (line.accountCode === "1101001" || line.accountCode === "1101002" || line.accountCode?.startsWith("1101"))
        : (line.accountId === targetGlAccountId || (targetTreasury?.code === "SAFE-MAIN" && line.accountCode === "1101001") || (targetTreasury?.code === "BANK-MAIN" && line.accountCode === "1101002"));
      if (match) {
        openingBal += (Number(line.debit) || 0) - (Number(line.credit) || 0);
      }
    });
  }

  const allTx: TreasuryStatementRow[] = [];

  // 2. Cash Receipts (Debit / Inflow)
  cashReceipts.forEach(rcp => {
    if (!isAll && rcp.treasuryAccountId !== treasuryAccountId) return;
    const creditAcc = accounts.find(a => a.id === rcp.creditAccountId);
    const debit = Number(rcp.amount) || 0;
    allTx.push({
      id: rcp.id,
      date: rcp.date,
      referenceNumber: rcp.receiptNumber,
      accountName: creditAcc?.nameAr || rcp.receivedFrom || "سند قبض",
      description: `سند قبض نقدي (${rcp.receivedFrom}) ${rcp.notes ? "- " + rcp.notes : ""}`,
      debit,
      credit: 0,
      inflow: debit,
      outflow: 0,
      runningBalance: 0,
      balance: 0,
      type: "receipt",
    });
  });

  // 3. Cash Payments (Credit / Outflow)
  cashPayments.forEach(pay => {
    if (!isAll && pay.treasuryAccountId !== treasuryAccountId) return;
    const debitAcc = accounts.find(a => a.id === pay.debitAccountId);
    const credit = Number(pay.amount) || 0;
    allTx.push({
      id: pay.id,
      date: pay.date,
      referenceNumber: pay.paymentNumber,
      accountName: debitAcc?.nameAr || pay.paidTo || "سند صرف",
      description: `سند صرف نقدي (${pay.paidTo}) ${pay.notes ? "- " + pay.notes : ""}`,
      debit: 0,
      credit,
      inflow: 0,
      outflow: credit,
      runningBalance: 0,
      balance: 0,
      type: "payment",
    });
  });

  // 4. Check Collections (Debit / Inflow)
  checks.filter(c => c.status === "collected").forEach(chk => {
    if (!isAll && chk.targetTreasuryId !== treasuryAccountId) return;
    const debit = Number(chk.amount) || 0;
    allTx.push({
      id: chk.id,
      date: chk.collectionDate || chk.dueDate || chk.issueDate,
      referenceNumber: chk.checkNumber,
      accountName: chk.partyName || "شيك محصل",
      description: `تحصيل شيك ورقة قبض رقم ${chk.checkNumber} مسحوب على ${chk.bankName}`,
      debit,
      credit: 0,
      inflow: debit,
      outflow: 0,
      runningBalance: 0,
      balance: 0,
      type: "check_collection",
    });
  });

  // Sort chronologically
  allTx.sort((a, b) => a.date.localeCompare(b.date));

  // Compute Running Balance before filtering dates
  let running = openingBal;
  const processedTx: TreasuryStatementRow[] = [];

  // Add Opening Balance as first row
  processedTx.push({
    id: "opening-row",
    date: fromDate || "2026-01-01",
    referenceNumber: "OPENING",
    accountName: isAll ? "كافة الخزائن والبنوك" : (targetTreasury?.nameAr || "الخزينة الرئيسية"),
    description: "رصيد أول المدة الافتتاحي الدفتري",
    debit: openingBal > 0 ? openingBal : 0,
    credit: openingBal < 0 ? Math.abs(openingBal) : 0,
    inflow: openingBal > 0 ? openingBal : 0,
    outflow: openingBal < 0 ? Math.abs(openingBal) : 0,
    runningBalance: openingBal,
    balance: openingBal,
    type: "opening",
  });

  allTx.forEach(tx => {
    running += (tx.debit - tx.credit);
    tx.runningBalance = running;
    tx.balance = running;
  });

  // Filter by Date Range
  const filteredTx = allTx.filter(tx => {
    if (fromDate && tx.date < fromDate) return false;
    if (toDate && tx.date > toDate) return false;
    return true;
  });

  const finalRows = [processedTx[0], ...filteredTx];
  const totalDebit = filteredTx.reduce((sum, r) => sum + r.debit, 0);
  const totalCredit = filteredTx.reduce((sum, r) => sum + r.credit, 0);
  const closingBalance = running;

  return {
    openingBalance: openingBal,
    totalDebit,
    totalCredit,
    closingBalance,
    rows: finalRows,
  };
}

/**
 * Enhanced computeStockKardex
 * - Opening balance is strictly sorted as the primary record
 * - Running balance starts with opening balance and accumulates accurately
 * - Partner name (Customer / Supplier / Opening Balance) is attached
 */
export function computeStockKardex(
  productId: string,
  warehouseId: string,
  allMovements: StockMovement[],
  warehouses: Warehouse[] = [],
  customers: Customer[] = [],
  suppliers: Supplier[] = []
): StockCardRecord[] {
  const filtered = allMovements
    .filter(m => m.productId === productId && (warehouseId === "all" || m.warehouseId === warehouseId))
    .sort((a, b) => {
      // Prioritize opening_balance on same date or as initial transaction
      const timeA = new Date(a.date).getTime();
      const timeB = new Date(b.date).getTime();
      if (timeA !== timeB) return timeA - timeB;
      if (a.movementType === "opening_balance") return -1;
      if (b.movementType === "opening_balance") return 1;
      return 0;
    });

  let runningQty = 0;
  let runningCost = 0;

  return filtered.map(m => {
    const isIncoming = m.quantity > 0;
    const inQty = isIncoming ? m.quantity : 0;
    const outQty = !isIncoming ? Math.abs(m.quantity) : 0;

    runningQty += m.quantity;
    runningCost = runningQty * m.unitCost;

    // Resolve Partner Name & Type
    let partnerName = m.partnerName;
    let partnerType = m.partnerType;

    if (!partnerName) {
      if (m.movementType === "opening_balance") {
        partnerName = "رصيد افتتاحي";
        partnerType = "opening";
      } else if (m.movementType === "sales_issue" || m.movementType === "sales_return") {
        const cust = customers.find(c => c.id === m.partnerId || c.id === m.referenceId);
        partnerName = cust?.nameAr || "عميل مبيعات";
        partnerType = "customer";
      } else if (m.movementType === "purchase_receipt" || m.movementType === "purchase_return") {
        const supp = suppliers.find(s => s.id === m.partnerId || s.id === m.referenceId);
        partnerName = supp?.nameAr || "مورد مشتريات";
        partnerType = "supplier";
      } else if (m.movementType.startsWith("transfer")) {
        const wh = warehouses.find(w => w.id === m.warehouseId);
        partnerName = wh ? `مستودع: ${wh.nameAr}` : "تحويل مستودعي";
        partnerType = "warehouse";
      } else {
        partnerName = m.notes || "حركة مخزنية";
        partnerType = "adjustment";
      }
    }

    const wh = warehouses.find(w => w.id === m.warehouseId);

    return {
      movementId: m.id,
      date: m.date,
      movementType: m.movementType,
      referenceNumber: m.referenceNumber,
      warehouseId: m.warehouseId,
      warehouseName: wh?.nameAr || "",
      partnerName,
      partnerType,
      inQuantity: inQty,
      outQuantity: outQty,
      unitCost: m.unitCost,
      totalCost: Math.abs(m.totalCost || (m.quantity * m.unitCost)),
      balanceQuantity: runningQty,
      balanceCost: runningCost,
      runningBalance: runningQty,
      notes: m.notes,
    };
  });
}

/**
 * Computes multi-criteria Stock Balance Report
 */
export function computeStockBalanceReport(
  products: Product[],
  categories: ProductCategory[],
  units: ProductUnit[],
  warehouses: Warehouse[],
  stockMovements: StockMovement[],
  filters: {
    dateFrom?: string;
    dateTo?: string;
    warehouseId?: string;
    categoryId?: string;
    productId?: string;
  }
): StockBalanceReportRow[] {
  const { dateFrom, dateTo, warehouseId, categoryId, productId } = filters;

  const filteredProducts = products.filter(p => {
    if (productId && productId !== "all" && p.id !== productId) return false;
    if (categoryId && categoryId !== "all" && p.categoryId !== categoryId) return false;
    return true;
  });

  return filteredProducts.map(prod => {
    const cat = categories.find(c => c.id === prod.categoryId);
    const unit = units.find(u => u.id === prod.unitId);

    // Get relevant movements for this product
    const prodMovements = stockMovements.filter(m =>
      m.productId === prod.id &&
      (!warehouseId || warehouseId === "all" || m.warehouseId === warehouseId)
    );

    let openingQty = 0;
    let inQty = 0;
    let outQty = 0;

    prodMovements.forEach(m => {
      const mDate = m.date;
      const isBeforeFrom = dateFrom ? mDate < dateFrom : false;
      const isInRange = (!dateFrom || mDate >= dateFrom) && (!dateTo || mDate <= dateTo);

      if (isBeforeFrom) {
        openingQty += m.quantity;
      } else if (isInRange) {
        if (m.quantity > 0) inQty += m.quantity;
        else outQty += Math.abs(m.quantity);
      }
    });

    // If no dateFrom filter, opening is strictly the opening_balance movements
    if (!dateFrom) {
      openingQty = prodMovements
        .filter(m => m.movementType === "opening_balance")
        .reduce((sum, m) => sum + m.quantity, 0);
      inQty = prodMovements
        .filter(m => m.movementType !== "opening_balance" && m.quantity > 0 && (!dateTo || m.date <= dateTo))
        .reduce((sum, m) => sum + m.quantity, 0);
      outQty = prodMovements
        .filter(m => m.quantity < 0 && (!dateTo || m.date <= dateTo))
        .reduce((sum, m) => sum + Math.abs(m.quantity), 0);
    }

    const closingQty = openingQty + inQty - outQty;
    const costPrice = prod.costPrice || 0;
    const sellingPrice = prod.sellingPrice || 0;

    return {
      productId: prod.id,
      sku: prod.sku,
      barcode: prod.barcode,
      nameAr: prod.nameAr,
      nameEn: prod.nameEn,
      categoryId: prod.categoryId,
      categoryNameAr: cat?.nameAr || "غير مصنف",
      categoryNameEn: cat?.nameEn || "Uncategorized",
      unitSymbol: unit?.symbol || "قطعة",
      imageUrl: prod.imageUrl,
      costPrice,
      sellingPrice,
      openingQuantity: openingQty,
      openingValue: openingQty * costPrice,
      inQuantity: inQty,
      inValue: inQty * costPrice,
      outQuantity: outQty,
      outValue: outQty * costPrice,
      closingQuantity: closingQty,
      closingValue: closingQty * costPrice,
      expectedSellingValue: Math.max(0, closingQty) * sellingPrice,
    };
  });
}

export interface GeneralLedgerSummaryRow {
  accountCode: string;
  accountNameAr: string;
  accountNameEn: string;
  accountType: AccountType;
  level: number;
  nature: "debit" | "credit";
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  endingDebit: number;
  endingCredit: number;
}

export function computeGeneralLedgerSummary(
  accounts: Account[],
  entries: JournalEntry[],
  dateFrom?: string,
  dateTo?: string
): {
  rows: GeneralLedgerSummaryRow[];
  totalOpeningDebit: number;
  totalOpeningCredit: number;
  totalPeriodDebit: number;
  totalPeriodCredit: number;
  totalEndingDebit: number;
  totalEndingCredit: number;
} {
  let totOpenDr = 0;
  let totOpenCr = 0;
  let totPerDr = 0;
  let totPerCr = 0;
  let totEndDr = 0;
  let totEndCr = 0;

  const orderedAccounts = buildHierarchicalAccountTree(accounts);

  const rows: GeneralLedgerSummaryRow[] = orderedAccounts.map(acc => {
    let openDr = 0;
    let openCr = 0;
    let periodDr = 0;
    let periodCr = 0;

    (entries || []).forEach(entry => {
      if (!entry || entry.status === "draft" || String(entry.status) === "cancelled") return;
      const isOpening =
        entry.referenceType === "opening_entry" ||
        entry.referenceType === "opening_balance" ||
        entry.entryNumber?.startsWith("OPENING-") ||
        entry.entryNumber?.startsWith("JV-OPENING-") ||
        entry.entryNumber?.startsWith("JV-OB-");
      const isBeforePeriod = dateFrom ? entry.date < dateFrom : false;
      const isInPeriod = (!dateFrom || entry.date >= dateFrom) && (!dateTo || entry.date <= dateTo);

      entry.lines?.forEach(line => {
        if (line.accountId === acc.id || line.accountCode === acc.code) {
          const dr = roundMoney(line.debit);
          const cr = roundMoney(line.credit);

          if (isOpening || isBeforePeriod) {
            openDr = addMoney(openDr, dr);
            openCr = addMoney(openCr, cr);
          } else if (isInPeriod) {
            periodDr = addMoney(periodDr, dr);
            periodCr = addMoney(periodCr, cr);
          }
        }
      });
    });

    // Compute net opening
    const netOpen = subMoney(openDr, openCr);
    const openingDebit = netOpen > 0 ? netOpen : 0;
    const openingCredit = netOpen < 0 ? Math.abs(netOpen) : 0;

    // Ending balance = Opening Net + Period (Dr - Cr)
    const totalNet = addMoney(netOpen, subMoney(periodDr, periodCr));
    let endingDebit = 0;
    let endingCredit = 0;

    const debitNormal = acc.nature ? acc.nature === "debit" : (acc.type === "assets" || acc.type === "expense");
    if (debitNormal) {
      endingDebit = totalNet >= 0 ? totalNet : 0;
      endingCredit = totalNet < 0 ? Math.abs(totalNet) : 0;
    } else {
      endingCredit = totalNet <= 0 ? Math.abs(totalNet) : 0;
      endingDebit = totalNet > 0 ? totalNet : 0;
    }

    const isLeaf = isLeafAcc(acc, orderedAccounts);
    if (isLeaf) {
      totOpenDr = addMoney(totOpenDr, openingDebit);
      totOpenCr = addMoney(totOpenCr, openingCredit);
      totPerDr = addMoney(totPerDr, periodDr);
      totPerCr = addMoney(totPerCr, periodCr);
      totEndDr = addMoney(totEndDr, endingDebit);
      totEndCr = addMoney(totEndCr, endingCredit);
    }

    return {
      accountCode: acc.code,
      accountNameAr: acc.nameAr,
      accountNameEn: acc.nameEn,
      accountType: acc.type,
      level: acc.level,
      nature: acc.nature,
      openingDebit,
      openingCredit,
      periodDebit: periodDr,
      periodCredit: periodCr,
      endingDebit,
      endingCredit,
    };
  });

  return {
    rows,
    totalOpeningDebit: totOpenDr,
    totalOpeningCredit: totOpenCr,
    totalPeriodDebit: totPerDr,
    totalPeriodCredit: totPerCr,
    totalEndingDebit: totEndDr,
    totalEndingCredit: totEndCr,
  };
}

export function computeTrialBalance(
  accounts: Account[],
  entries: JournalEntry[],
  filters?: { dateFrom?: string; dateTo?: string; level?: number | "all" }
): {
  rows: TrialBalanceRow[];
  totalOpeningDebit: number;
  totalOpeningCredit: number;
  totalPeriodDebit: number;
  totalPeriodCredit: number;
  totalEndingDebit: number;
  totalEndingCredit: number;
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
} {
  const { dateFrom, dateTo, level } = filters || {};

  // 1. Compute leaf / Level 4 data first
  const summary = computeGeneralLedgerSummary(accounts, entries, dateFrom, dateTo);

  let grandOpenDr = 0;
  let grandOpenCr = 0;
  let grandPerDr = 0;
  let grandPerCr = 0;
  let grandEndDr = 0;
  let grandEndCr = 0;

  const orderedAccounts = buildHierarchicalAccountTree(accounts);

  // Level 4 leaf accounts (and non-leaf accounts with direct entries) determine system balanced totals
  orderedAccounts.forEach(acc => {
    const isLeaf = acc.level === 4 || !orderedAccounts.some(sub => sub.parentId === acc.id);
    const r = summary.rows.find(row => row.accountCode === acc.code);
    if (r) {
      if (isLeaf) {
        grandOpenDr += r.openingDebit;
        grandOpenCr += r.openingCredit;
        grandPerDr += r.periodDebit;
        grandPerCr += r.periodCredit;
        grandEndDr += r.endingDebit;
        grandEndCr += r.endingCredit;
      } else if (r.periodDebit > 0 || r.periodCredit > 0 || r.openingDebit > 0 || r.openingCredit > 0) {
        grandOpenDr += r.openingDebit;
        grandOpenCr += r.openingCredit;
        grandPerDr += r.periodDebit;
        grandPerCr += r.periodCredit;
        grandEndDr += r.endingDebit;
        grandEndCr += r.endingCredit;
      }
    }
  });

  // 2. Build rows with parent rollups if requested
  const rows: TrialBalanceRow[] = orderedAccounts
    .filter(acc => {
      if (level && level !== "all") {
        return acc.level === Number(level);
      }
      return true;
    })
    .map(acc => {
      // Find all descendant codes of this account (including itself)
      const isLeaf = !accounts.some(sub => sub.parentId === acc.id);
      let openDr = 0;
      let openCr = 0;
      let perDr = 0;
      let perCr = 0;
      let endDr = 0;
      let endCr = 0;

      if (isLeaf) {
        const r = summary.rows.find(row => row.accountCode === acc.code);
        if (r) {
          openDr = r.openingDebit;
          openCr = r.openingCredit;
          perDr = r.periodDebit;
          perCr = r.periodCredit;
          endDr = r.endingDebit;
          endCr = r.endingCredit;
        }
      } else {
        // Rollup direct postings on this parent account if any
        const selfR = summary.rows.find(row => row.accountCode === acc.code);
        if (selfR) {
          openDr += selfR.openingDebit;
          openCr += selfR.openingCredit;
          perDr += selfR.periodDebit;
          perCr += selfR.periodCredit;
          endDr += selfR.endingDebit;
          endCr += selfR.endingCredit;
        }

        // Rollup from descendants
        const descendants = accounts.filter(a => a.code.startsWith(acc.code) && a.code !== acc.code && (a.level === 4 || !accounts.some(sub => sub.parentId === a.id)));
        descendants.forEach(d => {
          const r = summary.rows.find(row => row.accountCode === d.code);
          if (r) {
            openDr += r.openingDebit;
            openCr += r.openingCredit;
            perDr += r.periodDebit;
            perCr += r.periodCredit;
            endDr += r.endingDebit;
            endCr += r.endingCredit;
          }
        });
      }

      return {
        accountCode: acc.code,
        accountNameAr: acc.nameAr,
        accountNameEn: acc.nameEn,
        accountType: acc.type,
        level: acc.level,
        isParent: acc.level < 4 && accounts.some(sub => sub.parentId === acc.id),
        openingDebit: openDr,
        openingCredit: openCr,
        periodDebit: perDr,
        periodCredit: perCr,
        endingDebit: endDr,
        endingCredit: endCr,
      };
    });

  const isBalanced =
    Math.abs(grandOpenDr - grandOpenCr) < 0.01 &&
    Math.abs(grandPerDr - grandPerCr) < 0.01 &&
    Math.abs(grandEndDr - grandEndCr) < 0.01;

  return {
    rows,
    totalOpeningDebit: grandOpenDr,
    totalOpeningCredit: grandOpenCr,
    totalPeriodDebit: grandPerDr,
    totalPeriodCredit: grandPerCr,
    totalEndingDebit: grandEndDr,
    totalEndingCredit: grandEndCr,
    totalDebit: grandEndDr,
    totalCredit: grandEndCr,
    isBalanced,
  };
}

/**
 * Builds a strict recursive depth-first tree traversal ordered by standard accounting classification:
 * 1. Assets (1)
 * 2. Liabilities (2)
 * 3. Equity (3)
 * 4. Revenue (4)
 * 5. Expenses (5)
 */
export function buildHierarchicalAccountTree(accounts: Account[]): Account[] {
  const typeOrder: Record<AccountType, number> = {
    assets: 1,
    liabilities: 2,
    equity: 3,
    revenue: 4,
    expense: 5,
  };

  // Find root accounts (level 1 or accounts without parentId)
  const roots = accounts
    .filter(a => a.level === 1 || !a.parentId)
    .sort((a, b) => {
      const orderA = typeOrder[a.type] || 99;
      const orderB = typeOrder[b.type] || 99;
      if (orderA !== orderB) return orderA - orderB;
      return a.code.localeCompare(b.code, undefined, { numeric: true });
    });

  const result: Account[] = [];
  const visited = new Set<string>();

  function traverse(parent: Account) {
    if (visited.has(parent.id)) return;
    visited.add(parent.id);
    result.push(parent);

    const children = accounts
      .filter(a => a.parentId === parent.id || (!a.parentId && a.code.startsWith(parent.code) && a.level === parent.level + 1))
      .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

    children.forEach(child => traverse(child));
  }

  roots.forEach(root => traverse(root));

  // If there are any unvisited accounts, append in standard order
  const remaining = accounts
    .filter(a => !visited.has(a.id))
    .sort((a, b) => {
      const orderA = typeOrder[a.type] || 99;
      const orderB = typeOrder[b.type] || 99;
      if (orderA !== orderB) return orderA - orderB;
      return a.code.localeCompare(b.code, undefined, { numeric: true });
    });

  return [...result, ...remaining];
}

function aggregatePostedLedgerByAccount(
  accounts: Account[],
  entries: JournalEntry[],
  options?: { dateFrom?: string; dateTo?: string; excludeOpening?: boolean }
) {
  const byAccId = new Map<string, Account>();
  const byAccCode = new Map<string, Account>();
  for (const a of accounts || []) {
    byAccId.set(a.id, a);
    if (a.code) byAccCode.set(String(a.code), a);
  }

  const totals = new Map<string, { debit: number; credit: number }>();
  for (const a of accounts || []) {
    totals.set(a.id, { debit: 0, credit: 0 });
  }

  for (const e of entries || []) {
    if (!e || e.status === "draft" || String(e.status) === "cancelled") continue;
    const isOpening =
      e.referenceType === "opening_entry" ||
      e.referenceType === "opening_balance" ||
      e.entryNumber?.startsWith("OPENING-") ||
      e.entryNumber?.startsWith("JV-OPENING-") ||
      e.entryNumber?.startsWith("JV-OB-");
    if (options?.excludeOpening && isOpening) continue;
    if (options?.dateFrom && e.date && e.date < options.dateFrom) continue;
    if (options?.dateTo && e.date && e.date > options.dateTo) continue;

    for (const l of e.lines || []) {
      const targetAcc =
        (l.accountId && byAccId.get(l.accountId)) ||
        (l.accountCode && byAccCode.get(String(l.accountCode))) ||
        null;
      if (!targetAcc) continue;
      const cur = totals.get(targetAcc.id) || { debit: 0, credit: 0 };
      cur.debit = addMoney(cur.debit, roundMoney(l.debit));
      cur.credit = addMoney(cur.credit, roundMoney(l.credit));
      totals.set(targetAcc.id, cur);
    }
  }

  return totals;
}

export function computeIncomeStatement(
  accounts: Account[],
  entries: JournalEntry[],
  products: Product[] = [],
  purchaseInvoices: PurchaseInvoice[] = [],
  stockMovements: StockMovement[] = [],
  options?: { dateFrom?: string; dateTo?: string; purchaseReturns?: PurchaseReturn[] }
) {
  const periodTotals = aggregatePostedLedgerByAccount(accounts, entries, {
    dateFrom: options?.dateFrom,
    dateTo: options?.dateTo,
    excludeOpening: true,
  });
  const cumulativeTotals = aggregatePostedLedgerByAccount(accounts, entries, {
    dateTo: options?.dateTo,
    excludeOpening: false,
  });

  const isLeafOrHasActivity = (a: Account): boolean => {
    const isLeaf = a.level === 4 || !accounts.some(sub => sub.parentId === a.id);
    if (isLeaf) return true;
    const t = periodTotals.get(a.id);
    return Boolean(t && (Math.abs(t.debit) > 0.0001 || Math.abs(t.credit) > 0.0001));
  };

  const getSignedPeriodBalance = (acc: Account, creditNormal: boolean): number => {
    const t = periodTotals.get(acc.id) || { debit: 0, credit: 0 };
    const net = creditNormal ? t.credit - t.debit : t.debit - t.credit;
    return Math.round(net * 100) / 100;
  };

  const activeNominalAccounts = accounts.filter(isLeafOrHasActivity);
  const revenues = activeNominalAccounts
    .filter(a => a.type === "revenue")
    .map(a => ({ ...a, balance: getSignedPeriodBalance(a, true) }));
  const cogs = activeNominalAccounts
    .filter(a => a.type === "expense" && String(a.code || "").startsWith("51"))
    .map(a => ({ ...a, balance: getSignedPeriodBalance(a, false) }));
  const expenses = activeNominalAccounts
    .filter(a => a.type === "expense" && !String(a.code || "").startsWith("51"))
    .map(a => ({ ...a, balance: getSignedPeriodBalance(a, false) }));

  const totalRevenue = Math.round(revenues.reduce((s, a) => s + a.balance, 0) * 100) / 100;
  const totalCOGS = Math.round(cogs.reduce((s, a) => s + a.balance, 0) * 100) / 100;
  const grossProfit = Math.round((totalRevenue - totalCOGS) * 100) / 100;
  const totalExpenses = Math.round(expenses.reduce((s, a) => s + a.balance, 0) * 100) / 100;
  const netIncome = Math.round((grossProfit - totalExpenses) * 100) / 100;

  // Opening Inventory strictly from Opening Entries on Inventory GL (1103xxx)
  let openingInventoryValue = 0;
  (entries || []).forEach(e => {
    if (!e || e.status === "draft" || String(e.status) === "cancelled") return;
    const isOpening =
      e.referenceType === "opening_entry" ||
      e.referenceType === "opening_balance" ||
      e.entryNumber?.startsWith("OPENING-") ||
      e.entryNumber?.startsWith("JV-OPENING-") ||
      e.entryNumber?.startsWith("JV-OB-");
    if (isOpening) {
      (e.lines || []).forEach(l => {
        if (String(l.accountCode || "").startsWith("1103")) {
          openingInventoryValue += (Number(l.debit) || 0) - (Number(l.credit) || 0);
        }
      });
    }
  });
  openingInventoryValue = Math.round(Math.max(0, openingInventoryValue) * 100) / 100;

  // Period Purchases (excluding purchase orders) minus Purchase Returns (N8)
  const grossPurchasesValue = roundMoney(
    (purchaseInvoices || [])
      .filter(
        (pinv) =>
          pinv.invoiceType !== "purchase_order" &&
          (!options?.dateFrom || pinv.date >= options.dateFrom) &&
          (!options?.dateTo || pinv.date <= options.dateTo)
      )
      .reduce((sum, pinv) => addMoney(sum, roundMoney(Number(pinv.subtotal) - (Number(pinv.discountTotal) || 0))), 0)
  );

  // Sum purchase returns either from explicit purchaseReturns array or from journal_entries referenceType === 'purchase_return' on 1103*
  let purchaseReturnsValue = 0;
  if (Array.isArray(options?.purchaseReturns)) {
    purchaseReturnsValue = roundMoney(
      options!.purchaseReturns!
        .filter((r) => (!options?.dateFrom || r.date >= options.dateFrom) && (!options?.dateTo || r.date <= options.dateTo))
        .reduce((sum, r) => addMoney(sum, roundMoney(r.subtotal)), 0)
    );
  } else {
    (entries || []).forEach((e) => {
      if (!e || e.status === "draft" || String(e.status) === "cancelled") return;
      if (e.referenceType !== "purchase_return") return;
      if (options?.dateFrom && e.date < options.dateFrom) return;
      if (options?.dateTo && e.date > options.dateTo) return;
      (e.lines || []).forEach((l) => {
        if (String(l.accountCode || "").startsWith("1103")) {
          purchaseReturnsValue = addMoney(purchaseReturnsValue, subMoney(roundMoney(l.credit), roundMoney(l.debit)));
        }
      });
    });
  }
  const purchasesValue = Math.max(0, subMoney(grossPurchasesValue, purchaseReturnsValue));

  // Net Inventory Adjustments affecting Inventory GL 1103* (gains positive, shrinkage/losses negative)
  let inventoryAdjustmentNet = 0;
  (entries || []).forEach((e) => {
    if (!e || e.status === "draft" || String(e.status) === "cancelled") return;
    if (e.referenceType !== "adjustment") return;
    if (options?.dateFrom && e.date < options.dateFrom) return;
    if (options?.dateTo && e.date > options.dateTo) return;
    (e.lines || []).forEach((l) => {
      if (String(l.accountCode || "").startsWith("1103")) {
        inventoryAdjustmentNet = addMoney(inventoryAdjustmentNet, subMoney(roundMoney(l.debit), roundMoney(l.credit)));
      }
    });
  });

  // Actual GL Inventory 1103xxx cumulative balance
  let glInventoryBalance = 0;
  accounts
    .filter(a => String(a.code || "").startsWith("1103") || String(a.code || "") === "1130")
    .forEach(a => {
      const t = cumulativeTotals.get(a.id);
      if (t) glInventoryBalance += t.debit - t.credit;
    });
  glInventoryBalance = roundMoney(glInventoryBalance);

  // Ending Inventory: MUST come from actual item-level stock value when products are supplied (never a plug)
  const hasProducts = Array.isArray(products) && products.length > 0;
  const actualItemInventoryValue = hasProducts
    ? roundMoney(
      products.reduce((sum, prod) => {
        const qty = Object.values(prod.warehouseStock || {}).reduce((s, q) => s + (Number(q) || 0), 0);
        return sum + qty * (Number(prod.costPrice) || 0);
      }, 0)
    )
    : glInventoryBalance;

  const closingInventoryValue = actualItemInventoryValue;
  const inventoryGlDifference = subMoney(actualItemInventoryValue, glInventoryBalance);
  const periodicCOGS = roundMoney(openingInventoryValue + purchasesValue + inventoryAdjustmentNet - closingInventoryValue);

  return {
    revenues,
    cogs,
    expenses,
    totalRevenue,
    totalCOGS,
    grossProfit,
    totalExpenses,
    netIncome,
    openingInventoryValue,
    grossPurchasesValue,
    purchaseReturnsValue,
    purchasesValue,
    inventoryAdjustmentNet,
    closingInventoryValue,
    glInventoryBalance,
    inventoryGlDifference,
    periodicCOGS,
  };
}

export interface FixedAssetCategoryRow {
  key: string;
  nameAr: string;
  nameEn: string;
  costCode: string;
  costNameAr: string;
  costBalance: number;
  depreciationCode?: string;
  depreciationNameAr?: string;
  depreciationBalance: number;
  netBookValue: number;
}

export function computeBalanceSheet(
  accounts: Account[],
  entries: JournalEntry[],
  options?: { asOfDate?: string; periodDateFrom?: string }
) {
  const cumulativeTotals = aggregatePostedLedgerByAccount(accounts, entries, {
    dateTo: options?.asOfDate,
    excludeOpening: false,
  });
  const hasEntries = (entries || []).some(e => e && e.status !== "draft" && String(e.status) !== "cancelled");

  const getAccountCumulativeBalance = (acc: Account, forceContraCredit = false): number => {
    const t = cumulativeTotals.get(acc.id);
    if (t && (Math.abs(t.debit) > 0.0001 || Math.abs(t.credit) > 0.0001)) {
      const isCreditSide =
        forceContraCredit ||
        acc.type === "liabilities" ||
        acc.type === "equity" ||
        acc.type === "revenue" ||
        (acc.type === "assets" && (acc.nature === "credit" || String(acc.code || "").startsWith("1202")));
      const net = isCreditSide ? t.credit - t.debit : t.debit - t.credit;
      return Math.round(net * 100) / 100;
    }
    return hasEntries ? 0 : (Number(acc.balance) || 0);
  };

  const isLeafOrHasActivity = (a: Account): boolean => {
    const isLeaf = a.level === 4 || !accounts.some(sub => sub.parentId === a.id);
    if (isLeaf) return true;
    const t = cumulativeTotals.get(a.id);
    return Boolean(t && (Math.abs(t.debit) > 0.0001 || Math.abs(t.credit) > 0.0001));
  };

  const bsAccounts = accounts.filter(isLeafOrHasActivity);

  // 1. Current Assets (11...)
  const currentAssets = bsAccounts
    .filter(a => a.type === "assets" && String(a.code || "").startsWith("11"))
    .map(a => ({ ...a, balance: getAccountCumulativeBalance(a) }));
  const totalCurrentAssets = Math.round(currentAssets.reduce((s, a) => s + a.balance, 0) * 100) / 100;

  // 2. Fixed Assets Cost (1201...) & Contra Accumulated Depreciation (1202...)
  const fixedCostAccounts = bsAccounts.filter(a => a.type === "assets" && String(a.code || "").startsWith("1201"));
  const deprAccounts = bsAccounts.filter(a => a.type === "assets" && String(a.code || "").startsWith("1202"));

  const fixedAssetGroups: FixedAssetCategoryRow[] = [
    { key: "lands", nameAr: "الأراضي", nameEn: "Lands", costCode: "1201001", costNameAr: "أراضي", costBalance: 0, depreciationBalance: 0, netBookValue: 0 },
    { key: "buildings", nameAr: "المباني والإنشاءات", nameEn: "Buildings", costCode: "1201002", costNameAr: "مباني وإنشاءات", costBalance: 0, depreciationCode: "1202001", depreciationNameAr: "مجمع إهلاك مباني", depreciationBalance: 0, netBookValue: 0 },
    { key: "vehicles", nameAr: "السيارات ووسائل النقل", nameEn: "Vehicles", costCode: "1201003", costNameAr: "سيارات ووسائل نقل", costBalance: 0, depreciationCode: "1202002", depreciationNameAr: "مجمع إهلاك سيارات", depreciationBalance: 0, netBookValue: 0 },
    { key: "equipment", nameAr: "الآلات والمعدات", nameEn: "Equipment", costCode: "1201004", costNameAr: "آلات ومعدات", costBalance: 0, depreciationBalance: 0, netBookValue: 0 },
    { key: "computers", nameAr: "أجهزة الحاسب والبرمجيات", nameEn: "Computers", costCode: "1201005", costNameAr: "أجهزة حاسب وبرمجيات", costBalance: 0, depreciationCode: "1202003", depreciationNameAr: "مجمع إهلاك حاسبات", depreciationBalance: 0, netBookValue: 0 },
    { key: "furniture", nameAr: "الأثاث والتجهيزات المكتبية", nameEn: "Furniture", costCode: "1201006", costNameAr: "أثاث وتجهيزات مكتبية", costBalance: 0, depreciationCode: "1202004", depreciationNameAr: "مجمع إهلاك أثاث", depreciationBalance: 0, netBookValue: 0 },
  ];

  fixedAssetGroups.forEach(g => {
    const costAcc = fixedCostAccounts.find(a => a.code === g.costCode);
    if (costAcc) {
      g.costBalance = getAccountCumulativeBalance(costAcc);
      g.costNameAr = costAcc.nameAr;
    }
    if (g.depreciationCode) {
      const deprAcc = deprAccounts.find(a => a.code === g.depreciationCode);
      if (deprAcc) {
        g.depreciationBalance = getAccountCumulativeBalance(deprAcc, true);
        g.depreciationNameAr = deprAcc.nameAr;
      }
    }
    g.netBookValue = g.costBalance - g.depreciationBalance;
  });

  fixedCostAccounts.forEach(fa => {
    if (!fixedAssetGroups.some(g => g.costCode === fa.code)) {
      const costBal = getAccountCumulativeBalance(fa);
      fixedAssetGroups.push({
        key: `fa_${fa.code}`,
        nameAr: fa.nameAr,
        nameEn: fa.nameEn,
        costCode: fa.code,
        costNameAr: fa.nameAr,
        costBalance: costBal,
        depreciationBalance: 0,
        netBookValue: costBal,
      });
    }
  });

  const totalFixedAssetsCost = Math.round(fixedCostAccounts.reduce((s, a) => s + getAccountCumulativeBalance(a), 0) * 100) / 100;
  const totalAccumulatedDepreciation = Math.round(deprAccounts.reduce((s, a) => s + getAccountCumulativeBalance(a, true), 0) * 100) / 100;
  const totalNetFixedAssets = Math.round((totalFixedAssetsCost - totalAccumulatedDepreciation) * 100) / 100;

  // Other non-current or unclassified asset accounts
  const otherNonCurrentAssets = bsAccounts
    .filter(
      a =>
        a.type === "assets" &&
        !String(a.code || "").startsWith("11") &&
        !String(a.code || "").startsWith("1201") &&
        !String(a.code || "").startsWith("1202")
    )
    .map(a => ({ ...a, balance: getAccountCumulativeBalance(a) }));
  const totalOtherNonCurrentAssets = Math.round(otherNonCurrentAssets.reduce((s, a) => s + a.balance, 0) * 100) / 100;

  const totalAssets = Math.round((totalCurrentAssets + totalNetFixedAssets + totalOtherNonCurrentAssets) * 100) / 100;

  // 3. Liabilities (Current 21... and Non-Current 22... / any other 2...)
  const currentLiabilities = bsAccounts
    .filter(a => a.type === "liabilities" && String(a.code || "").startsWith("21"))
    .map(a => ({ ...a, balance: getAccountCumulativeBalance(a) }));
  const totalCurrentLiabilities = Math.round(currentLiabilities.reduce((s, a) => s + a.balance, 0) * 100) / 100;

  const nonCurrentLiabilities = bsAccounts
    .filter(a => a.type === "liabilities" && !String(a.code || "").startsWith("21"))
    .map(a => ({ ...a, balance: getAccountCumulativeBalance(a) }));
  const totalNonCurrentLiabilities = Math.round(nonCurrentLiabilities.reduce((s, a) => s + a.balance, 0) * 100) / 100;

  const totalLiabilities = Math.round((totalCurrentLiabilities + totalNonCurrentLiabilities) * 100) / 100;

  // 4. Equity & Cumulative / Current-Period Net Income from GL Income Statement
  const equityAccounts = bsAccounts
    .filter(a => a.type === "equity")
    .map(a => ({ ...a, balance: getAccountCumulativeBalance(a) }));
  const totalEquityBeforeProfit = Math.round(equityAccounts.reduce((s, a) => s + a.balance, 0) * 100) / 100;

  const { netIncome } = computeIncomeStatement(accounts, entries, [], [], [], {
    dateFrom: options?.periodDateFrom,
    dateTo: options?.asOfDate,
  });
  // Include any opening-entry P&L lines if an opening entry ever posted directly to revenue/expense (rare, keeps invariant exact)
  let openingNominalNet = 0;
  (entries || []).forEach(e => {
    if (!e || e.status === "draft" || String(e.status) === "cancelled") return;
    if (options?.asOfDate && e.date && e.date > options.asOfDate) return;
    const isOpening =
      e.referenceType === "opening_entry" ||
      e.referenceType === "opening_balance" ||
      e.entryNumber?.startsWith("OPENING-") ||
      e.entryNumber?.startsWith("JV-OPENING-") ||
      e.entryNumber?.startsWith("JV-OB-");
    if (!isOpening) return;
    const byId = new Map(accounts.map(a => [a.id, a]));
    const byCode = new Map(accounts.map(a => [a.code, a]));
    for (const l of e.lines || []) {
      const a = byId.get(l.accountId) || byCode.get(l.accountCode);
      if (a?.type === "revenue") openingNominalNet += (Number(l.credit) || 0) - (Number(l.debit) || 0);
      else if (a?.type === "expense") openingNominalNet -= (Number(l.debit) || 0) - (Number(l.credit) || 0);
    }
  });
  const totalEquity = Math.round((totalEquityBeforeProfit + netIncome + openingNominalNet) * 100) / 100;
  const totalLiabilitiesAndEquity = Math.round((totalLiabilities + totalEquity) * 100) / 100;

  const isBalanced = Math.abs(totalAssets - totalLiabilitiesAndEquity) < 0.01;

  return {
    currentAssets,
    totalCurrentAssets,
    fixedAssetGroups,
    fixedCostAccounts: fixedCostAccounts.map(a => ({ ...a, balance: getAccountCumulativeBalance(a) })),
    deprAccounts: deprAccounts.map(a => ({ ...a, balance: getAccountCumulativeBalance(a) })),
    totalFixedAssetsCost,
    totalAccumulatedDepreciation,
    totalNetFixedAssets,
    otherNonCurrentAssets,
    totalOtherNonCurrentAssets,
    totalAssets,
    currentLiabilities,
    totalCurrentLiabilities,
    nonCurrentLiabilities,
    totalNonCurrentLiabilities,
    totalLiabilities,
    equity: equityAccounts,
    totalEquityBeforeProfit,
    netIncome,
    totalEquity,
    totalLiabilitiesAndEquity,
    isBalanced,
    // Backward compatibility aliases
    assets: accounts.filter(a => a.type === "assets"),
    liabilities: accounts.filter(a => a.type === "liabilities"),
  };
}

export function computeAging(
  customers: Customer[],
  invoices: SalesInvoice[]
): AgingBucket[] {
  const today = new Date();

  return customers.map(c => {
    const custInvoices = invoices.filter(inv => inv.customerId === c.id && inv.dueAmount > 0);

    let cur = 0;
    let d30 = 0;
    let d60 = 0;
    let d90 = 0;
    let d90p = 0;

    custInvoices.forEach(inv => {
      const invDate = new Date(inv.date);
      const diffDays = Math.floor((today.getTime() - invDate.getTime()) / (1000 * 3600 * 24));

      if (diffDays <= 0) cur += inv.dueAmount;
      else if (diffDays <= 30) d30 += inv.dueAmount;
      else if (diffDays <= 60) d60 += inv.dueAmount;
      else if (diffDays <= 90) d90 += inv.dueAmount;
      else d90p += inv.dueAmount;
    });

    const total = cur + d30 + d60 + d90 + d90p || c.currentBalance;

    return {
      entityId: c.id,
      entityName: c.nameAr,
      partyId: c.id,
      partyName: c.nameAr,
      current: cur,
      days30: d30,
      days60: d60,
      days90: d90,
      days90Plus: d90p,
      total,
      totalDue: total,
      bucket0to30: d30,
      bucket31to60: d60,
      bucket61to90: d90,
      bucket90Plus: d90p,
    };
  });
}

/**
 * REPORT 10: Fixed Asset Straight-Line Depreciation Engine
 * - Active: Calculates depreciation based on purchase value, rate, and period.
 * - Inactive: Depreciation stops.
 * - Opening Assets: Purchase date defaults to beginning of current fiscal year (01/01/Current Fiscal Year).
 * - Accumulated Depreciation cannot exceed purchase value.
 * - Current Asset Value = Purchase Value - Accumulated Depreciation.
 */
export function computeAssetDepreciation(
  asset: FixedAsset,
  asOfDate?: string,
  fromDate?: string,
  toDate?: string
): AssetDepreciationCalculation {
  const purchaseVal = Number(asset.purchaseValue) || 0;
  const begDeprec = Number(asset.beginningDepreciation) || 0;
  const rate = Number(asset.depreciationRate) || 0;

  // Opening Asset Value at start of period
  const openingAssetVal = Math.max(0, purchaseVal - begDeprec);

  // If rate is 0 or value is 0 or land (0% rate), no depreciation occurs
  if (rate <= 0 || purchaseVal <= 0) {
    const accum = Math.min(purchaseVal, begDeprec);
    return {
      assetId: asset.id,
      purchaseValue: purchaseVal,
      beginningDepreciation: begDeprec,
      currentPeriodDepreciation: 0,
      accumulatedDepreciation: accum,
      currentAssetValue: Math.max(0, purchaseVal - accum),
      openingAssetValue: openingAssetVal,
    };
  }

  // Determine calculation bounds
  const currentFiscalYear = new Date().getFullYear();
  const defaultFiscalStart = `${currentFiscalYear}-01-01`;
  const assetStartDate = asset.assetType === "opening"
    ? (asset.purchaseDate || defaultFiscalStart)
    : (asset.purchaseDate || defaultFiscalStart);

  const targetEndDate = toDate || asOfDate || new Date().toISOString().split("T")[0];
  const targetStartDate = fromDate || assetStartDate;

  // If inactive, no new period depreciation is calculated
  if (asset.status === "inactive") {
    const accum = Math.min(purchaseVal, begDeprec);
    return {
      assetId: asset.id,
      purchaseValue: purchaseVal,
      beginningDepreciation: begDeprec,
      currentPeriodDepreciation: 0,
      accumulatedDepreciation: accum,
      currentAssetValue: Math.max(0, purchaseVal - accum),
      openingAssetValue: openingAssetVal,
    };
  }

  // Effective period in days
  const startEffective = targetStartDate > assetStartDate ? targetStartDate : assetStartDate;
  const endEffective = targetEndDate;

  let currentPeriodDeprec = 0;
  if (endEffective >= startEffective) {
    const diffMs = new Date(endEffective).getTime() - new Date(startEffective).getTime();
    const elapsedDays = Math.max(0, Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1);

    // Annual straight-line depreciation = purchaseVal * (rate / 100)
    const annualDeprec = purchaseVal * (rate / 100);
    // Prorated daily
    currentPeriodDeprec = Math.round(((annualDeprec / 365) * elapsedDays) * 100) / 100;
  }

  // Maximum remaining depreciable amount = purchaseVal - begDeprec
  const maxAllowable = Math.max(0, purchaseVal - begDeprec);
  if (currentPeriodDeprec > maxAllowable) {
    currentPeriodDeprec = maxAllowable;
  }

  const accumulated = Math.min(purchaseVal, Math.round((begDeprec + currentPeriodDeprec) * 100) / 100);
  const currentVal = Math.max(0, Math.round((purchaseVal - accumulated) * 100) / 100);

  return {
    assetId: asset.id,
    purchaseValue: purchaseVal,
    beginningDepreciation: begDeprec,
    currentPeriodDepreciation: currentPeriodDeprec,
    accumulatedDepreciation: accumulated,
    currentAssetValue: currentVal,
    openingAssetValue: openingAssetVal,
  };
}

/**
 * REPORT 10: Generate Depreciation Journal Entry
 * Debit: Depreciation Expense (5202005)
 * Credit: Accumulated Depreciation (1202xxx)
 */
export function generateAssetDepreciationJournalEntry(
  asset: FixedAsset,
  amount: number,
  periodEndDate: string,
  accounts: Account[],
  organizationId: string,
  branchId: string,
  createdBy?: string,
  costCenterId?: string
): Omit<JournalEntry, "id"> | null {
  const amt = Number(amount) || 0;
  if (amt <= 0) return null;

  // Expense account: 5202005 or custom
  const expAccount = asset.expenseAccountId
    ? (accounts.find(a => a.id === asset.expenseAccountId) || findAccount(accounts, ["5202005", "5202"], "expense"))
    : findAccount(accounts, ["5202005", "5202"], "expense");

  // Accumulated Depreciation account: custom or paired with asset account
  let accumAccount: Account;
  if (asset.accumulatedAccountId) {
    accumAccount = accounts.find(a => a.id === asset.accumulatedAccountId) || findAccount(accounts, ["1202002", "1202001", "1202"], "assets");
  } else {
    // Auto-detect based on asset main account code
    const mainAcc = accounts.find(a => a.id === asset.accountId);
    if (mainAcc?.code === "1201002") {
      accumAccount = findAccount(accounts, ["1202001", "1202"], "assets"); // Buildings
    } else if (mainAcc?.code === "1201003") {
      accumAccount = findAccount(accounts, ["1202002", "1202"], "assets"); // Vehicles
    } else if (mainAcc?.code === "1201005") {
      accumAccount = findAccount(accounts, ["1202003", "1202"], "assets"); // Computers
    } else if (mainAcc?.code === "1201006") {
      accumAccount = findAccount(accounts, ["1202004", "1202"], "assets"); // Furniture
    } else {
      accumAccount = findAccount(accounts, ["1202", "1202002", "1202001"], "assets");
    }
  }

  const lines: JournalLine[] = [
    {
      id: `jl_dep_dr_${asset.id.slice(0, 8)}`,
      accountId: expAccount.id,
      accountCode: expAccount.code,
      accountName: expAccount.nameAr,
      debit: amt,
      credit: 0,
      costCenterId: asset.costCenterId || costCenterId,
      description: `إهلاك أصل: ${asset.name} عن الفترة المنتهية في ${periodEndDate}`,
    },
    {
      id: `jl_dep_cr_${asset.id.slice(0, 8)}`,
      accountId: accumAccount.id,
      accountCode: accumAccount.code,
      accountName: accumAccount.nameAr,
      debit: 0,
      credit: amt,
      costCenterId: undefined,
      description: `مجمع إهلاك أصل: ${asset.name} حتى ${periodEndDate}`,
    }
  ];

  const safeNum = asset.name.replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, "_").slice(0, 10);

  return {
    organizationId,
    branchId,
    entryNumber: `JV-DEP-${safeNum}-${periodEndDate.replace(/-/g, "")}`,
    date: periodEndDate,
    referenceType: "asset_depreciation",
    referenceId: asset.id,
    description: `قيد إهلاك أصل: ${asset.name} بمعدل (${asset.depreciationRate}%) عن الفترة حتى ${periodEndDate}`,
    lines,
    totalDebit: amt,
    totalCredit: amt,
    isBalanced: true,
    status: "posted",
    createdBy: createdBy || "النظام (إهلاك تلقائي)",
  };
}

export interface InventoryReconciliationItemRow {
  productId: string;
  sku: string;
  nameAr: string;
  nameEn: string;
  categoryNameAr: string;
  quantity: number;
  costPrice: number;
  totalValue: number;
}

export interface InventoryGLReconciliationResult {
  inventoryAccountCode: string;
  inventoryAccountNameAr: string;
  totalItemQuantity: number;
  totalItemValue: number;
  glInventoryDebit: number;
  glInventoryCredit: number;
  glInventoryBalance: number;
  difference: number;
  isReconciled: boolean;
  items: InventoryReconciliationItemRow[];
  unlinkedManualLines: Array<{
    entryId: string;
    entryNumber: string;
    date: string;
    referenceType: string;
    description: string;
    debit: number;
    credit: number;
  }>;
}

export function computeInventoryGLReconciliation(params: {
  products: Product[];
  accounts: Account[];
  journalEntries: JournalEntry[];
  categories?: Array<{ id: string; nameAr: string; nameEn?: string }>;
}): InventoryGLReconciliationResult {
  const { products, accounts, journalEntries, categories = [] } = params;
  const catMap = new Map(categories.map((c) => [c.id, c.nameAr]));

  const items: InventoryReconciliationItemRow[] = [];
  let totalItemQuantity = 0;
  let totalItemValue = 0;

  for (const prod of products || []) {
    const qty = Object.values(prod.warehouseStock || {}).reduce(
      (sum, q) => sum + (Number(q) || 0),
      0
    );
    const cost = roundMoney(prod.costPrice);
    const val = mulMoney(qty, cost);
    totalItemQuantity += qty;
    totalItemValue = addMoney(totalItemValue, val);
    items.push({
      productId: prod.id,
      sku: prod.sku,
      nameAr: prod.nameAr,
      nameEn: prod.nameEn,
      categoryNameAr: catMap.get(prod.categoryId) || "عام",
      quantity: qty,
      costPrice: cost,
      totalValue: val,
    });
  }
  totalItemValue = Math.round(totalItemValue * 100) / 100;

  const invAccounts = (accounts || []).filter(
    (a) => a.code === "1103001" || a.code === "1103" || a.code === "1130"
  );
  const invAccountIds = new Set(invAccounts.map((a) => a.id));
  const primaryInvAcc = invAccounts[0];

  let glInventoryDebit = 0;
  let glInventoryCredit = 0;
  const unlinkedManualLines: InventoryGLReconciliationResult["unlinkedManualLines"] = [];

  for (const je of journalEntries || []) {
    if (je.status === "draft" || String(je.status) === "cancelled") continue;
    for (const line of je.lines || []) {
      const code = String(line.accountCode || "");
      const isInvLine =
        invAccountIds.has(line.accountId) ||
        code === "1103001" ||
        code === "1103" ||
        code === "1130";
      if (!isInvLine) continue;

      const dr = roundMoney(line.debit);
      const cr = roundMoney(line.credit);
      glInventoryDebit = addMoney(glInventoryDebit, dr);
      glInventoryCredit = addMoney(glInventoryCredit, cr);

      const refType = String(je.referenceType || "manual");
      const hasItemTag = /\[ITEM:[^\]]+\]/.test(`${line.description || ""} ${je.description || ""}`);
      const isItemLinkedType =
        refType === "opening_balance" ||
        refType === "adjustment" ||
        refType === "sales_invoice" ||
        refType === "sales_return" ||
        refType === "purchase_invoice" ||
        refType === "purchase_return";

      if (!isItemLinkedType && !hasItemTag && (dr > 0 || cr > 0)) {
        unlinkedManualLines.push({
          entryId: je.id,
          entryNumber: je.entryNumber,
          date: je.date,
          referenceType: refType,
          description: line.description || je.description || "",
          debit: dr,
          credit: cr,
        });
      }
    }
  }

  glInventoryDebit = Math.round(glInventoryDebit * 100) / 100;
  glInventoryCredit = Math.round(glInventoryCredit * 100) / 100;
  const glInventoryBalance = Math.round((glInventoryDebit - glInventoryCredit) * 100) / 100;
  const difference = Math.round((totalItemValue - glInventoryBalance) * 100) / 100;

  return {
    inventoryAccountCode: primaryInvAcc?.code || "1103001",
    inventoryAccountNameAr: primaryInvAcc?.nameAr || "مخزون بضاعة تامة",
    totalItemQuantity,
    totalItemValue,
    glInventoryDebit,
    glInventoryCredit,
    glInventoryBalance,
    difference,
    isReconciled: Math.abs(difference) < 0.01 && unlinkedManualLines.length === 0,
    items,
    unlinkedManualLines,
  };
}
