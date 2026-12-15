import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

if (typeof window !== 'undefined') {
  throw new Error('SECURITY_VIOLATION: control-plane.ts is strictly server-only.');
}
import {
  ApplicationVersionEntry,
  CentralControlPlaneState,
  CompanyMembership,
  CompanyStatus,
  CompanySubscription,
  DecryptedTenantCredentials,
  MigrationRegistryItem,
  PlatformAuditLog,
  PlatformCompany,
  PlatformRoleCode,
  PlatformUser,
  ProvisioningStepLog,
  SubscriptionPlan,
  TenantBackupRecord,
  TenantDatabaseRegistryEntry,
  TenantMigrationHistoryItem,
  TenantProvisioningJob,
} from './types';
import { TenantSecretVault } from './secret-vault';
import {
  getWritableBaseDir,
  isProjectDirWritable,
  safeEnsureDir,
  safeWriteFile,
} from './storage-paths';
import {
  isCentralSupabaseConfigured,
  loadControlPlaneFromSupabase,
  syncControlPlaneToSupabase,
} from './control-plane-cloud';
import {
  ENTERPRISE_PLAN_ID,
  FREE_PLAN_ID,
  LEGACY_STARTER_PLAN_ID,
  OFFICIAL_SUBSCRIPTION_PLANS,
  PROFESSIONAL_PLAN_ID,
} from './plans-catalog';

// =============================================================================
// SANAD ERP - CENTRAL CONTROL PLANE SERVICE
// Manages:
// 1. Platform Companies & Lifecycle (Active, Suspended, Pending Setup, Archived)
// 2. Tenant Database Registry + AES-256-GCM Encrypted Secret Vault
// 3. Central User Identity & Multi-Company Memberships
// 4. Platform Roles & Permissions (Super Admin, Platform Admin, Support, Billing)
// 5. Subscriptions, Plans, Limits & History
// 6. Central Migration Registry, Checksums & Tenant Migration History
// 7. Tenant Backups & 9-Step Idempotent Provisioning Jobs
//
// Persistence Strategy (100% Vercel & Serverless Safe):
// - Primary Cloud Mode: Dedicated Central Control Plane Supabase project
//   (CENTRAL_SUPABASE_URL + CENTRAL_SUPABASE_SERVICE_ROLE_KEY).
// - Fallback Mode: Writable local directory (dev/VPS) or os.tmpdir() + in-memory
//   cache on read-only serverless filesystems (never throws EROFS).
// =============================================================================

function getControlPlaneDir(): string {
  return path.join(getWritableBaseDir('data'), 'control-plane');
}

function getControlPlaneFile(): string {
  return path.join(getControlPlaneDir(), 'central_registry.json');
}

export const SUPER_ADMIN_USER_ID = '00000000-0000-0000-0000-000000000003';

const STARTER_PLAN_ID = LEGACY_STARTER_PLAN_ID;

function computeFileSha256(filePath: string, fallbackSeed: string): string {
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8');
      return crypto.createHash('sha256').update(content).digest('hex');
    }
  } catch {
    // Fallback if unreadable
  }
  return crypto.createHash('sha256').update(fallbackSeed).digest('hex');
}

