// Extracted from ./create.ts

import { logAudit } from "../../../services/helpers/auditHelpers";

import { factoryContainers, factoryRawStock, factoryMixBatches, factoryMixBatchSources } from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { containerUsdRate, rawSourceUsdRate } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { recordFactoryStockValueEventTx } from "../../../services/factory/factoryStockValueEvents";
import { toMoney } from "../../../lib/money";
import { requireMixRawStockCapacity } from "../../../services/factory/mixRawStockQuantityGuard";
import { requireMixLifecycleAvailable } from "../../../services/factory/mixLifecycle";
import { changeFactoryRawStockUsedKgTx } from "../../../services/factory/factoryStockState";
import type { DbTransaction } from "../../../db";
import type { parseMixBatchCreateRequest } from "./parseMixBatchCreateRequest";
import type { insertMixBatchTx } from "./insertMixBatchTx";
import { storedRate } from "./insertMixBatchTx";
import { plannerMixNameMatchesWeight } from "../../../services/factory/proveUnconsumedPlannerMix";

type MixSourceRecord = Parameters<typeof consumeMixBatchSourcesTx>[0]["sourceRecords"][number];

/** Where the kilos of one mix source came from. */
function mixSourceType(sr: MixSourceRecord) {
  if (sr.supplierAdvance) return "SUPPLIER_ADVANCE";
  if (sr.adjustmentBacked) return "SUPPLIER_ADJUSTMENT_BACKED";
  if (sr.sourceBatchId) return "BATCH";
  if (sr.supplierId) return sr.containerId ? "SUPPLIER_FIFO" : "SUPPLIER";
  return "CONTAINER_DIRECT";
}

function mixSourceValues(mixBatchId: number, sr: MixSourceRecord) {
  return {
    mixBatchId,
    containerId: sr.containerId || null,
    supplierId: sr.supplierId || null,
    sourceBatchId: sr.sourceBatchId || null,
    sourceType: mixSourceType(sr),
    sourceId: sr.supplierId || sr.containerId || sr.sourceBatchId || null,
    weightKg: sr.weightKg,
    quantityKg: sr.weightKg,
    costPerKg: sr.costPerKg,
    totalCost: sr.totalCost,
    notes: sr.adjustmentBacked
      ? "Receipt-row overdraw covered by an existing supplier ADD adjustment; see supplier adjustment ledger."
      : null,
    inventorySupplierId: sr.sourceBatchId != null ? null : (sr.supplierId ?? null),
  };
}

