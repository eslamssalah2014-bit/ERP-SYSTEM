import { withTenantTransaction } from "@/lib/server/pg-pool";

export type DocumentPrefix =
  | "INV"
  | "POS"
  | "PINV"
  | "QUOT"
  | "PO"
  | "SRET"
  | "PRET"
  | "RCP"
  | "PAY"
  | "CHK"
  | "MOV"
  | "JE"
  | "ADJ";

const PREFIX_TABLE_MAP: Record<DocumentPrefix, { table: string; column: string }> = {
  INV: { table: "sales_invoices", column: "invoice_number" },
  POS: { table: "sales_invoices", column: "invoice_number" },
  QUOT: { table: "sales_invoices", column: "invoice_number" },
  PINV: { table: "purchase_invoices", column: "invoice_number" },
  PO: { table: "purchase_invoices", column: "invoice_number" },
  SRET: { table: "sales_returns", column: "return_number" },
  PRET: { table: "purchase_returns", column: "return_number" },
  RCP: { table: "cash_receipts", column: "receipt_number" },
  PAY: { table: "cash_payments", column: "payment_number" },
  ADJ: { table: "stock_adjustments", column: "adjustment_number" },
  JE: { table: "journal_entries", column: "entry_number" },
  CHK: { table: "check_records", column: "check_number" },
  MOV: { table: "stock_movements", column: "reference_number" },
};

export interface ResolvedSequenceResult {
  documentNumber: string;
  fiscalYear: number;
  allocatedByCounter: boolean;
}

function parseSequentialParts(prefix: DocumentPrefix, raw: string): { year: number; seq: number } | null {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`^${escaped}-(\\d{4})-(\\d+)$`).exec(raw);
  if (!m) return null;
  const year = parseInt(m[1], 10);
  const seq = parseInt(m[2], 10);
  if (!Number.isFinite(year) || !Number.isFinite(seq) || seq < 0) return null;
  return { year, seq };
}

