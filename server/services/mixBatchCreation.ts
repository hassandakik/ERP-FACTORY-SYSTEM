// Extracted from server/routes/registerMixBatchRoutes.ts (the mix batch creation transaction).
import { eq, and } from "drizzle-orm";
import type { DbTransaction } from "../db";
import { productionRawStock, mixBatches, mixBatchSources } from "@shared/schema";
import type Decimal from "decimal.js";
import { MoneyDecimal, parseMoneyInput, toMoney } from "../lib/money";

type NumberOrString = number | string;
type ContainerSource = { containerId: NumberOrString; weightKg: NumberOrString; costPerKg: NumberOrString };
type BatchSource = { sourceBatchId: NumberOrString; weightKg: NumberOrString };

/** The request content of one new mix batch. */
export type MixBatchRequest = {
  sources: ContainerSource[] | null | undefined;
  batchSources: BatchSource[] | null | undefined;
  hasSources: boolean;
  hasBatchSources: boolean;
  name: string | null | undefined;
  batchCode: string | null | undefined;
  notes: string | null | undefined;
};

/** Running weight and cost of the consumed sources, in request order (containers, then batches). */
type MixBatchTotals = {
  totalWeightKg: Decimal;
  totalCost: Decimal;
  validatedSources: Array<{
    containerId?: number;
    sourceBatchId?: number;
    weightKg: Decimal;
    costPerKg: Decimal;
    totalCost: Decimal;
  }>;
};

/** Takes each container's weight out of its locked production raw stock. */
async function consumeContainerSources(
  tx: DbTransaction,
  companyId: number,
  sources: ContainerSource[],
  totals: MixBatchTotals
) {
  for (const source of sources) {
    const cId = parseInt(source.containerId as string);
    const wKg = parseMoneyInput(source.weightKg);
    const cPKg = parseMoneyInput(source.costPerKg);

    if (isNaN(cId) || !wKg || !cPKg || wKg.lessThanOrEqualTo(0)) {
      throw new Error("Invalid container source data");
    }

    const [rawStock] = await tx
      .select()
      .from(productionRawStock)
      .where(and(eq(productionRawStock.companyId, companyId), eq(productionRawStock.containerId, cId)))
      .for("update");

    if (!rawStock) {
      throw new Error(`Container ${cId} not found in production raw stock. Offload it first.`);
    }

    const remaining = toMoney(rawStock.receivedKg).minus(toMoney(rawStock.usedKg));
    if (wKg.greaterThan(remaining.plus(0.001))) {
      throw new Error(
        `Container ${rawStock.containerId} only has ${remaining.toFixed(3)} kg remaining, requested ${wKg}`
      );
    }

    const newUsed = toMoney(rawStock.usedKg).plus(wKg);
    await tx
      .update(productionRawStock)
      .set({ usedKg: newUsed.toFixed(3) })
      .where(eq(productionRawStock.id, rawStock.id));

    const sCost = wKg.times(cPKg);
    totals.totalWeightKg = totals.totalWeightKg.plus(wKg);
    totals.totalCost = totals.totalCost.plus(sCost);
    totals.validatedSources.push({ containerId: cId, weightKg: wKg, costPerKg: cPKg, totalCost: sCost });
  }
}

