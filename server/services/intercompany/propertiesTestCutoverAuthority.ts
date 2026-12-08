import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import type { CutoverActor } from "./applySupplierTransferRehearsalTx";
import { TradingImportError } from "./containerTradingWorkbook";

export const TEST_CUTOVER_CONFIRMATION = "TRANSFER OTW ON TEST DATABASE";
export const TEST_CUTOVER_ENABLE = "COMMIT_ISOLATED_TEST_ONLY";

type Env = Record<string, string | undefined>;

/** Never accept a database identity or an activation flag from an HTTP body.
 * The operator must explicitly identify both the source and the separate copy.
 * A server configured for the source DB cannot pass this check.
 */
export function testCutoverTarget(env: Env = process.env): string | null {
  if (env.PROPERTIES_TEST_CUTOVER_ENABLE !== TEST_CUTOVER_ENABLE) return null;
  const target = env.PROPERTIES_TEST_CUTOVER_DATABASE?.trim();
  const source = env.PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE?.trim();
  if (!target || !source || target.toLowerCase() === source.toLowerCase() || !env.DATABASE_URL) return null;
  try {
    const url = new URL(env.DATABASE_URL);
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname) return null;
    if (decodeURIComponent(url.pathname.slice(1)) !== target) return null;
    return target;
  } catch { return null; }
}

export function assertTestCutoverDatabase(actual: string, env: Env = process.env): string {
  const target = testCutoverTarget(env);
  if (!target || actual !== target) {
    throw new TradingImportError(403, "Permanent test transfer is disabled: configure the separate test database and verify the actual connection.");
  }
  return target;
}

const testWriters = new WeakSet<DbTransaction>();

/** Only the complete, explicitly enabled test transaction may use this
 * capability. A normal preview or another transaction cannot inherit it.
 * Test-only CLI rehearsals retain their existing NODE_ENV guard.
 */
export function cutoverWriterIsRehearsal(tx: DbTransaction, actor: CutoverActor): boolean {
  if (actor.role !== "Developer") throw new TradingImportError(403, "Developer authority required");
  if (testWriters.has(tx)) return false;
  if (process.env.NODE_ENV === "test") return true;
  throw new TradingImportError(403, "Historical cutover writer is disabled outside the authorized test transaction");
}

export async function withAuthorizedTestCutoverWriter<T>(
  tx: DbTransaction, actor: CutoverActor, work: (username: string, databaseName: string) => Promise<T>
): Promise<T> {
  if (actor.role !== "Developer" || testWriters.has(tx)) throw new TradingImportError(403, "Developer test authority required");
  const result = await tx.execute<{ db: string }>(sql`SELECT current_database() AS db`);
  const databaseName = assertTestCutoverDatabase(result.rows[0]?.db ?? "");
  const user = await tx.execute<{ username: string; active: boolean; role: string | null }>(sql`
    SELECT u.username, u.active, to_jsonb(u)->>'role' AS role
    FROM users u WHERE u.id = ${actor.userId} FOR SHARE
  `);
  const roles = await tx.execute<{ role: string }>(sql`
    SELECT role FROM user_company_roles WHERE user_id = ${actor.userId} FOR SHARE
  `);
  const record = user.rows[0];
  if (!record?.active || !record.username ||
      (record.role !== "Developer" && !roles.rows.some(r => r.role === "Developer"))) {
    throw new TradingImportError(403, "Current active Developer authority could not be verified");
  }
  testWriters.add(tx);
  try { return await work(record.username, databaseName); }
  finally { testWriters.delete(tx); }
}
