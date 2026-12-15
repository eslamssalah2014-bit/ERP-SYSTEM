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
-- BEGIN MIGRATION: 00013_atomic_posting_functions.sql
-- -----------------------------------------------------------------------------
-- =============================================================================
-- Migration v00013: Atomic PostgreSQL Posting Engine, Concurrency Locks,
--                   Idempotency Keys & Schema Backstop Constraints
-- =============================================================================
-- Safe to run on tenants with existing data and 100% idempotent / re-runnable.
-- All PL/pgSQL functions live inside the tenant schema with:
--   SET search_path = <tenant_schema>, pg_temp
-- Execution is revoked from PUBLIC, anon, and authenticated (server role only).
-- =============================================================================

-- 1. Organization setting: posting_engine ('legacy' | 'rpc') + fiscal_year_start
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS posting_engine VARCHAR(20) NOT NULL DEFAULT 'legacy',
  ADD COLUMN IF NOT EXISTS fiscal_year_start VARCHAR(10) NOT NULL DEFAULT '01-01';

DO $$
DECLARE
  v_ns OID := (SELECT oid FROM pg_namespace WHERE nspname = current_schema());
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE connamespace = v_ns AND conname = 'chk_organizations_posting_engine'
  ) THEN
    ALTER TABLE organizations
      ADD CONSTRAINT chk_organizations_posting_engine
      CHECK (posting_engine IN ('legacy', 'rpc'));
  END IF;
END $$;

-- 2. Idempotency columns & partial unique indexes per document table
ALTER TABLE sales_invoices      ADD COLUMN IF NOT EXISTS client_request_id UUID;
ALTER TABLE purchase_invoices   ADD COLUMN IF NOT EXISTS client_request_id UUID;
ALTER TABLE sales_returns       ADD COLUMN IF NOT EXISTS client_request_id UUID;
ALTER TABLE purchase_returns    ADD COLUMN IF NOT EXISTS client_request_id UUID;
ALTER TABLE cash_receipts       ADD COLUMN IF NOT EXISTS client_request_id UUID;
ALTER TABLE cash_payments       ADD COLUMN IF NOT EXISTS client_request_id UUID;
ALTER TABLE stock_adjustments   ADD COLUMN IF NOT EXISTS client_request_id UUID;
ALTER TABLE pos_shifts          ADD COLUMN IF NOT EXISTS client_request_id UUID;
ALTER TABLE products            ADD COLUMN IF NOT EXISTS client_request_id UUID;
ALTER TABLE customers           ADD COLUMN IF NOT EXISTS client_request_id UUID;
ALTER TABLE suppliers           ADD COLUMN IF NOT EXISTS client_request_id UUID;
ALTER TABLE journal_entries     ADD COLUMN IF NOT EXISTS client_request_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_inv_client_req      ON sales_invoices    (organization_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_purch_inv_client_req      ON purchase_invoices (organization_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_ret_client_req      ON sales_returns     (organization_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_purch_ret_client_req      ON purchase_returns  (organization_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_rcp_client_req       ON cash_receipts     (organization_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_pay_client_req       ON cash_payments     (organization_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_adj_client_req      ON stock_adjustments (organization_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_shifts_client_req     ON pos_shifts        (organization_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_client_req       ON products          (organization_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_client_req      ON customers         (organization_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_suppliers_client_req      ON suppliers         (organization_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_journal_ent_client_req    ON journal_entries   (organization_id, client_request_id) WHERE client_request_id IS NOT NULL;

-- 3. Backstop Schema Constraints (CHECK >= 0 & Unique Document Numbers per Type)
DO $$
DECLARE
  v_ns OID := (SELECT oid FROM pg_namespace WHERE nspname = current_schema());
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = v_ns AND conname = 'chk_sales_inv_nonneg') THEN
    ALTER TABLE sales_invoices
      ADD CONSTRAINT chk_sales_inv_nonneg
      CHECK (grand_total >= 0 AND paid_amount >= 0 AND returned_amount >= 0 AND initial_paid_amount >= 0 AND due_amount >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = v_ns AND conname = 'chk_purch_inv_nonneg') THEN
    ALTER TABLE purchase_invoices
      ADD CONSTRAINT chk_purch_inv_nonneg
      CHECK (grand_total >= 0 AND paid_amount >= 0 AND returned_amount >= 0 AND initial_paid_amount >= 0 AND due_amount >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = v_ns AND conname = 'chk_sales_ret_nonneg') THEN
    ALTER TABLE sales_returns
      ADD CONSTRAINT chk_sales_ret_nonneg
      CHECK (subtotal >= 0 AND tax_total >= 0 AND grand_total >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = v_ns AND conname = 'chk_purch_ret_nonneg') THEN
    ALTER TABLE purchase_returns
      ADD CONSTRAINT chk_purch_ret_nonneg
      CHECK (subtotal >= 0 AND tax_total >= 0 AND grand_total >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = v_ns AND conname = 'chk_cash_rcp_amt_pos') THEN
    ALTER TABLE cash_receipts
      ADD CONSTRAINT chk_cash_rcp_amt_pos CHECK (amount > 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = v_ns AND conname = 'chk_cash_pay_amt_pos') THEN
    ALTER TABLE cash_payments
      ADD CONSTRAINT chk_cash_pay_amt_pos CHECK (amount > 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = v_ns AND conname = 'chk_jl_nonneg') THEN
    ALTER TABLE journal_lines
      ADD CONSTRAINT chk_jl_nonneg CHECK (debit >= 0 AND credit >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = v_ns AND conname = 'chk_je_nonneg') THEN
    ALTER TABLE journal_entries
      ADD CONSTRAINT chk_je_nonneg CHECK (total_debit >= 0 AND total_credit >= 0) NOT VALID;
  END IF;

  -- Unique document numbers per document table
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = v_ns AND conname = 'uq_cash_receipts_org_num') THEN
    IF NOT EXISTS (
      SELECT 1 FROM cash_receipts GROUP BY organization_id, receipt_number HAVING COUNT(*) > 1
    ) THEN
      ALTER TABLE cash_receipts ADD CONSTRAINT uq_cash_receipts_org_num UNIQUE (organization_id, receipt_number);
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = v_ns AND conname = 'uq_cash_payments_org_num') THEN
    IF NOT EXISTS (
      SELECT 1 FROM cash_payments GROUP BY organization_id, payment_number HAVING COUNT(*) > 1
    ) THEN
      ALTER TABLE cash_payments ADD CONSTRAINT uq_cash_payments_org_num UNIQUE (organization_id, payment_number);
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace = v_ns AND conname = 'uq_journal_entries_org_num') THEN
    IF NOT EXISTS (
      SELECT 1 FROM journal_entries GROUP BY organization_id, entry_number HAVING COUNT(*) > 1
    ) THEN
      ALTER TABLE journal_entries ADD CONSTRAINT uq_journal_entries_org_num UNIQUE (organization_id, entry_number);
    END IF;
  END IF;
END $$;

-- 4. Install Schema-Bound Triggers & Atomic Posting Functions (SET search_path = <tenant_schema>, pg_temp)
DO $$
DECLARE
  v_schema TEXT := current_schema();
  v_fn TEXT;
BEGIN
  -- 4a. Trigger function: enforce leaf accounts on journal_lines
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I._trg_journal_lines_leaf_guard()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_acc RECORD;
    BEGIN
      SELECT id, code, name_ar, organization_id INTO v_acc FROM accounts WHERE id = NEW.account_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING
          ERRCODE = 'P0001',
          MESSAGE = 'COA_ACCOUNTS_MISSING',
          DETAIL = jsonb_build_object('accountId', NEW.account_id)::text;
      END IF;
      IF EXISTS (
        SELECT 1 FROM accounts c
         WHERE c.id <> NEW.account_id
           AND (
             c.parent_id = NEW.account_id
             OR (
               c.parent_id IS NULL
               AND c.organization_id = v_acc.organization_id
               AND length(c.code) > length(v_acc.code)
               AND left(c.code, length(v_acc.code)) = v_acc.code
             )
           )
      ) THEN
        RAISE EXCEPTION USING
          ERRCODE = 'P0001',
          MESSAGE = 'NON_LEAF_ACCOUNT_POSTING',
          DETAIL = jsonb_build_object('accountId', NEW.account_id, 'accountCode', v_acc.code, 'accountName', v_acc.name_ar)::text;
      END IF;
      RETURN NEW;
    END;
    $b$;
  $f$, v_schema, v_schema);

  DROP TRIGGER IF EXISTS trg_journal_lines_leaf_guard ON journal_lines;
  CREATE TRIGGER trg_journal_lines_leaf_guard
    BEFORE INSERT OR UPDATE ON journal_lines
    FOR EACH ROW EXECUTE FUNCTION _trg_journal_lines_leaf_guard();

  -- 4b. Deferrable constraint trigger: reject any unbalanced or zero-total posted JE at commit
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I._trg_journal_balance_check()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_je_id UUID;
      v_je RECORD;
      v_sum_dr NUMERIC(18,2);
      v_sum_cr NUMERIC(18,2);
      v_cnt INT;
    BEGIN
      IF TG_TABLE_NAME = 'journal_entries' THEN
        v_je_id := NEW.id;
      ELSE
        v_je_id := COALESCE(NEW.journal_entry_id, OLD.journal_entry_id);
      END IF;
      IF v_je_id IS NULL THEN
        RETURN NULL;
      END IF;

      SELECT id, status, ROUND(total_debit::numeric, 2) AS td, ROUND(total_credit::numeric, 2) AS tc
        INTO v_je
        FROM journal_entries
       WHERE id = v_je_id;

      IF NOT FOUND THEN
        -- Parent JE deleted in the same transaction
        RETURN NULL;
      END IF;

      SELECT ROUND(COALESCE(SUM(debit), 0)::numeric, 2),
             ROUND(COALESCE(SUM(credit), 0)::numeric, 2),
             COUNT(*)
        INTO v_sum_dr, v_sum_cr, v_cnt
        FROM journal_lines
       WHERE journal_entry_id = v_je_id;

      IF v_je.status = 'posted' THEN
        IF v_cnt = 0 OR v_sum_dr <= 0 OR v_sum_dr <> v_sum_cr OR v_je.td <> v_sum_dr OR v_je.tc <> v_sum_cr THEN
          RAISE EXCEPTION USING
            ERRCODE = 'P0001',
            MESSAGE = 'UNBALANCED_JOURNAL_ENTRY',
            DETAIL = jsonb_build_object(
              'journalEntryId', v_je_id,
              'lineCount', v_cnt,
              'linesDebit', v_sum_dr,
              'linesCredit', v_sum_cr,
              'headerDebit', v_je.td,
              'headerCredit', v_je.tc
            )::text;
        END IF;
      ELSE
        IF v_sum_dr <> v_sum_cr THEN
          RAISE EXCEPTION USING
            ERRCODE = 'P0001',
            MESSAGE = 'UNBALANCED_JOURNAL_ENTRY',
            DETAIL = jsonb_build_object(
              'journalEntryId', v_je_id,
              'linesDebit', v_sum_dr,
              'linesCredit', v_sum_cr
            )::text;
        END IF;
      END IF;
      RETURN NULL;
    END;
    $b$;
  $f$, v_schema, v_schema);

  DROP TRIGGER IF EXISTS trg_je_balance_on_lines ON journal_lines;
  CREATE CONSTRAINT TRIGGER trg_je_balance_on_lines
    AFTER INSERT OR UPDATE OR DELETE ON journal_lines
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION _trg_journal_balance_check();

  DROP TRIGGER IF EXISTS trg_je_balance_on_header ON journal_entries;
  CREATE CONSTRAINT TRIGGER trg_je_balance_on_header
    AFTER INSERT OR UPDATE ON journal_entries
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION _trg_journal_balance_check();

  -- 4c. Backstop trigger: enforce non-negative stock when allow_negative_stock = FALSE
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I._trg_stock_nonneg_guard()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_allow BOOLEAN := FALSE;
    BEGIN
      IF NEW.quantity < 0 THEN
        SELECT COALESCE(o.allow_negative_stock, FALSE) INTO v_allow
          FROM warehouses w
          JOIN organizations o ON o.id = w.organization_id
         WHERE w.id = NEW.warehouse_id
         LIMIT 1;
        IF v_allow IS NULL THEN
          SELECT COALESCE(allow_negative_stock, FALSE) INTO v_allow FROM organizations LIMIT 1;
        END IF;
        IF NOT COALESCE(v_allow, FALSE) THEN
          RAISE EXCEPTION USING
            ERRCODE = 'P0001',
            MESSAGE = 'INSUFFICIENT_STOCK',
            DETAIL = jsonb_build_object('productId', NEW.product_id, 'warehouseId', NEW.warehouse_id, 'resultingQuantity', NEW.quantity)::text;
        END IF;
      END IF;
      RETURN NEW;
    END;
    $b$;
  $f$, v_schema, v_schema);

  DROP TRIGGER IF EXISTS trg_stock_nonneg_guard ON product_warehouse_stock;
  CREATE TRIGGER trg_stock_nonneg_guard
    BEFORE INSERT OR UPDATE ON product_warehouse_stock
    FOR EACH ROW EXECUTE FUNCTION _trg_stock_nonneg_guard();

  -- ===========================================================================
  -- 5. INTERNAL HELPERS
  -- ===========================================================================

  -- 5a. Sequential gapless document number (locks document_sequences FOR UPDATE)
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I._erp_next_doc_number(
      p_org_id UUID,
      p_prefix VARCHAR,
      p_year INT DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::INT
    ) RETURNS VARCHAR
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_existing_max INT := 0;
      v_cur_seq INT := 0;
      v_next INT;
      v_candidate VARCHAR;
      v_pattern TEXT := '^' || p_prefix || '-' || p_year::TEXT || '-(\d+)$';
      v_exists BOOLEAN;
    BEGIN
      INSERT INTO document_sequences (organization_id, prefix, fiscal_year, last_number, updated_at)
      VALUES (p_org_id, p_prefix, p_year, 0, NOW())
      ON CONFLICT (organization_id, prefix, fiscal_year) DO NOTHING;

      SELECT last_number INTO v_cur_seq
        FROM document_sequences
       WHERE organization_id = p_org_id AND prefix = p_prefix AND fiscal_year = p_year
       FOR UPDATE;

      IF p_prefix IN ('INV', 'POS', 'QUOT') THEN
        SELECT COALESCE(MAX((regexp_match(invoice_number, v_pattern))[1]::INT), 0) INTO v_existing_max
          FROM sales_invoices WHERE organization_id = p_org_id AND invoice_number ~ v_pattern;
      ELSIF p_prefix IN ('PINV', 'PO') THEN
        SELECT COALESCE(MAX((regexp_match(invoice_number, v_pattern))[1]::INT), 0) INTO v_existing_max
          FROM purchase_invoices WHERE organization_id = p_org_id AND invoice_number ~ v_pattern;
      ELSIF p_prefix = 'SRET' THEN
        SELECT COALESCE(MAX((regexp_match(return_number, v_pattern))[1]::INT), 0) INTO v_existing_max
          FROM sales_returns WHERE organization_id = p_org_id AND return_number ~ v_pattern;
      ELSIF p_prefix = 'PRET' THEN
        SELECT COALESCE(MAX((regexp_match(return_number, v_pattern))[1]::INT), 0) INTO v_existing_max
          FROM purchase_returns WHERE organization_id = p_org_id AND return_number ~ v_pattern;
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

      v_next := GREATEST(COALESCE(v_cur_seq, 0), COALESCE(v_existing_max, 0)) + 1;

      LOOP
        v_candidate := p_prefix || '-' || p_year::TEXT || '-' || LPAD(v_next::TEXT, 4, '0');
        v_exists := FALSE;
        IF p_prefix IN ('INV', 'POS', 'QUOT') THEN
          SELECT EXISTS(SELECT 1 FROM sales_invoices WHERE organization_id = p_org_id AND invoice_number = v_candidate) INTO v_exists;
        ELSIF p_prefix IN ('PINV', 'PO') THEN
          SELECT EXISTS(SELECT 1 FROM purchase_invoices WHERE organization_id = p_org_id AND invoice_number = v_candidate) INTO v_exists;
        ELSIF p_prefix = 'SRET' THEN
          SELECT EXISTS(SELECT 1 FROM sales_returns WHERE organization_id = p_org_id AND return_number = v_candidate) INTO v_exists;
        ELSIF p_prefix = 'PRET' THEN
          SELECT EXISTS(SELECT 1 FROM purchase_returns WHERE organization_id = p_org_id AND return_number = v_candidate) INTO v_exists;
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
      END LOOP;

      UPDATE document_sequences
         SET last_number = v_next, updated_at = NOW()
       WHERE organization_id = p_org_id AND prefix = p_prefix AND fiscal_year = p_year;

      RETURN v_candidate;
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 5b. Fiscal period / PeriodClosing guard
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I._erp_assert_open_period(
      p_org_id UUID,
      p_date DATE
    ) RETURNS VOID
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_closed_date DATE;
    BEGIN
      SELECT MAX(closing_date) INTO v_closed_date
        FROM period_closings
       WHERE organization_id = p_org_id
         AND closing_date >= p_date;
      IF v_closed_date IS NOT NULL THEN
        RAISE EXCEPTION USING
          ERRCODE = 'P0001',
          MESSAGE = 'PERIOD_CLOSED',
          DETAIL = jsonb_build_object('postingDate', p_date, 'closedThrough', v_closed_date)::text;
      END IF;
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 5c. Leaf account resolver by priority code array + optional fallback type
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I._erp_resolve_leaf_account(
      p_org_id UUID,
      p_codes TEXT[],
      p_fallback_type VARCHAR DEFAULT NULL,
      OUT id UUID,
      OUT code VARCHAR,
      OUT name_ar VARCHAR
    ) RETURNS RECORD
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_code TEXT;
    BEGIN
      FOREACH v_code IN ARRAY p_codes LOOP
        SELECT a.id, a.code, a.name_ar
          INTO id, code, name_ar
          FROM accounts a
         WHERE a.organization_id = p_org_id
           AND a.code = v_code
           AND NOT EXISTS (
             SELECT 1 FROM accounts c
              WHERE c.id <> a.id
                AND (
                  c.parent_id = a.id
                  OR (
                    c.parent_id IS NULL
                    AND c.organization_id = a.organization_id
                    AND length(c.code) > length(a.code)
                    AND left(c.code, length(a.code)) = a.code
                  )
                )
           )
         LIMIT 1;
        IF id IS NOT NULL THEN
          RETURN;
        END IF;
      END LOOP;

      IF p_fallback_type IS NOT NULL THEN
        SELECT a.id, a.code, a.name_ar
          INTO id, code, name_ar
          FROM accounts a
         WHERE a.organization_id = p_org_id
           AND a.type = p_fallback_type
           AND NOT EXISTS (
             SELECT 1 FROM accounts c
              WHERE c.id <> a.id
                AND (
                  c.parent_id = a.id
                  OR (
                    c.parent_id IS NULL
                    AND c.organization_id = a.organization_id
                    AND length(c.code) > length(a.code)
                    AND left(c.code, length(a.code)) = a.code
                  )
                )
           )
         ORDER BY a.code ASC
         LIMIT 1;
      END IF;
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 5d. Recalculate Kardex running balance for one (product_id, warehouse_id)
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I._erp_recalc_kardex(
      p_product_id UUID,
      p_warehouse_id UUID
    ) RETURNS VOID
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      r RECORD;
      v_running NUMERIC := 0;
    BEGIN
      FOR r IN
        SELECT id, quantity, balance_quantity
          FROM stock_movements
         WHERE product_id = p_product_id
           AND warehouse_id = p_warehouse_id
         ORDER BY date ASC,
                  CASE WHEN movement_type = 'opening_balance' THEN 0 ELSE 1 END ASC,
                  created_at ASC,
                  id ASC
      LOOP
        v_running := v_running + COALESCE(r.quantity, 0);
        IF COALESCE(r.balance_quantity, 0) <> v_running THEN
          UPDATE stock_movements SET balance_quantity = ROUND(v_running)::INT WHERE id = r.id;
        END IF;
      END LOOP;
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 5e. Recompute invoice financial state strictly from initial_paid_amount + voucher_allocations + returns
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I._erp_recompute_invoice(
      p_kind VARCHAR,
      p_invoice_id UUID
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_grand NUMERIC(18,2) := 0;
      v_initial NUMERIC(18,2) := 0;
      v_alloc NUMERIC(18,2) := 0;
      v_ret NUMERIC(18,2) := 0;
      v_max_settle NUMERIC(18,2) := 0;
      v_paid NUMERIC(18,2) := 0;
      v_due NUMERIC(18,2) := 0;
      v_status VARCHAR(30) := 'unpaid';
      v_cur_status VARCHAR(30);
    BEGIN
      IF p_kind = 'sales' THEN
        SELECT ROUND(grand_total::numeric, 2), ROUND(COALESCE(initial_paid_amount, 0)::numeric, 2), status
          INTO v_grand, v_initial, v_cur_status
          FROM sales_invoices
         WHERE id = p_invoice_id
         FOR UPDATE;
        IF NOT FOUND THEN RETURN NULL; END IF;

        SELECT ROUND(COALESCE(SUM(va.amount), 0)::numeric, 2)
          INTO v_alloc
          FROM voucher_allocations va
          JOIN cash_receipts cr ON cr.id = va.voucher_id
         WHERE va.invoice_id = p_invoice_id
           AND va.voucher_type IN ('cash_receipt', 'receipt');

        SELECT ROUND(COALESCE(SUM(sr.grand_total), 0)::numeric, 2)
          INTO v_ret
          FROM sales_returns sr
         WHERE sr.original_invoice_id = p_invoice_id
           AND COALESCE(sr.status, 'completed') <> 'cancelled';
      ELSE
        SELECT ROUND(grand_total::numeric, 2), ROUND(COALESCE(initial_paid_amount, 0)::numeric, 2), status
          INTO v_grand, v_initial, v_cur_status
          FROM purchase_invoices
         WHERE id = p_invoice_id
         FOR UPDATE;
        IF NOT FOUND THEN RETURN NULL; END IF;

        SELECT ROUND(COALESCE(SUM(va.amount), 0)::numeric, 2)
          INTO v_alloc
          FROM voucher_allocations va
          JOIN cash_payments cp ON cp.id = va.voucher_id
         WHERE va.invoice_id = p_invoice_id
           AND va.voucher_type IN ('cash_payment', 'payment');

        SELECT ROUND(COALESCE(SUM(pr.grand_total), 0)::numeric, 2)
          INTO v_ret
          FROM purchase_returns pr
         WHERE pr.original_invoice_id = p_invoice_id
           AND COALESCE(pr.status, 'completed') <> 'cancelled';
      END IF;

      v_ret := LEAST(v_grand, GREATEST(0, v_ret));
      v_max_settle := GREATEST(0, ROUND((v_grand - v_ret)::numeric, 2));
      v_paid := LEAST(v_max_settle, ROUND((GREATEST(0, v_initial) + GREATEST(0, v_alloc))::numeric, 2));
      v_due := GREATEST(0, ROUND((v_max_settle - v_paid)::numeric, 2));

      IF v_cur_status IN ('cancelled', 'draft') THEN
        v_status := v_cur_status;
      ELSIF v_grand > 0 AND v_ret >= v_grand - 0.01 THEN
        v_status := 'returned';
      ELSIF v_due <= 0.01 THEN
        v_status := 'paid';
      ELSIF v_paid > 0.01 THEN
        v_status := 'partially_paid';
      ELSE
        v_status := 'unpaid';
      END IF;

      IF p_kind = 'sales' THEN
        UPDATE sales_invoices
           SET returned_amount = v_ret,
               paid_amount = v_paid,
               due_amount = v_due,
               status = v_status
         WHERE id = p_invoice_id;
      ELSE
        UPDATE purchase_invoices
           SET returned_amount = v_ret,
               paid_amount = v_paid,
               due_amount = v_due,
               status = v_status
         WHERE id = p_invoice_id;
      END IF;

      RETURN jsonb_build_object(
        'paidAmount', v_paid,
        'returnedAmount', v_ret,
        'dueAmount', v_due,
        'status', v_status
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 5f. Compute & sync stored balances on accounts, customers, suppliers, treasury_accounts from ledger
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
      UPDATE treasury_accounts tr
         SET balance = COALESCE(calc.bal, 0)
        FROM (
          SELECT t.id,
                 ROUND(COALESCE(SUM(
                   CASE
                     WHEN COALESCE(je.status, 'posted') NOT IN ('cancelled', 'draft')
                      AND (
                        position('[SUB:treas_' || t.id::text || ']' IN COALESCE(jl.description, '')) > 0
                        OR (
                          position('[SUB:treas_' IN COALESCE(jl.description, '')) = 0
                          AND (jl.account_id = t.gl_account_id OR a.code IN ('1101001', '1101002', '1110', '1115'))
                          AND (
                            (je.reference_type = 'cash_receipt' AND EXISTS (SELECT 1 FROM cash_receipts cr WHERE cr.id = je.reference_id AND cr.treasury_account_id = t.id))
                            OR (je.reference_type = 'cash_payment' AND EXISTS (SELECT 1 FROM cash_payments cp WHERE cp.id = je.reference_id AND cp.treasury_account_id = t.id))
                            OR (je.reference_type = 'sales_return' AND EXISTS (SELECT 1 FROM sales_returns sr WHERE sr.id = je.reference_id AND sr.treasury_account_id = t.id))
                            OR (je.reference_type = 'purchase_return' AND EXISTS (SELECT 1 FROM purchase_returns pr WHERE pr.id = je.reference_id AND pr.treasury_account_id = t.id))
                            OR (
                              je.reference_type NOT IN ('cash_receipt', 'cash_payment', 'sales_return', 'purchase_return', 'sales_invoice')
                              AND jl.account_id = t.gl_account_id
                              AND t.is_default = TRUE
                            )
                          )
                        )
                      )
                     THEN (COALESCE(jl.debit, 0) - COALESCE(jl.credit, 0))
                     ELSE 0
                   END
                 ), 0)::numeric, 2) AS bal
            FROM treasury_accounts t
            LEFT JOIN journal_entries je ON je.organization_id = t.organization_id
            LEFT JOIN journal_lines jl ON jl.journal_entry_id = je.id
            LEFT JOIN accounts a ON a.id = jl.account_id
           WHERE t.organization_id = p_org_id
           GROUP BY t.id
        ) calc
       WHERE tr.id = calc.id AND tr.balance IS DISTINCT FROM calc.bal;
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 5g. Write audit_logs row
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I._erp_write_audit_log(
      p_org_id UUID,
      p_actor_user_id UUID,
      p_actor_name VARCHAR,
      p_action VARCHAR,
      p_entity_type VARCHAR,
      p_entity_id VARCHAR,
      p_summary TEXT,
      p_before JSONB DEFAULT NULL,
      p_after JSONB DEFAULT NULL
    ) RETURNS VOID
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_user_id UUID := NULL;
      v_user_name VARCHAR(255) := COALESCE(NULLIF(p_actor_name, ''), 'النظام');
      v_ts TIMESTAMPTZ := NOW();
      v_details JSONB;
    BEGIN
      IF p_actor_user_id IS NOT NULL THEN
        SELECT id, COALESCE(NULLIF(name, ''), v_user_name)
          INTO v_user_id, v_user_name
          FROM users
         WHERE id = p_actor_user_id;
      END IF;

      v_details := jsonb_build_object(
        'summary', p_summary,
        'entityType', p_entity_type,
        'entityId', p_entity_id,
        'action', p_action,
        'before', COALESCE(p_before, 'null'::jsonb),
        'after', COALESCE(p_after, 'null'::jsonb),
        'timestamp', to_char(v_ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      );

      INSERT INTO audit_logs (
        id, organization_id, user_id, user_name, action, entity_type, entity_id, details, created_at
      ) VALUES (
        gen_random_uuid(), p_org_id, v_user_id, v_user_name, p_action, p_entity_type, p_entity_id, v_details::text, v_ts
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 5h. Resolve ledger treasury balance cleanly
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I._erp_get_treasury_ledger_balance(
      p_org_id UUID,
      p_treasury_id UUID
    ) RETURNS NUMERIC
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_bal NUMERIC(18,2) := 0;
      v_has_lines BOOLEAN := FALSE;
      v_stored NUMERIC(18,2) := 0;
    BEGIN
      SELECT ROUND(COALESCE(balance, 0)::numeric, 2) INTO v_stored FROM treasury_accounts WHERE id = p_treasury_id;
      SELECT EXISTS(
        SELECT 1
          FROM journal_lines jl
          JOIN journal_entries je ON je.id = jl.journal_entry_id
         WHERE je.organization_id = p_org_id
           AND COALESCE(je.status, 'posted') NOT IN ('cancelled', 'draft')
      ) INTO v_has_lines;
      IF NOT v_has_lines THEN
        RETURN COALESCE(v_stored, 0);
      END IF;

      PERFORM _erp_sync_balances(p_org_id);
      SELECT ROUND(COALESCE(balance, 0)::numeric, 2) INTO v_bal FROM treasury_accounts WHERE id = p_treasury_id;
      RETURN COALESCE(v_bal, 0);
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- ===========================================================================
  -- 6. PUBLIC ATOMIC POSTING FUNCTIONS
  -- ===========================================================================

  -- 6a. OPEN POS SHIFT
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.open_pos_shift(
      p_payload JSONB,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_org_id UUID := COALESCE(NULLIF(p_payload->>'organizationId', '')::uuid, (SELECT id FROM organizations LIMIT 1));
      v_branch_id UUID := NULLIF(p_payload->>'branchId', '')::uuid;
      v_treas_id UUID := NULLIF(p_payload->>'treasuryAccountId', '')::uuid;
      v_req_id UUID := NULLIF(COALESCE(p_payload->>'clientRequestId', p_payload->>'client_request_id'), '')::uuid;
      v_opening NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'openingBalance')::numeric, (p_payload->>'openingCash')::numeric, 0), 2);
      v_notes TEXT := NULLIF(p_payload->>'notes', '');
      v_user_id UUID := NULL;
      v_user_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'الكاشير');
      v_existing RECORD;
      v_shift RECORD;
    BEGIN
      IF v_req_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM pos_shifts WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          RETURN jsonb_build_object('success', true, 'idempotent', true, 'data', to_jsonb(v_existing));
        END IF;
      END IF;

      -- Check if open shift already exists for this org (return it idempotently, matching legacy)
      SELECT * INTO v_existing FROM pos_shifts WHERE organization_id = v_org_id AND status = 'open' ORDER BY opened_at DESC LIMIT 1 FOR UPDATE;
      IF FOUND THEN
        RETURN jsonb_build_object('success', true, 'data', to_jsonb(v_existing));
      END IF;

      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_treas_id IS NULL THEN
        SELECT id INTO v_treas_id FROM treasury_accounts WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1;
      END IF;
      IF p_actor_user_id IS NOT NULL THEN
        SELECT id, COALESCE(NULLIF(name, ''), v_user_name) INTO v_user_id, v_user_name FROM users WHERE id = p_actor_user_id;
      END IF;

      INSERT INTO pos_shifts (
        id, organization_id, branch_id, treasury_account_id, user_id, user_name,
        opening_balance, closing_balance, status, notes, opened_at, closed_at, client_request_id
      ) VALUES (
        gen_random_uuid(), v_org_id, v_branch_id, v_treas_id, v_user_id, v_user_name,
        v_opening, NULL, 'open', v_notes, NOW(), NULL, v_req_id
      )
      RETURNING * INTO v_shift;

      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_user_name, 'create', 'pos_shift', v_shift.id::text,
        'فتح وردية كاشير برصيد افتتاحي ' || v_opening::text, NULL, to_jsonb(v_shift)
      );

      RETURN jsonb_build_object('success', true, 'data', to_jsonb(v_shift));
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 6b. CLOSE POS SHIFT
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.close_pos_shift(
      p_payload JSONB,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_org_id UUID := COALESCE(NULLIF(p_payload->>'organizationId', '')::uuid, (SELECT id FROM organizations LIMIT 1));
      v_target_id UUID := NULLIF(COALESCE(p_payload->>'shiftId', p_payload->>'id'), '')::uuid;
      v_shift RECORD;
      v_inv RECORD;
      v_cash_sales NUMERIC(18,2) := 0;
      v_card_sales NUMERIC(18,2) := 0;
      v_credit_sales NUMERIC(18,2) := 0;
      v_total_sales NUMERIC(18,2) := 0;
      v_inv_count INT := 0;
      v_pospay_raw TEXT;
      v_pospay JSONB;
      v_sp JSONB;
      v_expected NUMERIC(18,2);
      v_closing NUMERIC(18,2);
      v_closed_at TIMESTAMPTZ := NOW();
      v_before JSONB;
      v_after JSONB;
      v_notes TEXT;
    BEGIN
      IF v_target_id IS NOT NULL THEN
        SELECT * INTO v_shift FROM pos_shifts WHERE organization_id = v_org_id AND id = v_target_id FOR UPDATE;
      ELSE
        SELECT * INTO v_shift FROM pos_shifts WHERE organization_id = v_org_id AND status = 'open' ORDER BY opened_at DESC LIMIT 1 FOR UPDATE;
      END IF;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'NO_OPEN_POS_SHIFT';
      END IF;
      v_before := to_jsonb(v_shift);

      FOR v_inv IN
        SELECT id, grand_total, paid_amount, due_amount, notes
          FROM sales_invoices
         WHERE pos_shift_id = v_shift.id
           AND COALESCE(status, 'unpaid') <> 'cancelled'
      LOOP
        v_inv_count := v_inv_count + 1;
        v_total_sales := ROUND((v_total_sales + COALESCE(v_inv.grand_total, 0))::numeric, 2);
        v_pospay := NULL;
        IF v_inv.notes IS NOT NULL AND position('[POSPAY:' IN v_inv.notes) > 0 THEN
          BEGIN
            v_pospay_raw := substring(v_inv.notes FROM '\[POSPAY:(\{.*\})\]');
            -- Extract balanced JSON starting after [POSPAY:
            v_pospay := (regexp_match(v_inv.notes, '\[POSPAY:(\{.*?\})(?:\]\[|\]\s|$)'))[1]::jsonb;
          EXCEPTION WHEN OTHERS THEN
            v_pospay := NULL;
          END;
        END IF;

        IF v_pospay IS NOT NULL AND jsonb_typeof(v_pospay->'paymentSplits') = 'array' AND jsonb_array_length(v_pospay->'paymentSplits') > 0 THEN
          FOR v_sp IN SELECT * FROM jsonb_array_elements(v_pospay->'paymentSplits') LOOP
            IF v_sp->>'method' = 'cash' THEN
              v_cash_sales := ROUND((v_cash_sales + COALESCE((v_sp->>'amount')::numeric, 0))::numeric, 2);
            ELSIF v_sp->>'method' = 'card' THEN
              v_card_sales := ROUND((v_card_sales + COALESCE((v_sp->>'amount')::numeric, 0))::numeric, 2);
            ELSE
              v_credit_sales := ROUND((v_credit_sales + COALESCE((v_sp->>'amount')::numeric, 0))::numeric, 2);
            END IF;
          END LOOP;
        ELSE
          v_cash_sales := ROUND((v_cash_sales + COALESCE(v_inv.paid_amount, 0))::numeric, 2);
          v_credit_sales := ROUND((v_credit_sales + COALESCE(v_inv.due_amount, 0))::numeric, 2);
        END IF;
      END LOOP;

      v_expected := ROUND((COALESCE(v_shift.opening_balance, 0) + v_cash_sales)::numeric, 2);
      v_closing := ROUND(COALESCE((p_payload->>'closingBalance')::numeric, (p_payload->>'actualCash')::numeric, v_expected), 2);
      v_notes := COALESCE(NULLIF(p_payload->>'notes', ''), v_shift.notes);

      UPDATE pos_shifts
         SET closing_balance = v_closing, status = 'closed', notes = v_notes, closed_at = v_closed_at
       WHERE id = v_shift.id
       RETURNING * INTO v_shift;

      v_after := to_jsonb(v_shift) || jsonb_build_object(
        'expected_closing_balance', v_expected,
        'total_sales', v_total_sales,
        'cash_sales', v_cash_sales,
        'card_sales', v_card_sales,
        'credit_sales', v_credit_sales,
        'invoice_count', v_inv_count
      );

      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_shift.user_name, 'update', 'pos_shift', v_shift.id::text,
        'إغلاق وردية الكاشير برصيد ختامي ' || v_closing::text, v_before, v_after
      );

      RETURN jsonb_build_object('success', true, 'data', v_after);
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 6c. POST PRODUCT OPENING STOCK / CREATE PRODUCT
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_product_opening_stock(
      p_payload JSONB,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_org_id UUID := COALESCE(NULLIF(p_payload->>'organizationId', '')::uuid, (SELECT id FROM organizations LIMIT 1));
      v_req_id UUID := NULLIF(COALESCE(p_payload->>'clientRequestId', p_payload->>'client_request_id'), '')::uuid;
      v_prod_id UUID := NULLIF(p_payload->>'id', '')::uuid;
      v_existing RECORD;
      v_sku VARCHAR(100) := BTRIM(COALESCE(p_payload->>'sku', ''));
      v_cost NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'costPrice')::numeric, 0), 2);
      v_sell NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'sellingPrice')::numeric, 0), 2);
      v_tax NUMERIC(5,2) := ROUND(COALESCE((p_payload->>'taxRate')::numeric, 14), 2);
      v_min_stock INT := COALESCE((p_payload->>'minStockLevel')::int, 5);
      v_cat_id UUID := NULLIF(p_payload->>'categoryId', '')::uuid;
      v_unit_id UUID := NULLIF(p_payload->>'unitId', '')::uuid;
      v_branch_id UUID := NULLIF(p_payload->>'branchId', '')::uuid;
      v_wh_stock JSONB := COALESCE(p_payload->'warehouseStock', '{}'::jsonb);
      v_wh_rec RECORD;
      v_wh_id UUID;
      v_qty INT;
      v_total_qty NUMERIC := 0;
      v_total_val NUMERIC(18,2) := 0;
      v_fy_start VARCHAR(10);
      v_opening_date DATE;
      v_inv_acc RECORD;
      v_eq_acc RECORD;
      v_je_id UUID;
      v_je_num VARCHAR(100);
      v_prod RECORD;
      v_stock_map JSONB := '{}'::jsonb;
      v_je_json JSONB := NULL;
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
      v_desc TEXT;
    BEGIN
      IF v_req_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM products WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          SELECT COALESCE(jsonb_object_agg(warehouse_id::text, quantity), '{}'::jsonb) INTO v_stock_map
            FROM product_warehouse_stock WHERE product_id = v_existing.id;
          RETURN jsonb_build_object(
            'success', true, 'idempotent', true,
            'data', jsonb_build_object(
              'id', v_existing.id, 'organizationId', v_existing.organization_id, 'sku', v_existing.sku,
              'barcode', COALESCE(v_existing.barcode, ''), 'nameAr', v_existing.name_ar, 'nameEn', v_existing.name_en,
              'costPrice', v_existing.cost_price, 'sellingPrice', v_existing.selling_price,
              'taxRate', v_existing.tax_rate, 'minStockLevel', v_existing.min_stock_level,
              'categoryId', v_existing.category_id, 'unitId', v_existing.unit_id,
              'status', v_existing.status, 'warehouseStock', v_stock_map
            )
          );
        END IF;
      END IF;

      IF v_cat_id IS NULL THEN SELECT id INTO v_cat_id FROM product_categories WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_unit_id IS NULL THEN SELECT id INTO v_unit_id FROM product_units WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      SELECT COALESCE(NULLIF(fiscal_year_start, ''), '01-01') INTO v_fy_start FROM organizations WHERE id = v_org_id;
      v_opening_date := (to_char(CURRENT_DATE, 'YYYY') || '-' || v_fy_start)::date;

      IF v_sku = '' THEN
        v_sku := 'PRD-' || RIGHT(EXTRACT(EPOCH FROM NOW())::bigint::text, 6);
      END IF;
      IF EXISTS (SELECT 1 FROM products WHERE organization_id = v_org_id AND sku = v_sku) THEN
        v_sku := v_sku || '-' || RIGHT(FLOOR(RANDOM() * 9000 + 1000)::int::text, 4);
      END IF;

      v_desc := CASE
        WHEN COALESCE(p_payload->>'imageUrl', '') <> '' AND length(p_payload->>'imageUrl') < 500000 THEN p_payload->>'imageUrl'
        ELSE NULLIF(p_payload->>'description', '')
      END;

      INSERT INTO products (
        id, organization_id, sku, barcode, name_ar, name_en, description,
        category_id, unit_id, cost_price, selling_price, tax_rate, min_stock_level, status, client_request_id
      ) VALUES (
        COALESCE(v_prod_id, gen_random_uuid()), v_org_id, v_sku, NULLIF(p_payload->>'barcode', ''),
        COALESCE(NULLIF(BTRIM(p_payload->>'nameAr'), ''), 'منتج جديد'),
        COALESCE(NULLIF(BTRIM(p_payload->>'nameEn'), ''), NULLIF(BTRIM(p_payload->>'nameAr'), ''), 'New Product'),
        v_desc, v_cat_id, v_unit_id, v_cost, v_sell, v_tax, v_min_stock,
        COALESCE(NULLIF(p_payload->>'status', ''), 'active'), v_req_id
      )
      RETURNING * INTO v_prod;

      FOR v_wh_rec IN SELECT key, value FROM jsonb_each_text(v_wh_stock) LOOP
        BEGIN
          v_wh_id := v_wh_rec.key::uuid;
        EXCEPTION WHEN OTHERS THEN
          SELECT id INTO v_wh_id FROM warehouses WHERE organization_id = v_org_id LIMIT 1;
        END;
        v_qty := COALESCE(ROUND(v_wh_rec.value::numeric)::int, 0);
        IF v_wh_id IS NOT NULL AND v_qty > 0 THEN
          v_total_qty := v_total_qty + v_qty;
          v_stock_map := v_stock_map || jsonb_build_object(v_wh_id::text, v_qty);
          INSERT INTO product_warehouse_stock (product_id, warehouse_id, quantity)
          VALUES (v_prod.id, v_wh_id, v_qty)
          ON CONFLICT (product_id, warehouse_id) DO UPDATE SET quantity = EXCLUDED.quantity;

          INSERT INTO stock_movements (
            id, organization_id, product_id, warehouse_id, movement_type, reference_id,
            reference_number, date, quantity, unit_cost, total_cost, balance_quantity, notes
          ) VALUES (
            gen_random_uuid(), v_org_id, v_prod.id, v_wh_id, 'opening_balance', v_prod.id,
            'OB-' || v_sku, v_opening_date, v_qty, v_cost, ROUND((v_qty * v_cost)::numeric, 2), v_qty,
            '[ITEM:' || v_prod.id::text || '][PARTNER:opening::رصيد افتتاحي] رصيد مخزون أول المدة'
          );
        END IF;
      END LOOP;

      v_total_val := ROUND((v_total_qty * v_cost)::numeric, 2);
      IF v_total_val > 0 THEN
        PERFORM _erp_assert_open_period(v_org_id, v_opening_date);
        SELECT id, code, name_ar INTO v_inv_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1103001', '1130'], 'assets');
        SELECT id, code, name_ar INTO v_eq_acc  FROM _erp_resolve_leaf_account(v_org_id, ARRAY['3101001', '3101002', '3101004', '3110', '3101'], 'equity');
        IF v_inv_acc.id IS NULL OR v_eq_acc.id IS NULL THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COA_ACCOUNTS_MISSING';
        END IF;

        v_je_id := gen_random_uuid();
        v_je_num := 'JV-OB-' || v_sku || '-' || RIGHT(EXTRACT(EPOCH FROM clock_timestamp())::bigint::text, 4);
        WHILE EXISTS (SELECT 1 FROM journal_entries WHERE organization_id = v_org_id AND entry_number = v_je_num) LOOP
          v_je_num := 'JV-OB-' || v_sku || '-' || FLOOR(RANDOM() * 9000 + 1000)::int::text;
        END LOOP;

        INSERT INTO journal_entries (
          id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
          description, total_debit, total_credit, is_balanced, status, created_by
        ) VALUES (
          v_je_id, v_org_id, v_branch_id, v_je_num, v_opening_date, 'opening_balance', v_prod.id,
          'قيد إثبات رصيد مخزون أول المدة للصنف ' || v_prod.name_ar || ' (' || v_sku || ')',
          v_total_val, v_total_val, true, 'posted', v_actor_name
        );

        INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
        VALUES
          (gen_random_uuid(), v_je_id, v_inv_acc.id, v_inv_acc.code, v_inv_acc.name_ar, v_total_val, 0,
           '[ITEM:' || v_prod.id::text || '] إثبات مخزون أول المدة - ' || v_prod.name_ar || ' (' || v_sku || ')'),
          (gen_random_uuid(), v_je_id, v_eq_acc.id, v_eq_acc.code, v_eq_acc.name_ar, 0, v_total_val,
           '[ITEM:' || v_prod.id::text || '] مقابل أرصدة افتتاحية للمخزون (' || v_sku || ')');

        v_je_json := jsonb_build_object('id', v_je_id, 'entryNumber', v_je_num, 'totalDebit', v_total_val, 'totalCredit', v_total_val);
        PERFORM _erp_sync_balances(v_org_id);
      END IF;

      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name, 'create', 'product', v_prod.id::text,
        'إضافة صنف جديد: ' || v_prod.name_ar || ' (' || v_sku || ')', NULL, to_jsonb(v_prod) || jsonb_build_object('warehouseStock', v_stock_map)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_prod.id, 'organizationId', v_prod.organization_id, 'sku', v_prod.sku,
          'barcode', COALESCE(v_prod.barcode, ''), 'nameAr', v_prod.name_ar, 'nameEn', v_prod.name_en,
          'description', COALESCE(v_prod.description, ''),
          'categoryId', v_prod.category_id, 'unitId', v_prod.unit_id,
          'costPrice', v_prod.cost_price, 'sellingPrice', v_prod.selling_price,
          'taxRate', v_prod.tax_rate, 'minStockLevel', v_prod.min_stock_level,
          'status', v_prod.status, 'warehouseStock', v_stock_map, 'createdAt', v_prod.created_at
        ),
        'journalEntry', v_je_json
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 6d. POST PARTY OPENING BALANCE (Customer / Supplier create or update, replaces prior JE atomically)
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_party_opening_balance(
      p_payload JSONB,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_org_id UUID := COALESCE(NULLIF(p_payload->>'organizationId', '')::uuid, (SELECT id FROM organizations LIMIT 1));
      v_party_type VARCHAR(20) := COALESCE(NULLIF(p_payload->>'partyType', ''), 'customer');
      v_is_update BOOLEAN := COALESCE((p_payload->>'isUpdate')::boolean, FALSE);
      v_req_id UUID := NULLIF(COALESCE(p_payload->>'clientRequestId', p_payload->>'client_request_id'), '')::uuid;
      v_id UUID := NULLIF(p_payload->>'id', '')::uuid;
      v_branch_id UUID := NULLIF(p_payload->>'branchId', '')::uuid;
      v_name_ar VARCHAR(255) := BTRIM(COALESCE(p_payload->>'nameAr', ''));
      v_name_en VARCHAR(255) := BTRIM(COALESCE(p_payload->>'nameEn', ''));
      v_mobile VARCHAR(50) := BTRIM(COALESCE(p_payload->>'mobile', ''));
      v_tax VARCHAR(100) := BTRIM(COALESCE(p_payload->>'taxNumber', ''));
      v_code VARCHAR(50) := BTRIM(COALESCE(p_payload->>'code', ''));
      v_ob NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'openingBalance')::numeric, 0), 2);
      v_has_ob BOOLEAN := (p_payload ? 'openingBalance');
      v_fy_start VARCHAR(10);
      v_ob_date DATE;
      v_existing RECORD;
      v_existing_json JSONB := NULL;
      v_party_rec RECORD;
      v_ctrl_acc RECORD;
      v_eq_acc RECORD;
      v_je_id UUID;
      v_je_num VARCHAR(100);
      v_abs_ob NUMERIC(18,2);
      v_sub_tag TEXT;
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
      v_bal NUMERIC(18,2) := 0;
    BEGIN
      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      SELECT COALESCE(NULLIF(fiscal_year_start, ''), '01-01') INTO v_fy_start FROM organizations WHERE id = v_org_id;
      v_ob_date := (to_char(CURRENT_DATE, 'YYYY') || '-' || v_fy_start)::date;

      IF NOT v_is_update AND v_req_id IS NOT NULL THEN
        IF v_party_type = 'customer' THEN
          SELECT * INTO v_existing FROM customers WHERE organization_id = v_org_id AND client_request_id = v_req_id;
          IF FOUND THEN
            RETURN jsonb_build_object('success', true, 'idempotent', true, 'data', to_jsonb(v_existing));
          END IF;
        ELSE
          SELECT * INTO v_existing FROM suppliers WHERE organization_id = v_org_id AND client_request_id = v_req_id;
          IF FOUND THEN
            RETURN jsonb_build_object('success', true, 'idempotent', true, 'data', to_jsonb(v_existing));
          END IF;
        END IF;
      END IF;

      IF v_party_type = 'customer' THEN
        -- Duplicate validation
        IF v_name_ar <> '' THEN
          IF EXISTS (
            SELECT 1 FROM customers
             WHERE organization_id = v_org_id
               AND (NOT v_is_update OR id <> v_id)
               AND (LOWER(name_ar) = LOWER(v_name_ar) OR LOWER(name_en) = LOWER(v_name_ar))
          ) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DUPLICATE_CUSTOMER_NAME',
              DETAIL = jsonb_build_object('name', v_name_ar)::text;
          END IF;
        END IF;
        IF v_mobile <> '' AND v_mobile <> '+20 100 0000000' THEN
          IF EXISTS (
            SELECT 1 FROM customers WHERE organization_id = v_org_id AND (NOT v_is_update OR id <> v_id) AND mobile = v_mobile
          ) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DUPLICATE_CUSTOMER_MOBILE',
              DETAIL = jsonb_build_object('mobile', v_mobile)::text;
          END IF;
        END IF;
        IF v_tax <> '' AND v_tax <> '000000000000000' THEN
          IF EXISTS (
            SELECT 1 FROM customers WHERE organization_id = v_org_id AND (NOT v_is_update OR id <> v_id) AND tax_number = v_tax
          ) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DUPLICATE_CUSTOMER_TAX',
              DETAIL = jsonb_build_object('taxNumber', v_tax)::text;
          END IF;
        END IF;

        IF NOT v_is_update THEN
          IF v_code = '' THEN v_code := 'CUST-' || RIGHT(EXTRACT(EPOCH FROM clock_timestamp())::bigint::text, 4); END IF;
          INSERT INTO customers (
            id, organization_id, code, name_ar, name_en, mobile, email, address, city,
            tax_number, commercial_register, credit_limit, payment_terms_days, opening_balance, current_balance, status, client_request_id
          ) VALUES (
            COALESCE(v_id, gen_random_uuid()), v_org_id, v_code,
            COALESCE(NULLIF(v_name_ar, ''), 'عميل جديد'),
            COALESCE(NULLIF(v_name_en, ''), NULLIF(v_name_ar, ''), 'New Customer'),
            NULLIF(v_mobile, ''), NULLIF(p_payload->>'email', ''), NULLIF(p_payload->>'address', ''),
            COALESCE(NULLIF(p_payload->>'city', ''), 'الرياض'),
            NULLIF(v_tax, ''), NULLIF(p_payload->>'commercialRegister', ''),
            ROUND(COALESCE((p_payload->>'creditLimit')::numeric, 0), 2),
            COALESCE((p_payload->>'paymentTermsDays')::int, 30),
            v_ob, v_ob, COALESCE(NULLIF(p_payload->>'status', ''), 'active'), v_req_id
          ) RETURNING * INTO v_party_rec;
        ELSE
          SELECT * INTO v_existing FROM customers WHERE id = v_id FOR UPDATE;
          IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CUSTOMER_NOT_FOUND';
          END IF;
          v_existing_json := to_jsonb(v_existing);
          UPDATE customers SET
            code = COALESCE(NULLIF(v_code, ''), code),
            name_ar = COALESCE(NULLIF(v_name_ar, ''), name_ar),
            name_en = COALESCE(NULLIF(v_name_en, ''), name_en),
            mobile = CASE WHEN p_payload ? 'mobile' THEN NULLIF(v_mobile, '') ELSE mobile END,
            email = CASE WHEN p_payload ? 'email' THEN NULLIF(p_payload->>'email', '') ELSE email END,
            address = CASE WHEN p_payload ? 'address' THEN NULLIF(p_payload->>'address', '') ELSE address END,
            city = CASE WHEN p_payload ? 'city' THEN NULLIF(p_payload->>'city', '') ELSE city END,
            tax_number = CASE WHEN p_payload ? 'taxNumber' THEN NULLIF(v_tax, '') ELSE tax_number END,
            commercial_register = CASE WHEN p_payload ? 'commercialRegister' THEN NULLIF(p_payload->>'commercialRegister', '') ELSE commercial_register END,
            credit_limit = COALESCE(ROUND((p_payload->>'creditLimit')::numeric, 2), credit_limit),
            payment_terms_days = COALESCE((p_payload->>'paymentTermsDays')::int, payment_terms_days),
            opening_balance = CASE WHEN v_has_ob THEN v_ob ELSE opening_balance END,
            status = COALESCE(NULLIF(p_payload->>'status', ''), status)
           WHERE id = v_id
           RETURNING * INTO v_party_rec;
        END IF;

        IF (NOT v_is_update AND v_ob <> 0) OR (v_is_update AND v_has_ob) THEN
          PERFORM _erp_assert_open_period(v_org_id, v_ob_date);
          v_je_num := 'JV-OB-CUST-' || COALESCE(NULLIF(regexp_replace(v_party_rec.code, '[^a-zA-Z0-9_-]', '', 'g'), ''), LEFT(v_party_rec.id::text, 8));
          DELETE FROM journal_entries
           WHERE organization_id = v_org_id
             AND ((reference_type = 'opening_balance' AND reference_id = v_party_rec.id) OR entry_number = v_je_num);

          IF v_ob <> 0 THEN
            SELECT id, code, name_ar INTO v_ctrl_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1102001', '1120', '1102'], 'assets');
            SELECT id, code, name_ar INTO v_eq_acc   FROM _erp_resolve_leaf_account(v_org_id, ARRAY['3101001', '3101002', '3101004', '3110', '3101'], 'equity');
            IF v_ctrl_acc.id IS NULL OR v_eq_acc.id IS NULL THEN
              RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COA_ACCOUNTS_MISSING';
            END IF;
            v_abs_ob := ABS(v_ob);
            v_sub_tag := '[SUB:cust_' || v_party_rec.id::text || ']';
            v_je_id := gen_random_uuid();
            INSERT INTO journal_entries (
              id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
              description, total_debit, total_credit, is_balanced, status, created_by
            ) VALUES (
              v_je_id, v_org_id, v_branch_id, v_je_num, v_ob_date, 'opening_balance', v_party_rec.id,
              'الرصيد الافتتاحي للعميل: ' || v_party_rec.name_ar || ' (' || v_party_rec.code || ')',
              v_abs_ob, v_abs_ob, true, 'posted', v_actor_name
            );
            IF v_ob > 0 THEN
              INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
              VALUES
                (gen_random_uuid(), v_je_id, v_ctrl_acc.id, v_ctrl_acc.code, v_ctrl_acc.name_ar, v_abs_ob, 0, v_sub_tag || ' رصيد أول المدة - ' || v_party_rec.name_ar),
                (gen_random_uuid(), v_je_id, v_eq_acc.id, v_eq_acc.code, v_eq_acc.name_ar, 0, v_abs_ob, 'مقابل رصيد أول المدة عملاء - ' || v_party_rec.name_ar);
            ELSE
              INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
              VALUES
                (gen_random_uuid(), v_je_id, v_eq_acc.id, v_eq_acc.code, v_eq_acc.name_ar, v_abs_ob, 0, 'مقابل رصيد أول المدة دائن عملاء - ' || v_party_rec.name_ar),
                (gen_random_uuid(), v_je_id, v_ctrl_acc.id, v_ctrl_acc.code, v_ctrl_acc.name_ar, 0, v_abs_ob, v_sub_tag || ' رصيد أول المدة دائن - ' || v_party_rec.name_ar);
            END IF;
          END IF;
        END IF;

        PERFORM _erp_sync_balances(v_org_id);
        SELECT ROUND(COALESCE(current_balance, 0)::numeric, 2) INTO v_bal FROM customers WHERE id = v_party_rec.id;

        PERFORM _erp_write_audit_log(
          v_org_id, p_actor_user_id, v_actor_name,
          CASE WHEN v_is_update THEN 'update' ELSE 'create' END,
          'customer', v_party_rec.id::text,
          (CASE WHEN v_is_update THEN 'تحديث' ELSE 'إضافة' END) || ' عميل: ' || v_party_rec.name_ar || ' (' || v_party_rec.code || ')',
          v_existing_json,
          to_jsonb(v_party_rec) || jsonb_build_object('current_balance', v_bal)
        );

        RETURN jsonb_build_object(
          'success', true,
          'data', jsonb_build_object(
            'id', v_party_rec.id, 'organizationId', v_party_rec.organization_id, 'code', v_party_rec.code,
            'nameAr', v_party_rec.name_ar, 'nameEn', v_party_rec.name_en, 'mobile', COALESCE(v_party_rec.mobile, ''),
            'email', COALESCE(v_party_rec.email, ''), 'address', COALESCE(v_party_rec.address, ''),
            'city', COALESCE(v_party_rec.city, ''), 'taxNumber', COALESCE(v_party_rec.tax_number, ''),
            'creditLimit', COALESCE(v_party_rec.credit_limit, 0), 'paymentTermsDays', COALESCE(v_party_rec.payment_terms_days, 30),
            'openingBalance', COALESCE(v_party_rec.opening_balance, 0), 'currentBalance', v_bal,
            'status', v_party_rec.status, 'createdAt', v_party_rec.created_at
          )
        );
      ELSE
        -- SUPPLIER
        IF v_name_ar <> '' THEN
          IF EXISTS (
            SELECT 1 FROM suppliers
             WHERE organization_id = v_org_id
               AND (NOT v_is_update OR id <> v_id)
               AND (LOWER(name_ar) = LOWER(v_name_ar) OR LOWER(name_en) = LOWER(v_name_ar))
          ) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DUPLICATE_SUPPLIER_NAME',
              DETAIL = jsonb_build_object('name', v_name_ar)::text;
          END IF;
        END IF;
        IF v_mobile <> '' AND v_mobile <> '+20 100 0000000' THEN
          IF EXISTS (
            SELECT 1 FROM suppliers WHERE organization_id = v_org_id AND (NOT v_is_update OR id <> v_id) AND mobile = v_mobile
          ) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DUPLICATE_SUPPLIER_MOBILE',
              DETAIL = jsonb_build_object('mobile', v_mobile)::text;
          END IF;
        END IF;
        IF v_tax <> '' AND v_tax <> '000000000000000' THEN
          IF EXISTS (
            SELECT 1 FROM suppliers WHERE organization_id = v_org_id AND (NOT v_is_update OR id <> v_id) AND tax_number = v_tax
          ) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'DUPLICATE_SUPPLIER_TAX',
              DETAIL = jsonb_build_object('taxNumber', v_tax)::text;
          END IF;
        END IF;

        IF NOT v_is_update THEN
          IF v_code = '' THEN v_code := 'SUPP-' || RIGHT(EXTRACT(EPOCH FROM clock_timestamp())::bigint::text, 4); END IF;
          INSERT INTO suppliers (
            id, organization_id, code, name_ar, name_en, mobile, email, address,
            tax_number, bank_name, bank_iban, opening_balance, current_balance, status, client_request_id
          ) VALUES (
            COALESCE(v_id, gen_random_uuid()), v_org_id, v_code,
            COALESCE(NULLIF(v_name_ar, ''), 'مورد جديد'),
            COALESCE(NULLIF(v_name_en, ''), NULLIF(v_name_ar, ''), 'New Supplier'),
            NULLIF(v_mobile, ''), NULLIF(p_payload->>'email', ''), NULLIF(p_payload->>'address', ''),
            NULLIF(v_tax, ''), NULLIF(p_payload->>'bankName', ''), NULLIF(p_payload->>'bankIban', ''),
            v_ob, v_ob, COALESCE(NULLIF(p_payload->>'status', ''), 'active'), v_req_id
          ) RETURNING * INTO v_party_rec;
        ELSE
          SELECT * INTO v_existing FROM suppliers WHERE id = v_id FOR UPDATE;
          IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'SUPPLIER_NOT_FOUND';
          END IF;
          v_existing_json := to_jsonb(v_existing);
          UPDATE suppliers SET
            code = COALESCE(NULLIF(v_code, ''), code),
            name_ar = COALESCE(NULLIF(v_name_ar, ''), name_ar),
            name_en = COALESCE(NULLIF(v_name_en, ''), name_en),
            mobile = CASE WHEN p_payload ? 'mobile' THEN NULLIF(v_mobile, '') ELSE mobile END,
            email = CASE WHEN p_payload ? 'email' THEN NULLIF(p_payload->>'email', '') ELSE email END,
            address = CASE WHEN p_payload ? 'address' THEN NULLIF(p_payload->>'address', '') ELSE address END,
            tax_number = CASE WHEN p_payload ? 'taxNumber' THEN NULLIF(v_tax, '') ELSE tax_number END,
            bank_name = CASE WHEN p_payload ? 'bankName' THEN NULLIF(p_payload->>'bankName', '') ELSE bank_name END,
            bank_iban = CASE WHEN p_payload ? 'bankIban' THEN NULLIF(p_payload->>'bankIban', '') ELSE bank_iban END,
            opening_balance = CASE WHEN v_has_ob THEN v_ob ELSE opening_balance END,
            status = COALESCE(NULLIF(p_payload->>'status', ''), status)
           WHERE id = v_id
           RETURNING * INTO v_party_rec;
        END IF;

        IF (NOT v_is_update AND v_ob <> 0) OR (v_is_update AND v_has_ob) THEN
          PERFORM _erp_assert_open_period(v_org_id, v_ob_date);
          v_je_num := 'JV-OB-SUPP-' || COALESCE(NULLIF(regexp_replace(v_party_rec.code, '[^a-zA-Z0-9_-]', '', 'g'), ''), LEFT(v_party_rec.id::text, 8));
          DELETE FROM journal_entries
           WHERE organization_id = v_org_id
             AND ((reference_type = 'opening_balance' AND reference_id = v_party_rec.id) OR entry_number = v_je_num);

          IF v_ob <> 0 THEN
            SELECT id, code, name_ar INTO v_ctrl_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['2101001', '2110', '2101'], 'liabilities');
            SELECT id, code, name_ar INTO v_eq_acc   FROM _erp_resolve_leaf_account(v_org_id, ARRAY['3101001', '3101002', '3101004', '3110', '3101'], 'equity');
            IF v_ctrl_acc.id IS NULL OR v_eq_acc.id IS NULL THEN
              RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COA_ACCOUNTS_MISSING';
            END IF;
            v_abs_ob := ABS(v_ob);
            v_sub_tag := '[SUB:supp_' || v_party_rec.id::text || ']';
            v_je_id := gen_random_uuid();
            INSERT INTO journal_entries (
              id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
              description, total_debit, total_credit, is_balanced, status, created_by
            ) VALUES (
              v_je_id, v_org_id, v_branch_id, v_je_num, v_ob_date, 'opening_balance', v_party_rec.id,
              'الرصيد الافتتاحي للمورد: ' || v_party_rec.name_ar || ' (' || v_party_rec.code || ')',
              v_abs_ob, v_abs_ob, true, 'posted', v_actor_name
            );
            IF v_ob > 0 THEN
              INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
              VALUES
                (gen_random_uuid(), v_je_id, v_eq_acc.id, v_eq_acc.code, v_eq_acc.name_ar, v_abs_ob, 0, 'مقابل رصيد أول المدة موردين - ' || v_party_rec.name_ar),
                (gen_random_uuid(), v_je_id, v_ctrl_acc.id, v_ctrl_acc.code, v_ctrl_acc.name_ar, 0, v_abs_ob, v_sub_tag || ' رصيد أول المدة - ' || v_party_rec.name_ar);
            ELSE
              INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
              VALUES
                (gen_random_uuid(), v_je_id, v_ctrl_acc.id, v_ctrl_acc.code, v_ctrl_acc.name_ar, v_abs_ob, 0, v_sub_tag || ' رصيد أول المدة مدين - ' || v_party_rec.name_ar),
                (gen_random_uuid(), v_je_id, v_eq_acc.id, v_eq_acc.code, v_eq_acc.name_ar, 0, v_abs_ob, 'مقابل رصيد أول المدة مدين موردين - ' || v_party_rec.name_ar);
            END IF;
          END IF;
        END IF;

        PERFORM _erp_sync_balances(v_org_id);
        SELECT ROUND(COALESCE(current_balance, 0)::numeric, 2) INTO v_bal FROM suppliers WHERE id = v_party_rec.id;

        PERFORM _erp_write_audit_log(
          v_org_id, p_actor_user_id, v_actor_name,
          CASE WHEN v_is_update THEN 'update' ELSE 'create' END,
          'supplier', v_party_rec.id::text,
          (CASE WHEN v_is_update THEN 'تحديث' ELSE 'إضافة' END) || ' مورد: ' || v_party_rec.name_ar || ' (' || v_party_rec.code || ')',
          v_existing_json,
          to_jsonb(v_party_rec) || jsonb_build_object('current_balance', v_bal)
        );

        RETURN jsonb_build_object(
          'success', true,
          'data', jsonb_build_object(
            'id', v_party_rec.id, 'organizationId', v_party_rec.organization_id, 'code', v_party_rec.code,
            'nameAr', v_party_rec.name_ar, 'nameEn', v_party_rec.name_en, 'mobile', COALESCE(v_party_rec.mobile, ''),
            'email', COALESCE(v_party_rec.email, ''), 'address', COALESCE(v_party_rec.address, ''),
            'taxNumber', COALESCE(v_party_rec.tax_number, ''),
            'bankName', COALESCE(v_party_rec.bank_name, ''), 'bankIban', COALESCE(v_party_rec.bank_iban, ''),
            'openingBalance', COALESCE(v_party_rec.opening_balance, 0), 'currentBalance', v_bal,
            'status', v_party_rec.status, 'createdAt', v_party_rec.created_at
          )
        );
      END IF;
    END;
    $b$;
  $f$, v_schema, v_schema);
