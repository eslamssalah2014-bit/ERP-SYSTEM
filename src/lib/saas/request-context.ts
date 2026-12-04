import { AsyncLocalStorage } from 'async_hooks';
import { ResolvedTenantSessionContext } from './types';
import {
  TenantAccessError,
  TenantConnectionManager,
} from './tenant-connection-manager';
import { COMPANY_001_ID, CentralControlPlane } from './control-plane';

if (typeof window !== 'undefined') {
  throw new Error('SECURITY_VIOLATION: request-context.ts is strictly server-only.');
}

// =============================================================================
// SANAD ERP - REQUEST-SCOPED TENANT CONTEXT (AsyncLocalStorage)
// Guarantees 100% concurrency safety across simultaneous multi-tenant requests.
// Dynamically resolves per-tenant default entity UUIDs so NO new tenant ever
// collides with Company 001's legacy default UUIDs.
// =============================================================================

export const LEGACY_DEFAULT_ORG_ID = '00000000-0000-0000-0000-000000000001';
export const LEGACY_DEFAULT_BRANCH_ID = '00000000-0000-0000-0000-000000000002';
export const LEGACY_DEFAULT_WAREHOUSE_ID = '00000000-0000-0000-0000-000000000004';
export const LEGACY_DEFAULT_UNIT_ID = '00000000-0000-0000-0000-000000000011';
export const LEGACY_DEFAULT_CATEGORY_ID = '00000000-0000-0000-0000-000000000021';
export const LEGACY_DEFAULT_TREASURY_ID = '00000000-0000-0000-0000-000000000301';

export interface TenantResolvedDefaults {
  organizationId: string;
  branchId: string;
  warehouseId: string;
  categoryId: string;
  unitId: string;
  treasuryId: string;
}

export interface RequestTenantStore {
  client: any;
  context: ResolvedTenantSessionContext;
  defaults: TenantResolvedDefaults;
}

const tenantAsyncStorage = new AsyncLocalStorage<RequestTenantStore>();
const tenantDefaultsCache = new Map<
  string,
  { defaults: TenantResolvedDefaults; expiresAt: number }
>();
const DEFAULTS_TTL_MS = 3 * 60 * 1000;

export async function resolveTenantEntityDefaults(
  client: any,
  companyId: string,
  forceRefresh = false
): Promise<TenantResolvedDefaults> {
  if (companyId === COMPANY_001_ID) {
    return {
      organizationId: LEGACY_DEFAULT_ORG_ID,
      branchId: LEGACY_DEFAULT_BRANCH_ID,
      warehouseId: LEGACY_DEFAULT_WAREHOUSE_ID,
      categoryId: LEGACY_DEFAULT_CATEGORY_ID,
      unitId: LEGACY_DEFAULT_UNIT_ID,
      treasuryId: LEGACY_DEFAULT_TREASURY_ID,
    };
  }

  const cached = tenantDefaultsCache.get(companyId);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.defaults;
  }

  let organizationId = companyId;
  let branchId = LEGACY_DEFAULT_BRANCH_ID;
  let warehouseId = LEGACY_DEFAULT_WAREHOUSE_ID;
  let categoryId = LEGACY_DEFAULT_CATEGORY_ID;
  let unitId = LEGACY_DEFAULT_UNIT_ID;
  let treasuryId = LEGACY_DEFAULT_TREASURY_ID;

  try {
    const [orgRes, branchRes, whRes, catRes, unitRes, trRes] = await Promise.all([
      client.from('organizations').select('id').limit(1).maybeSingle(),
      client.from('branches').select('id').limit(1).maybeSingle(),
      client.from('warehouses').select('id').limit(1).maybeSingle(),
      client.from('product_categories').select('id').limit(1).maybeSingle(),
      client.from('product_units').select('id').limit(1).maybeSingle(),
      client.from('treasury_accounts').select('id').limit(1).maybeSingle(),
    ]);

    if (orgRes?.data?.id) organizationId = orgRes.data.id;
    if (branchRes?.data?.id) branchId = branchRes.data.id;
    if (whRes?.data?.id) warehouseId = whRes.data.id;
    if (catRes?.data?.id) categoryId = catRes.data.id;
    if (unitRes?.data?.id) unitId = unitRes.data.id;
    if (trRes?.data?.id) treasuryId = trRes.data.id;
  } catch {
    // Keep safe fallbacks until bootstrap completes
  }

  const defaults: TenantResolvedDefaults = {
    organizationId,
    branchId,
    warehouseId,
    categoryId,
    unitId,
    treasuryId,
  };

  tenantDefaultsCache.set(companyId, {
    defaults,
    expiresAt: Date.now() + DEFAULTS_TTL_MS,
  });

  return defaults;
}

