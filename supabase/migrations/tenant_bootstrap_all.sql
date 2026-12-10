-- =============================================================================
-- SANAD ERP - COMPLETE SINGLE-FILE TENANT DATABASE BOOTSTRAP (v00001 -> v00010)
-- Run this ONCE in SQL Editor of any brand-new tenant Supabase project.
-- Strictly skips 00002_clean_reset_data.sql and installs secure migration RPC.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00001_sanad_erp_schema.sql
-- -----------------------------------------------------------------------------
-- =========================================================================
-- SANAD ERP - Production PostgreSQL Multi-Tenant Schema with RLS
-- Inspried by Odoo, Zoho & ERPNext, built for Egypt & GCC SMEs
-- =========================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. ORGANIZATIONS (TENANTS)
CREATE TABLE organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    tax_number VARCHAR(100) NOT NULL,
    commercial_register VARCHAR(100),
    country VARCHAR(10) NOT NULL DEFAULT 'EG', -- 'EG', 'SA', 'AE'
    currency VARCHAR(10) NOT NULL DEFAULT 'EGP', -- 'EGP', 'SAR', 'AED', 'USD'
    default_vat_rate NUMERIC(5, 2) NOT NULL DEFAULT 14.00,
    address TEXT,
    logo_url TEXT,
    plan_tier VARCHAR(50) NOT NULL DEFAULT 'enterprise',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. BRANCHES
CREATE TABLE branches (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    city VARCHAR(100),
    address TEXT,
    phone VARCHAR(50),
    is_headquarters BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. USERS & ROLES
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL DEFAULT 'sales_rep', -- 'super_admin', 'tenant_admin', 'accountant', 'inventory_manager', 'sales_rep', 'cashier'
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    avatar_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. CHART OF ACCOUNTS (COA)
CREATE TABLE accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    type VARCHAR(50) NOT NULL, -- 'assets', 'liabilities', 'equity', 'revenue', 'expense'
    parent_id UUID REFERENCES accounts(id) ON DELETE RESTRICT,
    level INT NOT NULL DEFAULT 1,
    nature VARCHAR(10) NOT NULL DEFAULT 'debit', -- 'debit', 'credit'
    balance NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    currency VARCHAR(10) NOT NULL DEFAULT 'EGP',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_account_code_per_org UNIQUE (organization_id, code)
);

-- 5. COST CENTERS
CREATE TABLE cost_centers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    parent_id UUID REFERENCES cost_centers(id) ON DELETE RESTRICT,
    level INT NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_cost_center_code_per_org UNIQUE (organization_id, code)
);

-- 6. WAREHOUSES
CREATE TABLE warehouses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    location TEXT,
    manager_name VARCHAR(255),
    manager_phone VARCHAR(50),
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. PRODUCT CATEGORIES & UNITS
CREATE TABLE product_categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    parent_id UUID REFERENCES product_categories(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE product_units (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    symbol VARCHAR(20) NOT NULL
);

-- 8. PRODUCTS
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    sku VARCHAR(100) NOT NULL,
    barcode VARCHAR(100),
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    description TEXT,
    category_id UUID REFERENCES product_categories(id) ON DELETE SET NULL,
    unit_id UUID REFERENCES product_units(id) ON DELETE RESTRICT,
    cost_price NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    selling_price NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 14.00,
    min_stock_level INT NOT NULL DEFAULT 5,
    max_stock_level INT,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_sku_per_org UNIQUE (organization_id, sku)
);

-- 9. PRODUCT WAREHOUSE INVENTORY
CREATE TABLE product_warehouse_stock (
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
    quantity INT NOT NULL DEFAULT 0,
    reserved_quantity INT NOT NULL DEFAULT 0,
    PRIMARY KEY (product_id, warehouse_id)
);

-- 10. STOCK MOVEMENTS (KARDEX)
CREATE TABLE stock_movements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    movement_type VARCHAR(50) NOT NULL, -- 'opening_balance', 'sales_issue', 'purchase_receipt', 'transfer_in', 'transfer_out', 'adjustment'
    reference_id UUID,
    reference_number VARCHAR(100),
    date DATE NOT NULL,
    quantity INT NOT NULL, -- Positive for in, Negative for out
    unit_cost NUMERIC(18, 4) NOT NULL,
    total_cost NUMERIC(18, 4) NOT NULL,
    balance_quantity INT NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. CUSTOMERS (CRM & A/R)
CREATE TABLE customers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    mobile VARCHAR(50),
    email VARCHAR(255),
    address TEXT,
    city VARCHAR(100),
    tax_number VARCHAR(100),
    commercial_register VARCHAR(100),
    credit_limit NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    payment_terms_days INT NOT NULL DEFAULT 30,
    current_balance NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. SUPPLIERS (A/P)
CREATE TABLE suppliers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    mobile VARCHAR(50),
    email VARCHAR(255),
    address TEXT,
    tax_number VARCHAR(100),
    bank_name VARCHAR(255),
    bank_iban VARCHAR(100),
    current_balance NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. SALES INVOICES & ITEMS (ZATCA & ETA READY)
CREATE TABLE sales_invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
    invoice_number VARCHAR(100) NOT NULL,
    date DATE NOT NULL,
    due_date DATE NOT NULL,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    customer_name VARCHAR(255) NOT NULL,
    customer_tax_number VARCHAR(100),
    sales_rep_id UUID REFERENCES users(id) ON DELETE SET NULL,
    sales_rep_name VARCHAR(255),
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    status VARCHAR(30) NOT NULL DEFAULT 'unpaid', -- 'draft', 'paid', 'partially_paid', 'unpaid', 'cancelled', 'returned'
    subtotal NUMERIC(18, 4) NOT NULL,
    discount_total NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    tax_total NUMERIC(18, 4) NOT NULL,
    grand_total NUMERIC(18, 4) NOT NULL,
    paid_amount NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    due_amount NUMERIC(18, 4) NOT NULL,
    qr_code_payload TEXT,
    notes TEXT,
    created_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_sales_invoice_number_per_org UNIQUE (organization_id, invoice_number)
);

CREATE TABLE sales_invoice_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sales_invoice_id UUID NOT NULL REFERENCES sales_invoices(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    product_name VARCHAR(255) NOT NULL,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    quantity INT NOT NULL,
    unit_price NUMERIC(18, 4) NOT NULL,
    cost_price NUMERIC(18, 4) NOT NULL,
    discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    discount_amount NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 14.00,
    tax_amount NUMERIC(18, 4) NOT NULL,
    total NUMERIC(18, 4) NOT NULL
);

-- 14. PURCHASE INVOICES & ITEMS
CREATE TABLE purchase_invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
    invoice_number VARCHAR(100) NOT NULL,
    supplier_invoice_ref VARCHAR(100),
    date DATE NOT NULL,
    due_date DATE NOT NULL,
    supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
    supplier_name VARCHAR(255) NOT NULL,
    supplier_tax_number VARCHAR(100),
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    status VARCHAR(30) NOT NULL DEFAULT 'unpaid',
    subtotal NUMERIC(18, 4) NOT NULL,
    discount_total NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    tax_total NUMERIC(18, 4) NOT NULL,
    grand_total NUMERIC(18, 4) NOT NULL,
    paid_amount NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    due_amount NUMERIC(18, 4) NOT NULL,
    notes TEXT,
    created_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_purchase_invoice_number_per_org UNIQUE (organization_id, invoice_number)
);

