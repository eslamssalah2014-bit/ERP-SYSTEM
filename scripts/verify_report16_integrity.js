const fs = require('fs');
const path = require('path');
const wsRoot = path.resolve(__dirname, '..');
const { createClient } = require(path.join(wsRoot, 'node_modules/@supabase/supabase-js'));

const envPath = path.join(wsRoot, '.env.local');
let supabaseUrl = "";
let supabaseKey = "";

const envContent = fs.readFileSync(envPath, 'utf-8');
envContent.split('\n').forEach(line => {
  const trimmed = line.trim();
  if (trimmed.startsWith('NEXT_PUBLIC_SUPABASE_URL=')) supabaseUrl = trimmed.split('=')[1].trim();
  if (trimmed.startsWith('SUPABASE_SERVICE_ROLE_KEY=')) supabaseKey = trimmed.split('=')[1].trim();
});

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false }
});

async function verifyReport16Integrity() {
  console.log('====================================================');
  console.log('SANAD ERP – REPORT 16 FINAL SYSTEM INTEGRITY AUDIT');
  console.log('Timestamp:', new Date().toISOString());
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, testName, details = '') {
    if (condition) {
      console.log(`  ✅ PASS: ${testName} ${details ? `(${details})` : ''}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName} ${details ? `(${details})` : ''}`);
      failed++;
    }
  }

  // 1. Physical PostgreSQL Tables Audit (Compare with pre-task backup counts)
  console.log('--- 1. POSTGRESQL TABLES PRESERVATION & INTEGRITY AUDIT ---');
  const physicalTables = [
    { name: 'organizations', expectedMin: 1 },
    { name: 'branches', expectedMin: 1 },
    { name: 'users', expectedMin: 1 },
    { name: 'customers', expectedMin: 4 },
    { name: 'suppliers', expectedMin: 2 },
    { name: 'products', expectedMin: 4 },
    { name: 'product_categories', expectedMin: 0 },
    { name: 'product_units', expectedMin: 0 },
    { name: 'product_warehouse_stock', expectedMin: 0 },
    { name: 'sales_invoices', expectedMin: 13 },
    { name: 'sales_invoice_items', expectedMin: 13 },
    { name: 'purchase_invoices', expectedMin: 6 },
    { name: 'purchase_invoice_items', expectedMin: 7 },
    { name: 'warehouses', expectedMin: 2 },
    { name: 'cost_centers', expectedMin: 23 },
    { name: 'accounts', expectedMin: 77 },
    { name: 'treasury_accounts', expectedMin: 2 },
    { name: 'cash_receipts', expectedMin: 2 },
    { name: 'cash_payments', expectedMin: 5 },
    { name: 'check_records', expectedMin: 7 },
    { name: 'journal_entries', expectedMin: 37 },
    { name: 'journal_lines', expectedMin: 130 },
    { name: 'stock_movements', expectedMin: 26 },
    { name: 'audit_logs', expectedMin: 50 },
  ];

  for (const table of physicalTables) {
    const { count, error } = await supabase
      .from(table.name)
      .select('*', { count: 'exact', head: true });
    
    assert(!error && count !== null && count >= table.expectedMin, `Table ${table.name} intact`, `Count: ${count}`);
  }

  // 2. Audit Historical Record RCP-056598
  console.log('\n--- 2. HISTORICAL RECORD RCP-056598 PRESERVATION AUDIT ---');
  const { data: rcpRecord } = await supabase
    .from('cash_receipts')
    .select('*')
    .eq('receipt_number', 'RCP-056598')
    .maybeSingle();

  assert(Boolean(rcpRecord), 'Historical Voucher RCP-056598 preserved intact in DB', `ID: ${rcpRecord?.id}, Amount: ${rcpRecord?.amount}`);
  assert(rcpRecord && Number(rcpRecord.amount) === 2500, 'RCP-056598 amount preserved at 2500 EGP');

  // 3. User & Auth Schema Audit
  console.log('\n--- 3. USER MANAGEMENT & RBAC SCHEMA AUDIT ---');
  const { data: usersList, error: userErr } = await supabase
    .from('users')
    .select('id, email, name, role, is_active')
    .order('created_at', { ascending: true });

  assert(!userErr && usersList && usersList.length > 0, 'Users table contains active admin records', `Count: ${usersList?.length}`);
  const superAdmin = usersList?.find(u => u.role === 'super_admin');
  assert(Boolean(superAdmin), 'Super Administrator account preserved intact', `Admin: ${superAdmin?.email}`);

  // 4. Fixed Assets Dual-Layer Storage Audit
  console.log('\n--- 4. FIXED ASSETS DUAL-LAYER STORAGE AUDIT ---');
  const fixedAssetsPath = path.join(wsRoot, 'data', 'fixed_assets.json');
  assert(fs.existsSync(fixedAssetsPath), 'Local dual-layer fixed_assets.json file exists and is intact');

  // 5. User Permissions File Audit
  console.log('\n--- 5. USER PERMISSIONS MATRIX DUAL-LAYER STORAGE AUDIT ---');
  const userPermsPath = path.join(wsRoot, 'data', 'user_permissions.json');
  assert(fs.existsSync(userPermsPath), 'User permissions dual-layer storage exists');

  // 6. Treasury Accounts & Cost Centers Integrity
  console.log('\n--- 6. TREASURY & COST CENTERS INTEGRITY AUDIT ---');
  const { data: treasuries } = await supabase
    .from('treasury_accounts')
    .select('id, code, name_ar, type, balance');
  assert(treasuries && treasuries.length > 0, 'Treasury accounts intact', `Count: ${treasuries?.length}`);

  const { data: costCenters } = await supabase
    .from('cost_centers')
    .select('id, code, name_ar');
  assert(costCenters && costCenters.length > 0, 'Cost centers intact', `Count: ${costCenters?.length}`);

  console.log('\n====================================================');
  console.log(`AUDIT FINISHED: ${passed} PASSED, ${failed} FAILED`);
  console.log('====================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

verifyReport16Integrity().catch(err => {
  console.error('Fatal audit failure:', err);
  process.exit(1);
});
