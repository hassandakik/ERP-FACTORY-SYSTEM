import { db } from "../../../db";
import { factoryDailyUsages, factoryMixBatches, factorySettings } from "@shared/schema";
import { eq, type SQL } from "drizzle-orm";
import { addInventoryValues } from "../../../lib/inventoryMath";

interface LoadDailyReportUsageInput {
  whereClause: SQL<unknown> | undefined;
  companyId: number;
}

export async function loadDailyReportUsage({ whereClause, companyId }: LoadDailyReportUsageInput) {
  const usages = await db
    .select({
      id: factoryDailyUsages.id,
      mixBatchId: factoryDailyUsages.mixBatchId,
      kgUsed: factoryDailyUsages.kgUsed,
      operatorUser: factoryDailyUsages.operatorUser,
      usedDate: factoryDailyUsages.usedDate,
      notes: factoryDailyUsages.notes,
      createdAt: factoryDailyUsages.createdAt,
      batchCode: factoryMixBatches.batchCode,
      batchName: factoryMixBatches.name,
      costPerKg: factoryMixBatches.costPerKg,
    })
    .from(factoryDailyUsages)
    .innerJoin(factoryMixBatches, eq(factoryDailyUsages.mixBatchId, factoryMixBatches.id))
    .where(whereClause)
    .orderBy(factoryDailyUsages.usedDate, factoryDailyUsages.createdAt);

  const totalKgUsed = addInventoryValues(...usages.map((usage) => usage.kgUsed));
  const [factoryConfig] = await db
    .select({ hideAvgCost: factorySettings.hideAvgCost })
    .from(factorySettings)
    .where(eq(factorySettings.companyId, companyId))
    .limit(1);
  return { factoryConfig, usages, totalKgUsed };
}
