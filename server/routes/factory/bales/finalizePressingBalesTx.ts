// Extracted from ./balesFinalizeRoutes.ts
import type { Request } from "express";
import { getClientDate } from "../../../lib/dateUtils";
import { factoryMixBatches, factoryPressingBatches, factoryBales } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import {
  baleCostFromMix,
  FACTORY_COST_SCALE,
  mixCostForPressing,
} from "../../../services/factory/bale-cost-basis/baleCostBasis";
import type { DbTransaction } from "../../../db";
import type { validateFinalizeRequest } from "./validateFinalizeRequest";
import { stockPressedFactoryBaleTx } from "../../../services/factory/factory-stock-writes/factoryBaleWrites";

export async function finalizePressingBalesTx(
  {
    pressingBatchId,
    companyId,
    mixBatchId,
    scannedBaleIds,
    erpLocationId,
  }: Pick<
    Extract<Awaited<ReturnType<typeof validateFinalizeRequest>>, { done: false }>,
    "pressingBatchId" | "companyId" | "mixBatchId" | "scannedBaleIds" | "erpLocationId"
  >,
  tx: DbTransaction,
  req: Request | string
) {
  const { mixBatch, balesToFinalize, missingBales, totalWeight } = await resolvePressingSelection(tx, {
    pressingBatchId,
    companyId,
    mixBatchId,
    scannedBaleIds,
    erpLocationId,
  });

  // Wave 11: a pressed bale costs weight × its mix's USD cost per kg, so
  // the work in progress pressing relieves (usedKg × the mix cost) is
  // exactly the finished-goods value it adds. The mix cost is held in USD
  // (its sources at their USD rates; container cost recalculations and
  // the reviewed re-cost keep it current). A mix with no cost refuses
  // under perpetual inventory and gives unvalued bales before it.
  const costPerKg = await mixCostForPressing(
    tx,
    companyId,
    typeof req === "string" ? req : req.body.txDate || getClientDate(req),
    mixBatch
  );

  const now = new Date();
  const updatedBales = [];

  for (const bale of balesToFinalize) {
    const baleCost = baleCostFromMix(bale.weightKg, costPerKg);

    const updated = await stockPressedFactoryBaleTx(
      tx,
      { companyId, baleId: bale.id },
      {
        erpLocationId,
        mixBatchId,
        costPerKg: baleCost.costPerKg.toFixed(FACTORY_COST_SCALE),
        totalCost: baleCost.totalCost.toFixed(FACTORY_COST_SCALE),
        finalizedAt: now,
      }
    );

    updatedBales.push(updated);
  }

  await tx
    .update(factoryMixBatches)
    .set({ usedKg: sql`${factoryMixBatches.usedKg} + ${totalWeight.toFixed()}`, updatedAt: now })
    .where(eq(factoryMixBatches.id, mixBatchId));

  const isFullyFinalized = missingBales.length === 0;
  await tx
    .update(factoryPressingBatches)
    .set({
      status: isFullyFinalized ? "FINALIZED" : "PARTIALLY_FINALIZED",
      mixBatchId,
      finalizedAt: isFullyFinalized ? now : null,
      finalizedLocationId: erpLocationId,
    })
    .where(eq(factoryPressingBatches.id, pressingBatchId));
  return { balesToFinalize, missingBales, updatedBales, isFullyFinalized };
}

async function resolvePressingSelection(
  tx: DbTransaction,
  { pressingBatchId, companyId, mixBatchId, scannedBaleIds }: Parameters<typeof finalizePressingBalesTx>[0]
) {
  const [pressingBatch] = await tx
    .select()
    .from(factoryPressingBatches)
    .where(and(eq(factoryPressingBatches.id, pressingBatchId), eq(factoryPressingBatches.companyId, companyId)));

  if (!pressingBatch) throw new Error("Pressing batch not found");
  if (pressingBatch.status === "FINALIZED") throw new Error("Pressing batch is already fully finalized");

  const [mixBatch] = await tx
    .select()
    .from(factoryMixBatches)
    .where(and(eq(factoryMixBatches.id, mixBatchId), eq(factoryMixBatches.companyId, companyId)))
    .for("update");

  if (!mixBatch) throw new Error("Mix batch not found");

  const mixRemaining = toMoney(mixBatch.totalWeightKg).minus(toMoney(mixBatch.usedKg));

  const pendingBales = await tx
    .select()
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, companyId),
        eq(factoryBales.pressingBatchId, pressingBatchId),
        eq(factoryBales.status, "PENDING_PRESSING")
      )
    );

  const scannedSet = new Set(scannedBaleIds);
  const pendingBaleIds = new Set(pendingBales.map((b) => b.id));
  for (const scannedId of scannedBaleIds) {
    if (!pendingBaleIds.has(scannedId)) {
      throw new Error(`Bale ID ${scannedId} is not a valid pending bale for this pressing batch`);
    }
  }

  const balesToFinalize = pendingBales.filter((b) => scannedSet.has(b.id));
  const missingBales = pendingBales.filter((b) => !scannedSet.has(b.id));

  let totalWeight = new MoneyDecimal(0);
  for (const bale of balesToFinalize) {
    totalWeight = totalWeight.plus(toMoney(bale.weightKg));
  }

  if (totalWeight.greaterThan(mixRemaining.plus(0.001))) {
    throw new Error(
      `Not enough mix batch remaining. Need ${totalWeight.toFixed(3)} kg but only ${mixRemaining.toFixed(3)} kg available`
    );
  }
  return { mixBatch, balesToFinalize, missingBales, totalWeight };
}
