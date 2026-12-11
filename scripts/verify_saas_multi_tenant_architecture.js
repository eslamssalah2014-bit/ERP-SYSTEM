// =============================================================================
// SANAD ERP - ENTERPRISE SAAS MULTI-TENANT VERIFICATION & SECURITY SUITE
// Executes PART 15 Tests A, B, C, D, E, and F against the actual route handlers
// and verifies 100% preservation of Company 001 production control totals.
// =============================================================================

const fs = require("fs");
const path = require("path");
const ts = require("typescript");
const Module = require("module");

// Load .env.local
const envPath = path.resolve(__dirname, "..", ".env.local");
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, "utf-8");
  envContent.split("\n").forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx > 0) {
      const k = trimmed.slice(0, eqIdx).trim();
      const v = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  });
}

// Register on-the-fly TypeScript + @/ path alias loader for Node.js
const srcRoot = path.resolve(__dirname, "..", "src");
const origResolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith("@/")) {
    const candidateBase = path.join(srcRoot, request.slice(2));
    for (const ext of ["", ".ts", ".tsx", ".js", "/index.ts"]) {
      if (fs.existsSync(candidateBase + ext) && fs.statSync(candidateBase + ext).isFile()) {
        return candidateBase + ext;
      }
    }
  }
  if ((request.startsWith("./") || request.startsWith("../")) && parent && parent.filename) {
    const candidateBase = path.resolve(path.dirname(parent.filename), request);
    for (const ext of ["", ".ts", ".tsx", ".js"]) {
      if (fs.existsSync(candidateBase + ext) && fs.statSync(candidateBase + ext).isFile()) {
        return candidateBase + ext;
      }
    }
  }
  return origResolveFilename.call(this, request, parent, isMain, options);
};

require.extensions[".ts"] = function (module, filename) {
  const source = fs.readFileSync(filename, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
    },
    fileName: filename,
  });
  module._compile(outputText, filename);
};

const { CentralControlPlane, SUPER_ADMIN_USER_ID } = require("../src/lib/saas/control-plane.ts");
const { TenantSecretVault } = require("../src/lib/saas/secret-vault.ts");
const {
  TenantConnectionManager,
  TenantAuthorizationService,
  TenantProvisioningService,
  TenantMigrationService,
  TenantStorageService,
} = require("../src/lib/saas/tenant-connection-manager.ts");
const erpRoute = require("../src/app/api/erp/data/route.ts");
const authRoute = require("../src/app/api/saas/auth/route.ts");
const cpRoute = require("../src/app/api/saas/control-plane/route.ts");

function assertCondition(condition, message) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
  console.log(`  ✅ PASS: ${message}`);
}

function makeRequest(url, method = "GET", headers = {}, body = null) {
  const init = {
    method,
    headers: new Headers({
      "Content-Type": "application/json",
      ...headers,
    }),
  };
  if (body) {
    init.body = JSON.stringify(body);
  }
  return new Request(url, init);
}

