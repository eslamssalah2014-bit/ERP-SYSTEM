import crypto from "crypto";
import { withTenantTransaction } from "@/lib/server/pg-pool";
import { mapRpcErrorToArabic } from "@/lib/server/rpc-posting";

if (typeof window !== "undefined") {
  throw new Error("SECURITY_VIOLATION: atomic-journal.ts is strictly server-only.");
}

export interface JournalEntryInsertRow {
  id?: string | null;
  organization_id: string | null;
  branch_id?: string | null;
  entry_number: string;
  date: string;
  reference_type: string;
  reference_id?: string | null;
  description: string;
  total_debit: number;
  total_credit: number;
  is_balanced: boolean;
  status?: string;
  created_by?: string | null;
}

export interface JournalLineInsertRow {
  id?: string | null;
  journal_entry_id?: string;
  account_id: string | null;
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  cost_center_id?: string | null;
  description?: string | null;
}

function shouldUsePgTransaction(supabase: any): boolean {
  return Boolean(
    supabase &&
      supabase.__connectionMode === "schema_per_tenant" &&
      supabase.__schemaName &&
      String(process.env.DATABASE_URL || "").trim()
  );
}

/**
 * Inserts a journal entry header AND all of its lines atomically inside ONE database transaction
 * when running on schema_per_tenant + DATABASE_URL.
 * When running over REST (e.g. PostgREST without direct pg or isolated mock DB), creates the header
 * as 'draft', inserts all lines in a single statement, and promotes status so 00013 deferred balance
 * triggers never reject an intermediate commit.
 */
export async function insertJournalEntryWithLinesAtomic(
  supabase: any,
  entryRow: JournalEntryInsertRow,
  lineRows: JournalLineInsertRow[],
  action = "create_journal_entry"
): Promise<{ entry: any; lines: any[] }> {
  const jeId = entryRow.id || crypto.randomUUID();
  const targetStatus = entryRow.status || "posted";
  const normalizedLines = (lineRows || []).map((l) => ({
    id: l.id || crypto.randomUUID(),
    journal_entry_id: jeId,
    account_id: l.account_id,
    account_code: l.account_code,
    account_name: l.account_name,
    debit: Number(l.debit) || 0,
    credit: Number(l.credit) || 0,
    cost_center_id: l.cost_center_id || null,
    description: l.description ?? null,
  }));

  const normalizedEntry = {
    id: jeId,
    organization_id: entryRow.organization_id,
    branch_id: entryRow.branch_id || null,
    entry_number: entryRow.entry_number,
    date: entryRow.date,
    reference_type: entryRow.reference_type,
    reference_id: entryRow.reference_id || null,
    description: entryRow.description,
    total_debit: Number(entryRow.total_debit) || 0,
    total_credit: Number(entryRow.total_credit) || 0,
    is_balanced: Boolean(entryRow.is_balanced),
    status: targetStatus,
    created_by: entryRow.created_by ?? null,
  };

  if (shouldUsePgTransaction(supabase)) {
    try {
      const inserted = await withTenantTransaction(supabase.__schemaName, async (client) => {
        const jeRes = await client.query(
          `INSERT INTO journal_entries (
             id, organization_id, branch_id, entry_number, date, reference_type, reference_id,
             description, total_debit, total_credit, is_balanced, status, created_by
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           RETURNING *`,
          [
            normalizedEntry.id,
            normalizedEntry.organization_id,
            normalizedEntry.branch_id,
            normalizedEntry.entry_number,
            normalizedEntry.date,
            normalizedEntry.reference_type,
            normalizedEntry.reference_id,
            normalizedEntry.description,
            normalizedEntry.total_debit,
            normalizedEntry.total_credit,
            normalizedEntry.is_balanced,
            normalizedEntry.status,
            normalizedEntry.created_by,
          ]
        );

        if (normalizedLines.length > 0) {
          await client.query(
            `INSERT INTO journal_lines (
               id, journal_entry_id, account_id, account_code, account_name,
               debit, credit, cost_center_id, description
             )
             SELECT x.id, $2::uuid, x.account_id, x.account_code, x.account_name,
                    x.debit, x.credit, x.cost_center_id, x.description
               FROM jsonb_to_recordset($1::jsonb) AS x(
                 id uuid,
                 account_id uuid,
                 account_code text,
                 account_name text,
                 debit numeric,
                 credit numeric,
                 cost_center_id uuid,
                 description text
               )`,
            [JSON.stringify(normalizedLines), jeId]
          );
        }

        return jeRes.rows[0];
      });

      return { entry: inserted, lines: normalizedLines };
    } catch (err: any) {
      throw mapRpcErrorToArabic(err, action);
    }
  }

  // REST / mock fallback: draft header -> lines -> promote status (atomic vs 00013 deferred trigger)
  const useDraftPromote = targetStatus === "posted" && normalizedLines.length > 0;
  const { data: createdJE, error: jeErr } = await supabase
    .from("journal_entries")
    .insert([{ ...normalizedEntry, status: useDraftPromote ? "draft" : targetStatus }])
    .select()
    .single();

  if (jeErr || !createdJE) {
    throw mapRpcErrorToArabic(jeErr || new Error("Failed to insert journal entry"), action);
  }

  if (normalizedLines.length > 0) {
    const { error: jlErr } = await supabase.from("journal_lines").insert(normalizedLines);
    if (jlErr) {
      await supabase.from("journal_entries").delete().eq("id", createdJE.id);
      throw mapRpcErrorToArabic(jlErr, action);
    }
  }

  if (useDraftPromote) {
    const { data: promotedJE, error: promErr } = await supabase
      .from("journal_entries")
      .update({ status: targetStatus })
      .eq("id", createdJE.id)
      .select()
      .single();
    if (promErr) {
      await supabase.from("journal_entries").delete().eq("id", createdJE.id);
      throw mapRpcErrorToArabic(promErr, action);
    }
    return { entry: promotedJE || { ...createdJE, status: targetStatus }, lines: normalizedLines };
  }

  return { entry: createdJE, lines: normalizedLines };
}