function buildDefaultMigrationRegistry(): MigrationRegistryItem[] {
  const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations');
  const definitions = [
    {
      versionNumber: '00001',
      migrationName: 'Sanad ERP Core Schema & Accounting Foundation',
      description: 'Creates core tables: organizations, branches, users, accounts, journal_entries, products, warehouses, customers, suppliers, invoices.',
      sqlFilename: '00001_sanad_erp_schema.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00002',
      migrationName: 'Initial Baseline Reference Configuration',
      description: 'Baseline organization and branch initialization rules.',
      sqlFilename: '00002_clean_reset_data.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00003',
      migrationName: 'Row-Level Security & Persistence Hardening',
      description: 'Configures RLS policies and service role persistence rules across operational tables.',
      sqlFilename: '00003_fix_rls_and_persistence.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00004',
      migrationName: 'Chart of Accounts Hierarchy & Inventory Kardex Enhancements',
      description: 'Enhances Chart of Accounts tree levels and stock movement kardex tracking.',
      sqlFilename: '00004_chart_of_accounts_report6_migration.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00005',
      migrationName: 'Sales & Purchases Discounts and Returns',
      description: 'Adds discount columns and sales/purchase return structures.',
      sqlFilename: '00005_sales_purchases_discounts_and_returns.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00006',
      migrationName: 'Treasury, Cash Vouchers & Banking Checks Lifecycle',
      description: 'Adds check_records statuses, bank endorsement, and treasury linkage.',
      sqlFilename: '00006_treasury_and_banking_report4.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00007',
      migrationName: 'Cost Centers Hierarchy & Account Linking',
      description: 'Adds cost_center_type and cost_center_accounts mapping table.',
      sqlFilename: '00007_add_cost_center_type.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00008',
      migrationName: 'Analytical Accounting & Sub-Account Enhancements',
      description: 'Enhances journal lines, customer/supplier sub-accounts, and analytical dimensions.',
      sqlFilename: '00008_report_9_enhancements.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00009',
      migrationName: 'Fixed Assets & Automated Depreciation Engine',
      description: 'Creates fixed_assets table and depreciation accounting integration.',
      sqlFilename: '00009_fixed_assets_depreciation.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00010',
      migrationName: 'Multi-Tenant Storage Namespace & Schema Version Telemetry',
      description: 'Non-destructive additive migration adding tenant schema telemetry metadata and isolated storage bucket policies.',
      sqlFilename: '00010_tenant_metadata_and_storage_isolation.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00011',
      migrationName: 'Business Rules, Fiscal Sequences & POS Shifts',
      description: 'Adds allow_negative_stock, allow_negative_treasury, default_vat_rate, pos_shifts, and sequential document_sequences.',
      sqlFilename: '00011_business_rules_and_sequences.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00012',
      migrationName: 'Audit Fixes, Voucher Allocations & Stock Adjustments',
      description: 'Adds voucher_allocations table, party opening balances, POS shift invoice link, invoice returned_amount, and stock_adjustments tables.',
      sqlFilename: '00012_audit_fixes_and_allocations.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00013',
      migrationName: 'Atomic PostgreSQL Posting Functions & Backstop Constraints',
      description: 'Adds posting_engine setting, client_request_id idempotency, schema-level balance/leaf/stock guards, and atomic PL/pgSQL posting/delete functions.',
      sqlFilename: '00013_atomic_posting_functions.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00014',
      migrationName: 'Block Invoice Deletion With Linked Vouchers or Returns',
      description: 'Updates delete_sales_invoice and delete_purchase_invoice to block deletion whenever voucher_allocations or returns reference the invoice.',
      sqlFilename: '00014_block_invoice_delete_with_links.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00015',
      migrationName: 'Fix Treasury Ledger Sync for Cash/POS Sales Invoices',
      description: 'Updates _erp_sync_balances so treasury_accounts.balance matches ledger-balances.ts across legacy cash/POS sales_invoice lines and sole non-default treasuries.',
      sqlFilename: '00015_fix_sync_treasury_balances.sql',
      isDestructive: false,
    },
    {
      versionNumber: '00016',
      migrationName: 'Persist sales_invoices.treasury_account_id Column',
      description: 'Adds nullable FK sales_invoices.treasury_account_id, persists it in post_sales_invoice, and updates _erp_sync_balances to use the column instead of notes JSON.',
      sqlFilename: '00016_sales_invoice_treasury_account.sql',
      isDestructive: false,
    },
  ];

  return definitions.map((def, idx) => {
    const fullPath = path.join(migrationsDir, def.sqlFilename);
    return {
      id: `20000000-0000-0000-0000-0000000000${String(idx + 1).padStart(2, '0')}`,
      versionNumber: def.versionNumber,
      migrationName: def.migrationName,
      description: def.description,
      sqlFilename: def.sqlFilename,
      checksumSha256: computeFileSha256(fullPath, `${def.versionNumber}:${def.sqlFilename}`),
      isDestructive: def.isDestructive,
      isBackwardCompatible: true,
      requiresBackup: true,
      createdAt: '2026-08-24T19:27:49.599Z',
    };
  });
}

