-- ============================================================================
-- Emergency Rollback Script: Drop 00013 Backstop Triggers Only
-- Safely drops the 00013 enforcement triggers ONLY on tenant schemas listed in
-- public.tenant_database_registry without modifying business data, balances,
-- or PL/pgSQL posting functions.
-- DO NOT run unless legacy smoke testing fails after 00013 rollout.
-- ============================================================================

DO $$
DECLARE
  v_schema TEXT;
BEGIN
  FOR v_schema IN
    SELECT DISTINCT r.schema_name
      FROM public.tenant_database_registry r
     WHERE r.connection_mode = 'schema_per_tenant'
       AND NULLIF(BTRIM(r.schema_name), '') IS NOT NULL
       AND EXISTS (
         SELECT 1
           FROM information_schema.schemata s
          WHERE s.schema_name = r.schema_name
       )
     ORDER BY r.schema_name
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_journal_lines_leaf_guard ON %I.journal_lines', v_schema);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_je_balance_on_lines ON %I.journal_lines', v_schema);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_je_balance_on_header ON %I.journal_entries', v_schema);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_stock_nonneg_guard ON %I.product_warehouse_stock', v_schema);
    RAISE NOTICE 'Dropped 00013 backstop triggers on schema: %', v_schema;
  END LOOP;
END $$;
