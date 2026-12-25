// Extracted from ./create.ts

import { factoryRawStock, factoryMixBatches, factorySuppliers } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { getStableSupplierCost } from "../../../services/factory/rawStockStableCost";
import {
  containerUsdRate,
  MixCostAccumulator,
  supplierLockedUsdRate,
} from "../../../services/factory/bale-cost-basis/baleCostBasis";
import Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import {
  MixRawStockShortageError,
  requireMixFifoFullyAllocated,
  availableSupplierAddAllowance,
  splitSupplierShortfall,
} from "../../../services/factory/mixRawStockQuantityGuard";
import { requireMixLifecycleAvailable } from "../../../services/factory/mixLifecycle";
import type { DbTransaction } from "../../../db";
import type { parseMixBatchCreateRequest } from "./parseMixBatchCreateRequest";

/** A source's rate as stored on its row (0 when it has no USD rate: the mix is then unvalued). */
export const storedRate = (rate: Decimal | null) => (rate ?? new MoneyDecimal(0)).toFixed();

export interface MixSourceRecord {
  supplierId?: number;
  containerId?: number;
  sourceBatchId?: number;
  adjustmentBacked?: boolean;
  supplierAdvance?: boolean;
  weightKg: string;
  costPerKg: string;
  totalCost: string;
}

/** Uses up and closes the opening batch, and returns the kilos it still had with their cost. */
async function drainOpeningBatchTx(tx: DbTransaction, srcBatch: typeof factoryMixBatches.$inferSelect) {
  const remaining = requireMixLifecycleAvailable(srcBatch);
  if (remaining.lte(0)) throw new Error(`Opening batch has no remaining stock`);

  const cost = toMoney(srcBatch.costPerKg);

  await tx
    .update(factoryMixBatches)
    .set({
      usedKg: srcBatch.totalWeightKg,
      status: "CLOSED",
      updatedAt: new Date(),
    })
    .where(eq(factoryMixBatches.id, srcBatch.id));
  return { remaining, cost };
}

