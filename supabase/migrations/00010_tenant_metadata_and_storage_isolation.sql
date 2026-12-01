-- =============================================================================
-- SANAD ERP - MIGRATION 00010 (NON-DESTRUCTIVE ADDITIVE MIGRATION)
-- Multi-Tenant Storage Namespace & Schema Version Telemetry
-- Strictly non-destructive: adds optional metadata tracking table and indexes
-- without altering or deleting any existing operational data.
-- =============================================================================

CREATE TABLE IF NOT EXISTS tenant_schema_telemetry (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    schema_version VARCHAR(32) NOT NULL DEFAULT '00010',
    app_compatibility_version VARCHAR(32) NOT NULL DEFAULT '2.5.0',
    storage_bucket_namespace VARCHAR(128),
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_tenant_schema_telemetry_version
    ON tenant_schema_telemetry(schema_version);