function createInitialControlPlaneState(): CentralControlPlaneState {
  const now = new Date().toISOString();
  const migrations = buildDefaultMigrationRegistry();

  return {
    schemaVersion: '00001',
    updatedAt: now,
    roles: [
      {
        id: '01000000-0000-0000-0000-000000000001',
        roleCode: 'super_admin',
        roleNameAr: 'مدير المنصة العام (Super Admin)',
        roleNameEn: 'Platform Super Admin',
        isPlatformStaff: true,
        permissions: [
          'platform.companies.manage',
          'platform.provisioning.execute',
          'platform.migrations.execute',
          'platform.subscriptions.manage',
          'platform.users.manage',
          'platform.backups.manage',
          'platform.audit.view',
          'platform.releases.manage',
        ],
      },
      {
        id: '01000000-0000-0000-0000-000000000002',
        roleCode: 'platform_admin',
        roleNameAr: 'مسؤول إدارة المنصة (Platform Admin)',
        roleNameEn: 'Platform Administrator',
        isPlatformStaff: true,
        permissions: [
          'platform.companies.manage',
          'platform.provisioning.execute',
          'platform.subscriptions.manage',
          'platform.users.manage',
          'platform.audit.view',
        ],
      },
      {
        id: '01000000-0000-0000-0000-000000000003',
        roleCode: 'support_admin',
        roleNameAr: 'مسؤول الدعم الفني (Support Admin)',
        roleNameEn: 'Support Administrator',
        isPlatformStaff: true,
        permissions: ['platform.companies.view', 'platform.audit.view', 'platform.backups.view'],
      },
      {
        id: '01000000-0000-0000-0000-000000000004',
        roleCode: 'billing_admin',
        roleNameAr: 'مسؤول الاشتراكات والفوترة (Billing Admin)',
        roleNameEn: 'Billing Administrator',
        isPlatformStaff: true,
        permissions: ['platform.companies.view', 'platform.subscriptions.manage'],
      },
      {
        id: '01000000-0000-0000-0000-000000000005',
        roleCode: 'company_admin',
        roleNameAr: 'مدير شركة (Company Admin)',
        roleNameEn: 'Tenant Company Admin',
        isPlatformStaff: false,
        permissions: ['tenant.erp.full_access'],
      },
      {
        id: '01000000-0000-0000-0000-000000000006',
        roleCode: 'standard_user',
        roleNameAr: 'مستخدم شركة (Standard User)',
        roleNameEn: 'Standard Tenant User',
        isPlatformStaff: false,
        permissions: ['tenant.erp.role_based'],
      },
    ],
    plans: [
      ...OFFICIAL_SUBSCRIPTION_PLANS.map((p) => ({ ...p, enabledModules: [...p.enabledModules] })),
    ],
    companies: [],
    databaseRegistry: [],
    encryptedSecrets: [],
    users: [
      {
        id: SUPER_ADMIN_USER_ID,
        authUserId: SUPER_ADMIN_USER_ID,
        email: 'admin@sanaderp.com',
        fullName: 'م. إسلام صلاح حسني',
        phone: '+201000000001',
        platformRole: 'super_admin',
        accountStatus: 'active',
        passwordHash: TenantSecretVault.hashPassword('Sanad@2026'),
        lastLoginAt: now,
        createdAt: '2026-08-24T19:29:47.783Z',
        updatedAt: now,
      },
    ],
    memberships: [],
    subscriptions: [],
    subscriptionHistory: [],
    applicationVersions: [
      {
        id: '90000000-0000-0000-0000-000000000001',
        versionNumber: '2.4.0',
        releaseTitle: 'Sanad ERP – Report 18 Accounting & Inventory Release',
        releaseNotes: 'Check status lifecycle enhancements, sub-account dishonored check linkage, and warehouse stock reconciliation.',
        requiredSchemaVersion: '00009',
        minCompatibleSchemaVersion: '00008',
        releaseStatus: 'supported',
        releasedAt: '2026-11-06T17:30:00.000Z',
        releasedBy: 'Sanad Release Pipeline',
      },
      {
        id: '90000000-0000-0000-0000-000000000002',
        versionNumber: '2.5.0',
        releaseTitle: 'Sanad ERP – Enterprise Multi-Tenant SaaS Architecture',
        releaseNotes: 'Central Authentication, Schema-per-Tenant Engine, Encrypted Secret Vault, Super Admin Portal, and Automated Migrations.',
        requiredSchemaVersion: '00016',
        minCompatibleSchemaVersion: '00011',
        releaseStatus: 'current',
        releasedAt: now,
        releasedBy: 'Sanad Platform Engineering',
      },
    ],
    migrationRegistry: migrations,
    tenantMigrationHistory: [],
    backups: [],
    provisioningJobs: [],
    auditLogs: [],
  };
}

