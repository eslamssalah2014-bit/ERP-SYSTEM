if (typeof window !== "undefined") {
  throw new Error("SECURITY_VIOLATION: tenant-user-sync.ts is strictly server-only.");
}

const syncedUserCache = new Map<string, { tenantUserId: string; expiresAt: number }>();
const SYNC_TTL_MS = 3 * 60 * 1000;

function mapMembershipRoleToTenantUserRole(
  platformRole?: string,
  membershipRoleCode?: string
): string {
  if (platformRole === "super_admin") return "super_admin";
  switch (membershipRoleCode) {
    case "company_admin":
      return "tenant_admin";
    case "accountant":
      return "accountant";
    case "inventory_manager":
      return "inventory_manager";
    case "sales_rep":
      return "sales_rep";
    case "cashier":
      return "cashier";
    case "viewer":
      return "viewer";
    default:
      return "tenant_admin";
  }
}

/**
 * Ensures the logged-in Control Plane user has a corresponding row in the active
 * tenant's `users` table so foreign keys (sales_rep_id, audit_logs.user_id, etc.)
 * and createdBy lookups never break after login or company switching.
 */
export async function ensureUserInTenantUsersTable(params: {
  client: any;
  companyId: string;
  organizationId: string;
  defaultBranchId?: string | null;
  user: {
    id: string;
    email: string;
    fullName: string;
    platformRole?: string;
  };
  membershipRoleCode?: string;
  force?: boolean;
}): Promise<string | null> {
  const { client, companyId, organizationId, defaultBranchId, user, membershipRoleCode, force } = params;
  if (!client || !user?.id || !user?.email) return null;

  const cacheKey = `${companyId}:${user.id}`;
  if (!force) {
    const cached = syncedUserCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.tenantUserId;
    }
  }

  try {
    const cleanEmail = user.email.trim().toLowerCase();
    const mappedRole = mapMembershipRoleToTenantUserRole(
      user.platformRole,
      membershipRoleCode
    );

    // 1. Check by primary ID first
    const { data: byId } = await client
      .from("users")
      .select("id, email, name, is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (byId?.id) {
      if (!byId.is_active || (user.fullName && byId.name !== user.fullName)) {
        await client
          .from("users")
          .update({
            name: user.fullName || byId.name || cleanEmail,
            is_active: true,
          })
          .eq("id", byId.id);
      }
      syncedUserCache.set(cacheKey, {
        tenantUserId: byId.id,
        expiresAt: Date.now() + SYNC_TTL_MS,
      });
      return byId.id;
    }

    // 2. Check by email so we never violate UNIQUE(email)
    const { data: byEmail } = await client
      .from("users")
      .select("id, email, name, is_active")
      .ilike("email", cleanEmail)
      .maybeSingle();

    if (byEmail?.id) {
      if (!byEmail.is_active || (user.fullName && byEmail.name !== user.fullName)) {
        await client
          .from("users")
          .update({
            name: user.fullName || byEmail.name || cleanEmail,
            is_active: true,
          })
          .eq("id", byEmail.id);
      }
      syncedUserCache.set(cacheKey, {
        tenantUserId: byEmail.id,
        expiresAt: Date.now() + SYNC_TTL_MS,
      });
      return byEmail.id;
    }

    // 3. Resolve a valid organization_id & branch_id inside the tenant database
    let effectiveOrgId = organizationId;
    if (!effectiveOrgId) {
      const { data: orgRow } = await client.from("organizations").select("id").limit(1).maybeSingle();
      effectiveOrgId = orgRow?.id || companyId;
    }

    let effectiveBranchId = defaultBranchId || null;
    if (!effectiveBranchId) {
      const { data: brRow } = await client.from("branches").select("id").limit(1).maybeSingle();
      effectiveBranchId = brRow?.id || null;
    }

    // 4. Insert the tenant user row with the Control Plane user ID
    const { data: inserted, error: insErr } = await client
      .from("users")
      .insert([
        {
          id: user.id,
          organization_id: effectiveOrgId,
          email: cleanEmail,
          name: user.fullName || cleanEmail,
          role: mappedRole,
          branch_id: effectiveBranchId,
          is_active: true,
        },
      ])
      .select("id")
      .single();

    if (insErr) {
      console.warn("[TenantUserSync] Non-fatal upsert warning:", insErr.message || insErr);
      return null;
    }

    const resolvedId = inserted?.id || user.id;
    syncedUserCache.set(cacheKey, {
      tenantUserId: resolvedId,
      expiresAt: Date.now() + SYNC_TTL_MS,
    });
    return resolvedId;
  } catch (err) {
    console.warn("[TenantUserSync] Sync failed:", err);
    return null;
  }
}

export function invalidateTenantUserSyncCache(companyId: string, userId?: string): void {
  if (userId) {
    syncedUserCache.delete(`${companyId}:${userId}`);
  } else {
    for (const k of syncedUserCache.keys()) {
      if (k.startsWith(`${companyId}:`)) syncedUserCache.delete(k);
    }
  }
}

/**
 * Validates that a candidate user ID actually exists in the tenant's `users` table.
 * Returns the ID if present, otherwise `null` (so optional FKs like `sales_rep_id` send NULL).
 */
export async function resolveValidTenantUserId(
  client: any,
  candidateUserId: string | null | undefined
): Promise<string | null> {
  if (!client || !candidateUserId) return null;
  try {
    const { data } = await client
      .from("users")
      .select("id")
      .eq("id", candidateUserId)
      .maybeSingle();
    return data?.id || null;
  } catch {
    return null;
  }
}
