// Extracted from ./top-up.ts
import type { Request } from "express";
import { getClientDate } from "../../../lib/dateUtils";
import type { DbTransaction } from "../../../db";
import { factoryContainers, factoryRawStock, factoryMixBatches, factorySuppliers } from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { getStableSupplierCost } from "../../../services/factory/rawStockStableCost";
import {
  containerUsdRate,
  type MixCostAccumulator,
  rawSourceUsdRate,
  supplierLockedUsdRate,
} from "../../../services/factory/bale-cost-basis/baleCostBasis";
import Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import {
  MixRawStockShortageError,
  requireMixFifoFullyAllocated,
  requireMixRawStockCapacity,
  availableSupplierAddAllowance,
  splitSupplierShortfall,
} from "../../../services/factory/mixRawStockQuantityGuard";
import { requireMixLifecycleAvailable } from "../../../services/factory/mixLifecycle";
import type { TopUpInput, TopUpSourceRecord } from "./top-upSteps";

/** Supplier sources: locked rate, FIFO draw-down across the supplier's raw-stock rows. */
/** Oldest containers first, never more than each one still holds; the shortfall is what they could not cover. */
async function takeFromContainersTx(
  tx: DbTransaction,
  supplierRawStocks: Awaited<ReturnType<typeof getStableSupplierCost>>["rows"],
  weight: Decimal
) {
  const taken: Array<{
    containerId: number;
    kg: Decimal;
    adjustmentBacked?: boolean;
    supplierAdvance?: boolean;
  }> = [];
  let shortfall = weight;
  for (const rs of supplierRawStocks) {
    if (shortfall.lessThanOrEqualTo(0.001)) break;
    const avail = MoneyDecimal.max(0, toMoney(rs.receivedKg).minus(toMoney(rs.usedKg)));
    if (avail.lessThanOrEqualTo(0)) continue;
    const take = MoneyDecimal.min(shortfall, avail);
    await tx
      .update(factoryRawStock)
      .set({ usedKg: sql`${factoryRawStock.usedKg} + ${take.toFixed()}` })
      .where(eq(factoryRawStock.id, rs.id));
    taken.push({ containerId: rs.containerId, kg: take });
    shortfall = shortfall.minus(take);
  }
  return { taken, shortfall };
}

export async function topUpSupplierSourcesTx(
  tx: DbTransaction,
  req: Request,
  {
    companyId,
    supplierSources,
    txDate,
    weightOf,
  }: Pick<TopUpInput, "companyId" | "supplierSources" | "txDate" | "weightOf">,
  mixCost: MixCostAccumulator,
  sourceRecords: TopUpSourceRecord[]
) {
  for (const source of supplierSources) {
    // costPerKg from the client is NEVER trusted for a real supplier.
    const { supplierId } = source;
    const weight = weightOf(source);

    // Locked, offload-time moving-average rate — never derived from remaining/
    // available kg, so it doesn't shift depending on which container FIFO
    // happens to draw from.
    // The persisted locked rate only (the legacy receipt-weighted fallback
    // can carry a native-currency cost).
    // Serialize concurrent mix allocations for the same supplier,
    // including manual ADD stock with no physical raw-stock rows.
    await tx
      .select({ id: factorySuppliers.id })
      .from(factorySuppliers)
      .where(and(eq(factorySuppliers.companyId, companyId), eq(factorySuppliers.id, supplierId)))
      .for("update");
    const [lockedRate, { rows: supplierRawStocks }] = await Promise.all([
      supplierLockedUsdRate(tx, companyId, supplierId),
      getStableSupplierCost(tx, companyId, supplierId, { forUpdate: true }),
    ]);

    const isManualSupplier = supplierRawStocks.length === 0;

    if (isManualSupplier) {
      const addAllowance = await availableSupplierAddAllowance(
        tx,
        companyId,
        supplierId,
        supplierRawStocks,
        txDate || getClientDate(req)
      );
      requireMixFifoFullyAllocated(weight.toFixed(3), supplierId, addAllowance.toFixed(3));
      // MANUAL supplier — no container raw-stock rows to update. Still must use
      // the supplier's locked rate; reject if none has ever been established.
      if (lockedRate === null) {
        throw new Error(
          `Supplier has no established raw-material rate yet. Record a container offload or opening-balance/ADD adjustment before using it as a mix-batch source.`
        );
      }
      mixCost.add(weight, lockedRate, { supplierId });
      sourceRecords.push({
        supplierId,
        weightKg: weight.toFixed(),
        costPerKg: lockedRate.toFixed(),
        totalCost: weight.times(lockedRate).toDecimalPlaces(6).toFixed(6),
      });
    } else {
      // FIFO deduction identifies the exact original inventory
      // containers. Unallocated weight must fail the whole transaction:
      // never push excess onto the last container.
      const allocateSources = async () => {
        const { taken, shortfall } = await takeFromContainersTx(tx, supplierRawStocks, weight);
        if (shortfall.gt(0)) {
          const addAllowance = await availableSupplierAddAllowance(
            tx,
            companyId,
            supplierId,
            supplierRawStocks,
            txDate || getClientDate(req)
          );
          const { adjustmentKg, advanceKg } = splitSupplierShortfall(shortfall.toFixed(3), addAllowance.toFixed(3));
          if (advanceKg.gt(0) && (lockedRate === null || lockedRate.lte(0))) {
            throw new MixRawStockShortageError(
              `Supplier #${supplierId} needs a known positive locked USD rate before using stock from a future offload.`
            );
          }
          const last = supplierRawStocks[supplierRawStocks.length - 1];
          await tx
            .update(factoryRawStock)
            .set({ usedKg: sql`${factoryRawStock.usedKg} + ${shortfall.toFixed(3)}` })
            .where(and(eq(factoryRawStock.id, last.id), eq(factoryRawStock.companyId, companyId)));
          if (adjustmentKg.gt(0)) {
            taken.push({ containerId: last.containerId, kg: adjustmentKg, adjustmentBacked: true });
          }
          if (advanceKg.gt(0)) {
            taken.push({ containerId: last.containerId, kg: advanceKg, supplierAdvance: true });
          }
        }
        return taken;
      };
      const taken = await allocateSources();

      // One persisted source row PER exact FIFO container, matching
      // mix creation. This preserves historical allocation provenance and
      // allows correct reversal without guessing a supplier-wide row.
      for (const part of taken) {
        const landed = await containerUsdRate(tx, companyId, part.containerId);
        const rate = lockedRate ?? landed;
        mixCost.add(part.kg, rate, { supplierId, containerId: part.containerId });
        mixCost.addPriceDifference(part.kg, rate, landed);
        sourceRecords.push({
          supplierId,
          containerId: part.containerId,
          adjustmentBacked: part.adjustmentBacked,
          supplierAdvance: part.supplierAdvance,
          weightKg: part.kg.toFixed(3),
          costPerKg: (rate ?? new MoneyDecimal(0)).toFixed(),
          totalCost: part.kg
            .times(rate ?? 0)
            .toDecimalPlaces(6)
            .toFixed(6),
        });
      }
    }
  }
}

