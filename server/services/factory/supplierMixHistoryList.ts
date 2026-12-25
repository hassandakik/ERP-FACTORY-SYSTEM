/** The mixes a supplier's material went into, newest first, for sendBoundedList. */
import { count, desc, eq, type SQL } from "drizzle-orm";
import { factoryMixBatches, factoryMixBatchSources } from "@shared/schema";
import { db } from "../../db";

export function supplierMixHistoryList(scope: SQL | undefined) {
  return {
    rows: (limit: number, offset: number) =>
      db
        .select({
          batchId: factoryMixBatches.id,
          batchCode: factoryMixBatches.batchCode,
          batchName: factoryMixBatches.name,
          batchDate: factoryMixBatches.batchDate,
          batchStatus: factoryMixBatches.status,
          deletedAt: factoryMixBatches.deletedAt,
          batchCreatedAt: factoryMixBatches.createdAt,
          sourceId: factoryMixBatchSources.id,
          weightKg: factoryMixBatchSources.weightKg,
          costPerKg: factoryMixBatchSources.costPerKg,
          totalCost: factoryMixBatchSources.totalCost,
          sourceCreatedAt: factoryMixBatchSources.createdAt,
        })
        .from(factoryMixBatchSources)
        .innerJoin(factoryMixBatches, eq(factoryMixBatchSources.mixBatchId, factoryMixBatches.id))
        .where(scope)
        .orderBy(desc(factoryMixBatches.createdAt), desc(factoryMixBatchSources.id))
        .limit(limit)
        .offset(offset),
    count: async () =>
      (
        await db
          .select({ total: count() })
          .from(factoryMixBatchSources)
          .innerJoin(factoryMixBatches, eq(factoryMixBatchSources.mixBatchId, factoryMixBatches.id))
          .where(scope)
      )[0]?.total ?? 0,
  };
}