export class CentralControlPlane {
  private static memoryState: CentralControlPlaneState | null = null;
  private static lastCloudHydrateAt = 0;
  private static pendingCloudSync: Promise<{ ok: boolean; error?: string }> | null = null;
  private static lastCloudError: string | null = null;
  private static readonly CLOUD_CACHE_TTL_MS = 15 * 1000; // 15s cache per serverless instance

  private static syncBuiltInCatalogs(state: CentralControlPlaneState): CentralControlPlaneState {
    // Ensure official 3-tier Mokhalasa plans (Free + Pro + Enterprise) always exist & stay synchronized
    if (!Array.isArray(state.plans)) {
      state.plans = [];
    }
    for (const official of OFFICIAL_SUBSCRIPTION_PLANS) {
      const idx = state.plans.findIndex(
        (p) => p.id === official.id || p.planCode === official.planCode
      );
      const copy = { ...official, enabledModules: [...official.enabledModules] };
      if (idx >= 0) {
        state.plans[idx] = { ...state.plans[idx], ...copy };
      } else {
        state.plans.push(copy);
      }
    }
    // Keep unused starter plan marked inactive so only the 3 official tiers appear in active catalogs
    for (const p of state.plans) {
      if (p.id === STARTER_PLAN_ID || p.planCode === 'starter') {
        p.isActive = false;
      }
    }
    // Sort official active plans in clean order: Free -> Pro -> Enterprise
    const planOrder: Record<string, number> = { free: 1, professional: 2, enterprise: 3 };
    state.plans.sort((a, b) => (planOrder[a.planCode] ?? 99) - (planOrder[b.planCode] ?? 99));

    // Sync built-in migrations into saved state so newly released versions (e.g. 00011) appear automatically
    const defaultMigrations = buildDefaultMigrationRegistry();
    if (!Array.isArray(state.migrationRegistry)) {
      state.migrationRegistry = [];
    }
    for (const dm of defaultMigrations) {
      const existingIdx = state.migrationRegistry.findIndex((m) => m.versionNumber === dm.versionNumber);
      if (existingIdx >= 0) {
        state.migrationRegistry[existingIdx] = { ...state.migrationRegistry[existingIdx], ...dm };
      } else {
        state.migrationRegistry.push(dm);
      }
    }
    state.migrationRegistry.sort((a, b) => a.versionNumber.localeCompare(b.versionNumber));

    return state;
  }

