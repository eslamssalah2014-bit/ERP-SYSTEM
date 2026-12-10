import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { CentralControlPlaneState } from './types';

if (typeof window !== 'undefined') {
  throw new Error('SECURITY_VIOLATION: control-plane-cloud.ts is strictly server-only.');
}

// =============================================================================
// SANAD ERP - CENTRAL CONTROL PLANE SUPABASE ADAPTER
// Connects directly to the dedicated Central Control Plane Supabase Project:
//   CENTRAL_SUPABASE_URL
//   CENTRAL_SUPABASE_SERVICE_ROLE_KEY
// Maps all 15 tables defined in:
//   supabase/control-plane/00001_central_control_plane_schema.sql
// =============================================================================

let cachedCentralClient: SupabaseClient | null = null;
let cachedCentralUrl = '';

export function isCentralSupabaseConfigured(): boolean {
  return Boolean(
    process.env.CENTRAL_SUPABASE_URL &&
      process.env.CENTRAL_SUPABASE_URL.trim().startsWith('http') &&
      process.env.CENTRAL_SUPABASE_SERVICE_ROLE_KEY &&
      process.env.CENTRAL_SUPABASE_SERVICE_ROLE_KEY.trim().length > 10
  );
}

export function getCentralSupabaseClient(): SupabaseClient | null {
  if (!isCentralSupabaseConfigured()) return null;
  const url = process.env.CENTRAL_SUPABASE_URL!.trim();
  const key = process.env.CENTRAL_SUPABASE_SERVICE_ROLE_KEY!.trim();

  if (cachedCentralClient && cachedCentralUrl === url) {
    return cachedCentralClient;
  }

  cachedCentralUrl = url;
  cachedCentralClient = createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  return cachedCentralClient;
}

/**
 * Loads the complete CentralControlPlaneState from the dedicated Central Supabase database.
 * Returns `null` if the central database has not been seeded yet (0 rows in platform_companies).
 */
