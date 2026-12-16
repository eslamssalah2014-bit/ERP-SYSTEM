import { Pool, PoolClient } from "pg";

if (typeof window !== "undefined") {
  throw new Error("SECURITY_VIOLATION: pg-pool.ts is strictly server-only.");
}

const globalForPg = globalThis as unknown as {
  __sanadPgPool?: Pool;
  __sanadPgPoolConn?: string;
};

/**
 * Resolves the server-side PostgreSQL connection pool from DATABASE_URL.
 * Only intended for schema_per_tenant / central Postgres execution on the server.
 */
export function getPgPool(): Pool {
  const connStr = String(process.env.DATABASE_URL || "").trim();
  if (!connStr) {
    throw new Error("DATABASE_URL is not configured for atomic PostgreSQL posting.");
  }

  if (globalForPg.__sanadPgPool && globalForPg.__sanadPgPoolConn === connStr) {
    return globalForPg.__sanadPgPool;
  }

  const isLocal =
    connStr.includes("localhost") ||
    connStr.includes("127.0.0.1") ||
    connStr.includes("sslmode=disable");

  const pool = new Pool({
    connectionString: connStr,
    max: 6,
    idleTimeoutMillis: 30000,
    allowExitOnIdle: true,
    connectionTimeoutMillis: 30000,
    query_timeout: 30000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 5000,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });

  pool.on("error", (err) => {
    console.warn("[pg-pool] Idle client connection error:", err?.message || err);
  });

  pool.on("connect", (client) => {
    client.on("error", (err) => {
      console.warn("[pg-pool] Checked-out client socket error:", err?.message || err);
    });
  });

  globalForPg.__sanadPgPool = pool;
  globalForPg.__sanadPgPoolConn = connStr;
  return pool;
}

/**
 * Validates that a schema identifier is strictly a safe tenant schema or public.
 */
export function assertSafeSchemaName(schemaName: string): string {
  const clean = String(schemaName || "").trim();
  if (!/^tenant_[a-z0-9_]+$/.test(clean) && clean !== "public") {
    throw new Error(`INVALID_TENANT_SCHEMA_NAME: ${clean}`);
  }
  return clean;
}

/**
 * Runs a callback inside an explicit BEGIN / COMMIT PostgreSQL transaction
 * pinned to the tenant schema via `SET LOCAL search_path`.
 * Automatically issues ROLLBACK on any error before releasing the connection.
 */
export async function withTenantTransaction<T>(
  schemaName: string,
  fn: (client: PoolClient) => Promise<T>,
  options?: { clientOverride?: PoolClient }
): Promise<T> {
  const safeSchema = assertSafeSchemaName(schemaName);

  if (options?.clientOverride) {
    await options.clientOverride.query(`SET LOCAL search_path = "${safeSchema}", extensions, public, pg_temp`);
    return fn(options.clientOverride);
  }

  const pool = getPgPool();
  const isSocketErr = (e: any) =>
    ["ECONNRESET", "EPIPE", "ETIMEDOUT", "ECONNREFUSED"].includes(String(e?.code || "")) ||
    /Connection terminated|socket|ECONNRESET/i.test(String(e?.message || ""));

  for (let attempt = 1; attempt <= 2; attempt++) {
    const client = await pool.connect();
    let startedTx = false;
    let clientErr: any = null;
    try {
      await client.query("BEGIN");
      await client.query(`SET LOCAL search_path = "${safeSchema}", extensions, public, pg_temp`);
      startedTx = true;
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (err: any) {
      clientErr = err;
      try {
        if (!isSocketErr(err)) await client.query("ROLLBACK");
      } catch {
        // Ignore rollback errors after failed statement
      }
      if (attempt === 1 && !startedTx && isSocketErr(err)) {
        continue;
      }
      throw err;
    } finally {
      if (clientErr && isSocketErr(clientErr)) {
        client.release(true);
      } else {
        client.release();
      }
    }
  }
  throw new Error("UNREACHABLE_TX_RETRY");
}
