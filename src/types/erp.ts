export type Language = 'ar' | 'en';
export type Direction = 'rtl' | 'ltr';
export type Currency = 'EGP' | 'SAR' | 'AED' | 'USD';
export type Theme = 'light' | 'dark';

export type UserRole =
  | 'super_admin'
  | 'tenant_admin'
  | 'accountant'
  | 'inventory_manager'
  | 'sales_rep'
  | 'cashier'
  | 'viewer';

export interface Organization {
  id: string;
  nameAr: string;
  nameEn: string;
  taxNumber: string;
  commercialRegister?: string;
  country: 'EG' | 'SA' | 'AE';
  currency: Currency;
  defaultVatRate: number;
  allowNegativeStock?: boolean;
  allowNegativeTreasury?: boolean;
  address?: string;
  logoUrl?: string;
  planTier: 'starter' | 'professional' | 'enterprise';
  postingEngine?: 'legacy' | 'rpc';
}

export interface PosShift {
  id: string;
  organization_id?: string;
  branch_id?: string;
  treasury_account_id?: string;
  user_id?: string;
  user_name?: string;
  opening_balance: number;
  closing_balance?: number | null;
  status: 'open' | 'closed';
  notes?: string | null;
  opened_at: string;
  closed_at?: string | null;
}

export interface Branch {
  id: string;
  organizationId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  city: string;
  address?: string;
  phone?: string;
  isHeadquarters: boolean;
}

export interface User {
  id: string;
  organizationId: string;
  email: string;
  name: string;
  role: UserRole;
  branchId?: string;
  avatarUrl?: string;
  isActive: boolean;
  createdAt?: string;
  lastLogin?: string;
  permissions?: string[];
}

export interface Warehouse {
  id: string;
  organizationId: string;
  branchId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  location?: string;
  managerName?: string;
  managerPhone?: string;
  isDefault: boolean;
}

export interface ProductCategory {
  id: string;
  organizationId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  parentId?: string;
}

export interface ProductUnit {
  id: string;
  organizationId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  symbol: string;
}

export interface Product {
  id: string;
  organizationId: string;
  sku: string;
  barcode: string;
  nameAr: string;
  nameEn: string;
  description?: string;
  categoryId: string;
  unitId: string;
  brand?: string;
  costPrice: number;
  sellingPrice: number;
  taxRate: number;
  minStockLevel: number;
  maxStockLevel?: number;
  status: 'active' | 'inactive' | 'archived';
  warehouseStock: { [warehouseId: string]: number };
  imageUrl?: string;
}

export type StockMovementType =
  | 'opening_balance'
  | 'sales_issue'
  | 'purchase_receipt'
  | 'sales_return'
  | 'purchase_return'
  | 'transfer_in'
  | 'transfer_out'
  | 'adjustment';

export interface StockMovement {
  id: string;
  organizationId: string;
  productId: string;
  warehouseId: string;
  movementType: StockMovementType;
  referenceId?: string;
  referenceNumber: string;
  date: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  balanceQuantity: number;
  partnerId?: string;
  partnerName?: string;
  partnerType?: 'customer' | 'supplier' | 'opening' | 'warehouse' | 'adjustment';
  notes?: string;
}

export interface StockCardRecord {
  movementId?: string;
  date: string;
  movementType: StockMovementType;
  referenceNumber: string;
  warehouseId?: string;
  warehouseName?: string;
  partnerName?: string;
  partnerType?: string;
  inQuantity: number;
  outQuantity: number;
  unitCost: number;
  totalCost: number;
  balanceQuantity: number;
  balanceCost: number;
  runningBalance?: number;
  notes?: string;
}

export interface CustomerCategory {
  id: string;
  organizationId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  description?: string;
}

export interface Customer {
  id: string;
  organizationId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  mobile: string;
  email?: string;
  address?: string;
  city: string;
  taxNumber?: string;
  commercialRegister?: string;
  creditLimit: number;
  paymentTermsDays: number;
  openingBalance?: number;
  currentBalance: number;
  categoryId?: string;
  categoryName?: string;
  status: 'active' | 'blocked' | 'inactive';
}

export interface Supplier {
  id: string;
  organizationId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  mobile: string;
  email?: string;
  address?: string;
  taxNumber?: string;
  bankName?: string;
  bankIban?: string;
  openingBalance?: number;
  currentBalance: number;
  status: 'active' | 'blocked' | 'inactive';
}

export interface SalesInvoiceItem {
  id: string;
  productId: string;
  productName: string;
  warehouseId: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
  discountPercent: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
}

