import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import type { FactoryNetPositionAsOf } from "@shared/factoryNetPositionAsOf";
import { factoryOffloadAdditionalCharges } from "@shared/schema";
import { netPositionRecordedThrough } from "../netPositionAsOf";

/**
 * The company's late container charges that still stand. An undone charge keeps
 * its row for the history but no longer counts. A report of what was known at a
 * past moment still counts a charge that was undone only after it.
 */
export function standingOffloadCharges(companyId: number, knownAt?: FactoryNetPositionAsOf): SQL | undefined {
  const { deletedAt } = factoryOffloadAdditionalCharges;
  return and(
    eq(factoryOffloadAdditionalCharges.companyId, companyId),
    knownAt
      ? sql`(${deletedAt} IS NULL OR NOT ${netPositionRecordedThrough(sql`${deletedAt}`, knownAt, "utc-naive-timestamp")})`
      : isNull(deletedAt)
  );
}
