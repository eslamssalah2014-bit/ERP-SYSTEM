-- Migration v00011: Business Rules, Sequential Document Counters, Money Precision (numeric(18,2)), and POS Shifts

-- 1. Organization Business Policy Columns
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS allow_negative_stock BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS allow_negative_treasury BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. POS Shifts Table (Enforces open shift requirement before POS sales)
CREATE TABLE IF NOT EXISTS pos_shifts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  treasury_account_id UUID REFERENCES treasury_accounts(id) ON DELETE SET NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  user_name VARCHAR(255),
  opening_balance NUMERIC(18, 2) NOT NULL DEFAULT 0,
  closing_balance NUMERIC(18, 2),
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  notes TEXT,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pos_shifts_org_status ON pos_shifts (organization_id, status);

-- 3. Standardize Money Columns to Exact NUMERIC(18,2)
ALTER TABLE products
  ALTER COLUMN cost_price TYPE NUMERIC(18, 2) USING ROUND(COALESCE(cost_price, 0)::numeric, 2),
  ALTER COLUMN selling_price TYPE NUMERIC(18, 2) USING ROUND(COALESCE(selling_price, 0)::numeric, 2);

ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS opening_balance NUMERIC(18, 2) NOT NULL DEFAULT 0;
ALTER TABLE customers
  ALTER COLUMN opening_balance TYPE NUMERIC(18, 2) USING ROUND(COALESCE(opening_balance, 0)::numeric, 2),
  ALTER COLUMN current_balance TYPE NUMERIC(18, 2) USING ROUND(COALESCE(current_balance, 0)::numeric, 2);

ALTER TABLE suppliers
  ADD COLUMN IF NOT EXISTS opening_balance NUMERIC(18, 2) NOT NULL DEFAULT 0;
ALTER TABLE suppliers
  ALTER COLUMN opening_balance TYPE NUMERIC(18, 2) USING ROUND(COALESCE(opening_balance, 0)::numeric, 2),
  ALTER COLUMN current_balance TYPE NUMERIC(18, 2) USING ROUND(COALESCE(current_balance, 0)::numeric, 2);

ALTER TABLE treasury_accounts
  ALTER COLUMN balance TYPE NUMERIC(18, 2) USING ROUND(COALESCE(balance, 0)::numeric, 2);

ALTER TABLE accounts
  ALTER COLUMN balance TYPE NUMERIC(18, 2) USING ROUND(COALESCE(balance, 0)::numeric, 2);

ALTER TABLE sales_invoices
  ALTER COLUMN subtotal TYPE NUMERIC(18, 2) USING ROUND(COALESCE(subtotal, 0)::numeric, 2),
  ALTER COLUMN discount_total TYPE NUMERIC(18, 2) USING ROUND(COALESCE(discount_total, 0)::numeric, 2),
  ALTER COLUMN tax_total TYPE NUMERIC(18, 2) USING ROUND(COALESCE(tax_total, 0)::numeric, 2),
  ALTER COLUMN grand_total TYPE NUMERIC(18, 2) USING ROUND(COALESCE(grand_total, 0)::numeric, 2),
  ALTER COLUMN paid_amount TYPE NUMERIC(18, 2) USING ROUND(COALESCE(paid_amount, 0)::numeric, 2),
  ALTER COLUMN due_amount TYPE NUMERIC(18, 2) USING ROUND(COALESCE(due_amount, 0)::numeric, 2);

ALTER TABLE sales_invoice_items
  ALTER COLUMN unit_price TYPE NUMERIC(18, 2) USING ROUND(COALESCE(unit_price, 0)::numeric, 2),
  ALTER COLUMN cost_price TYPE NUMERIC(18, 2) USING ROUND(COALESCE(cost_price, 0)::numeric, 2),
  ALTER COLUMN discount_amount TYPE NUMERIC(18, 2) USING ROUND(COALESCE(discount_amount, 0)::numeric, 2),
  ALTER COLUMN tax_amount TYPE NUMERIC(18, 2) USING ROUND(COALESCE(tax_amount, 0)::numeric, 2),
  ALTER COLUMN total TYPE NUMERIC(18, 2) USING ROUND(COALESCE(total, 0)::numeric, 2);

