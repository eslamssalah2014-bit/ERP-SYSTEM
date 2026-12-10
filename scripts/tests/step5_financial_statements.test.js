// Step 5 Test: Income Statement & Balance Sheet strictly read from GL,
// no clamping of negative COGS, actual item ending inventory + GL diff,
// and Balance Sheet invariant: Assets === Liabilities + Equity + Net Profit.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const ts = require("typescript");
const Module = require("module");

const ROOT = path.resolve(__dirname, "..", "..");
const srcRoot = path.join(ROOT, "src");

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith("@/")) {
    const base = path.join(srcRoot, request.slice(2));
    for (const ext of ["", ".ts", ".tsx", ".js", "/index.ts"]) {
      if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) {
        return base + ext;
      }
    }
  }
  if ((request.startsWith("./") || request.startsWith("../")) && parent?.filename) {
    const base = path.resolve(path.dirname(parent.filename), request);
    for (const ext of ["", ".ts", ".tsx", ".js", "/index.ts"]) {
      if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) {
        return base + ext;
      }
    }
  }
  return origResolve.call(this, request, parent, isMain, options);
};

require.extensions[".ts"] = function (mod, filename) {
  const src = fs.readFileSync(filename, "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
    },
    fileName: filename,
  });
  mod._compile(outputText, filename);
};

const { computeIncomeStatement, computeBalanceSheet } = require("../../src/lib/accounting-engine.ts");

function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`  PASS: ${msg}`);
}

const makeAcc = (id, code, nameAr, type, nature, parentId = undefined, level = 4) => ({
  id,
  organizationId: "org1",
  code,
  nameAr,
  nameEn: code,
  type,
  nature,
  parentId,
  level,
  balance: 0,
  isActive: true,
});

