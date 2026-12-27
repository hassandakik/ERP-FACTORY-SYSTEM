/**
 * The stored record of one balance-repair apply run.
 *
 * Apply writes one audit_log event per run (table "balance_repair_runs",
 * action "repair") in the same transaction as its repairs. The event holds
 * what undo needs, taken from the database at apply time: the ledger and
 * deposit values it replaced, the voucher lines it added, the vouchers it
 * un-deleted or retired, and the full inter_company_transfers rows it deleted.
 * It also holds a fingerprint of the snapshot apply returned to the client.
 *
 * Undo identifies the run by that event's id and rebuilds everything from the
 * stored event. The client snapshot only has to match the fingerprint; none
 * of its content is written. An undo writes a "reverse" event for the run, so
 * a second undo of the same run is refused.
 */
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { sanitizeAuditChanges, writeAuditEvent } from "../../services/audit";
import type { AuditChanges } from "../../services/audit/auditService";
import type { ApplySnapshot } from "../../services/balance-repair/_helpers";
import {
  REPAIR_RUN_TABLE,
  snapshotFingerprint,
  type StoredTransferRow,
} from "../../services/balance-repair/repairRunHelpers";
export {
  REPAIR_RUN_TABLE,
  RepairRunRefusal,
  snapshotFingerprint,
  loadRunForUndo,
  type StoredTransferRow,
  type StoredRepairRun,
  type RepairRunRefusalCode,
} from "../../services/balance-repair/repairRunHelpers";

type RunItem =
  | { kind: "ledger"; id: number; oldPaid: number }
  | { kind: "entry"; id: number }
  | { kind: "undeleted"; id: number }
  | { kind: "orphan"; id: number; voucherNumber: string }
  | { kind: "transfer"; row: StoredTransferRow }
  | { kind: "deposit"; contractId: number; oldFlag: boolean; oldPostedAmount: number };

/** Apply refused because its run cannot be recorded in full; answered with 422. */
export class RepairRunNotRecordableError extends Error {
  constructor() {
    super(
      "This repair cannot be recorded in full for undo (a value is too long for the audit record), so it was not applied"
    );
    this.name = "RepairRunNotRecordableError";
  }
}

/** Read the full transfer row before apply deletes it. */
export async function loadTransferRow(exec: DatabaseOrTransaction, transferId: number): Promise<StoredTransferRow> {
  const [row] = resultRows<Record<string, unknown>>(
    await exec.execute(sql`
      SELECT id, transfer_type, from_company_id, to_company_id, transfer_date::text AS transfer_date,
             amount::text AS amount, from_ledger_account_id, to_ledger_account_id, from_voucher_id,
             to_voucher_id, description, source_payment_id, created_at::text AS created_at
        FROM inter_company_transfers WHERE id = ${transferId}
    `)
  );
  const optional = (value: unknown) => (value === null || value === undefined ? null : Number(value));
  return {
    id: Number(row.id),
    transfer_type: String(row.transfer_type),
    from_company_id: Number(row.from_company_id),
    to_company_id: Number(row.to_company_id),
    transfer_date: String(row.transfer_date),
    amount: String(row.amount),
    from_ledger_account_id: Number(row.from_ledger_account_id),
    to_ledger_account_id: Number(row.to_ledger_account_id),
    from_voucher_id: optional(row.from_voucher_id),
    to_voucher_id: optional(row.to_voucher_id),
    description: row.description === null || row.description === undefined ? null : String(row.description),
    source_payment_id: optional(row.source_payment_id),
    created_at: String(row.created_at),
  };
}

/**
 * Write the run's audit event and return its id (the run id undo takes).
 * Refuses (throws) when the audit write would shorten anything, so a run is
 * never applied without a complete undo record.
 */
export async function recordRepairRun(
  exec: DatabaseOrTransaction,
  req: Request,
  companyId: number,
  snapshot: ApplySnapshot,
  transferRows: StoredTransferRow[]
): Promise<number> {
  const items: RunItem[] = [
    ...snapshot.ledgerSnapshots.map((s): RunItem => ({ kind: "ledger", id: s.id, oldPaid: s.oldPaid })),
    ...snapshot.voucherEntriesAdded.map((id): RunItem => ({ kind: "entry", id })),
    ...snapshot.vouchersUndeleted.map((v): RunItem => ({ kind: "undeleted", id: v.id })),
    ...snapshot.orphanedVouchersDeleted.map((v): RunItem => ({
      kind: "orphan",
      id: v.id,
      voucherNumber: v.voucherNumber,
    })),
    ...transferRows.map((row): RunItem => ({ kind: "transfer", row })),
    ...snapshot.depositSnapshots.map((s): RunItem => ({
      kind: "deposit",
      contractId: s.contractId,
      oldFlag: s.oldFlag,
      oldPostedAmount: s.oldPostedAmount,
    })),
  ];
  const changes: AuditChanges = {
    fingerprint: { new: snapshotFingerprint(snapshot) },
    items: { new: items },
  };
  if (JSON.stringify(sanitizeAuditChanges(changes)) !== JSON.stringify(changes)) {
    throw new RepairRunNotRecordableError();
  }
  const runKey = randomUUID();
  await writeAuditEvent(
    {
      userId: req.session.userId ?? "unknown",
      username: req.session.username || "unknown",
      companyId,
      action: "repair",
      tableName: REPAIR_RUN_TABLE,
      recordIdentifier: runKey,
      changes,
      reason: "balance-repair-apply",
    },
    exec
  );
  const [row] = resultRows<{ id: number }>(
    await exec.execute(sql`
      SELECT id FROM audit_log
       WHERE table_name = ${REPAIR_RUN_TABLE} AND action = 'repair'
         AND company_id = ${companyId} AND record_identifier = ${runKey}
    `)
  );
  return Number(row.id);
}

/** Record that the run was undone (refuses any later undo of it). */
export async function markRunUndone(
  exec: DatabaseOrTransaction,
  req: Request,
  companyId: number,
  repairRunId: number
): Promise<void> {
  await writeAuditEvent(
    {
      userId: req.session.userId ?? "unknown",
      username: req.session.username || "unknown",
      companyId,
      action: "reverse",
      tableName: REPAIR_RUN_TABLE,
      recordId: repairRunId,
      changes: { undone: { new: true } },
      reason: "balance-repair-undo",
    },
    exec
  );
}
