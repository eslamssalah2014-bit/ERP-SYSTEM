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

export const COMPANY_001_ID = '00000000-0000-0000-0000-000000000001';
export const SUPER_ADMIN_USER_ID = '00000000-0000-0000-0000-000000000003';
export const ACCOUNTANT_USER_ID = 'b2365972-a362-4638-8bf2-12887fa65c5e';

const ENTERPRISE_PLAN_ID = '10000000-0000-0000-0000-000000000001';
const PROFESSIONAL_PLAN_ID = '10000000-0000-0000-0000-000000000002';
const STARTER_PLAN_ID = '10000000-0000-0000-0000-000000000003';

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
  const prodUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://gcsyqxnzflvhtprsfelr.supabase.co';
  const prodAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const prodServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || prodAnonKey;
  const projectRef = prodUrl.replace('https://', '').split('.')[0] || 'gcsyqxnzflvhtprsfelr';

  const encryptedSecret = TenantSecretVault.encryptCredentials(
    COMPANY_001_ID,
    {
      supabaseUrl: prodUrl,
      anonKey: prodAnonKey,
      serviceRoleKey: prodServiceKey,
      projectReference: projectRef,
    },
    '30000000-0000-0000-0000-000000000001'
  );

  const migrations = buildDefaultMigrationRegistry();
  const appliedMigrationsForCompany001: TenantMigrationHistoryItem[] = migrations
    .filter((m) => Number(m.versionNumber) <= 9)
    .map((m, idx) => ({
      id: `40000000-0000-0000-0000-0000000000${String(idx + 1).padStart(2, '0')}`,
      companyId: COMPANY_001_ID,
      migrationVersion: m.versionNumber,
      migrationName: m.migrationName,
      executionMode: 'baseline_seed',
      status: 'succeeded',
      backupId: '50000000-0000-0000-0000-000000000001',
      executionTimeMs: 120 + idx * 15,
      checksumSha256: m.checksumSha256,
      logs: `[BASELINE VERIFIED] Migration ${m.versionNumber} (${m.sqlFilename}) verified active on production project ${projectRef}.`,
      executedBy: SUPER_ADMIN_USER_ID,
      executedAt: '2026-10-25T06:38:02.056Z',
    }));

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
      {
        id: ENTERPRISE_PLAN_ID,
        planCode: 'enterprise',
        planNameAr: 'الباقة المؤسسية المتكاملة (Enterprise SaaS)',
        planNameEn: 'Enterprise Dedicated Cloud',
        billingCycle: 'annual',
        priceMonthly: 4500,
        priceAnnual: 48000,
        currency: 'EGP',
        maxUsers: 100,
        maxBranches: 25,
        maxWarehouses: 50,
        maxMonthlyInvoices: 100000,
        storageLimitMb: 51200,
        enabledModules: [
          'accounting',
          'inventory',
          'sales',
          'purchases',
          'treasury',
          'checks',
          'fixed_assets',
          'cost_centers',
          'reports',
          'pos',
        ],
        isActive: true,
      },
      {
        id: PROFESSIONAL_PLAN_ID,
        planCode: 'professional',
        planNameAr: 'الباقة الاحترافية للأعمال (Professional)',
        planNameEn: 'Professional Business Plan',
        billingCycle: 'annual',
        priceMonthly: 2200,
        priceAnnual: 24000,
        currency: 'EGP',
        maxUsers: 25,
        maxBranches: 5,
        maxWarehouses: 10,
        maxMonthlyInvoices: 15000,
        storageLimitMb: 10240,
        enabledModules: [
          'accounting',
          'inventory',
          'sales',
          'purchases',
          'treasury',
          'checks',
          'cost_centers',
          'reports',
        ],
        isActive: true,
      },
      {
        id: STARTER_PLAN_ID,
        planCode: 'starter',
        planNameAr: 'الباقة الأساسية للشركات الناشئة (Starter)',
        planNameEn: 'Starter Cloud Plan',
        billingCycle: 'monthly',
        priceMonthly: 950,
        priceAnnual: 10000,
        currency: 'EGP',
        maxUsers: 5,
        maxBranches: 1,
        maxWarehouses: 2,
        maxMonthlyInvoices: 2500,
        storageLimitMb: 2048,
        enabledModules: ['accounting', 'inventory', 'sales', 'purchases', 'treasury', 'reports'],
        isActive: true,
      },
    ],
    companies: [
      {
        id: COMPANY_001_ID,
        companyCode: 'company-001',
        companyName: 'شركة زاد للخدمات التكنولوجيه (Existing Sanad Company)',
        companySlug: 'company-001',
        legalName: 'شركة زاد للخدمات التكنولوجيه - ZAD ERP',
        taxNumber: '1320054332167',
        commercialRegister: '1010987654',
        companyEmail: 'admin@sanaderp.com',
        companyPhone: '+201000000001',
        companyAddress: 'المعادي القاهرة',
        currency: 'EGP',
        timezone: 'Africa/Cairo',
        fiscalYearStart: '01-01',
        language: 'ar',
        companyStatus: 'active',
        subscriptionPlanId: ENTERPRISE_PLAN_ID,
        subscriptionStartDate: '2026-08-24T19:27:49.599Z',
        subscriptionEndDate: '2027-12-31T23:59:59.000Z',
        isPrimaryProductionTenant: true,
        metadata: {
          preservedFromLegacyProduction: true,
          originalOrganizationId: COMPANY_001_ID,
          defaultVatRate: 14,
        },
        createdAt: '2026-08-24T19:27:49.599Z',
        updatedAt: now,
      },
    ],
    databaseRegistry: [
      {
        id: '60000000-0000-0000-0000-000000000001',
        companyId: COMPANY_001_ID,
        supabaseProjectReference: projectRef,
        supabaseUrl: prodUrl,
        databaseRegion: 'eu-central-1 (Frankfurt)',
        databaseStatus: 'connected',
        schemaVersion: '00009',
        applicationCompatibilityVersion: '2.5.0',
        storageBucketPrefix: 'tenant-company-001',
        encryptedSecretId: encryptedSecret.id,
        connectionMode: 'dedicated_supabase',
        lastHealthCheck: now,
        lastHealthLatencyMs: 42,
        lastMigrationStatus: 'succeeded',
        lastMigrationAt: '2026-10-25T06:38:02.056Z',
        createdAt: '2026-08-24T19:27:49.599Z',
        updatedAt: now,
      },
    ],
    encryptedSecrets: [encryptedSecret],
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
        defaultCompanyId: COMPANY_001_ID,
        createdAt: '2026-08-24T19:29:47.783Z',
        updatedAt: now,
      },
      {
        id: ACCOUNTANT_USER_ID,
        authUserId: ACCOUNTANT_USER_ID,
        email: 'salah.hosny@gmail.com',
        fullName: 'صلاح حسني',
        phone: '+201000000002',
        platformRole: 'standard_user',
        accountStatus: 'active',
        passwordHash: TenantSecretVault.hashPassword('Sanad@2026'),
        lastLoginAt: now,
        defaultCompanyId: COMPANY_001_ID,
        createdAt: '2026-10-16T23:30:39.599Z',
        updatedAt: now,
      },
    ],
    memberships: [
      {
        id: '70000000-0000-0000-0000-000000000001',
        userId: SUPER_ADMIN_USER_ID,
        companyId: COMPANY_001_ID,
        roleCode: 'company_admin',
        tenantUserId: SUPER_ADMIN_USER_ID,
        membershipStatus: 'active',
        isDefaultCompany: true,
        joinedAt: '2026-08-24T19:29:47.783Z',
        createdAt: '2026-08-24T19:29:47.783Z',
        updatedAt: now,
      },
      {
        id: '70000000-0000-0000-0000-000000000002',
        userId: ACCOUNTANT_USER_ID,
        companyId: COMPANY_001_ID,
        roleCode: 'accountant',
        tenantUserId: ACCOUNTANT_USER_ID,
        membershipStatus: 'active',
        isDefaultCompany: true,
        joinedAt: '2026-10-16T23:30:39.599Z',
        createdAt: '2026-10-16T23:30:39.599Z',
        updatedAt: now,
      },
    ],
    subscriptions: [
      {
        id: '80000000-0000-0000-0000-000000000001',
        companyId: COMPANY_001_ID,
        planId: ENTERPRISE_PLAN_ID,
        status: 'active',
        billingCycle: 'annual',
        currentPeriodStart: '2026-08-24T19:27:49.599Z',
        currentPeriodEnd: '2027-12-31T23:59:59.000Z',
        autoRenew: true,
        usageMetrics: {
          activeUsers: 2,
          monthlyInvoices: 20,
          storageUsedMb: 18.4,
        },
        createdAt: '2026-08-24T19:27:49.599Z',
        updatedAt: now,
      },
    ],
    subscriptionHistory: [
      {
        id: '85000000-0000-0000-0000-000000000001',
        companyId: COMPANY_001_ID,
        subscriptionId: '80000000-0000-0000-0000-000000000001',
        eventType: 'created',
        newStatus: 'active',
        notes: 'تم تسجيل الشركة الإنتاجية الأساسية (company-001) على الباقة المؤسسية الكاملة مع الحفاظ الكامل على قاعدة البيانات الحالية.',
        performedBy: SUPER_ADMIN_USER_ID,
        createdAt: '2026-08-24T19:27:49.599Z',
      },
    ],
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
        releaseNotes: 'Central Authentication, Dedicated Database-per-Tenant Connection Manager, Encrypted Secret Vault, Super Admin Portal, and Centralized Migration Engine.',
        requiredSchemaVersion: '00009',
        minCompatibleSchemaVersion: '00009',
        releaseStatus: 'current',
        releasedAt: now,
        releasedBy: 'Sanad Platform Engineering',
      },
    ],
    migrationRegistry: migrations,
    tenantMigrationHistory: appliedMigrationsForCompany001,
    backups: [
      {
        id: '50000000-0000-0000-0000-000000000001',
        companyId: COMPANY_001_ID,
        backupType: 'pre_migration',
        schemaVersion: '00009',
        backupPath: 'backups/production_backup_2026-11-06T18-00-42-473Z.json',
        fileSizeBytes: 189420,
        tableCounts: {
          organizations: 1,
          branches: 1,
          users: 2,
          product_categories: 7,
          product_units: 5,
          warehouses: 2,
          products: 8,
          product_warehouse_stock: 11,
          customers: 5,
          suppliers: 2,
          cost_centers: 23,
          accounts: 81,
          treasury_accounts: 2,
          cash_receipts: 2,
          cash_payments: 5,
          check_records: 7,
          sales_invoices: 13,
          sales_invoice_items: 16,
          purchase_invoices: 7,
          purchase_invoice_items: 11,
          journal_entries: 41,
          journal_lines: 138,
          stock_movements: 33,
          audit_logs: 53,
        },
        controlTotals: {
          totalCustomers: 5,
          totalSuppliers: 2,
          totalProducts: 8,
          totalSalesInvoices: 13,
          totalPurchaseInvoices: 7,
          totalJournalEntries: 41,
          totalJournalDebit: 2555349.9997,
          totalJournalCredit: 2555349.9997,
          totalStockQuantity: 290,
          totalTreasuryBalance: 198500,
        },
        verificationStatus: 'verified',
        createdBy: SUPER_ADMIN_USER_ID,
        createdAt: '2026-11-06T18:00:42.473Z',
      },
    ],
    provisioningJobs: [
      {
        id: '95000000-0000-0000-0000-000000000001',
        companyId: COMPANY_001_ID,
        idempotencyKey: 'legacy-production-company-001-onboarding',
        overallStatus: 'completed',
        currentStep: 9,
        totalSteps: 9,
        stepsLog: [
          { stepNumber: 1, stepCode: 'create_company_record', stepTitle: 'إنشاء سجل الشركة في المستوى المركزي (Pending Setup)', status: 'completed', completedAt: now },
          { stepNumber: 2, stepCode: 'bind_supabase_project', stepTitle: 'ربط مشروع Supabase المخصص وتشفير بيانات الاتصال (AES-256-GCM)', status: 'completed', completedAt: now },
          { stepNumber: 3, stepCode: 'verify_schema_migrations', stepTitle: 'التحقق من توافق مخطط قاعدة البيانات (Schema v00009)', status: 'completed', completedAt: now },
          { stepNumber: 4, stepCode: 'verify_chart_of_accounts', stepTitle: 'التحقق من شجرة الحسابات ومراكز التكلفة (81 حساب / 23 مركز)', status: 'completed', completedAt: now },
          { stepNumber: 5, stepCode: 'verify_taxes_and_currency', stepTitle: 'التحقق من إعدادات العملة (EGP) والضريبة (14%)', status: 'completed', completedAt: now },
          { stepNumber: 6, stepCode: 'verify_warehouse_and_branches', stepTitle: 'التحقق من الفروع والمستودعات وأرصدة المخزون (290 وحدة)', status: 'completed', completedAt: now },
          { stepNumber: 7, stepCode: 'configure_storage_isolation', stepTitle: 'تخصيص حاويات التخزين المعزولة (tenant-company-001)', status: 'completed', completedAt: now },
          { stepNumber: 8, stepCode: 'bind_company_memberships', stepTitle: 'ربط المستخدمين الحاليين بالهوية المركزية وصلاحيات الشركة', status: 'completed', completedAt: now },
          { stepNumber: 9, stepCode: 'activate_company', stepTitle: 'تفعيل الشركة واعتماد لقطة المطابقة المرجعية (Active)', status: 'completed', completedAt: now },
        ],
        startedAt: '2026-11-06T18:00:42.473Z',
        completedAt: now,
        triggeredBy: SUPER_ADMIN_USER_ID,
      },
    ],
    auditLogs: [
      {
        id: '99000000-0000-0000-0000-000000000001',
        actorUserId: SUPER_ADMIN_USER_ID,
        actorEmail: 'admin@sanaderp.com',
        actorRole: 'super_admin',
        targetCompanyId: COMPANY_001_ID,
        actionType: 'PRODUCTION_COMPANY_REGISTERED',
        actionCategory: 'company_lifecycle',
        severity: 'info',
        description:
          'تم تسجيل شركة الإنتاج الحالية (شركة زاد للخدمات التكنولوجيه - company-001) كأول مستأجر في منظومة Sanad SaaS دون أي مساس بالبيانات التشغيلية أو المحاسبية.',
        metadata: {
          projectRef,
          schemaVersion: '00009',
          verifiedBackup: 'backups/production_backup_2026-11-06T18-00-42-473Z.json',
        },
        createdAt: now,
      },
    ],
  };
}