export async function consumeMixBatchSourcesTx(
  {
    sources,
    onHandOnly,
    companyId,
    weightOf,
    batchSources,
    batchDate,
    name,
    notes,
    operatorUser,
    mixCost,
    sourceRecords,
    batchCode,
  }: Pick<
    Extract<ReturnType<typeof parseMixBatchCreateRequest>, { done: false }>,
    | "sources"
    | "onHandOnly"
    | "companyId"
    | "weightOf"
    | "batchSources"
    | "batchDate"
    | "name"
    | "notes"
    | "operatorUser"
  > &
    Pick<Awaited<ReturnType<typeof insertMixBatchTx>>, "mixCost" | "sourceRecords" | "batchCode">,
  tx: DbTransaction,
  actor: { today: string; userId: string; username: string }
) {
  for (const source of sources) {
    // Container-linked source: the rate is that specific container's own
    // persisted landed cost — client-supplied costPerKg is always ignored.
    // FIX 4: If the container has a linked supplier, use the supplier's
    // authoritative moving-average locked rate instead of the container's
    // native-currency cost.
    const { containerId } = source;
    const [rawStock] = await tx
      .select()
      .from(factoryRawStock)
      .where(and(eq(factoryRawStock.companyId, companyId), eq(factoryRawStock.containerId, containerId)))
      .for("update");

    if (!rawStock) throw new Error(`Raw stock not found for container ${containerId}`);

    // DEFECT 6 FIX: Reject missing, deleted, or cross-company containers.
    const [ctnRow] = await tx
      .select({ supplierId: factoryContainers.supplierId })
      .from(factoryContainers)
      .where(
        and(
          eq(factoryContainers.id, containerId),
          eq(factoryContainers.companyId, companyId),
          isNull(factoryContainers.deletedAt)
        )
      );
    if (!ctnRow) throw new Error(`Container ${containerId} not found, deleted, or belongs to another company`);
    const ctnSupplierId = containerSupplierId(ctnRow);

    const weight = weightOf(source);
    // The supplier's locked rate, else the container's landed USD cost;
    // never the native-currency cost.
    const priced = await rawSourceUsdRate(tx, companyId, { supplierId: ctnSupplierId, containerId });
    const costUsd = priced?.rate ?? null;

    requireMixRawStockCapacity({
      availableKg: toMoney(rawStock.receivedKg).minus(rawStock.usedKg).toFixed(3),
      requestedKg: weight.toFixed(3),
      source: `container #${containerId}`,
    });
    await changeFactoryRawStockUsedKgTx(tx, { companyId, rawStockId: rawStock.id, deltaKg: weight.toFixed() });

    mixCost.add(weight, costUsd, { supplierId: ctnSupplierId, containerId });
    mixCost.addPriceDifference(weight, costUsd, await containerUsdRate(tx, companyId, containerId));
    sourceRecords.push({
      supplierId: getSupplierId(ctnSupplierId),
      containerId,
      weightKg: weight.toFixed(),
      costPerKg: storedRate(costUsd),
      totalCost: getTotalCost(weight, costUsd),
    });
  }

  for (const bSource of batchSources) {
    const { sourceBatchId } = bSource;
    const [srcBatch] = await tx
      .select()
      .from(factoryMixBatches)
      .where(and(eq(factoryMixBatches.id, sourceBatchId), eq(factoryMixBatches.companyId, companyId)))
      .for("update");

    if (!srcBatch) throw new Error(`Source batch ${sourceBatchId} not found`);

    const batchRemaining = requireMixLifecycleAvailable(srcBatch);
    const weight = weightOf(bSource);
    if (weight.greaterThan(batchRemaining)) {
      throw new Error(`Not enough in batch ${srcBatch.batchCode}. Available: ${batchRemaining.toFixed(3)} kg`);
    }

    const cost = toMoney(srcBatch.costPerKg);

    await tx
      .update(factoryMixBatches)
      .set({ usedKg: sql`${factoryMixBatches.usedKg} + ${weight.toFixed()}`, updatedAt: new Date() })
      .where(eq(factoryMixBatches.id, srcBatch.id));

    mixCost.add(weight, getCost(cost), { sourceBatchId });
    sourceRecords.push({
      sourceBatchId,
      weightKg: weight.toFixed(),
      costPerKg: cost.toFixed(),
      totalCost: weight.times(cost).toDecimalPlaces(6).toFixed(6),
    });
  }

  const settled = await mixCost.settle(tx, companyId, batchDate || actor.today);
  const dTotalWeightKg = settled.totalWeight;
  const dTotalCost = settled.totalCost;
  const resolveInsertFactoryMixBatches = () =>
    tx.insert(factoryMixBatches).values({
      companyId,
      batchCode,
      batchNumber: batchCode,
      name: name || null,
      totalWeightKg: dTotalWeightKg.toDecimalPlaces(6).toFixed(6),
      usedKg: dTotalWeightKg.toDecimalPlaces(6).toFixed(6),
      costPerKg: settled.costPerKg.toFixed(7),
      totalCost: dTotalCost.toFixed(7),
      notes: notes || null,
      operatorUser: operatorUser || null,
      batchDate: batchDate || null,
      status: "COMPLETED",
    });
  const [mixBatch] = await resolveInsertFactoryMixBatches().returning();
  for (const sr of sourceRecords) {
    await tx.insert(factoryMixBatchSources).values(mixSourceValues(mixBatch.id, sr));
  }

  // Perpetual inventory: the mix took raw material at the supplier's rate,
  // not at the containers' landed cost; that difference is a material
  // price variance in the daily factory stock journal.
  await recordFactoryStockValueEventTx(tx, {
    companyId,
    kind: "MATERIAL_PRICE",
    amount: mixCost.materialPriceDelta,
    sourceType: "factory-mix-batch-create",
    sourceId: mixBatch.id,
  });

  const created = { ...mixBatch, unvalued: settled.unvalued };
  await logAudit(
    {
      userId: actor.userId,
      username: actor.username,
      companyId,
      action: "create",
      tableName: "factory_mix_batches",
      recordId: created.id,
      recordIdentifier: created.batchCode + (created.name ? ` – ${created.name}` : ""),
      changes: {
        totalWeightKg: { old: null, new: toMoney(created.totalWeightKg).toFixed(3) },
        totalCost: { old: null, new: toMoney(created.totalCost).toFixed(2) },
        onHandPlanner: {
          old: null,
          new: onHandOnly && plannerMixNameMatchesWeight(created.name, created.totalWeightKg),
        },
      },
    },
    tx
  );
  return created;
}

function getTotalCost(weight: import("decimal.js").default, costUsd: import("decimal.js").default | null) {
  return weight
    .times(costUsd ?? 0)
    .toDecimalPlaces(6)
    .toFixed(6);
}

function containerSupplierId(ctnRow: { supplierId: number | null }) {
  return ctnRow?.supplierId ?? null;
}

function getSupplierId(ctnSupplierId: number | null) {
  return ctnSupplierId ?? undefined;
}

function getCost(cost: import("decimal.js").default) {
  return cost.gt(0) ? cost : null;
}