export type InvoiceStatus = 'draft' | 'paid' | 'partially_paid' | 'unpaid' | 'cancelled' | 'returned';
export type InvoiceType = 'tax_invoice' | 'quotation';
export type DiscountType = 'percentage' | 'fixed';
export type PosPaymentMethod = 'cash' | 'card' | 'credit' | 'split';

export interface PaymentSplitLine {
  method: 'cash' | 'card' | 'credit';
  amount: number;
  treasuryAccountId?: string;
}

export interface SalesInvoice {
  id: string;
  organizationId: string;
  branchId: string;
  invoiceType?: InvoiceType;
  invoiceNumber: string;
  date: string;
  dueDate: string;
  customerId: string;
  customerName: string;
  customerTaxNumber?: string;
  salesRepId?: string;
  salesRepName?: string;
  warehouseId: string;
  status: InvoiceStatus;
  paymentMethod?: PosPaymentMethod;
  treasuryAccountId?: string;
  paymentSplits?: PaymentSplitLine[];
  items: SalesInvoiceItem[];
  subtotal: number;
  discountType?: DiscountType;
  discountValue?: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  paidAmount: number;
  returnedAmount?: number;
  dueAmount: number;
  posShiftId?: string;
  qrCodePayload?: string;
  notes?: string;
  source?: 'web' | 'pos';
  createdBy: string;
  createdAt?: string;
}

export interface SalesReturnItem {
  id: string;
  productId: string;
  productName: string;
  warehouseId: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
  taxRate: number;
  taxAmount: number;
  total: number;
}

export interface SalesReturn {
  id: string;
  organizationId: string;
  branchId: string;
  returnNumber: string;
  originalInvoiceId?: string;
  originalInvoiceNumber?: string;
  date: string;
  customerId: string;
  customerName: string;
  warehouseId: string;
  items: SalesReturnItem[];
  subtotal: number;
  taxTotal: number;
  grandTotal: number;
  refundMethod: 'customer_balance' | 'cash' | 'treasury';
  treasuryAccountId?: string;
  status: 'completed' | 'draft';
  notes?: string;
  createdBy: string;
  createdAt?: string;
}

export interface PurchaseInvoiceItem {
  id: string;
  productId: string;
  productName: string;
  warehouseId: string;
  quantity: number;
  unitCost: number;
  discountPercent?: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
}

export type PurchaseInvoiceType = 'purchase_invoice' | 'purchase_order';

export interface PurchaseInvoice {
  id: string;
  organizationId: string;
  branchId: string;
  invoiceType?: PurchaseInvoiceType;
  invoiceNumber: string;
  supplierInvoiceRef?: string;
  date: string;
  dueDate: string;
  supplierId: string;
  supplierName: string;
  supplierTaxNumber?: string;
  warehouseId: string;
  status: InvoiceStatus;
  items: PurchaseInvoiceItem[];
  subtotal: number;
  discountType?: DiscountType;
  discountValue?: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  paidAmount: number;
  returnedAmount?: number;
  dueAmount: number;
  notes?: string;
  createdBy: string;
  createdAt?: string;
}

export interface PurchaseReturnItem {
  id: string;
  productId: string;
  productName: string;
  warehouseId: string;
  quantity: number;
  unitCost: number;
  taxRate: number;
  taxAmount: number;
  total: number;
}

export interface PurchaseReturn {
  id: string;
  organizationId: string;
  branchId: string;
  returnNumber: string;
  originalInvoiceId?: string;
  originalInvoiceNumber?: string;
  date: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  items: PurchaseReturnItem[];
  subtotal: number;
  taxTotal: number;
  grandTotal: number;
  refundMethod: 'supplier_balance' | 'cash' | 'treasury';
  treasuryAccountId?: string;
  status: 'completed' | 'draft';
  notes?: string;
  createdBy: string;
  createdAt?: string;
}

