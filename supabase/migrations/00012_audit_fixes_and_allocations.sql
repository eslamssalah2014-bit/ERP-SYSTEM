-- Migration v00012: Audit Fixes (Voucher Allocations Table, Opening Balances, POS Shift Link, Returns Tracking, Stock Adjustments)

-- 1. Voucher Allocations Table (replaces [ALLOC:...] tag in voucher notes)
CREATE TABLE IF NOT EXISTS voucher_allocations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  voucher_type VARCHAR(20) NOT NULL CHECK (voucher_type IN ('cash_receipt', 'cash_payment')),
  voucher_id UUID NOT NULL,
  invoice_id UUID NOT NULL,
  invoice_number VARCHAR(100),
  amount NUMERIC(18, 2) NOT NULL CHECK (amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (voucher_type, voucher_id, invoice_id)
);

CREATE INDEX IF NOT EXISTS idx_voucher_allocations_voucher ON voucher_allocations (voucher_type, voucher_id);
CREATE INDEX IF NOT EXISTS idx_voucher_allocations_invoice ON voucher_allocations (invoice_id);

-- 2. Customers & Suppliers Opening Balance Column
ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS opening_balance NUMERIC(18, 2) NOT NULL DEFAULT 0;

ALTER TABLE suppliers
  ADD COLUMN IF NOT EXISTS opening_balance NUMERIC(18, 2) NOT NULL DEFAULT 0;

-- 3. Sales Invoices: POS Shift Link + Returns Tracking + Initial Paid Amount
ALTER TABLE sales_invoices
  ADD COLUMN IF NOT EXISTS pos_shift_id UUID REFERENCES pos_shifts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS returned_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS initial_paid_amount NUMERIC(18, 2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_sales_invoices_pos_shift ON sales_invoices (pos_shift_id);

-- 4. Purchase Invoices: Returns Tracking + Initial Paid Amount
ALTER TABLE purchase_invoices
  ADD COLUMN IF NOT EXISTS returned_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS initial_paid_amount NUMERIC(18, 2) NOT NULL DEFAULT 0;

-- 5. Stock Adjustments Document Header & Lines (N9)
CREATE TABLE IF NOT EXISTS stock_adjustments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  adjustment_number VARCHAR(100) NOT NULL,
  date DATE NOT NULL,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'posted',
  notes TEXT,
  created_by VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, adjustment_number)
);

CREATE TABLE IF NOT EXISTS stock_adjustment_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  stock_adjustment_id UUID NOT NULL REFERENCES stock_adjustments(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name VARCHAR(255) NOT NULL,
  sku VARCHAR(100),
  system_quantity NUMERIC(18, 4) NOT NULL DEFAULT 0,
  counted_quantity NUMERIC(18, 4) NOT NULL DEFAULT 0,
  difference_quantity NUMERIC(18, 4) NOT NULL DEFAULT 0,
  unit_cost NUMERIC(18, 2) NOT NULL DEFAULT 0,
  total_cost NUMERIC(18, 2) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_stock_adjustments_org_date ON stock_adjustments (organization_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_stock_adjustment_items_adj ON stock_adjustment_items (stock_adjustment_id);

-- 6. Extend Sequential Counter Function to Support Stock Adjustments (ADJ-YYYY-0001)
WITH existing_adj AS (
  SELECT organization_id, 'ADJ'::varchar AS prefix, (regexp_match(adjustment_number, '^ADJ-(\d{4})-(\d+)$'))[1]::int AS yr, MAX((regexp_match(adjustment_number, '^ADJ-(\d{4})-(\d+)$'))[2]::int) AS max_num
  FROM stock_adjustments WHERE adjustment_number ~ '^ADJ-\d{4}-\d+$' GROUP BY organization_id, 3
)
INSERT INTO document_sequences (organization_id, prefix, fiscal_year, last_number, updated_at)
SELECT organization_id, prefix, yr, max_num, NOW()
FROM existing_adj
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
  ELSIF p_prefix = 'ADJ' THEN
    SELECT COALESCE(MAX((regexp_match(adjustment_number, v_pattern))[1]::INT), 0) INTO v_existing_max
    FROM stock_adjustments WHERE organization_id = p_org_id AND adjustment_number ~ v_pattern;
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
    ELSIF p_prefix = 'ADJ' THEN
      SELECT EXISTS(SELECT 1 FROM stock_adjustments WHERE organization_id = p_org_id AND adjustment_number = v_candidate) INTO v_exists;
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
    VALUES ('00012', 'Voucher allocations table, customer/supplier opening balances, POS shift link, invoice returns tracking, and stock adjustments')
    ON CONFLICT (version) DO UPDATE SET description = EXCLUDED.description;
  END IF;
END $$;
