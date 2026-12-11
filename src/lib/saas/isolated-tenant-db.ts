import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { PlatformCompany } from './types';
import { getWritableBaseDir, safeEnsureDir, safeWriteFile } from './storage-paths';

if (typeof window !== 'undefined') {
  throw new Error('SECURITY_VIOLATION: isolated-tenant-db.ts is strictly server-only.');
}

// =============================================================================
// SANAD ERP - ISOLATED TENANT DATABASE ENGINE
// Provides a dedicated, physically isolated database store per tenant company
// with a 100% @supabase/supabase-js-compatible query builder interface.
// Uses in-memory cache + Vercel-safe writable directory fallback (never throws EROFS).
// =============================================================================

export interface TenantDatabaseSnapshot {
  companyId: string;
  schemaVersion: string;
  createdAt: string;
  updatedAt: string;
  tables: Record<string, Array<Record<string, any>>>;
}

function getTenantDir(companyId: string): string {
  return path.join(getWritableBaseDir('data'), 'tenants', companyId);
}

function getTenantDbFile(companyId: string): string {
  return path.join(getTenantDir(companyId), 'tenant_database.json');
}

export function buildBaselineTenantSeed(
  company: PlatformCompany,
  adminUser?: { id: string; email: string; fullName: string }
): TenantDatabaseSnapshot {
  const now = new Date().toISOString();
  const orgId = company.id;
  const branchId = crypto.randomUUID();
  const warehouseId = crypto.randomUUID();
  const treasuryId = crypto.randomUUID();
  const bankTreasuryId = crypto.randomUUID();

  // Standard Egyptian/Arabic Chart of Accounts for new tenant companies
  const accountsSeed = [
    { id: crypto.randomUUID(), code: '1', name_ar: 'الأصول (Assets)', name_en: 'Assets', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '11', name_ar: 'الأصول المتداولة', name_en: 'Current Assets', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '1101', name_ar: 'النقدية وما في حكمها', name_en: 'Cash and Equivalents', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '1101001', name_ar: 'النقدية بالخزينة الرئيسية', name_en: 'Main Safe Cash', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '1101002', name_ar: 'النقدية بالبنوك', name_en: 'Cash at Banks', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '1102', name_ar: 'العملاء والمدينون', name_en: 'Accounts Receivable', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '1102001', name_ar: 'العملاء', name_en: 'Customers Control Account', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '1102002', name_ar: 'أوراق القبض', name_en: 'Notes Receivable', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '1102003', name_ar: 'شيكات تحت التحصيل', name_en: 'Checks Under Collection', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '1103', name_ar: 'المخزون', name_en: 'Inventory', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '1103001', name_ar: 'مخزون بضاعة تامة', name_en: 'Finished Goods Inventory', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '1105', name_ar: 'الأرصدة الضريبية المدينة', name_en: 'Tax Receivable', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '1105002', name_ar: 'ضريبة القيمة المضافة مدخلات', name_en: 'VAT Input Tax', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '12', name_ar: 'الأصول غير المتداولة (الثابتة)', name_en: 'Fixed Assets', type: 'assets', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '2', name_ar: 'الالتزامات (Liabilities)', name_en: 'Liabilities', type: 'liabilities', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '2101', name_ar: 'الموردون والدائنون', name_en: 'Accounts Payable', type: 'liabilities', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '2101001', name_ar: 'الموردين', name_en: 'Suppliers Control Account', type: 'liabilities', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '2101002', name_ar: 'أوراق الدفع', name_en: 'Notes Payable', type: 'liabilities', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '2103', name_ar: 'مصلحة الضرائب (الالتزامات الضريبية)', name_en: 'Tax Authority Payable', type: 'liabilities', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '2103001', name_ar: 'ضريبة القيمة المضافة مخرجات', name_en: 'VAT Output Tax', type: 'liabilities', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '3', name_ar: 'حقوق الملكية (Equity)', name_en: 'Equity', type: 'equity', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '3101', name_ar: 'رأس المال', name_en: 'Capital', type: 'equity', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '3102', name_ar: 'الأرباح المرحلة', name_en: 'Retained Earnings', type: 'equity', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '4', name_ar: 'الإيرادات (Revenue)', name_en: 'Revenue', type: 'revenue', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '4101', name_ar: 'إيرادات المبيعات', name_en: 'Sales Revenue', type: 'revenue', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '4101001', name_ar: 'مبيعات البضائع والمنتجات', name_en: 'Product Sales Revenue', type: 'revenue', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '5', name_ar: 'المصروفات والتكاليف (Expenses)', name_en: 'Expenses', type: 'expense', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '5101', name_ar: 'تكلفة البضاعة المباعة', name_en: 'Cost of Goods Sold', type: 'expense', parent_id: null, is_system: true, is_active: true, balance: 0 },
    { id: crypto.randomUUID(), code: '5201', name_ar: 'المصروفات العمومية والإدارية', name_en: 'General & Admin Expenses', type: 'expense', parent_id: null, is_system: true, is_active: true, balance: 0 },
  ].map((acc) => ({
    ...acc,
    organization_id: orgId,
    created_at: now,
  }));

  const cashGlAccount = accountsSeed.find((a) => a.code === '1101001')!;
  const bankGlAccount = accountsSeed.find((a) => a.code === '1101002')!;

  return {
    companyId: company.id,
    schemaVersion: '00009',
    createdAt: now,
    updatedAt: now,
    tables: {
      organizations: [
        {
          id: orgId,
          name_ar: company.companyName,
          name_en: company.legalName || company.companyName,
          tax_number: company.taxNumber || '',
          commercial_register: company.commercialRegister || '',
          country: 'EG',
          currency: company.currency || 'EGP',
          default_vat_rate: 14,
          address: company.companyAddress || 'القاهرة، مصر',
          logo_url: company.companyLogo || null,
          plan_tier: 'enterprise',
          created_at: now,
          updated_at: now,
        },
      ],
      branches: [
        {
          id: branchId,
          organization_id: orgId,
          code: 'BR-MAIN',
          name_ar: 'الفرع الرئيسي',
          name_en: 'Main Branch',
          address: company.companyAddress || 'القاهرة',
          phone: company.companyPhone || '',
          is_main: true,
          is_active: true,
          created_at: now,
        },
      ],
      users: [
        {
          id: adminUser?.id || crypto.randomUUID(),
          organization_id: orgId,
          email: adminUser?.email || company.companyEmail || `admin@${company.companySlug}.com`,
          name: adminUser?.fullName || `مدير ${company.companyName}`,
          role: 'tenant_admin',
          branch_id: branchId,
          avatar_url: null,
          is_active: true,
          created_at: now,
        },
      ],
      warehouses: [
        {
          id: warehouseId,
          organization_id: orgId,
          branch_id: branchId,
          code: 'WH-001',
          name_ar: 'المستودع الرئيسي',
          name_en: 'Main Warehouse',
          location: company.companyAddress || 'المقر الرئيسي',
          manager_name: adminUser?.fullName || 'مدير المخازن',
          is_active: true,
          created_at: now,
        },
      ],
      product_units: [
        { id: crypto.randomUUID(), organization_id: orgId, code: 'UNIT-PCS', name_ar: 'قطعة', name_en: 'Piece', symbol: 'قطعة' },
        { id: crypto.randomUUID(), organization_id: orgId, code: 'UNIT-BOX', name_ar: 'كرتونة', name_en: 'Box', symbol: 'كرتونة' },
        { id: crypto.randomUUID(), organization_id: orgId, code: 'UNIT-SET', name_ar: 'طقم', name_en: 'Set', symbol: 'طقم' },
      ],
      product_categories: [
        { id: crypto.randomUUID(), organization_id: orgId, code: 'CAT-GEN', name_ar: 'منتجات عامة', name_en: 'General Products', parent_id: null, created_at: now },
      ],
      products: [],
      product_warehouse_stock: [],
      customers: [],
      customer_categories: [],
      suppliers: [],
      cost_centers: [
        {
          id: crypto.randomUUID(),
          organization_id: orgId,
          code: 'CC-100',
          name_ar: 'الإدارة العامة والعمليات',
          name_en: 'General Operations',
          cost_center_type: 'center',
          parent_id: null,
          budget: 0,
          actual_cost: 0,
          is_active: true,
          created_at: now,
        },
      ],
      cost_center_accounts: [],
      accounts: accountsSeed,
      treasury_accounts: [
        {
          id: treasuryId,
          organization_id: orgId,
          branch_id: branchId,
          name_ar: 'الخزينة الرئيسية',
          name_en: 'Main Safe',
          type: 'cash',
          currency: company.currency || 'EGP',
          balance: 0,
          gl_account_id: cashGlAccount.id,
          is_active: true,
          created_at: now,
        },
        {
          id: bankTreasuryId,
          organization_id: orgId,
          branch_id: branchId,
          name_ar: 'الحساب البنكي الرئيسي',
          name_en: 'Main Bank Account',
          type: 'bank',
          bank_name: 'البنك التجاري',
          account_number: '1000-0001',
          currency: company.currency || 'EGP',
          balance: 0,
          gl_account_id: bankGlAccount.id,
          is_active: true,
          created_at: now,
        },
      ],
      cash_receipts: [],
      cash_payments: [],
      check_records: [],
      sales_invoices: [],
      sales_invoice_items: [],
      sales_returns: [],
      sales_return_items: [],
      purchase_invoices: [],
      purchase_invoice_items: [],
      purchase_returns: [],
      purchase_return_items: [],
      journal_entries: [],
      journal_lines: [],
      stock_movements: [],
      stock_adjustments: [],
      stock_adjustment_items: [],
      voucher_allocations: [],
      document_sequences: [],
      audit_logs: [],
      fixed_assets: [],
    },
  };
}

