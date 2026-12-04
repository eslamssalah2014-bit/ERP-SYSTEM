import { NextResponse } from "next/server";
import { TenantConnectionManager } from "@/lib/saas/tenant-connection-manager";
import { COMPANY_001_ID, CentralControlPlane } from "@/lib/saas/control-plane";

export const dynamic = "force-dynamic";

const startTime = Date.now();

export async function GET() {
  let dbStatus = "unconfigured";
  let dbLatencyMs = 0;
  let activeTenantSlug = "company-001";
  let activeSchemaVersion = "00009";

  try {
    await CentralControlPlane.ensureReady();
    const t0 = Date.now();
    const company001 = CentralControlPlane.getCompanyById(COMPANY_001_ID);
    const registry001 = CentralControlPlane.getDatabaseRegistryForCompany(COMPANY_001_ID);
    activeTenantSlug = company001?.companySlug || "company-001";
    activeSchemaVersion = registry001?.schemaVersion || "00009";

    const client = TenantConnectionManager.getClientForCompany(COMPANY_001_ID);
    const { error } = await client.from("organizations").select("id").limit(1);
    dbLatencyMs = Date.now() - t0;

    if (error) {
      dbStatus = `error: ${error.message}`;
    } else {
      dbStatus = "connected";
    }
  } catch (err: any) {
    dbStatus = `exception: ${err.message || String(err)}`;
  }

  const state = CentralControlPlane.getState();
  const storageDiagnostics = CentralControlPlane.getStorageDiagnostics();
  const isHealthy = dbStatus === "connected" || dbStatus === "unconfigured";

  const payload = {
    status: isHealthy ? "healthy" : "degraded",
    service: "sanad-erp-multi-tenant-saas",
    architecture: "database-per-tenant",
    environment: process.env.NODE_ENV || "production",
    uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
    timestamp: new Date().toISOString(),
    controlPlane: {
      storageMode: storageDiagnostics.mode,
      centralSupabaseConfigured: storageDiagnostics.centralSupabaseConfigured,
      lastCloudError: storageDiagnostics.lastCloudError,
      totalCompanies: state.companies.length,
      activeCompanies: state.companies.filter((c) => c.companyStatus === "active").length,
      suspendedCompanies: state.companies.filter((c) => c.companyStatus === "suspended").length,
      currentAppVersion: "2.5.0",
    },
    tenantDatabase: {
      companySlug: activeTenantSlug,
      schemaVersion: activeSchemaVersion,
      status: dbStatus,
      latencyMs: dbLatencyMs,
    },
    version: "2.5.0",
  };

  return NextResponse.json(payload, {
    status: isHealthy ? 200 : 503,
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
