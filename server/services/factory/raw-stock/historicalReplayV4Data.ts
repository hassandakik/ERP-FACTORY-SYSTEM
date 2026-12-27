import { getErrorMessage } from "../../../lib/httpHandlers";
import { pool } from "../../../db";
import { REPLAY_ALGORITHM_VERSION } from "../historicalCostReplay";
import { parseExactUndoEnvelope } from "../../../routes/factory/raw-stock/restoreExactReplayCosts";

export function messageForError(error: unknown) {
  return getErrorMessage(error) || "Failed to undo historical replay";
}

export function readReplay(undoLogId: number, companyId: number) {
  return pool.query<{ snapshot: unknown }>(
    `SELECT snapshot
           FROM factory_recalc_undo_log
           WHERE id = $1 AND company_id = $2`,
    [undoLogId, companyId]
  );
}

export function requireUndoEnvelope(snapshot: unknown) {
  const envelope = parseExactUndoEnvelope(snapshot);
  if (!envelope) {
    throw Object.assign(new Error("Undo log is not an exact historical replay snapshot"), { statusCode: 409 });
  }
  if (envelope.algorithmVersion !== REPLAY_ALGORITHM_VERSION) {
    throw Object.assign(
      new Error("Undo snapshot algorithm differs from the current replay engine; manual review is required"),
      { statusCode: 409 }
    );
  }
  return envelope;
}