class IsolatedQueryBuilder {
  private companyId: string;
  private tableName: string;
  private operation: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private selectOptions?: { count?: 'exact'; head?: boolean };
  private mutationPayload: any = null;
  private upsertOptions?: { onConflict?: string };
  private filters: Array<(row: Record<string, any>) => boolean> = [];
  private orderSpecs: Array<{ column: string; ascending: boolean }> = [];
  private limitCount: number | null = null;
  private rangeSpec: { from: number; to: number } | null = null;
  private expectSingle = false;
  private expectMaybeSingle = false;

  constructor(companyId: string, tableName: string) {
    this.companyId = companyId;
    this.tableName = tableName;
  }

  select(columns = '*', options?: { count?: 'exact'; head?: boolean }) {
    if (this.operation === 'select') {
      this.selectOptions = options;
    }
    return this;
  }

  insert(values: Record<string, any> | Array<Record<string, any>>) {
    this.operation = 'insert';
    this.mutationPayload = values;
    return this;
  }

  update(values: Record<string, any>) {
    this.operation = 'update';
    this.mutationPayload = values;
    return this;
  }

  upsert(values: Record<string, any> | Array<Record<string, any>>, options?: { onConflict?: string }) {
    this.operation = 'upsert';
    this.mutationPayload = values;
    this.upsertOptions = options;
    return this;
  }

