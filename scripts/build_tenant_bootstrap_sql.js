const fs = require("fs");
const path = require("path");

const migrationsDir = path.resolve(__dirname, "..", "supabase", "migrations");
const orderedFiles = [
  "00001_sanad_erp_schema.sql",
  "00003_fix_rls_and_persistence.sql",
  "00004_chart_of_accounts_report6_migration.sql",
  "00004_inventory_kardex_enhancements.sql",
  "00005_sales_purchases_discounts_and_returns.sql",
  "00006_treasury_and_banking_report4.sql",
  "00007_add_cost_center_type.sql",
  "00008_report_9_enhancements.sql",
  "00009_fixed_assets_depreciation.sql",
  "00010_tenant_metadata_and_storage_isolation.sql",
  "00011_business_rules_and_sequences.sql",
  "00012_audit_fixes_and_allocations.sql",
  "00013_atomic_posting_functions.sql",
  "00014_block_invoice_delete_with_links.sql",
  "00015_fix_sync_treasury_balances.sql",
  "00016_sales_invoice_treasury_account.sql",
];

let out = [
  "-- =============================================================================",
  "-- SANAD ERP - COMPLETE SINGLE-FILE TENANT DATABASE BOOTSTRAP (v00001 -> v00010)",
  "-- Run this ONCE in SQL Editor of any brand-new tenant Supabase project.",
  "-- Strictly skips 00002_clean_reset_data.sql and installs secure migration RPC.",
  "-- =============================================================================",
  "",
].join("\n");

for (const filename of orderedFiles) {
  const fullPath = path.join(migrationsDir, filename);
  const sql = fs.readFileSync(fullPath, "utf8");
  out += `\n-- -----------------------------------------------------------------------------\n`;
  out += `-- BEGIN MIGRATION: ${filename}\n`;
  out += `-- -----------------------------------------------------------------------------\n`;
  out += `${sql}\n`;
}

out += `
-- -----------------------------------------------------------------------------
-- SERVICE ROLE GRANTS & SECURE CENTRAL MIGRATION RPC (exec_sanad_migration)
-- -----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

CREATE OR REPLACE FUNCTION public.exec_sanad_migration(sql_text TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF sql_text ~* '\\m(DROP\\s+DATABASE|TRUNCATE\\s+TABLE)\\M' THEN
    RAISE EXCEPTION 'BLOCKED_DESTRUCTIVE_SQL: Destructive DDL/TRUNCATE is prohibited.';
  END IF;
  EXECUTE sql_text;
  RETURN jsonb_build_object('ok', true, 'executed_at', NOW());
END;
$$;

REVOKE ALL ON FUNCTION public.exec_sanad_migration(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.exec_sanad_migration(TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.exec_sanad_migration(TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.exec_sanad_migration(TEXT) TO service_role;
`;

const targetFile = path.join(migrationsDir, "tenant_bootstrap_all.sql");
fs.writeFileSync(targetFile, out, "utf8");
console.log(`Generated ${targetFile} (${Buffer.byteLength(out, "utf8")} bytes)`);

// Also generate pure DDL-only SQL (zero Company 001 seed inserts, zero CREATE EXTENSION)
// for instant Schema-per-Tenant provisioning inside custom PostgreSQL schemas (`tenant_<slug>`)
const ddlOnlyFiles = [
  "00001_sanad_erp_schema.sql",
  "00004_inventory_kardex_enhancements.sql",
  "00005_sales_purchases_discounts_and_returns.sql",
  "00006_treasury_and_banking_report4.sql",
  "00007_add_cost_center_type.sql",
  "00008_report_9_enhancements.sql",
  "00009_fixed_assets_depreciation.sql",
  "00010_tenant_metadata_and_storage_isolation.sql",
  "00011_business_rules_and_sequences.sql",
  "00012_audit_fixes_and_allocations.sql",
  "00013_atomic_posting_functions.sql",
  "00014_block_invoice_delete_with_links.sql",
  "00015_fix_sync_treasury_balances.sql",
  "00016_sales_invoice_treasury_account.sql",
];

let ddlOut = [
  "-- =============================================================================",
  "-- SANAD ERP - PURE DDL SCHEMA TEMPLATE FOR SCHEMA-PER-TENANT PROVISIONING",
  "-- Creates all 29 operational ERP tables cleanly inside an isolated tenant schema",
  "-- without any hardcoded Company 001 rows or global CREATE EXTENSION calls.",
  "-- =============================================================================",
  "",
].join("\n");

for (const filename of ddlOnlyFiles) {
  const fullPath = path.join(migrationsDir, filename);
  let sql = fs.readFileSync(fullPath, "utf8");
  // Strip global CREATE EXTENSION (already installed globally in extensions/public)
  sql = sql.replace(/CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+[^;]+;/gi, "-- (extension installed globally)");
  ddlOut += `\n-- BEGIN DDL: ${filename}\n${sql}\n`;
}

const ddlTargetFile = path.join(migrationsDir, "tenant_schema_ddl_only.sql");
fs.writeFileSync(ddlTargetFile, ddlOut, "utf8");
console.log(`Generated ${ddlTargetFile} (${Buffer.byteLength(ddlOut, "utf8")} bytes)`);