export interface StatementTransaction {
  id: string;
  date: string;
  createdAt?: string;
  type: 'opening_balance' | 'invoice' | 'payment' | 'receipt' | 'return' | 'check_receipt' | 'check_payment' | 'check_bounced';
  referenceNumber: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface PartnerStatement {
  partnerId: string;
  partnerName: string;
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  transactions: StatementTransaction[];
}

export type TreasuryType = 'cash_box' | 'bank_account';

export interface TreasuryAccount {
  id: string;
  organizationId: string;
  branchId: string;
  glAccountId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  type: TreasuryType;
  currency: Currency;
  balance: number;
  bankName?: string;
  accountNumber?: string;
  isDefault: boolean;
}

export interface InvoiceAllocation {
  invoiceId: string;
  invoiceNumber?: string;
  amount: number;
}

export interface CashReceipt {
  id: string;
  organizationId: string;
  branchId: string;
  receiptNumber: string;
  date: string;
  treasuryAccountId: string;
  amount: number;
  currency: Currency;
  receivedFrom: string;
  customerId?: string;
  creditAccountId: string;
  costCenterId?: string;
  notes?: string;
  invoiceAllocations?: InvoiceAllocation[];
  createdBy: string;
  createdAt?: string;
}

export interface CashPayment {
  id: string;
  organizationId: string;
  branchId: string;
  paymentNumber: string;
  date: string;
  treasuryAccountId: string;
  amount: number;
  currency: Currency;
  paidTo: string;
  supplierId?: string;
  debitAccountId: string;
  costCenterId?: string;
  notes?: string;
  invoiceAllocations?: InvoiceAllocation[];
  createdBy: string;
  createdAt?: string;
}

export type CheckStatus = 'pending' | 'in_treasury' | 'under_collection' | 'collected' | 'cleared' | 'paid' | 'bounced' | 'returned' | 'cancelled';

export interface CheckRecord {
  id: string;
  organizationId: string;
  branchId: string;
  checkNumber: string;
  bankName: string;
  type: 'incoming' | 'outgoing'; // incoming = أوراق قبض, outgoing = أوراق دفع
  partyName: string;
  customerId?: string;
  supplierId?: string;
  accountId?: string;
  accountCode?: string;
  costCenterId?: string;
  amount: number;
  issueDate: string;
  dueDate: string;
  collectionDate?: string;
  status: CheckStatus;
  targetTreasuryId?: string;
  draweeBank?: string;
  collectionBank?: string;
  voucherNumber?: string;
  receiptVoucherId?: string;
  notes?: string;
  createdBy?: string;
  createdAt?: string;
}

export interface CheckVoucherItem {
  id: string;
  checkNumber: string;
  amount: number;
  bankName: string;
  dueDate: string;
  partyName?: string;
  customerId?: string;
  supplierId?: string;
  accountId?: string;
  costCenterId?: string;
  notes?: string;
}

export interface CheckVoucher {
  id: string;
  organizationId: string;
  branchId: string;
  voucherNumber: string;
  voucherType: 'receivable_check' | 'payable_check';
  date: string;
  totalAmount: number;
  partyName: string;
  customerId?: string;
  supplierId?: string;
  accountId?: string;
  costCenterId?: string;
  treasuryAccountId?: string;
  items: CheckVoucherItem[];
  notes?: string;
  createdBy: string;
  createdAt?: string;
}

export interface TreasuryStatementRow {
  id: string;
  date: string;
  referenceNumber: string;
  accountName: string;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
  inflow?: number;
  outflow?: number;
  balance?: number;
  type: 'opening' | 'receipt' | 'payment' | 'sales_cash' | 'purchase_cash' | 'check_collection' | 'return';
}

export type AccountType = 'assets' | 'liabilities' | 'equity' | 'revenue' | 'expense';

export interface Account {
  id: string;
  organizationId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  type: AccountType;
  parentId?: string;
  level: number;
  nature: 'debit' | 'credit';
  balance: number;
  currency: Currency;
  isActive: boolean;
  isSystem: boolean;
}

export type CostCenterType = 'expense' | 'revenue' | 'asset' | 'liability';

export interface CostCenterAccount {
  id: string;
  organizationId: string;
  code: string;
  nameAr: string;
  nameEn?: string;
  accountId?: string;
  costCenterType?: CostCenterType;
  description?: string;
}

export interface CostCenter {
  id: string;
  organizationId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  type?: CostCenterType;
  costCenterType?: CostCenterType;
  parentId?: string;
  mainAccountId?: string;
  level: number;
  isActive: boolean;
}

export interface JournalLine {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  costCenterId?: string;
  subaccountId?: string;
  subaccountType?: string;
  subaccountName?: string;
  description?: string;
  notes?: string;
}

export interface JournalEntry {
  id: string;
  organizationId: string;
  branchId: string;
  entryNumber: string;
  date: string;
  referenceType: string;
  referenceId?: string;
  description: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
  status: 'draft' | 'posted';
  createdBy: string;
}

export interface TrialBalanceRow {
  accountCode: string;
  accountNameAr: string;
  accountNameEn: string;
  accountType: AccountType;
  level: number;
  isParent?: boolean;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  endingDebit: number;
  endingCredit: number;
}

export interface AgingBucket {
  entityId: string;
  entityName: string;
  partyId?: string;
  partyName?: string;
  current: number;
  days30: number;
  days60: number;
  days90: number;
  days90Plus: number;
  total: number;
  totalDue?: number;
  bucket0to30?: number;
  bucket31to60?: number;
  bucket61to90?: number;
  bucket90Plus?: number;
}

export interface AuditLog {
  id: string;
  organizationId: string;
  userId?: string;
  userName: string;
  action: 'create' | 'update' | 'delete' | 'login' | 'status_change' | 'export' | 'seed_reset';
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  organizationId: string;
  titleAr: string;
  titleEn: string;
  messageAr: string;
  messageEn: string;
  type: 'info' | 'warning' | 'success' | 'danger';
  read: boolean;
  createdAt: string;
}

export type ProductChangeType =
  | 'name'
  | 'price'
  | 'category'
  | 'opening_balance'
  | 'stock_adjustment'
  | 'image'
  | 'unit'
  | 'status'
  | 'created'
  | 'deleted';

export interface ProductChangeLog {
  id: string;
  organizationId: string;
  productId: string;
  productName: string;
  productSku: string;
  userId?: string;
  userName: string;
  changeType: ProductChangeType;
  fieldName: string;
  oldValue: string;
  newValue: string;
  createdAt: string;
}

export interface PeriodClosing {
  id: string;
  organizationId: string;
  branchId?: string;
  periodType: 'monthly' | 'quarterly' | 'yearly';
  periodLabel: string;
  closingDate: string;
  openingInventoryValue: number;
  purchasesValue: number;
  closingInventoryValue: number;
  cogsValue: number;
  journalEntryId?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface StockBalanceReportRow {
  productId: string;
  sku: string;
  barcode: string;
  nameAr: string;
  nameEn: string;
  categoryId: string;
  categoryNameAr: string;
  categoryNameEn: string;
  unitSymbol: string;
  imageUrl?: string;
  costPrice: number;
  sellingPrice: number;
  openingQuantity: number;
  openingValue: number;
  inQuantity: number;
  inValue: number;
  outQuantity: number;
  outValue: number;
  closingQuantity: number;
  closingValue: number;
  expectedSellingValue: number;
}

export type FixedAssetType = 'purchased' | 'opening';
export type FixedAssetStatus = 'active' | 'inactive';

export interface FixedAsset {
  id: string;
  organizationId: string;
  branchId?: string;
  code: string;
  name: string;
  assetType: FixedAssetType;
  accountId: string;
  accumulatedAccountId?: string;
  expenseAccountId?: string;
  purchaseDate: string;
  purchaseValue: number;
  beginningDepreciation: number;
  depreciationRate: number;
  status: FixedAssetStatus;
  costCenterId?: string;
  notes?: string;
  createdBy?: string;
  createdAt?: string;
}

export interface DepreciationSetting {
  id: string;
  organizationId: string;
  accountId: string;
  accountCode: string;
  accountNameAr: string;
  accountNameEn?: string;
  depreciationRate: number;
  updatedAt?: string;
}

export interface AssetDepreciationCalculation {
  assetId: string;
  purchaseValue: number;
  beginningDepreciation: number;
  currentPeriodDepreciation: number;
  accumulatedDepreciation: number;
  currentAssetValue: number;
  openingAssetValue: number;
}

export interface AssetDepreciationReportRow {
  assetId: string;
  assetCode: string;
  assetName: string;
  mainAccountCode: string;
  mainAccountName: string;
  purchaseDate: string;
  beginningDepreciation: number;
  openingAssetValue: number;
  purchaseValue: number;
  depreciationRate: number;
  status: FixedAssetStatus;
  currentPeriodDepreciation: number;
  accumulatedDepreciation: number;
  closingAssetValue: number;
}

export interface StockAdjustmentItem {
  id?: string;
  productId: string;
  productName: string;
  sku?: string;
  systemQuantity: number;
  countedQuantity: number;
  differenceQuantity: number;
  unitCost: number;
  totalCost: number;
}

export interface StockAdjustment {
  id: string;
  organizationId: string;
  branchId?: string;
  adjustmentNumber: string;
  date: string;
  warehouseId: string;
  reason: string;
  status: 'posted' | 'draft' | 'cancelled';
  notes?: string;
  items: StockAdjustmentItem[];
  createdBy?: string;
  createdAt?: string;
}


