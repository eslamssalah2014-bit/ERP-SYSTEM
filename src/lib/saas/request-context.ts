import { AsyncLocalStorage } from 'async_hooks';
import { ResolvedTenantSessionContext } from './types';
import {
  TenantAccessError,
  TenantConnectionManager,
} from './tenant-connection-manager';
import { CentralControlPlane } from './control-plane';

if (typeof window !== 'undefined') {
  throw new Error('SECURITY_VIOLATION: request-context.ts is strictly server-only.');
}

// =============================================================================
// SANAD ERP - REQUEST-SCOPED TENANT CONTEXT (AsyncLocalStorage)
// Guarantees 100% concurrency safety across simultaneous multi-tenant requests.
// Dynamically resolves per-tenant default entity UUIDs with zero fallback to any default company.
// =============================================================================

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
  if (!companyId) {
    throw new TenantAccessError(
      'TENANT_CONTEXT_REQUIRED',
      'لم يتم تحديد الشركة النشطة.',
      400
    );
  }

  const cached = tenantDefaultsCache.get(companyId);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.defaults;
  }

  let organizationId = companyId;
  let branchId = '';
  let warehouseId = '';
  let categoryId = '';
  let unitId = '';
  let treasuryId = '';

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
    // Keep partial defaults until bootstrap completes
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
  if (!store?.context?.company?.id) {
    throw new TenantAccessError(
      'TENANT_CONTEXT_REQUIRED',
      'سياق الشركة غير محدد لهذا الطلب.',
      400
    );
  }
  return store.context.company.id;
}

export function getActiveTenantDefaults(): TenantResolvedDefaults {
  const store = tenantAsyncStorage.getStore();
  if (!store?.defaults) {
    throw new TenantAccessError(
      'TENANT_CONTEXT_REQUIRED',
      'إعدادات الشركة النشطة غير متوفرة.',
      400
    );
  }
  return store.defaults;
}

export function remapLegacyUuidForActiveTenant(uuid: string | null): string | null {
  return uuid;
}

/**
 * Request-scoped Proxy for `supabaseAdmin`.
 * Every property access (.from, .auth, .storage, .rpc) is dynamically routed to
 * the isolated database client of the current HTTP request's tenant context.
 * Never falls back to any default company.
 */
export const requestScopedSupabaseAdmin: any = new Proxy(
  {},
  {
    get(_target, prop) {
      const store = tenantAsyncStorage.getStore();
      if (!store?.client) {
        throw new TenantAccessError(
          'TENANT_CONTEXT_REQUIRED',
          'لا يمكن الوصول إلى قاعدة البيانات بدون تحديد شركة نشطة.',
          400
        );
      }
      const val = store.client[prop];
      return typeof val === 'function' ? val.bind(store.client) : val;
    },
  }
);

export { TenantAccessError };