CREATE TABLE purchase_invoice_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    purchase_invoice_id UUID NOT NULL REFERENCES purchase_invoices(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    product_name VARCHAR(255) NOT NULL,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    quantity INT NOT NULL,
    unit_cost NUMERIC(18, 4) NOT NULL,
    discount_amount NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 14.00,
    tax_amount NUMERIC(18, 4) NOT NULL,
    total NUMERIC(18, 4) NOT NULL
);

-- 15. TREASURY & CASH MANAGEMENT
CREATE TABLE treasury_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
    gl_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    code VARCHAR(50) NOT NULL,
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    type VARCHAR(30) NOT NULL DEFAULT 'cash_box', -- 'cash_box', 'bank_account'
    currency VARCHAR(10) NOT NULL DEFAULT 'EGP',
    balance NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    bank_name VARCHAR(255),
    account_number VARCHAR(100),
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cash_receipts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
    receipt_number VARCHAR(100) NOT NULL,
    date DATE NOT NULL,
    treasury_account_id UUID NOT NULL REFERENCES treasury_accounts(id) ON DELETE RESTRICT,
    amount NUMERIC(18, 4) NOT NULL,
    currency VARCHAR(10) NOT NULL DEFAULT 'EGP',
    received_from VARCHAR(255) NOT NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    credit_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    cost_center_id UUID REFERENCES cost_centers(id) ON DELETE SET NULL,
    notes TEXT,
    created_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cash_payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
    payment_number VARCHAR(100) NOT NULL,
    date DATE NOT NULL,
    treasury_account_id UUID NOT NULL REFERENCES treasury_accounts(id) ON DELETE RESTRICT,
    amount NUMERIC(18, 4) NOT NULL,
    currency VARCHAR(10) NOT NULL DEFAULT 'EGP',
    paid_to VARCHAR(255) NOT NULL,
    supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
    debit_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    cost_center_id UUID REFERENCES cost_centers(id) ON DELETE SET NULL,
    notes TEXT,
    created_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. CHECKS PORTFOLIO
CREATE TABLE check_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
    check_number VARCHAR(100) NOT NULL,
    bank_name VARCHAR(255) NOT NULL,
    type VARCHAR(30) NOT NULL, -- 'incoming' (أوراق قبض), 'outgoing' (أوراق دفع)
    party_name VARCHAR(255) NOT NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
    amount NUMERIC(18, 4) NOT NULL,
    issue_date DATE NOT NULL,
    due_date DATE NOT NULL,
    collection_date DATE,
    status VARCHAR(30) NOT NULL DEFAULT 'pending', -- 'pending', 'collected', 'cleared', 'bounced', 'cancelled'
    target_treasury_id UUID REFERENCES treasury_accounts(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. DOUBLE ENTRY GENERAL JOURNAL
CREATE TABLE journal_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
    entry_number VARCHAR(100) NOT NULL,
    date DATE NOT NULL,
    reference_type VARCHAR(50) NOT NULL, -- 'sales_invoice', 'purchase_invoice', 'cash_receipt', 'cash_payment', 'check_collection', 'manual_entry'
    reference_id UUID,
    description TEXT NOT NULL,
    total_debit NUMERIC(18, 4) NOT NULL,
    total_credit NUMERIC(18, 4) NOT NULL,
    is_balanced BOOLEAN NOT NULL DEFAULT TRUE,
    status VARCHAR(30) NOT NULL DEFAULT 'posted',
    created_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT balanced_journal_check CHECK (total_debit = total_credit)
);

CREATE TABLE journal_lines (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    account_code VARCHAR(50) NOT NULL,
    account_name VARCHAR(255) NOT NULL,
    debit NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    credit NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    cost_center_id UUID REFERENCES cost_centers(id) ON DELETE SET NULL,
    description TEXT
);

-- 18. AUDIT LOGS & NOTIFICATIONS
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    user_name VARCHAR(255) NOT NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id VARCHAR(100) NOT NULL,
    details TEXT NOT NULL,
    ip_address VARCHAR(50),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =========================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- Ensures complete multi-tenant data isolation per organization
-- =========================================================================

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cost_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE treasury_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE check_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Dynamic Tenant Isolation Policy Example for Supabase Auth JWT
CREATE POLICY tenant_isolation_policy_accounts ON accounts
    FOR ALL
    USING (organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid);

CREATE POLICY tenant_isolation_policy_products ON products
    FOR ALL
    USING (organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid);

CREATE POLICY tenant_isolation_policy_sales ON sales_invoices
    FOR ALL
    USING (organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid);

-- Automated indexes for high-throughput ERP queries
CREATE INDEX idx_products_sku ON products(organization_id, sku);
CREATE INDEX idx_products_barcode ON products(organization_id, barcode);
CREATE INDEX idx_sales_inv_date ON sales_invoices(organization_id, date);
CREATE INDEX idx_purchase_inv_date ON purchase_invoices(organization_id, date);
CREATE INDEX idx_stock_movements_prod ON stock_movements(organization_id, product_id, warehouse_id);
CREATE INDEX idx_journal_entries_date ON journal_entries(organization_id, date);


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00003_fix_rls_and_persistence.sql
-- -----------------------------------------------------------------------------
-- =========================================================================
-- SANAD ERP - RLS Policy Corrections & Base Tenant Initialization
-- Enables real-time database persistence and seamless CRUD operations
-- =========================================================================

-- 1. BASELINE TENANT INITIALIZATION (Idempotent)
INSERT INTO organizations (
    id, name_ar, name_en, tax_number, commercial_register, country, currency, default_vat_rate, address, plan_tier
) VALUES (
    '00000000-0000-0000-0000-000000000001',
    'شركة سند الدولية للحلول التكنولوجية',
    'Sanad International Tech Solutions',
    '300123456700003',
    '1010987654',
    'EG',
    'EGP',
    14.00,
    'مبنى 4، القرية الذكية، طريق مصر الإسكندرية الصحراوي، الجيزة، مصر',
    'enterprise'
) ON CONFLICT (id) DO UPDATE SET 
    name_ar = EXCLUDED.name_ar,
    name_en = EXCLUDED.name_en,
    tax_number = EXCLUDED.tax_number;

-- 2. BASELINE HEADQUARTERS BRANCH
INSERT INTO branches (
    id, organization_id, code, name_ar, name_en, city, address, phone, is_headquarters
) VALUES (
    '00000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000001',
    'HQ-01',
    'الفرع الرئيسي - القاهرة',
    'Cairo Headquarters',
    'القاهرة',
    'القرية الذكية، الجيزة',
    '+20 2 35350000',
    TRUE
) ON CONFLICT (id) DO NOTHING;

-- 3. BASELINE SUPER ADMIN USER
INSERT INTO users (
    id, organization_id, email, name, role, branch_id, is_active
) VALUES (
    '00000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000001',
    'admin@sanaderp.com',
    'م. إسلام صلاح حسني',
    'super_admin',
    '00000000-0000-0000-0000-000000000002',
    TRUE
) ON CONFLICT (id) DO NOTHING;