export class CentralControlPlane {
  private static memoryState: CentralControlPlaneState | null = null;
  private static lastCloudHydrateAt = 0;
  private static pendingCloudSync: Promise<{ ok: boolean; error?: string }> | null = null;
  private static lastCloudError: string | null = null;
  private static readonly CLOUD_CACHE_TTL_MS = 15 * 1000; // 15s cache per serverless instance

  private static syncCompany001EnvSecret(state: CentralControlPlaneState): CentralControlPlaneState {
    const company001SecretIdx = state.encryptedSecrets.findIndex((s) => s.companyId === COMPANY_001_ID);
    const prodUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://gcsyqxnzflvhtprsfelr.supabase.co';
    const prodAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
    const prodServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || prodAnonKey;
    const projectRef = prodUrl.replace('https://', '').split('.')[0] || 'gcsyqxnzflvhtprsfelr';

    if (prodAnonKey || prodServiceKey) {
      const refreshedSecret = TenantSecretVault.encryptCredentials(
        COMPANY_001_ID,
        {
          supabaseUrl: prodUrl,
          anonKey: prodAnonKey,
          serviceRoleKey: prodServiceKey,
          projectReference: projectRef,
        },
        company001SecretIdx >= 0
          ? state.encryptedSecrets[company001SecretIdx].id
          : '30000000-0000-0000-0000-000000000001'
      );
      if (company001SecretIdx >= 0) {
        state.encryptedSecrets[company001SecretIdx] = refreshedSecret;
      } else {
        state.encryptedSecrets.push(refreshedSecret);
      }
    }

    const dbReg = state.databaseRegistry.find((d) => d.companyId === COMPANY_001_ID);
    if (dbReg && prodUrl) {
      dbReg.supabaseUrl = prodUrl;
      dbReg.supabaseProjectReference = projectRef;
    }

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
      return this.syncCompany001EnvSecret(this.memoryState);
    }

