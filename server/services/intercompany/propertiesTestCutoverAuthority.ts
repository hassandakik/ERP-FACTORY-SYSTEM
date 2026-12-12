import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import type { CutoverActor } from "./payment-core/applySupplierTransferRehearsalTx";
import { TradingImportError } from "./container-trading-workbook/containerTradingWorkbook";
import { productionOtwDatabase, type ProductionDatabaseIdentity } from "./historical-receipt/propertiesProductionCutoverApproval";

export const TEST_CUTOVER_CONFIRMATION = "TRANSFER OTW ON TEST DATABASE";
export const TEST_CUTOVER_ENABLE = "COMMIT_ISOLATED_TEST_ONLY";

type Env = Record<string, string | undefined>;

/** Never accept a database identity or an activation flag from an HTTP body.
 * The operator must explicitly identify both the source and the separate copy.
 * A server configured for the source DB cannot pass this check.
 */
export function testCutoverTarget(env: Env = process.env): string | null {
  if (env.PROPERTIES_PRODUCTION_OTW_ENABLE || env.PROPERTIES_TEST_CUTOVER_ENABLE !== TEST_CUTOVER_ENABLE) return null;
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
const productionWriters = new WeakSet<DbTransaction>();
export function isProductionCutoverWriter(tx: DbTransaction) { return productionWriters.has(tx); }

/** Only the complete, explicitly enabled test transaction may use this
 * capability. A normal preview or another transaction cannot inherit it.
 * Test-only CLI rehearsals retain their existing NODE_ENV guard.
 */
export function cutoverWriterIsRehearsal(tx: DbTransaction, actor: CutoverActor): boolean {
  if (!hasRolePermission(actor.role, "system.developer")) throw new TradingImportError(403, "Developer authority required");
  if (testWriters.has(tx) || productionWriters.has(tx)) return false;
  if (process.env.NODE_ENV === "test") return true;
  throw new TradingImportError(403, "Historical cutover writer is disabled outside the authorized test transaction");
}

export async function withAuthorizedTestCutoverWriter<T>(
  tx: DbTransaction, actor: CutoverActor, work: (username: string, databaseName: string) => Promise<T>
): Promise<T> {
  if (!hasRolePermission(actor.role, "system.developer") || testWriters.has(tx)) throw new TradingImportError(403, "Developer test authority required");
  const result = await tx.execute<{ db: string }>(sql`SELECT current_database() AS db`);
  const databaseName = assertTestCutoverDatabase(result.rows[0]?.db ?? "");
  return withVerifiedCutoverActor(tx, actor, testWriters, (username) => work(username, databaseName));
}

export async function withAuthorizedProductionCutoverWriter<T>(
  tx: DbTransaction, actor: CutoverActor,
  work: (username: string, database: NonNullable<ReturnType<typeof productionOtwDatabase>>) => Promise<T>
): Promise<T> {
  if (!hasRolePermission(actor.role, "system.developer") || productionWriters.has(tx) || testWriters.has(tx))
    throw new TradingImportError(403, "Developer production authority is required");
  const identity = await tx.execute<ProductionDatabaseIdentity>(sql`
    SELECT current_database() AS db, system_identifier::text AS cluster,
      NOT pg_is_in_recovery() AS "primary", NOT (rolsuper OR rolbypassrls) AS "rlsRole"
    FROM pg_control_system(), pg_roles WHERE rolname=current_user`);
  const database = productionOtwDatabase(identity.rows[0]);
  if (!database) throw new TradingImportError(403, "Production transfer requires the configured primary production database");
  return withVerifiedCutoverActor(tx, actor, productionWriters, (username) => work(username, database));
}

async function withVerifiedCutoverActor<T>(
  tx: DbTransaction, actor: CutoverActor, writers: WeakSet<DbTransaction>, work: (username: string) => Promise<T>
): Promise<T> {
  const user = await tx.execute<{ username: string; active: boolean; role: string | null }>(sql`
    SELECT u.username, u.active, to_jsonb(u)->>'role' AS role
    FROM users u WHERE u.id = ${actor.userId} FOR SHARE
  `);
  const roles = await tx.execute<{ role: string }>(sql`
    SELECT role FROM user_company_roles WHERE user_id = ${actor.userId} FOR SHARE
  `);
  const record = user.rows[0];
  if (!record?.active || !record.username ||
      (!hasRolePermission(record.role, "system.developer") && !roles.rows.some(r => hasRolePermission(r.role, "system.developer")))) {
    throw new TradingImportError(403, "Current active Developer authority could not be verified");
  }
  writers.add(tx);
  try { return await work(record.username); }
  finally { writers.delete(tx); }
}