  /**
   * Reports the active persistence mode for /api/health and /super-admin diagnostics.
   */
  static getStorageDiagnostics(): {
    mode: 'central_supabase' | 'local_file' | 'ephemeral_tmp_fallback';
    centralSupabaseConfigured: boolean;
    writableFilesystem: boolean;
    lastCloudError: string | null;
  } {
    const cloudConfigured = isCentralSupabaseConfigured();
    const localWritable = isProjectDirWritable();
    return {
      mode: cloudConfigured
        ? 'central_supabase'
        : localWritable
          ? 'local_file'
          : 'ephemeral_tmp_fallback',
      centralSupabaseConfigured: cloudConfigured,
      writableFilesystem: localWritable,
      lastCloudError: this.lastCloudError,
    };
  }

  /**
   * Hydrates Central Control Plane state from the dedicated Central Supabase Project
   * (`CENTRAL_SUPABASE_URL` + `CENTRAL_SUPABASE_SERVICE_ROLE_KEY`) if configured.
   * Safe to call at the beginning of every serverless API request.
   */
  static async ensureReady(forceRefresh = false): Promise<CentralControlPlaneState> {
    const localOrInitial = this.getState();

    if (!isCentralSupabaseConfigured()) {
      return localOrInitial;
    }

    const now = Date.now();
    if (!forceRefresh && this.memoryState && now - this.lastCloudHydrateAt < this.CLOUD_CACHE_TTL_MS) {
      return this.syncBuiltInCatalogs(this.memoryState);
    }

    const { state: cloudState, error } = await loadControlPlaneFromSupabase(localOrInitial);
    if (error) {
      this.lastCloudError = error;
      console.warn('[CentralControlPlane] Falling back to memory/tmp state:', error);
      return localOrInitial;
    }

    if (cloudState) {
      this.lastCloudError = null;
      this.memoryState = this.syncBuiltInCatalogs(cloudState);
      this.lastCloudHydrateAt = now;
      safeWriteFile(getControlPlaneFile(), JSON.stringify(this.memoryState, null, 2));
      return this.memoryState;
    }

    // Central Supabase DB is configured & reachable, but brand-new (0 companies) -> auto-seed!
    const seeded = this.syncBuiltInCatalogs(localOrInitial);
    const syncRes = await syncControlPlaneToSupabase(seeded);
    if (syncRes.ok) {
      this.lastCloudError = null;
      this.memoryState = seeded;
      this.lastCloudHydrateAt = now;
    } else {
      this.lastCloudError = syncRes.error || 'Initial seed sync failed';
    }
    return seeded;
  }

  /**
   * Awaits any in-flight Central Supabase persistence write before returning from a serverless API route.
   */
  static async flushToCloud(): Promise<{ ok: boolean; error?: string }> {
    if (!isCentralSupabaseConfigured()) {
      return { ok: true };
    }
    if (this.pendingCloudSync) {
      const res = await this.pendingCloudSync;
      this.pendingCloudSync = null;
      return res;
    }
    if (this.memoryState) {
      const res = await syncControlPlaneToSupabase(this.memoryState);
      if (!res.ok) this.lastCloudError = res.error || 'Cloud sync failed';
      else this.lastCloudError = null;
      return res;
    }
    return { ok: true };
  }

