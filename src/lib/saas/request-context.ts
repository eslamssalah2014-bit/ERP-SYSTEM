import { AsyncLocalStorage } from 'async_hooks';
import { ResolvedTenantSessionContext } from './types';

if (typeof window !== 'undefined') {
  throw new Error('SECURITY_VIOLATION: request-context.ts is strictly server-only.');
}
import {
  TenantAccessError,
  TenantConnectionManager,
} from './tenant-connection-manager';
import { COMPANY_001_ID, CentralControlPlane } from './control-plane';

// =============================================================================
// SANAD ERP - REQUEST-SCOPED TENANT CONTEXT (AsyncLocalStorage)
// Guarantees 100% concurrency safety across simultaneous multi-tenant requests.
// Zero global mutable connection variables that could leak across requests.
// =============================================================================

export interface RequestTenantStore {
  client: any;
  context: ResolvedTenantSessionContext;
}

const tenantAsyncStorage = new AsyncLocalStorage<RequestTenantStore>();

export async function runWithTenantContext<T>(
  request: Request | undefined | null,
  fn: (store: RequestTenantStore) => Promise<T>
): Promise<T> {
  await CentralControlPlane.ensureReady();
  const store = TenantConnectionManager.resolveRequestTenant(request);
  return tenantAsyncStorage.run(store, () => fn(store));
}

export function getActiveTenantStore(): RequestTenantStore | null {
  return tenantAsyncStorage.getStore() || null;
}

export function getActiveTenantCompanyId(): string {
  const store = tenantAsyncStorage.getStore();
  return store?.context.company.id || COMPANY_001_ID;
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