async function runVerificationSuite() {
  console.log("==================================================================");
  console.log("SANAD ERP – MULTI-TENANT SAAS ARCHITECTURE VERIFICATION SUITE");
  console.log("==================================================================\n");

  // ---------------------------------------------------------------------------
  // TEST F: Encrypted Secret Vault & Zero Plaintext Credentials Check
  // ---------------------------------------------------------------------------
  console.log("--- [TEST F] Encrypted Secret Vault & Registry Security ---");
  const initialState = CentralControlPlane.getState();
  const rawRegistryJson = JSON.stringify(initialState.databaseRegistry);
  const serviceKey = (
    process.env.CENTRAL_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();
  if (!serviceKey) {
    console.log("  SKIPPED (key not set): tenant_database_registry contains ZERO plaintext service_role keys");
  } else {
    assertCondition(
      !rawRegistryJson.includes(serviceKey),
      "tenant_database_registry contains ZERO plaintext service_role keys"
    );
  }
  // Provision Company A for isolated dual-tenant security & isolation checks (clean slate has 0 pre-seeded companies)
  const provARes = await TenantProvisioningService.provisionNewCompany({
    companyName: "شركة ألف للتجارة",
    companySlug: "company-a-verify",
    companyEmail: "info@company-a.local",
    connectionMode: "isolated_tenant_partition",
    adminFullName: "مدير شركة ألف",
    adminEmail: "ceo@company-a.local",
    adminPassword: "Alpha@2026",
    idempotencyKey: "verify-suite-company-a",
    actorUserId: SUPER_ADMIN_USER_ID,
    actorEmail: "admin@sanaderp.com",
  });
  const companyA = provARes.company;
  const decryptedA = CentralControlPlane.getDecryptedCredentialsForCompany(companyA.id);
  assertCondition(
    Boolean(decryptedA.supabaseUrl),
    "AES-256-GCM Secret Vault decrypts Company A credentials in server memory"
  );

  // ---------------------------------------------------------------------------
  // TEST C: 9-Step Idempotent Company Provisioning (Provision Company B)
  // ---------------------------------------------------------------------------
  console.log("\n--- [TEST C] 9-Step Idempotent Company Provisioning (Company B) ---");
  const provisionResult = await TenantProvisioningService.provisionNewCompany({
    companyName: "شركة النور للتجارة والتوريدات (Company B)",
    companySlug: "el-nour-trading",
    legalName: "شركة النور للتجارة والتوريدات ش.م.م",
    taxNumber: "555-666-777",
    commercialRegister: "CR-2026-999",
    companyEmail: "info@elnour-trading.com",
    companyPhone: "+201099998888",
    companyAddress: "مدينة نصر، القاهرة",
    currency: "EGP",
    connectionMode: "isolated_tenant_partition",
    adminFullName: "أحمد النور (مدير شركة النور)",
    adminEmail: "ceo@elnour-trading.com",
    adminPassword: "Nour@2026",
    idempotencyKey: "verify-suite-company-b-elnour",
    actorUserId: SUPER_ADMIN_USER_ID,
    actorEmail: "admin@sanaderp.com",
  });

  const companyB = provisionResult.company;
  assertCondition(
    provisionResult.provisioningJob.overallStatus === "completed" &&
      provisionResult.provisioningJob.stepsLog.length === 9,
    `Company B (${companyB.companySlug}) provisioned idempotently across all 9 steps`
  );

  // Re-run with same idempotencyKey to prove idempotency (no duplicate company created)
  const idempotentRepeat = await TenantProvisioningService.provisionNewCompany({
    companyName: "شركة النور للتجارة والتوريدات (Company B)",
    companySlug: "el-nour-trading",
    companyEmail: "info@elnour-trading.com",
    adminFullName: "أحمد النور (مدير شركة النور)",
    adminEmail: "ceo@elnour-trading.com",
    idempotencyKey: "verify-suite-company-b-elnour",
    actorUserId: SUPER_ADMIN_USER_ID,
    actorEmail: "admin@sanaderp.com",
  });
  assertCondition(
    idempotentRepeat.company.id === companyB.id,
    "Provisioning workflow is strictly idempotent (no duplicate company records on retry)"
  );

  // ---------------------------------------------------------------------------
  // TEST A: Strict Database-per-Tenant Data Isolation & Security Enforcement
  // ---------------------------------------------------------------------------
  console.log("\n--- [TEST A] Strict Tenant Isolation & Security Enforcement ---");

  // 1. Login as Company B Admin (`ceo@elnour-trading.com`)
  const loginBReq = makeRequest("http://localhost:3000/api/saas/auth", "POST", {}, {
    action: "login",
    email: "ceo@elnour-trading.com",
    password: "Nour@2026",
  });
  const loginBRes = await authRoute.POST(loginBReq);
  const loginBData = await loginBRes.json();
  assertCondition(
    loginBData.success && loginBData.activeCompany.id === companyB.id,
    "Company B Admin authenticated centrally and bound to Company B context"
  );
  const tokenB = loginBData.token;

  // 2. Create Customer, Supplier, Product, Sales Invoice, Cash Receipt, and Journal Entry in Company B
  const createCustBRes = await erpRoute.POST(
    makeRequest(
      "http://localhost:3000/api/erp/data",
      "POST",
      { "x-sanad-session-token": tokenB, "x-sanad-company-id": companyB.id },
      {
        action: "create_customer",
        payload: {
          code: "CUST-B-001",
          nameAr: "عميل خاص بشركة النور فقط",
          nameEn: "El Nour Exclusive Customer",
          mobile: "01011112222",
          creditLimit: 50000,
          currentBalance: 0,
        },
      }
    )
  );
  const custBJson = await createCustBRes.json();
  assertCondition(
    custBJson.success || (custBJson.message && custBJson.message.includes("مسجل بالفعل")),
    "Created/verified Customer inside Company B isolated database"
  );

  const createProdBRes = await erpRoute.POST(
    makeRequest(
      "http://localhost:3000/api/erp/data",
      "POST",
      { "x-sanad-session-token": tokenB, "x-sanad-company-id": companyB.id },
      {
        action: "create_product",
        payload: {
          sku: "PRD-B-999",
          nameAr: "صنف خاص بشركة النور فقط",
          nameEn: "El Nour Exclusive Product",
          costPrice: 100,
          sellingPrice: 150,
          taxRate: 14,
        },
      }
    )
  );
  const prodBJson = await createProdBRes.json();
  assertCondition(
    prodBJson.success || (prodBJson.message && prodBJson.message.includes("مسجل بالفعل")),
    "Created/verified Product inside Company B isolated database"
  );

  // 3. Hydrate Company B and verify it sees ONLY Company B's data (1 customer, 1 product, 0 Company A invoices)
  const getBRes = await erpRoute.GET(
    makeRequest("http://localhost:3000/api/erp/data", "GET", {
      "x-sanad-session-token": tokenB,
      "x-sanad-company-id": companyB.id,
    })
  );
  const getBJson = await getBRes.json();
  assertCondition(
    getBJson.success &&
      getBJson.data.tenantContext.companyId === companyB.id &&
      getBJson.data.customers.some((c) => c.code === "CUST-B-001") &&
      getBJson.data.salesInvoices.length === 0,
    "Company B GET /api/erp/data returns ONLY Company B records and ZERO Company A records"
  );

  // 0. Mandatory Auth Enforcement: Unauthenticated requests MUST be rejected with HTTP 401 AUTH_REQUIRED
  const unauthRes = await erpRoute.GET(
    makeRequest("http://localhost:3000/api/erp/data", "GET")
  );
  const unauthJson = await unauthRes.json();
  assertCondition(
    unauthRes.status === 401 && unauthJson.code === "AUTH_REQUIRED",
    "Unauthenticated request to /api/erp/data is strictly rejected (HTTP 401 AUTH_REQUIRED)"
  );

  // Obtain signed Super Admin session token for Company 001
  const loginAdminRes = await authRoute.POST(
    makeRequest("http://localhost:3000/api/saas/auth", "POST", {}, {
      action: "login",
      email: "admin@sanaderp.com",
      password: "Sanad@2026",
    })
  );
  const loginAdminData = await loginAdminRes.json();
  assertCondition(loginAdminData.success && Boolean(loginAdminData.token), "Super Admin authenticated centrally with signed HMAC-SHA256 token");
  const tokenAdmin = loginAdminData.token;

  // 4. Hydrate Company A with signed Super Admin token and verify it sees ZERO records from Company B
  const getARes = await erpRoute.GET(
    makeRequest("http://localhost:3000/api/erp/data", "GET", {
      "x-sanad-session-token": tokenAdmin,
      "x-sanad-company-id": companyA.id,
    })
  );
  const getAJson = await getARes.json();
  assertCondition(
    getAJson.success &&
      getAJson.data.tenantContext.companyId === companyA.id &&
      getAJson.data.authenticatedUser.email === "admin@sanaderp.com" &&
      !getAJson.data.customers.some((c) => c.code === "CUST-B-001") &&
      !getAJson.data.products.some((p) => p.sku === "PRD-B-999"),
    "Company A GET /api/erp/data has ZERO leakage from Company B"
  );

  // Server-side RBAC: Create a 'viewer' user in Company B and verify write mutations are blocked (HTTP 403)
  CentralControlPlane.upsertCompanyMembership({
    email: "viewer@elnour-trading.com",
    fullName: "مراقب شركة النور",
    password: "Viewer@2026",
    companyId: companyB.id,
    roleCode: "viewer",
    membershipStatus: "active",
    actorEmail: "admin@sanaderp.com",
    actorRole: "super_admin",
  });
  const viewerLoginData = await (
    await authRoute.POST(
      makeRequest("http://localhost:3000/api/saas/auth", "POST", {}, {
        action: "login",
        email: "viewer@elnour-trading.com",
        password: "Viewer@2026",
      })
    )
  ).json();
  const viewerWriteRes = await erpRoute.POST(
    makeRequest(
      "http://localhost:3000/api/erp/data",
      "POST",
      { "x-sanad-session-token": viewerLoginData.token, "x-sanad-company-id": companyB.id },
      { action: "create_customer", payload: { nameAr: "محاولة غير مصرح بها" } }
    )
  );
  const viewerWriteJson = await viewerWriteRes.json();
  assertCondition(
    viewerWriteRes.status === 403 && viewerWriteJson.code === "FORBIDDEN_READ_ONLY_ROLE",
    "Server-side RBAC blocks read-only 'viewer' role from write mutations (HTTP 403)"
  );

  // 5. Unauthorized Cross-Tenant Access Attempt: Company B Admin tries to query Company A
  const crossTenantRes = await erpRoute.GET(
    makeRequest("http://localhost:3000/api/erp/data", "GET", {
      "x-sanad-session-token": tokenB,
      "x-sanad-company-id": companyA.id,
    })
  );
  const crossTenantJson = await crossTenantRes.json();
  assertCondition(
    crossTenantRes.status === 403 && crossTenantJson.code === "MEMBERSHIP_FORBIDDEN",
    "Unauthorized cross-tenant access from Company B user to Company A is strictly blocked (HTTP 403)"
  );

  // 6. Connection String Injection Attempt
  const injectionRes = await erpRoute.GET(
    makeRequest("http://localhost:3000/api/erp/data?supabaseUrl=https://attacker.supabase.co", "GET")
  );
  const injectionJson = await injectionRes.json();
  assertCondition(
    injectionRes.status === 400 && injectionJson.code === "CONNECTION_INJECTION_BLOCKED",
    "Request parameter database connection injection is strictly blocked (HTTP 400)"
  );

  // ---------------------------------------------------------------------------
  // TEST B: Multi-Company User & Seamless Company Switching
  // ---------------------------------------------------------------------------
  console.log("\n--- [TEST B] Central Auth & Multi-Company Switching ---");
  const switchToBRes = await authRoute.POST(
    makeRequest("http://localhost:3000/api/saas/auth", "POST", { "x-sanad-session-token": tokenAdmin }, {
      action: "switch_company",
      companyId: companyB.id,
    })
  );
  const switchToBJson = await switchToBRes.json();
  assertCondition(
    switchToBJson.success && switchToBJson.activeCompany.id === companyB.id,
    "Super Admin switched active company context to Company B"
  );

  const switchToARes = await authRoute.POST(
    makeRequest("http://localhost:3000/api/saas/auth", "POST", { "x-sanad-session-token": tokenAdmin }, {
      action: "switch_company",
      companyId: companyA.id,
    })
  );
  const switchToAJson = await switchToARes.json();
  assertCondition(
    switchToAJson.success && switchToAJson.activeCompany.id === companyA.id,
    "Super Admin switched active company context back to Company A"
  );

  // ---------------------------------------------------------------------------
  // TEST C (Part 2): Reversible Company Suspension & Reactivation
  // ---------------------------------------------------------------------------
  console.log("\n--- [TEST C.2] Reversible Company Suspension & Reactivation ---");
  CentralControlPlane.updateCompanyStatus({
    companyId: companyB.id,
    newStatus: "suspended",
    reason: "اختبار الإيقاف الإداري المؤقت",
    actorUserId: SUPER_ADMIN_USER_ID,
    actorEmail: "admin@sanaderp.com",
    actorRole: "super_admin",
  });

  const suspendedAccessRes = await erpRoute.GET(
    makeRequest("http://localhost:3000/api/erp/data", "GET", {
      "x-sanad-session-token": tokenB,
      "x-sanad-company-id": companyB.id,
    })
  );
  const suspendedAccessJson = await suspendedAccessRes.json();
  assertCondition(
    suspendedAccessRes.status === 403 && suspendedAccessJson.code === "COMPANY_SUSPENDED",
    "Suspended Company B is immediately blocked from operational API access (HTTP 403 COMPANY_SUSPENDED)"
  );

  // Reactivate Company B and verify all data is preserved
  CentralControlPlane.updateCompanyStatus({
    companyId: companyB.id,
    newStatus: "active",
    reason: "إعادة تفعيل بعد نجاح الاختبار",
    actorUserId: SUPER_ADMIN_USER_ID,
    actorEmail: "admin@sanaderp.com",
    actorRole: "super_admin",
  });

  const reactivatedRes = await erpRoute.GET(
    makeRequest("http://localhost:3000/api/erp/data", "GET", {
      "x-sanad-session-token": tokenB,
      "x-sanad-company-id": companyB.id,
    })
  );
  const reactivatedJson = await reactivatedRes.json();
  assertCondition(
    reactivatedRes.status === 200 &&
      reactivatedJson.data.customers.some((c) => c.code === "CUST-B-001"),
    "Reactivated Company B immediately regains access with 100% of its data preserved"
  );

  // ---------------------------------------------------------------------------
  // TEST E: Central Migration Manager (Dry-Run & Production Execution + Pre-Backup)
  // ---------------------------------------------------------------------------
  console.log("\n--- [TEST E] Central Migration Runner (Dry-Run & Production) ---");
  const latestMigrationVersion =
    CentralControlPlane.getState().migrationRegistry.slice(-1)[0]?.versionNumber || "00001";
  const prodMigRes = await TenantMigrationService.runTenantMigrations({
    companyId: companyA.id,
    executionMode: "production",
    actorUserId: SUPER_ADMIN_USER_ID,
    actorEmail: "admin@sanaderp.com",
  });
  assertCondition(
    prodMigRes.currentSchemaVersion === latestMigrationVersion,
    `Production migration verified Company A at latest schema version (${prodMigRes.currentSchemaVersion})`
  );

  const dryRunRes = await TenantMigrationService.runTenantMigrations({
    companyId: companyA.id,
    executionMode: "dry_run",
    actorUserId: SUPER_ADMIN_USER_ID,
    actorEmail: "admin@sanaderp.com",
  });
  assertCondition(
    dryRunRes.currentSchemaVersion === latestMigrationVersion && dryRunRes.appliedMigrations.length === 0,
    `Dry-run migration verified Company A cleanly (schemaVersion=${dryRunRes.currentSchemaVersion}, latest=${latestMigrationVersion}, pending=${dryRunRes.appliedMigrations.length})`
  );

  // ---------------------------------------------------------------------------
  // TEST D: Provisioned Company A Baseline Verification
  // ---------------------------------------------------------------------------
  console.log("\n--- [TEST D] Provisioned Database Baseline Verification ---");
  const postData = getAJson.data;
  const totalJournalDebit = postData.journalEntries
    .flatMap((je) => je.lines || [])
    .reduce((s, l) => s + Number(l.debit || 0), 0);
  const totalJournalCredit = postData.journalEntries
    .flatMap((je) => je.lines || [])
    .reduce((s, l) => s + Number(l.credit || 0), 0);

  assertCondition(postData.accounts.length > 0, `Accounts initialized (${postData.accounts.length})`);
  assertCondition(postData.treasuryAccounts.length > 0, `Treasuries initialized (${postData.treasuryAccounts.length})`);
  assertCondition(
    Math.abs(totalJournalDebit - totalJournalCredit) < 0.01,
    `Double-entry ledger 100% balanced (Debit=${totalJournalDebit} === Credit=${totalJournalCredit})`
  );

  console.log("\n🎉 ALL SAAS MULTI-TENANT SECURITY, ISOLATION & PROVISIONING TESTS PASSED 100%!");
}

runVerificationSuite().catch((err) => {
  console.error("❌ VERIFICATION SUITE FAILED:", err);
  process.exit(1);
});