  delete() {
    this.operation = 'delete';
    return this;
  }

  eq(column: string, value: any) {
    this.filters.push((row) => String(row[column] ?? '') === String(value ?? ''));
    return this;
  }

  neq(column: string, value: any) {
    this.filters.push((row) => String(row[column] ?? '') !== String(value ?? ''));
    return this;
  }

  in(column: string, values: any[]) {
    const set = new Set((values || []).map((v) => String(v)));
    this.filters.push((row) => set.has(String(row[column] ?? '')));
    return this;
  }

  ilike(column: string, pattern: string) {
    const clean = pattern.replace(/%/g, '').toLowerCase();
    this.filters.push((row) => String(row[column] ?? '').toLowerCase().includes(clean));
    return this;
  }

  like(column: string, pattern: string) {
    const clean = pattern.replace(/%/g, '');
    this.filters.push((row) => String(row[column] ?? '').includes(clean));
    return this;
  }

  or(expression: string) {
    const clauses = (expression || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    this.filters.push((row) =>
      clauses.some((clause) => {
        const parts = clause.split('.');
        if (parts.length < 3) return false;
        const col = parts[0];
        const op = parts[1];
        const val = parts.slice(2).join('.');
        const rowVal = String(row[col] ?? '');
        if (op === 'eq') return rowVal === val;
        if (op === 'ilike') return rowVal.toLowerCase().includes(val.replace(/%/g, '').toLowerCase());
        if (op === 'like') return rowVal.includes(val.replace(/%/g, ''));
        return false;
      })
    );
    return this;
  }

  not(column: string, operator: string, value: any) {
    this.filters.push((row) => {
      if (operator === 'eq') return String(row[column] ?? '') !== String(value ?? '');
      if (operator === 'is') return row[column] !== value;
      return true;
    });
    return this;
  }

  match(query: Record<string, any>) {
    this.filters.push((row) =>
      Object.entries(query || {}).every(([k, v]) => String(row[k] ?? '') === String(v ?? ''))
    );
    return this;
  }

  gt(column: string, value: any) {
    this.filters.push((row) => row[column] > value);
    return this;
  }

  lt(column: string, value: any) {
    this.filters.push((row) => row[column] < value);
    return this;
  }

  gte(column: string, value: any) {
    this.filters.push((row) => row[column] >= value);
    return this;
  }

  lte(column: string, value: any) {
    this.filters.push((row) => row[column] <= value);
    return this;
  }

  is(column: string, value: any) {
    this.filters.push((row) => (value === null ? row[column] === null || row[column] === undefined : row[column] === value));
    return this;
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.orderSpecs.push({ column, ascending: options?.ascending !== false });
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  range(from: number, to: number) {
    this.rangeSpec = { from: Math.max(0, Number(from) || 0), to: Math.max(0, Number(to) || 0) };
    return this;
  }

  single() {
    this.expectSingle = true;
    return this;
  }

  maybeSingle() {
    this.expectMaybeSingle = true;
    return this;
  }

  private executeSynchronously(): { data: any; error: any; count?: number } {
    const db = IsolatedTenantDatabaseEngine.loadSnapshot(this.companyId);
    if (!db.tables[this.tableName]) {
      db.tables[this.tableName] = [];
    }
    const table = db.tables[this.tableName];
    const now = new Date().toISOString();

    const matchesFilters = (row: Record<string, any>) =>
      this.filters.every((predicate) => predicate(row));

    if (this.operation === 'select') {
      let rows = table.filter(matchesFilters).map((r) => ({ ...r }));
      const totalCount = rows.length;

      for (const spec of this.orderSpecs) {
        rows.sort((a, b) => {
          const va = a[spec.column];
          const vb = b[spec.column];
          if (va === vb) return 0;
          if (va === undefined || va === null) return 1;
          if (vb === undefined || vb === null) return -1;
          const cmp = va > vb ? 1 : -1;
          return spec.ascending ? cmp : -cmp;
        });
      }

      if (this.rangeSpec) {
        rows = rows.slice(this.rangeSpec.from, this.rangeSpec.to + 1);
      }

      if (this.limitCount !== null) {
        rows = rows.slice(0, this.limitCount);
      }

      if (this.selectOptions?.head) {
        return { data: null, error: null, count: totalCount };
      }

      if (this.expectSingle) {
        if (rows.length === 0) {
          return { data: null, error: { message: 'Row not found', code: 'PGRST116' } };
        }
        return { data: rows[0], error: null, count: totalCount };
      }

      if (this.expectMaybeSingle) {
        return { data: rows[0] || null, error: null, count: totalCount };
      }

      return { data: rows, error: null, count: totalCount };
    }

    if (this.operation === 'insert') {
      const items = Array.isArray(this.mutationPayload)
        ? this.mutationPayload
        : [this.mutationPayload];
      const inserted = items.map((item) => {
        const record: Record<string, any> = {
          id: item.id || crypto.randomUUID(),
          ...item,
          created_at: item.created_at || now,
        };
        table.push(record);
        return { ...record };
      });
      IsolatedTenantDatabaseEngine.saveSnapshot(this.companyId, db);
      const data = this.expectSingle || this.expectMaybeSingle ? inserted[0] || null : inserted;
      return { data, error: null };
    }

    if (this.operation === 'update') {
      const updated: Array<Record<string, any>> = [];
      for (let i = 0; i < table.length; i++) {
        if (matchesFilters(table[i])) {
          table[i] = {
            ...table[i],
            ...this.mutationPayload,
            updated_at: this.mutationPayload?.updated_at || now,
          };
          updated.push({ ...table[i] });
        }
      }
      IsolatedTenantDatabaseEngine.saveSnapshot(this.companyId, db);
      const data = this.expectSingle || this.expectMaybeSingle ? updated[0] || null : updated;
      return { data, error: null };
    }

    if (this.operation === 'upsert') {
      const items = Array.isArray(this.mutationPayload)
        ? this.mutationPayload
        : [this.mutationPayload];
      const conflictColumns = (this.upsertOptions?.onConflict || 'id')
        .split(',')
        .map((c) => c.trim());

      const upserted = items.map((item) => {
        const existingIdx = table.findIndex((row) =>
          conflictColumns.every((col) => row[col] !== undefined && String(row[col]) === String(item[col]))
        );
        if (existingIdx >= 0) {
          table[existingIdx] = {
            ...table[existingIdx],
            ...item,
            updated_at: item.updated_at || now,
          };
          return { ...table[existingIdx] };
        } else {
          const record: Record<string, any> = {
            id: item.id || crypto.randomUUID(),
            ...item,
            created_at: item.created_at || now,
          };
          table.push(record);
          return { ...record };
        }
      });

      IsolatedTenantDatabaseEngine.saveSnapshot(this.companyId, db);
      const data = this.expectSingle || this.expectMaybeSingle ? upserted[0] || null : upserted;
      return { data, error: null };
    }

    if (this.operation === 'delete') {
      const remaining: Array<Record<string, any>> = [];
      const deleted: Array<Record<string, any>> = [];
      for (const row of table) {
        if (matchesFilters(row)) {
          deleted.push(row);
        } else {
          remaining.push(row);
        }
      }
      db.tables[this.tableName] = remaining;
      IsolatedTenantDatabaseEngine.saveSnapshot(this.companyId, db);
      return { data: deleted, error: null };
    }

    return { data: null, error: null };
  }

  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: { data: any; error: any; count?: number }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    try {
      const result = this.executeSynchronously();
      return Promise.resolve(result).then(onfulfilled, onrejected);
    } catch (err) {
      return Promise.reject(err).then(onfulfilled, onrejected);
    }
  }
}

export class IsolatedTenantDatabaseEngine {
  private static memorySnapshots = new Map<string, TenantDatabaseSnapshot>();