/** Takes each weight out of an existing locked batch, completing a batch that is used up. */
async function consumeBatchSources(
  tx: DbTransaction,
  companyId: number,
  batchSources: BatchSource[],
  totals: MixBatchTotals
) {
  for (const bSrc of batchSources) {
    const srcBatchId = parseInt(bSrc.sourceBatchId as string);
    const wKg = parseMoneyInput(bSrc.weightKg);

    if (isNaN(srcBatchId) || !wKg || wKg.lessThanOrEqualTo(0)) {
      throw new Error("Invalid batch source data");
    }

    const [srcBatch] = await tx
      .select()
      .from(mixBatches)
      .where(and(eq(mixBatches.id, srcBatchId), eq(mixBatches.companyId, companyId)))
      .for("update");

    if (!srcBatch) {
      throw new Error(`Source batch ${srcBatchId} not found`);
    }

    const srcTotal = toMoney(srcBatch.totalWeightKg);
    const srcUsed = toMoney(srcBatch.usedKg);
    const srcRemaining = srcTotal.minus(srcUsed);

    if (wKg.greaterThan(srcRemaining.plus(0.001))) {
      throw new Error(`Batch ${srcBatch.batchCode} only has ${srcRemaining.toFixed(3)} kg remaining, requested ${wKg}`);
    }

    // Deduct from source batch's usedKg
    const newUsed = srcUsed.plus(wKg);
    await tx
      .update(mixBatches)
      .set({
        usedKg: newUsed.toFixed(3),
        status: newUsed.greaterThanOrEqualTo(srcTotal.minus(0.001)) ? "COMPLETED" : srcBatch.status,
      })
      .where(eq(mixBatches.id, srcBatchId));

    const srcCostPerKg = toMoney(srcBatch.costPerKg);
    const sCost = wKg.times(srcCostPerKg);
    totals.totalWeightKg = totals.totalWeightKg.plus(wKg);
    totals.totalCost = totals.totalCost.plus(sCost);
    totals.validatedSources.push({
      sourceBatchId: srcBatchId,
      weightKg: wKg,
      costPerKg: srcCostPerKg,
      totalCost: sCost,
    });
  }
}

/** Inserts the batch at its blended cost per kg, then one source row per consumed source. */
async function insertMixBatch(
  tx: DbTransaction,
  companyId: number,
  request: MixBatchRequest,
  batchCode: string,
  totals: MixBatchTotals
) {
  const { totalWeightKg, totalCost, validatedSources } = totals;
  const blendedCostPerKg = totalWeightKg.greaterThan(0) ? totalCost.dividedBy(totalWeightKg) : new MoneyDecimal(0);

  const [batch] = await tx
    .insert(mixBatches)
    .values({
      companyId,
      batchCode,
      name: request.name || batchCode,
      totalWeightKg: totalWeightKg.toFixed(3),
      usedKg: "0",
      costPerKg: blendedCostPerKg.toFixed(4),
      totalCost: totalCost.toFixed(2),
      notes: request.notes || null,
      status: "ACTIVE",
    })
    .returning();

  for (const src of validatedSources) {
    await tx.insert(mixBatchSources).values({
      mixBatchId: batch.id,
      containerId: src.containerId || null,
      sourceBatchId: src.sourceBatchId || null,
      weightKg: src.weightKg.toFixed(3),
      costPerKg: src.costPerKg.toFixed(4),
      totalCost: src.totalCost.toFixed(2),
    });
  }

  return batch;
}

/** Whether the request names any container sources and any existing-batch sources. */
export function mixBatchSourceKinds(sources: unknown, batchSources: unknown) {
  const hasSources = Boolean(sources && Array.isArray(sources) && sources.length > 0);
  const hasBatchSources = Boolean(batchSources && Array.isArray(batchSources) && batchSources.length > 0);
  return { hasSources, hasBatchSources };
}

export async function createMixBatch(tx: DbTransaction, companyId: number, request: MixBatchRequest) {
  const year = new Date().getFullYear();
  const existingBatches = await tx
    .select({ id: mixBatches.id })
    .from(mixBatches)
    .where(eq(mixBatches.companyId, companyId));
  const batchNum = existingBatches.length + 1;
  const batchCode = request.batchCode || `MB-${year}-${String(batchNum).padStart(3, "0")}`;

  const totals: MixBatchTotals = {
    totalWeightKg: new MoneyDecimal(0),
    totalCost: new MoneyDecimal(0),
    validatedSources: [],
  };

  // Process container sources
  if (request.hasSources && request.sources) {
    await consumeContainerSources(tx, companyId, request.sources, totals);
  }

  // Process existing batch sources
  if (request.hasBatchSources && request.batchSources) {
    await consumeBatchSources(tx, companyId, request.batchSources, totals);
  }

  return insertMixBatch(tx, companyId, request, batchCode, totals);
}
