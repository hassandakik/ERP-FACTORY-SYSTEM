import { db } from "../../../db";
import { factoryBales, factoryMixBatches } from "@shared/schema";
import { inArray, and, eq, sql } from "drizzle-orm";
import { mixCostForPressing, baleCostFromMix, FACTORY_COST_SCALE } from "../bale-cost-basis/baleCostBasis";
import type { Decimal } from "decimal.js";

interface AssignBalesToMixBatchInput {
  mixBatchId: number;
  now: Date;
  baleIds: number[];
  companyId: number;
  batch: {
    id: number;
    companyId: number;
    batchCode: string;
    batchNumber: string | null;
    name: string | null;
    totalWeightKg: string;
    usedKg: string;
    costPerKg: string;
    totalCost: string;
    notes: string | null;
    status: string;
    operatorUser: string | null;
    batchDate: string | null;
    carryForwardFromId: number | null;
    deletedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  };
  bales: {
    id: number;
    weightKg: string;
    mixBatchId: number | null;
    status: string;
    reference: string;
    mixBatchCode: string | null;
  }[];
  totalKg: Decimal;
  clientDate: string;
}

export function assignBalesToMixBatch({
  mixBatchId,
  now,
  baleIds,
  companyId,
  batch,
  bales,
  totalKg,
  clientDate,
}: AssignBalesToMixBatchInput) {
  return db.transaction(async (tx) => {
    await tx.update(factoryBales).set({ mixBatchId, updatedAt: now }).where(inArray(factoryBales.id, baleIds));

    // Wave 11: a bale from a mix costs weight × the mix's USD cost per kg, so
    // the mix weight this relieves is the bale value. Unsold bales take it;
    // sold bales keep the cost their sale took. A mix with no cost refuses
    // under perpetual inventory and leaves the bales' cost before it.
    const mixCost = await mixCostForPressing(tx, companyId, clientDate, batch);
    if (mixCost.gt(0)) {
      for (const bale of bales) {
        if (!["IN_STOCK", "RESERVED_FOR_ORDER", "RESERVED_FOR_DISPATCH", "PENDING_PRESSING"].includes(bale.status)) {
          continue;
        }
        const cost = baleCostFromMix(bale.weightKg, mixCost);
        await tx
          .update(factoryBales)
          .set({
            costPerKg: cost.costPerKg.toFixed(FACTORY_COST_SCALE),
            totalCost: cost.totalCost.toFixed(FACTORY_COST_SCALE),
          })
          .where(and(eq(factoryBales.id, bale.id), eq(factoryBales.companyId, companyId)));
      }
    }

    await tx
      .update(factoryMixBatches)
      .set({ usedKg: sql`${factoryMixBatches.usedKg} + ${totalKg.toFixed(3)}`, updatedAt: now })
      .where(eq(factoryMixBatches.id, mixBatchId));
  });
}