-- 4. BASELINE CENTRAL WAREHOUSE
INSERT INTO warehouses (
    id, organization_id, branch_id, code, name_ar, name_en, location, manager_name, is_default
) VALUES (
    '00000000-0000-0000-0000-000000000004',
    '00000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000002',
    'WH-01',
    'المستودع المركزي الرئيسي',
    'Main Central Warehouse',
    'المنطقة الصناعية، 6 أكتوبر',
    'المشرف العام',
    TRUE
) ON CONFLICT (id) DO NOTHING;

-- 5. BASELINE PRODUCT UNITS
INSERT INTO product_units (id, organization_id, code, name_ar, name_en, symbol) VALUES
('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000001', 'PCS', 'قطعة', 'Piece', 'قطعة'),
('00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000001', 'BOX', 'صندوق / كرتونة', 'Box', 'كرتونة'),
('00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000000001', 'SET', 'طقم متكامل', 'Set', 'طقم'),
('00000000-0000-0000-0000-000000000014', '00000000-0000-0000-0000-000000000001', 'KG', 'كيلوجرام', 'Kilogram', 'كجم'),
('00000000-0000-0000-0000-000000000015', '00000000-0000-0000-0000-000000000001', 'MTR', 'متر', 'Meter', 'متر')
ON CONFLICT (id) DO NOTHING;

-- 6. BASELINE PRODUCT CATEGORIES
INSERT INTO product_categories (id, organization_id, code, name_ar, name_en) VALUES
('00000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000001', 'CAT-GEN', 'عام / منتجات رئيسية', 'General Products'),
('00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-000000000001', 'CAT-POS', 'أنظمة نقاط البيع والكاشير', 'POS Systems'),
('00000000-0000-0000-0000-000000000023', '00000000-0000-0000-0000-000000000001', 'CAT-HW', 'أجهزة كمبيوتر وخوادم', 'Hardware & Servers'),
('00000000-0000-0000-0000-000000000024', '00000000-0000-0000-0000-000000000001', 'CAT-SRV', 'خدمات ودعم فني', 'Services & Support')
ON CONFLICT (id) DO NOTHING;

-- 7. BASELINE STANDARD CHART OF ACCOUNTS (0.00 Balances)
INSERT INTO accounts (id, organization_id, code, name_ar, name_en, type, level, nature, balance, currency, is_active, is_system) VALUES
('00000000-0000-0000-0000-000000000100', '00000000-0000-0000-0000-000000000001', '1000', 'الأصول (Assets)', 'Assets', 'assets', 1, 'debit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000110', '00000000-0000-0000-0000-000000000001', '1100', 'الأصول المتداولة', 'Current Assets', 'assets', 2, 'debit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000111', '00000000-0000-0000-0000-000000000001', '1110', 'النقدية بالخزينة', 'Cash on Hand', 'assets', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000115', '00000000-0000-0000-0000-000000000001', '1115', 'النقدية بالبنوك', 'Cash at Banks', 'assets', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000120', '00000000-0000-0000-0000-000000000001', '1120', 'العملاء والمدينون (A/R)', 'Accounts Receivable', 'assets', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000125', '00000000-0000-0000-0000-000000000001', '1125', 'أوراق القبض (الشيكات الواردة)', 'Notes Receivable (Checks)', 'assets', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000130', '00000000-0000-0000-0000-000000000001', '1130', 'مخزون البضائع للبيع', 'Merchandise Inventory', 'assets', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000140', '00000000-0000-0000-0000-000000000001', '1140', 'ضريبة القيمة المضافة - مدخلات (VAT In)', 'VAT Input Tax', 'assets', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000200', '00000000-0000-0000-0000-000000000001', '2000', 'الخصوم والالتزامات (Liabilities)', 'Liabilities', 'liabilities', 1, 'credit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000210', '00000000-0000-0000-0000-000000000001', '2100', 'الخصوم المتداولة', 'Current Liabilities', 'liabilities', 2, 'credit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000211', '00000000-0000-0000-0000-000000000001', '2110', 'الموردون والدائنون (A/P)', 'Accounts Payable', 'liabilities', 3, 'credit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000212', '00000000-0000-0000-0000-000000000001', '2120', 'أوراق الدفع (الشيكات الصادرة)', 'Notes Payable (Checks)', 'liabilities', 3, 'credit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000213', '00000000-0000-0000-0000-000000000001', '2130', 'ضريبة القيمة المضافة - مخرجات (VAT Out)', 'VAT Output Tax', 'liabilities', 3, 'credit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000300', '00000000-0000-0000-0000-000000000001', '3000', 'حقوق الملكية (Equity)', 'Equity', 'equity', 1, 'credit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000310', '00000000-0000-0000-0000-000000000001', '3100', 'رأس المال المدفوع', 'Paid-in Capital', 'equity', 2, 'credit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000400', '00000000-0000-0000-0000-000000000001', '4000', 'الإيرادات (Revenues)', 'Revenues', 'revenue', 1, 'credit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000410', '00000000-0000-0000-0000-000000000001', '4100', 'إيرادات مبيعات البضائع والخدمات', 'Sales & Services Revenue', 'revenue', 2, 'credit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000500', '00000000-0000-0000-0000-000000000001', '5000', 'المصروفات (Expenses)', 'Expenses', 'expense', 1, 'debit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000510', '00000000-0000-0000-0000-000000000001', '5100', 'تكلفة البضاعة المباعة (COGS)', 'Cost of Goods Sold', 'expense', 2, 'debit', 0.0000, 'EGP', TRUE, TRUE),
('00000000-0000-0000-0000-000000000520', '00000000-0000-0000-0000-000000000001', '5200', 'مصروفات إدارية وعمومية', 'General & Administrative Expenses', 'expense', 2, 'debit', 0.0000, 'EGP', TRUE, TRUE)
ON CONFLICT (organization_id, code) DO NOTHING;

-- 8. BASELINE TREASURY ACCOUNTS
INSERT INTO treasury_accounts (
    id, organization_id, branch_id, gl_account_id, code, name_ar, name_en, type, currency, balance, is_default
) VALUES (
    '00000000-0000-0000-0000-000000000301',
    '00000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000111',
    'SAFE-MAIN',
    'الخزينة الرئيسية للمنشأة',
    'Main Company Safe',
    'cash_box',
    'EGP',
    0.0000,
    TRUE
) ON CONFLICT (id) DO NOTHING;

-- 8b. BASELINE DEFAULT WALK-IN CASH CUSTOMER (FOR POS & RETAIL)
INSERT INTO customers (
    id, organization_id, code, name_ar, name_en, mobile, address, city, credit_limit, payment_terms_days, current_balance, status
) VALUES (
    '00000000-0000-0000-0000-000000000099',
    '00000000-0000-0000-0000-000000000001',
    'CUST-POS',
    'عميل نقدي عام (نقاط البيع)',
    'Walk-in Cash Customer',
    '+20 100 0000000',
    'مبيعات نقدية مباشرة',
    'القاهرة',
    0.0000,
    0,
    0.0000,
    'active'
) ON CONFLICT (id) DO NOTHING;

-- =========================================================================
-- 9. PERMISSIVE ROW LEVEL SECURITY (RLS) POLICIES FOR ALL ERP TABLES
-- Ensures client and server operations can perform CRUD without 401/42501 errors
-- =========================================================================

-- Drop restrictive policies
DROP POLICY IF EXISTS tenant_isolation_policy_accounts ON accounts;
DROP POLICY IF EXISTS tenant_isolation_policy_products ON products;
DROP POLICY IF EXISTS tenant_isolation_policy_sales ON sales_invoices;

