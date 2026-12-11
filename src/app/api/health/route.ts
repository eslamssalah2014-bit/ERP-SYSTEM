import { NextResponse } from "next/server";
import { CentralControlPlane } from "@/lib/saas/control-plane";
import { getCentralSupabaseClient, isCentralSupabaseConfigured } from "@/lib/saas/control-plane-cloud";
import { getPgPool } from "@/lib/server/pg-pool";

export const dynamic = "force-dynamic";

const startTime = Date.now();

export async function GET() {
  let dbStatus = isCentralSupabaseConfigured() ? "checking" : "local_registry";
  let dbLatencyMs = 0;
  let pgTransactionalPath = false;

  if (String(process.env.DATABASE_URL || "").trim()) {
    try {
      const pool = getPgPool();
      await pool.query("SELECT 1");
      pgTransactionalPath = true;
    } catch {
      pgTransactionalPath = false;
    }
  }

  try {
    await CentralControlPlane.ensureReady(true);
    const t0 = Date.now();
    const centralClient = getCentralSupabaseClient();
    if (centralClient) {
      const { error } = await centralClient.from("subscription_plans").select("id").limit(1);
      dbLatencyMs = Date.now() - t0;
      dbStatus = error ? `error: ${error.message}` : "connected";
    } else {
      dbStatus = "local_registry";
    }
  } catch (err: any) {
    dbStatus = `exception: ${err?.message || String(err)}`;
  }

  const state = CentralControlPlane.getState();
  const storageDiagnostics = CentralControlPlane.getStorageDiagnostics();
  const isHealthy =
    (dbStatus === "connected" || dbStatus === "local_registry") &&
    !storageDiagnostics.lastCloudError;

  const latestSchemaVersion =
    state.migrationRegistry[state.migrationRegistry.length - 1]?.versionNumber || "00011";
  const currentAppVersion =
    state.applicationVersions.find((v) => v.releaseStatus === "current")?.versionNumber || "2.5.0";

  return NextResponse.json(
    {
      status: isHealthy ? "healthy" : "degraded",
      service: "mokhalasa-multi-tenant-saas",
      architecture: "schema-per-tenant",
      pgTransactionalPath,
      environment: process.env.NODE_ENV || "production",
      uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
      timestamp: new Date().toISOString(),
      controlPlane: {
        storageMode: storageDiagnostics.mode,
        centralSupabaseConfigured: storageDiagnostics.centralSupabaseConfigured,
        lastCloudError: storageDiagnostics.lastCloudError,
        dbStatus,
        latencyMs: dbLatencyMs,
        totalCompanies: state.companies.length,
        activeCompanies: state.companies.filter((c) => c.companyStatus === "active").length,
        suspendedCompanies: state.companies.filter((c) => c.companyStatus === "suspended").length,
        behindLatestMigration: state.databaseRegistry.filter(
          (d) => (d.schemaVersion || "00001") < latestSchemaVersion
        ).length,
        failedMigrations: state.databaseRegistry.filter(
          (d) => d.lastMigrationStatus === "failed"
        ).length,
        currentAppVersion,
        latestSchemaVersion,
      },
      version: currentAppVersion,
    },
    {
      status: isHealthy ? 200 : 503,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
