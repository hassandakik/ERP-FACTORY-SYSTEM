import { pool } from "../db";
import { pinnedDbClient, runWithPinnedDbClient } from "./pinnedDbClient";

/** One repeatable-read snapshot for all report queries, including existing
 * Drizzle and raw pool readers. Rollback ends the read-only transaction. */
export async function withHistoryReadSnapshot<T>(work: () => Promise<T>): Promise<T> {
  if (pinnedDbClient()) throw new Error("A complete history requires its own read-only snapshot");
  const client = await pool.connect();
  let reusable = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result = await runWithPinnedDbClient(client, work);
    await client.query("ROLLBACK");
    reusable = true;
    return result;
  } finally {
    if (!reusable) {
      try { await client.query("ROLLBACK"); } catch { /* discard broken lease */ }
      client.release(true);
    } else client.release();
  }
}
