import { db, pool, type DbTransaction } from "../../db";
import { pinnedDbClient, runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { runWithGroupCompanyScope } from "../../helpers/groupNetPosition";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { consolidatedAccountingReport } from "../accounting/groupConsolidationService";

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
export async function capturePropertiesConsolidationTx(
  tx: DbTransaction, propertiesId: number, companyIds: readonly number[], asOf: string
) {
  if (!pinnedDbClient()) throw new Error("Independent report is not pinned to the cutover transaction");
  const allowed = new Set(companyIds);
  try {
    return await consolidatedAccountingReport({
      asOfDate: asOf,
      fromDate: asOf.slice(0, 4) + "-01-01",
      selectedCompanyIds: companyIds,
      allowedCompanyIds: allowed,
      withMemberScope: (companyId, authorized, work) => runWithGroupCompanyScope(companyId, authorized, async () => {
        await assertTransactionCompanyScope(tx, companyId);
        return work();
      }),
    });
  } finally {
    await assertTransactionCompanyScope(tx, propertiesId);
  }
}