  static ensureInitialized(
    company: PlatformCompany,
    adminUser?: { id: string; email: string; fullName: string }
  ): TenantDatabaseSnapshot {
    const cached = this.memorySnapshots.get(company.id);
    if (cached) return cached;

    const dir = getTenantDir(company.id);
    const file = getTenantDbFile(company.id);
    safeEnsureDir(dir);

    try {
      if (fs.existsSync(file)) {
        const loaded = JSON.parse(fs.readFileSync(file, 'utf8')) as TenantDatabaseSnapshot;
        this.memorySnapshots.set(company.id, loaded);
        return loaded;
      }
    } catch {
      // Fall through to seed
    }

    const seed = buildBaselineTenantSeed(company, adminUser);
    this.memorySnapshots.set(company.id, seed);
    safeWriteFile(file, JSON.stringify(seed, null, 2));
    return seed;
  }

  static loadSnapshot(companyId: string): TenantDatabaseSnapshot {
    const cached = this.memorySnapshots.get(companyId);
    if (cached) return cached;

    const file = getTenantDbFile(companyId);
    if (!fs.existsSync(file)) {
      throw new Error(`ISOLATED_TENANT_DB_MISSING: Database file not initialized for company ${companyId}`);
    }
    const loaded = JSON.parse(fs.readFileSync(file, 'utf8')) as TenantDatabaseSnapshot;
    this.memorySnapshots.set(companyId, loaded);
    return loaded;
  }