function isRandomSixDigit(prefix: DocumentPrefix, raw: string): boolean {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped}-\\d{6}$`).test(raw);
}

/**
 * Resolves a gapless monotonic document number backed by `document_sequences ... FOR UPDATE`.
 * Deleted numbers are never reused because `document_sequences.last_number` never decreases on delete.
 */
export async function resolveSequentialDocumentNumberAtomic(
  supabase: any,
  params: {
    organizationId?: string | null;
    prefix: DocumentPrefix;
    dateStr?: string | null;
    requestedNumber?: string | null;
  }
): Promise<ResolvedSequenceResult> {
  const effectiveOrgId = (params.organizationId || "").trim();
  const defaultYear =
    params.dateStr && /^\d{4}/.test(params.dateStr)
      ? Number(params.dateStr.slice(0, 4))
      : new Date().getFullYear();
  const fiscalYearFallback = Number.isFinite(defaultYear) && defaultYear > 1900 ? defaultYear : new Date().getFullYear();
  const requested = String(params.requestedNumber || "").trim();
  const meta = PREFIX_TABLE_MAP[params.prefix];

  const seqParts = requested && !isRandomSixDigit(params.prefix, requested)
    ? parseSequentialParts(params.prefix, requested)
    : null;
  const targetYear = seqParts ? seqParts.year : fiscalYearFallback;

  // Preserve explicitly custom non-sequential identifiers (e.g. INV-TARGET-777, POS-NEW-1, JE-AUD-1)
  if (requested && !isRandomSixDigit(params.prefix, requested) && !seqParts) {
    return {
      documentNumber: requested,
      fiscalYear: fiscalYearFallback,
      allocatedByCounter: false,
    };
  }

  if (
    supabase?.__connectionMode === "schema_per_tenant" &&
    supabase?.__schemaName &&
    Boolean(process.env.DATABASE_URL)
  ) {
    return await withTenantTransaction(supabase.__schemaName, async (client) => {
      await client.query(
        `INSERT INTO document_sequences (organization_id, prefix, fiscal_year, last_number, updated_at)
         VALUES ($1, $2, $3, 0, NOW())
         ON CONFLICT (organization_id, prefix, fiscal_year) DO NOTHING`,
        [effectiveOrgId, params.prefix, targetYear]
      );

      const seqRes = await client.query(
        `SELECT last_number FROM document_sequences
         WHERE organization_id = $1 AND prefix = $2 AND fiscal_year = $3
         FOR UPDATE`,
        [effectiveOrgId, params.prefix, targetYear]
      );
      const curSeq = Number(seqRes.rows[0]?.last_number || 0);

      const pattern = `^${params.prefix}-${targetYear}-(\\d+)$`;
      const maxRes = await client.query(
        `SELECT COALESCE(MAX((regexp_match(${meta.column}, $2))[1]::INT), 0) AS max_seq
           FROM ${meta.table}
          WHERE organization_id = $1 AND ${meta.column} ~ $2`,
        [effectiveOrgId, pattern]
      );
      const existingMax = Number(maxRes.rows[0]?.max_seq || 0);

      if (seqParts && seqParts.seq > curSeq) {
        const existsRes = await client.query(
          `SELECT 1 FROM ${meta.table} WHERE organization_id = $1 AND ${meta.column} = $2 LIMIT 1`,
          [effectiveOrgId, requested]
        );
        if (existsRes.rows.length === 0) {
          await client.query(
            `UPDATE document_sequences
                SET last_number = GREATEST(last_number, $4), updated_at = NOW()
              WHERE organization_id = $1 AND prefix = $2 AND fiscal_year = $3`,
            [effectiveOrgId, params.prefix, targetYear, seqParts.seq]
          );
          return {
            documentNumber: requested,
            fiscalYear: targetYear,
            allocatedByCounter: true,
          };
        }
      }

      let next = Math.max(curSeq, existingMax) + 1;
      let candidate = "";
      while (true) {
        candidate = `${params.prefix}-${targetYear}-${String(next).padStart(4, "0")}`;
        const existsRes = await client.query(
          `SELECT 1 FROM ${meta.table} WHERE organization_id = $1 AND ${meta.column} = $2 LIMIT 1`,
          [effectiveOrgId, candidate]
        );
        if (existsRes.rows.length === 0) break;
        next += 1;
      }

      await client.query(
        `UPDATE document_sequences
            SET last_number = $4, updated_at = NOW()
          WHERE organization_id = $1 AND prefix = $2 AND fiscal_year = $3`,
        [effectiveOrgId, params.prefix, targetYear, next]
      );

      return {
        documentNumber: candidate,
        fiscalYear: targetYear,
        allocatedByCounter: true,
      };
    });
  }

  // IsolatedTenantDatabaseEngine / RPC path
  if (typeof supabase?.rpc === "function") {
    const { data, error } = await supabase.rpc("resolve_document_number", {
      p_org_id: effectiveOrgId || supabase.__tenantCompanyId || "",
      p_prefix: params.prefix,
      p_year: targetYear,
      p_requested: requested,
    });
    if (!error && typeof data === "string" && data.trim()) {
      return {
        documentNumber: data.trim(),
        fiscalYear: targetYear,
        allocatedByCounter: true,
      };
    }
  }

  return {
    documentNumber: `${params.prefix}-${targetYear}-0001`,
    fiscalYear: targetYear,
    allocatedByCounter: false,
  };
}

/**
 * Releases a sequence counter slot ONLY when a legacy creation failed and rolled back,
 * and ONLY if no later concurrent request has incremented past that exact sequence number.
 */
export async function releaseSequentialDocumentNumberAtomic(
  supabase: any,
  params: {
    organizationId?: string | null;
    prefix: DocumentPrefix;
    fiscalYear: number;
    documentNumber: string;
  }
): Promise<void> {
  const effectiveOrgId = (params.organizationId || "").trim();
  const parts = parseSequentialParts(params.prefix, params.documentNumber);
  if (!parts) return;

  if (
    supabase?.__connectionMode === "schema_per_tenant" &&
    supabase?.__schemaName &&
    Boolean(process.env.DATABASE_URL)
  ) {
    try {
      await withTenantTransaction(supabase.__schemaName, async (client) => {
        await client.query(
          `UPDATE document_sequences
              SET last_number = last_number - 1, updated_at = NOW()
            WHERE organization_id = $1 AND prefix = $2 AND fiscal_year = $3
              AND last_number = $4 AND last_number > 0`,
          [effectiveOrgId, params.prefix, parts.year, parts.seq]
        );
      });
    } catch {
      // Best-effort compensation when DB rolled back
    }
    return;
  }

  if (typeof supabase?.rpc === "function") {
    try {
      await supabase.rpc("release_document_number_on_rollback", {
        p_org_id: effectiveOrgId || supabase.__tenantCompanyId || "",
        p_prefix: params.prefix,
        p_year: parts.year,
        p_document_number: params.documentNumber,
      });
    } catch {
      // ignore
    }
  }
}
