/**
 * Named locks that make changes of one kind wait for each other inside a company.
 * A lock is held until the transaction ends.
 *
 * Two places only wait for each other when they use the same number or text, so
 * never change a value here: an older server still running during a deployment, or
 * a database trigger, would stop waiting. When a transaction needs several locks,
 * take them in the order the other places do.
 */
import { sql, type SQL } from "drizzle-orm";

export const COMPANY_LOCKS = {
  /** Factory bales, priority queue and loading scans. */
  priorityScan: 73202,
  /** Bonus rates, approvals and payments. Take it before `weeklyBonusMethod`. */
  productionBonus: 84023,
  weeklyBonusMethod: 7643,
  /** Trades and payments between linked companies. Lock the selling (source) company. */
  linkedTrade: 741235,
  /** Posting takes it shared, closing a period takes it alone. Database triggers use it too. */
  closedPeriod: 74122,
  accountMigration: "account-migration",
  inventoryCutover: "gl_inventory_cutover",
  /** Cost centre splits. Database triggers use it too. */
  costCenterAllocations: 721031,
  containerPlan: 731204,
  containerPlanBales: 731205,
  containerPlanAllocations: 731206,
  productionWorkerLinks: 7319,
  goldenCoastMonthlyClose: 73111,
  retailInventoryOpening: 2026_10_174,
  /** Take it before a Factory order, dispatch or financial lock. */
  sackReceipts: 20261024,
  mixBatchNumber: "factory_mix_batch_sequence",
  mixMonitor: "factory_mix_monitor_v1",
} as const;

export type CompanyLock = keyof typeof COMPANY_LOCKS;

interface SqlExecutor {
  execute(query: SQL): PromiseLike<unknown>;
}
interface SqlClient {
  query(text: string, values: unknown[]): Promise<unknown>;
}

/** Wait for, then hold, a company's lock until this transaction ends. */
export async function lockCompany(tx: SqlExecutor, lock: CompanyLock, companyId: number): Promise<void> {
  const key = COMPANY_LOCKS[lock];
  await tx.execute(
    typeof key === "number"
      ? sql`SELECT pg_advisory_xact_lock(${key}, ${companyId})`
      : sql`SELECT pg_advisory_xact_lock(hashtext(${key}), ${companyId})`
  );
}

/** Hold the lock together with others that take it shared; only `lockCompany` waits for them. */
export async function lockCompanyShared(tx: SqlExecutor, lock: "closedPeriod", companyId: number): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(${COMPANY_LOCKS[lock]}, ${companyId})`);
}

/** `lockCompany` for code that holds a plain database client. */
export async function lockCompanyWithClient(client: SqlClient, lock: CompanyLock, companyId: number): Promise<void> {
  const key = COMPANY_LOCKS[lock];
  await client.query(
    typeof key === "number" ? "SELECT pg_advisory_xact_lock($1, $2)" : "SELECT pg_advisory_xact_lock(hashtext($1), $2)",
    [key, companyId]
  );
}