export async function insertMixBatchTx(
  {
    companyId,
    hasOpeningBatch,
    openingBatchId,
    supplierSources,
    onHandOnly,
    weightOf,
    batchDate,
  }: Pick<
    Extract<ReturnType<typeof parseMixBatchCreateRequest>, { done: false }>,
    "companyId" | "hasOpeningBatch" | "openingBatchId" | "supplierSources" | "onHandOnly" | "weightOf" | "batchDate"
  >,
  tx: DbTransaction,
  actor: { today: string; userId: string; username: string }
) {
  // Serialize batch-code assignment with carry-forward creation.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('factory_mix_batch_sequence'), ${companyId})`);
  const year = new Date().getFullYear();
  const existingBatches = await tx
    .select({ batchCode: factoryMixBatches.batchCode })
    .from(factoryMixBatches)
    .where(
      and(eq(factoryMixBatches.companyId, companyId), sql`${factoryMixBatches.batchCode} LIKE ${"FMB-" + year + "-%"}`)
    );

  const { mixCost, batchCode } = getMixTerms(existingBatches, year);
  const sourceRecords: MixSourceRecord[] = [];

  if (hasOpeningBatch) {
    const [srcBatch] = await tx
      .select()
      .from(factoryMixBatches)
      .where(and(eq(factoryMixBatches.id, openingBatchId), eq(factoryMixBatches.companyId, companyId)))
      .for("update");

    if (!srcBatch) throw new Error(`Opening batch not found`);

    const { remaining, cost } = await drainOpeningBatchTx(tx, srcBatch);

    const dR = remaining;
    const dC = cost;
    mixCost.add(dR, dC.gt(0) ? dC : null, { sourceBatchId: srcBatch.id });
    sourceRecords.push({
      sourceBatchId: srcBatch.id,
      weightKg: remaining.toFixed(),
      costPerKg: cost.toFixed(),
      totalCost: dR.times(dC).toDecimalPlaces(6).toFixed(6),
    });
  }

  for (const source of supplierSources) {
    // costPerKg from the client is NEVER trusted for a real supplier — the
    // authoritative locked rate is always read server-side.
    const { supplierId } = source;
    const weight = weightOf(source);

    // Locked, offload-time moving-average rate — this NEVER shifts from mix
    // batch operations. FIFO row selection (which container gets debited)
    // is independent of the rate and still comes from getStableSupplierCost's
    // row listing.
    // The persisted locked rate only: the legacy receipt-weighted fallback
    // can carry a native-currency cost. With no locked rate, each FIFO
    // container is priced at its own landed USD cost.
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

    // FIFO allocation of usedKg only — this determines WHICH container rows get
    // debited, never the cost rate itself (that's fixed above).
    const perRsDeductions: Array<{
      containerId: number;
      deduct: Decimal;
      adjustmentBacked?: boolean;
      supplierAdvance?: boolean;
    }> = [];
    const allocateWeight = async () => {
      let remaining = weight;
      for (const rs of supplierRawStocks) {
        if (remaining.lessThanOrEqualTo(onHandOnly ? 0 : 0.001)) break;
        const avail = toMoney(rs.receivedKg).minus(toMoney(rs.usedKg));
        if (avail.lessThanOrEqualTo(0)) continue;

        const deduct = MoneyDecimal.min(remaining, avail);
        await tx
          .update(factoryRawStock)
          .set({ usedKg: sql`${factoryRawStock.usedKg} + ${deduct.toFixed()}` })
          .where(eq(factoryRawStock.id, rs.id));

        perRsDeductions.push({ containerId: rs.containerId, deduct });
        remaining = remaining.minus(deduct);
      }
      return remaining;
    };
    const remaining = await allocateWeight();

    // Supplier mixes may run ahead of on-hand stock. Record an explicit
    // advance at the established locked USD rate; a later receipt nets
    // the supplier's negative aggregate balance. Never invent a receipt
    // or disguise an advance as a dated ADD adjustment.
    const addAllowance = await availableSupplierAddAllowance(
      tx,
      companyId,
      supplierId,
      supplierRawStocks,
      batchDate || actor.today
    );
    const verifyStock = async () => {
      if (onHandOnly) requireMixFifoFullyAllocated(remaining.toFixed(3), supplierId, addAllowance.toFixed(3));
      if (supplierRawStocks.length > 0 && remaining.gt(0)) {
        const { adjustmentKg, advanceKg } = splitSupplierShortfall(remaining.toFixed(3), addAllowance.toFixed(3));
        const getLastBatch = () => {
          if (advanceKg.gt(0) && (lockedRate === null || lockedRate.lte(0))) {
            throw new MixRawStockShortageError(
              `Supplier #${supplierId} needs a known positive locked USD rate before using stock from a future offload.`
            );
          }
          const last = supplierRawStocks[supplierRawStocks.length - 1];
          return last;
        };
        const last = getLastBatch();
        await tx
          .update(factoryRawStock)
          .set({ usedKg: sql`${factoryRawStock.usedKg} + ${remaining.toFixed(3)}` })
          .where(and(eq(factoryRawStock.id, last.id), eq(factoryRawStock.companyId, companyId)));
        if (adjustmentKg.gt(0)) {
          perRsDeductions.push({ containerId: last.containerId, deduct: adjustmentKg, adjustmentBacked: true });
        }
        if (advanceKg.gt(0)) {
          perRsDeductions.push({ containerId: last.containerId, deduct: advanceKg, supplierAdvance: true });
        }
      }
      if (supplierRawStocks.length === 0) {
        // No historical receipt exists to anchor a negative stock
        // balance. Keep the existing ADD-backed manual-supplier behavior.
        requireMixFifoFullyAllocated(weight.toFixed(3), supplierId, addAllowance.toFixed(3));
      }

      if (supplierRawStocks.length === 0) {
        // MANUAL supplier — no container raw-stock rows to deduct from. Still
        // must use the supplier's locked rate (e.g. set by a prior ADD/OB), never
        // a client-supplied value; reject if no rate has ever been established.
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
        // Push one source record per raw stock container so deletion can correctly reverse each one
        for (const d of perRsDeductions) {
          const landed = await containerUsdRate(tx, companyId, d.containerId);
          const rate = lockedRate ?? landed;
          mixCost.add(d.deduct, rate, { supplierId, containerId: d.containerId });
          mixCost.addPriceDifference(d.deduct, rate, landed);
          sourceRecords.push({
            supplierId,
            containerId: d.containerId,
            adjustmentBacked: d.adjustmentBacked,
            supplierAdvance: d.supplierAdvance,
            weightKg: d.deduct.toFixed(),
            costPerKg: storedRate(rate),
            totalCost: d.deduct
              .times(rate ?? 0)
              .toDecimalPlaces(6)
              .toFixed(6),
          });
        }
      }
    };
    await verifyStock();
  }
  return { batchCode, mixCost, sourceRecords };
}

function getMixTerms(existingBatches: { batchCode: string }[], year: number) {
  let nextNum = 1;
  for (const b of existingBatches) {
    const parts = b.batchCode.split("-");
    const num = parseInt(parts[2]) || 0;
    if (num >= nextNum) nextNum = num + 1;
  }
  const batchCode = `FMB-${year}-${String(nextNum).padStart(4, "0")}`;

  // Wave 11: every source at its USD rate (services/factory/baleCostBasis.ts);
  // a source with none refuses under perpetual inventory and leaves the
  // mix unvalued before the cut-over.
  const mixCost = new MixCostAccumulator();
  return { mixCost, batchCode };
}