ALTER TABLE purchase_invoices
  ALTER COLUMN subtotal TYPE NUMERIC(18, 2) USING ROUND(COALESCE(subtotal, 0)::numeric, 2),
  ALTER COLUMN discount_total TYPE NUMERIC(18, 2) USING ROUND(COALESCE(discount_total, 0)::numeric, 2),
  ALTER COLUMN tax_total TYPE NUMERIC(18, 2) USING ROUND(COALESCE(tax_total, 0)::numeric, 2),
  ALTER COLUMN grand_total TYPE NUMERIC(18, 2) USING ROUND(COALESCE(grand_total, 0)::numeric, 2),
  ALTER COLUMN paid_amount TYPE NUMERIC(18, 2) USING ROUND(COALESCE(paid_amount, 0)::numeric, 2),
  ALTER COLUMN due_amount TYPE NUMERIC(18, 2) USING ROUND(COALESCE(due_amount, 0)::numeric, 2);

ALTER TABLE purchase_invoice_items
  ALTER COLUMN unit_cost TYPE NUMERIC(18, 2) USING ROUND(COALESCE(unit_cost, 0)::numeric, 2),
  ALTER COLUMN discount_amount TYPE NUMERIC(18, 2) USING ROUND(COALESCE(discount_amount, 0)::numeric, 2),
  ALTER COLUMN tax_amount TYPE NUMERIC(18, 2) USING ROUND(COALESCE(tax_amount, 0)::numeric, 2),
  ALTER COLUMN total TYPE NUMERIC(18, 2) USING ROUND(COALESCE(total, 0)::numeric, 2);

ALTER TABLE cash_receipts
  ALTER COLUMN amount TYPE NUMERIC(18, 2) USING ROUND(COALESCE(amount, 0)::numeric, 2);

ALTER TABLE cash_payments
  ALTER COLUMN amount TYPE NUMERIC(18, 2) USING ROUND(COALESCE(amount, 0)::numeric, 2);

ALTER TABLE check_records
  ALTER COLUMN amount TYPE NUMERIC(18, 2) USING ROUND(COALESCE(amount, 0)::numeric, 2);

ALTER TABLE journal_entries
  ALTER COLUMN total_debit TYPE NUMERIC(18, 2) USING ROUND(COALESCE(total_debit, 0)::numeric, 2),
  ALTER COLUMN total_credit TYPE NUMERIC(18, 2) USING ROUND(COALESCE(total_credit, 0)::numeric, 2);

ALTER TABLE journal_lines
  ALTER COLUMN debit TYPE NUMERIC(18, 2) USING ROUND(COALESCE(debit, 0)::numeric, 2),
  ALTER COLUMN credit TYPE NUMERIC(18, 2) USING ROUND(COALESCE(credit, 0)::numeric, 2);

ALTER TABLE stock_movements
  ALTER COLUMN unit_cost TYPE NUMERIC(18, 2) USING ROUND(COALESCE(unit_cost, 0)::numeric, 2),
  ALTER COLUMN total_cost TYPE NUMERIC(18, 2) USING ROUND(COALESCE(total_cost, 0)::numeric, 2);

-- 4. Sequential Document Counters per Document Type & Fiscal Year
CREATE TABLE IF NOT EXISTS document_sequences (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  prefix VARCHAR(20) NOT NULL,
  fiscal_year INT NOT NULL,
  last_number INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, prefix, fiscal_year)
);

