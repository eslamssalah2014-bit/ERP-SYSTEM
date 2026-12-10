import { stripTaggedJson } from "@/lib/money";
import { fetchAllBalancesFromLedger } from "@/lib/server/ledger-balances";
import { fetchVoucherAllocationsMap, stripAllocTagFromNotes } from "@/lib/server/posting-validators";

export interface ModuleQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  invoiceType?: string;
  customerId?: string;
  supplierId?: string;
  categoryId?: string;
  productId?: string;
  warehouseId?: string;
  treasuryAccountId?: string;
  type?: string;
  user?: string;
  entityType?: string;
  action?: string;
  referenceType?: string;
  movementType?: string;
  dateFrom?: string;
  dateTo?: string;
  filter?: string;
}

export interface ModuleQueryResult<T = any> {
  module: string;
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  summary?: Record<string, any>;
}

const INTERNAL_AUDIT_ENTITY_TYPES = new Set([
  "fixed_asset_record",
  "depreciation_setting_record",
  "user_permissions_matrix",
  "pos_shift_record",
  "tenant_business_policies",
]);

function parseAllocations(notes?: string) {
  if (!notes) return undefined;
  const m = String(notes).match(/\[ALLOC:([^\]]+)\]/);
  if (!m) return undefined;
  try {
    const parsed = JSON.parse(m[1]);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function parsePosPayMeta(notes?: string) {
  const result: {
    paymentMethod?: string;
    treasuryAccountId?: string;
    paymentSplits?: any[];
  } = {};
  if (!notes) return result;
  const pm = String(notes).match(/\[POS_PM:([^\]]+)\]/);
  if (pm) result.paymentMethod = pm[1];
  const tr = String(notes).match(/\[POS_TR:([^\]]+)\]/);
  if (tr) result.treasuryAccountId = tr[1];
  const sp = String(notes).match(/\[POS_SPLITS:([^\]]+)\]/);
  if (sp) {
    try {
      const parsed = JSON.parse(sp[1]);
      if (Array.isArray(parsed)) result.paymentSplits = parsed;
    } catch {
      // ignore
    }
  }
  return result;
}

function cleanInvoiceNotes(notes?: string) {
  if (!notes) return "";
  return stripTaggedJson(String(notes), "POSPAY")
    .replace(/\[TYPE:[^\]]+\]/g, "")
    .replace(/\[DISC:[^\]]+\]/g, "")
    .replace(/\[POS_PM:[^\]]+\]/g, "")
    .replace(/\[POS_TR:[^\]]+\]/g, "")
    .replace(/\[POS_SPLITS:[^\]]+\]/g, "")
    .replace(/\[SHIFT:[^\]]+\]/g, "")
    .trim();
}

export function parseModuleQueryParams(url: URL): ModuleQueryParams {
  const rawPage = Number(url.searchParams.get("page") || 1);
  const rawLimit = Number(url.searchParams.get("limit") || 25);
  return {
    page: Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1,
    limit: Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 200) : 25,
    search: (url.searchParams.get("search") || "").trim(),
    status: url.searchParams.get("status") || "",
    invoiceType: url.searchParams.get("invoiceType") || "",
    customerId: url.searchParams.get("customerId") || "",
    supplierId: url.searchParams.get("supplierId") || "",
    categoryId: url.searchParams.get("categoryId") || "",
    productId: url.searchParams.get("productId") || "",
    warehouseId: url.searchParams.get("warehouseId") || "",
    treasuryAccountId: url.searchParams.get("treasuryAccountId") || "",
    type: url.searchParams.get("type") || "",
    user: url.searchParams.get("user") || "",
    entityType: url.searchParams.get("entityType") || "",
    action: url.searchParams.get("action") || "",
    referenceType: url.searchParams.get("referenceType") || "",
    movementType: url.searchParams.get("movementType") || "",
    dateFrom: url.searchParams.get("dateFrom") || "",
    dateTo: url.searchParams.get("dateTo") || "",
    filter: url.searchParams.get("filter") || "",
  };
}

function paginateRows<T>(rows: T[], page: number, limit: number) {
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * limit;
  return {
    items: rows.slice(start, start + limit),
    pagination: { page: safePage, limit, total, totalPages },
  };
}

