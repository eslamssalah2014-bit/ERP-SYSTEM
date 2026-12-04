-- =============================================================================
-- SANAD ERP - CENTRAL CONTROL PLANE DATABASE SCHEMA (VERSION 00001)
-- Architecture: Database-per-Tenant SaaS Control Plane
-- Purpose: Manages platform companies, encrypted tenant database registry,
--          central user identities, multi-company memberships, platform RBAC,
--          subscriptions, versioned migration registry, backups, and audit logs.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. PLATFORM ROLES & PERMISSIONS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_roles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    role_code VARCHAR(64) UNIQUE NOT NULL, -- 'super_admin', 'platform_admin', 'support_admin', 'billing_admin', 'company_admin', 'standard_user'
    role_name_ar VARCHAR(128) NOT NULL,
    role_name_en VARCHAR(128) NOT NULL,
    is_platform_staff BOOLEAN NOT NULL DEFAULT FALSE,
    permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 2. SUBSCRIPTION PLANS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS subscription_plans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    plan_code VARCHAR(64) UNIQUE NOT NULL, -- 'starter', 'professional', 'enterprise', 'legacy_unlimited'
    plan_name_ar VARCHAR(128) NOT NULL,
    plan_name_en VARCHAR(128) NOT NULL,
    billing_cycle VARCHAR(32) NOT NULL DEFAULT 'annual', -- 'monthly', 'annual', 'custom'
    price_monthly NUMERIC(14, 2) NOT NULL DEFAULT 0,
    price_annual NUMERIC(14, 2) NOT NULL DEFAULT 0,
    currency VARCHAR(10) NOT NULL DEFAULT 'EGP',
    max_users INTEGER NOT NULL DEFAULT 25,
    max_branches INTEGER NOT NULL DEFAULT 5,
    max_warehouses INTEGER NOT NULL DEFAULT 10,
    max_monthly_invoices INTEGER NOT NULL DEFAULT 10000,
    storage_limit_mb INTEGER NOT NULL DEFAULT 10240,
    enabled_modules JSONB NOT NULL DEFAULT '["accounting","inventory","sales","purchases","treasury","checks","fixed_assets","reports","pos"]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 3. PLATFORM COMPANIES REGISTRY
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_companies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_code VARCHAR(64) UNIQUE NOT NULL, -- e.g. 'company-001'
    company_name VARCHAR(255) NOT NULL,
    company_slug VARCHAR(128) UNIQUE NOT NULL,
    legal_name VARCHAR(255),
    tax_number VARCHAR(128),
    commercial_register VARCHAR(128),
    company_email VARCHAR(255),
    company_phone VARCHAR(64),
    company_address TEXT,
    company_logo TEXT,
    currency VARCHAR(10) NOT NULL DEFAULT 'EGP',
    timezone VARCHAR(64) NOT NULL DEFAULT 'Africa/Cairo',
    fiscal_year_start VARCHAR(16) NOT NULL DEFAULT '01-01',
    language VARCHAR(16) NOT NULL DEFAULT 'ar',
    company_status VARCHAR(32) NOT NULL DEFAULT 'active'
        CHECK (company_status IN ('active', 'suspended', 'pending_setup', 'archived')),
    suspension_reason TEXT,
    subscription_plan_id UUID REFERENCES subscription_plans(id),
    subscription_start_date TIMESTAMPTZ,
    subscription_end_date TIMESTAMPTZ,
    is_primary_production_tenant BOOLEAN NOT NULL DEFAULT FALSE,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_companies_slug ON platform_companies(company_slug);
CREATE INDEX IF NOT EXISTS idx_platform_companies_status ON platform_companies(company_status);

