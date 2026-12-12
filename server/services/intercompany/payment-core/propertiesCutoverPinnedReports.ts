import { sql } from "drizzle-orm";
import { db, pool, type DbTransaction } from "../../../db";
import { pinnedDbClient, runWithPinnedDbClient } from "../../../lib/pinnedDbClient";
import { calculateGroupNetPosition, runWithGroupCompanyScope } from "../../../helpers/groupNetPosition";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { consolidatedAccountingReport } from "../../accounting/group-consolidation/groupConsolidationService";

/** An outer transaction on a single connection is required because the actual
 * report reads through both the application pool and Drizzle. Nested Drizzle
 * transactions become savepoints. The outer transaction NEVER commits.
 */
export async function runPinnedPropertiesRehearsal<T>(work: (tx: DbTransaction) => Promise<T>): Promise<T> {
  if (process.env.NODE_ENV !== "test" || pinnedDbClient()) {
    throw new Error("Independent cutover reporting requires a dedicated disposable rehearsal transaction");
  }
  const client = await pool.connect();
  let rolledBack = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
    const result = await runWithPinnedDbClient(client, () => db.transaction(work));
    await client.query("ROLLBACK");
    rolledBack = true;
    return result;
  } finally {
    if (!rolledBack) {
      try { await client.query("ROLLBACK"); }
      finally { client.release(true); }
    } else {
      client.release();
    }
  }
}

/** The normal report code must see the uncommitted accounting evidence. Each
 * member's transaction-local RLS setting is explicit, and member reads are
 * serialized by loadConsolidationMemberBalances.
 */
function scopedReportReader(tx: DbTransaction): typeof runWithGroupCompanyScope {
  return (companyId, authorized, work) => runWithGroupCompanyScope(companyId, authorized, async () => {
    const r = await tx.execute<{ related: string | null; maintenance: string | null }>(sql`
      SELECT current_setting('app.authorized_company_ids', true) AS related,
             current_setting('app.company_scope_maintenance', true) AS maintenance`);
    const scope = r.rows[0];
    if (!scope || scope.maintenance !== "off") throw new Error("Report requires active tenant RLS");
    await assertTransactionCompanyScope(tx, companyId);
    await tx.execute(sql`SELECT set_config('app.authorized_company_ids', '', true)`);
    // Failed reads abort the enclosing cutover. Never continue through a
    // partial report or reuse the physical connection before rollback.
    const result = await work();
    await tx.execute(sql`SELECT set_config('app.authorized_company_ids', ${scope.related ?? ""}, true)`);
    return result;
  });
}

export async function captureProductionGroupPositionTx(
  tx: DbTransaction, propertiesId: number, companyIds: readonly number[], asOf: string
) {
  if (!pinnedDbClient()) throw new Error("Group Net Position must use the cutover connection");
  try {
    return await calculateGroupNetPosition(asOf, new Set(companyIds), false, scopedReportReader(tx));
  } finally {
    await assertTransactionCompanyScope(tx, propertiesId);
  }
}

export async function capturePropertiesConsolidationTx(
  tx: DbTransaction, propertiesId: number, companyIds: readonly number[], asOf: string, strictMemberScope = false
) {
  if (!pinnedDbClient()) throw new Error("Independent report is not pinned to the cutover transaction");
  const allowed = new Set(companyIds);
  try {
    return await consolidatedAccountingReport({
      asOfDate: asOf,
      fromDate: asOf.slice(0, 4) + "-01-01",
      selectedCompanyIds: companyIds,
      allowedCompanyIds: allowed,
      withMemberScope: strictMemberScope ? scopedReportReader(tx) : (companyId, authorized, work) => runWithGroupCompanyScope(companyId, authorized, async () => {
        await assertTransactionCompanyScope(tx, companyId);
        return work();
      }),
    });
  } finally {
    await assertTransactionCompanyScope(tx, propertiesId);
  }
}
