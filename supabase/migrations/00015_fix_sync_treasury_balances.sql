-- =============================================================================
-- Migration 00015: Fix _erp_sync_balances Treasury Attribution for Cash/POS Sales
-- Ensures treasury_accounts.balance includes legacy cash/POS sales_invoices and
-- sole non-default treasuries (e.g., BANK-MAIN) identically to ledger-balances.ts,
-- then recalculates balances across every organization in each tenant schema.
-- Safe, idempotent, re-runnable.
-- =============================================================================

DO $$
DECLARE
  v_schema TEXT;
  v_schemas TEXT[];
  v_org RECORD;
BEGIN
  IF current_schema() LIKE 'tenant\_%' ESCAPE '\' THEN
    v_schemas := ARRAY[current_schema()];
  ELSIF to_regclass('public.tenant_database_registry') IS NOT NULL THEN
    EXECUTE $q$
      SELECT array_agg(DISTINCT schema_name ORDER BY schema_name)
        FROM public.tenant_database_registry
       WHERE connection_mode = 'schema_per_tenant'
         AND schema_name LIKE 'tenant\_%' ESCAPE '\'
         AND EXISTS (SELECT 1 FROM information_schema.schemata isc WHERE isc.schema_name = tenant_database_registry.schema_name)
    $q$ INTO v_schemas;
  END IF;

  IF v_schemas IS NULL OR array_length(v_schemas, 1) IS NULL THEN
    RETURN;
  END IF;

  FOREACH v_schema IN ARRAY v_schemas LOOP
    EXECUTE format('SET search_path TO %I, public', v_schema);

    EXECUTE format($f$
      CREATE OR REPLACE FUNCTION %I._erp_sync_balances(
        p_org_id UUID
      ) RETURNS VOID
      LANGUAGE plpgsql
      SET search_path = %I, pg_temp
      AS $b$
      BEGIN
        -- Sync GL accounts natural balance
        UPDATE accounts a
           SET balance = COALESCE(calc.bal, 0)
          FROM (
            SELECT acc.id,
                   ROUND(COALESCE(
                       CASE
                       WHEN LOWER(COALESCE(acc.type, '')) IN ('assets', 'asset', 'expense', 'expenses', 'cogs')
                         OR LEFT(COALESCE(acc.code, ''), 1) IN ('1', '5')
                       THEN SUM(COALESCE(jl.debit, 0) - COALESCE(jl.credit, 0))
                       ELSE SUM(COALESCE(jl.credit, 0) - COALESCE(jl.debit, 0))
                     END, 0)::numeric, 2) AS bal
              FROM accounts acc
              LEFT JOIN journal_lines jl ON jl.account_id = acc.id
              LEFT JOIN journal_entries je ON je.id = jl.journal_entry_id AND COALESCE(je.status, 'posted') <> 'cancelled' AND je.status <> 'draft'
             WHERE acc.organization_id = p_org_id
             GROUP BY acc.id, acc.type, acc.code
          ) calc
         WHERE a.id = calc.id AND a.balance IS DISTINCT FROM calc.bal;

        -- Sync customer current_balance from AR control & [SUB:cust_<id>] ledger lines
        UPDATE customers c
           SET current_balance = COALESCE(calc.bal, 0)
          FROM (
            SELECT cust.id,
                   ROUND(COALESCE(SUM(
                     CASE
                       WHEN COALESCE(je.status, 'posted') NOT IN ('cancelled', 'draft')
                        AND (
                          (a.code IN ('1102001', '1120') AND (
                            position('[SUB:cust_' || cust.id::text || ']' IN COALESCE(jl.description, '')) > 0
                            OR (je.reference_type = 'sales_invoice' AND EXISTS (SELECT 1 FROM sales_invoices si WHERE si.id = je.reference_id AND si.customer_id = cust.id))
                            OR (je.reference_type = 'sales_return' AND EXISTS (SELECT 1 FROM sales_returns sr WHERE sr.id = je.reference_id AND sr.customer_id = cust.id))
                            OR (je.reference_type = 'cash_receipt' AND EXISTS (SELECT 1 FROM cash_receipts cr WHERE cr.id = je.reference_id AND cr.customer_id = cust.id))
                            OR (je.reference_type = 'opening_balance' AND je.reference_id = cust.id)
                            OR (je.reference_type IN ('receivable_check','check_bounced','check_collected','check_under_collection') AND EXISTS (SELECT 1 FROM check_records ck WHERE ck.id = je.reference_id AND ck.customer_id = cust.id))
                          ))
                          OR (COALESCE(je.reference_type, '') <> 'opening_balance' AND position('[SUB:cust_' || cust.id::text || ']' IN COALESCE(jl.description, '')) > 0)
                        )
                       THEN (COALESCE(jl.debit, 0) - COALESCE(jl.credit, 0))
                       ELSE 0
                     END
                   ), 0)::numeric, 2) AS bal
              FROM customers cust
              LEFT JOIN journal_entries je ON je.organization_id = cust.organization_id
              LEFT JOIN journal_lines jl ON jl.journal_entry_id = je.id
              LEFT JOIN accounts a ON a.id = jl.account_id
             WHERE cust.organization_id = p_org_id
             GROUP BY cust.id
          ) calc
         WHERE c.id = calc.id AND c.current_balance IS DISTINCT FROM calc.bal;

        -- Sync supplier current_balance from AP control & [SUB:supp_<id>] ledger lines
        UPDATE suppliers s
           SET current_balance = COALESCE(calc.bal, 0)
          FROM (
            SELECT supp.id,
                   ROUND(COALESCE(SUM(
                     CASE
                       WHEN COALESCE(je.status, 'posted') NOT IN ('cancelled', 'draft')
                        AND (
                          (a.code IN ('2101001', '2110') AND (
                            position('[SUB:supp_' || supp.id::text || ']' IN COALESCE(jl.description, '')) > 0
                            OR (je.reference_type = 'purchase_invoice' AND EXISTS (SELECT 1 FROM purchase_invoices pi WHERE pi.id = je.reference_id AND pi.supplier_id = supp.id))
                            OR (je.reference_type = 'purchase_return' AND EXISTS (SELECT 1 FROM purchase_returns pr WHERE pr.id = je.reference_id AND pr.supplier_id = supp.id))
                            OR (je.reference_type = 'cash_payment' AND EXISTS (SELECT 1 FROM cash_payments cp WHERE cp.id = je.reference_id AND cp.supplier_id = supp.id))
                            OR (je.reference_type = 'opening_balance' AND je.reference_id = supp.id)
                            OR (je.reference_type IN ('payable_check','check_bounced','check_collected') AND EXISTS (SELECT 1 FROM check_records ck WHERE ck.id = je.reference_id AND ck.supplier_id = supp.id))
                          ))
                          OR (COALESCE(je.reference_type, '') <> 'opening_balance' AND position('[SUB:supp_' || supp.id::text || ']' IN COALESCE(jl.description, '')) > 0)
                        )
                       THEN (COALESCE(jl.credit, 0) - COALESCE(jl.debit, 0))
                       ELSE 0
                     END
                   ), 0)::numeric, 2) AS bal
              FROM suppliers supp
              LEFT JOIN journal_entries je ON je.organization_id = supp.organization_id
              LEFT JOIN journal_lines jl ON jl.journal_entry_id = je.id
              LEFT JOIN accounts a ON a.id = jl.account_id
             WHERE supp.organization_id = p_org_id
             GROUP BY supp.id
          ) calc
         WHERE s.id = calc.id AND s.current_balance IS DISTINCT FROM calc.bal;

        -- Sync treasury_accounts.balance from cash/bank ledger lines (matches ledger-balances.ts)
        UPDATE treasury_accounts tr
           SET balance = COALESCE(calc.bal, 0)
          FROM (
            WITH resolved_lines AS (
              SELECT COALESCE(
                       (SELECT t_sub.id
                          FROM treasury_accounts t_sub
                         WHERE t_sub.organization_id = je.organization_id
                           AND position('[SUB:treas_' || t_sub.id::text || ']' IN COALESCE(jl.description, '')) > 0
                         LIMIT 1),
                       (CASE
                          WHEN je.reference_type = 'cash_receipt' THEN (
                            SELECT t_cr.id
                              FROM cash_receipts cr
                              JOIN treasury_accounts t_cr ON t_cr.id = cr.treasury_account_id AND t_cr.organization_id = je.organization_id
                             WHERE cr.id = je.reference_id
                               AND (t_cr.gl_account_id IS NULL OR t_cr.gl_account_id = jl.account_id
                                    OR NOT EXISTS (SELECT 1 FROM treasury_accounts t_alt WHERE t_alt.organization_id = je.organization_id AND t_alt.gl_account_id = jl.account_id))
                             LIMIT 1
                          )
                          WHEN je.reference_type = 'cash_payment' THEN (
                            SELECT t_cp.id
                              FROM cash_payments cp
                              JOIN treasury_accounts t_cp ON t_cp.id = cp.treasury_account_id AND t_cp.organization_id = je.organization_id
                             WHERE cp.id = je.reference_id
                               AND (t_cp.gl_account_id IS NULL OR t_cp.gl_account_id = jl.account_id
                                    OR NOT EXISTS (SELECT 1 FROM treasury_accounts t_alt WHERE t_alt.organization_id = je.organization_id AND t_alt.gl_account_id = jl.account_id))
                             LIMIT 1
                          )
                          WHEN je.reference_type = 'sales_return' THEN (
                            SELECT t_sr.id
                              FROM sales_returns sr
                              JOIN treasury_accounts t_sr ON t_sr.id = sr.treasury_account_id AND t_sr.organization_id = je.organization_id
                             WHERE sr.id = je.reference_id
                               AND (t_sr.gl_account_id IS NULL OR t_sr.gl_account_id = jl.account_id
                                    OR NOT EXISTS (SELECT 1 FROM treasury_accounts t_alt WHERE t_alt.organization_id = je.organization_id AND t_alt.gl_account_id = jl.account_id))
                             LIMIT 1
                          )
                          WHEN je.reference_type = 'purchase_return' THEN (
                            SELECT t_pr.id
                              FROM purchase_returns pr
                              JOIN treasury_accounts t_pr ON t_pr.id = pr.treasury_account_id AND t_pr.organization_id = je.organization_id
                             WHERE pr.id = je.reference_id
                               AND (t_pr.gl_account_id IS NULL OR t_pr.gl_account_id = jl.account_id
                                    OR NOT EXISTS (SELECT 1 FROM treasury_accounts t_alt WHERE t_alt.organization_id = je.organization_id AND t_alt.gl_account_id = jl.account_id))
                             LIMIT 1
                          )
                          WHEN je.reference_type IN ('check_collected', 'check_bounced', 'receivable_check', 'payable_check') THEN (
                            SELECT t_ck.id
                              FROM check_records ck
                              JOIN treasury_accounts t_ck ON t_ck.id = ck.target_treasury_id AND t_ck.organization_id = je.organization_id
                             WHERE ck.id = je.reference_id
                               AND (t_ck.gl_account_id IS NULL OR t_ck.gl_account_id = jl.account_id
                                    OR NOT EXISTS (SELECT 1 FROM treasury_accounts t_alt WHERE t_alt.organization_id = je.organization_id AND t_alt.gl_account_id = jl.account_id))
                             LIMIT 1
                          )
                          WHEN je.reference_type = 'sales_invoice' THEN (
                            SELECT t_si.id
                              FROM sales_invoices si
                              JOIN treasury_accounts t_si ON t_si.organization_id = je.organization_id
                             WHERE si.id = je.reference_id
                               AND position('"treasuryAccountId":"' || t_si.id::text || '"' IN COALESCE(si.notes, '')) > 0
                               AND (t_si.gl_account_id IS NULL OR t_si.gl_account_id = jl.account_id)
                             ORDER BY CASE WHEN t_si.gl_account_id = jl.account_id THEN 0 ELSE 1 END ASC
                             LIMIT 1
                          )
                          ELSE NULL
                        END),
                       (SELECT t_gl.id
                          FROM treasury_accounts t_gl
                         WHERE t_gl.organization_id = je.organization_id
                           AND (
                             t_gl.gl_account_id = jl.account_id
                             OR (
                               NOT EXISTS (SELECT 1 FROM treasury_accounts t_any WHERE t_any.organization_id = je.organization_id AND t_any.gl_account_id = jl.account_id)
                               AND (
                                 (a.code IN ('1101001', '1110') AND t_gl.type IN ('cash', 'cash_box'))
                                 OR (a.code IN ('1101002', '1115') AND t_gl.type IN ('bank', 'bank_account'))
                               )
                             )
                           )
                         ORDER BY
                           CASE WHEN t_gl.gl_account_id = jl.account_id THEN 0 ELSE 1 END ASC,
                           t_gl.is_default DESC,
                           t_gl.created_at ASC,
                           t_gl.id ASC
                         LIMIT 1)
                     ) AS treasury_id,
                     (COALESCE(jl.debit, 0) - COALESCE(jl.credit, 0)) AS net_amt
                FROM journal_lines jl
                JOIN journal_entries je ON je.id = jl.journal_entry_id
                JOIN accounts a ON a.id = jl.account_id
               WHERE je.organization_id = p_org_id
                 AND COALESCE(je.status, 'posted') NOT IN ('cancelled', 'draft')
                 AND (
                   position('[SUB:treas_' IN COALESCE(jl.description, '')) > 0
                   OR EXISTS (SELECT 1 FROM treasury_accounts t_chk WHERE t_chk.organization_id = je.organization_id AND t_chk.gl_account_id = jl.account_id)
                   OR a.code IN ('1101001', '1101002', '1110', '1115')
                 )
            )
            SELECT t.id,
                   ROUND(COALESCE(SUM(rl.net_amt), 0)::numeric, 2) AS bal
              FROM treasury_accounts t
              LEFT JOIN resolved_lines rl ON rl.treasury_id = t.id
             WHERE t.organization_id = p_org_id
             GROUP BY t.id
          ) calc
         WHERE tr.id = calc.id AND tr.balance IS DISTINCT FROM calc.bal;
      END;
      $b$;
    $f$, v_schema, v_schema);

    EXECUTE format('REVOKE ALL ON FUNCTION %I._erp_sync_balances(uuid) FROM PUBLIC', v_schema);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %I._erp_sync_balances(uuid) FROM anon', v_schema);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %I._erp_sync_balances(uuid) FROM authenticated', v_schema);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I._erp_sync_balances(uuid) TO service_role', v_schema);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I._erp_sync_balances(uuid) TO postgres', v_schema);
    END IF;

    -- Backfill / re-sync stored balances inside this schema right away
    FOR v_org IN EXECUTE format('SELECT id FROM %I.organizations', v_schema) LOOP
      EXECUTE format('SELECT %I._erp_sync_balances($1)', v_schema) USING v_org.id;
    END LOOP;
  END LOOP;
END $$;