/**
 * Updates a journal entry header and optionally replaces its lines in ONE database transaction.
 */
export async function updateJournalEntryWithLinesAtomic(
  supabase: any,
  jeId: string,
  updateHeader: Record<string, any>,
  newLineRows: JournalLineInsertRow[] | null,
  action = "update_journal_entry"
): Promise<any> {
  const normalizedLines =
    newLineRows !== null
      ? newLineRows.map((l) => ({
          id: l.id || crypto.randomUUID(),
          journal_entry_id: jeId,
          account_id: l.account_id,
          account_code: l.account_code,
          account_name: l.account_name,
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
          cost_center_id: l.cost_center_id || null,
          description: l.description ?? null,
        }))
      : null;

  if (shouldUsePgTransaction(supabase)) {
    try {
      return await withTenantTransaction(supabase.__schemaName, async (client) => {
        const allowedCols = ["date", "description", "total_debit", "total_credit", "is_balanced", "status"];
        const setParts: string[] = [];
        const vals: any[] = [jeId];
        for (const col of allowedCols) {
          if (updateHeader[col] !== undefined) {
            vals.push(updateHeader[col]);
            setParts.push(`${col} = $${vals.length}`);
          }
        }

        let updatedRow: any = null;
        if (setParts.length > 0) {
          const updRes = await client.query(
            `UPDATE journal_entries SET ${setParts.join(", ")} WHERE id = $1 RETURNING *`,
            vals
          );
          updatedRow = updRes.rows[0] || null;
        } else {
          const selRes = await client.query(`SELECT * FROM journal_entries WHERE id = $1`, [jeId]);
          updatedRow = selRes.rows[0] || null;
        }

        if (normalizedLines !== null) {
          await client.query(`DELETE FROM journal_lines WHERE journal_entry_id = $1`, [jeId]);
          if (normalizedLines.length > 0) {
            await client.query(
              `INSERT INTO journal_lines (
                 id, journal_entry_id, account_id, account_code, account_name,
                 debit, credit, cost_center_id, description
               )
               SELECT x.id, $2::uuid, x.account_id, x.account_code, x.account_name,
                      x.debit, x.credit, x.cost_center_id, x.description
                 FROM jsonb_to_recordset($1::jsonb) AS x(
                   id uuid,
                   account_id uuid,
                   account_code text,
                   account_name text,
                   debit numeric,
                   credit numeric,
                   cost_center_id uuid,
                   description text
                 )`,
              [JSON.stringify(normalizedLines), jeId]
            );
          }
        }

        return updatedRow;
      });
    } catch (err: any) {
      throw mapRpcErrorToArabic(err, action);
    }
  }

  // REST / mock fallback
  if (normalizedLines !== null) {
    const { data: currJE } = await supabase.from("journal_entries").select("status").eq("id", jeId).maybeSingle();
    const targetStatus = updateHeader.status ?? currJE?.status ?? "posted";
    if (targetStatus === "posted") {
      await supabase.from("journal_entries").update({ status: "draft" }).eq("id", jeId);
    }
    await supabase.from("journal_lines").delete().eq("journal_entry_id", jeId);
    if (normalizedLines.length > 0) {
      const { error: insErr } = await supabase.from("journal_lines").insert(normalizedLines);
      if (insErr) throw mapRpcErrorToArabic(insErr, action);
    }
    const { data: je, error: updErr } = await supabase
      .from("journal_entries")
      .update({ ...updateHeader, status: targetStatus })
      .eq("id", jeId)
      .select()
      .single();
    if (updErr) throw mapRpcErrorToArabic(updErr, action);
    return je;
  }

  const { data: je, error: updErr } = await supabase
    .from("journal_entries")
    .update(updateHeader)
    .eq("id", jeId)
    .select()
    .single();
  if (updErr) throw mapRpcErrorToArabic(updErr, action);
  return je;
}

/**
 * Deletes journal entries and their lines in ONE transaction (or parent-first ON DELETE CASCADE
 * in REST fallback so 00013 triggers never see orphaned line deletions on a posted header).
 */
export async function deleteJournalEntriesByIdsAtomic(supabase: any, jeIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set((jeIds || []).filter(Boolean)));
  if (uniqueIds.length === 0) return;

  if (shouldUsePgTransaction(supabase)) {
    await withTenantTransaction(supabase.__schemaName, async (client) => {
      await client.query(`DELETE FROM journal_lines WHERE journal_entry_id = ANY($1::uuid[])`, [uniqueIds]);
      await client.query(`DELETE FROM journal_entries WHERE id = ANY($1::uuid[])`, [uniqueIds]);
    });
    return;
  }

  // Delete header first (ON DELETE CASCADE cleans up lines in the same SQL statement on Postgres),
  // then delete journal_lines for isolated in-memory JSON stores (0 rows in Postgres, harmless).
  const { error: delErr } = await supabase.from("journal_entries").delete().in("id", uniqueIds);
  if (delErr) throw delErr;
  try {
    await supabase.from("journal_lines").delete().in("journal_entry_id", uniqueIds);
  } catch {
    // Ignore on Postgres where ON DELETE CASCADE already removed child lines
  }
}
