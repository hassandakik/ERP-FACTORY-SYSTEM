import type { DbTransaction } from "../../db";
import {
  factoryMixBatches,
  factoryMixBatchSources,
  factoryBales,
  factoryPressingBatches,
  factoryDailyUsages,
  factoryWasteEntries,
} from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";

/** Check live dependencies (including historical rows for a planner proof). */
export async function hasMixDeletionDependencies(
  tx: DbTransaction,
  companyId: number,
  id: number,
  plannerCandidate: boolean
) {
  const [children, downstreamSources, bales, pressing, usages, waste] = await Promise.all([
    tx
      .select({ id: factoryMixBatches.id })
      .from(factoryMixBatches)
      .where(
        and(
          eq(factoryMixBatches.companyId, companyId),
          eq(factoryMixBatches.carryForwardFromId, id),
          plannerCandidate ? undefined : isNull(factoryMixBatches.deletedAt)
        )
      )
      .limit(1),
    // Source rows of a soft-deleted downstream mix are retained as history
    // after its consumption was reversed; only live owners are dependencies.
    tx
      .select({ id: factoryMixBatchSources.id })
      .from(factoryMixBatchSources)
      .innerJoin(factoryMixBatches, eq(factoryMixBatches.id, factoryMixBatchSources.mixBatchId))
      .where(
        and(
          eq(factoryMixBatchSources.sourceBatchId, id),
          eq(factoryMixBatches.companyId, companyId),
          plannerCandidate ? undefined : isNull(factoryMixBatches.deletedAt)
        )
      )
      .limit(1),
    tx
      .select({ id: factoryBales.id })
      .from(factoryBales)
      .where(
        and(
          eq(factoryBales.companyId, companyId),
          eq(factoryBales.mixBatchId, id),
          plannerCandidate ? undefined : isNull(factoryBales.deletedAt)
        )
      )
      .limit(1),
    tx
      .select({ id: factoryPressingBatches.id })
      .from(factoryPressingBatches)
      .where(and(eq(factoryPressingBatches.companyId, companyId), eq(factoryPressingBatches.mixBatchId, id)))
      .limit(1),
    tx
      .select({ id: factoryDailyUsages.id })
      .from(factoryDailyUsages)
      .where(and(eq(factoryDailyUsages.companyId, companyId), eq(factoryDailyUsages.mixBatchId, id)))
      .limit(1),
    tx
      .select({ id: factoryWasteEntries.id })
      .from(factoryWasteEntries)
      .where(and(eq(factoryWasteEntries.companyId, companyId), eq(factoryWasteEntries.mixBatchId, id)))
      .limit(1),
  ]);
  return [children, downstreamSources, bales, pressing, usages, waste].some((rows) => rows.length > 0);
}
