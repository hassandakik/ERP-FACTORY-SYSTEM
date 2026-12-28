/** Every named company lock takes the same database lock as the number or text it replaced. */
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  COMPANY_LOCKS,
  lockCompany,
  lockCompanyShared,
  lockCompanyWithClient,
  type CompanyLock,
} from "../server/lib/companyLocks";
import { CLOSED_PERIOD_LOCK_NAMESPACE } from "../server/services/accounting/closedPeriodGuard";
import { IMPORT_LOCK } from "../server/services/intercompany/getTradingSetup";

const COMPANY = 987_654;
/** The values in use before the list existed. A change here would stop old and new servers waiting for each other. */
const ORIGINAL: Record<CompanyLock, string | number> = {
  priorityScan: 73202,
  productionBonus: 84023,
  weeklyBonusMethod: 7643,
  linkedTrade: 741235,
  closedPeriod: 74122,
  accountMigration: "account-migration",
  inventoryCutover: "gl_inventory_cutover",
  costCenterAllocations: 721031,
  containerPlan: 731204,
  containerPlanBales: 731205,
  containerPlanAllocations: 731206,
  productionWorkerLinks: 7319,
  goldenCoastMonthlyClose: 73111,
  retailInventoryOpening: 202610174,
  sackReceipts: 20261024,
  mixBatchNumber: "factory_mix_batch_sequence",
  mixMonitor: "factory_mix_monitor_v1",
};
const names = Object.entries(ORIGINAL).map(([lock, key]) => ({ lock: lock as CompanyLock, key }));

const holder = new pg.Client({ connectionString: process.env.DATABASE_URL });
const other = new pg.Client({ connectionString: process.env.DATABASE_URL });
beforeAll(() => Promise.all([holder.connect(), other.connect()]));
afterAll(() => Promise.all([holder.end(), other.end()]));

/** Whether another connection could take the original lock now. */
async function free(key: string | number, company = COMPANY) {
  const { rows } = await other.query(
    "SELECT pg_try_advisory_xact_lock(COALESCE($1::integer, hashtext($2::text)), $3::integer) AS free",
    typeof key === "number" ? [key, null, company] : [null, key, company]
  );
  return rows[0].free;
}
async function freeShared(key: number) {
  const { rows } = await other.query("SELECT pg_try_advisory_xact_lock_shared($1::integer, $2::integer) AS free", [
    key,
    COMPANY,
  ]);
  return rows[0].free;
}
async function whileHeld(take: () => Promise<void>, check: () => Promise<void>) {
  await holder.query("BEGIN");
  try {
    await take();
    await check();
  } finally {
    await holder.query("ROLLBACK");
  }
}

describe("company locks", () => {
  it("covers every named lock, once each", () => {
    expect(Object.keys(COMPANY_LOCKS).sort()).toEqual(Object.keys(ORIGINAL).sort());
    expect(new Set(Object.values(COMPANY_LOCKS)).size).toBe(names.length);
    expect(CLOSED_PERIOD_LOCK_NAMESPACE).toBe(COMPANY_LOCKS.closedPeriod);
    expect(IMPORT_LOCK).toBe(COMPANY_LOCKS.linkedTrade);
  });

  it.each(names)("$lock is the original lock, for that company only, until the end", async ({ lock, key }) => {
    for (const take of [
      () => lockCompany(drizzle(holder), lock, COMPANY),
      () => lockCompanyWithClient(holder, lock, COMPANY),
    ]) {
      await whileHeld(take, async () => {
        expect(await free(key)).toBe(false);
        expect(await free(key, COMPANY + 1)).toBe(true);
      });
      expect(await free(key)).toBe(true);
    }
  });

  it("lets shared holders work together but keeps an exclusive one out", () =>
    whileHeld(
      () => lockCompanyShared(drizzle(holder), "closedPeriod", COMPANY),
      async () => {
        expect(await freeShared(74122)).toBe(true);
        expect(await free(74122)).toBe(false);
      }
    ));
});