export async function queryERPModule(
  supabase: any,
  moduleName: string,
  params: ModuleQueryParams
): Promise<ModuleQueryResult> {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(Math.max(1, params.limit || 25), 200);
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  const search = (params.search || "").trim();
  const qLower = search.toLowerCase();

  switch (moduleName) {
    case "sales_invoices": {
      let query = supabase.from("sales_invoices").select("*", { count: "exact" }).order("date", { ascending: false }).order("created_at", { ascending: false });
      if (params.status && params.status !== "all") query = query.eq("status", params.status);
      if (params.customerId && params.customerId !== "all") query = query.eq("customer_id", params.customerId);
      if (params.dateFrom) query = query.gte("date", params.dateFrom);
      if (params.dateTo) query = query.lte("date", params.dateTo);
      if (search) query = query.or(`invoice_number.ilike.%${search}%,customer_name.ilike.%${search}%`);

      // When filtering by derived invoiceType (quotation vs tax_invoice stored in column or [TYPE:...] notes), filter safely
      if (params.invoiceType && params.invoiceType !== "all") {
        const { data: allInvRows, error } = await query;
        if (error) throw error;
        const filtered = (allInvRows || []).filter((inv: any) => {
          const rawNotes = inv.notes || "";
          let t = inv.invoice_type || (inv.invoice_number?.startsWith("QUOT-") ? "quotation" : "tax_invoice");
          if (rawNotes.includes("[TYPE:quotation]")) t = "quotation";
          if (rawNotes.includes("[TYPE:tax_invoice]")) t = "tax_invoice";
          return t === params.invoiceType;
        });
        const paged = paginateRows(filtered, page, limit);
        const ids = paged.items.map((r: any) => r.id);
        const itemsRes = ids.length > 0 ? await supabase.from("sales_invoice_items").select("*").in("invoice_id", ids) : { data: [] };
        const itemsByInv = new Map<string, any[]>();
        for (const it of itemsRes.data || []) {
          const list = itemsByInv.get(it.invoice_id) || [];
          list.push({
            id: it.id, productId: it.product_id, productName: it.product_name, sku: it.sku || "",
            quantity: Number(it.quantity) || 0, unitPrice: Number(it.unit_price) || 0,
            taxRate: Number(it.tax_rate) || 0, taxAmount: Number(it.tax_amount) || 0,
            discount: Number(it.discount) || 0, total: Number(it.total) || 0,
          });
          itemsByInv.set(it.invoice_id, list);
        }
        return {
          module: moduleName,
          items: paged.items.map((inv: any) => mapSalesRow(inv, itemsByInv.get(inv.id) || [])),
          pagination: paged.pagination,
        };
      }

      const { data: rows, count, error } = await query.range(from, to);
      if (error) throw error;
      const list = rows || [];
      const ids = list.map((r: any) => r.id);
      const itemsRes = ids.length > 0 ? await supabase.from("sales_invoice_items").select("*").in("invoice_id", ids) : { data: [] };
      const itemsByInv = new Map<string, any[]>();
      for (const it of itemsRes.data || []) {
        const arr = itemsByInv.get(it.invoice_id) || [];
        arr.push({
          id: it.id, productId: it.product_id, productName: it.product_name, sku: it.sku || "",
          quantity: Number(it.quantity) || 0, unitPrice: Number(it.unit_price) || 0,
          taxRate: Number(it.tax_rate) || 0, taxAmount: Number(it.tax_amount) || 0,
          discount: Number(it.discount) || 0, total: Number(it.total) || 0,
        });
        itemsByInv.set(it.invoice_id, arr);
      }
      const total = typeof count === "number" ? count : list.length;
      return {
        module: moduleName,
        items: list.map((inv: any) => mapSalesRow(inv, itemsByInv.get(inv.id) || [])),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }

    case "purchase_invoices": {
      let query = supabase.from("purchase_invoices").select("*", { count: "exact" }).order("date", { ascending: false }).order("created_at", { ascending: false });
      if (params.status && params.status !== "all") query = query.eq("status", params.status);
      if (params.supplierId && params.supplierId !== "all") query = query.eq("supplier_id", params.supplierId);
      if (params.dateFrom) query = query.gte("date", params.dateFrom);
      if (params.dateTo) query = query.lte("date", params.dateTo);
      if (search) query = query.or(`invoice_number.ilike.%${search}%,supplier_name.ilike.%${search}%`);

      if (params.invoiceType && params.invoiceType !== "all") {
        const { data: allRows, error } = await query;
        if (error) throw error;
        const filtered = (allRows || []).filter((inv: any) => {
          const rawNotes = inv.notes || "";
          let t = inv.invoice_type || (inv.invoice_number?.startsWith("PO-") ? "purchase_order" : "purchase_invoice");
          if (rawNotes.includes("[TYPE:purchase_order]")) t = "purchase_order";
          if (rawNotes.includes("[TYPE:purchase_invoice]")) t = "purchase_invoice";
          return t === params.invoiceType;
        });
        const paged = paginateRows(filtered, page, limit);
        const ids = paged.items.map((r: any) => r.id);
        const itemsRes = ids.length > 0 ? await supabase.from("purchase_invoice_items").select("*").in("invoice_id", ids) : { data: [] };
        const itemsByInv = new Map<string, any[]>();
        for (const it of itemsRes.data || []) {
          const arr = itemsByInv.get(it.invoice_id) || [];
          arr.push({
            id: it.id, productId: it.product_id, productName: it.product_name, sku: it.sku || "",
            quantity: Number(it.quantity) || 0, unitPrice: Number(it.unit_price) || 0,
            taxRate: Number(it.tax_rate) || 0, taxAmount: Number(it.tax_amount) || 0,
            discount: Number(it.discount) || 0, total: Number(it.total) || 0,
          });
          itemsByInv.set(it.invoice_id, arr);
        }
        return {
          module: moduleName,
          items: paged.items.map((inv: any) => mapPurchaseRow(inv, itemsByInv.get(inv.id) || [])),
          pagination: paged.pagination,
        };
      }

      const { data: rows, count, error } = await query.range(from, to);
      if (error) throw error;
      const list = rows || [];
      const ids = list.map((r: any) => r.id);
      const itemsRes = ids.length > 0 ? await supabase.from("purchase_invoice_items").select("*").in("invoice_id", ids) : { data: [] };
      const itemsByInv = new Map<string, any[]>();
      for (const it of itemsRes.data || []) {
        const arr = itemsByInv.get(it.invoice_id) || [];
        arr.push({
          id: it.id, productId: it.product_id, productName: it.product_name, sku: it.sku || "",
          quantity: Number(it.quantity) || 0, unitPrice: Number(it.unit_price) || 0,
          taxRate: Number(it.tax_rate) || 0, taxAmount: Number(it.tax_amount) || 0,
          discount: Number(it.discount) || 0, total: Number(it.total) || 0,
        });
        itemsByInv.set(it.invoice_id, arr);
      }
      const total = typeof count === "number" ? count : list.length;
      return {
        module: moduleName,
        items: list.map((inv: any) => mapPurchaseRow(inv, itemsByInv.get(inv.id) || [])),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }

    case "products": {
      let query = supabase.from("products").select("*", { count: "exact" }).order("created_at", { ascending: false });
      if (params.categoryId && params.categoryId !== "all") query = query.eq("category_id", params.categoryId);
      if (params.status && params.status !== "all") query = query.eq("status", params.status);
      if (search) query = query.or(`sku.ilike.%${search}%,name_ar.ilike.%${search}%,name_en.ilike.%${search}%,barcode.ilike.%${search}%`);

      const needsStockFilter = params.filter === "low_stock" || params.filter === "negative_stock";
      if (needsStockFilter) {
        const [{ data: allProds, error }, { data: stockRows }] = await Promise.all([
          query,
          supabase.from("product_warehouse_stock").select("*"),
        ]);
        if (error) throw error;
        const stockMap = new Map<string, { [whId: string]: number }>();
        for (const s of stockRows || []) {
          const cur = stockMap.get(s.product_id) || {};
          cur[s.warehouse_id] = Number(s.quantity) || 0;
          stockMap.set(s.product_id, cur);
        }
        const filtered = (allProds || []).filter((p: any) => {
          const ws = stockMap.get(p.id) || {};
          const totalQty = Object.values(ws).reduce((sum, q) => sum + q, 0);
          if (params.filter === "negative_stock") return totalQty < 0;
          return totalQty <= (Number(p.min_stock_level) || 5);
        });
        const paged = paginateRows(filtered, page, limit);
        return {
          module: moduleName,
          items: paged.items.map((p: any) => mapProductRow(p, stockMap.get(p.id) || {})),
          pagination: paged.pagination,
        };
      }

      const { data: rows, count, error } = await query.range(from, to);
      if (error) throw error;
      const list = rows || [];
      const ids = list.map((p: any) => p.id);
      const stockRes = ids.length > 0 ? await supabase.from("product_warehouse_stock").select("*").in("product_id", ids) : { data: [] };
      const stockMap = new Map<string, { [whId: string]: number }>();
      for (const s of stockRes.data || []) {
        const cur = stockMap.get(s.product_id) || {};
        cur[s.warehouse_id] = Number(s.quantity) || 0;
        stockMap.set(s.product_id, cur);
      }
      const total = typeof count === "number" ? count : list.length;
      return {
        module: moduleName,
        items: list.map((p: any) => mapProductRow(p, stockMap.get(p.id) || {})),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }

    case "customers": {
      let query = supabase.from("customers").select("*", { count: "exact" }).order("created_at", { ascending: false });
      if (params.status && params.status !== "all") query = query.eq("status", params.status);
      if (params.categoryId && params.categoryId !== "all") query = query.eq("category_id", params.categoryId);
      if (search) query = query.or(`code.ilike.%${search}%,name_ar.ilike.%${search}%,mobile.ilike.%${search}%`);

      const [{ data: rows, count, error }, ledger] = await Promise.all([
        query.range(from, to),
        fetchAllBalancesFromLedger(supabase),
      ]);
      if (error) throw error;
      const list = rows || [];
      const total = typeof count === "number" ? count : list.length;
      return {
        module: moduleName,
        items: list.map((c: any) => ({
          id: c.id,
          organizationId: c.organization_id,
          code: c.code,
          nameAr: c.name_ar,
          nameEn: c.name_en || c.name_ar,
          mobile: c.mobile || "",
          email: c.email || "",
          address: c.address || "",
          city: c.city || "",
          taxNumber: c.tax_number || "",
          commercialRegister: c.commercial_register || "",
          creditLimit: Number(c.credit_limit) || 0,
          paymentTermsDays: Number(c.payment_terms_days) || 30,
          openingBalance: Number(c.opening_balance) || 0,
          currentBalance: ledger.customerBalances[c.id] ?? (Number(c.current_balance) || 0),
          categoryId: c.category_id || undefined,
          status: c.status || "active",
        })),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }

    case "suppliers": {
      let query = supabase.from("suppliers").select("*", { count: "exact" }).order("created_at", { ascending: false });
      if (params.status && params.status !== "all") query = query.eq("status", params.status);
      if (search) query = query.or(`code.ilike.%${search}%,name_ar.ilike.%${search}%,mobile.ilike.%${search}%`);

      const [{ data: rows, count, error }, ledger] = await Promise.all([
        query.range(from, to),
        fetchAllBalancesFromLedger(supabase),
      ]);
      if (error) throw error;
      const list = rows || [];
      const total = typeof count === "number" ? count : list.length;
      return {
        module: moduleName,
        items: list.map((s: any) => ({
          id: s.id,
          organizationId: s.organization_id,
          code: s.code,
          nameAr: s.name_ar,
          nameEn: s.name_en || s.name_ar,
          mobile: s.mobile || "",
          email: s.email || "",
          address: s.address || "",
          taxNumber: s.tax_number || "",
          bankName: s.bank_name || "",
          bankIban: s.bank_iban || "",
          openingBalance: Number(s.opening_balance) || 0,
          currentBalance: ledger.supplierBalances[s.id] ?? (Number(s.current_balance) || 0),
          status: s.status || "active",
        })),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }

    case "cash_receipts": {
      let query = supabase.from("cash_receipts").select("*", { count: "exact" }).order("date", { ascending: false }).order("created_at", { ascending: false });
      if (params.customerId && params.customerId !== "all") query = query.eq("customer_id", params.customerId);
      if (params.treasuryAccountId && params.treasuryAccountId !== "all") query = query.eq("treasury_account_id", params.treasuryAccountId);
      if (params.dateFrom) query = query.gte("date", params.dateFrom);
      if (params.dateTo) query = query.lte("date", params.dateTo);
      if (search) query = query.or(`receipt_number.ilike.%${search}%,received_from.ilike.%${search}%`);
      const { data: rows, count, error } = await query.range(from, to);
      if (error) throw error;
      const list = rows || [];
      const allocsMap = await fetchVoucherAllocationsMap(supabase, "cash_receipt", list);
      const total = typeof count === "number" ? count : list.length;
      return {
        module: moduleName,
        items: list.map((r: any) => ({
          id: r.id, organizationId: r.organization_id, branchId: r.branch_id,
          receiptNumber: r.receipt_number, date: r.date, treasuryAccountId: r.treasury_account_id,
          amount: Number(r.amount) || 0, currency: r.currency || "EGP",
          receivedFrom: r.received_from, customerId: r.customer_id || undefined,
          creditAccountId: r.credit_account_id, costCenterId: r.cost_center_id || undefined,
          notes: stripAllocTagFromNotes(r.notes) || "", invoiceAllocations: allocsMap[r.id] || parseAllocations(r.notes) || [],
          createdBy: r.created_by || "", createdAt: r.created_at,
        })),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }

    case "cash_payments": {
      let query = supabase.from("cash_payments").select("*", { count: "exact" }).order("date", { ascending: false }).order("created_at", { ascending: false });
      if (params.supplierId && params.supplierId !== "all") query = query.eq("supplier_id", params.supplierId);
      if (params.treasuryAccountId && params.treasuryAccountId !== "all") query = query.eq("treasury_account_id", params.treasuryAccountId);
      if (params.dateFrom) query = query.gte("date", params.dateFrom);
      if (params.dateTo) query = query.lte("date", params.dateTo);
      if (search) query = query.or(`payment_number.ilike.%${search}%,paid_to.ilike.%${search}%`);
      const { data: rows, count, error } = await query.range(from, to);
      if (error) throw error;
      const list = rows || [];
      const allocsMap = await fetchVoucherAllocationsMap(supabase, "cash_payment", list);
      const total = typeof count === "number" ? count : list.length;
      return {
        module: moduleName,
        items: list.map((p: any) => ({
          id: p.id, organizationId: p.organization_id, branchId: p.branch_id,
          paymentNumber: p.payment_number, date: p.date, treasuryAccountId: p.treasury_account_id,
          amount: Number(p.amount) || 0, currency: p.currency || "EGP",
          paidTo: p.paid_to, supplierId: p.supplier_id || undefined,
          debitAccountId: p.debit_account_id, costCenterId: p.cost_center_id || undefined,
          notes: stripAllocTagFromNotes(p.notes) || "", invoiceAllocations: allocsMap[p.id] || parseAllocations(p.notes) || [],
          createdBy: p.created_by || "", createdAt: p.created_at,
        })),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }

    case "checks": {
      let query = supabase.from("check_records").select("*", { count: "exact" }).order("due_date", { ascending: false }).order("created_at", { ascending: false });
      if (params.type && params.type !== "all") query = query.eq("type", params.type);
      if (params.status && params.status !== "all") query = query.eq("status", params.status);
      if (params.dateFrom) query = query.gte("due_date", params.dateFrom);
      if (params.dateTo) query = query.lte("due_date", params.dateTo);
      if (search) query = query.or(`check_number.ilike.%${search}%,party_name.ilike.%${search}%,bank_name.ilike.%${search}%`);
      const { data: rows, count, error } = await query.range(from, to);
      if (error) throw error;
      const list = rows || [];
      const total = typeof count === "number" ? count : list.length;
      return {
        module: moduleName,
        items: list.map((c: any) => ({
          id: c.id, organizationId: c.organization_id, branchId: c.branch_id,
          checkNumber: c.check_number, bankName: c.bank_name || "", type: c.type,
          partyName: c.party_name, customerId: c.customer_id || undefined,
          supplierId: c.supplier_id || undefined, accountId: c.account_id || undefined,
          amount: Number(c.amount) || 0, issueDate: c.issue_date, dueDate: c.due_date,
          collectionDate: c.collection_date || undefined, status: c.status || "pending",
          targetTreasuryId: c.target_treasury_id || undefined,
          notes: c.notes || "", createdBy: c.created_by || "", createdAt: c.created_at,
        })),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }

    case "journal_entries": {
      let query = supabase.from("journal_entries").select("*", { count: "exact" }).order("date", { ascending: false }).order("created_at", { ascending: false });
      if (params.status && params.status !== "all") query = query.eq("status", params.status);
      if (params.referenceType && params.referenceType !== "all") query = query.eq("reference_type", params.referenceType);
      if (params.dateFrom) query = query.gte("date", params.dateFrom);
      if (params.dateTo) query = query.lte("date", params.dateTo);
      if (search) query = query.or(`entry_number.ilike.%${search}%,description.ilike.%${search}%`);
      const { data: rows, count, error } = await query.range(from, to);
      if (error) throw error;
      const list = rows || [];
      const ids = list.map((j: any) => j.id);
      const linesRes = ids.length > 0 ? await supabase.from("journal_lines").select("*").in("journal_entry_id", ids) : { data: [] };
      const linesByJe = new Map<string, any[]>();
      for (const l of linesRes.data || []) {
        const arr = linesByJe.get(l.journal_entry_id) || [];
        arr.push({
          id: l.id, accountId: l.account_id, accountCode: l.account_code, accountName: l.account_name,
          debit: Number(l.debit) || 0, credit: Number(l.credit) || 0,
          description: l.description || "", costCenterId: l.cost_center_id || undefined,
        });
        linesByJe.set(l.journal_entry_id, arr);
      }
      const total = typeof count === "number" ? count : list.length;
      return {
        module: moduleName,
        items: list.map((je: any) => ({
          id: je.id, organizationId: je.organization_id, branchId: je.branch_id,
          entryNumber: je.entry_number, date: je.date,
          referenceType: je.reference_type, referenceId: je.reference_id || undefined,
          description: je.description, lines: linesByJe.get(je.id) || [],
          totalDebit: Number(je.total_debit) || 0, totalCredit: Number(je.total_credit) || 0,
          isBalanced: Boolean(je.is_balanced), status: je.status || "posted",
          createdBy: je.created_by || "",
        })),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }

    case "stock_movements": {
      let query = supabase.from("stock_movements").select("*", { count: "exact" }).order("date", { ascending: false }).order("created_at", { ascending: false });
      if (params.productId && params.productId !== "all") query = query.eq("product_id", params.productId);
      if (params.warehouseId && params.warehouseId !== "all") query = query.eq("warehouse_id", params.warehouseId);
      if (params.movementType && params.movementType !== "all") query = query.eq("movement_type", params.movementType);
      if (params.dateFrom) query = query.gte("date", params.dateFrom);
      if (params.dateTo) query = query.lte("date", params.dateTo);
      if (search) query = query.or(`reference_number.ilike.%${search}%,notes.ilike.%${search}%`);
      const { data: rows, count, error } = await query.range(from, to);
      if (error) throw error;
      const list = rows || [];
      const total = typeof count === "number" ? count : list.length;
      return {
        module: moduleName,
        items: list.map((sm: any) => ({
          id: sm.id, organizationId: sm.organization_id, productId: sm.product_id,
          warehouseId: sm.warehouse_id, movementType: sm.movement_type,
          referenceId: sm.reference_id || undefined, referenceNumber: sm.reference_number || "",
          date: sm.date, quantity: Number(sm.quantity) || 0, unitCost: Number(sm.unit_cost) || 0,
          totalCost: Number(sm.total_cost) || 0, balanceQuantity: Number(sm.balance_quantity) || 0,
          partnerId: sm.partner_id || undefined, partnerName: sm.partner_name || undefined,
          notes: sm.notes || "",
        })),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }

    case "audit_logs": {
      let query = supabase.from("audit_logs").select("*").order("created_at", { ascending: false });
      if (params.user && params.user !== "all") query = query.eq("user_name", params.user);
      if (params.entityType && params.entityType !== "all") query = query.eq("entity_type", params.entityType);
      if (params.action && params.action !== "all") query = query.eq("action", params.action);
      if (params.dateFrom) query = query.gte("created_at", `${params.dateFrom}T00:00:00.000Z`);
      if (params.dateTo) query = query.lte("created_at", `${params.dateTo}T23:59:59.999Z`);
      const { data: rows, error } = await query;
      if (error) throw error;
      const filtered = (rows || [])
        .filter((r: any) => !INTERNAL_AUDIT_ENTITY_TYPES.has(String(r.entity_type || "")))
        .filter((r: any) => {
          if (!qLower) return true;
          return (
            String(r.user_name || "").toLowerCase().includes(qLower) ||
            String(r.entity_type || "").toLowerCase().includes(qLower) ||
            String(r.entity_id || "").toLowerCase().includes(qLower) ||
            String(r.details || "").toLowerCase().includes(qLower)
          );
        });
      const paged = paginateRows(filtered, page, limit);
      return {
        module: moduleName,
        items: paged.items.map((r: any) => ({
          id: r.id, organizationId: r.organization_id, userId: r.user_id,
          userName: r.user_name, action: r.action, entityType: r.entity_type,
          entityId: r.entity_id, details: r.details, createdAt: r.created_at,
        })),
        pagination: paged.pagination,
      };
    }

    default:
      throw new Error(`Unsupported ERP module: ${moduleName}`);
  }
}

function mapProductRow(p: any, stockMap: { [whId: string]: number }) {
  return {
    id: p.id, organizationId: p.organization_id, sku: p.sku, barcode: p.barcode || "",
    nameAr: p.name_ar, nameEn: p.name_en || p.name_ar, description: p.description || "",
    categoryId: p.category_id || "", unitId: p.unit_id || "",
    costPrice: Number(p.cost_price) || 0, sellingPrice: Number(p.selling_price) || 0,
    taxRate: (p.tax_rate !== undefined && p.tax_rate !== null && !isNaN(Number(p.tax_rate))) ? Number(p.tax_rate) : 14,
    minStockLevel: Number(p.min_stock_level) || 5, status: p.status || "active",
    warehouseStock: stockMap,
    imageUrl: (p.description && (p.description.startsWith("data:image") || p.description.startsWith("http"))) ? p.description : "",
  };
}

function mapSalesRow(inv: any, items: any[]) {
  const rawNotes = inv.notes || "";
  let invoiceType = inv.invoice_type || (inv.invoice_number?.startsWith("QUOT-") ? "quotation" : "tax_invoice");
  if (rawNotes.includes("[TYPE:quotation]")) invoiceType = "quotation";
  if (rawNotes.includes("[TYPE:tax_invoice]")) invoiceType = "tax_invoice";
  const posMeta = parsePosPayMeta(rawNotes);
  return {
    id: inv.id, organizationId: inv.organization_id, branchId: inv.branch_id,
    invoiceType, invoiceNumber: inv.invoice_number, date: inv.date, dueDate: inv.due_date,
    customerId: inv.customer_id, customerName: inv.customer_name,
    customerTaxNumber: inv.customer_tax_number || "", salesRepId: inv.sales_rep_id,
    salesRepName: inv.sales_rep_name || "", warehouseId: inv.warehouse_id, status: inv.status,
    paymentMethod: posMeta.paymentMethod, treasuryAccountId: posMeta.treasuryAccountId,
    paymentSplits: posMeta.paymentSplits, items,
    subtotal: Number(inv.subtotal) || 0, discountType: inv.discount_type || "percentage",
    discountValue: Number(inv.discount_value) || 0, discountTotal: Number(inv.discount_total) || 0,
    taxTotal: Number(inv.tax_total) || 0, grandTotal: Number(inv.grand_total) || 0,
    paidAmount: Number(inv.paid_amount) || 0, returnedAmount: Number(inv.returned_amount) || 0,
    dueAmount: Number(inv.due_amount) || 0, posShiftId: inv.pos_shift_id || undefined,
    notes: cleanInvoiceNotes(rawNotes), createdBy: inv.created_by || "", createdAt: inv.created_at,
  };
}

function mapPurchaseRow(inv: any, items: any[]) {
  const rawNotes = inv.notes || "";
  let invoiceType = inv.invoice_type || (inv.invoice_number?.startsWith("PO-") ? "purchase_order" : "purchase_invoice");
  if (rawNotes.includes("[TYPE:purchase_order]")) invoiceType = "purchase_order";
  if (rawNotes.includes("[TYPE:purchase_invoice]")) invoiceType = "purchase_invoice";
  return {
    id: inv.id, organizationId: inv.organization_id, branchId: inv.branch_id,
    invoiceType, invoiceNumber: inv.invoice_number, supplierInvoiceRef: inv.supplier_invoice_ref || "",
    date: inv.date, dueDate: inv.due_date, supplierId: inv.supplier_id, supplierName: inv.supplier_name,
    supplierTaxNumber: inv.supplier_tax_number || "", warehouseId: inv.warehouse_id, status: inv.status,
    items, subtotal: Number(inv.subtotal) || 0, discountType: inv.discount_type || "percentage",
    discountValue: Number(inv.discount_value) || 0, discountTotal: Number(inv.discount_total) || 0,
    taxTotal: Number(inv.tax_total) || 0, grandTotal: Number(inv.grand_total) || 0,
    paidAmount: Number(inv.paid_amount) || 0, returnedAmount: Number(inv.returned_amount) || 0,
    dueAmount: Number(inv.due_amount) || 0,
    notes: cleanInvoiceNotes(rawNotes), createdBy: inv.created_by || "", createdAt: inv.created_at,
  };
}