/** Container-linked sources: the supplier's locked rate, else the container's landed USD cost. */
export async function topUpContainerSourcesTx(
  tx: DbTransaction,
  { companyId, sources, weightOf }: Pick<TopUpInput, "companyId" | "sources" | "weightOf">,
  mixCost: MixCostAccumulator,
  sourceRecords: TopUpSourceRecord[]
) {
  for (const source of sources) {
    // Container-linked source: rate is that container's own persisted landed
    // cost — client-supplied costPerKg is always ignored.
    // FIX 4: If the container has a linked supplier, use the supplier's
    // authoritative moving-average locked rate.
    const { containerId } = source;
    const [rawStockRow] = await tx
      .select()
      .from(factoryRawStock)
      .where(and(eq(factoryRawStock.companyId, companyId), eq(factoryRawStock.containerId, containerId)))
      .for("update");

    if (!rawStockRow) throw new Error(`Raw stock not found for container ${containerId}`);

    // DEFECT 6 FIX: Reject missing, deleted, or cross-company containers.
    const [ctnRow2] = await tx
      .select({ supplierId: factoryContainers.supplierId })
      .from(factoryContainers)
      .where(
        and(
          eq(factoryContainers.id, containerId),
          eq(factoryContainers.companyId, companyId),
          isNull(factoryContainers.deletedAt)
        )
      );
    if (!ctnRow2) throw new Error(`Container ${containerId} not found, deleted, or belongs to another company`);
    const ctnSupplierId2 = ctnRow2?.supplierId ?? null;

    const weight = weightOf(source);
    // The supplier's locked rate, else the container's landed USD cost;
    // never the native-currency cost.
    const priced = await rawSourceUsdRate(tx, companyId, { supplierId: ctnSupplierId2, containerId });
    const costUsd = priced?.rate ?? null;

    requireMixRawStockCapacity({
      availableKg: toMoney(rawStockRow.receivedKg).minus(rawStockRow.usedKg).toFixed(3),
      requestedKg: weight.toFixed(3),
      source: `container #${containerId}`,
    });
    await tx
      .update(factoryRawStock)
      .set({ usedKg: sql`${factoryRawStock.usedKg} + ${weight.toFixed()}` })
      .where(eq(factoryRawStock.id, rawStockRow.id));

    mixCost.add(weight, costUsd, { supplierId: ctnSupplierId2, containerId });
    mixCost.addPriceDifference(weight, costUsd, await containerUsdRate(tx, companyId, containerId));
    sourceRecords.push({
      supplierId: ctnSupplierId2 ?? undefined,
      containerId,
      weightKg: weight.toFixed(),
      costPerKg: (costUsd ?? new MoneyDecimal(0)).toFixed(),
      totalCost: weight
        .times(costUsd ?? 0)
        .toDecimalPlaces(6)
        .toFixed(6),
    });
  }
}

/** Other mix batches drawn into this one at their own cost per kg. */
export async function topUpBatchSourcesTx(
  tx: DbTransaction,
  { companyId, batchSources, weightOf }: Pick<TopUpInput, "companyId" | "batchSources" | "weightOf">,
  mixCost: MixCostAccumulator,
  sourceRecords: TopUpSourceRecord[]
) {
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

    mixCost.add(weight, cost.gt(0) ? cost : null, { sourceBatchId });
    sourceRecords.push({
      sourceBatchId,
      weightKg: weight.toFixed(),
      costPerKg: cost.toFixed(),
      totalCost: weight.times(cost).toDecimalPlaces(6).toFixed(6),
    });
  }
}
