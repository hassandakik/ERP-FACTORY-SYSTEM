/**
 * Full offline mode (Phase A): removes changes no PC needs any more.
 *
 * It runs wherever the change feed is installed, also while PC sync is switched
 * off, because the triggers keep recording. A PC that was away longer than this
 * is told so (410 OFFLINE_PC_SYNC_CURSOR_EXPIRED) and copies everything again.
 */
import type { Pool } from "pg";

/** New entries on a PC stop after 2 days without a sync, so a week is ample. */
export const PC_SYNC_KEEP_DAYS = 7;
const BATCH = 5_000;
const MAX_BATCHES = 400;

export async function cleanPcSyncChanges(db: Pick<Pool, "query">, batch: number = BATCH): Promise<number> {
  const { rows } = await db.query(
    "SELECT to_regprocedure('pc_sync.clean_up(integer, integer)') IS NOT NULL AS installed"
  );
  if (rows[0]?.installed !== true) return 0;
  let removed = 0;
  for (let i = 0; i < MAX_BATCHES; i += 1) {
    const result = await db.query("SELECT pc_sync.clean_up($1, $2) AS n", [PC_SYNC_KEEP_DAYS, batch]);
    const n = Number(result.rows[0]?.n ?? 0);
    removed += n;
    if (n < batch) break;
  }
  return removed;
}