-- Seed sequences AFTER the highest existing sequential number per (org, prefix, year)
-- Legacy random numbers like RCP-536534 (no YYYY-) are intentionally ignored & preserved untouched.
WITH existing_seq AS (
  SELECT organization_id, 'INV'::varchar AS prefix, (regexp_match(invoice_number, '^INV-(\d{4})-(\d+)$'))[1]::int AS yr, MAX((regexp_match(invoice_number, '^INV-(\d{4})-(\d+)$'))[2]::int) AS max_num
  FROM sales_invoices WHERE invoice_number ~ '^INV-\d{4}-\d+$' GROUP BY organization_id, yr
  UNION ALL
  SELECT organization_id, 'POS'::varchar, (regexp_match(invoice_number, '^POS-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(invoice_number, '^POS-(\d{4})-(\d+)$'))[2]::int)
  FROM sales_invoices WHERE invoice_number ~ '^POS-\d{4}-\d+$' GROUP BY organization_id, 3
  UNION ALL
  SELECT organization_id, 'QUOT'::varchar, (regexp_match(invoice_number, '^QUOT-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(invoice_number, '^QUOT-(\d{4})-(\d+)$'))[2]::int)
  FROM sales_invoices WHERE invoice_number ~ '^QUOT-\d{4}-\d+$' GROUP BY organization_id, 3
  UNION ALL
  SELECT organization_id, 'PINV'::varchar, (regexp_match(invoice_number, '^PINV-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(invoice_number, '^PINV-(\d{4})-(\d+)$'))[2]::int)
  FROM purchase_invoices WHERE invoice_number ~ '^PINV-\d{4}-\d+$' GROUP BY organization_id, 3
  UNION ALL
  SELECT organization_id, 'PO'::varchar, (regexp_match(invoice_number, '^PO-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(invoice_number, '^PO-(\d{4})-(\d+)$'))[2]::int)
  FROM purchase_invoices WHERE invoice_number ~ '^PO-\d{4}-\d+$' GROUP BY organization_id, 3
  UNION ALL
  SELECT organization_id, 'RCP'::varchar, (regexp_match(receipt_number, '^RCP-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(receipt_number, '^RCP-(\d{4})-(\d+)$'))[2]::int)
  FROM cash_receipts WHERE receipt_number ~ '^RCP-\d{4}-\d+$' GROUP BY organization_id, 3
  UNION ALL
  SELECT organization_id, 'PAY'::varchar, (regexp_match(payment_number, '^PAY-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(payment_number, '^PAY-(\d{4})-(\d+)$'))[2]::int)
  FROM cash_payments WHERE payment_number ~ '^PAY-\d{4}-\d+$' GROUP BY organization_id, 3
  UNION ALL
  SELECT organization_id, 'JE'::varchar, (regexp_match(entry_number, '^JE-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(entry_number, '^JE-(\d{4})-(\d+)$'))[2]::int)
  FROM journal_entries WHERE entry_number ~ '^JE-\d{4}-\d+$' GROUP BY organization_id, 3
)
INSERT INTO document_sequences (organization_id, prefix, fiscal_year, last_number, updated_at)
SELECT organization_id, prefix, yr, max_num, NOW()
FROM existing_seq
WHERE yr IS NOT NULL AND max_num IS NOT NULL
ON CONFLICT (organization_id, prefix, fiscal_year)
DO UPDATE SET last_number = GREATEST(document_sequences.last_number, EXCLUDED.last_number), updated_at = NOW();

CREATE OR REPLACE FUNCTION next_document_number(
  p_org_id UUID,
  p_prefix VARCHAR,
  p_year INT DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::INT
) RETURNS VARCHAR AS $$
DECLARE
  v_existing_max INT := 0;
  v_next INT;
  v_candidate VARCHAR;
  v_pattern TEXT := '^' || p_prefix || '-' || p_year::TEXT || '-(\d+)$';
  v_exists BOOLEAN;
BEGIN
  IF p_prefix IN ('INV', 'POS', 'QUOT') THEN
    SELECT COALESCE(MAX((regexp_match(invoice_number, v_pattern))[1]::INT), 0) INTO v_existing_max
    FROM sales_invoices WHERE organization_id = p_org_id AND invoice_number ~ v_pattern;
  ELSIF p_prefix IN ('PINV', 'PO') THEN
    SELECT COALESCE(MAX((regexp_match(invoice_number, v_pattern))[1]::INT), 0) INTO v_existing_max
    FROM purchase_invoices WHERE organization_id = p_org_id AND invoice_number ~ v_pattern;
  ELSIF p_prefix = 'RCP' THEN
    SELECT COALESCE(MAX((regexp_match(receipt_number, v_pattern))[1]::INT), 0) INTO v_existing_max
    FROM cash_receipts WHERE organization_id = p_org_id AND receipt_number ~ v_pattern;
  ELSIF p_prefix = 'PAY' THEN
    SELECT COALESCE(MAX((regexp_match(payment_number, v_pattern))[1]::INT), 0) INTO v_existing_max
    FROM cash_payments WHERE organization_id = p_org_id AND payment_number ~ v_pattern;
  ELSIF p_prefix = 'JE' THEN
    SELECT COALESCE(MAX((regexp_match(entry_number, v_pattern))[1]::INT), 0) INTO v_existing_max
    FROM journal_entries WHERE organization_id = p_org_id AND entry_number ~ v_pattern;
  END IF;

  INSERT INTO document_sequences (organization_id, prefix, fiscal_year, last_number)
  VALUES (p_org_id, p_prefix, p_year, v_existing_max + 1)
  ON CONFLICT (organization_id, prefix, fiscal_year)
  DO UPDATE SET
    last_number = GREATEST(document_sequences.last_number, v_existing_max) + 1,
    updated_at = NOW()
  RETURNING last_number INTO v_next;

  LOOP
    v_candidate := p_prefix || '-' || p_year::TEXT || '-' || LPAD(v_next::TEXT, 4, '0');
    v_exists := FALSE;
    IF p_prefix IN ('INV', 'POS', 'QUOT') THEN
      SELECT EXISTS(SELECT 1 FROM sales_invoices WHERE organization_id = p_org_id AND invoice_number = v_candidate) INTO v_exists;
    ELSIF p_prefix IN ('PINV', 'PO') THEN
      SELECT EXISTS(SELECT 1 FROM purchase_invoices WHERE organization_id = p_org_id AND invoice_number = v_candidate) INTO v_exists;
    ELSIF p_prefix = 'RCP' THEN
      SELECT EXISTS(SELECT 1 FROM cash_receipts WHERE organization_id = p_org_id AND receipt_number = v_candidate) INTO v_exists;
    ELSIF p_prefix = 'PAY' THEN
      SELECT EXISTS(SELECT 1 FROM cash_payments WHERE organization_id = p_org_id AND payment_number = v_candidate) INTO v_exists;
    ELSIF p_prefix = 'JE' THEN
      SELECT EXISTS(SELECT 1 FROM journal_entries WHERE organization_id = p_org_id AND entry_number = v_candidate) INTO v_exists;
    END IF;
    EXIT WHEN NOT v_exists;
    v_next := v_next + 1;
    UPDATE document_sequences
       SET last_number = v_next, updated_at = NOW()
     WHERE organization_id = p_org_id AND prefix = p_prefix AND fiscal_year = p_year;
  END LOOP;

  RETURN v_candidate;
END;
$$ LANGUAGE plpgsql;

-- Record schema migration metadata
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'tenant_schema_migrations') THEN
    INSERT INTO tenant_schema_migrations (version, description)
    VALUES ('00011', 'Business rules policies, numeric(18,2) money precision, pos_shifts, and collision-free sequential counters')
    ON CONFLICT (version) DO UPDATE SET description = EXCLUDED.description;
  END IF;
END $$;
