import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../../db";
import { withTradeScope } from "../../intercompany/tradeSync";
import { lockCompany } from "../../../lib/companyLocks";

export type HandoverDatabaseScope = { activeCompanyId: number; authorizedCompanyIds: string };
export type HandoverTx = DbTransaction;
export type HandoverIdentity = { initiatingCompanyId: number; actorUserId: string; actorRole: string };

/**
 * One transaction scoped to both companies of a handover (database RLS scope
 * plus the request runtime scope the posting engine checks), holding the same
 * per-company advisory locks as the ordinary account migration.
 */
export function runStatementHandoverTransaction<T>(
  scope: HandoverDatabaseScope,
  identity: HandoverIdentity,
  pair: { srcCompanyId: number; destCompanyId: number },
  work: (tx: DbTransaction) => Promise<T>
): Promise<T> {
  return withTradeScope(identity, [pair.srcCompanyId, pair.destCompanyId], () =>
    db.transaction(async (tx) => {
      await tx.execute(sql`SELECT
        set_config('app.company_scope_maintenance', 'off', true),
        set_config('app.current_company_id', ${String(scope.activeCompanyId)}, true),
        set_config('app.authorized_company_ids', ${scope.authorizedCompanyIds}, true)`);
      for (const companyId of [pair.srcCompanyId, pair.destCompanyId].sort((a, b) => a - b)) {
        await lockCompany(tx, "accountMigration", companyId);
      }
      return work(tx);
    })
  );
}
