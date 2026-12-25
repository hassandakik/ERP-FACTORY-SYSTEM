// Extracted from ./applyMixBatchUpdateTx.ts
import type { MixSourceRecord } from "./insertMixBatchTx";
import { factoryMixBatches } from "@shared/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getStableSupplierCost, type StableSupplierRawStockRow } from "../../../services/factory/rawStockStableCost";
import {
  containerUsdRate,
  MixCostAccumulator,
  supplierLockedUsdRate,
} from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import type Decimal from "decimal.js";
import { MixEditRequestError } from "../../../services/factory/mixBatchEditRequest";
import { prepareMixBatchUpdate } from "./prepareMixBatchUpdate";
import type { DbTransaction } from "../../../db";
import { changeFactoryRawStockUsedKgTx } from "../../../services/factory/factoryStockState";
import { defined } from "@shared/defined";

/** Takes the kilos from the oldest containers first. This decides which rows are debited, never the cost rate. */
async function deductFromContainersTx(
  tx: DbTransaction,
  weight: Decimal,
  supplierRawStocks: StableSupplierRawStockRow[],
  companyId: number
) {
  // FIFO allocation of usedKg only — this determines WHICH container rows get
  // debited, never the cost rate itself (that's fixed above).
  const perRsDeductions: Array<{ containerId: number; deduct: Decimal }> = [];
  let remaining = weight;
  for (const rs of supplierRawStocks) {
    if (remaining.lessThanOrEqualTo(0.001)) break;
    const avail = toMoney(rs.receivedKg).minus(toMoney(rs.usedKg));
    if (avail.lessThanOrEqualTo(0)) continue;
    const deduct = MoneyDecimal.min(remaining, avail);
    await changeFactoryRawStockUsedKgTx(tx, { companyId, rawStockId: rs.id, deltaKg: deduct.toFixed() });
    perRsDeductions.push({ containerId: rs.containerId, deduct });
    remaining = remaining.minus(deduct);
  }
  if (remaining.greaterThan(0.001) && supplierRawStocks.length > 0) {
    throw new MixEditRequestError(
      "Not enough raw stock to apply this edit without negative inventory.",
      "MIX_EDIT_INSUFFICIENT_RAW_STOCK",
      409
    );
  }
  return perRsDeductions;
}

export async function applyMixBatchSourcesTx(
  sourceInputs: Pick<
    Extract<Awaited<ReturnType<typeof prepareMixBatchUpdate>>, { done: false }>,
    "ZERO" | "batchDate" | "companyId" | "id" | "name" | "notes" | "reason" | "sourceInputs" | "weightOf"
  >["sourceInputs"],
  weightOf: Pick<
    Extract<Awaited<ReturnType<typeof prepareMixBatchUpdate>>, { done: false }>,
    "ZERO" | "batchDate" | "companyId" | "id" | "name" | "notes" | "reason" | "sourceInputs" | "weightOf"
  >["weightOf"],
  tx: DbTransaction,
  companyId: Pick<
    Extract<Awaited<ReturnType<typeof prepareMixBatchUpdate>>, { done: false }>,
    "ZERO" | "batchDate" | "companyId" | "id" | "name" | "notes" | "reason" | "sourceInputs" | "weightOf"
  >["companyId"],
  ZERO: Pick<
    Extract<Awaited<ReturnType<typeof prepareMixBatchUpdate>>, { done: false }>,
    "ZERO" | "batchDate" | "companyId" | "id" | "name" | "notes" | "reason" | "sourceInputs" | "weightOf"
  >["ZERO"]
) {
  // ── 3. Apply new sources ──
  // Wave 11: every source at its USD rate (services/factory/baleCostBasis.ts).
  const mixCost = new MixCostAccumulator();
  const sourceRecords: MixSourceRecord[] = [];

  for (const source of sourceInputs.supplierSources) {
    // costPerKg from the client is NEVER trusted for a real supplier.
    const applySupplierUsage = async () => {
      const supplierId = defined(source.supplierId, "validated source supplier id");
      const weight = weightOf(source);

      // Locked, offload-time moving-average rate — never derived from remaining/
      // available kg or all-time received kg, so it doesn't shift depending on
      // which container FIFO happens to draw from.
      // The persisted locked rate only (the legacy receipt-weighted fallback
      // can carry a native-currency cost); with none, each FIFO container is
      // priced at its own landed USD cost.
      const [lockedRate, { rows: supplierRawStocks }] = await Promise.all([
        supplierLockedUsdRate(tx, companyId, supplierId),
        getStableSupplierCost(tx, companyId, supplierId, { forUpdate: true }),
      ]);

      const perRsDeductions = await deductFromContainersTx(tx, weight, supplierRawStocks, companyId);

      if (supplierRawStocks.length === 0) {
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
      }
      for (const d of perRsDeductions) {
        const landed = await containerUsdRate(tx, companyId, d.containerId);
        const rate = lockedRate ?? landed;
        mixCost.add(d.deduct, rate, { supplierId, containerId: d.containerId });
        mixCost.addPriceDifference(d.deduct, rate, landed);
        sourceRecords.push({
          supplierId,
          containerId: d.containerId,
          weightKg: d.deduct.toFixed(),
          costPerKg: (rate ?? ZERO).toFixed(),
          totalCost: d.deduct
            .times(rate ?? 0)
            .toDecimalPlaces(6)
            .toFixed(6),
        });
      }
    };
    await applySupplierUsage();
  }

  for (const bSource of sourceInputs.batchSources) {
    const sourceBatchId = defined(bSource.sourceBatchId, "validated source batch id");
    const [srcBatch] = await tx
      .select()
      .from(factoryMixBatches)
      .where(
        and(
          eq(factoryMixBatches.id, sourceBatchId),
          eq(factoryMixBatches.companyId, companyId),
          isNull(factoryMixBatches.deletedAt)
        )
      )
      .for("update");
    if (!srcBatch) throw new Error(`Source batch ${sourceBatchId} not found`);
    const batchRemaining = toMoney(srcBatch.totalWeightKg).minus(toMoney(srcBatch.usedKg));
    const weight = weightOf(bSource);
    if (weight.greaterThan(batchRemaining.plus(0.001)))
      throw new Error(`Not enough in batch ${srcBatch.batchCode}. Available: ${batchRemaining.toFixed(3)} kg`);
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
  return { mixCost, sourceRecords };
}