  /**
   * Loads the Central Control Plane state synchronously from in-memory cache or writable file,
   * never throwing EROFS on read-only serverless filesystems.
   */
  static getState(): CentralControlPlaneState {
    if (this.memoryState) {
      return this.syncBuiltInCatalogs(this.memoryState);
    }

    const filePath = getControlPlaneFile();
    safeEnsureDir(getControlPlaneDir());

    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as CentralControlPlaneState;
        this.memoryState = this.syncBuiltInCatalogs(parsed);
        return this.memoryState;
      }
    } catch {
      // Fall through to fresh initial state
    }

    const initial = this.syncBuiltInCatalogs(createInitialControlPlaneState());
    this.memoryState = initial;
    safeWriteFile(filePath, JSON.stringify(initial, null, 2));
    return initial;
  }

  static saveState(state: CentralControlPlaneState): void {
    state.updatedAt = new Date().toISOString();
    this.memoryState = this.syncBuiltInCatalogs(state);
    this.lastCloudHydrateAt = Date.now();
    safeWriteFile(getControlPlaneFile(), JSON.stringify(this.memoryState, null, 2));

    if (isCentralSupabaseConfigured()) {
      this.pendingCloudSync = syncControlPlaneToSupabase(this.memoryState).then((res) => {
        if (!res.ok) this.lastCloudError = res.error || 'Cloud sync failed';
        else this.lastCloudError = null;
        return res;
      });
    }
  }

  static appendAuditLog(entry: Omit<PlatformAuditLog, 'id' | 'createdAt'>): PlatformAuditLog {
    const state = this.getState();
    const log: PlatformAuditLog = {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    state.auditLogs.unshift(log);
    this.saveState(state);
    return log;
  }

  static getCompanyById(companyId: string): PlatformCompany | null {
    const state = this.getState();
    return state.companies.find((c) => c.id === companyId || c.companyCode === companyId || c.companySlug === companyId) || null;
  }

  static getDatabaseRegistryForCompany(companyId: string): TenantDatabaseRegistryEntry | null {
    const state = this.getState();
    return state.databaseRegistry.find((d) => d.companyId === companyId) || null;
  }

  static getDecryptedCredentialsForCompany(companyId: string): DecryptedTenantCredentials {
    const state = this.getState();
    const secretRecord = state.encryptedSecrets.find((s) => s.companyId === companyId);
    if (!secretRecord) {
      throw new Error(`TENANT_SECRET_NOT_FOUND: No encrypted credentials registered for company ${companyId}`);
    }
    return TenantSecretVault.decryptCredentials(companyId, secretRecord);
  }

  static getUserByEmail(email: string): PlatformUser | null {
    const normalized = email.trim().toLowerCase();
    const state = this.getState();
    return state.users.find((u) => u.email.trim().toLowerCase() === normalized) || null;
  }

  static getUserById(userId: string): PlatformUser | null {
    const state = this.getState();
    return state.users.find((u) => u.id === userId) || null;
  }

  static getUserMemberships(userId: string): Array<{
    membership: CompanyMembership;
    company: PlatformCompany;
    database: TenantDatabaseRegistryEntry | undefined;
    subscription: CompanySubscription | undefined;
    plan: SubscriptionPlan | undefined;
  }> {
    const state = this.getState();
    return state.memberships
      .filter((m) => m.userId === userId)
      .map((membership) => {
        const company = state.companies.find((c) => c.id === membership.companyId)!;
        const database = state.databaseRegistry.find((d) => d.companyId === membership.companyId);
        const subscription = state.subscriptions.find((s) => s.companyId === membership.companyId);
        const plan = subscription ? state.plans.find((p) => p.id === subscription.planId) : undefined;
        return { membership, company, database, subscription, plan };
      })
      .filter((item) => Boolean(item.company));
  }

  /**
   * Updates company lifecycle status (active | suspended | pending_setup | archived).
   * Reversible suspension without deleting any company data!
   */
  static updateCompanyStatus(params: {
    companyId: string;
    newStatus: CompanyStatus;
    reason?: string;
    actorUserId?: string;
    actorEmail: string;
    actorRole: string;
  }): PlatformCompany {
    const state = this.getState();
    const company = state.companies.find((c) => c.id === params.companyId);
    if (!company) {
      throw new Error('الشركة غير موجودة في السجل المركزي');
    }

    const previousStatus = company.companyStatus;
    company.companyStatus = params.newStatus;
    company.suspensionReason = params.newStatus === 'suspended' ? (params.reason || 'إيقاف إداري مؤقت') : undefined;
    company.updatedAt = new Date().toISOString();

    const sub = state.subscriptions.find((s) => s.companyId === params.companyId);
    if (sub) {
      const prevSubStatus = sub.status;
      if (params.newStatus === 'suspended') sub.status = 'suspended';
      if (params.newStatus === 'active') sub.status = 'active';
      sub.updatedAt = new Date().toISOString();

      state.subscriptionHistory.unshift({
        id: crypto.randomUUID(),
        companyId: company.id,
        subscriptionId: sub.id,
        eventType: params.newStatus === 'suspended' ? 'suspended' : 'reactivated',
        previousStatus: prevSubStatus,
        newStatus: sub.status,
        notes: params.reason || `تحديث حالة الشركة من ${previousStatus} إلى ${params.newStatus}`,
        performedBy: params.actorUserId,
        createdAt: new Date().toISOString(),
      });
    }

    state.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      targetCompanyId: company.id,
      actionType: `COMPANY_STATUS_CHANGED_TO_${params.newStatus.toUpperCase()}`,
      actionCategory: 'company_lifecycle',
      severity: params.newStatus === 'suspended' ? 'warning' : 'info',
      description: `تم تغيير حالة الشركة (${company.companyName}) من [${previousStatus}] إلى [${params.newStatus}]. ${params.reason ? `السبب: ${params.reason}` : ''}`,
      metadata: { previousStatus, newStatus: params.newStatus, reason: params.reason },
      createdAt: new Date().toISOString(),
    });

    this.saveState(state);
    return company;
  }

  /**
   * Assigns or updates a user's membership in a company.
   */
  static upsertCompanyMembership(params: {
    email: string;
    fullName: string;
    password?: string;
    platformRole?: PlatformRoleCode;
    companyId: string;
    roleCode: CompanyMembership['roleCode'];
    membershipStatus: CompanyMembership['membershipStatus'];
    actorEmail: string;
    actorRole: string;
  }): { user: PlatformUser; membership: CompanyMembership } {
    const state = this.getState();
    const company = state.companies.find((c) => c.id === params.companyId);
    if (!company) {
      throw new Error('الشركة المطلوبة غير موجودة');
    }

    const now = new Date().toISOString();
    let user = state.users.find((u) => u.email.toLowerCase() === params.email.trim().toLowerCase());
    if (!user) {
      user = {
        id: crypto.randomUUID(),
        email: params.email.trim().toLowerCase(),
        fullName: params.fullName.trim(),
        platformRole: params.platformRole || 'standard_user',
        accountStatus: 'active',
        passwordHash: TenantSecretVault.hashPassword(params.password || 'Sanad@2026'),
        defaultCompanyId: company.id,
        createdAt: now,
        updatedAt: now,
      };
      state.users.push(user);
    } else {
      if (params.fullName) user.fullName = params.fullName.trim();
      if (params.platformRole) user.platformRole = params.platformRole;
      if (params.password) user.passwordHash = TenantSecretVault.hashPassword(params.password);
      user.updatedAt = now;
    }

    let membership = state.memberships.find(
      (m) => m.userId === user!.id && m.companyId === company.id
    );
    if (!membership) {
      membership = {
        id: crypto.randomUUID(),
        userId: user.id,
        companyId: company.id,
        roleCode: params.roleCode,
        tenantUserId: user.id,
        membershipStatus: params.membershipStatus,
        isDefaultCompany: state.memberships.filter((m) => m.userId === user!.id).length === 0,
        joinedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      state.memberships.push(membership);
    } else {
      membership.roleCode = params.roleCode;
      membership.membershipStatus = params.membershipStatus;
      membership.updatedAt = now;
    }

    state.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      targetCompanyId: company.id,
      actionType: 'COMPANY_MEMBERSHIP_UPDATED',
      actionCategory: 'membership',
      severity: 'info',
      description: `تم تحديث عضوية المستخدم (${user.email}) في شركة (${company.companyName}) بدور [${params.roleCode}] وحالة [${params.membershipStatus}].`,
      metadata: { userId: user.id, companyId: company.id, roleCode: params.roleCode, status: params.membershipStatus },
      createdAt: now,
    });

    this.saveState(state);
    return { user, membership };
  }
}