  static saveSnapshot(companyId: string, snapshot: TenantDatabaseSnapshot): void {
    snapshot.updatedAt = new Date().toISOString();
    this.memorySnapshots.set(companyId, snapshot);
    safeWriteFile(getTenantDbFile(companyId), JSON.stringify(snapshot, null, 2));
  }

  /**
   * Returns a @supabase/supabase-js compatible client bound strictly to this company's isolated database.
   */
  static createClient(companyId: string): any {
    const storageRoot = path.join(getTenantDir(companyId), 'storage');
    return {
      __tenantCompanyId: companyId,
      __connectionMode: 'isolated_tenant_partition',
      from(tableName: string) {
        return new IsolatedQueryBuilder(companyId, tableName);
      },
      async rpc(fnName: string, params: Record<string, any> = {}) {
        const db = IsolatedTenantDatabaseEngine.loadSnapshot(companyId);
        if (!db.tables.document_sequences) db.tables.document_sequences = [];

        const getPrefixMeta = (prefix: string): { table: string; col: string } | null => {
          if (prefix === 'INV' || prefix === 'POS' || prefix === 'QUOT') return { table: 'sales_invoices', col: 'invoice_number' };
          if (prefix === 'PINV' || prefix === 'PO') return { table: 'purchase_invoices', col: 'invoice_number' };
          if (prefix === 'SRET') return { table: 'sales_returns', col: 'return_number' };
          if (prefix === 'PRET') return { table: 'purchase_returns', col: 'return_number' };
          if (prefix === 'RCP') return { table: 'cash_receipts', col: 'receipt_number' };
          if (prefix === 'PAY') return { table: 'cash_payments', col: 'payment_number' };
          if (prefix === 'ADJ') return { table: 'stock_adjustments', col: 'adjustment_number' };
          if (prefix === 'JE') return { table: 'journal_entries', col: 'entry_number' };
          if (prefix === 'CHK') return { table: 'check_records', col: 'check_number' };
          if (prefix === 'MOV') return { table: 'stock_movements', col: 'reference_number' };
          return null;
        };

        if (fnName === 'next_document_number' || fnName === 'resolve_document_number') {
          const orgId = String(params.p_org_id || companyId);
          const prefix = String(params.p_prefix || '').trim();
          const year = Number(params.p_year) || new Date().getFullYear();
          const requested = fnName === 'resolve_document_number' ? String(params.p_requested || '').trim() : '';
          const meta = getPrefixMeta(prefix);
          if (!meta) return { data: null, error: { message: `Unsupported prefix ${prefix}` } };

          const tableRows = db.tables[meta.table] || [];
          const pattern = new RegExp(`^${prefix}-${year}-(\\d+)$`);
          const randomPattern = new RegExp(`^${prefix}-\\d{6}$`);

          let existingMax = 0;
          const existingSet = new Set<string>();
          for (const row of tableRows) {
            if (row?.organization_id && row.organization_id !== orgId) continue;
            const num = String(row?.[meta.col] || '').trim();
            if (!num) continue;
            existingSet.add(num);
            const m = pattern.exec(num);
            if (m) {
              const n = parseInt(m[1], 10);
              if (!Number.isNaN(n) && n > existingMax) existingMax = n;
            }
          }

          let seqRow = db.tables.document_sequences.find(
            (s) => s.organization_id === orgId && s.prefix === prefix && Number(s.fiscal_year) === year
          );
          if (!seqRow) {
            seqRow = {
              id: crypto.randomUUID(),
              organization_id: orgId,
              prefix,
              fiscal_year: year,
              last_number: 0,
              updated_at: new Date().toISOString(),
            };
            db.tables.document_sequences.push(seqRow);
          }

          if (requested && !randomPattern.test(requested)) {
            const reqMatch = pattern.exec(requested);
            if (!reqMatch) {
              const anyYrMatch = new RegExp(`^${prefix}-(\\d{4})-(\\d+)$`).exec(requested);
              if (!anyYrMatch) {
                IsolatedTenantDatabaseEngine.saveSnapshot(companyId, db);
                return { data: requested, error: null };
              }
              const altYear = parseInt(anyYrMatch[1], 10);
              const altSeq = parseInt(anyYrMatch[2], 10);
              let altSeqRow = db.tables.document_sequences.find(
                (s) => s.organization_id === orgId && s.prefix === prefix && Number(s.fiscal_year) === altYear
              );
              if (!altSeqRow) {
                altSeqRow = {
                  id: crypto.randomUUID(),
                  organization_id: orgId,
                  prefix,
                  fiscal_year: altYear,
                  last_number: 0,
                  updated_at: new Date().toISOString(),
                };
                db.tables.document_sequences.push(altSeqRow);
              }
              if (altSeq > Number(altSeqRow.last_number || 0) && !existingSet.has(requested)) {
                altSeqRow.last_number = altSeq;
                altSeqRow.updated_at = new Date().toISOString();
                IsolatedTenantDatabaseEngine.saveSnapshot(companyId, db);
                return { data: requested, error: null };
              }
            } else {
              const reqSeq = parseInt(reqMatch[1], 10);
              if (reqSeq > Number(seqRow.last_number || 0) && !existingSet.has(requested)) {
                seqRow.last_number = reqSeq;
                seqRow.updated_at = new Date().toISOString();
                IsolatedTenantDatabaseEngine.saveSnapshot(companyId, db);
                return { data: requested, error: null };
              }
            }
          }

          let next = Math.max(Number(seqRow.last_number || 0), existingMax) + 1;
          while (existingSet.has(`${prefix}-${year}-${String(next).padStart(4, '0')}`)) {
            next += 1;
          }
          seqRow.last_number = next;
          seqRow.updated_at = new Date().toISOString();
          IsolatedTenantDatabaseEngine.saveSnapshot(companyId, db);
          return { data: `${prefix}-${year}-${String(next).padStart(4, '0')}`, error: null };
        }

        if (fnName === 'release_document_number_on_rollback') {
          const orgId = String(params.p_org_id || companyId);
          const prefix = String(params.p_prefix || '').trim();
          const year = Number(params.p_year) || new Date().getFullYear();
          const docNum = String(params.p_document_number || '').trim();
          const m = new RegExp(`^${prefix}-${year}-(\\d+)$`).exec(docNum);
          if (!m) return { data: false, error: null };
          const seqNum = parseInt(m[1], 10);
          const seqRow = db.tables.document_sequences.find(
            (s) => s.organization_id === orgId && s.prefix === prefix && Number(s.fiscal_year) === year
          );
          if (seqRow && Number(seqRow.last_number) === seqNum && Number(seqRow.last_number) > 0) {
            seqRow.last_number = seqNum - 1;
            seqRow.updated_at = new Date().toISOString();
            IsolatedTenantDatabaseEngine.saveSnapshot(companyId, db);
            return { data: true, error: null };
          }
          return { data: false, error: null };
        }

        return { data: null, error: { message: `RPC function ${fnName} not implemented in isolated engine` } };
      },
      auth: {
        admin: {
          async createUser(params: { email: string; password?: string; user_metadata?: any }) {
            return {
              data: {
                user: {
                  id: crypto.randomUUID(),
                  email: params.email,
                  user_metadata: params.user_metadata || {},
                },
              },
              error: null,
            };
          },
          async updateUserById(uid: string, params: any) {
            return { data: { user: { id: uid, ...params } }, error: null };
          },
          async listUsers() {
            return { data: { users: [] }, error: null };
          },
        },
      },
      storage: {
        from(bucketName: string) {
          const safeBucket = bucketName.replace(/[^a-zA-Z0-9_-]/g, '_');
          const bucketDir = path.join(storageRoot, safeBucket);
          safeEnsureDir(bucketDir);
          return {
            async upload(filePath: string, content: Buffer | string) {
              const normalizedRel = filePath.replace(/\.\./g, '').replace(/^\/+/, '');
              const targetPath = path.join(bucketDir, normalizedRel);
              safeWriteFile(targetPath, content);
              return { data: { path: `${companyId}/${safeBucket}/${normalizedRel}` }, error: null };
            },
            async list(prefix = '') {
              if (!fs.existsSync(bucketDir)) return { data: [], error: null };
              const target = prefix ? path.join(bucketDir, prefix.replace(/\.\./g, '')) : bucketDir;
              if (!fs.existsSync(target)) return { data: [], error: null };
              const entries = fs.readdirSync(target);
              return { data: entries.map((name) => ({ name })), error: null };
            },
          };
        },
      },
    };
  }
}