import { sql } from "drizzle-orm";
import type { DbTransaction } from "../db";
import { db } from "../db";
import { BaleStatusChangeRefusal } from "../services/factory/baleStatusPolicy";
import { writeAuditEvent } from "../services/audit/auditService";

type Snapshot = {
  id: number; company_id: number; reference_number: string; bale_code: string;
  product_name: string | null; weight_kg: string | number; cost_per_kg: string | number;
  total_cost: string | number; grade: string | null; stock_entry_date: string | null;
  pressed_at: string | null; finalized_at: string | null; worker_name: string | null;
  created_at: string; updated_at: string; deleted_at: string; erp_location_id: number | null;
};

type Archive = { audit_id: number; snapshot: Snapshot };

/** Only the scheduler's immutable, company-scoped deleted-row snapshot is
 * eligible. A surviving label must independently name the same ID and ref. */
export async function findPurgedBaleSnapshot(executor: Pick<DbTransaction, "execute">, companyId: number, id: number) {
  const result = await executor.execute<Archive>(sql`
    SELECT a.id AS audit_id, a.changes->'row'->'old' AS snapshot
    FROM audit_log a
    WHERE a.company_id = ${companyId} AND a.record_id = ${id}
      AND a.table_name = 'factory_bales' AND a.action = 'delete'
      AND a.username = 'scheduler:soft-delete-purge'
      AND a.changes->'permanentDelete'->>'new' = 'true'
      AND a.changes->'row'->'old'->>'id' = ${String(id)}
      AND a.changes->'row'->'old'->>'company_id' = ${String(companyId)}
      AND a.changes->'row'->'old'->>'status' = 'DELETED'
      AND a.changes->'row'->'old'->>'deleted_at' IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM bale_label_prints l
        WHERE l.company_id = ${companyId} AND l.production_bale_id = ${id}
          AND upper(trim(l.reference_number)) = upper(trim(a.changes->'row'->'old'->>'reference_number'))
      )
      AND NOT EXISTS (
        SELECT 1 FROM factory_bales b WHERE b.id = ${id}
          OR (b.company_id = ${companyId} AND upper(trim(b.reference_number)) =
              upper(trim(a.changes->'row'->'old'->>'reference_number')))
      )
    ORDER BY a.created_at DESC, a.id DESC LIMIT 1
  `);
  return result.rows[0] ?? null;
}

export async function loadPurgedBaleInfo(companyId: number, id: number, reference: string) {
  const archive = await findPurgedBaleSnapshot(db, companyId, id);
  if (!archive || archive.snapshot.reference_number.trim().toUpperCase() !== reference.trim().toUpperCase()) return null;
  const b = archive.snapshot;
  return {
    id: b.id, baleCode: b.bale_code, status: "DELETED", archivedRecord: true,
    productName: b.product_name, weightKg: String(b.weight_kg ?? 0),
    costPerKg: String(b.cost_per_kg ?? 0), totalCost: String(b.total_cost ?? 0),
    grade: b.grade, stockEntryDate: b.stock_entry_date,
    pressedAt: b.pressed_at ? new Date(b.pressed_at) : null,
    finalizedAt: b.finalized_at ? new Date(b.finalized_at) : null,
    workerName: b.worker_name, createdAt: new Date(b.created_at), updatedAt: new Date(b.updated_at),
    deletedAt: new Date(b.deleted_at),
  };
}

/** Recover only the deleted record, never inventory or accounting. The caller
 * holds the company queue lock. Stock restoration is a separate decision. */
export async function recoverPurgedBaleRecordTx(
  tx: DbTransaction, companyId: number, id: number, actorId: string, actorName: string, reason: string
) {
  const archive = await findPurgedBaleSnapshot(tx, companyId, id);
  if (!archive) return null;
  const b = archive.snapshot;
  // Populate the original table row, keeping every surviving historical column.
  // New mandatory columns or invalid foreign keys cause rollback rather than
  // substituting invented data. Do not overwrite any existing ID/reference.
  const result = await tx.execute<{ id: number; status: string }>(sql`
    INSERT INTO factory_bales
    SELECT (jsonb_populate_record(NULL::factory_bales, ${JSON.stringify(b)}::jsonb)).*
    ON CONFLICT DO NOTHING
    RETURNING id, status
  `);
  const restored = result.rows[0];
  if (!restored) throw new BaleStatusChangeRefusal("The original bale ID or reference is already in use.", [
    { id, from: "DELETED", to: "DELETED" },
  ]);
  await writeAuditEvent({
    userId: actorId, username: actorName, companyId, action: "restore",
    tableName: "factory_bales", recordId: id, recordIdentifier: b.reference_number,
    changes: { recoveredDeletedRecord: { new: true }, sourceAuditId: { new: archive.audit_id }, reason: { new: reason } },
  }, tx);
  return restored;
}