-- -----------------------------------------------------------------------------
-- 4. ENCRYPTED TENANT SECRET VAULT (NO PLAINTEXT CREDENTIALS IN REGISTRY)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenant_encrypted_secrets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID UNIQUE NOT NULL REFERENCES platform_companies(id) ON DELETE RESTRICT,
    encryption_algorithm VARCHAR(32) NOT NULL DEFAULT 'aes-256-gcm',
    key_version INTEGER NOT NULL DEFAULT 1,
    encrypted_payload TEXT NOT NULL, -- AES-256-GCM ciphertext of { anonKey, serviceRoleKey, dbPassword, jwtSecret }
    iv VARCHAR(64) NOT NULL,
    auth_tag VARCHAR(64) NOT NULL,
    rotated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 5. TENANT DATABASE REGISTRY
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenant_database_registry (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID UNIQUE NOT NULL REFERENCES platform_companies(id) ON DELETE RESTRICT,
    supabase_project_reference VARCHAR(128) NOT NULL,
    supabase_url VARCHAR(512) NOT NULL,
    database_region VARCHAR(64) NOT NULL DEFAULT 'eu-central-1',
    database_status VARCHAR(32) NOT NULL DEFAULT 'connected'
        CHECK (database_status IN ('provisioning', 'connected', 'degraded', 'migrating', 'maintenance', 'disconnected', 'error')),
    schema_version VARCHAR(32) NOT NULL DEFAULT '00009',
    application_compatibility_version VARCHAR(32) NOT NULL DEFAULT '2.5.0',
    storage_bucket_prefix VARCHAR(128) NOT NULL,
    encrypted_secret_id UUID REFERENCES tenant_encrypted_secrets(id),
    connection_mode VARCHAR(32) NOT NULL DEFAULT 'dedicated_supabase', -- 'dedicated_supabase' | 'isolated_tenant_partition'
    last_health_check TIMESTAMPTZ,
    last_health_latency_ms INTEGER,
    last_migration_status VARCHAR(32) NOT NULL DEFAULT 'succeeded'
        CHECK (last_migration_status IN ('pending', 'running', 'succeeded', 'failed', 'rolled_back')),
    last_migration_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenant_db_registry_company ON tenant_database_registry(company_id);

-- -----------------------------------------------------------------------------
-- 6. CENTRAL PLATFORM USERS (IDENTITY PROVIDER)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    auth_user_id UUID UNIQUE, -- Maps to central Supabase Auth user UUID
    email VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    phone VARCHAR(64),
    avatar_url TEXT,
    platform_role VARCHAR(64) NOT NULL DEFAULT 'standard_user', -- 'super_admin', 'platform_admin', 'support_admin', 'billing_admin', 'standard_user'
    account_status VARCHAR(32) NOT NULL DEFAULT 'active'
        CHECK (account_status IN ('active', 'suspended', 'pending_verification', 'disabled')),
    password_hash TEXT, -- Server-side salted PBKDF2/scrypt hash for central auth fallback
    last_login_at TIMESTAMPTZ,
    default_company_id UUID REFERENCES platform_companies(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_users_email ON platform_users(email);

-- -----------------------------------------------------------------------------
-- 7. COMPANY MEMBERSHIPS (MANY-TO-MANY USER <-> COMPANY)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS company_memberships (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES platform_users(id) ON DELETE CASCADE,
    company_id UUID NOT NULL REFERENCES platform_companies(id) ON DELETE CASCADE,
    role_code VARCHAR(64) NOT NULL DEFAULT 'company_admin', -- 'company_admin', 'accountant', 'sales_manager', 'inventory_manager', 'cashier', 'viewer'
    tenant_user_id UUID, -- Corresponding user record ID inside the tenant database
    membership_status VARCHAR(32) NOT NULL DEFAULT 'active'
        CHECK (membership_status IN ('invited', 'active', 'suspended', 'revoked')),
    is_default_company BOOLEAN NOT NULL DEFAULT FALSE,
    custom_permissions JSONB,
    invited_by UUID REFERENCES platform_users(id),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_user_company_membership UNIQUE (user_id, company_id)
);

CREATE INDEX IF NOT EXISTS idx_company_memberships_user ON company_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_company_memberships_company ON company_memberships(company_id);

-- -----------------------------------------------------------------------------
-- 8. SUBSCRIPTIONS & SUBSCRIPTION HISTORY
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS subscriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID UNIQUE NOT NULL REFERENCES platform_companies(id) ON DELETE CASCADE,
    plan_id UUID NOT NULL REFERENCES subscription_plans(id),
    status VARCHAR(32) NOT NULL DEFAULT 'active'
        CHECK (status IN ('trial', 'active', 'past_due', 'suspended', 'cancelled', 'expired')),
    billing_cycle VARCHAR(32) NOT NULL DEFAULT 'annual',
    current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    current_period_end TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '1 year'),
    auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
    usage_metrics JSONB NOT NULL DEFAULT '{"activeUsers": 1, "monthlyInvoices": 0, "storageUsedMb": 0}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscription_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES platform_companies(id) ON DELETE CASCADE,
    subscription_id UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
    event_type VARCHAR(64) NOT NULL, -- 'created', 'renewed', 'upgraded', 'suspended', 'reactivated', 'expired'
    previous_status VARCHAR(32),
    new_status VARCHAR(32),
    notes TEXT,
    performed_by UUID REFERENCES platform_users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 9. APPLICATION VERSIONS & CENTRAL MIGRATION REGISTRY
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS application_versions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    version_number VARCHAR(32) UNIQUE NOT NULL, -- e.g. '2.5.0'
    release_title VARCHAR(255) NOT NULL,
    release_notes TEXT,
    required_schema_version VARCHAR(32) NOT NULL,
    min_compatible_schema_version VARCHAR(32) NOT NULL,
    release_status VARCHAR(32) NOT NULL DEFAULT 'current'
        CHECK (release_status IN ('draft', 'current', 'supported', 'deprecated')),
    released_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    released_by VARCHAR(128) DEFAULT 'Sanad Platform Release Pipeline'
);