function run() {
  const accounts = [
    makeAcc("a-cash", "1101001", "الصندوق", "assets", "debit"),
    makeAcc("a-ar", "1102001", "العملاء", "assets", "debit"),
    makeAcc("a-inv", "1103001", "مخزون بضاعة تامة", "assets", "debit"),
    makeAcc("a-veh", "1201003", "سيارات", "assets", "debit"),
    makeAcc("a-dep", "1202002", "مجمع إهلاك سيارات", "assets", "credit"),
    makeAcc("a-ap", "2101001", "الموردون", "liabilities", "credit"),
    makeAcc("a-cap", "3101001", "رأس المال", "equity", "credit"),
    makeAcc("a-rev", "4101001", "مبيعات", "revenue", "credit"),
    makeAcc("a-cogs", "5101001", "تكلفة البضاعة المباعة", "expense", "debit"),
    makeAcc("a-exp", "5202001", "مصروفات إدارية", "expense", "debit"),
  ];

  // Scenario 1 (el-nour bug reproduction):
  // Purchase 3,600 + legacy credit COGS adjustment 22,500 => Assets = 26,100, AP = 3,600, COGS = -22,500 -> NetIncome = +22,500
  const elNourEntries = [
    {
      id: "je-pur",
      organizationId: "org1",
      branchId: "b1",
      entryNumber: "JV-PUR-01",
      date: "2026-10-10",
      referenceType: "purchase_invoice",
      description: "فاتورة شراء",
      totalDebit: 3600,
      totalCredit: 3600,
      isBalanced: true,
      status: "posted",
      createdBy: "admin",
      lines: [
        { id: "l1", accountId: "a-inv", accountCode: "1103001", accountName: "مخزون", debit: 3600, credit: 0 },
        { id: "l2", accountId: "a-ap", accountCode: "2101001", accountName: "موردون", debit: 0, credit: 3600 },
      ],
    },
    {
      id: "je-adj-legacy",
      organizationId: "org1",
      branchId: "b1",
      entryNumber: "JV-ADJ-0805",
      date: "2026-10-11",
      referenceType: "adjustment",
      description: "تسوية مخزون قديمة",
      totalDebit: 22500,
      totalCredit: 22500,
      isBalanced: true,
      status: "posted",
      createdBy: "admin",
      lines: [
        { id: "l3", accountId: "a-inv", accountCode: "1103001", accountName: "مخزون", debit: 22500, credit: 0 },
        { id: "l4", accountId: "a-cogs", accountCode: "5101001", accountName: "تكلفة البضاعة", debit: 0, credit: 22500 },
      ],
    },
  ];

  const inc1 = computeIncomeStatement(accounts, elNourEntries);
  const bs1 = computeBalanceSheet(accounts, elNourEntries);

  assert(inc1.totalCOGS === -22500, `Negative/credit COGS reflected accurately (-22500, got ${inc1.totalCOGS})`);
  assert(inc1.netIncome === 22500, `Income Statement netIncome = 22500 (got ${inc1.netIncome})`);
  assert(bs1.netIncome === inc1.netIncome, `Balance Sheet netIncome equals Income Statement netIncome (${bs1.netIncome})`);
  assert(bs1.totalAssets === 26100, `Assets = 26100 (got ${bs1.totalAssets})`);
  assert(bs1.totalLiabilitiesAndEquity === 26100, `Liabilities + Equity + NetIncome = 26100 (got ${bs1.totalLiabilitiesAndEquity})`);
  assert(bs1.isBalanced, "Scenario 1 Balance Sheet is balanced");

  // Scenario 2 (Zad periodic COGS ending inventory plug vs actual item stock value):
  const products = [
    {
      id: "p1",
      organizationId: "org1",
      sku: "SKU-1",
      nameAr: "صنف 1",
      nameEn: "Item 1",
      categoryId: "c1",
      unitId: "u1",
      costPrice: 100,
      sellingPrice: 150,
      taxRate: 14,
      minStockLevel: 5,
      status: "active",
      warehouseStock: { w1: 425.85 },
    },
  ];
  const zadEntries = [
    {
      id: "je-op",
      organizationId: "org1",
      branchId: "b1",
      entryNumber: "OPENING-2026",
      date: "2026-01-01",
      referenceType: "opening_entry",
      description: "قيد افتتاحي",
      totalDebit: 250000,
      totalCredit: 250000,
      isBalanced: true,
      status: "posted",
      createdBy: "admin",
      lines: [
        { id: "zl1", accountId: "a-inv", accountCode: "1103001", accountName: "مخزون", debit: 250000, credit: 0 },
        { id: "zl2", accountId: "a-cap", accountCode: "3101001", accountName: "رأس المال", debit: 0, credit: 250000 },
      ],
    },
    {
      id: "je-pur",
      organizationId: "org1",
      branchId: "b1",
      entryNumber: "JV-PUR-02",
      date: "2026-05-01",
      referenceType: "purchase_invoice",
      description: "مشتريات",
      totalDebit: 20000,
      totalCredit: 20000,
      isBalanced: true,
      status: "posted",
      createdBy: "admin",
      lines: [
        { id: "zl3", accountId: "a-inv", accountCode: "1103001", accountName: "مخزون", debit: 20000, credit: 0 },
        { id: "zl4", accountId: "a-ap", accountCode: "2101001", accountName: "موردون", debit: 0, credit: 20000 },
      ],
    },
    {
      id: "je-sal",
      organizationId: "org1",
      branchId: "b1",
      entryNumber: "JV-INV-01",
      date: "2026-06-01",
      referenceType: "sales_invoice",
      description: "مبيعات",
      totalDebit: 15000,
      totalCredit: 15000,
      isBalanced: true,
      status: "posted",
      createdBy: "admin",
      lines: [
        { id: "zl5", accountId: "a-cash", accountCode: "1101001", accountName: "صندوق", debit: 7500, credit: 0 },
        { id: "zl6", accountId: "a-rev", accountCode: "4101001", accountName: "مبيعات", debit: 0, credit: 7500 },
        { id: "zl7", accountId: "a-cogs", accountCode: "5101001", accountName: "تكلفة", debit: 3275, credit: 0 },
        { id: "zl8", accountId: "a-inv", accountCode: "1103001", accountName: "مخزون", debit: 0, credit: 3275 },
      ],
    },
    {
      id: "je-exp",
      organizationId: "org1",
      branchId: "b1",
      entryNumber: "JV-PAY-01",
      date: "2026-06-05",
      referenceType: "cash_payment",
      description: "مصروف",
      totalDebit: 1200,
      totalCredit: 1200,
      isBalanced: true,
      status: "posted",
      createdBy: "admin",
      lines: [
        { id: "zl9", accountId: "a-exp", accountCode: "5202001", accountName: "مصروفات", debit: 1200, credit: 0 },
        { id: "zl10", accountId: "a-cash", accountCode: "1101001", accountName: "صندوق", debit: 0, credit: 1200 },
      ],
    },
    {
      id: "je-depr",
      organizationId: "org1",
      branchId: "b1",
      entryNumber: "JV-DEP-01",
      date: "2026-06-30",
      referenceType: "asset_depreciation",
      description: "إهلاك",
      totalDebit: 500,
      totalCredit: 500,
      isBalanced: true,
      status: "posted",
      createdBy: "admin",
      lines: [
        { id: "zl11", accountId: "a-exp", accountCode: "5202001", accountName: "مصروفات", debit: 500, credit: 0 },
        { id: "zl12", accountId: "a-dep", accountCode: "1202002", accountName: "مجمع إهلاك", debit: 0, credit: 500 },
      ],
    },
  ];
  const purchInvs = [{ id: "pi1", subtotal: 20000 }];

  const inc2 = computeIncomeStatement(accounts, zadEntries, products, purchInvs, []);
  const bs2 = computeBalanceSheet(accounts, zadEntries);

  assert(
    Math.abs(inc2.closingInventoryValue - 42585) < 0.01,
    `Ending inventory comes from actual item stock (42585), NOT plug (got ${inc2.closingInventoryValue})`
  );
  assert(
    Math.abs(inc2.glInventoryBalance - 266725) < 0.01,
    `Exposes GL inventory balance 266725 (got ${inc2.glInventoryBalance})`
  );
  assert(
    Math.abs(inc2.inventoryGlDifference - (42585 - 266725)) < 0.01,
    `Exposes exact Inventory vs GL difference -224140 (got ${inc2.inventoryGlDifference})`
  );
  assert(
    Math.abs(bs2.totalAssets - bs2.totalLiabilitiesAndEquity) < 0.01 && bs2.isBalanced,
    `Full sequence with revenue, COGS, expense, contra-depreciation balances Assets === L + E + Profit (${bs2.totalAssets} === ${bs2.totalLiabilitiesAndEquity})`
  );
  assert(bs2.netIncome === inc2.netIncome, `BS netIncome (${bs2.netIncome}) === P&L netIncome (${inc2.netIncome})`);

  console.log("ALL STEP 5 TESTS PASSED");
}

run();