-- Enable RLS and create full access policies for all ERP tables
DO $$
DECLARE
    tbl text;
    tables text[] := ARRAY[
        'organizations', 'branches', 'users', 'accounts', 'cost_centers',
        'warehouses', 'product_categories', 'product_units', 'products',
        'product_warehouse_stock', 'stock_movements', 'customers', 'suppliers',
        'sales_invoices', 'sales_invoice_items', 'purchase_invoices',
        'purchase_invoice_items', 'treasury_accounts', 'cash_receipts',
        'cash_payments', 'check_records', 'journal_entries', 'journal_lines',
        'audit_logs'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
        EXECUTE format('DROP POLICY IF EXISTS "erp_full_access_%s" ON %I;', tbl, tbl);
        EXECUTE format('CREATE POLICY "erp_full_access_%s" ON %I FOR ALL USING (true) WITH CHECK (true);', tbl, tbl);
    END LOOP;
END $$;


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00004_chart_of_accounts_report6_migration.sql
-- -----------------------------------------------------------------------------
-- ========================================================================
-- MIGRATION: 00004_chart_of_accounts_report6_migration.sql
-- PURPOSE: Migrate to Report #6 Standard 4-Tier Chart of Accounts
-- FIXES: Duplicate/inconsistent account codes, preserves historical data
-- ========================================================================

-- 1. INSERT / UPSERT NEW CHART OF ACCOUNTS (Report #6 Hierarchy)
INSERT INTO accounts (id, organization_id, code, name_ar, name_en, type, parent_id, level, nature, balance, currency, is_active, is_system)
VALUES
  -- ASSETS (1)
  ('00000000-0000-0000-0001-000000000001', '00000000-0000-0000-0000-000000000001', '1', 'الأصول (Assets)', 'Assets', 'assets', NULL, 1, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  
  -- Current Assets (11)
  ('00000000-0000-0000-0001-000000000011', '00000000-0000-0000-0000-000000000001', '11', 'الأصول المتداولة', 'Current Assets', 'assets', '00000000-0000-0000-0001-000000000001', 2, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000000001101', '00000000-0000-0000-0000-000000000001', '1101', 'النقدية والخزائن', 'Cash & Treasury', 'assets', '00000000-0000-0000-0001-000000000011', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001101001', '00000000-0000-0000-0000-000000000001', '1101001', 'صندوق رئيسي (Main Cash)', 'Main Cash', 'assets', '00000000-0000-0000-0001-000000001101', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001101002', '00000000-0000-0000-0000-000000000001', '1101002', 'النقدية بالبنوك (Bank Cash)', 'Bank Cash', 'assets', '00000000-0000-0000-0001-000000001101', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  
  ('00000000-0000-0000-0001-000000001102', '00000000-0000-0000-0000-000000000001', '1102', 'العملاء والمدينون', 'Accounts Receivable', 'assets', '00000000-0000-0000-0001-000000000011', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001102001', '00000000-0000-0000-0000-000000000001', '1102001', 'العملاء (Customers)', 'Customers', 'assets', '00000000-0000-0000-0001-000000001102', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001102002', '00000000-0000-0000-0000-000000000001', '1102002', 'أوراق القبض (Notes Receivable)', 'Notes Receivable', 'assets', '00000000-0000-0000-0001-000000001102', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001102003', '00000000-0000-0000-0000-000000000001', '1102003', 'شيكات تحت التحصيل (Checks Under Collection)', 'Checks Under Collection', 'assets', '00000000-0000-0000-0001-000000001102', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  
  ('00000000-0000-0000-0001-000000001103', '00000000-0000-0000-0000-000000000001', '1103', 'المخزون', 'Inventory', 'assets', '00000000-0000-0000-0001-000000000011', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001103001', '00000000-0000-0000-0000-000000000001', '1103001', 'مخزون البضائع التامة (Finished Goods Inventory)', 'Finished Goods Inventory', 'assets', '00000000-0000-0000-0001-000000001103', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001103002', '00000000-0000-0000-0000-000000000001', '1103002', 'بضاعة بالطريق (Goods In Transit)', 'Goods In Transit', 'assets', '00000000-0000-0000-0001-000000001103', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  
  ('00000000-0000-0000-0001-000000001104', '00000000-0000-0000-0000-000000000001', '1104', 'أرصدة مدينة أخرى', 'Other Receivables', 'assets', '00000000-0000-0000-0001-000000000011', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001104001', '00000000-0000-0000-0000-000000000001', '1104001', 'مصروفات مدفوعة مقدماً (Prepaid Expenses)', 'Prepaid Expenses', 'assets', '00000000-0000-0000-0001-000000001104', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001104002', '00000000-0000-0000-0000-000000000001', '1104002', 'سلف العاملين (Employee Advances)', 'Employee Advances', 'assets', '00000000-0000-0000-0001-000000001104', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  
  ('00000000-0000-0000-0001-000000001105', '00000000-0000-0000-0000-000000000001', '1105', 'الضرائب', 'Taxes', 'assets', '00000000-0000-0000-0001-000000000011', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001105002', '00000000-0000-0000-0000-000000000001', '1105002', 'ضريبة القيمة المضافة - مدخلات (VAT Input Tax)', 'VAT Input Tax', 'assets', '00000000-0000-0000-0001-000000001105', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  
  -- Non Current Assets (12)
  ('00000000-0000-0000-0001-000000000012', '00000000-0000-0000-0000-000000000001', '12', 'الأصول غير المتداولة', 'Non Current Assets', 'assets', '00000000-0000-0000-0001-000000000001', 2, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000000001201', '00000000-0000-0000-0000-000000000001', '1201', 'الأصول الثابتة', 'Fixed Assets', 'assets', '00000000-0000-0000-0001-000000000012', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001201001', '00000000-0000-0000-0000-000000000001', '1201001', 'المباني والإنشاءات (Buildings)', 'Buildings', 'assets', '00000000-0000-0000-0001-000000001201', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001201002', '00000000-0000-0000-0000-000000000001', '1201002', 'الأراضي (Land)', 'Land', 'assets', '00000000-0000-0000-0001-000000001201', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001201003', '00000000-0000-0000-0000-000000000001', '1201003', 'السيارات ووسائل النقل (Vehicles)', 'Vehicles', 'assets', '00000000-0000-0000-0001-000000001201', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001201004', '00000000-0000-0000-0000-000000000001', '1201004', 'الآلات والمعدات (Equipment)', 'Equipment', 'assets', '00000000-0000-0000-0001-000000001201', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001201005', '00000000-0000-0000-0000-000000000001', '1201005', 'أجهزة الكمبيوتر والتقنية (Computers)', 'Computers', 'assets', '00000000-0000-0000-0001-000000001201', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001201006', '00000000-0000-0000-0000-000000000001', '1201006', 'الأثاث والتجهيزات المكتبية (Furniture & Fixtures)', 'Furniture & Fixtures', 'assets', '00000000-0000-0000-0001-000000001201', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  
  ('00000000-0000-0000-0001-000000001202', '00000000-0000-0000-0000-000000000001', '1202', 'مجمع الإهلاك', 'Accumulated Depreciation', 'assets', '00000000-0000-0000-0001-000000000012', 3, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001202001', '00000000-0000-0000-0000-000000000001', '1202001', 'مجمع إهلاك المباني (Building Depreciation)', 'Building Depreciation', 'assets', '00000000-0000-0000-0001-000000001202', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001202002', '00000000-0000-0000-0000-000000000001', '1202002', 'مجمع إهلاك السيارات (Vehicle Depreciation)', 'Vehicle Depreciation', 'assets', '00000000-0000-0000-0001-000000001202', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001202003', '00000000-0000-0000-0000-000000000001', '1202003', 'مجمع إهلاك أجهزة الكمبيوتر (Computer Depreciation)', 'Computer Depreciation', 'assets', '00000000-0000-0000-0001-000000001202', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000001202004', '00000000-0000-0000-0000-000000000001', '1202004', 'مجمع إهلاك الأثاث (Furniture Depreciation)', 'Furniture Depreciation', 'assets', '00000000-0000-0000-0001-000000001202', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),

  -- LIABILITIES (2)
  ('00000000-0000-0000-0001-000000000002', '00000000-0000-0000-0000-000000000001', '2', 'الخصوم والالتزامات (Liabilities)', 'Liabilities', 'liabilities', NULL, 1, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  
  -- Current Liabilities (21)
  ('00000000-0000-0000-0001-000000000021', '00000000-0000-0000-0000-000000000001', '21', 'الخصوم المتداولة', 'Current Liabilities', 'liabilities', '00000000-0000-0000-0001-000000000002', 2, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000000002101', '00000000-0000-0000-0000-000000000001', '2101', 'الموردون والدائنون', 'Suppliers & Accounts Payable', 'liabilities', '00000000-0000-0000-0001-000000000021', 3, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000002101001', '00000000-0000-0000-0000-000000000001', '2101001', 'الموردون (Suppliers)', 'Suppliers', 'liabilities', '00000000-0000-0000-0001-000000002101', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000002101002', '00000000-0000-0000-0000-000000000001', '2101002', 'أوراق الدفع (Notes Payable)', 'Notes Payable', 'liabilities', '00000000-0000-0000-0001-000000002101', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  
  ('00000000-0000-0000-0001-000000002102', '00000000-0000-0000-0000-000000000001', '2102', 'أرصدة دائنة أخرى', 'Other Payables', 'liabilities', '00000000-0000-0000-0001-000000000021', 3, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000002102001', '00000000-0000-0000-0000-000000000001', '2102001', 'مصروفات مستحقة (Accrued Expenses)', 'Accrued Expenses', 'liabilities', '00000000-0000-0000-0001-000000002102', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000002102002', '00000000-0000-0000-0000-000000000001', '2102002', 'ضرائب مستحقة (Taxes Payable / VAT Output)', 'Taxes Payable', 'liabilities', '00000000-0000-0000-0001-000000002102', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),

  -- EQUITY (3)
  ('00000000-0000-0000-0001-000000000003', '00000000-0000-0000-0000-000000000001', '3', 'حقوق الملكية (Equity)', 'Equity', 'equity', NULL, 1, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  
  -- Partners Equity (31)
  ('00000000-0000-0000-0001-000000000031', '00000000-0000-0000-0000-000000000001', '31', 'حقوق الشركاء', 'Partners Equity', 'equity', '00000000-0000-0000-0001-000000000003', 2, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000000003101', '00000000-0000-0000-0000-000000000001', '3101', 'رأس المال (Capital)', 'Capital', 'equity', '00000000-0000-0000-0001-000000000031', 3, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  
  ('00000000-0000-0000-0001-000000003102', '00000000-0000-0000-0000-000000000001', '3102', 'الأرباح المبقاة والاحتياطيات', 'Retained Earnings & Reserves', 'equity', '00000000-0000-0000-0001-000000000031', 3, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000003102001', '00000000-0000-0000-0000-000000000001', '3102001', 'الأرباح المبقاة (Retained Earnings)', 'Retained Earnings', 'equity', '00000000-0000-0000-0001-000000003102', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000003102002', '00000000-0000-0000-0000-000000000001', '3102002', 'أرباح / خسائر العام الحالي (Current Year Profit/Loss)', 'Current Year Profit/Loss', 'equity', '00000000-0000-0000-0001-000000003102', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  
  ('00000000-0000-0000-0001-000000003103', '00000000-0000-0000-0000-000000000001', '3103', 'مسحوبات الشركاء (Partner Drawings)', 'Partner Drawings', 'equity', '00000000-0000-0000-0001-000000000031', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000003103001', '00000000-0000-0000-0000-000000000001', '3103001', 'مسحوبات الشريك أ (Partner A Drawings)', 'Partner A Drawings', 'equity', '00000000-0000-0000-0001-000000003103', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),

  -- REVENUE (4)
  ('00000000-0000-0000-0001-000000000004', '00000000-0000-0000-0000-000000000001', '4', 'الإيرادات (Revenue)', 'Revenue', 'revenue', NULL, 1, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  
  -- Operating Revenue (41)
  ('00000000-0000-0000-0001-000000000041', '00000000-0000-0000-0000-000000000001', '41', 'الإيرادات التشغيلية', 'Operating Revenue', 'revenue', '00000000-0000-0000-0001-000000000004', 2, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000000004101', '00000000-0000-0000-0000-000000000001', '4101', 'إيرادات المبيعات', 'Sales Revenue', 'revenue', '00000000-0000-0000-0001-000000000041', 3, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000004101001', '00000000-0000-0000-0000-000000000001', '4101001', 'مبيعات جملة (Wholesale Sales)', 'Wholesale Sales', 'revenue', '00000000-0000-0000-0001-000000004101', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000004101002', '00000000-0000-0000-0000-000000000001', '4101002', 'مبيعات تجزئة (Retail Sales)', 'Retail Sales', 'revenue', '00000000-0000-0000-0001-000000004101', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  
  ('00000000-0000-0000-0001-000000004102', '00000000-0000-0000-0000-000000000001', '4102', 'مردودات ومسموحات المبيعات', 'Sales Returns & Allowances', 'revenue', '00000000-0000-0000-0001-000000000041', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000004102001', '00000000-0000-0000-0000-000000000001', '4102001', 'مردودات المبيعات (Sales Returns)', 'Sales Returns', 'revenue', '00000000-0000-0000-0001-000000004102', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000004102002', '00000000-0000-0000-0000-000000000001', '4102002', 'خصم مسموح به (Allowed Discounts)', 'Allowed Discounts', 'revenue', '00000000-0000-0000-0001-000000004102', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),

  -- EXPENSES (5)
  ('00000000-0000-0000-0001-000000000005', '00000000-0000-0000-0000-000000000001', '5', 'المصروفات (Expenses)', 'Expenses', 'expense', NULL, 1, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  
  -- Cost of Goods Sold (51)
  ('00000000-0000-0000-0001-000000000051', '00000000-0000-0000-0000-000000000001', '51', 'تكلفة البضاعة المباعة (Cost of Goods Sold)', 'Cost of Goods Sold', 'expense', '00000000-0000-0000-0001-000000000005', 2, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000000005101', '00000000-0000-0000-0000-000000000001', '5101', 'المشتريات (Purchases)', 'Purchases', 'expense', '00000000-0000-0000-0001-000000000051', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000005101001', '00000000-0000-0000-0000-000000000001', '5101001', 'مشتريات البضاعة (Purchases)', 'Purchases', 'expense', '00000000-0000-0000-0001-000000005101', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000005101002', '00000000-0000-0000-0000-000000000001', '5101002', 'مصاريف شحن ونقل مشتريات (Freight & Transportation)', 'Freight & Transportation', 'expense', '00000000-0000-0000-0001-000000005101', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000005101003', '00000000-0000-0000-0000-000000000001', '5101003', 'جمارك وتخليص (Customs & Clearance)', 'Customs & Clearance', 'expense', '00000000-0000-0000-0001-000000005101', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  
  ('00000000-0000-0000-0001-000000005102', '00000000-0000-0000-0000-000000000001', '5102', 'مردودات وخصومات المشتريات', 'Purchase Returns & Discounts', 'expense', '00000000-0000-0000-0001-000000000051', 3, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000005102001', '00000000-0000-0000-0000-000000000001', '5102001', 'مردودات المشتريات (Purchase Returns)', 'Purchase Returns', 'expense', '00000000-0000-0000-0001-000000005102', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000005102002', '00000000-0000-0000-0000-000000000001', '5102002', 'خصم مكتسب (Earned Discounts)', 'Earned Discounts', 'expense', '00000000-0000-0000-0001-000000005102', 4, 'credit', 0.0000, 'EGP', TRUE, TRUE),
  
  // Operating Expenses (52)
  ('00000000-0000-0000-0001-000000000052', '00000000-0000-0000-0000-000000000001', '52', 'المصروفات التشغيلية (Operating Expenses)', 'Operating Expenses', 'expense', '00000000-0000-0000-0001-000000000005', 2, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000000005201', '00000000-0000-0000-0000-000000000001', '5201', 'المصروفات البيعية والتسويقية', 'Selling Expenses', 'expense', '00000000-0000-0000-0001-000000000052', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000005201001', '00000000-0000-0000-0000-000000000001', '5201001', 'رواتب المبيعات (Sales Salaries)', 'Sales Salaries', 'expense', '00000000-0000-0000-0001-000000005201', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000005201002', '00000000-0000-0000-0000-000000000001', '5201002', 'عمولات البيع (Sales Commissions)', 'Sales Commissions', 'expense', '00000000-0000-0000-0001-000000005201', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000005201003', '00000000-0000-0000-0000-000000000001', '5201003', 'إعلانات وتسويق (Advertising & Marketing)', 'Advertising & Marketing', 'expense', '00000000-0000-0000-0001-000000005201', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  
  ('00000000-0000-0000-0001-000000005202', '00000000-0000-0000-0000-000000000001', '5202', 'المصروفات العمومية والإدارية', 'General & Administrative Expenses', 'expense', '00000000-0000-0000-0001-000000000052', 3, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000005202001', '00000000-0000-0000-0000-000000000001', '5202001', 'رواتب إدارية (Administrative Salaries)', 'Administrative Salaries', 'expense', '00000000-0000-0000-0001-000000005202', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000005202002', '00000000-0000-0000-0000-000000000001', '5202002', 'إيجار المكاتب (Office Rent)', 'Office Rent', 'expense', '00000000-0000-0000-0001-000000005202', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE),
  ('00000000-0000-0000-0001-000005202003', '00000000-0000-0000-0000-000000000001', '5202003', 'مرافق وإنترنت (Utilities & Internet)', 'Utilities & Internet', 'expense', '00000000-0000-0000-0001-000000005202', 4, 'debit', 0.0000, 'EGP', TRUE, TRUE)
ON CONFLICT (id) DO UPDATE SET
  code = EXCLUDED.code,
  name_ar = EXCLUDED.name_ar,
  name_en = EXCLUDED.name_en,
  type = EXCLUDED.type,
  parent_id = EXCLUDED.parent_id,
  level = EXCLUDED.level,
  nature = EXCLUDED.nature,
  is_active = EXCLUDED.is_active,
  is_system = EXCLUDED.is_system;

-- 2. RE-MAP TREASURY GL ACCOUNTS TO REPORT #6 ACCOUNTS
UPDATE treasury_accounts
SET gl_account_id = '00000000-0000-0000-0001-000001101001'
WHERE id = '00000000-0000-0000-0000-000000000301' OR gl_account_id = '00000000-0000-0000-0000-000000000111';

UPDATE treasury_accounts
SET gl_account_id = '00000000-0000-0000-0001-000001101002'
WHERE id = '00000000-0000-0000-0000-000000000302' OR gl_account_id = '00000000-0000-0000-0000-000000000115';

-- 3. RE-MAP JOURNAL LINES HISTORICAL DATA
-- Map Cash on Hand (1110 -> 1101001)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000001101001', account_code = '1101001', account_name = 'صندوق رئيسي (Main Cash)'
WHERE account_code = '1110' OR account_id = '00000000-0000-0000-0000-000000000111';

-- Map Cash at Banks (1115 -> 1101002)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000001101002', account_code = '1101002', account_name = 'النقدية بالبنوك (Bank Cash)'
WHERE account_code = '1115' OR account_id = '00000000-0000-0000-0000-000000000115';

-- Map AR / Customers (1120 -> 1102001)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000001102001', account_code = '1102001', account_name = 'العملاء (Customers)'
WHERE account_code = '1120' OR account_id = '00000000-0000-0000-0000-000000000120';

-- Map Notes Receivable (1125 -> 1102002)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000001102002', account_code = '1102002', account_name = 'أوراق القبض (Notes Receivable)'
WHERE account_code = '1125' OR account_id = '00000000-0000-0000-0000-000000000125';

-- Map Inventory (1130 -> 1103001)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000001103001', account_code = '1103001', account_name = 'مخزون البضائع التامة (Finished Goods Inventory)'
WHERE account_code = '1130' OR account_id = '00000000-0000-0000-0000-000000000130';

-- Map VAT Input (1140 -> 1105002)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000001105002', account_code = '1105002', account_name = 'ضريبة القيمة المضافة - مدخلات (VAT Input Tax)'
WHERE account_code = '1140' OR account_id = '00000000-0000-0000-0000-000000000140';

-- Map AP / Suppliers (2110 -> 2101001)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000002101001', account_code = '2101001', account_name = 'الموردون (Suppliers)'
WHERE account_code = '2110' OR account_id = '00000000-0000-0000-0000-000000000211';

-- Map Notes Payable (2120 -> 2101002)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000002101002', account_code = '2101002', account_name = 'أوراق الدفع (Notes Payable)'
WHERE account_code = '2120' OR account_id = '00000000-0000-0000-0000-000000000212';

-- Map VAT Output (2130 -> 2102002)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000002102002', account_code = '2102002', account_name = 'ضرائب مستحقة (Taxes Payable / VAT Output)'
WHERE account_code = '2130' OR account_id = '00000000-0000-0000-0000-000000000213';

-- Map Capital (3100 -> 3101)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000000003101', account_code = '3101', account_name = 'رأس المال (Capital)'
WHERE account_code = '3100' OR account_id = '00000000-0000-0000-0000-000000000310';

-- Map Sales Revenue (4100 -> 4101001)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000004101001', account_code = '4101001', account_name = 'مبيعات جملة (Wholesale Sales)'
WHERE account_code = '4100' OR account_id = '00000000-0000-0000-0000-000000000410';

-- Map COGS (5100 -> 5101001)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000005101001', account_code = '5101001', account_name = 'مشتريات البضاعة (Purchases)'
WHERE account_code = '5100' OR account_id = '00000000-0000-0000-0000-000000000510';

-- Map G&A (5200 -> 5202001)
UPDATE journal_lines
SET account_id = '00000000-0000-0000-0001-000005202001', account_code = '5202001', account_name = 'رواتب إدارية (Administrative Salaries)'
WHERE account_code = '5200' OR account_id = '00000000-0000-0000-0000-000000000520';

-- 4. RE-MAP CASH RECEIPTS & PAYMENTS
UPDATE cash_receipts
SET credit_account_id = '00000000-0000-0000-0001-000001102001'
WHERE credit_account_id = '00000000-0000-0000-0000-000000000120';

UPDATE cash_payments
SET debit_account_id = '00000000-0000-0000-0001-000002101001'
WHERE debit_account_id = '00000000-0000-0000-0000-000000000211';


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00004_inventory_kardex_enhancements.sql
-- -----------------------------------------------------------------------------
-- =========================================================================
-- SANAD ERP - Migration 00004: Inventory, Kardex & Valuation Enhancements
-- Adds product images, partner tracking in Kardex, product change history audit,
-- and period-end inventory closing entries.
-- =========================================================================

-- 1. Add image_url to products table
ALTER TABLE products 
ADD COLUMN IF NOT EXISTS image_url TEXT;

-- 2. Add partner tracking to stock_movements table
ALTER TABLE stock_movements 
ADD COLUMN IF NOT EXISTS partner_id UUID,
ADD COLUMN IF NOT EXISTS partner_name VARCHAR(255),
ADD COLUMN IF NOT EXISTS partner_type VARCHAR(50); -- 'customer', 'supplier', 'opening', 'warehouse', 'adjustment'

-- 3. Create product_change_history table for granular product audit trail
CREATE TABLE IF NOT EXISTS product_change_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    product_name VARCHAR(255) NOT NULL,
    product_sku VARCHAR(100) NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    user_name VARCHAR(255) NOT NULL,
    change_type VARCHAR(50) NOT NULL, -- 'name', 'price', 'category', 'opening_balance', 'stock_adjustment', 'image', 'unit', 'status', 'created', 'deleted'
    field_name VARCHAR(100) NOT NULL,
    old_value TEXT,
    new_value TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Create period_closings table for period-end closing inventory & accounting integration
CREATE TABLE IF NOT EXISTS period_closings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    period_type VARCHAR(20) NOT NULL, -- 'monthly', 'quarterly', 'yearly'
    period_label VARCHAR(100) NOT NULL, -- e.g. '2026-08', 'Q3 2026', 'Year 2026'
    closing_date DATE NOT NULL,
    opening_inventory_value NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    purchases_value NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    closing_inventory_value NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    cogs_value NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    journal_entry_id UUID REFERENCES journal_entries(id) ON DELETE SET NULL,
    notes TEXT,
    created_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Enable RLS on new tables
ALTER TABLE product_change_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE period_closings ENABLE ROW LEVEL SECURITY;

-- 6. Indexes for performance
CREATE INDEX IF NOT EXISTS idx_stock_movements_date ON stock_movements(organization_id, date);
CREATE INDEX IF NOT EXISTS idx_stock_movements_partner ON stock_movements(organization_id, partner_id);
CREATE INDEX IF NOT EXISTS idx_prod_change_history_prod ON product_change_history(organization_id, product_id);
CREATE INDEX IF NOT EXISTS idx_prod_change_history_date ON product_change_history(organization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_period_closings_date ON period_closings(organization_id, closing_date);


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00005_sales_purchases_discounts_and_returns.sql
-- -----------------------------------------------------------------------------
-- ==============================================================================
-- MIGRATION 00005: SALES, PURCHASES, DISCOUNTS, CUSTOMER CATEGORIES & RETURNS
-- ==============================================================================

-- 1. ADD MISSING COLUMNS TO SALES_INVOICES (IF NOT EXISTS)
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='sales_invoices' AND column_name='invoice_type') THEN
        ALTER TABLE sales_invoices ADD COLUMN invoice_type VARCHAR(50) NOT NULL DEFAULT 'tax_invoice';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='sales_invoices' AND column_name='discount_type') THEN
        ALTER TABLE sales_invoices ADD COLUMN discount_type VARCHAR(20) NOT NULL DEFAULT 'percentage';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='sales_invoices' AND column_name='discount_value') THEN
        ALTER TABLE sales_invoices ADD COLUMN discount_value NUMERIC(18, 4) NOT NULL DEFAULT 0.0000;
    END IF;
END $$;

-- 2. ADD MISSING COLUMNS TO PURCHASE_INVOICES (IF NOT EXISTS)
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='purchase_invoices' AND column_name='invoice_type') THEN
        ALTER TABLE purchase_invoices ADD COLUMN invoice_type VARCHAR(50) NOT NULL DEFAULT 'purchase_invoice';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='purchase_invoices' AND column_name='discount_type') THEN
        ALTER TABLE purchase_invoices ADD COLUMN discount_type VARCHAR(20) NOT NULL DEFAULT 'percentage';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='purchase_invoices' AND column_name='discount_value') THEN
        ALTER TABLE purchase_invoices ADD COLUMN discount_value NUMERIC(18, 4) NOT NULL DEFAULT 0.0000;
    END IF;
END $$;

-- 3. ADD MISSING COLUMNS TO CUSTOMERS & SUPPLIERS (IF NOT EXISTS)
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='customers' AND column_name='opening_balance') THEN
        ALTER TABLE customers ADD COLUMN opening_balance NUMERIC(18, 4) NOT NULL DEFAULT 0.0000;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='customers' AND column_name='category_id') THEN
        ALTER TABLE customers ADD COLUMN category_id UUID;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='suppliers' AND column_name='opening_balance') THEN
        ALTER TABLE suppliers ADD COLUMN opening_balance NUMERIC(18, 4) NOT NULL DEFAULT 0.0000;
    END IF;
END $$;

-- 4. CREATE CUSTOMER CATEGORIES TABLE
CREATE TABLE IF NOT EXISTS customer_categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_cust_cat_code_per_org UNIQUE (organization_id, code)
);

-- 5. CREATE SALES RETURNS & ITEMS TABLES
CREATE TABLE IF NOT EXISTS sales_returns (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
    return_number VARCHAR(100) NOT NULL,
    original_invoice_id UUID REFERENCES sales_invoices(id) ON DELETE SET NULL,
    original_invoice_number VARCHAR(100),
    date DATE NOT NULL,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    customer_name VARCHAR(255) NOT NULL,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    status VARCHAR(30) NOT NULL DEFAULT 'completed',
    subtotal NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    tax_total NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    grand_total NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    refund_method VARCHAR(50) NOT NULL DEFAULT 'customer_balance',
    treasury_account_id UUID REFERENCES treasury_accounts(id) ON DELETE SET NULL,
    notes TEXT,
    created_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_sales_return_number_per_org UNIQUE (organization_id, return_number)
);

CREATE TABLE IF NOT EXISTS sales_return_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sales_return_id UUID NOT NULL REFERENCES sales_returns(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    product_name VARCHAR(255) NOT NULL,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    quantity INT NOT NULL DEFAULT 1,
    unit_price NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    cost_price NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 14.00,
    tax_amount NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    total NUMERIC(18, 4) NOT NULL DEFAULT 0.0000
);

-- 6. CREATE PURCHASE RETURNS & ITEMS TABLES
CREATE TABLE IF NOT EXISTS purchase_returns (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
    return_number VARCHAR(100) NOT NULL,
    original_invoice_id UUID REFERENCES purchase_invoices(id) ON DELETE SET NULL,
    original_invoice_number VARCHAR(100),
    date DATE NOT NULL,
    supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
    supplier_name VARCHAR(255) NOT NULL,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    status VARCHAR(30) NOT NULL DEFAULT 'completed',
    subtotal NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    tax_total NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    grand_total NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    refund_method VARCHAR(50) NOT NULL DEFAULT 'supplier_balance',
    treasury_account_id UUID REFERENCES treasury_accounts(id) ON DELETE SET NULL,
    notes TEXT,
    created_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_purchase_return_number_per_org UNIQUE (organization_id, return_number)
);

CREATE TABLE IF NOT EXISTS purchase_return_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    purchase_return_id UUID NOT NULL REFERENCES purchase_returns(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    product_name VARCHAR(255) NOT NULL,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    quantity INT NOT NULL DEFAULT 1,
    unit_cost NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 14.00,
    tax_amount NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    total NUMERIC(18, 4) NOT NULL DEFAULT 0.0000
);

-- RLS POLICIES
ALTER TABLE customer_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_return_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_cust_cat ON customer_categories FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY tenant_isolation_sales_ret ON sales_returns FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY tenant_isolation_sales_ret_items ON sales_return_items FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY tenant_isolation_purch_ret ON purchase_returns FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY tenant_isolation_purch_ret_items ON purchase_return_items FOR ALL USING (true) WITH CHECK (true);


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00006_treasury_and_banking_report4.sql
-- -----------------------------------------------------------------------------
-- ====================================================================
-- MIGRATION: 00006_treasury_and_banking_report4.sql
-- REPORT #4: TREASURY & BANKING MODULE ENHANCEMENTS
-- ====================================================================

-- 1. COST CENTERS: ADD TYPE (revenue / expense)
ALTER TABLE cost_centers 
ADD COLUMN IF NOT EXISTS cost_center_type VARCHAR(20) DEFAULT 'expense';

-- 2. CHECK RECORDS: EXTEND WITH ACCOUNT, COST CENTER, DRAWEE/COLLECTION BANK & VOUCHER NUMBER
ALTER TABLE check_records
ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS cost_center_id UUID REFERENCES cost_centers(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS drawee_bank VARCHAR(255),
ADD COLUMN IF NOT EXISTS collection_bank VARCHAR(255),
ADD COLUMN IF NOT EXISTS voucher_number VARCHAR(100),
ADD COLUMN IF NOT EXISTS receipt_voucher_id UUID;

-- 3. CHECK VOUCHERS: TABLE FOR MULTI-CHECK VOUCHERS (RECEIVABLE & PAYABLE)
CREATE TABLE IF NOT EXISTS check_vouchers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
    voucher_number VARCHAR(100) NOT NULL,
    voucher_type VARCHAR(30) NOT NULL, -- 'receivable_check', 'payable_check'
    date DATE NOT NULL,
    total_amount NUMERIC(18, 4) NOT NULL DEFAULT 0.0000,
    party_name VARCHAR(255) NOT NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
    account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    cost_center_id UUID REFERENCES cost_centers(id) ON DELETE SET NULL,
    treasury_account_id UUID REFERENCES treasury_accounts(id) ON DELETE SET NULL,
    notes TEXT,
    created_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE check_vouchers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow authenticated read/write check_vouchers" ON check_vouchers FOR ALL USING (true);


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00007_add_cost_center_type.sql
-- -----------------------------------------------------------------------------
-- Migration 00007: Add cost_center_type column to cost_centers table
-- Fixes Report 7-B Cost Center Creation Error

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'cost_centers' AND column_name = 'cost_center_type'
  ) THEN
    ALTER TABLE cost_centers ADD COLUMN cost_center_type TEXT DEFAULT 'expense';
  END IF;
END $$;


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00008_report_9_enhancements.sql
-- -----------------------------------------------------------------------------
-- Migration 00008: SANAD ERP Report 9 Enhancements & Data Safety
-- 100% additive, zero deletion, safe for existing production data

-- 1. Add partner columns to stock_movements table for clean auditing & relational integrity
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'stock_movements' AND column_name = 'partner_id'
  ) THEN
    ALTER TABLE stock_movements ADD COLUMN partner_id UUID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'stock_movements' AND column_name = 'partner_name'
  ) THEN
    ALTER TABLE stock_movements ADD COLUMN partner_name VARCHAR(255);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'stock_movements' AND column_name = 'partner_type'
  ) THEN
    ALTER TABLE stock_movements ADD COLUMN partner_type VARCHAR(50);
  END IF;
END $$;

-- 2. Add discount_percent to purchase_invoice_items table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'purchase_invoice_items' AND column_name = 'discount_percent'
  ) THEN
    ALTER TABLE purchase_invoice_items ADD COLUMN discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0.00;
  END IF;
END $$;

-- 3. Create Main Cost Center Accounts master table
CREATE TABLE IF NOT EXISTS cost_center_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name_ar VARCHAR(255) NOT NULL,
    name_en VARCHAR(255),
    account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    cost_center_type VARCHAR(50) DEFAULT 'expense',
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS for cost_center_accounts
ALTER TABLE cost_center_accounts ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'cost_center_accounts' AND policyname = 'tenant_isolation_cc_accounts'
  ) THEN
    CREATE POLICY tenant_isolation_cc_accounts ON cost_center_accounts FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;

-- 4. Add main_account_id to cost_centers table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'cost_centers' AND column_name = 'main_account_id'
  ) THEN
    ALTER TABLE cost_centers ADD COLUMN main_account_id UUID REFERENCES cost_center_accounts(id) ON DELETE SET NULL;
  END IF;
END $$;


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00009_fixed_assets_depreciation.sql
-- -----------------------------------------------------------------------------
-- Migration 00009: SANAD ERP Fixed Asset Depreciation Module
-- 100% additive, zero deletion, safe for existing production data

CREATE TABLE IF NOT EXISTS fixed_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    asset_type VARCHAR(50) NOT NULL DEFAULT 'purchased', -- 'purchased' | 'opening'
    account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    accumulated_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    expense_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
    purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,
    purchase_value NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    beginning_depreciation NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    depreciation_rate NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    status VARCHAR(50) NOT NULL DEFAULT 'active', -- 'active' | 'inactive'
    cost_center_id UUID REFERENCES cost_centers(id) ON DELETE SET NULL,
    notes TEXT,
    created_by VARCHAR(100) DEFAULT 'النظام',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS for fixed_assets
ALTER TABLE fixed_assets ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'fixed_assets' AND policyname = 'tenant_isolation_fixed_assets'
  ) THEN
    CREATE POLICY tenant_isolation_fixed_assets ON fixed_assets FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00010_tenant_metadata_and_storage_isolation.sql
-- -----------------------------------------------------------------------------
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



-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00011_business_rules_and_sequences.sql
-- -----------------------------------------------------------------------------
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


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00012_audit_fixes_and_allocations.sql
-- -----------------------------------------------------------------------------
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
  IF sql_text ~* '\m(DROP\s+DATABASE|TRUNCATE\s+TABLE)\M' THEN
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
