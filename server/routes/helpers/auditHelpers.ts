import { db, type DatabaseOrTransaction } from "../../db";
import { logger } from "../../lib/logger";
import { auditLog } from "@shared/schema";
import { currentAuditActor } from "../../services/audit/auditActorContext";
import { normalizeAuditAction } from "./auditHelpersHelpers";
import type { AuditAction, EntrySnap, AuditChangeValue } from "./auditHelpersHelpers";
import {
  resolveVoucherEntryPartyNames,
  voucherEntryAccountLabel,
  type VoucherEntryParties,
} from "./voucherEntryPartyNames";
export {
  buildVoucherChangesForCreate,
  buildVoucherChangesForDelete,
  buildVoucherChangesForUpdate,
  buildItemLevelChanges,
} from "./auditHelpersHelpers";
export type { AuditAction } from "./auditHelpersHelpers";

export async function logAudit(
  params: {
    userId: string;
    username: string;
    companyId?: number | null;
    action: AuditAction;
    tableName: string;
    recordId?: number | null;
    recordIdentifier?: string | null;
    changes?: Record<string, { old?: AuditChangeValue; new?: AuditChangeValue }> | null;
  },
  // Optional transaction/connection handle. Pass the same `tx` used for the
  // financial write so the audit INSERT is atomic with it — if the audit
  // insert fails, the whole transaction (including the financial write)
  // rolls back instead of silently losing the audit trail. Defaults to the
  // pool-level `db` for existing non-transactional callers.
  dbConn: { insert: typeof db.insert } = db
) {
  try {
    // Phase 21 (A), AT4: an empty or "unknown" actor is the request's actor when known.
    const actorMissing = !String(params.userId ?? "").trim() || params.userId === "unknown";
    const actor = actorMissing ? currentAuditActor({ userId: "unknown", username: "unknown" }) : null;
    await dbConn.insert(auditLog).values({
      userId: actor?.userId ?? params.userId,
      username: actor?.username ?? params.username,
      companyId: params.companyId,
      action: normalizeAuditAction(params),
      tableName: params.tableName,
      recordId: params.recordId,
      recordIdentifier: params.recordIdentifier,
      changes: params.changes,
    });
  } catch (error) {
    logger.error("Error logging audit:", { error: error });
    throw error;
  }
}

export async function snapshotVoucherEntries(
  entries: Array<
    VoucherEntryParties & {
      debitAmount?: string | null;
      creditAmount?: string | null;
      narration?: string | null;
    }
  >,
  // Wave 12: an audit written in a transaction resolves names on that transaction.
  reader: DatabaseOrTransaction = db
): Promise<EntrySnap[]> {
  const names = await resolveVoucherEntryPartyNames(entries, reader);

  return entries.map((e) => {
    const account = voucherEntryAccountLabel(e, names);
    const snap: EntrySnap = { account, debit: e.debitAmount || "0", credit: e.creditAmount || "0" };
    if (e.narration) snap.narration = e.narration;
    return snap;
  });
}
