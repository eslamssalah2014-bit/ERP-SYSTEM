-- =============================================================================
-- Migration 00016: Persist sales_invoices.treasury_account_id Column
-- Adds nullable FK sales_invoices.treasury_account_id referencing treasury_accounts(id),
-- updates post_sales_invoice(jsonb, uuid) to set & return treasury_account_id on
-- cash/POS sales, and updates _erp_sync_balances(uuid) to use si.treasury_account_id
-- first (keeping [POSPAY:...] notes fallback only when treasury_account_id IS NULL).
-- Safe, idempotent, re-runnable.
-- =============================================================================

DO $$
DECLARE
  v_schema TEXT;
  v_schemas TEXT[];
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

    -- 1. Add nullable FK sales_invoices.treasury_account_id
    EXECUTE format(
      'ALTER TABLE %I.sales_invoices ADD COLUMN IF NOT EXISTS treasury_account_id UUID REFERENCES %I.treasury_accounts(id) ON DELETE SET NULL',
      v_schema, v_schema
    );
    EXECUTE format(
      'CREATE INDEX IF NOT EXISTS idx_sales_invoices_org_treasury ON %I.sales_invoices (organization_id, treasury_account_id) WHERE treasury_account_id IS NOT NULL',
      v_schema
    );

    -- 2. Update _erp_sync_balances to prefer sales_invoices.treasury_account_id over notes fallback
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

        -- Sync treasury_accounts.balance from cash/bank ledger lines
        -- Uses explicit [SUB:treas_<id>], then sales_invoices.treasury_account_id column,
        -- keeping [POSPAY:...] notes JSON only as a fallback when treasury_account_id IS NULL.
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
                            COALESCE(
                              (SELECT t_col.id
                                 FROM sales_invoices si
                                 JOIN treasury_accounts t_col ON t_col.id = si.treasury_account_id AND t_col.organization_id = je.organization_id
                                WHERE si.id = je.reference_id
                                  AND (t_col.gl_account_id IS NULL OR t_col.gl_account_id = jl.account_id
                                       OR NOT EXISTS (SELECT 1 FROM treasury_accounts t_alt WHERE t_alt.organization_id = je.organization_id AND t_alt.gl_account_id = jl.account_id))
                                LIMIT 1),
                              (SELECT t_si.id
                                 FROM sales_invoices si
                                 JOIN treasury_accounts t_si ON t_si.organization_id = je.organization_id
                                WHERE si.id = je.reference_id
                                  AND si.treasury_account_id IS NULL
                                  AND position('"treasuryAccountId":"' || t_si.id::text || '"' IN COALESCE(si.notes, '')) > 0
                                  AND (t_si.gl_account_id IS NULL OR t_si.gl_account_id = jl.account_id)
                                ORDER BY CASE WHEN t_si.gl_account_id = jl.account_id THEN 0 ELSE 1 END ASC
                                LIMIT 1)
                            )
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

    -- 3. Update post_sales_invoice to store & return sales_invoices.treasury_account_id
    EXECUTE format($f$
      CREATE OR REPLACE FUNCTION %I.post_sales_invoice(
        p_payload JSONB,
        p_actor_user_id UUID DEFAULT NULL
      ) RETURNS JSONB
      LANGUAGE plpgsql
      SET search_path = %I, pg_temp
      AS $b$
      DECLARE
        v_org_id UUID := COALESCE(NULLIF(p_payload->>'organizationId', '')::uuid, (SELECT id FROM organizations LIMIT 1));
        v_branch_id UUID := NULLIF(p_payload->>'branchId', '')::uuid;
        v_wh_id UUID := NULLIF(p_payload->>'warehouseId', '')::uuid;
        v_req_id UUID := NULLIF(COALESCE(p_payload->>'clientRequestId', p_payload->>'client_request_id'), '')::uuid;
        v_inv_id UUID := NULLIF(p_payload->>'id', '')::uuid;
        v_is_update BOOLEAN := FALSE;
        v_cust_id UUID := NULLIF(p_payload->>'customerId', '')::uuid;
        v_rep_id UUID := NULLIF(p_payload->>'salesRepId', '')::uuid;
        v_pos_shift_id UUID := NULLIF(COALESCE(p_payload->>'posShiftId', p_payload->>'shiftId'), '')::uuid;
        v_is_pos BOOLEAN := (
          COALESCE((p_payload->>'isPos')::boolean, FALSE)
          OR LOWER(COALESCE(p_payload->>'source', '')) = 'pos'
          OR v_pos_shift_id IS NOT NULL
        );
        v_inv_type VARCHAR(50);
        v_existing RECORD;
        v_existing_was_quot BOOLEAN := FALSE;
        v_allow_neg_stock BOOLEAN := FALSE;
        v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
        v_due_date DATE := COALESCE(NULLIF(p_payload->>'dueDate', '')::date, v_date);
        v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
        v_prefix VARCHAR(20);
        v_inv_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'invoiceNumber', ''));
        v_cust_name VARCHAR(255);
        v_cust_tax VARCHAR(100);
        v_rep_name VARCHAR(255) := NULLIF(p_payload->>'salesRepName', '');
        v_pay_method VARCHAR(20) := NULLIF(LOWER(BTRIM(COALESCE(p_payload->>'paymentMethod', ''))), '');
        v_cash_tr_id UUID := NULLIF(p_payload->>'treasuryAccountId', '')::uuid;
        v_card_tr_id UUID := NULLIF(p_payload->>'cardTreasuryId', '')::uuid;
        v_req_splits JSONB := p_payload->'paymentSplits';
        v_splits JSONB := '[]'::jsonb;
        v_split_sum NUMERIC(18,2) := 0;
        v_subtotal NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'subtotal')::numeric, 0), 2);
        v_disc_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'discountTotal')::numeric, 0), 2);
        v_tax_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'taxTotal')::numeric, 0), 2);
        v_grand_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'grandTotal')::numeric, 0), 2);
        v_req_paid NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'paidAmount')::numeric, 0), 2);
        v_req_due NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'dueAmount')::numeric, 0), 2);
        v_req_status VARCHAR(30) := COALESCE(NULLIF(p_payload->>'status', ''), 'unpaid');
        v_initial_paid NUMERIC(18,2) := 0;
        v_paid_amt NUMERIC(18,2) := 0;
        v_due_amt NUMERIC(18,2) := 0;
        v_final_status VARCHAR(30) := 'unpaid';
        v_tr_ids UUID[] := ARRAY[]::UUID[];
        v_primary_tr_id UUID := NULL;
        v_tr_id UUID;
        v_default_cash_tr UUID;
        v_default_bank_tr UUID;
        v_eff_paid NUMERIC(18,2);
        v_eff_due NUMERIC(18,2);
        v_explicit_cash_card BOOLEAN;
        v_sp JSONB;
        v_raw_notes TEXT := COALESCE(p_payload->>'notes', '');
        v_tagged_notes TEXT;
        v_pay_meta JSONB;
        v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
        v_inv_rec RECORD;
        v_prev_item RECORD;
        v_req_item RECORD;
        v_prod_rec RECORD;
        v_curr_qty NUMERIC;
        v_prev_qty NUMERIC;
        v_avail_qty NUMERIC;
        v_item_rows JSONB := '[]'::jsonb;
        v_it JSONB;
        v_it_id UUID;
        v_it_prod_id UUID;
        v_it_wh_id UUID;
        v_it_qty NUMERIC;
        v_it_price NUMERIC(18,2);
        v_it_cost NUMERIC(18,2);
        v_it_disc_pct NUMERIC(5,2);
        v_it_disc_amt NUMERIC(18,2);
        v_it_tax_rate NUMERIC(5,2);
        v_it_tax_amt NUMERIC(18,2);
        v_it_total NUMERIC(18,2);
        v_total_cogs NUMERIC(18,2) := 0;
        v_net_amount NUMERIC(18,2);
        v_je_id UUID;
        v_je_num VARCHAR(100);
        v_ar_acc RECORD;
        v_sales_acc RECORD;
        v_vat_acc RECORD;
        v_cogs_acc RECORD;
        v_inv_acc RECORD;
        v_gl_acc RECORD;
        v_gl_found BOOLEAN := FALSE;
        v_existing_json JSONB := NULL;
        v_recomputed JSONB;
        v_tr_gl_id UUID;
        v_tr_type VARCHAR(30);
        v_pair RECORD;
      BEGIN
        IF v_req_id IS NOT NULL AND v_inv_id IS NULL THEN
          SELECT * INTO v_existing FROM sales_invoices WHERE organization_id = v_org_id AND client_request_id = v_req_id;
          IF FOUND THEN
            RETURN jsonb_build_object(
              'success', true, 'idempotent', true,
              'data', jsonb_build_object(
                'id', v_existing.id, 'organizationId', v_existing.organization_id, 'branchId', v_existing.branch_id,
                'invoiceNumber', v_existing.invoice_number, 'date', v_existing.date, 'dueDate', v_existing.due_date,
                'customerId', v_existing.customer_id, 'customerName', v_existing.customer_name,
                'warehouseId', v_existing.warehouse_id, 'posShiftId', v_existing.pos_shift_id,
                'treasuryAccountId', v_existing.treasury_account_id,
                'status', v_existing.status, 'subtotal', v_existing.subtotal, 'discountTotal', v_existing.discount_total,
                'taxTotal', v_existing.tax_total, 'grandTotal', v_existing.grand_total,
                'paidAmount', v_existing.paid_amount, 'returnedAmount', COALESCE(v_existing.returned_amount, 0),
                'initialPaidAmount', COALESCE(v_existing.initial_paid_amount, 0), 'dueAmount', v_existing.due_amount
              )
            );
          END IF;
        END IF;

        IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
        IF v_wh_id IS NULL THEN SELECT id INTO v_wh_id FROM warehouses WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;
        SELECT COALESCE(allow_negative_stock, FALSE) INTO v_allow_neg_stock FROM organizations WHERE id = v_org_id;

        IF v_inv_id IS NOT NULL THEN
          SELECT * INTO v_existing FROM sales_invoices WHERE id = v_inv_id;
          IF FOUND THEN
            v_is_update := TRUE;
            IF position('[TYPE:quotation]' IN COALESCE(v_existing.notes, '')) > 0 THEN
              v_existing_was_quot := TRUE;
            END IF;
          END IF;
        END IF;

        v_inv_type := COALESCE(
          NULLIF(p_payload->>'invoiceType', ''),
          CASE WHEN v_existing_was_quot THEN 'quotation' ELSE 'tax_invoice' END
        );

        IF v_inv_type <> 'quotation' THEN
          PERFORM _erp_assert_open_period(v_org_id, v_date);
        END IF;

        IF v_is_pos AND v_inv_type <> 'quotation' THEN
          IF v_pos_shift_id IS NULL AND v_is_update THEN
            v_pos_shift_id := v_existing.pos_shift_id;
          END IF;
          IF v_pos_shift_id IS NOT NULL THEN
            SELECT id INTO v_pos_shift_id FROM pos_shifts
             WHERE organization_id = v_org_id AND id = v_pos_shift_id AND status = 'open';
          END IF;
          IF v_pos_shift_id IS NULL THEN
            SELECT id INTO v_pos_shift_id FROM pos_shifts
             WHERE organization_id = v_org_id AND status = 'open'
             ORDER BY opened_at DESC LIMIT 1;
          END IF;
          IF v_pos_shift_id IS NULL THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'POS_SHIFT_REQUIRED';
          END IF;
        END IF;

        IF v_cust_id IS NULL THEN
          SELECT id INTO v_cust_id FROM customers WHERE organization_id = v_org_id AND code = 'CUST-POS' LIMIT 1;
          IF v_cust_id IS NULL THEN
            INSERT INTO customers (
              id, organization_id, code, name_ar, name_en, mobile, city, credit_limit, payment_terms_days, opening_balance, current_balance, status
            ) VALUES (
              gen_random_uuid(), v_org_id, 'CUST-POS', 'عميل نقدي عام (نقاط البيع)', 'Walk-in Cash Customer',
              '+20 100 0000000', 'القاهرة', 0, 0, 0, 0, 'active'
            ) RETURNING id INTO v_cust_id;
          END IF;
        END IF;
        SELECT name_ar, COALESCE(tax_number, '') INTO v_cust_name, v_cust_tax FROM customers WHERE id = v_cust_id;
        v_cust_name := COALESCE(NULLIF(p_payload->>'customerName', ''), v_cust_name, 'عميل نقدي');
        v_cust_tax := COALESCE(NULLIF(p_payload->>'customerTaxNumber', ''), v_cust_tax, '');

        IF v_rep_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id = v_rep_id) THEN
          v_rep_id := NULL;
        END IF;

        SELECT id INTO v_default_cash_tr FROM treasury_accounts WHERE organization_id = v_org_id AND type IN ('cash', 'cash_box') ORDER BY is_default DESC, created_at ASC LIMIT 1;
        SELECT id INTO v_default_bank_tr FROM treasury_accounts WHERE organization_id = v_org_id AND type IN ('bank', 'bank_account') ORDER BY is_default DESC, created_at ASC LIMIT 1;

        IF v_req_splits IS NOT NULL AND jsonb_typeof(v_req_splits) = 'array' AND jsonb_array_length(v_req_splits) > 0 THEN
          FOR v_sp IN SELECT * FROM jsonb_array_elements(v_req_splits) LOOP
            IF ROUND(COALESCE((v_sp->>'amount')::numeric, 0), 2) <= 0 THEN CONTINUE; END IF;
            IF v_sp->>'method' IN ('cash', 'card') THEN
              v_tr_id := COALESCE(
                NULLIF(v_sp->>'treasuryAccountId', '')::uuid,
                CASE WHEN v_sp->>'method' = 'card' THEN COALESCE(v_card_tr_id, v_default_bank_tr, v_default_cash_tr)
                     ELSE COALESCE(v_cash_tr_id, v_default_cash_tr) END
              );
              v_splits := v_splits || jsonb_build_object(
                'method', v_sp->>'method',
                'amount', ROUND((v_sp->>'amount')::numeric, 2),
                'treasuryAccountId', v_tr_id
              );
              IF v_tr_id IS NOT NULL THEN v_tr_ids := array_append(v_tr_ids, v_tr_id); END IF;
            ELSE
              v_splits := v_splits || jsonb_build_object('method', 'credit', 'amount', ROUND((v_sp->>'amount')::numeric, 2));
            END IF;
            v_split_sum := ROUND((v_split_sum + ROUND((v_sp->>'amount')::numeric, 2))::numeric, 2);
          END LOOP;

          IF jsonb_array_length(v_splits) > 0 AND ABS(v_split_sum - v_grand_total) > 0.05 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_SPLIT_TOTAL',
              DETAIL = jsonb_build_object('splitSum', v_split_sum, 'grandTotal', v_grand_total)::text;
          END IF;
          IF jsonb_array_length(v_splits) = 1 THEN
            v_pay_method := v_splits->0->>'method';
          ELSIF jsonb_array_length(v_splits) > 1 THEN
            v_pay_method := 'split';
          END IF;
        END IF;

        IF jsonb_array_length(v_splits) = 0 THEN
          v_eff_paid := LEAST(v_grand_total, GREATEST(0, v_req_paid));
          v_explicit_cash_card := (v_pay_method IN ('cash', 'card')) AND v_req_due <= 0.005;
          IF (v_req_status = 'paid' OR v_explicit_cash_card) AND v_eff_paid <= 0 THEN
            v_eff_paid := v_grand_total;
          END IF;
          v_eff_due := GREATEST(0, ROUND((v_grand_total - v_eff_paid)::numeric, 2));

          IF v_pay_method = 'cash' OR ((v_req_status IN ('paid', 'partially_paid')) AND v_eff_paid > 0 AND COALESCE(v_pay_method, '') NOT IN ('card', 'credit')) THEN
            v_tr_id := COALESCE(v_cash_tr_id, v_default_cash_tr);
            IF v_eff_paid > 0 THEN
              v_splits := v_splits || jsonb_build_object('method', 'cash', 'amount', v_eff_paid, 'treasuryAccountId', v_tr_id);
              IF v_tr_id IS NOT NULL THEN v_tr_ids := array_append(v_tr_ids, v_tr_id); END IF;
            END IF;
            IF v_eff_due > 0.005 THEN
              v_splits := v_splits || jsonb_build_object('method', 'credit', 'amount', v_eff_due);
              v_pay_method := 'split';
            ELSE
              v_pay_method := 'cash';
            END IF;
          ELSIF v_pay_method = 'card' THEN
            v_tr_id := COALESCE(v_card_tr_id, v_cash_tr_id, v_default_bank_tr, v_default_cash_tr);
            IF v_eff_paid > 0 THEN
              v_splits := v_splits || jsonb_build_object('method', 'card', 'amount', v_eff_paid, 'treasuryAccountId', v_tr_id);
              IF v_tr_id IS NOT NULL THEN v_tr_ids := array_append(v_tr_ids, v_tr_id); END IF;
            END IF;
            IF v_eff_due > 0.005 THEN
              v_splits := v_splits || jsonb_build_object('method', 'credit', 'amount', v_eff_due);
              v_pay_method := 'split';
            ELSE
              v_pay_method := 'card';
            END IF;
          ELSE
            v_pay_method := 'credit';
            IF v_grand_total > 0 THEN
              v_splits := jsonb_build_array(jsonb_build_object('method', 'credit', 'amount', v_grand_total));
            END IF;
          END IF;
        END IF;

        SELECT COALESCE(SUM(ROUND((x->>'amount')::numeric, 2)), 0) INTO v_initial_paid
          FROM jsonb_array_elements(v_splits) x
         WHERE x->>'method' IN ('cash', 'card');
        IF v_inv_type = 'quotation' THEN
          v_initial_paid := 0;
        ELSE
          v_initial_paid := LEAST(v_grand_total, GREATEST(0, v_initial_paid));
        END IF;

        IF v_inv_type <> 'quotation' AND v_initial_paid > 0 AND array_length(v_tr_ids, 1) > 0 THEN
          v_primary_tr_id := v_tr_ids[1];
        ELSE
          v_primary_tr_id := NULL;
        END IF;

        v_prefix := CASE WHEN v_inv_type = 'quotation' THEN 'QUOT' WHEN v_is_pos THEN 'POS' ELSE 'INV' END;
        IF v_is_update THEN
          IF v_inv_num = '' THEN v_inv_num := v_existing.invoice_number; END IF;
        ELSE
          v_inv_num := _erp_resolve_doc_number(v_org_id, v_prefix, v_fiscal_year, v_inv_num);
        END IF;

        IF array_length(v_tr_ids, 1) > 0 THEN
          PERFORM id FROM treasury_accounts WHERE id = ANY(v_tr_ids) ORDER BY id FOR UPDATE;
        END IF;

        IF v_is_update THEN
          SELECT * INTO v_existing FROM sales_invoices WHERE id = v_inv_id FOR UPDATE;
          v_existing_json := to_jsonb(v_existing);
        END IF;

        IF v_inv_type <> 'quotation' AND jsonb_typeof(p_payload->'items') = 'array' THEN
          FOR v_pair IN
            SELECT DISTINCT
                   (x->>'productId')::uuid AS pid,
                   COALESCE(NULLIF(x->>'warehouseId', '')::uuid, v_wh_id) AS wid
              FROM jsonb_array_elements(p_payload->'items') x
             WHERE NULLIF(x->>'productId', '') IS NOT NULL
             ORDER BY 1, 2
          LOOP
            PERFORM id FROM products WHERE id = v_pair.pid FOR UPDATE;
            INSERT INTO product_warehouse_stock (product_id, warehouse_id, quantity)
            VALUES (v_pair.pid, v_pair.wid, 0)
            ON CONFLICT (product_id, warehouse_id) DO NOTHING;
            PERFORM quantity FROM product_warehouse_stock
             WHERE product_id = v_pair.pid AND warehouse_id = v_pair.wid FOR UPDATE;
          END LOOP;

          IF NOT v_allow_neg_stock THEN
            FOR v_req_item IN
              SELECT (x->>'productId')::uuid AS pid,
                     COALESCE(NULLIF(x->>'warehouseId', '')::uuid, v_wh_id) AS wid,
                     MAX(COALESCE(NULLIF(x->>'productName', ''), 'صنف')) AS pname,
                     SUM(COALESCE((x->>'quantity')::numeric, 0)) AS req_qty
                FROM jsonb_array_elements(p_payload->'items') x
               WHERE NULLIF(x->>'productId', '') IS NOT NULL
               GROUP BY 1, 2
               ORDER BY 1, 2
            LOOP
              SELECT COALESCE(quantity, 0) INTO v_curr_qty FROM product_warehouse_stock
               WHERE product_id = v_req_item.pid AND warehouse_id = v_req_item.wid;
              v_prev_qty := 0;
              IF v_is_update AND NOT v_existing_was_quot THEN
                SELECT COALESCE(SUM(quantity), 0) INTO v_prev_qty FROM sales_invoice_items
                 WHERE sales_invoice_id = v_existing.id AND product_id = v_req_item.pid AND warehouse_id = v_req_item.wid;
              END IF;
              v_avail_qty := COALESCE(v_curr_qty, 0) + COALESCE(v_prev_qty, 0);
              IF v_req_item.req_qty > v_avail_qty + 0.0001 THEN
                RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INSUFFICIENT_STOCK',
                  DETAIL = jsonb_build_object(
                    'productId', v_req_item.pid, 'productName', v_req_item.pname,
                    'requested', v_req_item.req_qty, 'available', v_avail_qty
                  )::text;
              END IF;
            END LOOP;
          END IF;
        END IF;

        v_raw_notes := regexp_replace(v_raw_notes, '\[TYPE:[^\]]*\]', '', 'g');
        v_raw_notes := regexp_replace(v_raw_notes, '\[DISC:[^\]]*\]', '', 'g');
        v_raw_notes := regexp_replace(v_raw_notes, '\[SHIFT:[^\]]*\]', '', 'g');
        v_raw_notes := regexp_replace(v_raw_notes, '\[POSPAY:\{.*?\}(?:\]\[|\]\s|\s*\]|$)', ' ', 'g');
        v_raw_notes := BTRIM(v_raw_notes);

        v_pay_meta := jsonb_build_object('paymentMethod', v_pay_method, 'paymentSplits', v_splits);
        IF v_primary_tr_id IS NOT NULL THEN
          v_pay_meta := v_pay_meta || jsonb_build_object('treasuryAccountId', v_primary_tr_id);
        END IF;

        v_tagged_notes := '[TYPE:' || v_inv_type || '][DISC:' || COALESCE(NULLIF(p_payload->>'discountType', ''), 'percentage') || ':' || COALESCE((p_payload->>'discountValue')::numeric, 0)::text || ']';
        IF v_inv_type <> 'quotation' AND jsonb_array_length(v_splits) > 0 THEN
          v_tagged_notes := v_tagged_notes || '[POSPAY:' || v_pay_meta::text || ']';
        END IF;
        IF v_is_pos AND v_pos_shift_id IS NOT NULL THEN
          v_tagged_notes := v_tagged_notes || '[SHIFT:' || v_pos_shift_id::text || ']';
        END IF;
        IF v_raw_notes <> '' THEN
          v_tagged_notes := v_tagged_notes || ' ' || v_raw_notes;
        END IF;

        IF NOT v_is_update THEN
          v_paid_amt := v_initial_paid;
          v_due_amt := GREATEST(0, ROUND((v_grand_total - v_paid_amt)::numeric, 2));
          IF v_inv_type = 'quotation' THEN
            v_final_status := COALESCE(NULLIF(v_req_status, ''), 'draft');
          ELSIF v_due_amt <= 0.01 AND v_grand_total > 0 THEN
            v_final_status := 'paid';
          ELSIF v_paid_amt > 0.01 THEN
            v_final_status := 'partially_paid';
          ELSIF v_req_status = 'draft' THEN
            v_final_status := 'draft';
          ELSE
            v_final_status := 'unpaid';
          END IF;

          INSERT INTO sales_invoices (
            id, organization_id, branch_id, invoice_number, date, due_date, customer_id, customer_name,
            customer_tax_number, sales_rep_id, sales_rep_name, warehouse_id, pos_shift_id, treasury_account_id, status,
            subtotal, discount_total, tax_total, grand_total, paid_amount, returned_amount, initial_paid_amount, due_amount,
            notes, created_by, client_request_id
          ) VALUES (
            COALESCE(v_inv_id, gen_random_uuid()), v_org_id, v_branch_id, v_inv_num, v_date, v_due_date, v_cust_id, v_cust_name,
            NULLIF(v_cust_tax, ''), v_rep_id, v_rep_name, v_wh_id,
            CASE WHEN v_is_pos AND v_inv_type <> 'quotation' THEN v_pos_shift_id ELSE NULL END,
            v_primary_tr_id,
            v_final_status, v_subtotal, v_disc_total, v_tax_total, v_grand_total,
            v_paid_amt, 0, v_initial_paid, v_due_amt, v_tagged_notes, v_actor_name, v_req_id
          ) RETURNING * INTO v_inv_rec;
        ELSE
          IF NOT v_existing_was_quot AND v_inv_type <> 'quotation' THEN
            FOR v_prev_item IN SELECT product_id, warehouse_id, quantity FROM sales_invoice_items WHERE sales_invoice_id = v_existing.id LOOP
              IF v_prev_item.product_id IS NOT NULL AND v_prev_item.warehouse_id IS NOT NULL THEN
                UPDATE product_warehouse_stock
                   SET quantity = quantity + COALESCE(v_prev_item.quantity, 0)
                 WHERE product_id = v_prev_item.product_id AND warehouse_id = v_prev_item.warehouse_id;
              END IF;
            END LOOP;
          END IF;
          DELETE FROM sales_invoice_items WHERE sales_invoice_id = v_existing.id;
          DELETE FROM stock_movements WHERE reference_id = v_existing.id;
          DELETE FROM journal_entries WHERE reference_id = v_existing.id;

          UPDATE sales_invoices SET
            date = v_date, due_date = v_due_date, customer_id = v_cust_id, customer_name = v_cust_name,
            customer_tax_number = NULLIF(v_cust_tax, ''), sales_rep_id = v_rep_id, sales_rep_name = v_rep_name,
            warehouse_id = v_wh_id, treasury_account_id = v_primary_tr_id,
            initial_paid_amount = v_initial_paid,
            subtotal = v_subtotal, discount_total = v_disc_total,
            tax_total = v_tax_total, grand_total = v_grand_total, notes = v_tagged_notes
           WHERE id = v_existing.id
           RETURNING * INTO v_inv_rec;
        END IF;

        IF jsonb_typeof(p_payload->'items') = 'array' THEN
          FOR v_it IN SELECT * FROM jsonb_array_elements(p_payload->'items') LOOP
            v_it_id := COALESCE(NULLIF(v_it->>'id', '')::uuid, gen_random_uuid());
            v_it_prod_id := NULLIF(COALESCE(v_it->>'productId', v_it->>'product_id'), '')::uuid;
            v_it_wh_id := COALESCE(NULLIF(COALESCE(v_it->>'warehouseId', v_it->>'warehouse_id'), '')::uuid, v_wh_id);
            v_it_qty := COALESCE((v_it->>'quantity')::numeric, 1);
            v_it_price := ROUND(COALESCE((v_it->>'unitPrice')::numeric, (v_it->>'unit_price')::numeric, 0), 2);
            SELECT cost_price, name_ar INTO v_prod_rec FROM products WHERE id = v_it_prod_id;
            v_it_cost := ROUND(COALESCE((v_it->>'costPrice')::numeric, (v_it->>'cost_price')::numeric, v_prod_rec.cost_price, 0), 2);
            v_it_disc_pct := ROUND(COALESCE((v_it->>'discountPercent')::numeric, (v_it->>'discount_percent')::numeric, 0), 2);
            v_it_disc_amt := ROUND(COALESCE((v_it->>'discountAmount')::numeric, (v_it->>'discount_amount')::numeric, 0), 2);
            v_it_tax_amt := ROUND(COALESCE((v_it->>'taxAmount')::numeric, (v_it->>'tax_amount')::numeric, 0), 2);
            v_it_tax_rate := CASE WHEN v_it_tax_amt = 0 THEN 0 ELSE ROUND(COALESCE((v_it->>'taxRate')::numeric, (v_it->>'tax_rate')::numeric, 14), 2) END;
            v_it_total := ROUND(COALESCE((v_it->>'total')::numeric, 0), 2);

            INSERT INTO sales_invoice_items (
              id, sales_invoice_id, product_id, product_name, warehouse_id,
              quantity, unit_price, cost_price, discount_percent, discount_amount, tax_rate, tax_amount, total
            ) VALUES (
              v_it_id, v_inv_rec.id, v_it_prod_id,
              COALESCE(NULLIF(v_it->>'productName', ''), v_prod_rec.name_ar, 'صنف'),
              v_it_wh_id, ROUND(v_it_qty)::int, v_it_price, v_it_cost, v_it_disc_pct, v_it_disc_amt, v_it_tax_rate, v_it_tax_amt, v_it_total
            );

            v_total_cogs := ROUND((v_total_cogs + ROUND((v_it_cost * v_it_qty)::numeric, 2))::numeric, 2);

            IF v_it_prod_id IS NOT NULL AND v_inv_type <> 'quotation' THEN
              INSERT INTO stock_movements (
                id, organization_id, product_id, warehouse_id, movement_type, reference_id,
                reference_number, date, quantity, unit_cost, total_cost, balance_quantity, notes
              ) VALUES (
                gen_random_uuid(), v_org_id, v_it_prod_id, v_it_wh_id, 'sales_issue', v_inv_rec.id,
                v_inv_rec.invoice_number, v_inv_rec.date, -ABS(ROUND(v_it_qty)::int), v_it_cost,
                -ABS(ROUND((v_it_cost * v_it_qty)::numeric, 2)), 0,
                '[PARTNER:customer:' || v_cust_id::text || ':' || v_cust_name || '] صرف مبيعات فاتورة ' || v_inv_rec.invoice_number
              );

              UPDATE product_warehouse_stock
                 SET quantity = quantity - ROUND(v_it_qty)::int
               WHERE product_id = v_it_prod_id AND warehouse_id = v_it_wh_id;

              PERFORM _erp_recalc_kardex(v_it_prod_id, v_it_wh_id);
            END IF;

            v_item_rows := v_item_rows || jsonb_build_object(
              'id', v_it_id, 'productId', v_it_prod_id,
              'productName', COALESCE(NULLIF(v_it->>'productName', ''), v_prod_rec.name_ar, 'صنف'),
              'warehouseId', v_it_wh_id, 'quantity', ROUND(v_it_qty)::int,
              'unitPrice', v_it_price, 'costPrice', v_it_cost,
              'taxRate', v_it_tax_rate, 'taxAmount', v_it_tax_amt, 'total', v_it_total
            );
          END LOOP;
        END IF;

        IF v_inv_type <> 'quotation' THEN
          SELECT id, code, name_ar INTO v_ar_acc    FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1102001', '1120', '1102'], 'assets');
          SELECT id, code, name_ar INTO v_sales_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['4101001', '4100', '4101'], 'revenue');
          SELECT id, code, name_ar INTO v_vat_acc   FROM _erp_resolve_leaf_account(v_org_id, ARRAY['2102002', '2103001', '2130', '2102', '2103'], 'liabilities');
          SELECT id, code, name_ar INTO v_cogs_acc  FROM _erp_resolve_leaf_account(v_org_id, ARRAY['5101001', '5100', '5101'], 'expense');
          SELECT id, code, name_ar INTO v_inv_acc   FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1103001', '1130', '1103'], 'assets');
          IF v_ar_acc.id IS NULL OR v_sales_acc.id IS NULL OR v_inv_acc.id IS NULL THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COA_ACCOUNTS_MISSING';
          END IF;

          v_je_id := gen_random_uuid();
          v_je_num := 'JV-SALES-' || v_inv_rec.invoice_number;
          v_net_amount := GREATEST(0, ROUND((v_subtotal - v_disc_total)::numeric, 2));

          INSERT INTO journal_entries (
            id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
            description, total_debit, total_credit, is_balanced, status, created_by
          ) VALUES (
            v_je_id, v_org_id, v_branch_id, v_je_num, v_inv_rec.date, 'sales_invoice', v_inv_rec.id,
            'إثبات مبيعات ومخزون فاتورة ' || v_inv_rec.invoice_number || ' للعميل ' || v_cust_name,
            ROUND((v_grand_total + v_total_cogs)::numeric, 2),
            ROUND((v_net_amount + v_tax_total + v_total_cogs)::numeric, 2),
            true, 'posted', v_actor_name
          );

          FOR v_sp IN SELECT * FROM jsonb_array_elements(v_splits) LOOP
            IF ROUND(COALESCE((v_sp->>'amount')::numeric, 0), 2) <= 0 THEN CONTINUE; END IF;
            IF v_sp->>'method' IN ('cash', 'card') THEN
              v_tr_id := NULLIF(v_sp->>'treasuryAccountId', '')::uuid;
              v_tr_gl_id := NULL;
              IF v_tr_id IS NOT NULL THEN
                SELECT gl_account_id, type INTO v_tr_gl_id, v_tr_type FROM treasury_accounts WHERE id = v_tr_id;
              END IF;
              v_gl_found := FALSE;
              IF v_tr_gl_id IS NOT NULL THEN
                SELECT id, code, name_ar INTO v_gl_acc FROM accounts a WHERE a.id = v_tr_gl_id
                   AND NOT EXISTS (
                     SELECT 1 FROM accounts c
                      WHERE c.id <> a.id
                        AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
                   );
                v_gl_found := FOUND;
              END IF;
              IF NOT v_gl_found THEN
                IF v_sp->>'method' = 'card' THEN
                  SELECT id, code, name_ar INTO v_gl_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101002', '1115'], 'assets');
                ELSE
                  SELECT id, code, name_ar INTO v_gl_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101001', '1110'], 'assets');
                END IF;
              END IF;
              INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
              VALUES (
                gen_random_uuid(), v_je_id, v_gl_acc.id, v_gl_acc.code, v_gl_acc.name_ar,
                ROUND((v_sp->>'amount')::numeric, 2), 0,
                COALESCE('[SUB:treas_' || v_tr_id::text || '] ', '') ||
                (CASE WHEN v_sp->>'method' = 'card' THEN 'تحصيل شبكة/بطاقة فاتورة مبيعات ' ELSE 'تحصيل نقدي فاتورة مبيعات ' END) ||
                v_inv_rec.invoice_number || ' - ' || v_cust_name
              );
            ELSE
              INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
              VALUES (
                gen_random_uuid(), v_je_id, v_ar_acc.id, v_ar_acc.code, v_ar_acc.name_ar,
                ROUND((v_sp->>'amount')::numeric, 2), 0,
                '[SUB:cust_' || v_cust_id::text || '] استحقاق فاتورة مبيعات ' || v_inv_rec.invoice_number || ' - ' || v_cust_name
              );
            END IF;
          END LOOP;

          INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
          VALUES (
            gen_random_uuid(), v_je_id, v_sales_acc.id, v_sales_acc.code, v_sales_acc.name_ar,
            0, v_net_amount, 'إيراد مبيعات بضاعة صافي فاتورة ' || v_inv_rec.invoice_number
          );

          IF v_tax_total > 0 AND v_vat_acc.id IS NOT NULL THEN
            INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
            VALUES (
              gen_random_uuid(), v_je_id, v_vat_acc.id, v_vat_acc.code, v_vat_acc.name_ar,
              0, v_tax_total, 'ضريبة القيمة المضافة المستحقة (مخرجات) فاتورة ' || v_inv_rec.invoice_number
            );
          END IF;

          IF v_total_cogs > 0 AND v_cogs_acc.id IS NOT NULL THEN
            INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
            VALUES
              (gen_random_uuid(), v_je_id, v_cogs_acc.id, v_cogs_acc.code, v_cogs_acc.name_ar,
               v_total_cogs, 0, 'إثبات تكلفة البضاعة المباعة (COGS) فاتورة ' || v_inv_rec.invoice_number),
              (gen_random_uuid(), v_je_id, v_inv_acc.id, v_inv_acc.code, v_inv_acc.name_ar,
               0, v_total_cogs, 'صرف مخزون بضاعة فاتورة ' || v_inv_rec.invoice_number);
          END IF;

          IF COALESCE((p_payload->>'__injectFailureAfterJournal')::boolean, FALSE) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'TEST_INJECTED_FAILURE';
          END IF;

          IF v_is_update THEN
            v_recomputed := _erp_recompute_invoice('sales', v_inv_rec.id);
            SELECT * INTO v_inv_rec FROM sales_invoices WHERE id = v_inv_rec.id;
          END IF;

          PERFORM _erp_sync_balances(v_org_id);
        END IF;

        PERFORM _erp_write_audit_log(
          v_org_id, p_actor_user_id, v_actor_name,
          CASE WHEN v_is_update THEN 'update' WHEN v_inv_type = 'quotation' THEN 'create' ELSE 'post' END,
          'sales_invoice', v_inv_rec.id::text,
          (CASE WHEN v_inv_type = 'quotation' THEN 'عرض سعر' ELSE 'فاتورة مبيعات' END) || ' رقم ' || v_inv_rec.invoice_number || ' — ' || v_cust_name || ' (' || v_inv_rec.grand_total::text || ')',
          v_existing_json,
          to_jsonb(v_inv_rec)
        );

        RETURN jsonb_build_object(
          'success', true,
          'data', jsonb_build_object(
            'id', v_inv_rec.id, 'organizationId', v_inv_rec.organization_id, 'branchId', v_inv_rec.branch_id,
            'invoiceType', v_inv_type, 'invoiceNumber', v_inv_rec.invoice_number,
            'date', v_inv_rec.date, 'dueDate', v_inv_rec.due_date,
            'customerId', v_inv_rec.customer_id, 'customerName', v_inv_rec.customer_name,
            'customerTaxNumber', COALESCE(v_inv_rec.customer_tax_number, ''),
            'salesRepId', v_inv_rec.sales_rep_id, 'salesRepName', COALESCE(v_inv_rec.sales_rep_name, ''),
            'warehouseId', v_inv_rec.warehouse_id, 'posShiftId', v_inv_rec.pos_shift_id,
            'treasuryAccountId', v_inv_rec.treasury_account_id,
            'status', v_inv_rec.status, 'paymentMethod', v_pay_method, 'paymentSplits', v_splits,
            'items', v_item_rows, 'subtotal', v_inv_rec.subtotal, 'discountTotal', v_inv_rec.discount_total,
            'taxTotal', v_inv_rec.tax_total, 'grandTotal', v_inv_rec.grand_total,
            'paidAmount', v_inv_rec.paid_amount, 'returnedAmount', COALESCE(v_inv_rec.returned_amount, 0),
            'initialPaidAmount', COALESCE(v_inv_rec.initial_paid_amount, 0),
            'dueAmount', v_inv_rec.due_amount, 'notes', v_raw_notes, 'createdAt', v_inv_rec.created_at
          )
        );
      END;
      $b$;
    $f$, v_schema, v_schema);

    EXECUTE format('REVOKE ALL ON FUNCTION %I._erp_sync_balances(uuid) FROM PUBLIC', v_schema);
    EXECUTE format('REVOKE ALL ON FUNCTION %I.post_sales_invoice(jsonb, uuid) FROM PUBLIC', v_schema);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %I._erp_sync_balances(uuid) FROM anon', v_schema);
      EXECUTE format('REVOKE ALL ON FUNCTION %I.post_sales_invoice(jsonb, uuid) FROM anon', v_schema);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %I._erp_sync_balances(uuid) FROM authenticated', v_schema);
      EXECUTE format('REVOKE ALL ON FUNCTION %I.post_sales_invoice(jsonb, uuid) FROM authenticated', v_schema);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I._erp_sync_balances(uuid) TO service_role', v_schema);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I.post_sales_invoice(jsonb, uuid) TO service_role', v_schema);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I._erp_sync_balances(uuid) TO postgres', v_schema);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I.post_sales_invoice(jsonb, uuid) TO postgres', v_schema);
    END IF;
  END LOOP;
END $$;
