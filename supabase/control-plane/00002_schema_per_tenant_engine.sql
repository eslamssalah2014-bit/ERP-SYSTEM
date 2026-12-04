-- =============================================================================
-- SANAD ERP - SCHEMA-PER-TENANT PROVISIONING ENGINE (VERSION 00002)
-- Run ONCE in your Central Control Plane Supabase project SQL Editor.
-- Enables 1-Click Automatic Isolation of unlimited tenant companies ($0/tenant)
-- while keeping Company 001 (ZAD ERP) untouched in its own dedicated project.
-- =============================================================================

-- 1. Ensure extensions exist globally
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. Add schema_name column to tenant_database_registry (non-destructive)
ALTER TABLE public.tenant_database_registry
  ADD COLUMN IF NOT EXISTS schema_name VARCHAR(64) NOT NULL DEFAULT 'public';

-- 3. Ensure service_role has full access to all public Control Plane tables
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

-- 4. Helper: Recompute & expose all `tenant_*` schemas to PostgREST automatically
CREATE OR REPLACE FUNCTION public.refresh_exposed_tenant_schemas()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_tenant_schemas TEXT;
  v_all_schemas TEXT;
BEGIN
  SELECT string_agg(nspname, ', ' ORDER BY nspname)
    INTO v_tenant_schemas
    FROM pg_namespace
   WHERE nspname LIKE 'tenant\_%' ESCAPE '\';

  IF v_tenant_schemas IS NOT NULL AND length(v_tenant_schemas) > 0 THEN
    v_all_schemas := 'public, ' || v_tenant_schemas;
  ELSE
    v_all_schemas := 'public';
  END IF;

  EXECUTE format('ALTER ROLE authenticator SET pgrst.db_schemas = %L', v_all_schemas);
  PERFORM pg_notify('pgrst', 'reload config');
  PERFORM pg_notify('pgrst', 'reload schema');

  RETURN v_all_schemas;
END;
$$;

-- 5. Core RPC: Provision a completely isolated PostgreSQL schema for a new company
CREATE OR REPLACE FUNCTION public.provision_tenant_schema(
  p_schema_name TEXT,
  p_ddl_sql TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_exposed TEXT;
BEGIN
  -- Strict whitelist validation (blocks SQL injection and protects public/auth/storage)
  IF p_schema_name IS NULL OR p_schema_name !~ '^tenant_[a-z0-9_]{2,48}$' THEN
    RAISE EXCEPTION 'INVALID_TENANT_SCHEMA_NAME: Must match ^tenant_[a-z0-9_]{2,48}$ (got: %)', p_schema_name;
  END IF;

  IF p_ddl_sql ~* '\m(DROP\s+DATABASE|TRUNCATE\s+TABLE|DROP\s+SCHEMA\s+public)\M' THEN
    RAISE EXCEPTION 'BLOCKED_DESTRUCTIVE_SQL: Destructive DDL is strictly prohibited.';
  END IF;

  -- Create isolated PostgreSQL schema for this tenant company
  EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I', p_schema_name);

  -- Scope all DDL execution strictly inside the new tenant schema (+ extensions for uuid_generate_v4)
  EXECUTE format('SET LOCAL search_path TO %I, extensions, public', p_schema_name);
  EXECUTE p_ddl_sql;

  -- Lock permissions strictly to service_role (server-side backend only; zero anon browser access)
  EXECUTE format('REVOKE ALL ON SCHEMA %I FROM PUBLIC', p_schema_name);
  EXECUTE format('REVOKE ALL ON SCHEMA %I FROM anon', p_schema_name);
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO service_role', p_schema_name);
  EXECUTE format('GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA %I TO service_role', p_schema_name);
  EXECUTE format('GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA %I TO service_role', p_schema_name);
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I GRANT ALL ON TABLES TO service_role', p_schema_name);
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I GRANT ALL ON SEQUENCES TO service_role', p_schema_name);

  -- Reset search_path and automatically expose the new schema to PostgREST Data API
  SET LOCAL search_path TO public;
  v_exposed := public.refresh_exposed_tenant_schemas();

  RETURN jsonb_build_object(
    'ok', true,
    'schema_name', p_schema_name,
    'exposed_schemas', v_exposed,
    'provisioned_at', NOW()
  );
END;
$$;

-- 6. Core RPC: Execute non-destructive migrations on an existing tenant schema
CREATE OR REPLACE FUNCTION public.exec_tenant_schema_migration(
  p_schema_name TEXT,
  p_sql_text TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF p_schema_name IS NULL OR p_schema_name !~ '^tenant_[a-z0-9_]{2,48}$' THEN
    RAISE EXCEPTION 'INVALID_TENANT_SCHEMA_NAME: Must match ^tenant_[a-z0-9_]{2,48}$';
  END IF;

  IF p_sql_text ~* '\m(DROP\s+DATABASE|TRUNCATE\s+TABLE|DROP\s+SCHEMA)\M' THEN
    RAISE EXCEPTION 'BLOCKED_DESTRUCTIVE_SQL: Destructive DDL/TRUNCATE is prohibited.';
  END IF;

  EXECUTE format('SET LOCAL search_path TO %I, extensions, public', p_schema_name);
  EXECUTE p_sql_text;
  EXECUTE format('GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA %I TO service_role', p_schema_name);
  EXECUTE format('GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA %I TO service_role', p_schema_name);
  SET LOCAL search_path TO public;
  PERFORM pg_notify('pgrst', 'reload schema');

  RETURN jsonb_build_object(
    'ok', true,
    'schema_name', p_schema_name,
    'executed_at', NOW()
  );
END;
$$;

-- 7. Strict Security: Only backend service_role may execute provisioning/migration RPCs
REVOKE ALL ON FUNCTION public.refresh_exposed_tenant_schemas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_exposed_tenant_schemas() TO service_role;

REVOKE ALL ON FUNCTION public.provision_tenant_schema(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provision_tenant_schema(TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.exec_tenant_schema_migration(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.exec_tenant_schema_migration(TEXT, TEXT) TO service_role;