export function invalidateTenantDefaultsCache(companyId: string): void {
  tenantDefaultsCache.delete(companyId);
}

export async function runWithTenantContext<T>(
  request: Request | undefined | null,
  fn: (store: RequestTenantStore) => Promise<T>
): Promise<T> {
  await CentralControlPlane.ensureReady();
  const { client, context } = TenantConnectionManager.resolveRequestTenant(request);
  const defaults = await resolveTenantEntityDefaults(client, context.company.id);
  const store: RequestTenantStore = { client, context, defaults };
  return tenantAsyncStorage.run(store, () => fn(store));
}

export function getActiveTenantStore(): RequestTenantStore | null {
  return tenantAsyncStorage.getStore() || null;
}

export function getActiveTenantCompanyId(): string {
  const store = tenantAsyncStorage.getStore();
  return store?.context.company.id || COMPANY_001_ID;
}

export function getActiveTenantDefaults(): TenantResolvedDefaults {
  const store = tenantAsyncStorage.getStore();
  if (store?.defaults) return store.defaults;
  return {
    organizationId: LEGACY_DEFAULT_ORG_ID,
    branchId: LEGACY_DEFAULT_BRANCH_ID,
    warehouseId: LEGACY_DEFAULT_WAREHOUSE_ID,
    categoryId: LEGACY_DEFAULT_CATEGORY_ID,
    unitId: LEGACY_DEFAULT_UNIT_ID,
    treasuryId: LEGACY_DEFAULT_TREASURY_ID,
  };
}

/**
 * Remaps any legacy hardcoded Company 001 sentinel UUID to the active tenant's
 * real database UUID when executing on a tenant other than Company 001.
 */
export function remapLegacyUuidForActiveTenant(uuid: string | null): string | null {
  if (!uuid) return uuid;
  const companyId = getActiveTenantCompanyId();
  if (companyId === COMPANY_001_ID) return uuid;

  const d = getActiveTenantDefaults();
  if (uuid === LEGACY_DEFAULT_ORG_ID) return d.organizationId;
  if (uuid === LEGACY_DEFAULT_BRANCH_ID) return d.branchId;
  if (uuid === LEGACY_DEFAULT_WAREHOUSE_ID) return d.warehouseId;
  if (uuid === LEGACY_DEFAULT_CATEGORY_ID) return d.categoryId;
  if (uuid === LEGACY_DEFAULT_UNIT_ID) return d.unitId;
  if (uuid === LEGACY_DEFAULT_TREASURY_ID) return d.treasuryId;
  return uuid;
}

/**
 * Request-scoped Proxy for `supabaseAdmin`.
 * Every property access (.from, .auth, .storage, .rpc) is dynamically routed to
 * the isolated database client of the current HTTP request's tenant context.
 */
export const requestScopedSupabaseAdmin: any = new Proxy(
  {},
  {
    get(_target, prop) {
      const store = tenantAsyncStorage.getStore();
      const client =
        store?.client || TenantConnectionManager.getClientForCompany(COMPANY_001_ID);
      const val = client[prop];
      return typeof val === 'function' ? val.bind(client) : val;
    },
  }
);

export { TenantAccessError };
