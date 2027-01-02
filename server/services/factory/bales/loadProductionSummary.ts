import { db } from "../../../db";
import { factoryMixBatches } from "@shared/schema";
import { productionReportingSource } from "../pendingProductionReporting";
import { resultRows } from "../../../lib/queryResult";
import { eq, sql } from "drizzle-orm";
import { sumMoney } from "../../../lib/money";

export async function loadProductionSummary(companyId: number) {
  const allBales = resultRows<{ status: string; weightKg: string }>(
    await db.execute(sql`
    SELECT status, weight_kg::text AS "weightKg" FROM ${await productionReportingSource(companyId)} b
  `)
  );

  const totalBales = allBales.length;
  let pendingCount = 0;
  let finalizedCount = 0;
  const pendingWeights: string[] = [];
  const finalizedWeights: string[] = [];

  for (const bale of allBales) {
    if (bale.status === "PENDING_PRESSING" || bale.status === "PENDING") {
      pendingCount++;
      pendingWeights.push(bale.weightKg);
    } else if (bale.status === "IN_STOCK") {
      finalizedCount++;
      finalizedWeights.push(bale.weightKg);
    }
  }
  const pendingWeight = sumMoney(pendingWeights);
  const finalizedWeight = sumMoney(finalizedWeights);

  const mixBatches = await db
    .select({
      totalWeightKg: factoryMixBatches.totalWeightKg,
      usedKg: factoryMixBatches.usedKg,
    })
    .from(factoryMixBatches)
    .where(eq(factoryMixBatches.companyId, companyId));

  const totalMixWeight = sumMoney(mixBatches.map((mb) => mb.totalWeightKg));
  const totalMixUsed = sumMoney(mixBatches.map((mb) => mb.usedKg));
  return {
    totalBales,
    pendingCount,
    finalizedCount,
    pendingWeight: pendingWeight.toFixed(3),
    finalizedWeight: finalizedWeight.toFixed(3),
    totalWeight: pendingWeight.plus(finalizedWeight).toFixed(3),
    mixBatchUtilization: {
      totalWeightKg: totalMixWeight.toFixed(3),
      usedKg: totalMixUsed.toFixed(3),
      remainingKg: totalMixWeight.minus(totalMixUsed).toFixed(3),
      utilizationPercent: totalMixWeight.gt(0) ? totalMixUsed.div(totalMixWeight).times(100).toFixed(1) : "0.0",
    },
  };
}