END $$;

-- =============================================================================
-- 7. PART 2: INVOICES, POS, VOUCHERS, RETURNS, STOCK ADJUSTMENTS & DELETES
-- =============================================================================
DO $$
DECLARE
  v_schema TEXT := current_schema();
  v_fn TEXT;
BEGIN
  -- 7a. POST SALES INVOICE (Regular Tax Invoice, Paid-at-creation, Quotation, Edit, or POS internal)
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
      v_je_lines JSONB := '[]'::jsonb;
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
      -- Idempotency check by client_request_id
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

      -- 1. Enforce open shift for POS sales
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

      -- Resolve customer strictly (never pull arbitrary unrelated customer)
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

      -- Sales rep FK guard (optional)
      IF v_rep_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id = v_rep_id) THEN
        v_rep_id := NULL;
      END IF;

      -- Resolve treasuries and payment splits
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
            v_splits := jsonb_build_object('method', 'credit', 'amount', v_grand_total)::jsonb;
            v_splits := jsonb_build_array(v_splits);
          END IF;
        END IF;
      END IF;

      -- Sum initial_paid_amount strictly from cash/card splits
      SELECT COALESCE(SUM(ROUND((x->>'amount')::numeric, 2)), 0) INTO v_initial_paid
        FROM jsonb_array_elements(v_splits) x
       WHERE x->>'method' IN ('cash', 'card');
      IF v_inv_type = 'quotation' THEN
        v_initial_paid := 0;
      ELSE
        v_initial_paid := LEAST(v_grand_total, GREATEST(0, v_initial_paid));
      END IF;

      -- Canonical LOCK ORDER:
      -- 1) Sequence
      v_prefix := CASE WHEN v_inv_type = 'quotation' THEN 'QUOT' WHEN v_is_pos THEN 'POS' ELSE 'INV' END;
      IF v_inv_num = '' AND v_is_update THEN
        v_inv_num := v_existing.invoice_number;
      END IF;
      IF v_inv_num = '' OR v_inv_num ~ ('^' || v_prefix || '-\d{6}$') THEN
        v_inv_num := _erp_next_doc_number(v_org_id, v_prefix, v_fiscal_year);
      END IF;

      -- 2) Treasury accounts (sorted by id)
      IF array_length(v_tr_ids, 1) > 0 THEN
        PERFORM id FROM treasury_accounts WHERE id = ANY(v_tr_ids) ORDER BY id FOR UPDATE;
      END IF;

      -- 3) Existing invoice row (if update)
      IF v_is_update THEN
        SELECT * INTO v_existing FROM sales_invoices WHERE id = v_inv_id FOR UPDATE;
        v_existing_json := to_jsonb(v_existing);
      END IF;

      -- 4) Lock products & product_warehouse_stock in deterministic (product_id, warehouse_id) order & validate stock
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

      -- Build clean notes + tags (matching legacy format for display compatibility)
      v_raw_notes := regexp_replace(v_raw_notes, '\[TYPE:[^\]]*\]', '', 'g');
      v_raw_notes := regexp_replace(v_raw_notes, '\[DISC:[^\]]*\]', '', 'g');
      v_raw_notes := regexp_replace(v_raw_notes, '\[SHIFT:[^\]]*\]', '', 'g');
      v_raw_notes := regexp_replace(v_raw_notes, '\[POSPAY:\{.*?\}(?:\]\[|\]\s|\s*\]|$)', ' ', 'g');
      v_raw_notes := BTRIM(v_raw_notes);

      v_pay_meta := jsonb_build_object('paymentMethod', v_pay_method, 'paymentSplits', v_splits);
      IF v_tr_ids[1] IS NOT NULL THEN
        v_pay_meta := v_pay_meta || jsonb_build_object('treasuryAccountId', v_tr_ids[1]);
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
          customer_tax_number, sales_rep_id, sales_rep_name, warehouse_id, pos_shift_id, status,
          subtotal, discount_total, tax_total, grand_total, paid_amount, returned_amount, initial_paid_amount, due_amount,
          notes, created_by, client_request_id
        ) VALUES (
          COALESCE(v_inv_id, gen_random_uuid()), v_org_id, v_branch_id, v_inv_num, v_date, v_due_date, v_cust_id, v_cust_name,
          NULLIF(v_cust_tax, ''), v_rep_id, v_rep_name, v_wh_id,
          CASE WHEN v_is_pos AND v_inv_type <> 'quotation' THEN v_pos_shift_id ELSE NULL END,
          v_final_status, v_subtotal, v_disc_total, v_tax_total, v_grand_total,
          v_paid_amt, 0, v_initial_paid, v_due_amt, v_tagged_notes, v_actor_name, v_req_id
        ) RETURNING * INTO v_inv_rec;
      ELSE
        -- Update: revert previous stock & clean old items/movements/JE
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
          warehouse_id = v_wh_id, subtotal = v_subtotal, discount_total = v_disc_total,
          tax_total = v_tax_total, grand_total = v_grand_total, notes = v_tagged_notes
         WHERE id = v_existing.id
         RETURNING * INTO v_inv_rec;
      END IF;

      -- Insert items, stock movements, update stock & accumulate COGS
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

      -- Auto-post journal entry (non-quotation only)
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
          'status', v_inv_rec.status, 'paymentMethod', v_pay_method, 'paymentSplits', v_splits,
          'items', v_item_rows, 'subtotal', v_inv_rec.subtotal, 'discountTotal', v_inv_rec.discount_total,
          'taxTotal', v_inv_rec.tax_total, 'grandTotal', v_inv_rec.grand_total,
          'paidAmount', v_inv_rec.paid_amount, 'returnedAmount', COALESCE(v_inv_rec.returned_amount, 0),
          'dueAmount', v_inv_rec.due_amount, 'notes', v_raw_notes, 'createdAt', v_inv_rec.created_at
        )
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 7b. POST POS SALE (requires open shift, defaults CUST-POS, delegates to post_sales_invoice)
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_pos_sale(
      p_payload JSONB,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_org_id UUID := COALESCE(NULLIF(p_payload->>'organizationId', '')::uuid, (SELECT id FROM organizations LIMIT 1));
      v_raw_cust TEXT := COALESCE(p_payload->>'customerId', '');
      v_cust_id UUID := NULL;
      v_patched JSONB;
    BEGIN
      IF v_raw_cust <> '' AND LOWER(v_raw_cust) <> 'walk_in_cash' AND v_raw_cust ~* '^[0-9a-f-]{36}$' THEN
        IF EXISTS (SELECT 1 FROM customers WHERE id = v_raw_cust::uuid AND organization_id = v_org_id) THEN
          v_cust_id := v_raw_cust::uuid;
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

      v_patched := p_payload || jsonb_build_object(
        'isPos', true,
        'source', 'pos',
        'customerId', v_cust_id::text
      );
      RETURN post_sales_invoice(v_patched, p_actor_user_id);
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 7c. POST PURCHASE INVOICE
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_purchase_invoice(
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
      v_supp_id UUID := NULLIF(p_payload->>'supplierId', '')::uuid;
      v_p_type VARCHAR(50);
      v_existing RECORD;
      v_is_update BOOLEAN := FALSE;
      v_existing_was_po BOOLEAN := FALSE;
      v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
      v_due_date DATE := COALESCE(NULLIF(p_payload->>'dueDate', '')::date, v_date);
      v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
      v_prefix VARCHAR(20);
      v_inv_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'invoiceNumber', ''));
      v_supp_name VARCHAR(255);
      v_supp_tax VARCHAR(100);
      v_subtotal NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'subtotal')::numeric, 0), 2);
      v_disc_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'discountTotal')::numeric, 0), 2);
      v_tax_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'taxTotal')::numeric, 0), 2);
      v_grand_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'grandTotal')::numeric, 0), 2);
      v_req_paid NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'paidAmount')::numeric, 0), 2);
      v_req_status VARCHAR(30) := COALESCE(NULLIF(p_payload->>'status', ''), 'unpaid');
      v_initial_paid NUMERIC(18,2) := 0;
      v_paid_amt NUMERIC(18,2) := 0;
      v_due_amt NUMERIC(18,2) := 0;
      v_final_status VARCHAR(30) := 'unpaid';
      v_raw_notes TEXT := COALESCE(p_payload->>'notes', '');
      v_tagged_notes TEXT;
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
      v_pinv_rec RECORD;
      v_prev_item RECORD;
      v_pair RECORD;
      v_it JSONB;
      v_it_id UUID;
      v_it_prod_id UUID;
      v_it_wh_id UUID;
      v_it_qty NUMERIC;
      v_it_cost NUMERIC(18,2);
      v_it_disc_amt NUMERIC(18,2);
      v_it_tax_rate NUMERIC(5,2);
      v_it_tax_amt NUMERIC(18,2);
      v_it_total NUMERIC(18,2);
      v_prod_name VARCHAR(255);
      v_item_rows JSONB := '[]'::jsonb;
      v_inv_acc RECORD;
      v_vat_acc RECORD;
      v_ap_acc RECORD;
      v_net_amount NUMERIC(18,2);
      v_je_id UUID;
      v_je_num VARCHAR(100);
      v_existing_json JSONB := NULL;
      v_recomputed JSONB;
    BEGIN
      IF v_req_id IS NOT NULL AND v_inv_id IS NULL THEN
        SELECT * INTO v_existing FROM purchase_invoices WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          RETURN jsonb_build_object(
            'success', true, 'idempotent', true,
            'data', jsonb_build_object(
              'id', v_existing.id, 'organizationId', v_existing.organization_id, 'invoiceNumber', v_existing.invoice_number,
              'status', v_existing.status, 'grandTotal', v_existing.grand_total,
              'paidAmount', v_existing.paid_amount, 'returnedAmount', COALESCE(v_existing.returned_amount, 0),
              'dueAmount', v_existing.due_amount
            )
          );
        END IF;
      END IF;

      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_wh_id IS NULL THEN SELECT id INTO v_wh_id FROM warehouses WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;

      IF v_inv_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM purchase_invoices WHERE id = v_inv_id;
        IF FOUND THEN
          v_is_update := TRUE;
          IF position('[TYPE:purchase_order]' IN COALESCE(v_existing.notes, '')) > 0 THEN
            v_existing_was_po := TRUE;
          END IF;
        END IF;
      END IF;

      v_p_type := COALESCE(
        NULLIF(p_payload->>'invoiceType', ''),
        CASE WHEN v_existing_was_po THEN 'purchase_order' ELSE 'purchase_invoice' END
      );

      IF v_p_type <> 'purchase_order' THEN
        PERFORM _erp_assert_open_period(v_org_id, v_date);
      END IF;

      IF v_supp_id IS NULL THEN
        SELECT id INTO v_supp_id FROM suppliers WHERE organization_id = v_org_id LIMIT 1;
      END IF;
      SELECT name_ar, COALESCE(tax_number, '') INTO v_supp_name, v_supp_tax FROM suppliers WHERE id = v_supp_id;
      v_supp_name := COALESCE(NULLIF(p_payload->>'supplierName', ''), v_supp_name, 'مورد');
      v_supp_tax := COALESCE(NULLIF(p_payload->>'supplierTaxNumber', ''), v_supp_tax, '');

      -- Lock order: Sequence -> existing invoice -> products/stock ordered by (product_id, warehouse_id)
      v_prefix := CASE WHEN v_p_type = 'purchase_order' THEN 'PO' ELSE 'PINV' END;
      IF v_inv_num = '' AND v_is_update THEN v_inv_num := v_existing.invoice_number; END IF;
      IF v_inv_num = '' OR v_inv_num ~ ('^' || v_prefix || '-\d{6}$') THEN
        v_inv_num := _erp_next_doc_number(v_org_id, v_prefix, v_fiscal_year);
      END IF;

      IF v_is_update THEN
        SELECT * INTO v_existing FROM purchase_invoices WHERE id = v_inv_id FOR UPDATE;
        v_existing_json := to_jsonb(v_existing);
      END IF;

      IF v_p_type <> 'purchase_order' AND jsonb_typeof(p_payload->'items') = 'array' THEN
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
      END IF;

      v_raw_notes := BTRIM(regexp_replace(regexp_replace(v_raw_notes, '\[TYPE:[^\]]*\]', '', 'g'), '\[DISC:[^\]]*\]', '', 'g'));
      v_tagged_notes := '[TYPE:' || v_p_type || '][DISC:' || COALESCE(NULLIF(p_payload->>'discountType', ''), 'percentage') || ':' || COALESCE((p_payload->>'discountValue')::numeric, 0)::text || ']';
      IF v_raw_notes <> '' THEN v_tagged_notes := v_tagged_notes || ' ' || v_raw_notes; END IF;

      IF NOT v_is_update THEN
        IF v_p_type = 'purchase_order' THEN
          v_initial_paid := 0;
          v_paid_amt := 0;
          v_due_amt := v_grand_total;
          v_final_status := COALESCE(NULLIF(v_req_status, ''), 'draft');
        ELSE
          v_initial_paid := LEAST(v_grand_total, GREATEST(0, CASE WHEN v_req_status = 'paid' AND v_req_paid <= 0 THEN v_grand_total ELSE v_req_paid END));
          v_paid_amt := v_initial_paid;
          v_due_amt := GREATEST(0, ROUND((v_grand_total - v_paid_amt)::numeric, 2));
          v_final_status := CASE
            WHEN v_due_amt <= 0.01 AND v_grand_total > 0 THEN 'paid'
            WHEN v_paid_amt > 0.01 THEN 'partially_paid'
            WHEN v_req_status = 'draft' THEN 'draft'
            ELSE 'unpaid'
          END;
        END IF;

        INSERT INTO purchase_invoices (
          id, organization_id, branch_id, invoice_number, supplier_invoice_ref, date, due_date,
          supplier_id, supplier_name, supplier_tax_number, warehouse_id, status,
          subtotal, discount_total, tax_total, grand_total, paid_amount, returned_amount, initial_paid_amount, due_amount,
          notes, created_by, client_request_id
        ) VALUES (
          COALESCE(v_inv_id, gen_random_uuid()), v_org_id, v_branch_id, v_inv_num,
          NULLIF(p_payload->>'supplierInvoiceRef', ''), v_date, v_due_date,
          v_supp_id, v_supp_name, NULLIF(v_supp_tax, ''), v_wh_id, v_final_status,
          v_subtotal, v_disc_total, v_tax_total, v_grand_total, v_paid_amt, 0, v_initial_paid, v_due_amt,
          v_tagged_notes, v_actor_name, v_req_id
        ) RETURNING * INTO v_pinv_rec;
      ELSE
        IF NOT v_existing_was_po AND v_p_type <> 'purchase_order' THEN
          FOR v_prev_item IN SELECT product_id, warehouse_id, quantity FROM purchase_invoice_items WHERE purchase_invoice_id = v_existing.id LOOP
            IF v_prev_item.product_id IS NOT NULL AND v_prev_item.warehouse_id IS NOT NULL THEN
              UPDATE product_warehouse_stock
                 SET quantity = quantity - COALESCE(v_prev_item.quantity, 0)
               WHERE product_id = v_prev_item.product_id AND warehouse_id = v_prev_item.warehouse_id;
            END IF;
          END LOOP;
        END IF;
        DELETE FROM purchase_invoice_items WHERE purchase_invoice_id = v_existing.id;
        DELETE FROM stock_movements WHERE reference_id = v_existing.id;
        DELETE FROM journal_entries WHERE reference_id = v_existing.id;

        UPDATE purchase_invoices SET
          supplier_invoice_ref = NULLIF(p_payload->>'supplierInvoiceRef', ''),
          date = v_date, due_date = v_due_date, supplier_id = v_supp_id, supplier_name = v_supp_name,
          supplier_tax_number = NULLIF(v_supp_tax, ''), warehouse_id = v_wh_id,
          subtotal = v_subtotal, discount_total = v_disc_total, tax_total = v_tax_total, grand_total = v_grand_total,
          notes = v_tagged_notes
         WHERE id = v_existing.id
         RETURNING * INTO v_pinv_rec;
      END IF;

      IF jsonb_typeof(p_payload->'items') = 'array' THEN
        FOR v_it IN SELECT * FROM jsonb_array_elements(p_payload->'items') LOOP
          v_it_id := COALESCE(NULLIF(v_it->>'id', '')::uuid, gen_random_uuid());
          v_it_prod_id := NULLIF(COALESCE(v_it->>'productId', v_it->>'product_id'), '')::uuid;
          v_it_wh_id := COALESCE(NULLIF(COALESCE(v_it->>'warehouseId', v_it->>'warehouse_id'), '')::uuid, v_wh_id);
          v_it_qty := COALESCE((v_it->>'quantity')::numeric, 1);
          v_it_cost := ROUND(COALESCE((v_it->>'unitCost')::numeric, (v_it->>'unit_cost')::numeric, 0), 2);
          v_it_disc_amt := ROUND(COALESCE((v_it->>'discountAmount')::numeric, (v_it->>'discount_amount')::numeric, 0), 2);
          v_it_tax_rate := ROUND(COALESCE((v_it->>'taxRate')::numeric, (v_it->>'tax_rate')::numeric, 14), 2);
          v_it_tax_amt := ROUND(COALESCE((v_it->>'taxAmount')::numeric, (v_it->>'tax_amount')::numeric, 0), 2);
          v_it_total := ROUND(COALESCE((v_it->>'total')::numeric, 0), 2);
          SELECT name_ar INTO v_prod_name FROM products WHERE id = v_it_prod_id;

          INSERT INTO purchase_invoice_items (
            id, purchase_invoice_id, product_id, product_name, warehouse_id,
            quantity, unit_cost, discount_amount, tax_rate, tax_amount, total
          ) VALUES (
            v_it_id, v_pinv_rec.id, v_it_prod_id,
            COALESCE(NULLIF(v_it->>'productName', ''), v_prod_name, 'صنف'),
            v_it_wh_id, ROUND(v_it_qty)::int, v_it_cost, v_it_disc_amt, v_it_tax_rate, v_it_tax_amt, v_it_total
          );

          IF v_it_prod_id IS NOT NULL AND v_p_type <> 'purchase_order' THEN
            INSERT INTO stock_movements (
              id, organization_id, product_id, warehouse_id, movement_type, reference_id,
              reference_number, date, quantity, unit_cost, total_cost, balance_quantity, notes
            ) VALUES (
              gen_random_uuid(), v_org_id, v_it_prod_id, v_it_wh_id, 'purchase_receipt', v_pinv_rec.id,
              v_pinv_rec.invoice_number, v_pinv_rec.date, ABS(ROUND(v_it_qty)::int), v_it_cost,
              ABS(ROUND((v_it_cost * v_it_qty)::numeric, 2)), 0,
              '[PARTNER:supplier:' || v_supp_id::text || ':' || v_supp_name || '] توريد مشتريات فاتورة ' || v_pinv_rec.invoice_number
            );

            UPDATE product_warehouse_stock
               SET quantity = quantity + ROUND(v_it_qty)::int
             WHERE product_id = v_it_prod_id AND warehouse_id = v_it_wh_id;

            PERFORM _erp_recalc_kardex(v_it_prod_id, v_it_wh_id);
          END IF;

          v_item_rows := v_item_rows || jsonb_build_object(
            'id', v_it_id, 'productId', v_it_prod_id,
            'productName', COALESCE(NULLIF(v_it->>'productName', ''), v_prod_name, 'صنف'),
            'warehouseId', v_it_wh_id, 'quantity', ROUND(v_it_qty)::int,
            'unitCost', v_it_cost, 'taxRate', v_it_tax_rate, 'taxAmount', v_it_tax_amt, 'total', v_it_total
          );
        END LOOP;
      END IF;

      IF v_p_type <> 'purchase_order' THEN
        SELECT id, code, name_ar INTO v_inv_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1103001', '1130', '1103'], 'assets');
        SELECT id, code, name_ar INTO v_vat_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1105002', '1140', '1105'], 'assets');
        SELECT id, code, name_ar INTO v_ap_acc  FROM _erp_resolve_leaf_account(v_org_id, ARRAY['2101001', '2110', '2101'], 'liabilities');
        IF v_inv_acc.id IS NULL OR v_ap_acc.id IS NULL THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COA_ACCOUNTS_MISSING';
        END IF;

        v_net_amount := GREATEST(0, ROUND((v_subtotal - v_disc_total)::numeric, 2));
        v_je_id := gen_random_uuid();
        v_je_num := 'JV-PURCHASE-' || v_pinv_rec.invoice_number;

        INSERT INTO journal_entries (
          id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
          description, total_debit, total_credit, is_balanced, status, created_by
        ) VALUES (
          v_je_id, v_org_id, v_branch_id, v_je_num, v_pinv_rec.date, 'purchase_invoice', v_pinv_rec.id,
          'إثبات توريد ومخزون فاتورة مشتريات ' || v_pinv_rec.invoice_number || ' - ' || v_supp_name,
          ROUND((v_net_amount + v_tax_total)::numeric, 2), v_grand_total,
          true, 'posted', v_actor_name
        );

        INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
        VALUES (
          gen_random_uuid(), v_je_id, v_inv_acc.id, v_inv_acc.code, v_inv_acc.name_ar,
          v_net_amount, 0, 'إضافة بضاعة للمخزن بالصافي فاتورة مشتريات ' || v_pinv_rec.invoice_number
        );

        IF v_tax_total > 0 AND v_vat_acc.id IS NOT NULL THEN
          INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
          VALUES (
            gen_random_uuid(), v_je_id, v_vat_acc.id, v_vat_acc.code, v_vat_acc.name_ar,
            v_tax_total, 0, 'ضريبة مدخلات قابلة للخصم فاتورة مشتريات ' || v_pinv_rec.invoice_number
          );
        END IF;

        INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
        VALUES (
          gen_random_uuid(), v_je_id, v_ap_acc.id, v_ap_acc.code, v_ap_acc.name_ar,
          0, v_grand_total, '[SUB:supp_' || v_supp_id::text || '] استحقاق مورد فاتورة مشتريات ' || v_pinv_rec.invoice_number || ' - ' || v_supp_name
        );

        IF v_is_update THEN
          v_recomputed := _erp_recompute_invoice('purchase', v_pinv_rec.id);
          SELECT * INTO v_pinv_rec FROM purchase_invoices WHERE id = v_pinv_rec.id;
        END IF;

        PERFORM _erp_sync_balances(v_org_id);
      END IF;

      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name,
        CASE WHEN v_is_update THEN 'update' WHEN v_p_type = 'purchase_order' THEN 'create' ELSE 'post' END,
        'purchase_invoice', v_pinv_rec.id::text,
        (CASE WHEN v_p_type = 'purchase_order' THEN 'أمر شراء' ELSE 'فاتورة مشتريات' END) || ' رقم ' || v_pinv_rec.invoice_number || ' — ' || v_supp_name || ' (' || v_pinv_rec.grand_total::text || ')',
        v_existing_json,
        to_jsonb(v_pinv_rec)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_pinv_rec.id, 'organizationId', v_pinv_rec.organization_id, 'branchId', v_pinv_rec.branch_id,
          'invoiceType', v_p_type, 'invoiceNumber', v_pinv_rec.invoice_number,
          'supplierInvoiceRef', COALESCE(v_pinv_rec.supplier_invoice_ref, ''),
          'date', v_pinv_rec.date, 'dueDate', v_pinv_rec.due_date,
          'supplierId', v_pinv_rec.supplier_id, 'supplierName', v_pinv_rec.supplier_name,
          'warehouseId', v_pinv_rec.warehouse_id, 'status', v_pinv_rec.status,
          'items', v_item_rows, 'subtotal', v_pinv_rec.subtotal, 'discountTotal', v_pinv_rec.discount_total,
          'taxTotal', v_pinv_rec.tax_total, 'grandTotal', v_pinv_rec.grand_total,
          'paidAmount', v_pinv_rec.paid_amount, 'returnedAmount', COALESCE(v_pinv_rec.returned_amount, 0),
          'dueAmount', v_pinv_rec.due_amount, 'notes', v_raw_notes, 'createdAt', v_pinv_rec.created_at
        )
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 7d. POST CASH RECEIPT (Create or Update with voucher_allocations)
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_cash_receipt(
      p_payload JSONB,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_org_id UUID := COALESCE(NULLIF(p_payload->>'organizationId', '')::uuid, (SELECT id FROM organizations LIMIT 1));
      v_branch_id UUID := NULLIF(p_payload->>'branchId', '')::uuid;
      v_req_id UUID := NULLIF(COALESCE(p_payload->>'clientRequestId', p_payload->>'client_request_id'), '')::uuid;
      v_rcp_id UUID := NULLIF(p_payload->>'id', '')::uuid;
      v_is_update BOOLEAN := FALSE;
      v_existing RECORD;
      v_existing_json JSONB := NULL;
      v_existing_notes TEXT := '';
      v_existing_treas_id UUID := NULL;
      v_existing_amount NUMERIC(18,2) := 0;
      v_existing_pay_num VARCHAR(100) := '';
      v_treas_id UUID := NULLIF(p_payload->>'treasuryAccountId', '')::uuid;
      v_cust_id UUID := NULLIF(p_payload->>'customerId', '')::uuid;
      v_credit_acc_id UUID := NULLIF(p_payload->>'creditAccountId', '')::uuid;
      v_cc_id UUID := NULLIF(p_payload->>'costCenterId', '')::uuid;
      v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
      v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
      v_amount NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'amount')::numeric, 0), 2);
      v_rcp_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'receiptNumber', ''));
      v_received_from VARCHAR(255) := COALESCE(NULLIF(BTRIM(COALESCE(p_payload->>'receivedFrom', '')), ''), 'عميل / جهة توريد');
      v_notes TEXT;
      v_treas RECORD;
      v_tr_gl RECORD;
      v_cr_acc RECORD;
      v_alloc_sum NUMERIC(18,2) := 0;
      v_alloc_item RECORD;
      v_inv_rec RECORD;
      v_other_alloc NUMERIC(18,2);
      v_ret_sum NUMERIC(18,2);
      v_eff_ret NUMERIC(18,2);
      v_rem_due NUMERIC(18,2);
      v_enriched_allocs JSONB := '[]'::jsonb;
      v_affected_inv_ids UUID[] := ARRAY[]::UUID[];
      v_affected_id UUID;
      v_rcp RECORD;
      v_je_id UUID;
      v_je_num VARCHAR(100);
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
      v_sub_tag TEXT;
      v_treas_tag TEXT;
    BEGIN
      IF v_rcp_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM cash_receipts WHERE id = v_rcp_id;
        IF FOUND THEN
          v_is_update := TRUE;
          v_existing_json := to_jsonb(v_existing);
          v_existing_notes := COALESCE(v_existing.notes, '');
        END IF;
      END IF;

      IF NOT v_is_update AND v_req_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM cash_receipts WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          SELECT COALESCE(jsonb_agg(jsonb_build_object('invoiceId', va.invoice_id, 'invoiceNumber', va.invoice_number, 'amount', va.amount)), '[]'::jsonb)
            INTO v_enriched_allocs
            FROM voucher_allocations va WHERE va.voucher_type = 'cash_receipt' AND va.voucher_id = v_existing.id;
          RETURN jsonb_build_object(
            'success', true, 'idempotent', true,
            'data', jsonb_build_object(
              'id', v_existing.id, 'organizationId', v_existing.organization_id, 'branchId', v_existing.branch_id,
              'receiptNumber', v_existing.receipt_number, 'date', v_existing.date,
              'treasuryAccountId', v_existing.treasury_account_id, 'amount', v_existing.amount,
              'customerId', v_existing.customer_id, 'creditAccountId', v_existing.credit_account_id,
              'notes', COALESCE(v_existing.notes, ''), 'invoiceAllocations', v_enriched_allocs
            )
          );
        END IF;
      END IF;

      IF v_amount <= 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_VOUCHER_AMOUNT';
      END IF;
      PERFORM _erp_assert_open_period(v_org_id, v_date);

      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_treas_id IS NULL AND v_is_update THEN v_treas_id := v_existing.treasury_account_id; END IF;
      IF v_treas_id IS NULL THEN SELECT id INTO v_treas_id FROM treasury_accounts WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;

      -- 1) Lock Sequence
      IF v_rcp_num = '' AND v_is_update THEN v_rcp_num := v_existing.receipt_number; END IF;
      IF v_rcp_num = '' OR v_rcp_num ~ '^RCP-\d{6}$' THEN
        v_rcp_num := _erp_next_doc_number(v_org_id, 'RCP', v_fiscal_year);
      END IF;

      -- 2) Lock Treasury
      SELECT * INTO v_treas FROM treasury_accounts WHERE id = v_treas_id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'TREASURY_NOT_FOUND';
      END IF;

      -- 3) Lock all referenced invoices in deterministic ORDER BY id
      IF jsonb_typeof(p_payload->'invoiceAllocations') = 'array' THEN
        FOR v_alloc_item IN
          SELECT (x->>'invoiceId')::uuid AS inv_id, ROUND(SUM((x->>'amount')::numeric), 2) AS alloc_amt
            FROM jsonb_array_elements(p_payload->'invoiceAllocations') x
           WHERE NULLIF(x->>'invoiceId', '') IS NOT NULL
           GROUP BY 1
           ORDER BY 1
        LOOP
          IF v_alloc_item.alloc_amt < 0 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'NEGATIVE_ALLOCATION';
          END IF;
          IF v_alloc_item.alloc_amt = 0 THEN CONTINUE; END IF;

          v_alloc_sum := ROUND((v_alloc_sum + v_alloc_item.alloc_amt)::numeric, 2);
          SELECT * INTO v_inv_rec FROM sales_invoices WHERE id = v_alloc_item.inv_id FOR UPDATE;
          IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVOICE_NOT_FOUND';
          END IF;

          SELECT ROUND(COALESCE(SUM(va.amount), 0)::numeric, 2) INTO v_other_alloc
            FROM voucher_allocations va
           WHERE va.voucher_type IN ('cash_receipt', 'receipt')
             AND va.invoice_id = v_alloc_item.inv_id
             AND (NOT v_is_update OR va.voucher_id <> v_rcp_id);

          SELECT ROUND(COALESCE(SUM(sr.grand_total), 0)::numeric, 2) INTO v_ret_sum
            FROM sales_returns sr
           WHERE sr.original_invoice_id = v_alloc_item.inv_id
             AND COALESCE(sr.status, 'completed') <> 'cancelled';

          v_eff_ret := GREATEST(ROUND(COALESCE(v_inv_rec.returned_amount, 0)::numeric, 2), v_ret_sum);
          v_rem_due := GREATEST(0, ROUND((ROUND(v_inv_rec.grand_total::numeric, 2) - v_eff_ret - ROUND(COALESCE(v_inv_rec.initial_paid_amount, 0)::numeric, 2) - v_other_alloc)::numeric, 2));

          IF v_alloc_item.alloc_amt > v_rem_due + 0.005 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ALLOCATION_EXCEEDS_INVOICE_DUE',
              DETAIL = jsonb_build_object('invoiceNumber', v_inv_rec.invoice_number, 'allocated', v_alloc_item.alloc_amt, 'remainingDue', v_rem_due)::text;
          END IF;

          v_enriched_allocs := v_enriched_allocs || jsonb_build_object(
            'invoiceId', v_alloc_item.inv_id,
            'invoiceNumber', v_inv_rec.invoice_number,
            'amount', v_alloc_item.alloc_amt
          );
          v_affected_inv_ids := array_append(v_affected_inv_ids, v_alloc_item.inv_id);
        END LOOP;
      END IF;

      IF v_alloc_sum > v_amount + 0.005 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ALLOCATION_EXCEEDS_VOUCHER',
          DETAIL = jsonb_build_object('allocatedTotal', v_alloc_sum, 'voucherAmount', v_amount)::text;
      END IF;

      -- Collect previously linked invoice IDs so unlinked invoices also recompute
      IF v_is_update THEN
        FOR v_affected_id IN SELECT invoice_id FROM voucher_allocations WHERE voucher_type = 'cash_receipt' AND voucher_id = v_rcp_id ORDER BY invoice_id LOOP
          IF NOT (v_affected_id = ANY(v_affected_inv_ids)) THEN
            PERFORM id FROM sales_invoices WHERE id = v_affected_id FOR UPDATE;
            v_affected_inv_ids := array_append(v_affected_inv_ids, v_affected_id);
          END IF;
        END LOOP;
      END IF;

      -- Resolve accounts (leaf only)
      IF v_credit_acc_id IS NOT NULL THEN
        SELECT id, code, name_ar INTO v_cr_acc FROM accounts a WHERE a.id = v_credit_acc_id
           AND NOT EXISTS (
             SELECT 1 FROM accounts c
              WHERE c.id <> a.id
                AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
           );
        IF NOT FOUND THEN v_credit_acc_id := NULL; END IF;
      END IF;
      IF v_credit_acc_id IS NULL THEN
        IF v_cust_id IS NOT NULL THEN
          SELECT id, code, name_ar INTO v_cr_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1102001', '1120', '1102'], 'assets');
        ELSE
          SELECT id, code, name_ar INTO v_cr_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['4101001', '1102001'], 'revenue');
        END IF;
      END IF;

      IF v_treas.gl_account_id IS NOT NULL THEN
        SELECT id, code, name_ar INTO v_tr_gl FROM accounts a WHERE a.id = v_treas.gl_account_id
           AND NOT EXISTS (
             SELECT 1 FROM accounts c
              WHERE c.id <> a.id
                AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
           );
        IF NOT FOUND THEN v_treas.gl_account_id := NULL; END IF;
      END IF;
      IF v_treas.gl_account_id IS NULL THEN
        IF v_treas.type IN ('bank', 'bank_account') THEN
          SELECT id, code, name_ar INTO v_tr_gl FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101002', '1101001'], 'assets');
        ELSE
          SELECT id, code, name_ar INTO v_tr_gl FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101001', '1101002'], 'assets');
        END IF;
      END IF;

      IF v_tr_gl.id IS NULL OR v_cr_acc.id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COA_ACCOUNTS_MISSING';
      END IF;

      v_notes := BTRIM(regexp_replace(COALESCE(p_payload->>'notes', v_existing_notes, ''), '\[ALLOC:\[.*?\]\]', '', 'g'));

      IF NOT v_is_update THEN
        INSERT INTO cash_receipts (
          id, organization_id, branch_id, receipt_number, date, treasury_account_id, amount,
          currency, received_from, customer_id, credit_account_id, cost_center_id, notes, created_by, client_request_id
        ) VALUES (
          COALESCE(v_rcp_id, gen_random_uuid()), v_org_id, v_branch_id, v_rcp_num, v_date, v_treas_id, v_amount,
          COALESCE(NULLIF(p_payload->>'currency', ''), 'EGP'), v_received_from, v_cust_id, v_cr_acc.id, v_cc_id,
          v_notes, v_actor_name, v_req_id
        ) RETURNING * INTO v_rcp;
      ELSE
        UPDATE cash_receipts SET
          receipt_number = v_rcp_num, date = v_date, treasury_account_id = v_treas_id, amount = v_amount,
          currency = COALESCE(NULLIF(p_payload->>'currency', ''), currency),
          received_from = v_received_from, customer_id = v_cust_id, credit_account_id = v_cr_acc.id,
          cost_center_id = v_cc_id, notes = v_notes
         WHERE id = v_rcp_id
         RETURNING * INTO v_rcp;
      END IF;

      -- Replace voucher_allocations rows
      DELETE FROM voucher_allocations WHERE voucher_type = 'cash_receipt' AND voucher_id = v_rcp.id;
      IF jsonb_array_length(v_enriched_allocs) > 0 THEN
        INSERT INTO voucher_allocations (id, organization_id, voucher_type, voucher_id, invoice_id, invoice_number, amount)
        SELECT gen_random_uuid(), v_org_id, 'cash_receipt', v_rcp.id, (x->>'invoiceId')::uuid, x->>'invoiceNumber', (x->>'amount')::numeric
          FROM jsonb_array_elements(v_enriched_allocs) x;
      END IF;

      -- Replace journal entry cleanly
      v_je_num := 'JV-RCP-' || v_rcp.receipt_number;
      DELETE FROM journal_entries WHERE organization_id = v_org_id AND (reference_id = v_rcp.id OR entry_number = v_je_num);

      v_je_id := gen_random_uuid();
      v_treas_tag := '[SUB:treas_' || v_treas.id::text || ']';
      v_sub_tag := CASE WHEN v_rcp.customer_id IS NOT NULL THEN '[SUB:cust_' || v_rcp.customer_id::text || '] ' ELSE '' END;

      INSERT INTO journal_entries (
        id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
        description, total_debit, total_credit, is_balanced, status, created_by
      ) VALUES (
        v_je_id, v_org_id, v_branch_id, v_je_num, v_rcp.date, 'cash_receipt', v_rcp.id,
        'قيد سند قبض ' || v_rcp.receipt_number || ' من ' || v_rcp.received_from,
        v_amount, v_amount, true, 'posted', v_actor_name
      );

      INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, cost_center_id, description)
      VALUES
        (gen_random_uuid(), v_je_id, v_tr_gl.id, v_tr_gl.code, v_tr_gl.name_ar, v_amount, 0, NULL,
         v_treas_tag || ' سند قبض ' || v_rcp.receipt_number || ' - ' || v_treas.name_ar || ' من ' || v_rcp.received_from),
        (gen_random_uuid(), v_je_id, v_cr_acc.id, v_cr_acc.code, v_cr_acc.name_ar, 0, v_amount, v_cc_id,
         v_sub_tag || 'سداد وسند قبض ' || v_rcp.receipt_number || ' - ' || v_rcp.received_from);

      IF COALESCE((p_payload->>'__injectFailureAfterJournal')::boolean, FALSE) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'TEST_INJECTED_FAILURE';
      END IF;

      -- Recompute all affected invoices
      IF array_length(v_affected_inv_ids, 1) > 0 THEN
        FOR v_affected_id IN SELECT DISTINCT unnest(v_affected_inv_ids) ORDER BY 1 LOOP
          PERFORM _erp_recompute_invoice('sales', v_affected_id);
        END LOOP;
      END IF;

      PERFORM _erp_sync_balances(v_org_id);
      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name,
        CASE WHEN v_is_update THEN 'update' ELSE 'create' END,
        'cash_receipt', v_rcp.id::text,
        'سند قبض رقم ' || v_rcp.receipt_number || ' بمبلغ ' || v_amount::text || ' من ' || v_rcp.received_from,
        v_existing_json,
        to_jsonb(v_rcp) || jsonb_build_object('invoiceAllocations', v_enriched_allocs)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_rcp.id, 'organizationId', v_rcp.organization_id, 'branchId', v_rcp.branch_id,
          'receiptNumber', v_rcp.receipt_number, 'date', v_rcp.date, 'treasuryAccountId', v_rcp.treasury_account_id,
          'amount', v_rcp.amount, 'currency', v_rcp.currency, 'receivedFrom', v_rcp.received_from,
          'customerId', v_rcp.customer_id, 'creditAccountId', v_rcp.credit_account_id,
          'costCenterId', v_rcp.cost_center_id, 'notes', COALESCE(v_rcp.notes, ''),
          'invoiceAllocations', v_enriched_allocs, 'createdBy', COALESCE(v_rcp.created_by, ''), 'createdAt', v_rcp.created_at
        ),
        'journalEntry', jsonb_build_object('id', v_je_id, 'entryNumber', v_je_num, 'totalDebit', v_amount, 'totalCredit', v_amount)
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 7e. POST CASH PAYMENT (Create or Update with treasury balance lock & voucher_allocations)
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_cash_payment(
      p_payload JSONB,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_org_id UUID := COALESCE(NULLIF(p_payload->>'organizationId', '')::uuid, (SELECT id FROM organizations LIMIT 1));
      v_branch_id UUID := NULLIF(p_payload->>'branchId', '')::uuid;
      v_req_id UUID := NULLIF(COALESCE(p_payload->>'clientRequestId', p_payload->>'client_request_id'), '')::uuid;
      v_pay_id UUID := NULLIF(p_payload->>'id', '')::uuid;
      v_is_update BOOLEAN := FALSE;
      v_existing RECORD;
      v_existing_json JSONB := NULL;
      v_existing_notes TEXT := '';
      v_existing_treas_id UUID := NULL;
      v_existing_amount NUMERIC(18,2) := 0;
      v_existing_pay_num VARCHAR(100) := '';
      v_treas_id UUID := NULLIF(p_payload->>'treasuryAccountId', '')::uuid;
      v_supp_id UUID := NULLIF(p_payload->>'supplierId', '')::uuid;
      v_debit_acc_id UUID := NULLIF(p_payload->>'debitAccountId', '')::uuid;
      v_cc_id UUID := NULLIF(p_payload->>'costCenterId', '')::uuid;
      v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
      v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
      v_amount NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'amount')::numeric, 0), 2);
      v_pay_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'paymentNumber', ''));
      v_paid_to VARCHAR(255) := COALESCE(NULLIF(BTRIM(COALESCE(p_payload->>'paidTo', '')), ''), 'مورد / جهة صرف');
      v_allow_override BOOLEAN := COALESCE((p_payload->>'allowNegativeOverride')::boolean, FALSE);
      v_allow_neg_treas BOOLEAN := FALSE;
      v_notes TEXT;
      v_treas RECORD;
      v_avail_bal NUMERIC(18,2);
      v_tr_gl RECORD;
      v_dr_acc RECORD;
      v_alloc_sum NUMERIC(18,2) := 0;
      v_alloc_item RECORD;
      v_inv_rec RECORD;
      v_other_alloc NUMERIC(18,2);
      v_ret_sum NUMERIC(18,2);
      v_eff_ret NUMERIC(18,2);
      v_rem_due NUMERIC(18,2);
      v_enriched_allocs JSONB := '[]'::jsonb;
      v_affected_inv_ids UUID[] := ARRAY[]::UUID[];
      v_affected_id UUID;
      v_pay RECORD;
      v_je_id UUID;
      v_je_num VARCHAR(100);
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
      v_sub_tag TEXT;
      v_treas_tag TEXT;
    BEGIN
      IF v_pay_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM cash_payments WHERE id = v_pay_id;
        IF FOUND THEN
          v_is_update := TRUE;
          v_existing_json := to_jsonb(v_existing);
          v_existing_notes := COALESCE(v_existing.notes, '');
          v_existing_treas_id := v_existing.treasury_account_id;
          v_existing_amount := ROUND(COALESCE(v_existing.amount, 0)::numeric, 2);
          v_existing_pay_num := COALESCE(v_existing.payment_number, '');
        END IF;
      END IF;

      IF NOT v_is_update AND v_req_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM cash_payments WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          SELECT COALESCE(jsonb_agg(jsonb_build_object('invoiceId', va.invoice_id, 'invoiceNumber', va.invoice_number, 'amount', va.amount)), '[]'::jsonb)
            INTO v_enriched_allocs
            FROM voucher_allocations va WHERE va.voucher_type = 'cash_payment' AND va.voucher_id = v_existing.id;
          RETURN jsonb_build_object(
            'success', true, 'idempotent', true,
            'data', jsonb_build_object(
              'id', v_existing.id, 'organizationId', v_existing.organization_id, 'branchId', v_existing.branch_id,
              'paymentNumber', v_existing.payment_number, 'date', v_existing.date,
              'treasuryAccountId', v_existing.treasury_account_id, 'amount', v_existing.amount,
              'supplierId', v_existing.supplier_id, 'debitAccountId', v_existing.debit_account_id,
              'notes', COALESCE(v_existing.notes, ''), 'invoiceAllocations', v_enriched_allocs
            )
          );
        END IF;
      END IF;

      IF v_amount <= 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_VOUCHER_AMOUNT';
      END IF;
      PERFORM _erp_assert_open_period(v_org_id, v_date);

      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_treas_id IS NULL AND v_is_update THEN v_treas_id := v_existing_treas_id; END IF;
      IF v_treas_id IS NULL THEN SELECT id INTO v_treas_id FROM treasury_accounts WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;
      SELECT COALESCE(allow_negative_treasury, FALSE) INTO v_allow_neg_treas FROM organizations WHERE id = v_org_id;

      -- 1) Lock Sequence
      IF v_pay_num = '' AND v_is_update THEN v_pay_num := v_existing_pay_num; END IF;
      IF v_pay_num = '' OR v_pay_num ~ '^PAY-\d{6}$' THEN
        v_pay_num := _erp_next_doc_number(v_org_id, 'PAY', v_fiscal_year);
      END IF;

      -- 2) Lock Treasury & enforce balance
      SELECT * INTO v_treas FROM treasury_accounts WHERE id = v_treas_id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'TREASURY_NOT_FOUND';
      END IF;

      v_avail_bal := _erp_get_treasury_ledger_balance(v_org_id, v_treas_id);
      IF v_is_update AND v_existing_treas_id = v_treas_id THEN
        v_avail_bal := ROUND((v_avail_bal + v_existing_amount)::numeric, 2);
      END IF;

      IF v_amount > v_avail_bal + 0.0001 AND NOT v_allow_neg_treas AND NOT v_allow_override THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INSUFFICIENT_TREASURY_BALANCE',
          DETAIL = jsonb_build_object('treasuryName', v_treas.name_ar, 'availableBalance', v_avail_bal, 'requestedAmount', v_amount)::text;
      END IF;

      -- 3) Lock all referenced purchase_invoices in ORDER BY id
      IF jsonb_typeof(p_payload->'invoiceAllocations') = 'array' THEN
        FOR v_alloc_item IN
          SELECT (x->>'invoiceId')::uuid AS inv_id, ROUND(SUM((x->>'amount')::numeric), 2) AS alloc_amt
            FROM jsonb_array_elements(p_payload->'invoiceAllocations') x
           WHERE NULLIF(x->>'invoiceId', '') IS NOT NULL
           GROUP BY 1
           ORDER BY 1
        LOOP
          IF v_alloc_item.alloc_amt < 0 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'NEGATIVE_ALLOCATION';
          END IF;
          IF v_alloc_item.alloc_amt = 0 THEN CONTINUE; END IF;

          v_alloc_sum := ROUND((v_alloc_sum + v_alloc_item.alloc_amt)::numeric, 2);
          SELECT * INTO v_inv_rec FROM purchase_invoices WHERE id = v_alloc_item.inv_id FOR UPDATE;
          IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVOICE_NOT_FOUND';
          END IF;

          SELECT ROUND(COALESCE(SUM(va.amount), 0)::numeric, 2) INTO v_other_alloc
            FROM voucher_allocations va
           WHERE va.voucher_type IN ('cash_payment', 'payment')
             AND va.invoice_id = v_alloc_item.inv_id
             AND (NOT v_is_update OR va.voucher_id <> v_pay_id);

          SELECT ROUND(COALESCE(SUM(pr.grand_total), 0)::numeric, 2) INTO v_ret_sum
            FROM purchase_returns pr
           WHERE pr.original_invoice_id = v_alloc_item.inv_id
             AND COALESCE(pr.status, 'completed') <> 'cancelled';

          v_eff_ret := GREATEST(ROUND(COALESCE(v_inv_rec.returned_amount, 0)::numeric, 2), v_ret_sum);
          v_rem_due := GREATEST(0, ROUND((ROUND(v_inv_rec.grand_total::numeric, 2) - v_eff_ret - ROUND(COALESCE(v_inv_rec.initial_paid_amount, 0)::numeric, 2) - v_other_alloc)::numeric, 2));

          IF v_alloc_item.alloc_amt > v_rem_due + 0.005 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ALLOCATION_EXCEEDS_INVOICE_DUE',
              DETAIL = jsonb_build_object('invoiceNumber', v_inv_rec.invoice_number, 'allocated', v_alloc_item.alloc_amt, 'remainingDue', v_rem_due)::text;
          END IF;

          v_enriched_allocs := v_enriched_allocs || jsonb_build_object(
            'invoiceId', v_alloc_item.inv_id,
            'invoiceNumber', v_inv_rec.invoice_number,
            'amount', v_alloc_item.alloc_amt
          );
          v_affected_inv_ids := array_append(v_affected_inv_ids, v_alloc_item.inv_id);
        END LOOP;
      END IF;

      IF v_alloc_sum > v_amount + 0.005 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ALLOCATION_EXCEEDS_VOUCHER',
          DETAIL = jsonb_build_object('allocatedTotal', v_alloc_sum, 'voucherAmount', v_amount)::text;
      END IF;

      IF v_is_update THEN
        FOR v_affected_id IN SELECT invoice_id FROM voucher_allocations WHERE voucher_type = 'cash_payment' AND voucher_id = v_pay_id ORDER BY invoice_id LOOP
          IF NOT (v_affected_id = ANY(v_affected_inv_ids)) THEN
            PERFORM id FROM purchase_invoices WHERE id = v_affected_id FOR UPDATE;
            v_affected_inv_ids := array_append(v_affected_inv_ids, v_affected_id);
          END IF;
        END LOOP;
      END IF;

      IF v_debit_acc_id IS NOT NULL THEN
        SELECT id, code, name_ar INTO v_dr_acc FROM accounts a WHERE a.id = v_debit_acc_id
           AND NOT EXISTS (
             SELECT 1 FROM accounts c
              WHERE c.id <> a.id
                AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
           );
        IF NOT FOUND THEN v_debit_acc_id := NULL; END IF;
      END IF;
      IF v_debit_acc_id IS NULL THEN
        IF v_supp_id IS NOT NULL THEN
          SELECT id, code, name_ar INTO v_dr_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['2101001', '2110', '2101'], 'liabilities');
        ELSE
          SELECT id, code, name_ar INTO v_dr_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['5201001', '5202001', '5201', '2101001'], 'expense');
        END IF;
      END IF;

      IF v_treas.gl_account_id IS NOT NULL THEN
        SELECT id, code, name_ar INTO v_tr_gl FROM accounts a WHERE a.id = v_treas.gl_account_id
           AND NOT EXISTS (
             SELECT 1 FROM accounts c
              WHERE c.id <> a.id
                AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
           );
        IF NOT FOUND THEN v_treas.gl_account_id := NULL; END IF;
      END IF;
      IF v_treas.gl_account_id IS NULL THEN
        IF v_treas.type IN ('bank', 'bank_account') THEN
          SELECT id, code, name_ar INTO v_tr_gl FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101002', '1101001'], 'assets');
        ELSE
          SELECT id, code, name_ar INTO v_tr_gl FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101001', '1101002'], 'assets');
        END IF;
      END IF;

      IF v_tr_gl.id IS NULL OR v_dr_acc.id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COA_ACCOUNTS_MISSING';
      END IF;

      v_notes := BTRIM(regexp_replace(COALESCE(p_payload->>'notes', v_existing_notes, ''), '\[ALLOC:\[.*?\]\]', '', 'g'));

      IF NOT v_is_update THEN
        INSERT INTO cash_payments (
          id, organization_id, branch_id, payment_number, date, treasury_account_id, amount,
          currency, paid_to, supplier_id, debit_account_id, cost_center_id, notes, created_by, client_request_id
        ) VALUES (
          COALESCE(v_pay_id, gen_random_uuid()), v_org_id, v_branch_id, v_pay_num, v_date, v_treas_id, v_amount,
          COALESCE(NULLIF(p_payload->>'currency', ''), 'EGP'), v_paid_to, v_supp_id, v_dr_acc.id, v_cc_id,
          v_notes, v_actor_name, v_req_id
        ) RETURNING * INTO v_pay;
      ELSE
        UPDATE cash_payments SET
          payment_number = v_pay_num, date = v_date, treasury_account_id = v_treas_id, amount = v_amount,
          currency = COALESCE(NULLIF(p_payload->>'currency', ''), currency),
          paid_to = v_paid_to, supplier_id = v_supp_id, debit_account_id = v_dr_acc.id,
          cost_center_id = v_cc_id, notes = v_notes
         WHERE id = v_pay_id
         RETURNING * INTO v_pay;
      END IF;

      DELETE FROM voucher_allocations WHERE voucher_type = 'cash_payment' AND voucher_id = v_pay.id;
      IF jsonb_array_length(v_enriched_allocs) > 0 THEN
        INSERT INTO voucher_allocations (id, organization_id, voucher_type, voucher_id, invoice_id, invoice_number, amount)
        SELECT gen_random_uuid(), v_org_id, 'cash_payment', v_pay.id, (x->>'invoiceId')::uuid, x->>'invoiceNumber', (x->>'amount')::numeric
          FROM jsonb_array_elements(v_enriched_allocs) x;
      END IF;

      v_je_num := 'JV-PAY-' || v_pay.payment_number;
      DELETE FROM journal_entries WHERE organization_id = v_org_id AND (reference_id = v_pay.id OR entry_number = v_je_num);

      v_je_id := gen_random_uuid();
      v_treas_tag := '[SUB:treas_' || v_treas.id::text || ']';
      v_sub_tag := CASE WHEN v_pay.supplier_id IS NOT NULL THEN '[SUB:supp_' || v_pay.supplier_id::text || '] ' ELSE '' END;

      INSERT INTO journal_entries (
        id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
        description, total_debit, total_credit, is_balanced, status, created_by
      ) VALUES (
        v_je_id, v_org_id, v_branch_id, v_je_num, v_pay.date, 'cash_payment', v_pay.id,
        'قيد سند صرف ' || v_pay.payment_number || ' إلى ' || v_pay.paid_to,
        v_amount, v_amount, true, 'posted', v_actor_name
      );

      INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, cost_center_id, description)
      VALUES
        (gen_random_uuid(), v_je_id, v_dr_acc.id, v_dr_acc.code, v_dr_acc.name_ar, v_amount, 0, v_cc_id,
         v_sub_tag || 'سند صرف ' || v_pay.payment_number || ' لصالح ' || v_pay.paid_to),
        (gen_random_uuid(), v_je_id, v_tr_gl.id, v_tr_gl.code, v_tr_gl.name_ar, 0, v_amount, NULL,
         v_treas_tag || ' صرف نقدي سند رقم ' || v_pay.payment_number || ' من ' || v_treas.name_ar);

      IF COALESCE((p_payload->>'__injectFailureAfterJournal')::boolean, FALSE) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'TEST_INJECTED_FAILURE';
      END IF;

      IF array_length(v_affected_inv_ids, 1) > 0 THEN
        FOR v_affected_id IN SELECT DISTINCT unnest(v_affected_inv_ids) ORDER BY 1 LOOP
          PERFORM _erp_recompute_invoice('purchase', v_affected_id);
        END LOOP;
      END IF;

      PERFORM _erp_sync_balances(v_org_id);
      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name,
        CASE WHEN v_is_update THEN 'update' ELSE 'create' END,
        'cash_payment', v_pay.id::text,
        'سند صرف رقم ' || v_pay.payment_number || ' بمبلغ ' || v_amount::text || ' لصالح ' || v_pay.paid_to,
        v_existing_json,
        to_jsonb(v_pay) || jsonb_build_object('invoiceAllocations', v_enriched_allocs)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_pay.id, 'organizationId', v_pay.organization_id, 'branchId', v_pay.branch_id,
          'paymentNumber', v_pay.payment_number, 'date', v_pay.date, 'treasuryAccountId', v_pay.treasury_account_id,
          'amount', v_pay.amount, 'currency', v_pay.currency, 'paidTo', v_pay.paid_to,
          'supplierId', v_pay.supplier_id, 'debitAccountId', v_pay.debit_account_id,
          'costCenterId', v_pay.cost_center_id, 'notes', COALESCE(v_pay.notes, ''),
          'invoiceAllocations', v_enriched_allocs, 'createdBy', COALESCE(v_pay.created_by, ''), 'createdAt', v_pay.created_at
        ),
        'journalEntry', jsonb_build_object('id', v_je_id, 'entryNumber', v_je_num, 'totalDebit', v_amount, 'totalCredit', v_amount)
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 7f. POST SALES RETURN (returnable-qty cap, stock increment + Kardex, JE, recompute invoice)
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_sales_return(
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
      v_ret_id UUID := NULLIF(p_payload->>'id', '')::uuid;
      v_orig_inv_id UUID := NULLIF(p_payload->>'originalInvoiceId', '')::uuid;
      v_cust_id UUID := NULLIF(p_payload->>'customerId', '')::uuid;
      v_treas_id UUID := NULLIF(p_payload->>'treasuryAccountId', '')::uuid;
      v_refund_method VARCHAR(50) := COALESCE(NULLIF(p_payload->>'refundMethod', ''), 'customer_balance');
      v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
      v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
      v_ret_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'returnNumber', ''));
      v_subtotal NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'subtotal')::numeric, 0), 2);
      v_tax_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'taxTotal')::numeric, 0), 2);
      v_grand_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'grandTotal')::numeric, 0), 2);
      v_existing RECORD;
      v_orig_inv RECORD;
      v_req_item RECORD;
      v_sold_qty NUMERIC;
      v_already_ret NUMERIC;
      v_rem_ret NUMERIC;
      v_pair RECORD;
      v_sret RECORD;
      v_it JSONB;
      v_it_id UUID;
      v_it_prod_id UUID;
      v_it_wh_id UUID;
      v_it_qty NUMERIC;
      v_it_price NUMERIC(18,2);
      v_it_cost NUMERIC(18,2);
      v_it_tax_amt NUMERIC(18,2);
      v_it_tax_rate NUMERIC(5,2);
      v_it_total NUMERIC(18,2);
      v_prod_rec RECORD;
      v_item_rows JSONB := '[]'::jsonb;
      v_ret_cogs NUMERIC(18,2) := 0;
      v_cust_name VARCHAR(255);
      v_sales_acc RECORD;
      v_vat_acc RECORD;
      v_credit_acc RECORD;
      v_inv_acc RECORD;
      v_cogs_acc RECORD;
      v_treas RECORD;
      v_je_id UUID;
      v_je_num VARCHAR(100);
      v_orig_inv_num VARCHAR(100) := NULL;
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
    BEGIN
      IF v_req_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM sales_returns WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          RETURN jsonb_build_object('success', true, 'idempotent', true, 'data', to_jsonb(v_existing));
        END IF;
      END IF;

      PERFORM _erp_assert_open_period(v_org_id, v_date);
      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_wh_id IS NULL THEN SELECT id INTO v_wh_id FROM warehouses WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;
      IF v_cust_id IS NULL THEN
        SELECT id INTO v_cust_id FROM customers WHERE organization_id = v_org_id AND code = 'CUST-POS' LIMIT 1;
      END IF;
      SELECT name_ar INTO v_cust_name FROM customers WHERE id = v_cust_id;
      v_cust_name := COALESCE(NULLIF(p_payload->>'customerName', ''), v_cust_name, 'عميل');

      -- Lock Order: 1) Sequence -> 2) Treasury (if refund_method treasury/cash) -> 3) Original invoice -> 4) Products/Stock
      IF v_ret_num = '' OR v_ret_num ~ '^SRET-\d{6}$' THEN
        v_ret_num := _erp_next_doc_number(v_org_id, 'SRET', v_fiscal_year);
      END IF;

      IF v_refund_method IN ('treasury', 'cash') THEN
        IF v_treas_id IS NULL THEN
          SELECT id INTO v_treas_id FROM treasury_accounts WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1;
        END IF;
        IF v_treas_id IS NOT NULL THEN
          SELECT * INTO v_treas FROM treasury_accounts WHERE id = v_treas_id FOR UPDATE;
        END IF;
      END IF;

      IF v_orig_inv_id IS NOT NULL THEN
        SELECT * INTO v_orig_inv FROM sales_invoices WHERE id = v_orig_inv_id FOR UPDATE;
        IF NOT FOUND THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ORIGINAL_INVOICE_NOT_FOUND';
        END IF;
        v_orig_inv_num := v_orig_inv.invoice_number;
        IF position('[TYPE:quotation]' IN COALESCE(v_orig_inv.notes, '')) > 0 THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CANNOT_RETURN_QUOTATION';
        END IF;

        IF jsonb_typeof(p_payload->'items') = 'array' THEN
          FOR v_req_item IN
            SELECT (x->>'productId')::uuid AS pid,
                   MAX(COALESCE(NULLIF(x->>'productName', ''), 'صنف')) AS pname,
                   SUM(COALESCE((x->>'quantity')::numeric, 0)) AS req_qty
              FROM jsonb_array_elements(p_payload->'items') x
             WHERE NULLIF(x->>'productId', '') IS NOT NULL
             GROUP BY 1
             ORDER BY 1
          LOOP
            SELECT COALESCE(SUM(quantity), 0) INTO v_sold_qty FROM sales_invoice_items
             WHERE sales_invoice_id = v_orig_inv_id AND product_id = v_req_item.pid;
            IF v_sold_qty <= 0 THEN
              RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ITEM_NOT_IN_ORIGINAL_INVOICE',
                DETAIL = jsonb_build_object('productName', v_req_item.pname, 'invoiceNumber', v_orig_inv.invoice_number)::text;
            END IF;

            SELECT COALESCE(SUM(sri.quantity), 0) INTO v_already_ret
              FROM sales_return_items sri
              JOIN sales_returns sr ON sr.id = sri.sales_return_id
             WHERE sr.original_invoice_id = v_orig_inv_id
               AND COALESCE(sr.status, 'completed') <> 'cancelled'
               AND sri.product_id = v_req_item.pid;

            v_rem_ret := GREATEST(0, v_sold_qty - v_already_ret);
            IF v_req_item.req_qty > v_rem_ret + 0.0001 THEN
              RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'RETURN_QTY_EXCEEDS_INVOICE',
                DETAIL = jsonb_build_object('productName', v_req_item.pname, 'requested', v_req_item.req_qty, 'remaining', v_rem_ret, 'invoiceNumber', v_orig_inv.invoice_number)::text;
            END IF;
          END LOOP;
        END IF;
      END IF;

      -- 4) Lock products & product_warehouse_stock
      IF jsonb_typeof(p_payload->'items') = 'array' THEN
        FOR v_pair IN
          SELECT DISTINCT (x->>'productId')::uuid AS pid,
                 COALESCE(NULLIF(x->>'warehouseId', '')::uuid, v_wh_id) AS wid
            FROM jsonb_array_elements(p_payload->'items') x
           WHERE NULLIF(x->>'productId', '') IS NOT NULL
           ORDER BY 1, 2
        LOOP
          PERFORM id FROM products WHERE id = v_pair.pid FOR UPDATE;
          INSERT INTO product_warehouse_stock (product_id, warehouse_id, quantity)
          VALUES (v_pair.pid, v_pair.wid, 0)
          ON CONFLICT (product_id, warehouse_id) DO NOTHING;
          PERFORM quantity FROM product_warehouse_stock WHERE product_id = v_pair.pid AND warehouse_id = v_pair.wid FOR UPDATE;
        END LOOP;
      END IF;

      INSERT INTO sales_returns (
        id, organization_id, branch_id, return_number, original_invoice_id, original_invoice_number,
        date, customer_id, customer_name, warehouse_id, subtotal, tax_total, grand_total,
        refund_method, treasury_account_id, status, notes, created_by, client_request_id
      ) VALUES (
        COALESCE(v_ret_id, gen_random_uuid()), v_org_id, v_branch_id, v_ret_num,
        v_orig_inv_id, COALESCE(NULLIF(p_payload->>'originalInvoiceNumber', ''), v_orig_inv_num),
        v_date, v_cust_id, v_cust_name, v_wh_id, v_subtotal, v_tax_total, v_grand_total,
        v_refund_method, v_treas_id, COALESCE(NULLIF(p_payload->>'status', ''), 'completed'),
        NULLIF(p_payload->>'notes', ''), v_actor_name, v_req_id
      ) RETURNING * INTO v_sret;

      IF jsonb_typeof(p_payload->'items') = 'array' THEN
        FOR v_it IN SELECT * FROM jsonb_array_elements(p_payload->'items') LOOP
          v_it_id := COALESCE(NULLIF(v_it->>'id', '')::uuid, gen_random_uuid());
          v_it_prod_id := NULLIF(v_it->>'productId', '')::uuid;
          v_it_wh_id := COALESCE(NULLIF(v_it->>'warehouseId', '')::uuid, v_wh_id);
          v_it_qty := COALESCE((v_it->>'quantity')::numeric, 1);
          v_it_price := ROUND(COALESCE((v_it->>'unitPrice')::numeric, 0), 2);
          SELECT cost_price, name_ar INTO v_prod_rec FROM products WHERE id = v_it_prod_id;
          v_it_cost := ROUND(COALESCE((v_it->>'costPrice')::numeric, v_prod_rec.cost_price, 0), 2);
          v_it_tax_amt := ROUND(COALESCE((v_it->>'taxAmount')::numeric, 0), 2);
          v_it_tax_rate := CASE WHEN v_it_tax_amt = 0 THEN 0 ELSE ROUND(COALESCE((v_it->>'taxRate')::numeric, 14), 2) END;
          v_it_total := ROUND(COALESCE((v_it->>'total')::numeric, 0), 2);

          INSERT INTO sales_return_items (
            id, sales_return_id, product_id, product_name, warehouse_id,
            quantity, unit_price, cost_price, tax_rate, tax_amount, total
          ) VALUES (
            v_it_id, v_sret.id, v_it_prod_id, COALESCE(NULLIF(v_it->>'productName', ''), v_prod_rec.name_ar, 'صنف'),
            v_it_wh_id, ROUND(v_it_qty)::int, v_it_price, v_it_cost, v_it_tax_rate, v_it_tax_amt, v_it_total
          );

          v_ret_cogs := ROUND((v_ret_cogs + ROUND((v_it_cost * v_it_qty)::numeric, 2))::numeric, 2);

          IF v_it_prod_id IS NOT NULL THEN
            INSERT INTO stock_movements (
              id, organization_id, product_id, warehouse_id, movement_type, reference_id,
              reference_number, date, quantity, unit_cost, total_cost, balance_quantity, notes
            ) VALUES (
              gen_random_uuid(), v_org_id, v_it_prod_id, v_it_wh_id, 'sales_return', v_sret.id,
              v_sret.return_number, v_sret.date, ABS(ROUND(v_it_qty)::int),
              CASE WHEN v_it_cost > 0 THEN v_it_cost ELSE v_it_price END,
              ABS(ROUND((CASE WHEN v_it_cost > 0 THEN v_it_cost ELSE v_it_price END * v_it_qty)::numeric, 2)),
              0, '[PARTNER:customer:' || v_cust_id::text || ':' || v_cust_name || '] مرتجع مبيعات إشعار دائن ' || v_sret.return_number
            );

            UPDATE product_warehouse_stock
               SET quantity = quantity + ABS(ROUND(v_it_qty)::int)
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

      -- Post JE
      SELECT id, code, name_ar INTO v_sales_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['4101001', '4100', '4101'], 'revenue');
      SELECT id, code, name_ar INTO v_vat_acc   FROM _erp_resolve_leaf_account(v_org_id, ARRAY['2102002', '2103001', '2130', '2102', '2103'], 'liabilities');
      SELECT id, code, name_ar INTO v_inv_acc   FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1103001', '1130', '1103'], 'assets');
      SELECT id, code, name_ar INTO v_cogs_acc  FROM _erp_resolve_leaf_account(v_org_id, ARRAY['5101001', '5100', '5101'], 'expense');
      IF v_refund_method IN ('treasury', 'cash') THEN
        IF v_treas.gl_account_id IS NOT NULL THEN
          SELECT id, code, name_ar INTO v_credit_acc FROM accounts a WHERE a.id = v_treas.gl_account_id
             AND NOT EXISTS (
               SELECT 1 FROM accounts c
                WHERE c.id <> a.id
                  AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
             );
          IF NOT FOUND THEN v_treas.gl_account_id := NULL; END IF;
        END IF;
        IF v_treas.gl_account_id IS NULL THEN
          SELECT id, code, name_ar INTO v_credit_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101001', '1101002', '1110'], 'assets');
        END IF;
      ELSE
        SELECT id, code, name_ar INTO v_credit_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1102001', '1120', '1102'], 'assets');
      END IF;

      v_je_id := gen_random_uuid();
      v_je_num := 'JV-SRET-' || v_sret.return_number;

      INSERT INTO journal_entries (
        id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
        description, total_debit, total_credit, is_balanced, status, created_by
      ) VALUES (
        v_je_id, v_org_id, v_branch_id, v_je_num, v_sret.date, 'sales_return', v_sret.id,
        'إثبات قيد مرتجع مبيعات إشعار دائن ' || v_sret.return_number,
        ROUND((v_subtotal + v_tax_total + v_ret_cogs)::numeric, 2),
        ROUND((v_grand_total + v_ret_cogs)::numeric, 2),
        true, 'posted', v_actor_name
      );

      INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
      VALUES (
        gen_random_uuid(), v_je_id, v_sales_acc.id, v_sales_acc.code, v_sales_acc.name_ar,
        v_subtotal, 0, 'مردودات مبيعات إشعار دائن ' || v_sret.return_number
      );
      IF v_tax_total > 0 AND v_vat_acc.id IS NOT NULL THEN
        INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
        VALUES (
          gen_random_uuid(), v_je_id, v_vat_acc.id, v_vat_acc.code, v_vat_acc.name_ar,
          v_tax_total, 0, 'تخفيض ضريبة القيمة المضافة لمرتجع مبيعات ' || v_sret.return_number
        );
      END IF;
      INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
      VALUES (
        gen_random_uuid(), v_je_id, v_credit_acc.id, v_credit_acc.code, v_credit_acc.name_ar,
        0, v_grand_total,
        (CASE WHEN v_refund_method IN ('treasury', 'cash') AND v_treas_id IS NOT NULL THEN '[SUB:treas_' || v_treas_id::text || '] ' ELSE '[SUB:cust_' || v_cust_id::text || '] ' END) ||
        'تسوية حساب العميل/الخزينة لمرتجع ' || v_sret.return_number || ' - ' || v_cust_name
      );
      IF v_ret_cogs > 0 AND v_inv_acc.id IS NOT NULL AND v_cogs_acc.id IS NOT NULL THEN
        INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
        VALUES
          (gen_random_uuid(), v_je_id, v_inv_acc.id, v_inv_acc.code, v_inv_acc.name_ar,
           v_ret_cogs, 0, 'إعادة إدخال بضاعة مرتجعة للمخزن ' || v_sret.return_number),
          (gen_random_uuid(), v_je_id, v_cogs_acc.id, v_cogs_acc.code, v_cogs_acc.name_ar,
           0, v_ret_cogs, 'تخفيض تكلفة البضاعة المباعة لمرتجع ' || v_sret.return_number);
      END IF;

      IF v_orig_inv_id IS NOT NULL THEN
        PERFORM _erp_recompute_invoice('sales', v_orig_inv_id);
      END IF;

      PERFORM _erp_sync_balances(v_org_id);
      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name, 'post', 'sales_return', v_sret.id::text,
        'مرتجع مبيعات رقم ' || v_sret.return_number || ' — ' || v_cust_name || ' (' || v_grand_total::text || ')',
        NULL, to_jsonb(v_sret)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_sret.id, 'organizationId', v_sret.organization_id, 'branchId', v_sret.branch_id,
          'returnNumber', v_sret.return_number, 'originalInvoiceId', v_sret.original_invoice_id,
          'originalInvoiceNumber', v_sret.original_invoice_number, 'date', v_sret.date,
          'customerId', v_sret.customer_id, 'customerName', v_sret.customer_name,
          'warehouseId', v_sret.warehouse_id, 'status', v_sret.status,
          'items', v_item_rows, 'subtotal', v_sret.subtotal, 'taxTotal', v_sret.tax_total,
          'grandTotal', v_sret.grand_total, 'refundMethod', v_sret.refund_method,
          'treasuryAccountId', v_sret.treasury_account_id, 'notes', COALESCE(v_sret.notes, ''), 'createdAt', v_sret.created_at
        )
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 7g. POST PURCHASE RETURN (returnable-qty cap, stock decrement + Kardex, JE, recompute invoice)
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_purchase_return(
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
      v_ret_id UUID := NULLIF(p_payload->>'id', '')::uuid;
      v_orig_inv_id UUID := NULLIF(p_payload->>'originalInvoiceId', '')::uuid;
      v_supp_id UUID := NULLIF(p_payload->>'supplierId', '')::uuid;
      v_treas_id UUID := NULLIF(p_payload->>'treasuryAccountId', '')::uuid;
      v_refund_method VARCHAR(50) := COALESCE(NULLIF(p_payload->>'refundMethod', ''), 'supplier_balance');
      v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
      v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
      v_ret_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'returnNumber', ''));
      v_subtotal NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'subtotal')::numeric, 0), 2);
      v_tax_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'taxTotal')::numeric, 0), 2);
      v_grand_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'grandTotal')::numeric, 0), 2);
      v_allow_neg_stock BOOLEAN := FALSE;
      v_existing RECORD;
      v_orig_inv RECORD;
      v_req_item RECORD;
      v_bought_qty NUMERIC;
      v_already_ret NUMERIC;
      v_rem_ret NUMERIC;
      v_pair RECORD;
      v_curr_qty NUMERIC;
      v_pret RECORD;
      v_it JSONB;
      v_it_id UUID;
      v_it_prod_id UUID;
      v_it_wh_id UUID;
      v_it_qty NUMERIC;
      v_it_cost NUMERIC(18,2);
      v_it_tax_amt NUMERIC(18,2);
      v_it_tax_rate NUMERIC(5,2);
      v_it_total NUMERIC(18,2);
      v_prod_name VARCHAR(255);
      v_item_rows JSONB := '[]'::jsonb;
      v_supp_name VARCHAR(255);
      v_debit_acc RECORD;
      v_inv_acc RECORD;
      v_vat_acc RECORD;
      v_treas RECORD;
      v_je_id UUID;
      v_je_num VARCHAR(100);
      v_orig_inv_num VARCHAR(100) := NULL;
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
    BEGIN
      IF v_req_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM purchase_returns WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          RETURN jsonb_build_object('success', true, 'idempotent', true, 'data', to_jsonb(v_existing));
        END IF;
      END IF;

      PERFORM _erp_assert_open_period(v_org_id, v_date);
      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_wh_id IS NULL THEN SELECT id INTO v_wh_id FROM warehouses WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;
      SELECT COALESCE(allow_negative_stock, FALSE) INTO v_allow_neg_stock FROM organizations WHERE id = v_org_id;

      IF v_supp_id IS NULL THEN SELECT id INTO v_supp_id FROM suppliers WHERE organization_id = v_org_id LIMIT 1; END IF;
      SELECT name_ar INTO v_supp_name FROM suppliers WHERE id = v_supp_id;
      v_supp_name := COALESCE(NULLIF(p_payload->>'supplierName', ''), v_supp_name, 'مورد');

      -- 1) Sequence
      IF v_ret_num = '' OR v_ret_num ~ '^PRET-\d{6}$' THEN
        v_ret_num := _erp_next_doc_number(v_org_id, 'PRET', v_fiscal_year);
      END IF;

      -- 2) Treasury (if refund_method treasury/cash)
      IF v_refund_method IN ('treasury', 'cash') THEN
        IF v_treas_id IS NULL THEN SELECT id INTO v_treas_id FROM treasury_accounts WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;
        IF v_treas_id IS NOT NULL THEN SELECT * INTO v_treas FROM treasury_accounts WHERE id = v_treas_id FOR UPDATE; END IF;
      END IF;

      -- 3) Original invoice & returnable qty validation
      IF v_orig_inv_id IS NOT NULL THEN
        SELECT * INTO v_orig_inv FROM purchase_invoices WHERE id = v_orig_inv_id FOR UPDATE;
        IF NOT FOUND THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ORIGINAL_INVOICE_NOT_FOUND';
        END IF;
        v_orig_inv_num := v_orig_inv.invoice_number;
        IF position('[TYPE:purchase_order]' IN COALESCE(v_orig_inv.notes, '')) > 0 THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CANNOT_RETURN_PO';
        END IF;

        IF jsonb_typeof(p_payload->'items') = 'array' THEN
          FOR v_req_item IN
            SELECT (x->>'productId')::uuid AS pid,
                   MAX(COALESCE(NULLIF(x->>'productName', ''), 'صنف')) AS pname,
                   SUM(COALESCE((x->>'quantity')::numeric, 0)) AS req_qty
              FROM jsonb_array_elements(p_payload->'items') x
             WHERE NULLIF(x->>'productId', '') IS NOT NULL
             GROUP BY 1
             ORDER BY 1
          LOOP
            SELECT COALESCE(SUM(quantity), 0) INTO v_bought_qty FROM purchase_invoice_items
             WHERE purchase_invoice_id = v_orig_inv_id AND product_id = v_req_item.pid;
            IF v_bought_qty <= 0 THEN
              RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ITEM_NOT_IN_ORIGINAL_INVOICE',
                DETAIL = jsonb_build_object('productName', v_req_item.pname, 'invoiceNumber', v_orig_inv.invoice_number)::text;
            END IF;

            SELECT COALESCE(SUM(pri.quantity), 0) INTO v_already_ret
              FROM purchase_return_items pri
              JOIN purchase_returns pr ON pr.id = pri.purchase_return_id
             WHERE pr.original_invoice_id = v_orig_inv_id
               AND COALESCE(pr.status, 'completed') <> 'cancelled'
               AND pri.product_id = v_req_item.pid;

            v_rem_ret := GREATEST(0, v_bought_qty - v_already_ret);
            IF v_req_item.req_qty > v_rem_ret + 0.0001 THEN
              RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'RETURN_QTY_EXCEEDS_INVOICE',
                DETAIL = jsonb_build_object('productName', v_req_item.pname, 'requested', v_req_item.req_qty, 'remaining', v_rem_ret, 'invoiceNumber', v_orig_inv.invoice_number)::text;
            END IF;
          END LOOP;
        END IF;
      END IF;

      -- 4) Lock products & stock ordered by (product_id, warehouse_id)
      IF jsonb_typeof(p_payload->'items') = 'array' THEN
        FOR v_pair IN
          SELECT DISTINCT (x->>'productId')::uuid AS pid,
                 COALESCE(NULLIF(x->>'warehouseId', '')::uuid, v_wh_id) AS wid
            FROM jsonb_array_elements(p_payload->'items') x
           WHERE NULLIF(x->>'productId', '') IS NOT NULL
           ORDER BY 1, 2
        LOOP
          PERFORM id FROM products WHERE id = v_pair.pid FOR UPDATE;
          INSERT INTO product_warehouse_stock (product_id, warehouse_id, quantity)
          VALUES (v_pair.pid, v_pair.wid, 0) ON CONFLICT (product_id, warehouse_id) DO NOTHING;
          PERFORM quantity FROM product_warehouse_stock WHERE product_id = v_pair.pid AND warehouse_id = v_pair.wid FOR UPDATE;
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
            SELECT COALESCE(quantity, 0) INTO v_curr_qty FROM product_warehouse_stock WHERE product_id = v_req_item.pid AND warehouse_id = v_req_item.wid;
            IF v_req_item.req_qty > COALESCE(v_curr_qty, 0) + 0.0001 THEN
              RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INSUFFICIENT_STOCK',
                DETAIL = jsonb_build_object('productId', v_req_item.pid, 'productName', v_req_item.pname, 'requested', v_req_item.req_qty, 'available', v_curr_qty)::text;
            END IF;
          END LOOP;
        END IF;
      END IF;

      INSERT INTO purchase_returns (
        id, organization_id, branch_id, return_number, original_invoice_id, original_invoice_number,
        date, supplier_id, supplier_name, warehouse_id, subtotal, tax_total, grand_total,
        refund_method, treasury_account_id, status, notes, created_by, client_request_id
      ) VALUES (
        COALESCE(v_ret_id, gen_random_uuid()), v_org_id, v_branch_id, v_ret_num,
        v_orig_inv_id, COALESCE(NULLIF(p_payload->>'originalInvoiceNumber', ''), v_orig_inv_num),
        v_date, v_supp_id, v_supp_name, v_wh_id, v_subtotal, v_tax_total, v_grand_total,
        v_refund_method, v_treas_id, COALESCE(NULLIF(p_payload->>'status', ''), 'completed'),
        NULLIF(p_payload->>'notes', ''), v_actor_name, v_req_id
      ) RETURNING * INTO v_pret;

      IF jsonb_typeof(p_payload->'items') = 'array' THEN
        FOR v_it IN SELECT * FROM jsonb_array_elements(p_payload->'items') LOOP
          v_it_id := COALESCE(NULLIF(v_it->>'id', '')::uuid, gen_random_uuid());
          v_it_prod_id := NULLIF(v_it->>'productId', '')::uuid;
          v_it_wh_id := COALESCE(NULLIF(v_it->>'warehouseId', '')::uuid, v_wh_id);
          v_it_qty := COALESCE((v_it->>'quantity')::numeric, 1);
          v_it_cost := ROUND(COALESCE((v_it->>'unitCost')::numeric, 0), 2);
          v_it_tax_amt := ROUND(COALESCE((v_it->>'taxAmount')::numeric, 0), 2);
          v_it_tax_rate := CASE WHEN v_it_tax_amt = 0 THEN 0 ELSE ROUND(COALESCE((v_it->>'taxRate')::numeric, 14), 2) END;
          v_it_total := ROUND(COALESCE((v_it->>'total')::numeric, 0), 2);
          SELECT name_ar INTO v_prod_name FROM products WHERE id = v_it_prod_id;

          INSERT INTO purchase_return_items (
            id, purchase_return_id, product_id, product_name, warehouse_id,
            quantity, unit_cost, tax_rate, tax_amount, total
          ) VALUES (
            v_it_id, v_pret.id, v_it_prod_id, COALESCE(NULLIF(v_it->>'productName', ''), v_prod_name, 'صنف'),
            v_it_wh_id, ROUND(v_it_qty)::int, v_it_cost, v_it_tax_rate, v_it_tax_amt, v_it_total
          );

          IF v_it_prod_id IS NOT NULL THEN
            INSERT INTO stock_movements (
              id, organization_id, product_id, warehouse_id, movement_type, reference_id,
              reference_number, date, quantity, unit_cost, total_cost, balance_quantity, notes
            ) VALUES (
              gen_random_uuid(), v_org_id, v_it_prod_id, v_it_wh_id, 'purchase_return', v_pret.id,
              v_pret.return_number, v_pret.date, -ABS(ROUND(v_it_qty)::int), v_it_cost,
              -ABS(ROUND((v_it_cost * v_it_qty)::numeric, 2)), 0,
              '[PARTNER:supplier:' || v_supp_id::text || ':' || v_supp_name || '] مرتجع مشتريات إشعار مدين ' || v_pret.return_number
            );

            UPDATE product_warehouse_stock
               SET quantity = quantity - ABS(ROUND(v_it_qty)::int)
             WHERE product_id = v_it_prod_id AND warehouse_id = v_it_wh_id;

            PERFORM _erp_recalc_kardex(v_it_prod_id, v_it_wh_id);
          END IF;

          v_item_rows := v_item_rows || jsonb_build_object(
            'id', v_it_id, 'productId', v_it_prod_id,
            'productName', COALESCE(NULLIF(v_it->>'productName', ''), v_prod_name, 'صنف'),
            'warehouseId', v_it_wh_id, 'quantity', ROUND(v_it_qty)::int,
            'unitCost', v_it_cost, 'taxRate', v_it_tax_rate, 'taxAmount', v_it_tax_amt, 'total', v_it_total
          );
        END LOOP;
      END IF;

      -- Post JE
      SELECT id, code, name_ar INTO v_inv_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1103001', '1130', '1103'], 'assets');
      SELECT id, code, name_ar INTO v_vat_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1105002', '1140', '1105'], 'assets');
      IF v_refund_method IN ('treasury', 'cash') THEN
        IF v_treas.gl_account_id IS NOT NULL THEN
          SELECT id, code, name_ar INTO v_debit_acc FROM accounts a WHERE a.id = v_treas.gl_account_id
             AND NOT EXISTS (
               SELECT 1 FROM accounts c
                WHERE c.id <> a.id
                  AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
             );
          IF NOT FOUND THEN v_treas.gl_account_id := NULL; END IF;
        END IF;
        IF v_treas.gl_account_id IS NULL THEN
          SELECT id, code, name_ar INTO v_debit_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101001', '1101002', '1110'], 'assets');
        END IF;
      ELSE
        SELECT id, code, name_ar INTO v_debit_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['2101001', '2110', '2101'], 'liabilities');
      END IF;

      v_je_id := gen_random_uuid();
      v_je_num := 'JV-PRET-' || v_pret.return_number;

      INSERT INTO journal_entries (
        id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
        description, total_debit, total_credit, is_balanced, status, created_by
      ) VALUES (
        v_je_id, v_org_id, v_branch_id, v_je_num, v_pret.date, 'purchase_return', v_pret.id,
        'إثبات قيد مرتجع مشتريات إشعار مدين ' || v_pret.return_number,
        v_grand_total, ROUND((v_subtotal + v_tax_total)::numeric, 2),
        true, 'posted', v_actor_name
      );

      INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
      VALUES
        (gen_random_uuid(), v_je_id, v_debit_acc.id, v_debit_acc.code, v_debit_acc.name_ar, v_grand_total, 0,
         (CASE WHEN v_refund_method IN ('treasury', 'cash') AND v_treas_id IS NOT NULL THEN '[SUB:treas_' || v_treas_id::text || '] ' ELSE '[SUB:supp_' || v_supp_id::text || '] ' END) ||
         'تسوية حساب المورد/الخزينة لمرتجع مشتريات ' || v_pret.return_number || ' - ' || v_supp_name),
        (gen_random_uuid(), v_je_id, v_inv_acc.id, v_inv_acc.code, v_inv_acc.name_ar, 0, v_subtotal,
         'إخراج بضاعة مرتجعة من المخزن ' || v_pret.return_number);

      IF v_tax_total > 0 AND v_vat_acc.id IS NOT NULL THEN
        INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
        VALUES (
          gen_random_uuid(), v_je_id, v_vat_acc.id, v_vat_acc.code, v_vat_acc.name_ar,
          0, v_tax_total, 'تخفيض ضريبة المدخلات لمرتجع مشتريات ' || v_pret.return_number
        );
      END IF;

      IF v_orig_inv_id IS NOT NULL THEN
        PERFORM _erp_recompute_invoice('purchase', v_orig_inv_id);
      END IF;

      PERFORM _erp_sync_balances(v_org_id);
      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name, 'post', 'purchase_return', v_pret.id::text,
        'مرتجع مشتريات رقم ' || v_pret.return_number || ' — ' || v_supp_name || ' (' || v_grand_total::text || ')',
        NULL, to_jsonb(v_pret)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_pret.id, 'organizationId', v_pret.organization_id, 'branchId', v_pret.branch_id,
          'returnNumber', v_pret.return_number, 'originalInvoiceId', v_pret.original_invoice_id,
          'originalInvoiceNumber', v_pret.original_invoice_number, 'date', v_pret.date,
          'supplierId', v_pret.supplier_id, 'supplierName', v_pret.supplier_name,
          'warehouseId', v_pret.warehouse_id, 'status', v_pret.status,
          'items', v_item_rows, 'subtotal', v_pret.subtotal, 'taxTotal', v_pret.tax_total,
          'grandTotal', v_pret.grand_total, 'refundMethod', v_pret.refund_method,
          'treasuryAccountId', v_pret.treasury_account_id, 'notes', COALESCE(v_pret.notes, ''), 'createdAt', v_pret.created_at
        )
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 7h. POST STOCK ADJUSTMENT (ADJ-YYYY-0001)
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_stock_adjustment(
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
      v_adj_id UUID := COALESCE(NULLIF(p_payload->>'id', '')::uuid, gen_random_uuid());
      v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
      v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
      v_reason TEXT := BTRIM(COALESCE(p_payload->>'reason', ''));
      v_adj_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'adjustmentNumber', ''));
      v_allow_neg_stock BOOLEAN := FALSE;
      v_existing RECORD;
      v_req_line RECORD;
      v_prod_rec RECORD;
      v_sys_qty NUMERIC;
      v_counted_qty NUMERIC;
      v_diff_qty NUMERIC;
      v_unit_cost NUMERIC(18,2);
      v_tot_cost NUMERIC(18,2);
      v_adj_rec RECORD;
      v_inv_acc RECORD;
      v_gain_acc RECORD;
      v_loss_acc RECORD;
      v_je_id UUID;
      v_total_dr NUMERIC(18,2) := 0;
      v_total_cr NUMERIC(18,2) := 0;
      v_line_rows JSONB := '[]'::jsonb;
      v_ln JSONB;
      v_je_json JSONB := NULL;
      v_parent_acc_id UUID;
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
    BEGIN
      IF v_req_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM stock_adjustments WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          RETURN jsonb_build_object('success', true, 'idempotent', true, 'data', to_jsonb(v_existing));
        END IF;
      END IF;

      IF v_wh_id IS NULL THEN SELECT id INTO v_wh_id FROM warehouses WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;
      IF v_wh_id IS NULL THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'WAREHOUSE_REQUIRED'; END IF;
      IF v_reason = '' THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ADJUSTMENT_REASON_REQUIRED'; END IF;
      IF p_payload->'items' IS NULL OR jsonb_typeof(p_payload->'items') <> 'array' OR jsonb_array_length(p_payload->'items') = 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ADJUSTMENT_ITEMS_REQUIRED';
      END IF;

      PERFORM _erp_assert_open_period(v_org_id, v_date);
      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      SELECT COALESCE(allow_negative_stock, FALSE) INTO v_allow_neg_stock FROM organizations WHERE id = v_org_id;

      -- 1) Sequence
      IF v_adj_num = '' OR v_adj_num ~ '^ADJ-\d{6}$' THEN
        v_adj_num := _erp_next_doc_number(v_org_id, 'ADJ', v_fiscal_year);
      END IF;

      -- 2) Lock products & product_warehouse_stock in ORDER BY product_id
      FOR v_req_line IN
        SELECT (x->>'productId')::uuid AS pid,
               COALESCE((x->>'countedQuantity')::numeric, (x->>'counted_quantity')::numeric) AS counted_q,
               (x->>'unitCost')::numeric AS req_cost
          FROM jsonb_array_elements(p_payload->'items') x
         WHERE NULLIF(x->>'productId', '') IS NOT NULL
         ORDER BY 1
      LOOP
        SELECT id, sku, name_ar, cost_price INTO v_prod_rec FROM products WHERE id = v_req_line.pid FOR UPDATE;
        IF NOT FOUND THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'PRODUCT_NOT_FOUND';
        END IF;
        INSERT INTO product_warehouse_stock (product_id, warehouse_id, quantity)
        VALUES (v_req_line.pid, v_wh_id, 0) ON CONFLICT (product_id, warehouse_id) DO NOTHING;
        SELECT COALESCE(quantity, 0) INTO v_sys_qty FROM product_warehouse_stock
         WHERE product_id = v_req_line.pid AND warehouse_id = v_wh_id FOR UPDATE;

        v_counted_qty := v_req_line.counted_q;
        IF v_counted_qty IS NULL THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_COUNTED_QTY';
        END IF;
        IF v_counted_qty < 0 AND NOT v_allow_neg_stock THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'NEGATIVE_STOCK_BLOCKED',
            DETAIL = jsonb_build_object('productName', v_prod_rec.name_ar, 'countedQuantity', v_counted_qty)::text;
        END IF;

        v_diff_qty := ROUND((v_counted_qty - v_sys_qty)::numeric, 4);
        IF ABS(v_diff_qty) < 0.0001 THEN CONTINUE; END IF;

        v_unit_cost := ROUND(COALESCE(v_req_line.req_cost, v_prod_rec.cost_price, 0)::numeric, 2);
        v_tot_cost := ROUND((ABS(v_diff_qty) * v_unit_cost)::numeric, 2);

        v_line_rows := v_line_rows || jsonb_build_object(
          'id', gen_random_uuid(),
          'productId', v_prod_rec.id,
          'productName', v_prod_rec.name_ar,
          'sku', COALESCE(v_prod_rec.sku, ''),
          'systemQuantity', v_sys_qty,
          'countedQuantity', v_counted_qty,
          'differenceQuantity', v_diff_qty,
          'unitCost', v_unit_cost,
          'totalCost', v_tot_cost
        );
      END LOOP;

      IF jsonb_array_length(v_line_rows) = 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'NO_ADJUSTMENT_DIFFERENCE';
      END IF;

      INSERT INTO stock_adjustments (
        id, organization_id, branch_id, adjustment_number, date, warehouse_id, reason, status, notes, created_by, client_request_id
      ) VALUES (
        v_adj_id, v_org_id, v_branch_id, v_adj_num, v_date, v_wh_id, v_reason, 'posted', NULLIF(p_payload->>'notes', ''), v_actor_name, v_req_id
      ) RETURNING * INTO v_adj_rec;

      -- Ensure Inventory / Gain / Loss leaf accounts exist
      SELECT id, code, name_ar INTO v_inv_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1103001', '1130'], 'assets');
      SELECT id, code, name_ar INTO v_gain_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['4201002', '4201001'], NULL);
      IF v_gain_acc.id IS NULL THEN
        SELECT id INTO v_parent_acc_id FROM accounts WHERE organization_id = v_org_id AND code IN ('4201','4200','42','4000','4') ORDER BY length(code) DESC LIMIT 1;
        INSERT INTO accounts (id, organization_id, code, name_ar, name_en, type, parent_id, level, balance, is_active)
        VALUES (gen_random_uuid(), v_org_id, '4201002', 'أرباح وفروق جرد المخزون', 'Inventory Adjustment Gains', 'revenue', v_parent_acc_id, 4, 0, true)
        RETURNING id, code, name_ar INTO v_gain_acc;
      END IF;
      SELECT id, code, name_ar INTO v_loss_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['5203001'], NULL);
      IF v_loss_acc.id IS NULL THEN
        SELECT id INTO v_parent_acc_id FROM accounts WHERE organization_id = v_org_id AND code IN ('5203','5200','52','5000','5') ORDER BY length(code) DESC LIMIT 1;
        INSERT INTO accounts (id, organization_id, code, name_ar, name_en, type, parent_id, level, balance, is_active)
        VALUES (gen_random_uuid(), v_org_id, '5203001', 'خسائر وعجز وتلف المخزون', 'Inventory Shrinkage Losses', 'expense', v_parent_acc_id, 4, 0, true)
        RETURNING id, code, name_ar INTO v_loss_acc;
      END IF;

      IF v_inv_acc.id IS NULL OR v_gain_acc.id IS NULL OR v_loss_acc.id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COA_ACCOUNTS_MISSING';
      END IF;

      FOR v_ln IN SELECT * FROM jsonb_array_elements(v_line_rows) LOOP
        INSERT INTO stock_adjustment_items (
          id, stock_adjustment_id, product_id, product_name, sku,
          system_quantity, counted_quantity, difference_quantity, unit_cost, total_cost
        ) VALUES (
          (v_ln->>'id')::uuid, v_adj_rec.id, (v_ln->>'productId')::uuid, v_ln->>'productName', v_ln->>'sku',
          (v_ln->>'systemQuantity')::numeric, (v_ln->>'countedQuantity')::numeric,
          (v_ln->>'differenceQuantity')::numeric, (v_ln->>'unitCost')::numeric, (v_ln->>'totalCost')::numeric
        );

        INSERT INTO stock_movements (
          id, organization_id, product_id, warehouse_id, movement_type, reference_id,
          reference_number, date, quantity, unit_cost, total_cost, balance_quantity, notes
        ) VALUES (
          gen_random_uuid(), v_org_id, (v_ln->>'productId')::uuid, v_wh_id, 'adjustment', v_adj_rec.id,
          v_adj_rec.adjustment_number, v_adj_rec.date, ROUND((v_ln->>'differenceQuantity')::numeric)::int,
          (v_ln->>'unitCost')::numeric,
          CASE WHEN (v_ln->>'differenceQuantity')::numeric >= 0 THEN (v_ln->>'totalCost')::numeric ELSE -(v_ln->>'totalCost')::numeric END,
          ROUND((v_ln->>'countedQuantity')::numeric)::int,
          '[ITEM:' || (v_ln->>'productId') || '] تسوية مخزنية ' || v_adj_rec.adjustment_number || ': ' || v_reason
        );

        UPDATE product_warehouse_stock
           SET quantity = ROUND((v_ln->>'countedQuantity')::numeric)::int
         WHERE product_id = (v_ln->>'productId')::uuid AND warehouse_id = v_wh_id;

        PERFORM _erp_recalc_kardex((v_ln->>'productId')::uuid, v_wh_id);

        IF (v_ln->>'totalCost')::numeric > 0 THEN
          v_total_dr := ROUND((v_total_dr + (v_ln->>'totalCost')::numeric)::numeric, 2);
          v_total_cr := ROUND((v_total_cr + (v_ln->>'totalCost')::numeric)::numeric, 2);
        END IF;
      END LOOP;

      IF v_total_dr > 0 THEN
        v_je_id := gen_random_uuid();
        INSERT INTO journal_entries (
          id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
          description, total_debit, total_credit, is_balanced, status, created_by
        ) VALUES (
          v_je_id, v_org_id, v_branch_id, 'JV-' || v_adj_rec.adjustment_number, v_adj_rec.date, 'adjustment', v_adj_rec.id,
          'قيد تسوية مخزنية رقم ' || v_adj_rec.adjustment_number || ': ' || v_reason,
          v_total_dr, v_total_cr, true, 'posted', v_actor_name
        );

        FOR v_ln IN SELECT * FROM jsonb_array_elements(v_line_rows) LOOP
          IF (v_ln->>'totalCost')::numeric <= 0 THEN CONTINUE; END IF;
          IF (v_ln->>'differenceQuantity')::numeric > 0 THEN
            INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
            VALUES
              (gen_random_uuid(), v_je_id, v_inv_acc.id, v_inv_acc.code, v_inv_acc.name_ar, (v_ln->>'totalCost')::numeric, 0,
               '[ITEM:' || (v_ln->>'productId') || '] زيادة جردية ' || v_adj_rec.adjustment_number || ' - ' || (v_ln->>'productName')),
              (gen_random_uuid(), v_je_id, v_gain_acc.id, v_gain_acc.code, v_gain_acc.name_ar, 0, (v_ln->>'totalCost')::numeric,
               '[ITEM:' || (v_ln->>'productId') || '] أرباح وفروق جرد ' || v_adj_rec.adjustment_number);
          ELSE
            INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
            VALUES
              (gen_random_uuid(), v_je_id, v_loss_acc.id, v_loss_acc.code, v_loss_acc.name_ar, (v_ln->>'totalCost')::numeric, 0,
               '[ITEM:' || (v_ln->>'productId') || '] خسائر وعجز جرد ' || v_adj_rec.adjustment_number || ' - ' || (v_ln->>'productName')),
              (gen_random_uuid(), v_je_id, v_inv_acc.id, v_inv_acc.code, v_inv_acc.name_ar, 0, (v_ln->>'totalCost')::numeric,
               '[ITEM:' || (v_ln->>'productId') || '] تخفيض مخزون بالتسوية ' || v_adj_rec.adjustment_number);
          END IF;
        END LOOP;
        v_je_json := jsonb_build_object('id', v_je_id, 'entryNumber', 'JV-' || v_adj_rec.adjustment_number, 'totalDebit', v_total_dr, 'totalCredit', v_total_cr);
      END IF;

      PERFORM _erp_sync_balances(v_org_id);
      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name, 'post', 'stock_adjustment', v_adj_rec.id::text,
        'مستند تسوية مخزون رقم ' || v_adj_rec.adjustment_number || ' (' || jsonb_array_length(v_line_rows)::text || ' أصناف) — ' || v_reason,
        NULL, to_jsonb(v_adj_rec) || jsonb_build_object('items', v_line_rows)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_adj_rec.id, 'organizationId', v_adj_rec.organization_id, 'branchId', v_adj_rec.branch_id,
          'adjustmentNumber', v_adj_rec.adjustment_number, 'date', v_adj_rec.date, 'warehouseId', v_adj_rec.warehouse_id,
          'reason', v_adj_rec.reason, 'status', v_adj_rec.status, 'notes', COALESCE(v_adj_rec.notes, ''),
          'items', v_line_rows, 'createdBy', COALESCE(v_adj_rec.created_by, ''), 'createdAt', v_adj_rec.created_at
        ),
        'journalEntry', v_je_json
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- ===========================================================================
  -- 8. ATOMIC DELETE / VOID FUNCTIONS
  -- ===========================================================================

  -- 8a. delete_sales_invoice
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.delete_sales_invoice(
      p_id UUID,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_inv RECORD;
      v_is_quot BOOLEAN;
      v_item RECORD;
      v_pids UUID[] := ARRAY[]::UUID[];
      v_wids UUID[] := ARRAY[]::UUID[];
      v_idx INT;
    BEGIN
      SELECT * INTO v_inv FROM sales_invoices WHERE id = p_id FOR UPDATE;
      IF NOT FOUND THEN
        RETURN jsonb_build_object('success', true, 'id', p_id);
      END IF;
      PERFORM _erp_assert_open_period(v_inv.organization_id, v_inv.date);
      v_is_quot := position('[TYPE:quotation]' IN COALESCE(v_inv.notes, '')) > 0;

      IF NOT v_is_quot THEN
        FOR v_item IN SELECT product_id, warehouse_id, quantity FROM sales_invoice_items WHERE sales_invoice_id = p_id ORDER BY product_id, warehouse_id LOOP
          IF v_item.product_id IS NOT NULL AND v_item.warehouse_id IS NOT NULL THEN
            PERFORM quantity FROM product_warehouse_stock WHERE product_id = v_item.product_id AND warehouse_id = v_item.warehouse_id FOR UPDATE;
            UPDATE product_warehouse_stock SET quantity = quantity + COALESCE(v_item.quantity, 0)
             WHERE product_id = v_item.product_id AND warehouse_id = v_item.warehouse_id;
            v_pids := array_append(v_pids, v_item.product_id);
            v_wids := array_append(v_wids, v_item.warehouse_id);
          END IF;
        END LOOP;
      END IF;

      DELETE FROM voucher_allocations WHERE invoice_id = p_id;
      DELETE FROM sales_invoice_items WHERE sales_invoice_id = p_id;
      DELETE FROM stock_movements WHERE reference_id = p_id;
      DELETE FROM journal_entries WHERE reference_id = p_id;
      DELETE FROM sales_invoices WHERE id = p_id;

      IF NOT v_is_quot THEN
        FOR v_idx IN 1..COALESCE(array_length(v_pids, 1), 0) LOOP
          PERFORM _erp_recalc_kardex(v_pids[v_idx], v_wids[v_idx]);
        END LOOP;
        PERFORM _erp_sync_balances(v_inv.organization_id);
      END IF;

      PERFORM _erp_write_audit_log(
        v_inv.organization_id, p_actor_user_id, NULL, 'delete', 'sales_invoice', p_id::text,
        'حذف فاتورة مبيعات / عرض سعر (' || v_inv.invoice_number || ')', to_jsonb(v_inv), NULL
      );
      RETURN jsonb_build_object('success', true, 'id', p_id);
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 8b. delete_purchase_invoice
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.delete_purchase_invoice(
      p_id UUID,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_pinv RECORD;
      v_is_po BOOLEAN;
      v_item RECORD;
      v_pids UUID[] := ARRAY[]::UUID[];
      v_wids UUID[] := ARRAY[]::UUID[];
      v_idx INT;
    BEGIN
      SELECT * INTO v_pinv FROM purchase_invoices WHERE id = p_id FOR UPDATE;
      IF NOT FOUND THEN RETURN jsonb_build_object('success', true, 'id', p_id); END IF;
      PERFORM _erp_assert_open_period(v_pinv.organization_id, v_pinv.date);
      v_is_po := position('[TYPE:purchase_order]' IN COALESCE(v_pinv.notes, '')) > 0;

      IF NOT v_is_po THEN
        FOR v_item IN SELECT product_id, warehouse_id, quantity FROM purchase_invoice_items WHERE purchase_invoice_id = p_id ORDER BY product_id, warehouse_id LOOP
          IF v_item.product_id IS NOT NULL AND v_item.warehouse_id IS NOT NULL THEN
            PERFORM quantity FROM product_warehouse_stock WHERE product_id = v_item.product_id AND warehouse_id = v_item.warehouse_id FOR UPDATE;
            UPDATE product_warehouse_stock SET quantity = quantity - COALESCE(v_item.quantity, 0)
             WHERE product_id = v_item.product_id AND warehouse_id = v_item.warehouse_id;
            v_pids := array_append(v_pids, v_item.product_id);
            v_wids := array_append(v_wids, v_item.warehouse_id);
          END IF;
        END LOOP;
      END IF;

      DELETE FROM voucher_allocations WHERE invoice_id = p_id;
      DELETE FROM purchase_invoice_items WHERE purchase_invoice_id = p_id;
      DELETE FROM stock_movements WHERE reference_id = p_id;
      DELETE FROM journal_entries WHERE reference_id = p_id;
      DELETE FROM purchase_invoices WHERE id = p_id;

      IF NOT v_is_po THEN
        FOR v_idx IN 1..COALESCE(array_length(v_pids, 1), 0) LOOP
          PERFORM _erp_recalc_kardex(v_pids[v_idx], v_wids[v_idx]);
        END LOOP;
      END IF;

      PERFORM _erp_sync_balances(v_pinv.organization_id);
      PERFORM _erp_write_audit_log(
        v_pinv.organization_id, p_actor_user_id, NULL, 'delete', 'purchase_invoice', p_id::text,
        'حذف فاتورة مشتريات / أمر شراء (' || v_pinv.invoice_number || ')', to_jsonb(v_pinv), NULL
      );
      RETURN jsonb_build_object('success', true, 'id', p_id);
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 8c. delete_cash_receipt
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.delete_cash_receipt(
      p_id UUID,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_rcp RECORD;
      v_inv_ids UUID[];
      v_inv_id UUID;
    BEGIN
      SELECT * INTO v_rcp FROM cash_receipts WHERE id = p_id FOR UPDATE;
      IF NOT FOUND THEN RETURN jsonb_build_object('success', true, 'id', p_id); END IF;
      PERFORM _erp_assert_open_period(v_rcp.organization_id, v_rcp.date);

      PERFORM id FROM treasury_accounts WHERE id = v_rcp.treasury_account_id FOR UPDATE;
      SELECT COALESCE(array_agg(DISTINCT invoice_id ORDER BY invoice_id), ARRAY[]::UUID[]) INTO v_inv_ids
        FROM voucher_allocations WHERE voucher_type IN ('cash_receipt', 'receipt') AND voucher_id = p_id;
      IF array_length(v_inv_ids, 1) > 0 THEN
        PERFORM id FROM sales_invoices WHERE id = ANY(v_inv_ids) ORDER BY id FOR UPDATE;
      END IF;

      DELETE FROM voucher_allocations WHERE voucher_type IN ('cash_receipt', 'receipt') AND voucher_id = p_id;
      DELETE FROM journal_entries WHERE reference_id = p_id;
      DELETE FROM cash_receipts WHERE id = p_id;

      IF array_length(v_inv_ids, 1) > 0 THEN
        FOREACH v_inv_id IN ARRAY v_inv_ids LOOP
          PERFORM _erp_recompute_invoice('sales', v_inv_id);
        END LOOP;
      END IF;

      PERFORM _erp_sync_balances(v_rcp.organization_id);
      PERFORM _erp_write_audit_log(
        v_rcp.organization_id, p_actor_user_id, NULL, 'delete', 'cash_receipt', p_id::text,
        'حذف سند قبض رقم ' || v_rcp.receipt_number, to_jsonb(v_rcp), NULL
      );
      RETURN jsonb_build_object('success', true, 'id', p_id);
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 8d. delete_cash_payment
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.delete_cash_payment(
      p_id UUID,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_pay RECORD;
      v_inv_ids UUID[];
      v_inv_id UUID;
    BEGIN
      SELECT * INTO v_pay FROM cash_payments WHERE id = p_id FOR UPDATE;
      IF NOT FOUND THEN RETURN jsonb_build_object('success', true, 'id', p_id); END IF;
      PERFORM _erp_assert_open_period(v_pay.organization_id, v_pay.date);

      PERFORM id FROM treasury_accounts WHERE id = v_pay.treasury_account_id FOR UPDATE;
      SELECT COALESCE(array_agg(DISTINCT invoice_id ORDER BY invoice_id), ARRAY[]::UUID[]) INTO v_inv_ids
        FROM voucher_allocations WHERE voucher_type IN ('cash_payment', 'payment') AND voucher_id = p_id;
      IF array_length(v_inv_ids, 1) > 0 THEN
        PERFORM id FROM purchase_invoices WHERE id = ANY(v_inv_ids) ORDER BY id FOR UPDATE;
      END IF;

      DELETE FROM voucher_allocations WHERE voucher_type IN ('cash_payment', 'payment') AND voucher_id = p_id;
      DELETE FROM journal_entries WHERE reference_id = p_id;
      DELETE FROM cash_payments WHERE id = p_id;

      IF array_length(v_inv_ids, 1) > 0 THEN
        FOREACH v_inv_id IN ARRAY v_inv_ids LOOP
          PERFORM _erp_recompute_invoice('purchase', v_inv_id);
        END LOOP;
      END IF;

      PERFORM _erp_sync_balances(v_pay.organization_id);
      PERFORM _erp_write_audit_log(
        v_pay.organization_id, p_actor_user_id, NULL, 'delete', 'cash_payment', p_id::text,
        'حذف سند صرف رقم ' || v_pay.payment_number, to_jsonb(v_pay), NULL
      );
      RETURN jsonb_build_object('success', true, 'id', p_id);
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 8e. delete_sales_return
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.delete_sales_return(
      p_id UUID,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_ret RECORD;
      v_item RECORD;
      v_pids UUID[] := ARRAY[]::UUID[];
      v_wids UUID[] := ARRAY[]::UUID[];
      v_idx INT;
    BEGIN
      SELECT * INTO v_ret FROM sales_returns WHERE id = p_id FOR UPDATE;
      IF NOT FOUND THEN RETURN jsonb_build_object('success', true, 'id', p_id); END IF;
      PERFORM _erp_assert_open_period(v_ret.organization_id, v_ret.date);

      IF v_ret.treasury_account_id IS NOT NULL THEN PERFORM id FROM treasury_accounts WHERE id = v_ret.treasury_account_id FOR UPDATE; END IF;
      IF v_ret.original_invoice_id IS NOT NULL THEN PERFORM id FROM sales_invoices WHERE id = v_ret.original_invoice_id FOR UPDATE; END IF;

      FOR v_item IN SELECT product_id, warehouse_id, quantity FROM sales_return_items WHERE sales_return_id = p_id ORDER BY product_id, warehouse_id LOOP
        IF v_item.product_id IS NOT NULL AND v_item.warehouse_id IS NOT NULL THEN
          PERFORM quantity FROM product_warehouse_stock WHERE product_id = v_item.product_id AND warehouse_id = v_item.warehouse_id FOR UPDATE;
          UPDATE product_warehouse_stock SET quantity = quantity - COALESCE(v_item.quantity, 0)
           WHERE product_id = v_item.product_id AND warehouse_id = v_item.warehouse_id;
          v_pids := array_append(v_pids, v_item.product_id);
          v_wids := array_append(v_wids, v_item.warehouse_id);
        END IF;
      END LOOP;

      DELETE FROM sales_return_items WHERE sales_return_id = p_id;
      DELETE FROM stock_movements WHERE reference_id = p_id;
      DELETE FROM journal_entries WHERE reference_id = p_id;
      DELETE FROM sales_returns WHERE id = p_id;

      FOR v_idx IN 1..COALESCE(array_length(v_pids, 1), 0) LOOP
        PERFORM _erp_recalc_kardex(v_pids[v_idx], v_wids[v_idx]);
      END LOOP;

      IF v_ret.original_invoice_id IS NOT NULL THEN
        PERFORM _erp_recompute_invoice('sales', v_ret.original_invoice_id);
      END IF;

      PERFORM _erp_sync_balances(v_ret.organization_id);
      PERFORM _erp_write_audit_log(
        v_ret.organization_id, p_actor_user_id, NULL, 'delete', 'sales_return', p_id::text,
        'حذف مرتجع مبيعات: ' || v_ret.return_number, to_jsonb(v_ret), NULL
      );
      RETURN jsonb_build_object('success', true, 'id', p_id);
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 8f. delete_purchase_return
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.delete_purchase_return(
      p_id UUID,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_ret RECORD;
      v_item RECORD;
      v_pids UUID[] := ARRAY[]::UUID[];
      v_wids UUID[] := ARRAY[]::UUID[];
      v_idx INT;
    BEGIN
      SELECT * INTO v_ret FROM purchase_returns WHERE id = p_id FOR UPDATE;
      IF NOT FOUND THEN RETURN jsonb_build_object('success', true, 'id', p_id); END IF;
      PERFORM _erp_assert_open_period(v_ret.organization_id, v_ret.date);

      IF v_ret.treasury_account_id IS NOT NULL THEN PERFORM id FROM treasury_accounts WHERE id = v_ret.treasury_account_id FOR UPDATE; END IF;
      IF v_ret.original_invoice_id IS NOT NULL THEN PERFORM id FROM purchase_invoices WHERE id = v_ret.original_invoice_id FOR UPDATE; END IF;

      FOR v_item IN SELECT product_id, warehouse_id, quantity FROM purchase_return_items WHERE purchase_return_id = p_id ORDER BY product_id, warehouse_id LOOP
        IF v_item.product_id IS NOT NULL AND v_item.warehouse_id IS NOT NULL THEN
          PERFORM quantity FROM product_warehouse_stock WHERE product_id = v_item.product_id AND warehouse_id = v_item.warehouse_id FOR UPDATE;
          UPDATE product_warehouse_stock SET quantity = quantity + COALESCE(v_item.quantity, 0)
           WHERE product_id = v_item.product_id AND warehouse_id = v_item.warehouse_id;
          v_pids := array_append(v_pids, v_item.product_id);
          v_wids := array_append(v_wids, v_item.warehouse_id);
        END IF;
      END LOOP;

      DELETE FROM purchase_return_items WHERE purchase_return_id = p_id;
      DELETE FROM stock_movements WHERE reference_id = p_id;
      DELETE FROM journal_entries WHERE reference_id = p_id;
      DELETE FROM purchase_returns WHERE id = p_id;

      FOR v_idx IN 1..COALESCE(array_length(v_pids, 1), 0) LOOP
        PERFORM _erp_recalc_kardex(v_pids[v_idx], v_wids[v_idx]);
      END LOOP;

      IF v_ret.original_invoice_id IS NOT NULL THEN
        PERFORM _erp_recompute_invoice('purchase', v_ret.original_invoice_id);
      END IF;

      PERFORM _erp_sync_balances(v_ret.organization_id);
      PERFORM _erp_write_audit_log(
        v_ret.organization_id, p_actor_user_id, NULL, 'delete', 'purchase_return', p_id::text,
        'حذف مرتجع مشتريات: ' || v_ret.return_number, to_jsonb(v_ret), NULL
      );
      RETURN jsonb_build_object('success', true, 'id', p_id);
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- 8g. delete_stock_adjustment
  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.delete_stock_adjustment(
      p_id UUID,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_adj RECORD;
      v_item RECORD;
      v_pids UUID[] := ARRAY[]::UUID[];
      v_idx INT;
    BEGIN
      SELECT * INTO v_adj FROM stock_adjustments WHERE id = p_id FOR UPDATE;
      IF NOT FOUND THEN RETURN jsonb_build_object('success', true, 'id', p_id); END IF;
      PERFORM _erp_assert_open_period(v_adj.organization_id, v_adj.date);

      FOR v_item IN SELECT product_id, difference_quantity FROM stock_adjustment_items WHERE stock_adjustment_id = p_id ORDER BY product_id LOOP
        IF v_item.product_id IS NOT NULL THEN
          PERFORM quantity FROM product_warehouse_stock WHERE product_id = v_item.product_id AND warehouse_id = v_adj.warehouse_id FOR UPDATE;
          UPDATE product_warehouse_stock SET quantity = quantity - ROUND(COALESCE(v_item.difference_quantity, 0))::int
           WHERE product_id = v_item.product_id AND warehouse_id = v_adj.warehouse_id;
          v_pids := array_append(v_pids, v_item.product_id);
        END IF;
      END LOOP;

      DELETE FROM stock_adjustment_items WHERE stock_adjustment_id = p_id;
      DELETE FROM stock_movements WHERE reference_id = p_id;
      DELETE FROM journal_entries WHERE reference_id = p_id;
      DELETE FROM stock_adjustments WHERE id = p_id;

      FOR v_idx IN 1..COALESCE(array_length(v_pids, 1), 0) LOOP
        PERFORM _erp_recalc_kardex(v_pids[v_idx], v_adj.warehouse_id);
      END LOOP;

      PERFORM _erp_sync_balances(v_adj.organization_id);
      PERFORM _erp_write_audit_log(
        v_adj.organization_id, p_actor_user_id, NULL, 'delete', 'stock_adjustment', p_id::text,
        'حذف تسوية مخزون: ' || v_adj.adjustment_number, to_jsonb(v_adj), NULL
      );
      RETURN jsonb_build_object('success', true, 'id', p_id);
    END;
    $b$;
  $f$, v_schema, v_schema);

  -- ===========================================================================
  -- 9. LOCK PERMISSIONS: REVOKE EXECUTE FROM PUBLIC / anon / authenticated
  -- ===========================================================================
  FOREACH v_fn IN ARRAY ARRAY[
    '_trg_journal_lines_leaf_guard()',
    '_trg_journal_balance_check()',
    '_trg_stock_nonneg_guard()',
    '_erp_next_doc_number(uuid, varchar, int)',
    '_erp_assert_open_period(uuid, date)',
    '_erp_resolve_leaf_account(uuid, text[], varchar)',
    '_erp_recalc_kardex(uuid, uuid)',
    '_erp_recompute_invoice(varchar, uuid)',
    '_erp_sync_balances(uuid)',
    '_erp_write_audit_log(uuid, uuid, varchar, varchar, varchar, varchar, text, jsonb, jsonb)',
    '_erp_get_treasury_ledger_balance(uuid, uuid)',
    'open_pos_shift(jsonb, uuid)',
    'close_pos_shift(jsonb, uuid)',
    'post_product_opening_stock(jsonb, uuid)',
    'post_party_opening_balance(jsonb, uuid)',
    'post_sales_invoice(jsonb, uuid)',
    'post_pos_sale(jsonb, uuid)',
    'post_purchase_invoice(jsonb, uuid)',
    'post_cash_receipt(jsonb, uuid)',
    'post_cash_payment(jsonb, uuid)',
    'post_sales_return(jsonb, uuid)',
    'post_purchase_return(jsonb, uuid)',
    'post_stock_adjustment(jsonb, uuid)',
    'delete_sales_invoice(uuid, uuid)',
    'delete_purchase_invoice(uuid, uuid)',
    'delete_cash_receipt(uuid, uuid)',
    'delete_cash_payment(uuid, uuid)',
    'delete_sales_return(uuid, uuid)',
    'delete_purchase_return(uuid, uuid)',
    'delete_stock_adjustment(uuid, uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %I.%s FROM PUBLIC', v_schema, v_fn);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %I.%s FROM anon', v_schema, v_fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %I.%s FROM authenticated', v_schema, v_fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I.%s TO service_role', v_schema, v_fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I.%s TO postgres', v_schema, v_fn);
    END IF;
  END LOOP;
END $$;

-- Record schema migration metadata
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'tenant_schema_migrations') THEN
    INSERT INTO tenant_schema_migrations (version, description)
    VALUES ('00013', 'Atomic PostgreSQL posting functions, explicit row locks, client_request_id idempotency, and schema backstop constraints')
    ON CONFLICT (version) DO UPDATE SET description = EXCLUDED.description;
  END IF;
END $$;


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00014_block_invoice_delete_with_links.sql
-- -----------------------------------------------------------------------------
-- =============================================================================
-- Migration 00014: Block Invoice Delete When Allocations or Returns Exist
-- Replaces delete_sales_invoice(uuid, uuid) and delete_purchase_invoice(uuid, uuid)
-- in every tenant schema so invoices linked to voucher_allocations or returns
-- cannot be deleted until the linked receipts/payments/returns are deleted first.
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

    EXECUTE format($f$
      CREATE OR REPLACE FUNCTION %I.delete_sales_invoice(
        p_id UUID,
        p_actor_user_id UUID DEFAULT NULL
      ) RETURNS JSONB
      LANGUAGE plpgsql
      SET search_path = %I, pg_temp
      AS $b$
      DECLARE
        v_inv RECORD;
        v_is_quot BOOLEAN;
        v_item RECORD;
        v_pids UUID[] := ARRAY[]::UUID[];
        v_wids UUID[] := ARRAY[]::UUID[];
        v_idx INT;
      BEGIN
        SELECT * INTO v_inv FROM sales_invoices WHERE id = p_id FOR UPDATE;
        IF NOT FOUND THEN
          RETURN jsonb_build_object('success', true, 'id', p_id);
        END IF;
        PERFORM _erp_assert_open_period(v_inv.organization_id, v_inv.date);

        IF EXISTS (
          SELECT 1
            FROM voucher_allocations va
           WHERE va.invoice_id = p_id
             AND va.voucher_type IN ('cash_receipt', 'receipt')
        ) OR EXISTS (
          SELECT 1
            FROM sales_returns sr
           WHERE sr.original_invoice_id = p_id
             AND COALESCE(sr.status, 'completed') <> 'cancelled'
        ) THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVOICE_HAS_LINKED_DOCS';
        END IF;

        v_is_quot := position('[TYPE:quotation]' IN COALESCE(v_inv.notes, '')) > 0;

        IF NOT v_is_quot THEN
          FOR v_item IN SELECT product_id, warehouse_id, quantity FROM sales_invoice_items WHERE sales_invoice_id = p_id ORDER BY product_id, warehouse_id LOOP
            IF v_item.product_id IS NOT NULL AND v_item.warehouse_id IS NOT NULL THEN
              PERFORM quantity FROM product_warehouse_stock WHERE product_id = v_item.product_id AND warehouse_id = v_item.warehouse_id FOR UPDATE;
              UPDATE product_warehouse_stock SET quantity = quantity + COALESCE(v_item.quantity, 0)
               WHERE product_id = v_item.product_id AND warehouse_id = v_item.warehouse_id;
              v_pids := array_append(v_pids, v_item.product_id);
              v_wids := array_append(v_wids, v_item.warehouse_id);
            END IF;
          END LOOP;
        END IF;

        DELETE FROM voucher_allocations WHERE invoice_id = p_id;
        DELETE FROM sales_invoice_items WHERE sales_invoice_id = p_id;
        DELETE FROM stock_movements WHERE reference_id = p_id;
        DELETE FROM journal_entries WHERE reference_id = p_id;
        DELETE FROM sales_invoices WHERE id = p_id;

        IF NOT v_is_quot THEN
          FOR v_idx IN 1..COALESCE(array_length(v_pids, 1), 0) LOOP
            PERFORM _erp_recalc_kardex(v_pids[v_idx], v_wids[v_idx]);
          END LOOP;
          PERFORM _erp_sync_balances(v_inv.organization_id);
        END IF;

        PERFORM _erp_write_audit_log(
          v_inv.organization_id, p_actor_user_id, NULL, 'delete', 'sales_invoice', p_id::text,
          'حذف فاتورة مبيعات / عرض سعر (' || v_inv.invoice_number || ')', to_jsonb(v_inv), NULL
        );
        RETURN jsonb_build_object('success', true, 'id', p_id);
      END;
      $b$;
    $f$, v_schema, v_schema);

    EXECUTE format($f$
      CREATE OR REPLACE FUNCTION %I.delete_purchase_invoice(
        p_id UUID,
        p_actor_user_id UUID DEFAULT NULL
      ) RETURNS JSONB
      LANGUAGE plpgsql
      SET search_path = %I, pg_temp
      AS $b$
      DECLARE
        v_pinv RECORD;
        v_is_po BOOLEAN;
        v_item RECORD;
        v_pids UUID[] := ARRAY[]::UUID[];
        v_wids UUID[] := ARRAY[]::UUID[];
        v_idx INT;
      BEGIN
        SELECT * INTO v_pinv FROM purchase_invoices WHERE id = p_id FOR UPDATE;
        IF NOT FOUND THEN RETURN jsonb_build_object('success', true, 'id', p_id); END IF;
        PERFORM _erp_assert_open_period(v_pinv.organization_id, v_pinv.date);

        IF EXISTS (
          SELECT 1
            FROM voucher_allocations va
           WHERE va.invoice_id = p_id
             AND va.voucher_type IN ('cash_payment', 'payment')
        ) OR EXISTS (
          SELECT 1
            FROM purchase_returns pr
           WHERE pr.original_invoice_id = p_id
             AND COALESCE(pr.status, 'completed') <> 'cancelled'
        ) THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVOICE_HAS_LINKED_DOCS';
        END IF;

        v_is_po := position('[TYPE:purchase_order]' IN COALESCE(v_pinv.notes, '')) > 0;

        IF NOT v_is_po THEN
          FOR v_item IN SELECT product_id, warehouse_id, quantity FROM purchase_invoice_items WHERE purchase_invoice_id = p_id ORDER BY product_id, warehouse_id LOOP
            IF v_item.product_id IS NOT NULL AND v_item.warehouse_id IS NOT NULL THEN
              PERFORM quantity FROM product_warehouse_stock WHERE product_id = v_item.product_id AND warehouse_id = v_item.warehouse_id FOR UPDATE;
              UPDATE product_warehouse_stock SET quantity = quantity - COALESCE(v_item.quantity, 0)
               WHERE product_id = v_item.product_id AND warehouse_id = v_item.warehouse_id;
              v_pids := array_append(v_pids, v_item.product_id);
              v_wids := array_append(v_wids, v_item.warehouse_id);
            END IF;
          END LOOP;
        END IF;

        DELETE FROM voucher_allocations WHERE invoice_id = p_id;
        DELETE FROM purchase_invoice_items WHERE purchase_invoice_id = p_id;
        DELETE FROM stock_movements WHERE reference_id = p_id;
        DELETE FROM journal_entries WHERE reference_id = p_id;
        DELETE FROM purchase_invoices WHERE id = p_id;

        IF NOT v_is_po THEN
          FOR v_idx IN 1..COALESCE(array_length(v_pids, 1), 0) LOOP
            PERFORM _erp_recalc_kardex(v_pids[v_idx], v_wids[v_idx]);
          END LOOP;
        END IF;

        PERFORM _erp_sync_balances(v_pinv.organization_id);
        PERFORM _erp_write_audit_log(
          v_pinv.organization_id, p_actor_user_id, NULL, 'delete', 'purchase_invoice', p_id::text,
          'حذف فاتورة مشتريات / أمر شراء (' || v_pinv.invoice_number || ')', to_jsonb(v_pinv), NULL
        );
        RETURN jsonb_build_object('success', true, 'id', p_id);
      END;
      $b$;
    $f$, v_schema, v_schema);

    EXECUTE format('REVOKE ALL ON FUNCTION %I.delete_sales_invoice(uuid, uuid) FROM PUBLIC', v_schema);
    EXECUTE format('REVOKE ALL ON FUNCTION %I.delete_purchase_invoice(uuid, uuid) FROM PUBLIC', v_schema);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %I.delete_sales_invoice(uuid, uuid) FROM anon', v_schema);
      EXECUTE format('REVOKE ALL ON FUNCTION %I.delete_purchase_invoice(uuid, uuid) FROM anon', v_schema);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %I.delete_sales_invoice(uuid, uuid) FROM authenticated', v_schema);
      EXECUTE format('REVOKE ALL ON FUNCTION %I.delete_purchase_invoice(uuid, uuid) FROM authenticated', v_schema);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I.delete_sales_invoice(uuid, uuid) TO service_role', v_schema);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I.delete_purchase_invoice(uuid, uuid) TO service_role', v_schema);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I.delete_sales_invoice(uuid, uuid) TO postgres', v_schema);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %I.delete_purchase_invoice(uuid, uuid) TO postgres', v_schema);
    END IF;
  END LOOP;
END $$;

-- =============================================================================
-- Step 3 (Audit Fix): Persisted Monotonic Document Numbering (Never Reuse Deleted)
-- =============================================================================
DO $$
DECLARE
  v_schema TEXT;
  v_schemas TEXT[];
  v_fn TEXT;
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

    -- Seed any missing sequence counters from existing documents (never decreases existing counters)
    EXECUTE format($s$
      WITH existing_seq AS (
        SELECT organization_id, 'INV'::varchar AS prefix, (regexp_match(invoice_number, '^INV-(\d{4})-(\d+)$'))[1]::int AS yr, MAX((regexp_match(invoice_number, '^INV-(\d{4})-(\d+)$'))[2]::int) AS max_num
        FROM %I.sales_invoices WHERE invoice_number ~ '^INV-\d{4}-\d+$' GROUP BY organization_id, 3
        UNION ALL
        SELECT organization_id, 'POS'::varchar, (regexp_match(invoice_number, '^POS-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(invoice_number, '^POS-(\d{4})-(\d+)$'))[2]::int)
        FROM %I.sales_invoices WHERE invoice_number ~ '^POS-\d{4}-\d+$' GROUP BY organization_id, 3
        UNION ALL
        SELECT organization_id, 'QUOT'::varchar, (regexp_match(invoice_number, '^QUOT-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(invoice_number, '^QUOT-(\d{4})-(\d+)$'))[2]::int)
        FROM %I.sales_invoices WHERE invoice_number ~ '^QUOT-\d{4}-\d+$' GROUP BY organization_id, 3
        UNION ALL
        SELECT organization_id, 'PINV'::varchar, (regexp_match(invoice_number, '^PINV-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(invoice_number, '^PINV-(\d{4})-(\d+)$'))[2]::int)
        FROM %I.purchase_invoices WHERE invoice_number ~ '^PINV-\d{4}-\d+$' GROUP BY organization_id, 3
        UNION ALL
        SELECT organization_id, 'PO'::varchar, (regexp_match(invoice_number, '^PO-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(invoice_number, '^PO-(\d{4})-(\d+)$'))[2]::int)
        FROM %I.purchase_invoices WHERE invoice_number ~ '^PO-\d{4}-\d+$' GROUP BY organization_id, 3
        UNION ALL
        SELECT organization_id, 'SRET'::varchar, (regexp_match(return_number, '^SRET-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(return_number, '^SRET-(\d{4})-(\d+)$'))[2]::int)
        FROM %I.sales_returns WHERE return_number ~ '^SRET-\d{4}-\d+$' GROUP BY organization_id, 3
        UNION ALL
        SELECT organization_id, 'PRET'::varchar, (regexp_match(return_number, '^PRET-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(return_number, '^PRET-(\d{4})-(\d+)$'))[2]::int)
        FROM %I.purchase_returns WHERE return_number ~ '^PRET-(\d{4})-(\d+)$' GROUP BY organization_id, 3
        UNION ALL
        SELECT organization_id, 'RCP'::varchar, (regexp_match(receipt_number, '^RCP-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(receipt_number, '^RCP-(\d{4})-(\d+)$'))[2]::int)
        FROM %I.cash_receipts WHERE receipt_number ~ '^RCP-\d{4}-\d+$' GROUP BY organization_id, 3
        UNION ALL
        SELECT organization_id, 'PAY'::varchar, (regexp_match(payment_number, '^PAY-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(payment_number, '^PAY-(\d{4})-(\d+)$'))[2]::int)
        FROM %I.cash_payments WHERE payment_number ~ '^PAY-\d{4}-\d+$' GROUP BY organization_id, 3
        UNION ALL
        SELECT organization_id, 'ADJ'::varchar, (regexp_match(adjustment_number, '^ADJ-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(adjustment_number, '^ADJ-(\d{4})-(\d+)$'))[2]::int)
        FROM %I.stock_adjustments WHERE adjustment_number ~ '^ADJ-\d{4}-\d+$' GROUP BY organization_id, 3
        UNION ALL
        SELECT organization_id, 'JE'::varchar, (regexp_match(entry_number, '^JE-(\d{4})-(\d+)$'))[1]::int, MAX((regexp_match(entry_number, '^JE-(\d{4})-(\d+)$'))[2]::int)
        FROM %I.journal_entries WHERE entry_number ~ '^JE-\d{4}-\d+$' GROUP BY organization_id, 3
      )
      INSERT INTO %I.document_sequences (organization_id, prefix, fiscal_year, last_number, updated_at)
      SELECT organization_id, prefix, yr, max_num, NOW()
      FROM existing_seq
      WHERE yr IS NOT NULL AND max_num IS NOT NULL
      ON CONFLICT (organization_id, prefix, fiscal_year)
      DO UPDATE SET last_number = GREATEST(document_sequences.last_number, EXCLUDED.last_number), updated_at = NOW();
    $s$, v_schema, v_schema, v_schema, v_schema, v_schema, v_schema, v_schema, v_schema, v_schema, v_schema, v_schema, v_schema);

    -- Updated _erp_next_doc_number supporting all document prefixes
    EXECUTE format($f$
      CREATE OR REPLACE FUNCTION %I._erp_next_doc_number(
        p_org_id UUID,
        p_prefix VARCHAR,
        p_year INT DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::INT
      ) RETURNS VARCHAR
      LANGUAGE plpgsql
      SET search_path = %I, pg_temp
      AS $b$
      DECLARE
        v_existing_max INT := 0;
        v_cur_seq INT := 0;
        v_next INT;
        v_candidate VARCHAR;
        v_pattern TEXT := '^' || p_prefix || '-' || p_year::TEXT || '-(\d+)$';
        v_exists BOOLEAN;
      BEGIN
        INSERT INTO document_sequences (organization_id, prefix, fiscal_year, last_number, updated_at)
        VALUES (p_org_id, p_prefix, p_year, 0, NOW())
        ON CONFLICT (organization_id, prefix, fiscal_year) DO NOTHING;

        SELECT last_number INTO v_cur_seq
          FROM document_sequences
         WHERE organization_id = p_org_id AND prefix = p_prefix AND fiscal_year = p_year
         FOR UPDATE;

        IF p_prefix IN ('INV', 'POS', 'QUOT') THEN
          SELECT COALESCE(MAX((regexp_match(invoice_number, v_pattern))[1]::INT), 0) INTO v_existing_max
            FROM sales_invoices WHERE organization_id = p_org_id AND invoice_number ~ v_pattern;
        ELSIF p_prefix IN ('PINV', 'PO') THEN
          SELECT COALESCE(MAX((regexp_match(invoice_number, v_pattern))[1]::INT), 0) INTO v_existing_max
            FROM purchase_invoices WHERE organization_id = p_org_id AND invoice_number ~ v_pattern;
        ELSIF p_prefix = 'SRET' THEN
          SELECT COALESCE(MAX((regexp_match(return_number, v_pattern))[1]::INT), 0) INTO v_existing_max
            FROM sales_returns WHERE organization_id = p_org_id AND return_number ~ v_pattern;
        ELSIF p_prefix = 'PRET' THEN
          SELECT COALESCE(MAX((regexp_match(return_number, v_pattern))[1]::INT), 0) INTO v_existing_max
            FROM purchase_returns WHERE organization_id = p_org_id AND return_number ~ v_pattern;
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
        ELSIF p_prefix = 'CHK' THEN
          SELECT COALESCE(MAX((regexp_match(check_number, v_pattern))[1]::INT), 0) INTO v_existing_max
            FROM check_records WHERE organization_id = p_org_id AND check_number ~ v_pattern;
        ELSIF p_prefix = 'MOV' THEN
          SELECT COALESCE(MAX((regexp_match(reference_number, v_pattern))[1]::INT), 0) INTO v_existing_max
            FROM stock_movements WHERE organization_id = p_org_id AND reference_number ~ v_pattern;
        END IF;

        v_next := GREATEST(COALESCE(v_cur_seq, 0), COALESCE(v_existing_max, 0)) + 1;

        LOOP
          v_candidate := p_prefix || '-' || p_year::TEXT || '-' || LPAD(v_next::TEXT, 4, '0');
          v_exists := FALSE;
          IF p_prefix IN ('INV', 'POS', 'QUOT') THEN
            SELECT EXISTS(SELECT 1 FROM sales_invoices WHERE organization_id = p_org_id AND invoice_number = v_candidate) INTO v_exists;
          ELSIF p_prefix IN ('PINV', 'PO') THEN
            SELECT EXISTS(SELECT 1 FROM purchase_invoices WHERE organization_id = p_org_id AND invoice_number = v_candidate) INTO v_exists;
          ELSIF p_prefix = 'SRET' THEN
            SELECT EXISTS(SELECT 1 FROM sales_returns WHERE organization_id = p_org_id AND return_number = v_candidate) INTO v_exists;
          ELSIF p_prefix = 'PRET' THEN
            SELECT EXISTS(SELECT 1 FROM purchase_returns WHERE organization_id = p_org_id AND return_number = v_candidate) INTO v_exists;
          ELSIF p_prefix = 'RCP' THEN
            SELECT EXISTS(SELECT 1 FROM cash_receipts WHERE organization_id = p_org_id AND receipt_number = v_candidate) INTO v_exists;
          ELSIF p_prefix = 'PAY' THEN
            SELECT EXISTS(SELECT 1 FROM cash_payments WHERE organization_id = p_org_id AND payment_number = v_candidate) INTO v_exists;
          ELSIF p_prefix = 'JE' THEN
            SELECT EXISTS(SELECT 1 FROM journal_entries WHERE organization_id = p_org_id AND entry_number = v_candidate) INTO v_exists;
          ELSIF p_prefix = 'ADJ' THEN
            SELECT EXISTS(SELECT 1 FROM stock_adjustments WHERE organization_id = p_org_id AND adjustment_number = v_candidate) INTO v_exists;
          ELSIF p_prefix = 'CHK' THEN
            SELECT EXISTS(SELECT 1 FROM check_records WHERE organization_id = p_org_id AND check_number = v_candidate) INTO v_exists;
          ELSIF p_prefix = 'MOV' THEN
            SELECT EXISTS(SELECT 1 FROM stock_movements WHERE organization_id = p_org_id AND reference_number = v_candidate) INTO v_exists;
          END IF;
          EXIT WHEN NOT v_exists;
          v_next := v_next + 1;
        END LOOP;

        UPDATE document_sequences
           SET last_number = v_next, updated_at = NOW()
         WHERE organization_id = p_org_id AND prefix = p_prefix AND fiscal_year = p_year;

        RETURN v_candidate;
      END;
      $b$;
    $f$, v_schema, v_schema);

    -- _erp_resolve_doc_number: refuses to reuse already-issued/deleted PREFIX-YYYY-NNNN values
    EXECUTE format($f$
      CREATE OR REPLACE FUNCTION %I._erp_resolve_doc_number(
        p_org_id UUID,
        p_prefix VARCHAR,
        p_year INT,
        p_requested TEXT
      ) RETURNS VARCHAR
      LANGUAGE plpgsql
      SET search_path = %I, pg_temp
      AS $b$
      DECLARE
        v_req TEXT := BTRIM(COALESCE(p_requested, ''));
        v_seq_match TEXT[];
        v_req_yr INT;
        v_req_seq INT;
        v_cur_seq INT := 0;
        v_exists BOOLEAN := FALSE;
      BEGIN
        IF v_req = '' OR v_req ~ ('^' || p_prefix || '-\d{6}$') THEN
          RETURN _erp_next_doc_number(p_org_id, p_prefix, p_year);
        END IF;

        v_seq_match := regexp_match(v_req, '^' || p_prefix || '-(\d{4})-(\d+)$');
        IF v_seq_match IS NULL THEN
          -- Preserve explicit custom non-sequential identifiers (e.g., INV-TARGET-777, JE-AUD-1)
          RETURN v_req;
        END IF;

        v_req_yr := v_seq_match[1]::INT;
        v_req_seq := v_seq_match[2]::INT;

        INSERT INTO document_sequences (organization_id, prefix, fiscal_year, last_number, updated_at)
        VALUES (p_org_id, p_prefix, v_req_yr, 0, NOW())
        ON CONFLICT (organization_id, prefix, fiscal_year) DO NOTHING;

        SELECT last_number INTO v_cur_seq
          FROM document_sequences
         WHERE organization_id = p_org_id AND prefix = p_prefix AND fiscal_year = v_req_yr
         FOR UPDATE;

        IF v_req_seq <= COALESCE(v_cur_seq, 0) THEN
          -- Number (or a higher sequence) was already issued previously (even if deleted): allocate next monotonic number
          RETURN _erp_next_doc_number(p_org_id, p_prefix, v_req_yr);
        END IF;

        IF p_prefix IN ('INV', 'POS', 'QUOT') THEN
          SELECT EXISTS(SELECT 1 FROM sales_invoices WHERE organization_id = p_org_id AND invoice_number = v_req) INTO v_exists;
        ELSIF p_prefix IN ('PINV', 'PO') THEN
          SELECT EXISTS(SELECT 1 FROM purchase_invoices WHERE organization_id = p_org_id AND invoice_number = v_req) INTO v_exists;
        ELSIF p_prefix = 'SRET' THEN
          SELECT EXISTS(SELECT 1 FROM sales_returns WHERE organization_id = p_org_id AND return_number = v_req) INTO v_exists;
        ELSIF p_prefix = 'PRET' THEN
          SELECT EXISTS(SELECT 1 FROM purchase_returns WHERE organization_id = p_org_id AND return_number = v_req) INTO v_exists;
        ELSIF p_prefix = 'RCP' THEN
          SELECT EXISTS(SELECT 1 FROM cash_receipts WHERE organization_id = p_org_id AND receipt_number = v_req) INTO v_exists;
        ELSIF p_prefix = 'PAY' THEN
          SELECT EXISTS(SELECT 1 FROM cash_payments WHERE organization_id = p_org_id AND payment_number = v_req) INTO v_exists;
        ELSIF p_prefix = 'JE' THEN
          SELECT EXISTS(SELECT 1 FROM journal_entries WHERE organization_id = p_org_id AND entry_number = v_req) INTO v_exists;
        ELSIF p_prefix = 'ADJ' THEN
          SELECT EXISTS(SELECT 1 FROM stock_adjustments WHERE organization_id = p_org_id AND adjustment_number = v_req) INTO v_exists;
        ELSIF p_prefix = 'CHK' THEN
          SELECT EXISTS(SELECT 1 FROM check_records WHERE organization_id = p_org_id AND check_number = v_req) INTO v_exists;
        ELSIF p_prefix = 'MOV' THEN
          SELECT EXISTS(SELECT 1 FROM stock_movements WHERE organization_id = p_org_id AND reference_number = v_req) INTO v_exists;
        END IF;

        IF v_exists THEN
          RETURN _erp_next_doc_number(p_org_id, p_prefix, v_req_yr);
        END IF;

        UPDATE document_sequences
           SET last_number = GREATEST(last_number, v_req_seq), updated_at = NOW()
         WHERE organization_id = p_org_id AND prefix = p_prefix AND fiscal_year = v_req_yr;

        RETURN v_req;
      END;
      $b$;
    $f$, v_schema, v_schema);

    -- Align next_document_number / resolve_document_number with _erp_next_doc_number / _erp_resolve_doc_number
    EXECUTE format($f$
      CREATE OR REPLACE FUNCTION %I.next_document_number(
        p_org_id UUID,
        p_prefix VARCHAR,
        p_year INT DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::INT
      ) RETURNS VARCHAR
      LANGUAGE plpgsql
      SET search_path = %I, pg_temp
      AS $b$
      BEGIN
        RETURN _erp_next_doc_number(p_org_id, p_prefix, p_year);
      END;
      $b$;
    $f$, v_schema, v_schema);

    EXECUTE format($f$
      CREATE OR REPLACE FUNCTION %I.resolve_document_number(
        p_org_id UUID,
        p_prefix VARCHAR,
        p_year INT,
        p_requested TEXT DEFAULT ''
      ) RETURNS VARCHAR
      LANGUAGE plpgsql
      SET search_path = %I, pg_temp
      AS $b$
      BEGIN
        RETURN _erp_resolve_doc_number(p_org_id, p_prefix, p_year, p_requested);
      END;
      $b$;
    $f$, v_schema, v_schema);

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
      v_je_lines JSONB := '[]'::jsonb;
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
      -- Idempotency check by client_request_id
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

      -- 1. Enforce open shift for POS sales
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

      -- Resolve customer strictly (never pull arbitrary unrelated customer)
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

      -- Sales rep FK guard (optional)
      IF v_rep_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id = v_rep_id) THEN
        v_rep_id := NULL;
      END IF;

      -- Resolve treasuries and payment splits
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
            v_splits := jsonb_build_object('method', 'credit', 'amount', v_grand_total)::jsonb;
            v_splits := jsonb_build_array(v_splits);
          END IF;
        END IF;
      END IF;

      -- Sum initial_paid_amount strictly from cash/card splits
      SELECT COALESCE(SUM(ROUND((x->>'amount')::numeric, 2)), 0) INTO v_initial_paid
        FROM jsonb_array_elements(v_splits) x
       WHERE x->>'method' IN ('cash', 'card');
      IF v_inv_type = 'quotation' THEN
        v_initial_paid := 0;
      ELSE
        v_initial_paid := LEAST(v_grand_total, GREATEST(0, v_initial_paid));
      END IF;

      -- Canonical LOCK ORDER:
      -- 1) Sequence
      v_prefix := CASE WHEN v_inv_type = 'quotation' THEN 'QUOT' WHEN v_is_pos THEN 'POS' ELSE 'INV' END;
      IF v_is_update THEN
        IF v_inv_num = '' THEN v_inv_num := v_existing.invoice_number; END IF;
      ELSE
        v_inv_num := _erp_resolve_doc_number(v_org_id, v_prefix, v_fiscal_year, v_inv_num);
      END IF;

      -- 2) Treasury accounts (sorted by id)
      IF array_length(v_tr_ids, 1) > 0 THEN
        PERFORM id FROM treasury_accounts WHERE id = ANY(v_tr_ids) ORDER BY id FOR UPDATE;
      END IF;

      -- 3) Existing invoice row (if update)
      IF v_is_update THEN
        SELECT * INTO v_existing FROM sales_invoices WHERE id = v_inv_id FOR UPDATE;
        v_existing_json := to_jsonb(v_existing);
      END IF;

      -- 4) Lock products & product_warehouse_stock in deterministic (product_id, warehouse_id) order & validate stock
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

      -- Build clean notes + tags (matching legacy format for display compatibility)
      v_raw_notes := regexp_replace(v_raw_notes, '\[TYPE:[^\]]*\]', '', 'g');
      v_raw_notes := regexp_replace(v_raw_notes, '\[DISC:[^\]]*\]', '', 'g');
      v_raw_notes := regexp_replace(v_raw_notes, '\[SHIFT:[^\]]*\]', '', 'g');
      v_raw_notes := regexp_replace(v_raw_notes, '\[POSPAY:\{.*?\}(?:\]\[|\]\s|\s*\]|$)', ' ', 'g');
      v_raw_notes := BTRIM(v_raw_notes);

      v_pay_meta := jsonb_build_object('paymentMethod', v_pay_method, 'paymentSplits', v_splits);
      IF v_tr_ids[1] IS NOT NULL THEN
        v_pay_meta := v_pay_meta || jsonb_build_object('treasuryAccountId', v_tr_ids[1]);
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
          customer_tax_number, sales_rep_id, sales_rep_name, warehouse_id, pos_shift_id, status,
          subtotal, discount_total, tax_total, grand_total, paid_amount, returned_amount, initial_paid_amount, due_amount,
          notes, created_by, client_request_id
        ) VALUES (
          COALESCE(v_inv_id, gen_random_uuid()), v_org_id, v_branch_id, v_inv_num, v_date, v_due_date, v_cust_id, v_cust_name,
          NULLIF(v_cust_tax, ''), v_rep_id, v_rep_name, v_wh_id,
          CASE WHEN v_is_pos AND v_inv_type <> 'quotation' THEN v_pos_shift_id ELSE NULL END,
          v_final_status, v_subtotal, v_disc_total, v_tax_total, v_grand_total,
          v_paid_amt, 0, v_initial_paid, v_due_amt, v_tagged_notes, v_actor_name, v_req_id
        ) RETURNING * INTO v_inv_rec;
      ELSE
        -- Update: revert previous stock & clean old items/movements/JE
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
          warehouse_id = v_wh_id, subtotal = v_subtotal, discount_total = v_disc_total,
          tax_total = v_tax_total, grand_total = v_grand_total, notes = v_tagged_notes
         WHERE id = v_existing.id
         RETURNING * INTO v_inv_rec;
      END IF;

      -- Insert items, stock movements, update stock & accumulate COGS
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

      -- Auto-post journal entry (non-quotation only)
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
          'status', v_inv_rec.status, 'paymentMethod', v_pay_method, 'paymentSplits', v_splits,
          'items', v_item_rows, 'subtotal', v_inv_rec.subtotal, 'discountTotal', v_inv_rec.discount_total,
          'taxTotal', v_inv_rec.tax_total, 'grandTotal', v_inv_rec.grand_total,
          'paidAmount', v_inv_rec.paid_amount, 'returnedAmount', COALESCE(v_inv_rec.returned_amount, 0),
          'dueAmount', v_inv_rec.due_amount, 'notes', v_raw_notes, 'createdAt', v_inv_rec.created_at
        )
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_purchase_invoice(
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
      v_supp_id UUID := NULLIF(p_payload->>'supplierId', '')::uuid;
      v_p_type VARCHAR(50);
      v_existing RECORD;
      v_is_update BOOLEAN := FALSE;
      v_existing_was_po BOOLEAN := FALSE;
      v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
      v_due_date DATE := COALESCE(NULLIF(p_payload->>'dueDate', '')::date, v_date);
      v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
      v_prefix VARCHAR(20);
      v_inv_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'invoiceNumber', ''));
      v_supp_name VARCHAR(255);
      v_supp_tax VARCHAR(100);
      v_subtotal NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'subtotal')::numeric, 0), 2);
      v_disc_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'discountTotal')::numeric, 0), 2);
      v_tax_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'taxTotal')::numeric, 0), 2);
      v_grand_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'grandTotal')::numeric, 0), 2);
      v_req_paid NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'paidAmount')::numeric, 0), 2);
      v_req_status VARCHAR(30) := COALESCE(NULLIF(p_payload->>'status', ''), 'unpaid');
      v_initial_paid NUMERIC(18,2) := 0;
      v_paid_amt NUMERIC(18,2) := 0;
      v_due_amt NUMERIC(18,2) := 0;
      v_final_status VARCHAR(30) := 'unpaid';
      v_raw_notes TEXT := COALESCE(p_payload->>'notes', '');
      v_tagged_notes TEXT;
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
      v_pinv_rec RECORD;
      v_prev_item RECORD;
      v_pair RECORD;
      v_it JSONB;
      v_it_id UUID;
      v_it_prod_id UUID;
      v_it_wh_id UUID;
      v_it_qty NUMERIC;
      v_it_cost NUMERIC(18,2);
      v_it_disc_amt NUMERIC(18,2);
      v_it_tax_rate NUMERIC(5,2);
      v_it_tax_amt NUMERIC(18,2);
      v_it_total NUMERIC(18,2);
      v_prod_name VARCHAR(255);
      v_item_rows JSONB := '[]'::jsonb;
      v_inv_acc RECORD;
      v_vat_acc RECORD;
      v_ap_acc RECORD;
      v_net_amount NUMERIC(18,2);
      v_je_id UUID;
      v_je_num VARCHAR(100);
      v_existing_json JSONB := NULL;
      v_recomputed JSONB;
    BEGIN
      IF v_req_id IS NOT NULL AND v_inv_id IS NULL THEN
        SELECT * INTO v_existing FROM purchase_invoices WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          RETURN jsonb_build_object(
            'success', true, 'idempotent', true,
            'data', jsonb_build_object(
              'id', v_existing.id, 'organizationId', v_existing.organization_id, 'invoiceNumber', v_existing.invoice_number,
              'status', v_existing.status, 'grandTotal', v_existing.grand_total,
              'paidAmount', v_existing.paid_amount, 'returnedAmount', COALESCE(v_existing.returned_amount, 0),
              'dueAmount', v_existing.due_amount
            )
          );
        END IF;
      END IF;

      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_wh_id IS NULL THEN SELECT id INTO v_wh_id FROM warehouses WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;

      IF v_inv_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM purchase_invoices WHERE id = v_inv_id;
        IF FOUND THEN
          v_is_update := TRUE;
          IF position('[TYPE:purchase_order]' IN COALESCE(v_existing.notes, '')) > 0 THEN
            v_existing_was_po := TRUE;
          END IF;
        END IF;
      END IF;

      v_p_type := COALESCE(
        NULLIF(p_payload->>'invoiceType', ''),
        CASE WHEN v_existing_was_po THEN 'purchase_order' ELSE 'purchase_invoice' END
      );

      IF v_p_type <> 'purchase_order' THEN
        PERFORM _erp_assert_open_period(v_org_id, v_date);
      END IF;

      IF v_supp_id IS NULL THEN
        SELECT id INTO v_supp_id FROM suppliers WHERE organization_id = v_org_id LIMIT 1;
      END IF;
      SELECT name_ar, COALESCE(tax_number, '') INTO v_supp_name, v_supp_tax FROM suppliers WHERE id = v_supp_id;
      v_supp_name := COALESCE(NULLIF(p_payload->>'supplierName', ''), v_supp_name, 'مورد');
      v_supp_tax := COALESCE(NULLIF(p_payload->>'supplierTaxNumber', ''), v_supp_tax, '');

      -- Lock order: Sequence -> existing invoice -> products/stock ordered by (product_id, warehouse_id)
      v_prefix := CASE WHEN v_p_type = 'purchase_order' THEN 'PO' ELSE 'PINV' END;
      IF v_is_update THEN
        IF v_inv_num = '' THEN v_inv_num := v_existing.invoice_number; END IF;
      ELSE
        v_inv_num := _erp_resolve_doc_number(v_org_id, v_prefix, v_fiscal_year, v_inv_num);
      END IF;

      IF v_is_update THEN
        SELECT * INTO v_existing FROM purchase_invoices WHERE id = v_inv_id FOR UPDATE;
        v_existing_json := to_jsonb(v_existing);
      END IF;

      IF v_p_type <> 'purchase_order' AND jsonb_typeof(p_payload->'items') = 'array' THEN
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
      END IF;

      v_raw_notes := BTRIM(regexp_replace(regexp_replace(v_raw_notes, '\[TYPE:[^\]]*\]', '', 'g'), '\[DISC:[^\]]*\]', '', 'g'));
      v_tagged_notes := '[TYPE:' || v_p_type || '][DISC:' || COALESCE(NULLIF(p_payload->>'discountType', ''), 'percentage') || ':' || COALESCE((p_payload->>'discountValue')::numeric, 0)::text || ']';
      IF v_raw_notes <> '' THEN v_tagged_notes := v_tagged_notes || ' ' || v_raw_notes; END IF;

      IF NOT v_is_update THEN
        IF v_p_type = 'purchase_order' THEN
          v_initial_paid := 0;
          v_paid_amt := 0;
          v_due_amt := v_grand_total;
          v_final_status := COALESCE(NULLIF(v_req_status, ''), 'draft');
        ELSE
          v_initial_paid := LEAST(v_grand_total, GREATEST(0, CASE WHEN v_req_status = 'paid' AND v_req_paid <= 0 THEN v_grand_total ELSE v_req_paid END));
          v_paid_amt := v_initial_paid;
          v_due_amt := GREATEST(0, ROUND((v_grand_total - v_paid_amt)::numeric, 2));
          v_final_status := CASE
            WHEN v_due_amt <= 0.01 AND v_grand_total > 0 THEN 'paid'
            WHEN v_paid_amt > 0.01 THEN 'partially_paid'
            WHEN v_req_status = 'draft' THEN 'draft'
            ELSE 'unpaid'
          END;
        END IF;

        INSERT INTO purchase_invoices (
          id, organization_id, branch_id, invoice_number, supplier_invoice_ref, date, due_date,
          supplier_id, supplier_name, supplier_tax_number, warehouse_id, status,
          subtotal, discount_total, tax_total, grand_total, paid_amount, returned_amount, initial_paid_amount, due_amount,
          notes, created_by, client_request_id
        ) VALUES (
          COALESCE(v_inv_id, gen_random_uuid()), v_org_id, v_branch_id, v_inv_num,
          NULLIF(p_payload->>'supplierInvoiceRef', ''), v_date, v_due_date,
          v_supp_id, v_supp_name, NULLIF(v_supp_tax, ''), v_wh_id, v_final_status,
          v_subtotal, v_disc_total, v_tax_total, v_grand_total, v_paid_amt, 0, v_initial_paid, v_due_amt,
          v_tagged_notes, v_actor_name, v_req_id
        ) RETURNING * INTO v_pinv_rec;
      ELSE
        IF NOT v_existing_was_po AND v_p_type <> 'purchase_order' THEN
          FOR v_prev_item IN SELECT product_id, warehouse_id, quantity FROM purchase_invoice_items WHERE purchase_invoice_id = v_existing.id LOOP
            IF v_prev_item.product_id IS NOT NULL AND v_prev_item.warehouse_id IS NOT NULL THEN
              UPDATE product_warehouse_stock
                 SET quantity = quantity - COALESCE(v_prev_item.quantity, 0)
               WHERE product_id = v_prev_item.product_id AND warehouse_id = v_prev_item.warehouse_id;
            END IF;
          END LOOP;
        END IF;
        DELETE FROM purchase_invoice_items WHERE purchase_invoice_id = v_existing.id;
        DELETE FROM stock_movements WHERE reference_id = v_existing.id;
        DELETE FROM journal_entries WHERE reference_id = v_existing.id;

        UPDATE purchase_invoices SET
          supplier_invoice_ref = NULLIF(p_payload->>'supplierInvoiceRef', ''),
          date = v_date, due_date = v_due_date, supplier_id = v_supp_id, supplier_name = v_supp_name,
          supplier_tax_number = NULLIF(v_supp_tax, ''), warehouse_id = v_wh_id,
          subtotal = v_subtotal, discount_total = v_disc_total, tax_total = v_tax_total, grand_total = v_grand_total,
          notes = v_tagged_notes
         WHERE id = v_existing.id
         RETURNING * INTO v_pinv_rec;
      END IF;

      IF jsonb_typeof(p_payload->'items') = 'array' THEN
        FOR v_it IN SELECT * FROM jsonb_array_elements(p_payload->'items') LOOP
          v_it_id := COALESCE(NULLIF(v_it->>'id', '')::uuid, gen_random_uuid());
          v_it_prod_id := NULLIF(COALESCE(v_it->>'productId', v_it->>'product_id'), '')::uuid;
          v_it_wh_id := COALESCE(NULLIF(COALESCE(v_it->>'warehouseId', v_it->>'warehouse_id'), '')::uuid, v_wh_id);
          v_it_qty := COALESCE((v_it->>'quantity')::numeric, 1);
          v_it_cost := ROUND(COALESCE((v_it->>'unitCost')::numeric, (v_it->>'unit_cost')::numeric, 0), 2);
          v_it_disc_amt := ROUND(COALESCE((v_it->>'discountAmount')::numeric, (v_it->>'discount_amount')::numeric, 0), 2);
          v_it_tax_rate := ROUND(COALESCE((v_it->>'taxRate')::numeric, (v_it->>'tax_rate')::numeric, 14), 2);
          v_it_tax_amt := ROUND(COALESCE((v_it->>'taxAmount')::numeric, (v_it->>'tax_amount')::numeric, 0), 2);
          v_it_total := ROUND(COALESCE((v_it->>'total')::numeric, 0), 2);
          SELECT name_ar INTO v_prod_name FROM products WHERE id = v_it_prod_id;

          INSERT INTO purchase_invoice_items (
            id, purchase_invoice_id, product_id, product_name, warehouse_id,
            quantity, unit_cost, discount_amount, tax_rate, tax_amount, total
          ) VALUES (
            v_it_id, v_pinv_rec.id, v_it_prod_id,
            COALESCE(NULLIF(v_it->>'productName', ''), v_prod_name, 'صنف'),
            v_it_wh_id, ROUND(v_it_qty)::int, v_it_cost, v_it_disc_amt, v_it_tax_rate, v_it_tax_amt, v_it_total
          );

          IF v_it_prod_id IS NOT NULL AND v_p_type <> 'purchase_order' THEN
            INSERT INTO stock_movements (
              id, organization_id, product_id, warehouse_id, movement_type, reference_id,
              reference_number, date, quantity, unit_cost, total_cost, balance_quantity, notes
            ) VALUES (
              gen_random_uuid(), v_org_id, v_it_prod_id, v_it_wh_id, 'purchase_receipt', v_pinv_rec.id,
              v_pinv_rec.invoice_number, v_pinv_rec.date, ABS(ROUND(v_it_qty)::int), v_it_cost,
              ABS(ROUND((v_it_cost * v_it_qty)::numeric, 2)), 0,
              '[PARTNER:supplier:' || v_supp_id::text || ':' || v_supp_name || '] توريد مشتريات فاتورة ' || v_pinv_rec.invoice_number
            );

            UPDATE product_warehouse_stock
               SET quantity = quantity + ROUND(v_it_qty)::int
             WHERE product_id = v_it_prod_id AND warehouse_id = v_it_wh_id;

            PERFORM _erp_recalc_kardex(v_it_prod_id, v_it_wh_id);
          END IF;

          v_item_rows := v_item_rows || jsonb_build_object(
            'id', v_it_id, 'productId', v_it_prod_id,
            'productName', COALESCE(NULLIF(v_it->>'productName', ''), v_prod_name, 'صنف'),
            'warehouseId', v_it_wh_id, 'quantity', ROUND(v_it_qty)::int,
            'unitCost', v_it_cost, 'taxRate', v_it_tax_rate, 'taxAmount', v_it_tax_amt, 'total', v_it_total
          );
        END LOOP;
      END IF;

      IF v_p_type <> 'purchase_order' THEN
        SELECT id, code, name_ar INTO v_inv_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1103001', '1130', '1103'], 'assets');
        SELECT id, code, name_ar INTO v_vat_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1105002', '1140', '1105'], 'assets');
        SELECT id, code, name_ar INTO v_ap_acc  FROM _erp_resolve_leaf_account(v_org_id, ARRAY['2101001', '2110', '2101'], 'liabilities');
        IF v_inv_acc.id IS NULL OR v_ap_acc.id IS NULL THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COA_ACCOUNTS_MISSING';
        END IF;

        v_net_amount := GREATEST(0, ROUND((v_subtotal - v_disc_total)::numeric, 2));
        v_je_id := gen_random_uuid();
        v_je_num := 'JV-PURCHASE-' || v_pinv_rec.invoice_number;

        INSERT INTO journal_entries (
          id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
          description, total_debit, total_credit, is_balanced, status, created_by
        ) VALUES (
          v_je_id, v_org_id, v_branch_id, v_je_num, v_pinv_rec.date, 'purchase_invoice', v_pinv_rec.id,
          'إثبات توريد ومخزون فاتورة مشتريات ' || v_pinv_rec.invoice_number || ' - ' || v_supp_name,
          ROUND((v_net_amount + v_tax_total)::numeric, 2), v_grand_total,
          true, 'posted', v_actor_name
        );

        INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
        VALUES (
          gen_random_uuid(), v_je_id, v_inv_acc.id, v_inv_acc.code, v_inv_acc.name_ar,
          v_net_amount, 0, 'إضافة بضاعة للمخزن بالصافي فاتورة مشتريات ' || v_pinv_rec.invoice_number
        );

        IF v_tax_total > 0 AND v_vat_acc.id IS NOT NULL THEN
          INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
          VALUES (
            gen_random_uuid(), v_je_id, v_vat_acc.id, v_vat_acc.code, v_vat_acc.name_ar,
            v_tax_total, 0, 'ضريبة مدخلات قابلة للخصم فاتورة مشتريات ' || v_pinv_rec.invoice_number
          );
        END IF;

        INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
        VALUES (
          gen_random_uuid(), v_je_id, v_ap_acc.id, v_ap_acc.code, v_ap_acc.name_ar,
          0, v_grand_total, '[SUB:supp_' || v_supp_id::text || '] استحقاق مورد فاتورة مشتريات ' || v_pinv_rec.invoice_number || ' - ' || v_supp_name
        );

        IF v_is_update THEN
          v_recomputed := _erp_recompute_invoice('purchase', v_pinv_rec.id);
          SELECT * INTO v_pinv_rec FROM purchase_invoices WHERE id = v_pinv_rec.id;
        END IF;

        PERFORM _erp_sync_balances(v_org_id);
      END IF;

      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name,
        CASE WHEN v_is_update THEN 'update' WHEN v_p_type = 'purchase_order' THEN 'create' ELSE 'post' END,
        'purchase_invoice', v_pinv_rec.id::text,
        (CASE WHEN v_p_type = 'purchase_order' THEN 'أمر شراء' ELSE 'فاتورة مشتريات' END) || ' رقم ' || v_pinv_rec.invoice_number || ' — ' || v_supp_name || ' (' || v_pinv_rec.grand_total::text || ')',
        v_existing_json,
        to_jsonb(v_pinv_rec)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_pinv_rec.id, 'organizationId', v_pinv_rec.organization_id, 'branchId', v_pinv_rec.branch_id,
          'invoiceType', v_p_type, 'invoiceNumber', v_pinv_rec.invoice_number,
          'supplierInvoiceRef', COALESCE(v_pinv_rec.supplier_invoice_ref, ''),
          'date', v_pinv_rec.date, 'dueDate', v_pinv_rec.due_date,
          'supplierId', v_pinv_rec.supplier_id, 'supplierName', v_pinv_rec.supplier_name,
          'warehouseId', v_pinv_rec.warehouse_id, 'status', v_pinv_rec.status,
          'items', v_item_rows, 'subtotal', v_pinv_rec.subtotal, 'discountTotal', v_pinv_rec.discount_total,
          'taxTotal', v_pinv_rec.tax_total, 'grandTotal', v_pinv_rec.grand_total,
          'paidAmount', v_pinv_rec.paid_amount, 'returnedAmount', COALESCE(v_pinv_rec.returned_amount, 0),
          'dueAmount', v_pinv_rec.due_amount, 'notes', v_raw_notes, 'createdAt', v_pinv_rec.created_at
        )
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_cash_receipt(
      p_payload JSONB,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_org_id UUID := COALESCE(NULLIF(p_payload->>'organizationId', '')::uuid, (SELECT id FROM organizations LIMIT 1));
      v_branch_id UUID := NULLIF(p_payload->>'branchId', '')::uuid;
      v_req_id UUID := NULLIF(COALESCE(p_payload->>'clientRequestId', p_payload->>'client_request_id'), '')::uuid;
      v_rcp_id UUID := NULLIF(p_payload->>'id', '')::uuid;
      v_is_update BOOLEAN := FALSE;
      v_existing RECORD;
      v_existing_json JSONB := NULL;
      v_existing_notes TEXT := '';
      v_existing_treas_id UUID := NULL;
      v_existing_amount NUMERIC(18,2) := 0;
      v_existing_pay_num VARCHAR(100) := '';
      v_treas_id UUID := NULLIF(p_payload->>'treasuryAccountId', '')::uuid;
      v_cust_id UUID := NULLIF(p_payload->>'customerId', '')::uuid;
      v_credit_acc_id UUID := NULLIF(p_payload->>'creditAccountId', '')::uuid;
      v_cc_id UUID := NULLIF(p_payload->>'costCenterId', '')::uuid;
      v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
      v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
      v_amount NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'amount')::numeric, 0), 2);
      v_rcp_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'receiptNumber', ''));
      v_received_from VARCHAR(255) := COALESCE(NULLIF(BTRIM(COALESCE(p_payload->>'receivedFrom', '')), ''), 'عميل / جهة توريد');
      v_notes TEXT;
      v_treas RECORD;
      v_tr_gl RECORD;
      v_cr_acc RECORD;
      v_alloc_sum NUMERIC(18,2) := 0;
      v_alloc_item RECORD;
      v_inv_rec RECORD;
      v_other_alloc NUMERIC(18,2);
      v_ret_sum NUMERIC(18,2);
      v_eff_ret NUMERIC(18,2);
      v_rem_due NUMERIC(18,2);
      v_enriched_allocs JSONB := '[]'::jsonb;
      v_affected_inv_ids UUID[] := ARRAY[]::UUID[];
      v_affected_id UUID;
      v_rcp RECORD;
      v_je_id UUID;
      v_je_num VARCHAR(100);
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
      v_sub_tag TEXT;
      v_treas_tag TEXT;
    BEGIN
      IF v_rcp_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM cash_receipts WHERE id = v_rcp_id;
        IF FOUND THEN
          v_is_update := TRUE;
          v_existing_json := to_jsonb(v_existing);
          v_existing_notes := COALESCE(v_existing.notes, '');
        END IF;
      END IF;

      IF NOT v_is_update AND v_req_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM cash_receipts WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          SELECT COALESCE(jsonb_agg(jsonb_build_object('invoiceId', va.invoice_id, 'invoiceNumber', va.invoice_number, 'amount', va.amount)), '[]'::jsonb)
            INTO v_enriched_allocs
            FROM voucher_allocations va WHERE va.voucher_type = 'cash_receipt' AND va.voucher_id = v_existing.id;
          RETURN jsonb_build_object(
            'success', true, 'idempotent', true,
            'data', jsonb_build_object(
              'id', v_existing.id, 'organizationId', v_existing.organization_id, 'branchId', v_existing.branch_id,
              'receiptNumber', v_existing.receipt_number, 'date', v_existing.date,
              'treasuryAccountId', v_existing.treasury_account_id, 'amount', v_existing.amount,
              'customerId', v_existing.customer_id, 'creditAccountId', v_existing.credit_account_id,
              'notes', COALESCE(v_existing.notes, ''), 'invoiceAllocations', v_enriched_allocs
            )
          );
        END IF;
      END IF;

      IF v_amount <= 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_VOUCHER_AMOUNT';
      END IF;
      PERFORM _erp_assert_open_period(v_org_id, v_date);

      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_treas_id IS NULL AND v_is_update THEN v_treas_id := v_existing.treasury_account_id; END IF;
      IF v_treas_id IS NULL THEN SELECT id INTO v_treas_id FROM treasury_accounts WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;

      -- 1) Lock Sequence
      IF v_is_update THEN
        IF v_rcp_num = '' THEN v_rcp_num := v_existing.receipt_number; END IF;
      ELSE
        v_rcp_num := _erp_resolve_doc_number(v_org_id, 'RCP', v_fiscal_year, v_rcp_num);
      END IF;

      -- 2) Lock Treasury
      SELECT * INTO v_treas FROM treasury_accounts WHERE id = v_treas_id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'TREASURY_NOT_FOUND';
      END IF;

      -- 3) Lock all referenced invoices in deterministic ORDER BY id
      IF jsonb_typeof(p_payload->'invoiceAllocations') = 'array' THEN
        FOR v_alloc_item IN
          SELECT (x->>'invoiceId')::uuid AS inv_id, ROUND(SUM((x->>'amount')::numeric), 2) AS alloc_amt
            FROM jsonb_array_elements(p_payload->'invoiceAllocations') x
           WHERE NULLIF(x->>'invoiceId', '') IS NOT NULL
           GROUP BY 1
           ORDER BY 1
        LOOP
          IF v_alloc_item.alloc_amt < 0 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'NEGATIVE_ALLOCATION';
          END IF;
          IF v_alloc_item.alloc_amt = 0 THEN CONTINUE; END IF;

          v_alloc_sum := ROUND((v_alloc_sum + v_alloc_item.alloc_amt)::numeric, 2);
          SELECT * INTO v_inv_rec FROM sales_invoices WHERE id = v_alloc_item.inv_id FOR UPDATE;
          IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVOICE_NOT_FOUND';
          END IF;

          SELECT ROUND(COALESCE(SUM(va.amount), 0)::numeric, 2) INTO v_other_alloc
            FROM voucher_allocations va
           WHERE va.voucher_type IN ('cash_receipt', 'receipt')
             AND va.invoice_id = v_alloc_item.inv_id
             AND (NOT v_is_update OR va.voucher_id <> v_rcp_id);

          SELECT ROUND(COALESCE(SUM(sr.grand_total), 0)::numeric, 2) INTO v_ret_sum
            FROM sales_returns sr
           WHERE sr.original_invoice_id = v_alloc_item.inv_id
             AND COALESCE(sr.status, 'completed') <> 'cancelled';

          v_eff_ret := GREATEST(ROUND(COALESCE(v_inv_rec.returned_amount, 0)::numeric, 2), v_ret_sum);
          v_rem_due := GREATEST(0, ROUND((ROUND(v_inv_rec.grand_total::numeric, 2) - v_eff_ret - ROUND(COALESCE(v_inv_rec.initial_paid_amount, 0)::numeric, 2) - v_other_alloc)::numeric, 2));

          IF v_alloc_item.alloc_amt > v_rem_due + 0.005 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ALLOCATION_EXCEEDS_INVOICE_DUE',
              DETAIL = jsonb_build_object('invoiceNumber', v_inv_rec.invoice_number, 'allocated', v_alloc_item.alloc_amt, 'remainingDue', v_rem_due)::text;
          END IF;

          v_enriched_allocs := v_enriched_allocs || jsonb_build_object(
            'invoiceId', v_alloc_item.inv_id,
            'invoiceNumber', v_inv_rec.invoice_number,
            'amount', v_alloc_item.alloc_amt
          );
          v_affected_inv_ids := array_append(v_affected_inv_ids, v_alloc_item.inv_id);
        END LOOP;
      END IF;

      IF v_alloc_sum > v_amount + 0.005 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ALLOCATION_EXCEEDS_VOUCHER',
          DETAIL = jsonb_build_object('allocatedTotal', v_alloc_sum, 'voucherAmount', v_amount)::text;
      END IF;

      -- Collect previously linked invoice IDs so unlinked invoices also recompute
      IF v_is_update THEN
        FOR v_affected_id IN SELECT invoice_id FROM voucher_allocations WHERE voucher_type = 'cash_receipt' AND voucher_id = v_rcp_id ORDER BY invoice_id LOOP
          IF NOT (v_affected_id = ANY(v_affected_inv_ids)) THEN
            PERFORM id FROM sales_invoices WHERE id = v_affected_id FOR UPDATE;
            v_affected_inv_ids := array_append(v_affected_inv_ids, v_affected_id);
          END IF;
        END LOOP;
      END IF;

      -- Resolve accounts (leaf only)
      IF v_credit_acc_id IS NOT NULL THEN
        SELECT id, code, name_ar INTO v_cr_acc FROM accounts a WHERE a.id = v_credit_acc_id
           AND NOT EXISTS (
             SELECT 1 FROM accounts c
              WHERE c.id <> a.id
                AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
           );
        IF NOT FOUND THEN v_credit_acc_id := NULL; END IF;
      END IF;
      IF v_credit_acc_id IS NULL THEN
        IF v_cust_id IS NOT NULL THEN
          SELECT id, code, name_ar INTO v_cr_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1102001', '1120', '1102'], 'assets');
        ELSE
          SELECT id, code, name_ar INTO v_cr_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['4101001', '1102001'], 'revenue');
        END IF;
      END IF;

      IF v_treas.gl_account_id IS NOT NULL THEN
        SELECT id, code, name_ar INTO v_tr_gl FROM accounts a WHERE a.id = v_treas.gl_account_id
           AND NOT EXISTS (
             SELECT 1 FROM accounts c
              WHERE c.id <> a.id
                AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
           );
        IF NOT FOUND THEN v_treas.gl_account_id := NULL; END IF;
      END IF;
      IF v_treas.gl_account_id IS NULL THEN
        IF v_treas.type IN ('bank', 'bank_account') THEN
          SELECT id, code, name_ar INTO v_tr_gl FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101002', '1101001'], 'assets');
        ELSE
          SELECT id, code, name_ar INTO v_tr_gl FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101001', '1101002'], 'assets');
        END IF;
      END IF;

      IF v_tr_gl.id IS NULL OR v_cr_acc.id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COA_ACCOUNTS_MISSING';
      END IF;

      v_notes := BTRIM(regexp_replace(COALESCE(p_payload->>'notes', v_existing_notes, ''), '\[ALLOC:\[.*?\]\]', '', 'g'));

      IF NOT v_is_update THEN
        INSERT INTO cash_receipts (
          id, organization_id, branch_id, receipt_number, date, treasury_account_id, amount,
          currency, received_from, customer_id, credit_account_id, cost_center_id, notes, created_by, client_request_id
        ) VALUES (
          COALESCE(v_rcp_id, gen_random_uuid()), v_org_id, v_branch_id, v_rcp_num, v_date, v_treas_id, v_amount,
          COALESCE(NULLIF(p_payload->>'currency', ''), 'EGP'), v_received_from, v_cust_id, v_cr_acc.id, v_cc_id,
          v_notes, v_actor_name, v_req_id
        ) RETURNING * INTO v_rcp;
      ELSE
        UPDATE cash_receipts SET
          receipt_number = v_rcp_num, date = v_date, treasury_account_id = v_treas_id, amount = v_amount,
          currency = COALESCE(NULLIF(p_payload->>'currency', ''), currency),
          received_from = v_received_from, customer_id = v_cust_id, credit_account_id = v_cr_acc.id,
          cost_center_id = v_cc_id, notes = v_notes
         WHERE id = v_rcp_id
         RETURNING * INTO v_rcp;
      END IF;

      -- Replace voucher_allocations rows
      DELETE FROM voucher_allocations WHERE voucher_type = 'cash_receipt' AND voucher_id = v_rcp.id;
      IF jsonb_array_length(v_enriched_allocs) > 0 THEN
        INSERT INTO voucher_allocations (id, organization_id, voucher_type, voucher_id, invoice_id, invoice_number, amount)
        SELECT gen_random_uuid(), v_org_id, 'cash_receipt', v_rcp.id, (x->>'invoiceId')::uuid, x->>'invoiceNumber', (x->>'amount')::numeric
          FROM jsonb_array_elements(v_enriched_allocs) x;
      END IF;

      -- Replace journal entry cleanly
      v_je_num := 'JV-RCP-' || v_rcp.receipt_number;
      DELETE FROM journal_entries WHERE organization_id = v_org_id AND (reference_id = v_rcp.id OR entry_number = v_je_num);

      v_je_id := gen_random_uuid();
      v_treas_tag := '[SUB:treas_' || v_treas.id::text || ']';
      v_sub_tag := CASE WHEN v_rcp.customer_id IS NOT NULL THEN '[SUB:cust_' || v_rcp.customer_id::text || '] ' ELSE '' END;

      INSERT INTO journal_entries (
        id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
        description, total_debit, total_credit, is_balanced, status, created_by
      ) VALUES (
        v_je_id, v_org_id, v_branch_id, v_je_num, v_rcp.date, 'cash_receipt', v_rcp.id,
        'قيد سند قبض ' || v_rcp.receipt_number || ' من ' || v_rcp.received_from,
        v_amount, v_amount, true, 'posted', v_actor_name
      );

      INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, cost_center_id, description)
      VALUES
        (gen_random_uuid(), v_je_id, v_tr_gl.id, v_tr_gl.code, v_tr_gl.name_ar, v_amount, 0, NULL,
         v_treas_tag || ' سند قبض ' || v_rcp.receipt_number || ' - ' || v_treas.name_ar || ' من ' || v_rcp.received_from),
        (gen_random_uuid(), v_je_id, v_cr_acc.id, v_cr_acc.code, v_cr_acc.name_ar, 0, v_amount, v_cc_id,
         v_sub_tag || 'سداد وسند قبض ' || v_rcp.receipt_number || ' - ' || v_rcp.received_from);

      IF COALESCE((p_payload->>'__injectFailureAfterJournal')::boolean, FALSE) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'TEST_INJECTED_FAILURE';
      END IF;

      -- Recompute all affected invoices
      IF array_length(v_affected_inv_ids, 1) > 0 THEN
        FOR v_affected_id IN SELECT DISTINCT unnest(v_affected_inv_ids) ORDER BY 1 LOOP
          PERFORM _erp_recompute_invoice('sales', v_affected_id);
        END LOOP;
      END IF;

      PERFORM _erp_sync_balances(v_org_id);
      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name,
        CASE WHEN v_is_update THEN 'update' ELSE 'create' END,
        'cash_receipt', v_rcp.id::text,
        'سند قبض رقم ' || v_rcp.receipt_number || ' بمبلغ ' || v_amount::text || ' من ' || v_rcp.received_from,
        v_existing_json,
        to_jsonb(v_rcp) || jsonb_build_object('invoiceAllocations', v_enriched_allocs)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_rcp.id, 'organizationId', v_rcp.organization_id, 'branchId', v_rcp.branch_id,
          'receiptNumber', v_rcp.receipt_number, 'date', v_rcp.date, 'treasuryAccountId', v_rcp.treasury_account_id,
          'amount', v_rcp.amount, 'currency', v_rcp.currency, 'receivedFrom', v_rcp.received_from,
          'customerId', v_rcp.customer_id, 'creditAccountId', v_rcp.credit_account_id,
          'costCenterId', v_rcp.cost_center_id, 'notes', COALESCE(v_rcp.notes, ''),
          'invoiceAllocations', v_enriched_allocs, 'createdBy', COALESCE(v_rcp.created_by, ''), 'createdAt', v_rcp.created_at
        ),
        'journalEntry', jsonb_build_object('id', v_je_id, 'entryNumber', v_je_num, 'totalDebit', v_amount, 'totalCredit', v_amount)
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_cash_payment(
      p_payload JSONB,
      p_actor_user_id UUID DEFAULT NULL
    ) RETURNS JSONB
    LANGUAGE plpgsql
    SET search_path = %I, pg_temp
    AS $b$
    DECLARE
      v_org_id UUID := COALESCE(NULLIF(p_payload->>'organizationId', '')::uuid, (SELECT id FROM organizations LIMIT 1));
      v_branch_id UUID := NULLIF(p_payload->>'branchId', '')::uuid;
      v_req_id UUID := NULLIF(COALESCE(p_payload->>'clientRequestId', p_payload->>'client_request_id'), '')::uuid;
      v_pay_id UUID := NULLIF(p_payload->>'id', '')::uuid;
      v_is_update BOOLEAN := FALSE;
      v_existing RECORD;
      v_existing_json JSONB := NULL;
      v_existing_notes TEXT := '';
      v_existing_treas_id UUID := NULL;
      v_existing_amount NUMERIC(18,2) := 0;
      v_existing_pay_num VARCHAR(100) := '';
      v_treas_id UUID := NULLIF(p_payload->>'treasuryAccountId', '')::uuid;
      v_supp_id UUID := NULLIF(p_payload->>'supplierId', '')::uuid;
      v_debit_acc_id UUID := NULLIF(p_payload->>'debitAccountId', '')::uuid;
      v_cc_id UUID := NULLIF(p_payload->>'costCenterId', '')::uuid;
      v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
      v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
      v_amount NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'amount')::numeric, 0), 2);
      v_pay_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'paymentNumber', ''));
      v_paid_to VARCHAR(255) := COALESCE(NULLIF(BTRIM(COALESCE(p_payload->>'paidTo', '')), ''), 'مورد / جهة صرف');
      v_allow_override BOOLEAN := COALESCE((p_payload->>'allowNegativeOverride')::boolean, FALSE);
      v_allow_neg_treas BOOLEAN := FALSE;
      v_notes TEXT;
      v_treas RECORD;
      v_avail_bal NUMERIC(18,2);
      v_tr_gl RECORD;
      v_dr_acc RECORD;
      v_alloc_sum NUMERIC(18,2) := 0;
      v_alloc_item RECORD;
      v_inv_rec RECORD;
      v_other_alloc NUMERIC(18,2);
      v_ret_sum NUMERIC(18,2);
      v_eff_ret NUMERIC(18,2);
      v_rem_due NUMERIC(18,2);
      v_enriched_allocs JSONB := '[]'::jsonb;
      v_affected_inv_ids UUID[] := ARRAY[]::UUID[];
      v_affected_id UUID;
      v_pay RECORD;
      v_je_id UUID;
      v_je_num VARCHAR(100);
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
      v_sub_tag TEXT;
      v_treas_tag TEXT;
    BEGIN
      IF v_pay_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM cash_payments WHERE id = v_pay_id;
        IF FOUND THEN
          v_is_update := TRUE;
          v_existing_json := to_jsonb(v_existing);
          v_existing_notes := COALESCE(v_existing.notes, '');
          v_existing_treas_id := v_existing.treasury_account_id;
          v_existing_amount := ROUND(COALESCE(v_existing.amount, 0)::numeric, 2);
          v_existing_pay_num := COALESCE(v_existing.payment_number, '');
        END IF;
      END IF;

      IF NOT v_is_update AND v_req_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM cash_payments WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          SELECT COALESCE(jsonb_agg(jsonb_build_object('invoiceId', va.invoice_id, 'invoiceNumber', va.invoice_number, 'amount', va.amount)), '[]'::jsonb)
            INTO v_enriched_allocs
            FROM voucher_allocations va WHERE va.voucher_type = 'cash_payment' AND va.voucher_id = v_existing.id;
          RETURN jsonb_build_object(
            'success', true, 'idempotent', true,
            'data', jsonb_build_object(
              'id', v_existing.id, 'organizationId', v_existing.organization_id, 'branchId', v_existing.branch_id,
              'paymentNumber', v_existing.payment_number, 'date', v_existing.date,
              'treasuryAccountId', v_existing.treasury_account_id, 'amount', v_existing.amount,
              'supplierId', v_existing.supplier_id, 'debitAccountId', v_existing.debit_account_id,
              'notes', COALESCE(v_existing.notes, ''), 'invoiceAllocations', v_enriched_allocs
            )
          );
        END IF;
      END IF;

      IF v_amount <= 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_VOUCHER_AMOUNT';
      END IF;
      PERFORM _erp_assert_open_period(v_org_id, v_date);

      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_treas_id IS NULL AND v_is_update THEN v_treas_id := v_existing_treas_id; END IF;
      IF v_treas_id IS NULL THEN SELECT id INTO v_treas_id FROM treasury_accounts WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;
      SELECT COALESCE(allow_negative_treasury, FALSE) INTO v_allow_neg_treas FROM organizations WHERE id = v_org_id;

      -- 1) Lock Sequence
      IF v_is_update THEN
        IF v_pay_num = '' THEN v_pay_num := v_existing_pay_num; END IF;
      ELSE
        v_pay_num := _erp_resolve_doc_number(v_org_id, 'PAY', v_fiscal_year, v_pay_num);
      END IF;

      -- 2) Lock Treasury & enforce balance
      SELECT * INTO v_treas FROM treasury_accounts WHERE id = v_treas_id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'TREASURY_NOT_FOUND';
      END IF;

      v_avail_bal := _erp_get_treasury_ledger_balance(v_org_id, v_treas_id);
      IF v_is_update AND v_existing_treas_id = v_treas_id THEN
        v_avail_bal := ROUND((v_avail_bal + v_existing_amount)::numeric, 2);
      END IF;

      IF v_amount > v_avail_bal + 0.0001 AND NOT v_allow_neg_treas AND NOT v_allow_override THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INSUFFICIENT_TREASURY_BALANCE',
          DETAIL = jsonb_build_object('treasuryName', v_treas.name_ar, 'availableBalance', v_avail_bal, 'requestedAmount', v_amount)::text;
      END IF;

      -- 3) Lock all referenced purchase_invoices in ORDER BY id
      IF jsonb_typeof(p_payload->'invoiceAllocations') = 'array' THEN
        FOR v_alloc_item IN
          SELECT (x->>'invoiceId')::uuid AS inv_id, ROUND(SUM((x->>'amount')::numeric), 2) AS alloc_amt
            FROM jsonb_array_elements(p_payload->'invoiceAllocations') x
           WHERE NULLIF(x->>'invoiceId', '') IS NOT NULL
           GROUP BY 1
           ORDER BY 1
        LOOP
          IF v_alloc_item.alloc_amt < 0 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'NEGATIVE_ALLOCATION';
          END IF;
          IF v_alloc_item.alloc_amt = 0 THEN CONTINUE; END IF;

          v_alloc_sum := ROUND((v_alloc_sum + v_alloc_item.alloc_amt)::numeric, 2);
          SELECT * INTO v_inv_rec FROM purchase_invoices WHERE id = v_alloc_item.inv_id FOR UPDATE;
          IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVOICE_NOT_FOUND';
          END IF;

          SELECT ROUND(COALESCE(SUM(va.amount), 0)::numeric, 2) INTO v_other_alloc
            FROM voucher_allocations va
           WHERE va.voucher_type IN ('cash_payment', 'payment')
             AND va.invoice_id = v_alloc_item.inv_id
             AND (NOT v_is_update OR va.voucher_id <> v_pay_id);

          SELECT ROUND(COALESCE(SUM(pr.grand_total), 0)::numeric, 2) INTO v_ret_sum
            FROM purchase_returns pr
           WHERE pr.original_invoice_id = v_alloc_item.inv_id
             AND COALESCE(pr.status, 'completed') <> 'cancelled';

          v_eff_ret := GREATEST(ROUND(COALESCE(v_inv_rec.returned_amount, 0)::numeric, 2), v_ret_sum);
          v_rem_due := GREATEST(0, ROUND((ROUND(v_inv_rec.grand_total::numeric, 2) - v_eff_ret - ROUND(COALESCE(v_inv_rec.initial_paid_amount, 0)::numeric, 2) - v_other_alloc)::numeric, 2));

          IF v_alloc_item.alloc_amt > v_rem_due + 0.005 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ALLOCATION_EXCEEDS_INVOICE_DUE',
              DETAIL = jsonb_build_object('invoiceNumber', v_inv_rec.invoice_number, 'allocated', v_alloc_item.alloc_amt, 'remainingDue', v_rem_due)::text;
          END IF;

          v_enriched_allocs := v_enriched_allocs || jsonb_build_object(
            'invoiceId', v_alloc_item.inv_id,
            'invoiceNumber', v_inv_rec.invoice_number,
            'amount', v_alloc_item.alloc_amt
          );
          v_affected_inv_ids := array_append(v_affected_inv_ids, v_alloc_item.inv_id);
        END LOOP;
      END IF;

      IF v_alloc_sum > v_amount + 0.005 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ALLOCATION_EXCEEDS_VOUCHER',
          DETAIL = jsonb_build_object('allocatedTotal', v_alloc_sum, 'voucherAmount', v_amount)::text;
      END IF;

      IF v_is_update THEN
        FOR v_affected_id IN SELECT invoice_id FROM voucher_allocations WHERE voucher_type = 'cash_payment' AND voucher_id = v_pay_id ORDER BY invoice_id LOOP
          IF NOT (v_affected_id = ANY(v_affected_inv_ids)) THEN
            PERFORM id FROM purchase_invoices WHERE id = v_affected_id FOR UPDATE;
            v_affected_inv_ids := array_append(v_affected_inv_ids, v_affected_id);
          END IF;
        END LOOP;
      END IF;

      IF v_debit_acc_id IS NOT NULL THEN
        SELECT id, code, name_ar INTO v_dr_acc FROM accounts a WHERE a.id = v_debit_acc_id
           AND NOT EXISTS (
             SELECT 1 FROM accounts c
              WHERE c.id <> a.id
                AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
           );
        IF NOT FOUND THEN v_debit_acc_id := NULL; END IF;
      END IF;
      IF v_debit_acc_id IS NULL THEN
        IF v_supp_id IS NOT NULL THEN
          SELECT id, code, name_ar INTO v_dr_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['2101001', '2110', '2101'], 'liabilities');
        ELSE
          SELECT id, code, name_ar INTO v_dr_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['5201001', '5202001', '5201', '2101001'], 'expense');
        END IF;
      END IF;

      IF v_treas.gl_account_id IS NOT NULL THEN
        SELECT id, code, name_ar INTO v_tr_gl FROM accounts a WHERE a.id = v_treas.gl_account_id
           AND NOT EXISTS (
             SELECT 1 FROM accounts c
              WHERE c.id <> a.id
                AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
           );
        IF NOT FOUND THEN v_treas.gl_account_id := NULL; END IF;
      END IF;
      IF v_treas.gl_account_id IS NULL THEN
        IF v_treas.type IN ('bank', 'bank_account') THEN
          SELECT id, code, name_ar INTO v_tr_gl FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101002', '1101001'], 'assets');
        ELSE
          SELECT id, code, name_ar INTO v_tr_gl FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101001', '1101002'], 'assets');
        END IF;
      END IF;

      IF v_tr_gl.id IS NULL OR v_dr_acc.id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COA_ACCOUNTS_MISSING';
      END IF;

      v_notes := BTRIM(regexp_replace(COALESCE(p_payload->>'notes', v_existing_notes, ''), '\[ALLOC:\[.*?\]\]', '', 'g'));

      IF NOT v_is_update THEN
        INSERT INTO cash_payments (
          id, organization_id, branch_id, payment_number, date, treasury_account_id, amount,
          currency, paid_to, supplier_id, debit_account_id, cost_center_id, notes, created_by, client_request_id
        ) VALUES (
          COALESCE(v_pay_id, gen_random_uuid()), v_org_id, v_branch_id, v_pay_num, v_date, v_treas_id, v_amount,
          COALESCE(NULLIF(p_payload->>'currency', ''), 'EGP'), v_paid_to, v_supp_id, v_dr_acc.id, v_cc_id,
          v_notes, v_actor_name, v_req_id
        ) RETURNING * INTO v_pay;
      ELSE
        UPDATE cash_payments SET
          payment_number = v_pay_num, date = v_date, treasury_account_id = v_treas_id, amount = v_amount,
          currency = COALESCE(NULLIF(p_payload->>'currency', ''), currency),
          paid_to = v_paid_to, supplier_id = v_supp_id, debit_account_id = v_dr_acc.id,
          cost_center_id = v_cc_id, notes = v_notes
         WHERE id = v_pay_id
         RETURNING * INTO v_pay;
      END IF;

      DELETE FROM voucher_allocations WHERE voucher_type = 'cash_payment' AND voucher_id = v_pay.id;
      IF jsonb_array_length(v_enriched_allocs) > 0 THEN
        INSERT INTO voucher_allocations (id, organization_id, voucher_type, voucher_id, invoice_id, invoice_number, amount)
        SELECT gen_random_uuid(), v_org_id, 'cash_payment', v_pay.id, (x->>'invoiceId')::uuid, x->>'invoiceNumber', (x->>'amount')::numeric
          FROM jsonb_array_elements(v_enriched_allocs) x;
      END IF;

      v_je_num := 'JV-PAY-' || v_pay.payment_number;
      DELETE FROM journal_entries WHERE organization_id = v_org_id AND (reference_id = v_pay.id OR entry_number = v_je_num);

      v_je_id := gen_random_uuid();
      v_treas_tag := '[SUB:treas_' || v_treas.id::text || ']';
      v_sub_tag := CASE WHEN v_pay.supplier_id IS NOT NULL THEN '[SUB:supp_' || v_pay.supplier_id::text || '] ' ELSE '' END;

      INSERT INTO journal_entries (
        id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
        description, total_debit, total_credit, is_balanced, status, created_by
      ) VALUES (
        v_je_id, v_org_id, v_branch_id, v_je_num, v_pay.date, 'cash_payment', v_pay.id,
        'قيد سند صرف ' || v_pay.payment_number || ' إلى ' || v_pay.paid_to,
        v_amount, v_amount, true, 'posted', v_actor_name
      );

      INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, cost_center_id, description)
      VALUES
        (gen_random_uuid(), v_je_id, v_dr_acc.id, v_dr_acc.code, v_dr_acc.name_ar, v_amount, 0, v_cc_id,
         v_sub_tag || 'سند صرف ' || v_pay.payment_number || ' لصالح ' || v_pay.paid_to),
        (gen_random_uuid(), v_je_id, v_tr_gl.id, v_tr_gl.code, v_tr_gl.name_ar, 0, v_amount, NULL,
         v_treas_tag || ' صرف نقدي سند رقم ' || v_pay.payment_number || ' من ' || v_treas.name_ar);

      IF COALESCE((p_payload->>'__injectFailureAfterJournal')::boolean, FALSE) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'TEST_INJECTED_FAILURE';
      END IF;

      IF array_length(v_affected_inv_ids, 1) > 0 THEN
        FOR v_affected_id IN SELECT DISTINCT unnest(v_affected_inv_ids) ORDER BY 1 LOOP
          PERFORM _erp_recompute_invoice('purchase', v_affected_id);
        END LOOP;
      END IF;

      PERFORM _erp_sync_balances(v_org_id);
      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name,
        CASE WHEN v_is_update THEN 'update' ELSE 'create' END,
        'cash_payment', v_pay.id::text,
        'سند صرف رقم ' || v_pay.payment_number || ' بمبلغ ' || v_amount::text || ' لصالح ' || v_pay.paid_to,
        v_existing_json,
        to_jsonb(v_pay) || jsonb_build_object('invoiceAllocations', v_enriched_allocs)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_pay.id, 'organizationId', v_pay.organization_id, 'branchId', v_pay.branch_id,
          'paymentNumber', v_pay.payment_number, 'date', v_pay.date, 'treasuryAccountId', v_pay.treasury_account_id,
          'amount', v_pay.amount, 'currency', v_pay.currency, 'paidTo', v_pay.paid_to,
          'supplierId', v_pay.supplier_id, 'debitAccountId', v_pay.debit_account_id,
          'costCenterId', v_pay.cost_center_id, 'notes', COALESCE(v_pay.notes, ''),
          'invoiceAllocations', v_enriched_allocs, 'createdBy', COALESCE(v_pay.created_by, ''), 'createdAt', v_pay.created_at
        ),
        'journalEntry', jsonb_build_object('id', v_je_id, 'entryNumber', v_je_num, 'totalDebit', v_amount, 'totalCredit', v_amount)
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_sales_return(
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
      v_ret_id UUID := NULLIF(p_payload->>'id', '')::uuid;
      v_orig_inv_id UUID := NULLIF(p_payload->>'originalInvoiceId', '')::uuid;
      v_cust_id UUID := NULLIF(p_payload->>'customerId', '')::uuid;
      v_treas_id UUID := NULLIF(p_payload->>'treasuryAccountId', '')::uuid;
      v_refund_method VARCHAR(50) := COALESCE(NULLIF(p_payload->>'refundMethod', ''), 'customer_balance');
      v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
      v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
      v_ret_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'returnNumber', ''));
      v_subtotal NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'subtotal')::numeric, 0), 2);
      v_tax_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'taxTotal')::numeric, 0), 2);
      v_grand_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'grandTotal')::numeric, 0), 2);
      v_existing RECORD;
      v_orig_inv RECORD;
      v_req_item RECORD;
      v_sold_qty NUMERIC;
      v_already_ret NUMERIC;
      v_rem_ret NUMERIC;
      v_pair RECORD;
      v_sret RECORD;
      v_it JSONB;
      v_it_id UUID;
      v_it_prod_id UUID;
      v_it_wh_id UUID;
      v_it_qty NUMERIC;
      v_it_price NUMERIC(18,2);
      v_it_cost NUMERIC(18,2);
      v_it_tax_amt NUMERIC(18,2);
      v_it_tax_rate NUMERIC(5,2);
      v_it_total NUMERIC(18,2);
      v_prod_rec RECORD;
      v_item_rows JSONB := '[]'::jsonb;
      v_ret_cogs NUMERIC(18,2) := 0;
      v_cust_name VARCHAR(255);
      v_sales_acc RECORD;
      v_vat_acc RECORD;
      v_credit_acc RECORD;
      v_inv_acc RECORD;
      v_cogs_acc RECORD;
      v_treas RECORD;
      v_je_id UUID;
      v_je_num VARCHAR(100);
      v_orig_inv_num VARCHAR(100) := NULL;
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
    BEGIN
      IF v_req_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM sales_returns WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          RETURN jsonb_build_object('success', true, 'idempotent', true, 'data', to_jsonb(v_existing));
        END IF;
      END IF;

      PERFORM _erp_assert_open_period(v_org_id, v_date);
      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_wh_id IS NULL THEN SELECT id INTO v_wh_id FROM warehouses WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;
      IF v_cust_id IS NULL THEN
        SELECT id INTO v_cust_id FROM customers WHERE organization_id = v_org_id AND code = 'CUST-POS' LIMIT 1;
      END IF;
      SELECT name_ar INTO v_cust_name FROM customers WHERE id = v_cust_id;
      v_cust_name := COALESCE(NULLIF(p_payload->>'customerName', ''), v_cust_name, 'عميل');

      -- Lock Order: 1) Sequence -> 2) Treasury (if refund_method treasury/cash) -> 3) Original invoice -> 4) Products/Stock
      v_ret_num := _erp_resolve_doc_number(v_org_id, 'SRET', v_fiscal_year, v_ret_num);

      IF v_refund_method IN ('treasury', 'cash') THEN
        IF v_treas_id IS NULL THEN
          SELECT id INTO v_treas_id FROM treasury_accounts WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1;
        END IF;
        IF v_treas_id IS NOT NULL THEN
          SELECT * INTO v_treas FROM treasury_accounts WHERE id = v_treas_id FOR UPDATE;
        END IF;
      END IF;

      IF v_orig_inv_id IS NOT NULL THEN
        SELECT * INTO v_orig_inv FROM sales_invoices WHERE id = v_orig_inv_id FOR UPDATE;
        IF NOT FOUND THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ORIGINAL_INVOICE_NOT_FOUND';
        END IF;
        v_orig_inv_num := v_orig_inv.invoice_number;
        IF position('[TYPE:quotation]' IN COALESCE(v_orig_inv.notes, '')) > 0 THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CANNOT_RETURN_QUOTATION';
        END IF;

        IF jsonb_typeof(p_payload->'items') = 'array' THEN
          FOR v_req_item IN
            SELECT (x->>'productId')::uuid AS pid,
                   MAX(COALESCE(NULLIF(x->>'productName', ''), 'صنف')) AS pname,
                   SUM(COALESCE((x->>'quantity')::numeric, 0)) AS req_qty
              FROM jsonb_array_elements(p_payload->'items') x
             WHERE NULLIF(x->>'productId', '') IS NOT NULL
             GROUP BY 1
             ORDER BY 1
          LOOP
            SELECT COALESCE(SUM(quantity), 0) INTO v_sold_qty FROM sales_invoice_items
             WHERE sales_invoice_id = v_orig_inv_id AND product_id = v_req_item.pid;
            IF v_sold_qty <= 0 THEN
              RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ITEM_NOT_IN_ORIGINAL_INVOICE',
                DETAIL = jsonb_build_object('productName', v_req_item.pname, 'invoiceNumber', v_orig_inv.invoice_number)::text;
            END IF;

            SELECT COALESCE(SUM(sri.quantity), 0) INTO v_already_ret
              FROM sales_return_items sri
              JOIN sales_returns sr ON sr.id = sri.sales_return_id
             WHERE sr.original_invoice_id = v_orig_inv_id
               AND COALESCE(sr.status, 'completed') <> 'cancelled'
               AND sri.product_id = v_req_item.pid;

            v_rem_ret := GREATEST(0, v_sold_qty - v_already_ret);
            IF v_req_item.req_qty > v_rem_ret + 0.0001 THEN
              RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'RETURN_QTY_EXCEEDS_INVOICE',
                DETAIL = jsonb_build_object('productName', v_req_item.pname, 'requested', v_req_item.req_qty, 'remaining', v_rem_ret, 'invoiceNumber', v_orig_inv.invoice_number)::text;
            END IF;
          END LOOP;
        END IF;
      END IF;

      -- 4) Lock products & product_warehouse_stock
      IF jsonb_typeof(p_payload->'items') = 'array' THEN
        FOR v_pair IN
          SELECT DISTINCT (x->>'productId')::uuid AS pid,
                 COALESCE(NULLIF(x->>'warehouseId', '')::uuid, v_wh_id) AS wid
            FROM jsonb_array_elements(p_payload->'items') x
           WHERE NULLIF(x->>'productId', '') IS NOT NULL
           ORDER BY 1, 2
        LOOP
          PERFORM id FROM products WHERE id = v_pair.pid FOR UPDATE;
          INSERT INTO product_warehouse_stock (product_id, warehouse_id, quantity)
          VALUES (v_pair.pid, v_pair.wid, 0)
          ON CONFLICT (product_id, warehouse_id) DO NOTHING;
          PERFORM quantity FROM product_warehouse_stock WHERE product_id = v_pair.pid AND warehouse_id = v_pair.wid FOR UPDATE;
        END LOOP;
      END IF;

      INSERT INTO sales_returns (
        id, organization_id, branch_id, return_number, original_invoice_id, original_invoice_number,
        date, customer_id, customer_name, warehouse_id, subtotal, tax_total, grand_total,
        refund_method, treasury_account_id, status, notes, created_by, client_request_id
      ) VALUES (
        COALESCE(v_ret_id, gen_random_uuid()), v_org_id, v_branch_id, v_ret_num,
        v_orig_inv_id, COALESCE(NULLIF(p_payload->>'originalInvoiceNumber', ''), v_orig_inv_num),
        v_date, v_cust_id, v_cust_name, v_wh_id, v_subtotal, v_tax_total, v_grand_total,
        v_refund_method, v_treas_id, COALESCE(NULLIF(p_payload->>'status', ''), 'completed'),
        NULLIF(p_payload->>'notes', ''), v_actor_name, v_req_id
      ) RETURNING * INTO v_sret;

      IF jsonb_typeof(p_payload->'items') = 'array' THEN
        FOR v_it IN SELECT * FROM jsonb_array_elements(p_payload->'items') LOOP
          v_it_id := COALESCE(NULLIF(v_it->>'id', '')::uuid, gen_random_uuid());
          v_it_prod_id := NULLIF(v_it->>'productId', '')::uuid;
          v_it_wh_id := COALESCE(NULLIF(v_it->>'warehouseId', '')::uuid, v_wh_id);
          v_it_qty := COALESCE((v_it->>'quantity')::numeric, 1);
          v_it_price := ROUND(COALESCE((v_it->>'unitPrice')::numeric, 0), 2);
          SELECT cost_price, name_ar INTO v_prod_rec FROM products WHERE id = v_it_prod_id;
          v_it_cost := ROUND(COALESCE((v_it->>'costPrice')::numeric, v_prod_rec.cost_price, 0), 2);
          v_it_tax_amt := ROUND(COALESCE((v_it->>'taxAmount')::numeric, 0), 2);
          v_it_tax_rate := CASE WHEN v_it_tax_amt = 0 THEN 0 ELSE ROUND(COALESCE((v_it->>'taxRate')::numeric, 14), 2) END;
          v_it_total := ROUND(COALESCE((v_it->>'total')::numeric, 0), 2);

          INSERT INTO sales_return_items (
            id, sales_return_id, product_id, product_name, warehouse_id,
            quantity, unit_price, cost_price, tax_rate, tax_amount, total
          ) VALUES (
            v_it_id, v_sret.id, v_it_prod_id, COALESCE(NULLIF(v_it->>'productName', ''), v_prod_rec.name_ar, 'صنف'),
            v_it_wh_id, ROUND(v_it_qty)::int, v_it_price, v_it_cost, v_it_tax_rate, v_it_tax_amt, v_it_total
          );

          v_ret_cogs := ROUND((v_ret_cogs + ROUND((v_it_cost * v_it_qty)::numeric, 2))::numeric, 2);

          IF v_it_prod_id IS NOT NULL THEN
            INSERT INTO stock_movements (
              id, organization_id, product_id, warehouse_id, movement_type, reference_id,
              reference_number, date, quantity, unit_cost, total_cost, balance_quantity, notes
            ) VALUES (
              gen_random_uuid(), v_org_id, v_it_prod_id, v_it_wh_id, 'sales_return', v_sret.id,
              v_sret.return_number, v_sret.date, ABS(ROUND(v_it_qty)::int),
              CASE WHEN v_it_cost > 0 THEN v_it_cost ELSE v_it_price END,
              ABS(ROUND((CASE WHEN v_it_cost > 0 THEN v_it_cost ELSE v_it_price END * v_it_qty)::numeric, 2)),
              0, '[PARTNER:customer:' || v_cust_id::text || ':' || v_cust_name || '] مرتجع مبيعات إشعار دائن ' || v_sret.return_number
            );

            UPDATE product_warehouse_stock
               SET quantity = quantity + ABS(ROUND(v_it_qty)::int)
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

      -- Post JE
      SELECT id, code, name_ar INTO v_sales_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['4101001', '4100', '4101'], 'revenue');
      SELECT id, code, name_ar INTO v_vat_acc   FROM _erp_resolve_leaf_account(v_org_id, ARRAY['2102002', '2103001', '2130', '2102', '2103'], 'liabilities');
      SELECT id, code, name_ar INTO v_inv_acc   FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1103001', '1130', '1103'], 'assets');
      SELECT id, code, name_ar INTO v_cogs_acc  FROM _erp_resolve_leaf_account(v_org_id, ARRAY['5101001', '5100', '5101'], 'expense');
      IF v_refund_method IN ('treasury', 'cash') THEN
        IF v_treas.gl_account_id IS NOT NULL THEN
          SELECT id, code, name_ar INTO v_credit_acc FROM accounts a WHERE a.id = v_treas.gl_account_id
             AND NOT EXISTS (
               SELECT 1 FROM accounts c
                WHERE c.id <> a.id
                  AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
             );
          IF NOT FOUND THEN v_treas.gl_account_id := NULL; END IF;
        END IF;
        IF v_treas.gl_account_id IS NULL THEN
          SELECT id, code, name_ar INTO v_credit_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101001', '1101002', '1110'], 'assets');
        END IF;
      ELSE
        SELECT id, code, name_ar INTO v_credit_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1102001', '1120', '1102'], 'assets');
      END IF;

      v_je_id := gen_random_uuid();
      v_je_num := 'JV-SRET-' || v_sret.return_number;

      INSERT INTO journal_entries (
        id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
        description, total_debit, total_credit, is_balanced, status, created_by
      ) VALUES (
        v_je_id, v_org_id, v_branch_id, v_je_num, v_sret.date, 'sales_return', v_sret.id,
        'إثبات قيد مرتجع مبيعات إشعار دائن ' || v_sret.return_number,
        ROUND((v_subtotal + v_tax_total + v_ret_cogs)::numeric, 2),
        ROUND((v_grand_total + v_ret_cogs)::numeric, 2),
        true, 'posted', v_actor_name
      );

      INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
      VALUES (
        gen_random_uuid(), v_je_id, v_sales_acc.id, v_sales_acc.code, v_sales_acc.name_ar,
        v_subtotal, 0, 'مردودات مبيعات إشعار دائن ' || v_sret.return_number
      );
      IF v_tax_total > 0 AND v_vat_acc.id IS NOT NULL THEN
        INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
        VALUES (
          gen_random_uuid(), v_je_id, v_vat_acc.id, v_vat_acc.code, v_vat_acc.name_ar,
          v_tax_total, 0, 'تخفيض ضريبة القيمة المضافة لمرتجع مبيعات ' || v_sret.return_number
        );
      END IF;
      INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
      VALUES (
        gen_random_uuid(), v_je_id, v_credit_acc.id, v_credit_acc.code, v_credit_acc.name_ar,
        0, v_grand_total,
        (CASE WHEN v_refund_method IN ('treasury', 'cash') AND v_treas_id IS NOT NULL THEN '[SUB:treas_' || v_treas_id::text || '] ' ELSE '[SUB:cust_' || v_cust_id::text || '] ' END) ||
        'تسوية حساب العميل/الخزينة لمرتجع ' || v_sret.return_number || ' - ' || v_cust_name
      );
      IF v_ret_cogs > 0 AND v_inv_acc.id IS NOT NULL AND v_cogs_acc.id IS NOT NULL THEN
        INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
        VALUES
          (gen_random_uuid(), v_je_id, v_inv_acc.id, v_inv_acc.code, v_inv_acc.name_ar,
           v_ret_cogs, 0, 'إعادة إدخال بضاعة مرتجعة للمخزن ' || v_sret.return_number),
          (gen_random_uuid(), v_je_id, v_cogs_acc.id, v_cogs_acc.code, v_cogs_acc.name_ar,
           0, v_ret_cogs, 'تخفيض تكلفة البضاعة المباعة لمرتجع ' || v_sret.return_number);
      END IF;

      IF v_orig_inv_id IS NOT NULL THEN
        PERFORM _erp_recompute_invoice('sales', v_orig_inv_id);
      END IF;

      PERFORM _erp_sync_balances(v_org_id);
      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name, 'post', 'sales_return', v_sret.id::text,
        'مرتجع مبيعات رقم ' || v_sret.return_number || ' — ' || v_cust_name || ' (' || v_grand_total::text || ')',
        NULL, to_jsonb(v_sret)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_sret.id, 'organizationId', v_sret.organization_id, 'branchId', v_sret.branch_id,
          'returnNumber', v_sret.return_number, 'originalInvoiceId', v_sret.original_invoice_id,
          'originalInvoiceNumber', v_sret.original_invoice_number, 'date', v_sret.date,
          'customerId', v_sret.customer_id, 'customerName', v_sret.customer_name,
          'warehouseId', v_sret.warehouse_id, 'status', v_sret.status,
          'items', v_item_rows, 'subtotal', v_sret.subtotal, 'taxTotal', v_sret.tax_total,
          'grandTotal', v_sret.grand_total, 'refundMethod', v_sret.refund_method,
          'treasuryAccountId', v_sret.treasury_account_id, 'notes', COALESCE(v_sret.notes, ''), 'createdAt', v_sret.created_at
        )
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_purchase_return(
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
      v_ret_id UUID := NULLIF(p_payload->>'id', '')::uuid;
      v_orig_inv_id UUID := NULLIF(p_payload->>'originalInvoiceId', '')::uuid;
      v_supp_id UUID := NULLIF(p_payload->>'supplierId', '')::uuid;
      v_treas_id UUID := NULLIF(p_payload->>'treasuryAccountId', '')::uuid;
      v_refund_method VARCHAR(50) := COALESCE(NULLIF(p_payload->>'refundMethod', ''), 'supplier_balance');
      v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
      v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
      v_ret_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'returnNumber', ''));
      v_subtotal NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'subtotal')::numeric, 0), 2);
      v_tax_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'taxTotal')::numeric, 0), 2);
      v_grand_total NUMERIC(18,2) := ROUND(COALESCE((p_payload->>'grandTotal')::numeric, 0), 2);
      v_allow_neg_stock BOOLEAN := FALSE;
      v_existing RECORD;
      v_orig_inv RECORD;
      v_req_item RECORD;
      v_bought_qty NUMERIC;
      v_already_ret NUMERIC;
      v_rem_ret NUMERIC;
      v_pair RECORD;
      v_curr_qty NUMERIC;
      v_pret RECORD;
      v_it JSONB;
      v_it_id UUID;
      v_it_prod_id UUID;
      v_it_wh_id UUID;
      v_it_qty NUMERIC;
      v_it_cost NUMERIC(18,2);
      v_it_tax_amt NUMERIC(18,2);
      v_it_tax_rate NUMERIC(5,2);
      v_it_total NUMERIC(18,2);
      v_prod_name VARCHAR(255);
      v_item_rows JSONB := '[]'::jsonb;
      v_supp_name VARCHAR(255);
      v_debit_acc RECORD;
      v_inv_acc RECORD;
      v_vat_acc RECORD;
      v_treas RECORD;
      v_je_id UUID;
      v_je_num VARCHAR(100);
      v_orig_inv_num VARCHAR(100) := NULL;
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
    BEGIN
      IF v_req_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM purchase_returns WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          RETURN jsonb_build_object('success', true, 'idempotent', true, 'data', to_jsonb(v_existing));
        END IF;
      END IF;

      PERFORM _erp_assert_open_period(v_org_id, v_date);
      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      IF v_wh_id IS NULL THEN SELECT id INTO v_wh_id FROM warehouses WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;
      SELECT COALESCE(allow_negative_stock, FALSE) INTO v_allow_neg_stock FROM organizations WHERE id = v_org_id;

      IF v_supp_id IS NULL THEN SELECT id INTO v_supp_id FROM suppliers WHERE organization_id = v_org_id LIMIT 1; END IF;
      SELECT name_ar INTO v_supp_name FROM suppliers WHERE id = v_supp_id;
      v_supp_name := COALESCE(NULLIF(p_payload->>'supplierName', ''), v_supp_name, 'مورد');

      -- 1) Sequence
      v_ret_num := _erp_resolve_doc_number(v_org_id, 'PRET', v_fiscal_year, v_ret_num);

      -- 2) Treasury (if refund_method treasury/cash)
      IF v_refund_method IN ('treasury', 'cash') THEN
        IF v_treas_id IS NULL THEN SELECT id INTO v_treas_id FROM treasury_accounts WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;
        IF v_treas_id IS NOT NULL THEN SELECT * INTO v_treas FROM treasury_accounts WHERE id = v_treas_id FOR UPDATE; END IF;
      END IF;

      -- 3) Original invoice & returnable qty validation
      IF v_orig_inv_id IS NOT NULL THEN
        SELECT * INTO v_orig_inv FROM purchase_invoices WHERE id = v_orig_inv_id FOR UPDATE;
        IF NOT FOUND THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ORIGINAL_INVOICE_NOT_FOUND';
        END IF;
        v_orig_inv_num := v_orig_inv.invoice_number;
        IF position('[TYPE:purchase_order]' IN COALESCE(v_orig_inv.notes, '')) > 0 THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CANNOT_RETURN_PO';
        END IF;

        IF jsonb_typeof(p_payload->'items') = 'array' THEN
          FOR v_req_item IN
            SELECT (x->>'productId')::uuid AS pid,
                   MAX(COALESCE(NULLIF(x->>'productName', ''), 'صنف')) AS pname,
                   SUM(COALESCE((x->>'quantity')::numeric, 0)) AS req_qty
              FROM jsonb_array_elements(p_payload->'items') x
             WHERE NULLIF(x->>'productId', '') IS NOT NULL
             GROUP BY 1
             ORDER BY 1
          LOOP
            SELECT COALESCE(SUM(quantity), 0) INTO v_bought_qty FROM purchase_invoice_items
             WHERE purchase_invoice_id = v_orig_inv_id AND product_id = v_req_item.pid;
            IF v_bought_qty <= 0 THEN
              RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ITEM_NOT_IN_ORIGINAL_INVOICE',
                DETAIL = jsonb_build_object('productName', v_req_item.pname, 'invoiceNumber', v_orig_inv.invoice_number)::text;
            END IF;

            SELECT COALESCE(SUM(pri.quantity), 0) INTO v_already_ret
              FROM purchase_return_items pri
              JOIN purchase_returns pr ON pr.id = pri.purchase_return_id
             WHERE pr.original_invoice_id = v_orig_inv_id
               AND COALESCE(pr.status, 'completed') <> 'cancelled'
               AND pri.product_id = v_req_item.pid;

            v_rem_ret := GREATEST(0, v_bought_qty - v_already_ret);
            IF v_req_item.req_qty > v_rem_ret + 0.0001 THEN
              RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'RETURN_QTY_EXCEEDS_INVOICE',
                DETAIL = jsonb_build_object('productName', v_req_item.pname, 'requested', v_req_item.req_qty, 'remaining', v_rem_ret, 'invoiceNumber', v_orig_inv.invoice_number)::text;
            END IF;
          END LOOP;
        END IF;
      END IF;

      -- 4) Lock products & stock ordered by (product_id, warehouse_id)
      IF jsonb_typeof(p_payload->'items') = 'array' THEN
        FOR v_pair IN
          SELECT DISTINCT (x->>'productId')::uuid AS pid,
                 COALESCE(NULLIF(x->>'warehouseId', '')::uuid, v_wh_id) AS wid
            FROM jsonb_array_elements(p_payload->'items') x
           WHERE NULLIF(x->>'productId', '') IS NOT NULL
           ORDER BY 1, 2
        LOOP
          PERFORM id FROM products WHERE id = v_pair.pid FOR UPDATE;
          INSERT INTO product_warehouse_stock (product_id, warehouse_id, quantity)
          VALUES (v_pair.pid, v_pair.wid, 0) ON CONFLICT (product_id, warehouse_id) DO NOTHING;
          PERFORM quantity FROM product_warehouse_stock WHERE product_id = v_pair.pid AND warehouse_id = v_pair.wid FOR UPDATE;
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
            SELECT COALESCE(quantity, 0) INTO v_curr_qty FROM product_warehouse_stock WHERE product_id = v_req_item.pid AND warehouse_id = v_req_item.wid;
            IF v_req_item.req_qty > COALESCE(v_curr_qty, 0) + 0.0001 THEN
              RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INSUFFICIENT_STOCK',
                DETAIL = jsonb_build_object('productId', v_req_item.pid, 'productName', v_req_item.pname, 'requested', v_req_item.req_qty, 'available', v_curr_qty)::text;
            END IF;
          END LOOP;
        END IF;
      END IF;

      INSERT INTO purchase_returns (
        id, organization_id, branch_id, return_number, original_invoice_id, original_invoice_number,
        date, supplier_id, supplier_name, warehouse_id, subtotal, tax_total, grand_total,
        refund_method, treasury_account_id, status, notes, created_by, client_request_id
      ) VALUES (
        COALESCE(v_ret_id, gen_random_uuid()), v_org_id, v_branch_id, v_ret_num,
        v_orig_inv_id, COALESCE(NULLIF(p_payload->>'originalInvoiceNumber', ''), v_orig_inv_num),
        v_date, v_supp_id, v_supp_name, v_wh_id, v_subtotal, v_tax_total, v_grand_total,
        v_refund_method, v_treas_id, COALESCE(NULLIF(p_payload->>'status', ''), 'completed'),
        NULLIF(p_payload->>'notes', ''), v_actor_name, v_req_id
      ) RETURNING * INTO v_pret;

      IF jsonb_typeof(p_payload->'items') = 'array' THEN
        FOR v_it IN SELECT * FROM jsonb_array_elements(p_payload->'items') LOOP
          v_it_id := COALESCE(NULLIF(v_it->>'id', '')::uuid, gen_random_uuid());
          v_it_prod_id := NULLIF(v_it->>'productId', '')::uuid;
          v_it_wh_id := COALESCE(NULLIF(v_it->>'warehouseId', '')::uuid, v_wh_id);
          v_it_qty := COALESCE((v_it->>'quantity')::numeric, 1);
          v_it_cost := ROUND(COALESCE((v_it->>'unitCost')::numeric, 0), 2);
          v_it_tax_amt := ROUND(COALESCE((v_it->>'taxAmount')::numeric, 0), 2);
          v_it_tax_rate := CASE WHEN v_it_tax_amt = 0 THEN 0 ELSE ROUND(COALESCE((v_it->>'taxRate')::numeric, 14), 2) END;
          v_it_total := ROUND(COALESCE((v_it->>'total')::numeric, 0), 2);
          SELECT name_ar INTO v_prod_name FROM products WHERE id = v_it_prod_id;

          INSERT INTO purchase_return_items (
            id, purchase_return_id, product_id, product_name, warehouse_id,
            quantity, unit_cost, tax_rate, tax_amount, total
          ) VALUES (
            v_it_id, v_pret.id, v_it_prod_id, COALESCE(NULLIF(v_it->>'productName', ''), v_prod_name, 'صنف'),
            v_it_wh_id, ROUND(v_it_qty)::int, v_it_cost, v_it_tax_rate, v_it_tax_amt, v_it_total
          );

          IF v_it_prod_id IS NOT NULL THEN
            INSERT INTO stock_movements (
              id, organization_id, product_id, warehouse_id, movement_type, reference_id,
              reference_number, date, quantity, unit_cost, total_cost, balance_quantity, notes
            ) VALUES (
              gen_random_uuid(), v_org_id, v_it_prod_id, v_it_wh_id, 'purchase_return', v_pret.id,
              v_pret.return_number, v_pret.date, -ABS(ROUND(v_it_qty)::int), v_it_cost,
              -ABS(ROUND((v_it_cost * v_it_qty)::numeric, 2)), 0,
              '[PARTNER:supplier:' || v_supp_id::text || ':' || v_supp_name || '] مرتجع مشتريات إشعار مدين ' || v_pret.return_number
            );

            UPDATE product_warehouse_stock
               SET quantity = quantity - ABS(ROUND(v_it_qty)::int)
             WHERE product_id = v_it_prod_id AND warehouse_id = v_it_wh_id;

            PERFORM _erp_recalc_kardex(v_it_prod_id, v_it_wh_id);
          END IF;

          v_item_rows := v_item_rows || jsonb_build_object(
            'id', v_it_id, 'productId', v_it_prod_id,
            'productName', COALESCE(NULLIF(v_it->>'productName', ''), v_prod_name, 'صنف'),
            'warehouseId', v_it_wh_id, 'quantity', ROUND(v_it_qty)::int,
            'unitCost', v_it_cost, 'taxRate', v_it_tax_rate, 'taxAmount', v_it_tax_amt, 'total', v_it_total
          );
        END LOOP;
      END IF;

      -- Post JE
      SELECT id, code, name_ar INTO v_inv_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1103001', '1130', '1103'], 'assets');
      SELECT id, code, name_ar INTO v_vat_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1105002', '1140', '1105'], 'assets');
      IF v_refund_method IN ('treasury', 'cash') THEN
        IF v_treas.gl_account_id IS NOT NULL THEN
          SELECT id, code, name_ar INTO v_debit_acc FROM accounts a WHERE a.id = v_treas.gl_account_id
             AND NOT EXISTS (
               SELECT 1 FROM accounts c
                WHERE c.id <> a.id
                  AND (c.parent_id = a.id OR (c.parent_id IS NULL AND c.organization_id = a.organization_id AND length(c.code) > length(a.code) AND left(c.code, length(a.code)) = a.code))
             );
          IF NOT FOUND THEN v_treas.gl_account_id := NULL; END IF;
        END IF;
        IF v_treas.gl_account_id IS NULL THEN
          SELECT id, code, name_ar INTO v_debit_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1101001', '1101002', '1110'], 'assets');
        END IF;
      ELSE
        SELECT id, code, name_ar INTO v_debit_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['2101001', '2110', '2101'], 'liabilities');
      END IF;

      v_je_id := gen_random_uuid();
      v_je_num := 'JV-PRET-' || v_pret.return_number;

      INSERT INTO journal_entries (
        id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
        description, total_debit, total_credit, is_balanced, status, created_by
      ) VALUES (
        v_je_id, v_org_id, v_branch_id, v_je_num, v_pret.date, 'purchase_return', v_pret.id,
        'إثبات قيد مرتجع مشتريات إشعار مدين ' || v_pret.return_number,
        v_grand_total, ROUND((v_subtotal + v_tax_total)::numeric, 2),
        true, 'posted', v_actor_name
      );

      INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
      VALUES
        (gen_random_uuid(), v_je_id, v_debit_acc.id, v_debit_acc.code, v_debit_acc.name_ar, v_grand_total, 0,
         (CASE WHEN v_refund_method IN ('treasury', 'cash') AND v_treas_id IS NOT NULL THEN '[SUB:treas_' || v_treas_id::text || '] ' ELSE '[SUB:supp_' || v_supp_id::text || '] ' END) ||
         'تسوية حساب المورد/الخزينة لمرتجع مشتريات ' || v_pret.return_number || ' - ' || v_supp_name),
        (gen_random_uuid(), v_je_id, v_inv_acc.id, v_inv_acc.code, v_inv_acc.name_ar, 0, v_subtotal,
         'إخراج بضاعة مرتجعة من المخزن ' || v_pret.return_number);

      IF v_tax_total > 0 AND v_vat_acc.id IS NOT NULL THEN
        INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
        VALUES (
          gen_random_uuid(), v_je_id, v_vat_acc.id, v_vat_acc.code, v_vat_acc.name_ar,
          0, v_tax_total, 'تخفيض ضريبة المدخلات لمرتجع مشتريات ' || v_pret.return_number
        );
      END IF;

      IF v_orig_inv_id IS NOT NULL THEN
        PERFORM _erp_recompute_invoice('purchase', v_orig_inv_id);
      END IF;

      PERFORM _erp_sync_balances(v_org_id);
      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name, 'post', 'purchase_return', v_pret.id::text,
        'مرتجع مشتريات رقم ' || v_pret.return_number || ' — ' || v_supp_name || ' (' || v_grand_total::text || ')',
        NULL, to_jsonb(v_pret)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_pret.id, 'organizationId', v_pret.organization_id, 'branchId', v_pret.branch_id,
          'returnNumber', v_pret.return_number, 'originalInvoiceId', v_pret.original_invoice_id,
          'originalInvoiceNumber', v_pret.original_invoice_number, 'date', v_pret.date,
          'supplierId', v_pret.supplier_id, 'supplierName', v_pret.supplier_name,
          'warehouseId', v_pret.warehouse_id, 'status', v_pret.status,
          'items', v_item_rows, 'subtotal', v_pret.subtotal, 'taxTotal', v_pret.tax_total,
          'grandTotal', v_pret.grand_total, 'refundMethod', v_pret.refund_method,
          'treasuryAccountId', v_pret.treasury_account_id, 'notes', COALESCE(v_pret.notes, ''), 'createdAt', v_pret.created_at
        )
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

  EXECUTE format($f$
    CREATE OR REPLACE FUNCTION %I.post_stock_adjustment(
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
      v_adj_id UUID := COALESCE(NULLIF(p_payload->>'id', '')::uuid, gen_random_uuid());
      v_date DATE := COALESCE(NULLIF(p_payload->>'date', '')::date, CURRENT_DATE);
      v_fiscal_year INT := EXTRACT(YEAR FROM v_date)::INT;
      v_reason TEXT := BTRIM(COALESCE(p_payload->>'reason', ''));
      v_adj_num VARCHAR(100) := BTRIM(COALESCE(p_payload->>'adjustmentNumber', ''));
      v_allow_neg_stock BOOLEAN := FALSE;
      v_existing RECORD;
      v_req_line RECORD;
      v_prod_rec RECORD;
      v_sys_qty NUMERIC;
      v_counted_qty NUMERIC;
      v_diff_qty NUMERIC;
      v_unit_cost NUMERIC(18,2);
      v_tot_cost NUMERIC(18,2);
      v_adj_rec RECORD;
      v_inv_acc RECORD;
      v_gain_acc RECORD;
      v_loss_acc RECORD;
      v_je_id UUID;
      v_total_dr NUMERIC(18,2) := 0;
      v_total_cr NUMERIC(18,2) := 0;
      v_line_rows JSONB := '[]'::jsonb;
      v_ln JSONB;
      v_je_json JSONB := NULL;
      v_parent_acc_id UUID;
      v_actor_name VARCHAR(255) := COALESCE(NULLIF(p_payload->>'createdBy', ''), 'النظام');
    BEGIN
      IF v_req_id IS NOT NULL THEN
        SELECT * INTO v_existing FROM stock_adjustments WHERE organization_id = v_org_id AND client_request_id = v_req_id;
        IF FOUND THEN
          RETURN jsonb_build_object('success', true, 'idempotent', true, 'data', to_jsonb(v_existing));
        END IF;
      END IF;

      IF v_wh_id IS NULL THEN SELECT id INTO v_wh_id FROM warehouses WHERE organization_id = v_org_id ORDER BY is_default DESC, created_at ASC LIMIT 1; END IF;
      IF v_wh_id IS NULL THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'WAREHOUSE_REQUIRED'; END IF;
      IF v_reason = '' THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ADJUSTMENT_REASON_REQUIRED'; END IF;
      IF p_payload->'items' IS NULL OR jsonb_typeof(p_payload->'items') <> 'array' OR jsonb_array_length(p_payload->'items') = 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ADJUSTMENT_ITEMS_REQUIRED';
      END IF;

      PERFORM _erp_assert_open_period(v_org_id, v_date);
      IF v_branch_id IS NULL THEN SELECT id INTO v_branch_id FROM branches WHERE organization_id = v_org_id LIMIT 1; END IF;
      SELECT COALESCE(allow_negative_stock, FALSE) INTO v_allow_neg_stock FROM organizations WHERE id = v_org_id;

      -- 1) Sequence
      v_adj_num := _erp_resolve_doc_number(v_org_id, 'ADJ', v_fiscal_year, v_adj_num);

      -- 2) Lock products & product_warehouse_stock in ORDER BY product_id
      FOR v_req_line IN
        SELECT (x->>'productId')::uuid AS pid,
               COALESCE((x->>'countedQuantity')::numeric, (x->>'counted_quantity')::numeric) AS counted_q,
               (x->>'unitCost')::numeric AS req_cost
          FROM jsonb_array_elements(p_payload->'items') x
         WHERE NULLIF(x->>'productId', '') IS NOT NULL
         ORDER BY 1
      LOOP
        SELECT id, sku, name_ar, cost_price INTO v_prod_rec FROM products WHERE id = v_req_line.pid FOR UPDATE;
        IF NOT FOUND THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'PRODUCT_NOT_FOUND';
        END IF;
        INSERT INTO product_warehouse_stock (product_id, warehouse_id, quantity)
        VALUES (v_req_line.pid, v_wh_id, 0) ON CONFLICT (product_id, warehouse_id) DO NOTHING;
        SELECT COALESCE(quantity, 0) INTO v_sys_qty FROM product_warehouse_stock
         WHERE product_id = v_req_line.pid AND warehouse_id = v_wh_id FOR UPDATE;

        v_counted_qty := v_req_line.counted_q;
        IF v_counted_qty IS NULL THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_COUNTED_QTY';
        END IF;
        IF v_counted_qty < 0 AND NOT v_allow_neg_stock THEN
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'NEGATIVE_STOCK_BLOCKED',
            DETAIL = jsonb_build_object('productName', v_prod_rec.name_ar, 'countedQuantity', v_counted_qty)::text;
        END IF;

        v_diff_qty := ROUND((v_counted_qty - v_sys_qty)::numeric, 4);
        IF ABS(v_diff_qty) < 0.0001 THEN CONTINUE; END IF;

        v_unit_cost := ROUND(COALESCE(v_req_line.req_cost, v_prod_rec.cost_price, 0)::numeric, 2);
        v_tot_cost := ROUND((ABS(v_diff_qty) * v_unit_cost)::numeric, 2);

        v_line_rows := v_line_rows || jsonb_build_object(
          'id', gen_random_uuid(),
          'productId', v_prod_rec.id,
          'productName', v_prod_rec.name_ar,
          'sku', COALESCE(v_prod_rec.sku, ''),
          'systemQuantity', v_sys_qty,
          'countedQuantity', v_counted_qty,
          'differenceQuantity', v_diff_qty,
          'unitCost', v_unit_cost,
          'totalCost', v_tot_cost
        );
      END LOOP;

      IF jsonb_array_length(v_line_rows) = 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'NO_ADJUSTMENT_DIFFERENCE';
      END IF;

      INSERT INTO stock_adjustments (
        id, organization_id, branch_id, adjustment_number, date, warehouse_id, reason, status, notes, created_by, client_request_id
      ) VALUES (
        v_adj_id, v_org_id, v_branch_id, v_adj_num, v_date, v_wh_id, v_reason, 'posted', NULLIF(p_payload->>'notes', ''), v_actor_name, v_req_id
      ) RETURNING * INTO v_adj_rec;

      -- Ensure Inventory / Gain / Loss leaf accounts exist
      SELECT id, code, name_ar INTO v_inv_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['1103001', '1130'], 'assets');
      SELECT id, code, name_ar INTO v_gain_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['4201002', '4201001'], NULL);
      IF v_gain_acc.id IS NULL THEN
        SELECT id INTO v_parent_acc_id FROM accounts WHERE organization_id = v_org_id AND code IN ('4201','4200','42','4000','4') ORDER BY length(code) DESC LIMIT 1;
        INSERT INTO accounts (id, organization_id, code, name_ar, name_en, type, parent_id, level, balance, is_active)
        VALUES (gen_random_uuid(), v_org_id, '4201002', 'أرباح وفروق جرد المخزون', 'Inventory Adjustment Gains', 'revenue', v_parent_acc_id, 4, 0, true)
        RETURNING id, code, name_ar INTO v_gain_acc;
      END IF;
      SELECT id, code, name_ar INTO v_loss_acc FROM _erp_resolve_leaf_account(v_org_id, ARRAY['5203001'], NULL);
      IF v_loss_acc.id IS NULL THEN
        SELECT id INTO v_parent_acc_id FROM accounts WHERE organization_id = v_org_id AND code IN ('5203','5200','52','5000','5') ORDER BY length(code) DESC LIMIT 1;
        INSERT INTO accounts (id, organization_id, code, name_ar, name_en, type, parent_id, level, balance, is_active)
        VALUES (gen_random_uuid(), v_org_id, '5203001', 'خسائر وعجز وتلف المخزون', 'Inventory Shrinkage Losses', 'expense', v_parent_acc_id, 4, 0, true)
        RETURNING id, code, name_ar INTO v_loss_acc;
      END IF;

      IF v_inv_acc.id IS NULL OR v_gain_acc.id IS NULL OR v_loss_acc.id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'COA_ACCOUNTS_MISSING';
      END IF;

      FOR v_ln IN SELECT * FROM jsonb_array_elements(v_line_rows) LOOP
        INSERT INTO stock_adjustment_items (
          id, stock_adjustment_id, product_id, product_name, sku,
          system_quantity, counted_quantity, difference_quantity, unit_cost, total_cost
        ) VALUES (
          (v_ln->>'id')::uuid, v_adj_rec.id, (v_ln->>'productId')::uuid, v_ln->>'productName', v_ln->>'sku',
          (v_ln->>'systemQuantity')::numeric, (v_ln->>'countedQuantity')::numeric,
          (v_ln->>'differenceQuantity')::numeric, (v_ln->>'unitCost')::numeric, (v_ln->>'totalCost')::numeric
        );

        INSERT INTO stock_movements (
          id, organization_id, product_id, warehouse_id, movement_type, reference_id,
          reference_number, date, quantity, unit_cost, total_cost, balance_quantity, notes
        ) VALUES (
          gen_random_uuid(), v_org_id, (v_ln->>'productId')::uuid, v_wh_id, 'adjustment', v_adj_rec.id,
          v_adj_rec.adjustment_number, v_adj_rec.date, ROUND((v_ln->>'differenceQuantity')::numeric)::int,
          (v_ln->>'unitCost')::numeric,
          CASE WHEN (v_ln->>'differenceQuantity')::numeric >= 0 THEN (v_ln->>'totalCost')::numeric ELSE -(v_ln->>'totalCost')::numeric END,
          ROUND((v_ln->>'countedQuantity')::numeric)::int,
          '[ITEM:' || (v_ln->>'productId') || '] تسوية مخزنية ' || v_adj_rec.adjustment_number || ': ' || v_reason
        );

        UPDATE product_warehouse_stock
           SET quantity = ROUND((v_ln->>'countedQuantity')::numeric)::int
         WHERE product_id = (v_ln->>'productId')::uuid AND warehouse_id = v_wh_id;

        PERFORM _erp_recalc_kardex((v_ln->>'productId')::uuid, v_wh_id);

        IF (v_ln->>'totalCost')::numeric > 0 THEN
          v_total_dr := ROUND((v_total_dr + (v_ln->>'totalCost')::numeric)::numeric, 2);
          v_total_cr := ROUND((v_total_cr + (v_ln->>'totalCost')::numeric)::numeric, 2);
        END IF;
      END LOOP;

      IF v_total_dr > 0 THEN
        v_je_id := gen_random_uuid();
        INSERT INTO journal_entries (
          id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
          description, total_debit, total_credit, is_balanced, status, created_by
        ) VALUES (
          v_je_id, v_org_id, v_branch_id, 'JV-' || v_adj_rec.adjustment_number, v_adj_rec.date, 'adjustment', v_adj_rec.id,
          'قيد تسوية مخزنية رقم ' || v_adj_rec.adjustment_number || ': ' || v_reason,
          v_total_dr, v_total_cr, true, 'posted', v_actor_name
        );

        FOR v_ln IN SELECT * FROM jsonb_array_elements(v_line_rows) LOOP
          IF (v_ln->>'totalCost')::numeric <= 0 THEN CONTINUE; END IF;
          IF (v_ln->>'differenceQuantity')::numeric > 0 THEN
            INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
            VALUES
              (gen_random_uuid(), v_je_id, v_inv_acc.id, v_inv_acc.code, v_inv_acc.name_ar, (v_ln->>'totalCost')::numeric, 0,
               '[ITEM:' || (v_ln->>'productId') || '] زيادة جردية ' || v_adj_rec.adjustment_number || ' - ' || (v_ln->>'productName')),
              (gen_random_uuid(), v_je_id, v_gain_acc.id, v_gain_acc.code, v_gain_acc.name_ar, 0, (v_ln->>'totalCost')::numeric,
               '[ITEM:' || (v_ln->>'productId') || '] أرباح وفروق جرد ' || v_adj_rec.adjustment_number);
          ELSE
            INSERT INTO journal_lines (id, journal_entry_id, account_id, account_code, account_name, debit, credit, description)
            VALUES
              (gen_random_uuid(), v_je_id, v_loss_acc.id, v_loss_acc.code, v_loss_acc.name_ar, (v_ln->>'totalCost')::numeric, 0,
               '[ITEM:' || (v_ln->>'productId') || '] خسائر وعجز جرد ' || v_adj_rec.adjustment_number || ' - ' || (v_ln->>'productName')),
              (gen_random_uuid(), v_je_id, v_inv_acc.id, v_inv_acc.code, v_inv_acc.name_ar, 0, (v_ln->>'totalCost')::numeric,
               '[ITEM:' || (v_ln->>'productId') || '] تخفيض مخزون بالتسوية ' || v_adj_rec.adjustment_number);
          END IF;
        END LOOP;
        v_je_json := jsonb_build_object('id', v_je_id, 'entryNumber', 'JV-' || v_adj_rec.adjustment_number, 'totalDebit', v_total_dr, 'totalCredit', v_total_cr);
      END IF;

      PERFORM _erp_sync_balances(v_org_id);
      PERFORM _erp_write_audit_log(
        v_org_id, p_actor_user_id, v_actor_name, 'post', 'stock_adjustment', v_adj_rec.id::text,
        'مستند تسوية مخزون رقم ' || v_adj_rec.adjustment_number || ' (' || jsonb_array_length(v_line_rows)::text || ' أصناف) — ' || v_reason,
        NULL, to_jsonb(v_adj_rec) || jsonb_build_object('items', v_line_rows)
      );

      RETURN jsonb_build_object(
        'success', true,
        'data', jsonb_build_object(
          'id', v_adj_rec.id, 'organizationId', v_adj_rec.organization_id, 'branchId', v_adj_rec.branch_id,
          'adjustmentNumber', v_adj_rec.adjustment_number, 'date', v_adj_rec.date, 'warehouseId', v_adj_rec.warehouse_id,
          'reason', v_adj_rec.reason, 'status', v_adj_rec.status, 'notes', COALESCE(v_adj_rec.notes, ''),
          'items', v_line_rows, 'createdBy', COALESCE(v_adj_rec.created_by, ''), 'createdAt', v_adj_rec.created_at
        ),
        'journalEntry', v_je_json
      );
    END;
    $b$;
  $f$, v_schema, v_schema);

    FOREACH v_fn IN ARRAY ARRAY[
      '_erp_next_doc_number(uuid, varchar, int)',
      '_erp_resolve_doc_number(uuid, varchar, int, text)',
      'next_document_number(uuid, varchar, int)',
      'resolve_document_number(uuid, varchar, int, text)',
      'post_sales_invoice(jsonb, uuid)',
      'post_purchase_invoice(jsonb, uuid)',
      'post_cash_receipt(jsonb, uuid)',
      'post_cash_payment(jsonb, uuid)',
      'post_sales_return(jsonb, uuid)',
      'post_purchase_return(jsonb, uuid)',
      'post_stock_adjustment(jsonb, uuid)'
    ] LOOP
      EXECUTE format('REVOKE ALL ON FUNCTION %I.%s FROM PUBLIC', v_schema, v_fn);
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %I.%s FROM anon', v_schema, v_fn);
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %I.%s FROM authenticated', v_schema, v_fn);
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE format('GRANT EXECUTE ON FUNCTION %I.%s TO service_role', v_schema, v_fn);
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
        EXECUTE format('GRANT EXECUTE ON FUNCTION %I.%s TO postgres', v_schema, v_fn);
      END IF;
    END LOOP;
  END LOOP;
END $$;


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00015_fix_sync_treasury_balances.sql
-- -----------------------------------------------------------------------------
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


-- -----------------------------------------------------------------------------
-- BEGIN MIGRATION: 00016_sales_invoice_treasury_account.sql
-- -----------------------------------------------------------------------------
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