CREATE TABLE IF NOT EXISTS migration_registry (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    version_number VARCHAR(32) UNIQUE NOT NULL, -- e.g. '00001', '00002', ..., '00010'
    migration_name VARCHAR(255) NOT NULL,
    description TEXT,
    sql_filename VARCHAR(255) NOT NULL,
    checksum_sha256 VARCHAR(128) NOT NULL,
    is_destructive BOOLEAN NOT NULL DEFAULT FALSE,
    is_backward_compatible BOOLEAN NOT NULL DEFAULT TRUE,
    requires_backup BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_migration_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES platform_companies(id) ON DELETE CASCADE,
    migration_version VARCHAR(32) NOT NULL,
    migration_name VARCHAR(255) NOT NULL,
    execution_mode VARCHAR(32) NOT NULL DEFAULT 'production'
        CHECK (execution_mode IN ('dry_run', 'production', 'baseline_seed')),
    status VARCHAR(32) NOT NULL DEFAULT 'succeeded'
        CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'rolled_back')),
    backup_id UUID,
    execution_time_ms INTEGER NOT NULL DEFAULT 0,
    checksum_sha256 VARCHAR(128),
    logs TEXT,
    error_message TEXT,
    executed_by UUID REFERENCES platform_users(id),
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenant_migration_history_company ON tenant_migration_history(company_id);

-- -----------------------------------------------------------------------------
-- 10. TENANT BACKUPS & PROVISIONING WORKFLOW LOGS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenant_backups (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES platform_companies(id) ON DELETE CASCADE,
    backup_type VARCHAR(32) NOT NULL DEFAULT 'manual'
        CHECK (backup_type IN ('pre_migration', 'scheduled', 'manual', 'pre_provisioning_baseline')),
    schema_version VARCHAR(32) NOT NULL,
    backup_path TEXT NOT NULL,
    file_size_bytes BIGINT NOT NULL DEFAULT 0,
    table_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
    control_totals JSONB NOT NULL DEFAULT '{}'::jsonb,
    verification_status VARCHAR(32) NOT NULL DEFAULT 'verified'
        CHECK (verification_status IN ('pending', 'verified', 'failed')),
    created_by UUID REFERENCES platform_users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_provisioning_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES platform_companies(id) ON DELETE CASCADE,
    idempotency_key VARCHAR(128) UNIQUE NOT NULL,
    overall_status VARCHAR(32) NOT NULL DEFAULT 'completed'
        CHECK (overall_status IN ('running', 'completed', 'failed', 'retrying')),
    current_step INTEGER NOT NULL DEFAULT 9,
    total_steps INTEGER NOT NULL DEFAULT 9,
    steps_log JSONB NOT NULL DEFAULT '[]'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    triggered_by UUID REFERENCES platform_users(id)
);

-- -----------------------------------------------------------------------------
-- 11. PLATFORM AUDIT LOGS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    actor_user_id UUID REFERENCES platform_users(id),
    actor_email VARCHAR(255),
    actor_role VARCHAR(64),
    target_company_id UUID REFERENCES platform_companies(id) ON DELETE SET NULL,
    action_type VARCHAR(128) NOT NULL,
    action_category VARCHAR(64) NOT NULL, -- 'auth', 'company_lifecycle', 'provisioning', 'migration', 'membership', 'subscription', 'backup', 'security'
    severity VARCHAR(32) NOT NULL DEFAULT 'info', -- 'info', 'warning', 'critical'
    description TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_company ON platform_audit_logs(target_company_id);
CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_created ON platform_audit_logs(created_at DESC);

-- -----------------------------------------------------------------------------
-- 12. ROW-LEVEL SECURITY HARDENING (SERVER-SIDE SERVICE_ROLE ACCESS ONLY)
-- Blocks any accidental browser/anon-key queries against the Control Plane.
-- Server-side backend routes using CENTRAL_SUPABASE_SERVICE_ROLE_KEY bypass RLS.
-- -----------------------------------------------------------------------------
ALTER TABLE platform_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_encrypted_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_database_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE application_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE migration_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_migration_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_provisioning_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_audit_logs ENABLE ROW LEVEL SECURITY;

-- Grant full server-side privileges to service_role (required for modern Supabase Secret Keys)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;