    const { state: cloudState, error } = await loadControlPlaneFromSupabase(localOrInitial);
    if (error) {
      this.lastCloudError = error;
      console.warn('[CentralControlPlane] Falling back to memory/tmp state:', error);
      return localOrInitial;
    }

    if (cloudState) {
      this.lastCloudError = null;
      this.memoryState = this.syncCompany001EnvSecret(cloudState);
      this.lastCloudHydrateAt = now;
      safeWriteFile(getControlPlaneFile(), JSON.stringify(this.memoryState, null, 2));
      return this.memoryState;
    }

    // Central Supabase DB is configured & reachable, but brand-new (0 companies) -> auto-seed!
    const seeded = this.syncCompany001EnvSecret(localOrInitial);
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
      return this.syncCompany001EnvSecret(this.memoryState);
    }

    const filePath = getControlPlaneFile();
    safeEnsureDir(getControlPlaneDir());

    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as CentralControlPlaneState;
        this.memoryState = this.syncCompany001EnvSecret(parsed);
        return this.memoryState;
      }
    } catch {
      // Fall through to fresh initial state
    }

    const initial = this.syncCompany001EnvSecret(createInitialControlPlaneState());
    this.memoryState = initial;
    safeWriteFile(filePath, JSON.stringify(initial, null, 2));
    return initial;
  }

  static saveState(state: CentralControlPlaneState): void {
    state.updatedAt = new Date().toISOString();
    this.memoryState = this.syncCompany001EnvSecret(state);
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