export async function loadControlPlaneFromSupabase(
  fallbackState: CentralControlPlaneState
): Promise<{ state: CentralControlPlaneState | null; error?: string }> {
  const client = getCentralSupabaseClient();
  if (!client) return { state: null };

  try {
    const [
      rolesRes,
      plansRes,
      companiesRes,
      secretsRes,
      registryRes,
      usersRes,
      membershipsRes,
      subscriptionsRes,
      subHistoryRes,
      appVersionsRes,
      migRegistryRes,
      tenantMigRes,
      backupsRes,
      provJobsRes,
      auditLogsRes,
    ] = await Promise.all([
      client.from('platform_roles').select('*'),
      client.from('subscription_plans').select('*'),
      client.from('platform_companies').select('*').order('created_at', { ascending: true }),
      client.from('tenant_encrypted_secrets').select('*'),
      client.from('tenant_database_registry').select('*'),
      client.from('platform_users').select('*').order('created_at', { ascending: true }),
      client.from('company_memberships').select('*').order('created_at', { ascending: true }),
      client.from('subscriptions').select('*'),
      client.from('subscription_history').select('*').order('created_at', { ascending: false }).limit(200),
      client.from('application_versions').select('*').order('released_at', { ascending: true }),
      client.from('migration_registry').select('*').order('version_number', { ascending: true }),
      client.from('tenant_migration_history').select('*').order('executed_at', { ascending: false }).limit(300),
      client.from('tenant_backups').select('*').order('created_at', { ascending: false }).limit(100),
      client.from('tenant_provisioning_jobs').select('*').order('started_at', { ascending: false }).limit(100),
      client.from('platform_audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
    ]);

    if (companiesRes.error) {
      return {
        state: null,
        error: `Central Supabase query failed (${companiesRes.error.message}). Ensure 00001_central_control_plane_schema.sql has been executed.`,
      };
    }

    // Brand-new empty central DB (no users and no companies yet) -> needs initial seed
    if ((!usersRes.data || usersRes.data.length === 0) && (!companiesRes.data || companiesRes.data.length === 0)) {
      return { state: null };
    }

    const mapped: CentralControlPlaneState = {
      schemaVersion: '00001',
      updatedAt: new Date().toISOString(),
      roles:
        rolesRes.data && rolesRes.data.length > 0
          ? rolesRes.data.map((r: any) => ({
              id: r.id,
              roleCode: r.role_code,
              roleNameAr: r.role_name_ar,
              roleNameEn: r.role_name_en,
              isPlatformStaff: Boolean(r.is_platform_staff),
              permissions: Array.isArray(r.permissions) ? r.permissions : [],
            }))
          : fallbackState.roles,
      plans:
        plansRes.data && plansRes.data.length > 0
          ? plansRes.data.map((p: any) => ({
              id: p.id,
              planCode: p.plan_code,
              planNameAr: p.plan_name_ar,
              planNameEn: p.plan_name_en,
              billingCycle: p.billing_cycle || 'annual',
              priceMonthly: Number(p.price_monthly) || 0,
              priceAnnual: Number(p.price_annual) || 0,
              currency: p.currency || 'EGP',
              maxUsers: Number(p.max_users) || 25,
              maxBranches: Number(p.max_branches) || 5,
              maxWarehouses: Number(p.max_warehouses) || 10,
              maxMonthlyInvoices: Number(p.max_monthly_invoices) || 10000,
              storageLimitMb: Number(p.storage_limit_mb) || 10240,
              enabledModules: Array.isArray(p.enabled_modules) ? p.enabled_modules : [],
              isActive: p.is_active !== false,
            }))
          : fallbackState.plans,
      companies: companiesRes.data.map((c: any) => ({
        id: c.id,
        companyCode: c.company_code,
        companyName: c.company_name,
        companySlug: c.company_slug,
        legalName: c.legal_name || c.company_name,
        taxNumber: c.tax_number || '',
        commercialRegister: c.commercial_register || '',
        companyEmail: c.company_email || '',
        companyPhone: c.company_phone || '',
        companyAddress: c.company_address || '',
        companyLogo: c.company_logo || undefined,
        currency: c.currency || 'EGP',
        timezone: c.timezone || 'Africa/Cairo',
        fiscalYearStart: c.fiscal_year_start || '01-01',
        language: c.language || 'ar',
        companyStatus: c.company_status || 'active',
        suspensionReason: c.suspension_reason || undefined,
        subscriptionPlanId: c.subscription_plan_id || fallbackState.plans[0].id,
        subscriptionStartDate: c.subscription_start_date || c.created_at,
        subscriptionEndDate: c.subscription_end_date || c.created_at,
        isPrimaryProductionTenant: Boolean(c.is_primary_production_tenant),
        metadata: c.metadata || {},
        createdAt: c.created_at,
        updatedAt: c.updated_at || c.created_at,
      })),
      encryptedSecrets: (secretsRes.data || []).map((s: any) => ({
        id: s.id,
        companyId: s.company_id,
        encryptionAlgorithm: 'aes-256-gcm' as const,
        keyVersion: Number(s.key_version) || 1,
        encryptedPayload: s.encrypted_payload,
        iv: s.iv,
        authTag: s.auth_tag,
        rotatedAt: s.rotated_at || s.created_at,
        createdAt: s.created_at,
        updatedAt: s.updated_at || s.created_at,
      })),
      databaseRegistry: (registryRes.data || []).map((d: any) => ({
        id: d.id,
        companyId: d.company_id,
        supabaseProjectReference: d.supabase_project_reference,
        supabaseUrl: d.supabase_url,
        databaseRegion: d.database_region || 'eu-central-1',
        databaseStatus: d.database_status || 'connected',
        schemaVersion: d.schema_version || '00009',
        schemaName: d.schema_name || 'public',
        applicationCompatibilityVersion: d.application_compatibility_version || '2.5.0',
        storageBucketPrefix: d.storage_bucket_prefix || `tenant-${d.company_id}`,
        encryptedSecretId: d.encrypted_secret_id || '',
        connectionMode: d.connection_mode || 'dedicated_supabase',
        lastHealthCheck: d.last_health_check || d.created_at,
        lastHealthLatencyMs: Number(d.last_health_latency_ms) || 0,
        lastMigrationStatus: d.last_migration_status || 'succeeded',
        lastMigrationAt: d.last_migration_at || d.created_at,
        createdAt: d.created_at,
        updatedAt: d.updated_at || d.created_at,
      })),
      users: (usersRes.data || []).map((u: any) => ({
        id: u.id,
        authUserId: u.auth_user_id || undefined,
        email: u.email,
        fullName: u.full_name,
        phone: u.phone || undefined,
        avatarUrl: u.avatar_url || undefined,
        platformRole: u.platform_role || 'standard_user',
        accountStatus: u.account_status || 'active',
        passwordHash: u.password_hash || '',
        lastLoginAt: u.last_login_at || undefined,
        defaultCompanyId: u.default_company_id || undefined,
        createdAt: u.created_at,
        updatedAt: u.updated_at || u.created_at,
      })),
      memberships: (membershipsRes.data || []).map((m: any) => ({
        id: m.id,
        userId: m.user_id,
        companyId: m.company_id,
        roleCode: m.role_code || 'company_admin',
        tenantUserId: m.tenant_user_id || undefined,
        membershipStatus: m.membership_status || 'active',
        isDefaultCompany: Boolean(m.is_default_company),
        customPermissions: m.custom_permissions || undefined,
        invitedBy: m.invited_by || undefined,
        joinedAt: m.joined_at || m.created_at,
        createdAt: m.created_at,
        updatedAt: m.updated_at || m.created_at,
      })),
      subscriptions: (subscriptionsRes.data || []).map((s: any) => ({
        id: s.id,
        companyId: s.company_id,
        planId: s.plan_id,
        status: s.status || 'active',
        billingCycle: s.billing_cycle || 'annual',
        currentPeriodStart: s.current_period_start,
        currentPeriodEnd: s.current_period_end,
        autoRenew: s.auto_renew !== false,
        usageMetrics: s.usage_metrics || { activeUsers: 1, monthlyInvoices: 0, storageUsedMb: 0 },
        createdAt: s.created_at,
        updatedAt: s.updated_at || s.created_at,
      })),
      subscriptionHistory: (subHistoryRes.data || []).map((h: any) => ({
        id: h.id,
        companyId: h.company_id,
        subscriptionId: h.subscription_id || undefined,
        eventType: h.event_type,
        previousStatus: h.previous_status || undefined,
        newStatus: h.new_status || '',
        notes: h.notes || '',
        performedBy: h.performed_by || undefined,
        createdAt: h.created_at,
      })),
      applicationVersions:
        appVersionsRes.data && appVersionsRes.data.length > 0
          ? appVersionsRes.data.map((v: any) => ({
              id: v.id,
              versionNumber: v.version_number,
              releaseTitle: v.release_title,
              releaseNotes: v.release_notes || '',
              requiredSchemaVersion: v.required_schema_version,
              minCompatibleSchemaVersion: v.min_compatible_schema_version,
              releaseStatus: v.release_status || 'supported',
              releasedAt: v.released_at,
              releasedBy: v.released_by || 'Sanad Platform',
            }))
          : fallbackState.applicationVersions,
      migrationRegistry:
        migRegistryRes.data && migRegistryRes.data.length > 0
          ? migRegistryRes.data.map((m: any) => ({
              id: m.id,
              versionNumber: m.version_number,
              migrationName: m.migration_name,
              description: m.description || '',
              sqlFilename: m.sql_filename,
              checksumSha256: m.checksum_sha256,
              isDestructive: Boolean(m.is_destructive),
              isBackwardCompatible: m.is_backward_compatible !== false,
              requiresBackup: m.requires_backup !== false,
              createdAt: m.created_at,
            }))
          : fallbackState.migrationRegistry,
      tenantMigrationHistory: (tenantMigRes.data || []).map((h: any) => ({
        id: h.id,
        companyId: h.company_id,
        migrationVersion: h.migration_version,
        migrationName: h.migration_name,
        executionMode: h.execution_mode || 'production',
        status: h.status || 'succeeded',
        backupId: h.backup_id || undefined,
        executionTimeMs: Number(h.execution_time_ms) || 0,
        checksumSha256: h.checksum_sha256 || '',
        logs: h.logs || '',
        errorMessage: h.error_message || undefined,
        executedBy: h.executed_by || undefined,
        executedAt: h.executed_at,
      })),
      backups: (backupsRes.data || []).map((b: any) => ({
        id: b.id,
        companyId: b.company_id,
        backupType: b.backup_type || 'manual',
        schemaVersion: b.schema_version || '00009',
        backupPath: b.backup_path || '',
        fileSizeBytes: Number(b.file_size_bytes) || 0,
        tableCounts: b.table_counts || {},
        controlTotals: b.control_totals || {
          totalCustomers: 0,
          totalSuppliers: 0,
          totalProducts: 0,
          totalSalesInvoices: 0,
          totalPurchaseInvoices: 0,
          totalJournalEntries: 0,
          totalJournalDebit: 0,
          totalJournalCredit: 0,
          totalStockQuantity: 0,
          totalTreasuryBalance: 0,
        },
        verificationStatus: b.verification_status || 'verified',
        createdBy: b.created_by || undefined,
        createdAt: b.created_at,
      })),
      provisioningJobs: (provJobsRes.data || []).map((j: any) => ({
        id: j.id,
        companyId: j.company_id,
        idempotencyKey: j.idempotency_key,
        overallStatus: j.overall_status || 'completed',
        currentStep: Number(j.current_step) || 9,
        totalSteps: Number(j.total_steps) || 9,
        stepsLog: Array.isArray(j.steps_log) ? j.steps_log : [],
        startedAt: j.started_at,
        completedAt: j.completed_at || undefined,
        triggeredBy: j.triggered_by || undefined,
      })),
      auditLogs: (auditLogsRes.data || []).map((a: any) => ({
        id: a.id,
        actorUserId: a.actor_user_id || undefined,
        actorEmail: a.actor_email || 'system',
        actorRole: a.actor_role || 'super_admin',
        targetCompanyId: a.target_company_id || undefined,
        actionType: a.action_type,
        actionCategory: a.action_category || 'company_lifecycle',
        severity: a.severity || 'info',
        description: a.description || '',
        metadata: a.metadata || {},
        ipAddress: a.ip_address || undefined,
        createdAt: a.created_at,
      })),
    };

    return { state: mapped };
  } catch (err: any) {
    return { state: null, error: err?.message || String(err) };
  }
}

/**
 * Persists the CentralControlPlaneState to all 15 relational tables in the Central Supabase Project
 * respecting strict foreign-key insertion order.
 */
export async function syncControlPlaneToSupabase(
  state: CentralControlPlaneState
): Promise<{ ok: boolean; error?: string }> {
  const client = getCentralSupabaseClient();
  if (!client) return { ok: false, error: 'Central Supabase not configured' };

  try {
    // 1. Independent root tables
    if (state.roles.length > 0) {
      await client.from('platform_roles').upsert(
        state.roles.map((r) => ({
          id: r.id,
          role_code: r.roleCode,
          role_name_ar: r.roleNameAr,
          role_name_en: r.roleNameEn,
          is_platform_staff: r.isPlatformStaff,
          permissions: r.permissions,
          updated_at: new Date().toISOString(),
        })),
        { onConflict: 'id' }
      );
    }

    if (state.plans.length > 0) {
      await client.from('subscription_plans').upsert(
        state.plans.map((p) => ({
          id: p.id,
          plan_code: p.planCode,
          plan_name_ar: p.planNameAr,
          plan_name_en: p.planNameEn,
          billing_cycle: p.billingCycle,
          price_monthly: p.priceMonthly,
          price_annual: p.priceAnnual,
          currency: p.currency,
          max_users: p.maxUsers,
          max_branches: p.maxBranches,
          max_warehouses: p.maxWarehouses,
          max_monthly_invoices: p.maxMonthlyInvoices,
          storage_limit_mb: p.storageLimitMb,
          enabled_modules: p.enabledModules,
          is_active: p.isActive,
          updated_at: new Date().toISOString(),
        })),
        { onConflict: 'id' }
      );
    }

    if (state.applicationVersions.length > 0) {
      await client.from('application_versions').upsert(
        state.applicationVersions.map((v) => ({
          id: v.id,
          version_number: v.versionNumber,
          release_title: v.releaseTitle,
          release_notes: v.releaseNotes,
          required_schema_version: v.requiredSchemaVersion,
          min_compatible_schema_version: v.minCompatibleSchemaVersion,
          release_status: v.releaseStatus,
          released_at: v.releasedAt,
          released_by: v.releasedBy,
        })),
        { onConflict: 'id' }
      );
    }

    if (state.migrationRegistry.length > 0) {
      await client.from('migration_registry').upsert(
        state.migrationRegistry.map((m) => ({
          id: m.id,
          version_number: m.versionNumber,
          migration_name: m.migrationName,
          description: m.description,
          sql_filename: m.sqlFilename,
          checksum_sha256: m.checksumSha256,
          is_destructive: m.isDestructive,
          is_backward_compatible: m.isBackwardCompatible,
          requires_backup: m.requiresBackup,
          created_at: m.createdAt,
        })),
        { onConflict: 'id' }
      );
    }

    // 2. Platform Companies
    if (state.companies.length > 0) {
      const { error: compErr } = await client.from('platform_companies').upsert(
        state.companies.map((c) => ({
          id: c.id,
          company_code: c.companyCode,
          company_name: c.companyName,
          company_slug: c.companySlug,
          legal_name: c.legalName,
          tax_number: c.taxNumber,
          commercial_register: c.commercialRegister,
          company_email: c.companyEmail,
          company_phone: c.companyPhone,
          company_address: c.companyAddress,
          company_logo: c.companyLogo || null,
          currency: c.currency,
          timezone: c.timezone,
          fiscal_year_start: c.fiscalYearStart,
          language: c.language,
          company_status: c.companyStatus,
          suspension_reason: c.suspensionReason || null,
          subscription_plan_id: c.subscriptionPlanId || null,
          subscription_start_date: c.subscriptionStartDate,
          subscription_end_date: c.subscriptionEndDate,
          is_primary_production_tenant: c.isPrimaryProductionTenant,
          metadata: c.metadata || {},
          created_at: c.createdAt,
          updated_at: c.updatedAt,
        })),
        { onConflict: 'id' }
      );
      if (compErr) throw compErr;
    }

    // 3. Encrypted Secrets
    if (state.encryptedSecrets.length > 0) {
      const { error: secErr } = await client.from('tenant_encrypted_secrets').upsert(
        state.encryptedSecrets.map((s) => ({
          id: s.id,
          company_id: s.companyId,
          encryption_algorithm: s.encryptionAlgorithm,
          key_version: s.keyVersion,
          encrypted_payload: s.encryptedPayload,
          iv: s.iv,
          auth_tag: s.authTag,
          rotated_at: s.rotatedAt,
          created_at: s.createdAt,
          updated_at: s.updatedAt,
        })),
        { onConflict: 'id' }
      );
      if (secErr) throw secErr;
    }

    // 4. Tenant Database Registry (gracefully supports DBs before & after 00002_schema_per_tenant_engine.sql)
    if (state.databaseRegistry.length > 0) {
      const regRowsWithSchema = state.databaseRegistry.map((d) => ({
        id: d.id,
        company_id: d.companyId,
        supabase_project_reference: d.supabaseProjectReference,
        supabase_url: d.supabaseUrl,
        database_region: d.databaseRegion,
        database_status: d.databaseStatus,
        schema_version: d.schemaVersion,
        schema_name: d.schemaName || 'public',
        application_compatibility_version: d.applicationCompatibilityVersion,
        storage_bucket_prefix: d.storageBucketPrefix,
        encrypted_secret_id: d.encryptedSecretId || null,
        connection_mode: d.connectionMode,
        last_health_check: d.lastHealthCheck,
        last_health_latency_ms: d.lastHealthLatencyMs,
        last_migration_status: d.lastMigrationStatus,
        last_migration_at: d.lastMigrationAt,
        created_at: d.createdAt,
        updated_at: d.updatedAt,
      }));
      let { error: regErr } = await client
        .from('tenant_database_registry')
        .upsert(regRowsWithSchema, { onConflict: 'id' });
      if (regErr && String(regErr.message || '').includes('schema_name')) {
        const regRowsLegacy = regRowsWithSchema.map(({ schema_name: _ignored, ...rest }) => rest);
        const retry = await client
          .from('tenant_database_registry')
          .upsert(regRowsLegacy, { onConflict: 'id' });
        regErr = retry.error;
      }
      if (regErr) throw regErr;
    }

    // 5. Central Platform Users
    if (state.users.length > 0) {
      const { error: usrErr } = await client.from('platform_users').upsert(
        state.users.map((u) => ({
          id: u.id,
          auth_user_id: u.authUserId || null,
          email: u.email,
          full_name: u.fullName,
          phone: u.phone || null,
          avatar_url: u.avatarUrl || null,
          platform_role: u.platformRole,
          account_status: u.accountStatus,
          password_hash: u.passwordHash,
          last_login_at: u.lastLoginAt || null,
          default_company_id: u.defaultCompanyId || null,
          created_at: u.createdAt,
          updated_at: u.updatedAt,
        })),
        { onConflict: 'id' }
      );
      if (usrErr) throw usrErr;
    }

    // 6. Dependent tables (memberships, subscriptions, history, migrations, backups, jobs, audit)
    await Promise.all([
      state.memberships.length > 0
        ? client.from('company_memberships').upsert(
            state.memberships.map((m) => ({
              id: m.id,
              user_id: m.userId,
              company_id: m.companyId,
              role_code: m.roleCode,
              tenant_user_id: m.tenantUserId || null,
              membership_status: m.membershipStatus,
              is_default_company: m.isDefaultCompany,
              custom_permissions: m.customPermissions || null,
              invited_by: m.invitedBy || null,
              joined_at: m.joinedAt,
              created_at: m.createdAt,
              updated_at: m.updatedAt,
            })),
            { onConflict: 'id' }
          )
        : Promise.resolve(),
      state.subscriptions.length > 0
        ? client.from('subscriptions').upsert(
            state.subscriptions.map((s) => ({
              id: s.id,
              company_id: s.companyId,
              plan_id: s.planId,
              status: s.status,
              billing_cycle: s.billingCycle,
              current_period_start: s.currentPeriodStart,
              current_period_end: s.currentPeriodEnd,
              auto_renew: s.autoRenew,
              usage_metrics: s.usageMetrics,
              created_at: s.createdAt,
              updated_at: s.updatedAt,
            })),
            { onConflict: 'id' }
          )
        : Promise.resolve(),
      state.subscriptionHistory.length > 0
        ? client.from('subscription_history').upsert(
            state.subscriptionHistory.slice(0, 100).map((h) => ({
              id: h.id,
              company_id: h.companyId,
              subscription_id: h.subscriptionId || null,
              event_type: h.eventType,
              previous_status: h.previousStatus || null,
              new_status: h.newStatus,
              notes: h.notes,
              performed_by: h.performedBy || null,
              created_at: h.createdAt,
            })),
            { onConflict: 'id' }
          )
        : Promise.resolve(),
      state.tenantMigrationHistory.length > 0
        ? client.from('tenant_migration_history').upsert(
            state.tenantMigrationHistory.slice(0, 200).map((h) => ({
              id: h.id,
              company_id: h.companyId,
              migration_version: h.migrationVersion,
              migration_name: h.migrationName,
              execution_mode: h.executionMode,
              status: h.status,
              backup_id: h.backupId || null,
              execution_time_ms: h.executionTimeMs,
              checksum_sha256: h.checksumSha256,
              logs: h.logs,
              error_message: h.errorMessage || null,
              executed_by: h.executedBy || null,
              executed_at: h.executedAt,
            })),
            { onConflict: 'id' }
          )
        : Promise.resolve(),
      state.backups.length > 0
        ? client.from('tenant_backups').upsert(
            state.backups.slice(0, 100).map((b) => ({
              id: b.id,
              company_id: b.companyId,
              backup_type: b.backupType,
              schema_version: b.schemaVersion,
              backup_path: b.backupPath,
              file_size_bytes: b.fileSizeBytes,
              table_counts: b.tableCounts,
              control_totals: b.controlTotals,
              verification_status: b.verificationStatus,
              created_by: b.createdBy || null,
              created_at: b.createdAt,
            })),
            { onConflict: 'id' }
          )
        : Promise.resolve(),
      state.provisioningJobs.length > 0
        ? client.from('tenant_provisioning_jobs').upsert(
            state.provisioningJobs.slice(0, 100).map((j) => ({
              id: j.id,
              company_id: j.companyId,
              idempotency_key: j.idempotencyKey,
              overall_status: j.overallStatus,
              current_step: j.currentStep,
              total_steps: j.totalSteps,
              steps_log: j.stepsLog,
              started_at: j.startedAt,
              completed_at: j.completedAt || null,
              triggered_by: j.triggeredBy || null,
            })),
            { onConflict: 'id' }
          )
        : Promise.resolve(),
      state.auditLogs.length > 0
        ? client.from('platform_audit_logs').upsert(
            state.auditLogs.slice(0, 150).map((a) => ({
              id: a.id,
              actor_user_id: a.actorUserId || null,
              actor_email: a.actorEmail,
              actor_role: a.actorRole,
              target_company_id: a.targetCompanyId || null,
              action_type: a.actionType,
              action_category: a.actionCategory,
              severity: a.severity,
              description: a.description,
              metadata: a.metadata || {},
              ip_address: a.ipAddress || null,
              created_at: a.createdAt,
            })),
            { onConflict: 'id' }
          )
        : Promise.resolve(),
    ]);

    return { ok: true };
  } catch (err: any) {
    console.warn('[CentralControlPlane] Cloud sync warning:', err?.message || err);
    return { ok: false, error: err?.message || String(err) };
  }
}
