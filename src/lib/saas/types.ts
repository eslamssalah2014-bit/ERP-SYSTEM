// =============================================================================
// SANAD ERP - ENTERPRISE SAAS MULTI-TENANT TYPE DEFINITIONS
// Architecture: Central Control Plane + Dedicated Database per Tenant
// =============================================================================

export type CompanyStatus = 'active' | 'suspended' | 'pending_setup' | 'archived';

export type TenantDatabaseStatus =
  | 'provisioning'
  | 'connected'
  | 'degraded'
  | 'migrating'
  | 'maintenance'
  | 'disconnected'
  | 'error';

export type MigrationStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'rolled_back';

export type PlatformRoleCode =
  | 'super_admin'
  | 'platform_admin'
  | 'support_admin'
  | 'billing_admin'
  | 'company_admin'
  | 'standard_user';

export type MembershipStatus = 'invited' | 'active' | 'suspended' | 'revoked';

export type SubscriptionStatus = 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled' | 'expired';

export interface PlatformCompany {
  id: string;
  companyCode: string; // e.g. 'company-001'
  companyName: string;
  companySlug: string;
  legalName: string;
  taxNumber: string;
  commercialRegister: string;
  companyEmail: string;
  companyPhone: string;
  companyAddress: string;
  companyLogo?: string;
  currency: string;
  timezone: string;
  fiscalYearStart: string;
  language: string;
  companyStatus: CompanyStatus;
  suspensionReason?: string;
  subscriptionPlanId: string;
  subscriptionStartDate: string;
  subscriptionEndDate: string;
  isPrimaryProductionTenant: boolean;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface TenantEncryptedSecretRecord {
  id: string;
  companyId: string;
  encryptionAlgorithm: 'aes-256-gcm';
  keyVersion: number;
  encryptedPayload: string;
  iv: string;
  authTag: string;
  rotatedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface DecryptedTenantCredentials {
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  projectReference: string;
  schemaName?: string;
}

export interface TenantDatabaseRegistryEntry {
  id: string;
  companyId: string;
  supabaseProjectReference: string;
  supabaseUrl: string;
  databaseRegion: string;
  databaseStatus: TenantDatabaseStatus;
  schemaVersion: string;
  schemaName?: string;
  applicationCompatibilityVersion: string;
  storageBucketPrefix: string;
  encryptedSecretId: string;
  connectionMode: 'dedicated_supabase' | 'schema_per_tenant' | 'isolated_tenant_partition';
  lastHealthCheck: string;
  lastHealthLatencyMs: number;
  lastMigrationStatus: MigrationStatus;
  lastMigrationAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformUser {
  id: string;
  authUserId?: string;
  email: string;
  fullName: string;
  phone?: string;
  avatarUrl?: string;
  platformRole: PlatformRoleCode;
  accountStatus: 'active' | 'suspended' | 'pending_verification' | 'disabled';
  passwordHash: string;
  lastLoginAt?: string;
  defaultCompanyId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyMembership {
  id: string;
  userId: string;
  companyId: string;
  roleCode: 'company_admin' | 'accountant' | 'sales_manager' | 'inventory_manager' | 'cashier' | 'viewer';
  tenantUserId?: string;
  membershipStatus: MembershipStatus;
  isDefaultCompany: boolean;
  customPermissions?: Record<string, boolean>;
  invitedBy?: string;
  joinedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionPlan {
  id: string;
  planCode: string;
  planNameAr: string;
  planNameEn: string;
  billingCycle: 'monthly' | 'annual' | 'custom';
  priceMonthly: number;
  priceAnnual: number;
  currency: string;
  maxUsers: number;
  maxBranches: number;
  maxWarehouses: number;
  maxMonthlyInvoices: number;
  storageLimitMb: number;
  enabledModules: string[];
  isActive: boolean;
}

export interface CompanySubscription {
  id: string;
  companyId: string;
  planId: string;
  status: SubscriptionStatus;
  billingCycle: 'monthly' | 'annual' | 'custom';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  autoRenew: boolean;
  usageMetrics: {
    activeUsers: number;
    monthlyInvoices: number;
    storageUsedMb: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionHistoryEntry {
  id: string;
  companyId: string;
  subscriptionId?: string;
  eventType: 'created' | 'renewed' | 'upgraded' | 'suspended' | 'reactivated' | 'expired';
  previousStatus?: string;
  newStatus: string;
  notes: string;
  performedBy?: string;
  createdAt: string;
}

export interface ApplicationVersionEntry {
  id: string;
  versionNumber: string;
  releaseTitle: string;
  releaseNotes: string;
  requiredSchemaVersion: string;
  minCompatibleSchemaVersion: string;
  releaseStatus: 'draft' | 'current' | 'supported' | 'deprecated';
  releasedAt: string;
  releasedBy: string;
}

export interface MigrationRegistryItem {
  id: string;
  versionNumber: string;
  migrationName: string;
  description: string;
  sqlFilename: string;
  checksumSha256: string;
  isDestructive: boolean;
  isBackwardCompatible: boolean;
  requiresBackup: boolean;
  createdAt: string;
}

export interface TenantMigrationHistoryItem {
  id: string;
  companyId: string;
  migrationVersion: string;
  migrationName: string;
  executionMode: 'dry_run' | 'production' | 'baseline_seed';
  status: MigrationStatus;
  backupId?: string;
  executionTimeMs: number;
  checksumSha256: string;
  logs: string;
  errorMessage?: string;
  executedBy?: string;
  executedAt: string;
}

export interface TenantBackupRecord {
  id: string;
  companyId: string;
  backupType: 'pre_migration' | 'scheduled' | 'manual' | 'pre_provisioning_baseline';
  schemaVersion: string;
  backupPath: string;
  fileSizeBytes: number;
  tableCounts: Record<string, number>;
  controlTotals: {
    totalCustomers: number;
    totalSuppliers: number;
    totalProducts: number;
    totalSalesInvoices: number;
    totalPurchaseInvoices: number;
    totalJournalEntries: number;
    totalJournalDebit: number;
    totalJournalCredit: number;
    totalStockQuantity: number;
    totalTreasuryBalance: number;
  };
  verificationStatus: 'pending' | 'verified' | 'failed';
  createdBy?: string;
  createdAt: string;
}

export interface ProvisioningStepLog {
  stepNumber: number;
  stepCode: string;
  stepTitle: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  startedAt?: string;
  completedAt?: string;
  details?: string;
}

export interface TenantProvisioningJob {
  id: string;
  companyId: string;
  idempotencyKey: string;
  overallStatus: 'running' | 'completed' | 'failed' | 'retrying';
  currentStep: number;
  totalSteps: number;
  stepsLog: ProvisioningStepLog[];
  startedAt: string;
  completedAt?: string;
  triggeredBy?: string;
}

export interface PlatformAuditLog {
  id: string;
  actorUserId?: string;
  actorEmail: string;
  actorRole: string;
  targetCompanyId?: string;
  actionType: string;
  actionCategory:
    | 'auth'
    | 'company_lifecycle'
    | 'provisioning'
    | 'migration'
    | 'membership'
    | 'subscription'
    | 'backup'
    | 'security';
  severity: 'info' | 'warning' | 'critical';
  description: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: string;
}

export interface CentralControlPlaneState {
  schemaVersion: string;
  updatedAt: string;
  roles: Array<{
    id: string;
    roleCode: PlatformRoleCode;
    roleNameAr: string;
    roleNameEn: string;
    isPlatformStaff: boolean;
    permissions: string[];
  }>;
  plans: SubscriptionPlan[];
  companies: PlatformCompany[];
  databaseRegistry: TenantDatabaseRegistryEntry[];
  encryptedSecrets: TenantEncryptedSecretRecord[];
  users: PlatformUser[];
  memberships: CompanyMembership[];
  subscriptions: CompanySubscription[];
  subscriptionHistory: SubscriptionHistoryEntry[];
  applicationVersions: ApplicationVersionEntry[];
  migrationRegistry: MigrationRegistryItem[];
  tenantMigrationHistory: TenantMigrationHistoryItem[];
  backups: TenantBackupRecord[];
  provisioningJobs: TenantProvisioningJob[];
  auditLogs: PlatformAuditLog[];
}

export interface ResolvedTenantSessionContext {
  authenticated: boolean;
  user: {
    id: string;
    email: string;
    fullName: string;
    platformRole: PlatformRoleCode;
  };
  company: PlatformCompany;
  membership: CompanyMembership;
  databaseRegistry: TenantDatabaseRegistryEntry;
  subscription: CompanySubscription;
  plan: SubscriptionPlan;
}

