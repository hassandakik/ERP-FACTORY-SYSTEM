// Extracted from ./repairRun.ts
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";

export const REPAIR_RUN_TABLE = "balance_repair_runs";

/** A full inter_company_transfers row as apply deleted it (numeric and date columns as text). */
export interface StoredTransferRow {
  id: number;
  transfer_type: string;
  from_company_id: number;
  to_company_id: number;
  transfer_date: string;
  amount: string;
  from_ledger_account_id: number;
  to_ledger_account_id: number;
  from_voucher_id: number | null;
  to_voucher_id: number | null;
  description: string | null;
  source_payment_id: number | null;
  created_at: string;
}

/** What undo reverts, as the stored run recorded it. */
export interface StoredRepairRun {
  ledger: { id: number; oldPaid: number }[];
  entriesAdded: number[];
  vouchersUndeleted: number[];
  orphanedVouchers: { id: number; voucherNumber: string }[];
  transfers: StoredTransferRow[];
  deposits: { contractId: number; oldFlag: boolean; oldPostedAmount: number }[];
}

export type RepairRunRefusalCode =
  | "REPAIR_SNAPSHOT_MISSING"
  | "REPAIR_RUN_NOT_FOUND"
  | "REPAIR_RUN_INVALID"
  | "REPAIR_SNAPSHOT_MISMATCH"
  | "REPAIR_RUN_ALREADY_UNDONE"
  | "REPAIR_UNDO_TARGET_MISSING"
  | "REPAIR_UNDO_NUMBER_TAKEN";

/** An undo refused because of the stored run; answered with 409. */
export class RepairRunRefusal extends Error {
  constructor(
    readonly code: RepairRunRefusalCode,
    message: string
  ) {
    super(message);
    this.name = "RepairRunRefusal";
  }
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
        .map((key) => [key, canonical((value as Record<string, unknown>)[key])])
    );
  }
  return value;
}

/** SHA-256 of the snapshot's canonical JSON (sorted keys), as the client receives it. */
export function snapshotFingerprint(snapshot: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(canonical(snapshot)) ?? "")
    .digest("hex");
}

const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;

const isNum = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const isText = (value: unknown): value is string => typeof value === "string";

const isOptionalId = (value: unknown) => value === null || isId(value);

function isTransferRow(row: unknown): row is StoredTransferRow {
  if (!row || typeof row !== "object") return false;
  const r = row as Record<string, unknown>;
  return (
    isId(r.id) &&
    isText(r.transfer_type) &&
    isId(r.from_company_id) &&
    isId(r.to_company_id) &&
    isText(r.transfer_date) &&
    isText(r.amount) &&
    isId(r.from_ledger_account_id) &&
    isId(r.to_ledger_account_id) &&
    isOptionalId(r.from_voucher_id) &&
    isOptionalId(r.to_voucher_id) &&
    (r.description === null || isText(r.description)) &&
    isOptionalId(r.source_payment_id) &&
    isText(r.created_at)
  );
}

function parseItems(items: unknown): StoredRepairRun {
  const invalid = () =>
    new RepairRunRefusal("REPAIR_RUN_INVALID", "The stored record of this repair is incomplete; it cannot be undone");
  if (!Array.isArray(items)) throw invalid();
  const run: StoredRepairRun = {
    ledger: [],
    entriesAdded: [],
    vouchersUndeleted: [],
    orphanedVouchers: [],
    transfers: [],
    deposits: [],
  };
  for (const raw of items as Array<Record<string, unknown>>) {
    if (!raw || typeof raw !== "object") throw invalid();
    if (raw.kind === "ledger" && isId(raw.id) && isNum(raw.oldPaid))
      run.ledger.push({ id: raw.id, oldPaid: raw.oldPaid });
    else if (raw.kind === "entry" && isId(raw.id)) run.entriesAdded.push(raw.id);
    else if (raw.kind === "undeleted" && isId(raw.id)) run.vouchersUndeleted.push(raw.id);
    else if (raw.kind === "orphan" && isId(raw.id) && isText(raw.voucherNumber))
      run.orphanedVouchers.push({
        id: raw.id,
        voucherNumber: raw.voucherNumber,
      });
    else if (raw.kind === "transfer" && isTransferRow(raw.row)) run.transfers.push(raw.row);
    else if (isDeposit(raw) && isNum(raw.oldPostedAmount))
      run.deposits.push({
        contractId: raw.contractId,
        oldFlag: raw.oldFlag,
        oldPostedAmount: raw.oldPostedAmount,
      });
    else throw invalid();
  }
  return run;
}

/**
 * Load the run undo was asked for, locked for this transaction, and check the
 * client snapshot against it. Refuses (409) a missing id, a run that does not
 * exist or is another company's, a snapshot that does not match, and a run
 * already undone. Returns only what the stored record says.
 */
export async function loadRunForUndo(
  exec: DatabaseOrTransaction,
  companyId: number,
  repairRunId: unknown,
  snapshot: unknown
): Promise<StoredRepairRun> {
  const runId = Number(repairRunId);
  const notFound = new RepairRunRefusal(
    "REPAIR_RUN_NOT_FOUND",
    "No stored record of this repair was found for the active company. Repairs applied before undo records were kept cannot be undone"
  );
  if (repairRunId === undefined || repairRunId === null || repairRunId === "" || !isId(runId)) throw notFound;
  const [row] = resultRows<{ company_id: number | null; changes: unknown }>(
    await exec.execute(sql`
      SELECT company_id, changes FROM audit_log
       WHERE id = ${runId} AND table_name = ${REPAIR_RUN_TABLE} AND action = 'repair'
       FOR UPDATE
    `)
  );
  if (!row || Number(row.company_id) !== companyId) throw notFound;

  const changes = (row.changes ?? {}) as Record<string, { new?: unknown } | undefined>;
  const fingerprint = changes.fingerprint?.new;
  if (!isText(fingerprint)) {
    throw new RepairRunRefusal(
      "REPAIR_RUN_INVALID",
      "The stored record of this repair is incomplete; it cannot be undone"
    );
  }
  const run = parseItems(changes.items?.new);
  if (snapshotFingerprint(snapshot) !== fingerprint) {
    throw new RepairRunRefusal(
      "REPAIR_SNAPSHOT_MISMATCH",
      "The undo snapshot does not match the stored record of this repair"
    );
  }

  const undone = resultRows(
    await exec.execute(sql`
      SELECT 1 FROM audit_log
       WHERE table_name = ${REPAIR_RUN_TABLE} AND action = 'reverse'
         AND record_id = ${runId} AND company_id = ${companyId}
       LIMIT 1
    `)
  );
  if (undone.length > 0) {
    throw new RepairRunRefusal("REPAIR_RUN_ALREADY_UNDONE", "This repair has already been undone");
  }
  return run;
}

function isDeposit(
  raw: Record<string, unknown>
): raw is Record<string, unknown> & { contractId: number; oldFlag: boolean } {
  return raw.kind === "deposit" && isId(raw.contractId) && typeof raw.oldFlag === "boolean";
}
