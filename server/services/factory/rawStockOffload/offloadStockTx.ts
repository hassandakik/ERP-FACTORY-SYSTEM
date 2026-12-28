import Decimal from "decimal.js";
import { eq } from "drizzle-orm";

import {
  factoryContainerCommissions,
  factoryContainerReceipts,
  factoryContainers,
  factoryMixBatchSources,
  factoryOffloadAdditionalCharges,
} from "@shared/schema";

import type { DbTransaction } from "../../../db";
import { parseMoneyInput } from "../../../lib/money";
import { syncContainerCommissionJournalTx } from "../containerCommissionJournal";
import { applyOffloadMovingAverage } from "../rawStockLockedRate";
import { firstReceiptContainerUpdate } from "./offloadContainerUpdate";
import { requestNumber } from "./offloadRequest";
import type { OffloadPlan, OffloadStockResult } from "./offloadTypes";
import { applySubsequentReceipt } from "./subsequentReceipt";
import { addFactoryRawStockTx } from "../factory-stock-writes/factoryRawStockWrites";

export type OffloadAdditionalChargeRow = typeof factoryOffloadAdditionalCharges.$inferSelect;

/**
 * A continuation receipt (PARTIALLY_RECEIVED container): stock movement only.
 * Financial posting (commission, daybook, freight/OC vouchers) already happened
 * on the first receipt and is not repeated.
 */
export async function writeSubsequentReceiptTx(
  tx: DbTransaction,
  plan: OffloadPlan,
  userId: string | null
): Promise<OffloadStockResult> {
  const { companyId, containerId, container, body, materialSupplier } = plan.request;
  const receipt = await applySubsequentReceipt({
    tx,
    companyId,
    containerId,
    container,
    currencyCode: plan.receipt.currencyCode,
    fxRate: plan.receipt.fxRate,
    offloadDate: plan.receipt.offloadDate,
    declaredKg: plan.receipt.declaredKg,
    dReceivedKg: plan.receipt.dReceivedKg,
    mixBatchAllocationsArr: plan.receipt.mixBatchAllocationsArr,
    reqDestination: body.destination,
    idempotencyKey: body.idempotencyKey,
    userId,
    supplierName: materialSupplier?.name ?? null,
  });
  return { ...receipt, commission: null };
}

/**
 * Update the supplier's locked raw-material rate with the moving-average
 * formula before the new raw-stock row exists, so "remaining kg" reflects stock
 * immediately before this offload. Returns the rate mix-batch allocations in
 * this transaction are priced at: the post-offload supplier moving average, or
 * the container's own USD rate when it has no supplier.
 */
async function applyFirstReceiptMovingAverage(tx: DbTransaction, plan: OffloadPlan): Promise<number> {
  const { container, companyId } = plan.request;
  const { dCostPerKgUsd } = plan.costing;
  if (!container.supplierId) return dCostPerKgUsd.toNumber();
  const movAvgResult = await applyOffloadMovingAverage(tx, {
    companyId,
    supplierId: container.supplierId,
    newReceivedKg: plan.receipt.dReceivedKg.toNumber(),
    newContainerLandedCostPerKgUsd: dCostPerKgUsd.toNumber(),
  });
  return movAvgResult.newLockedRate;
}

/** The first receipt event: enables idempotency on retries and audit history. */
async function insertFirstReceiptTx(tx: DbTransaction, plan: OffloadPlan, userId: string | null) {
  const { companyId, containerId, body } = plan.request;
  const { dReceivedKg, offloadDate, currencyCode, fxRate } = plan.receipt;
  const { dInclusiveCostPerKg, dCostPerKgUsd } = plan.costing;
  const [receipt] = await tx
    .insert(factoryContainerReceipts)
    .values({
      companyId,
      containerId,
      receiptDate: offloadDate,
      receivedKg: dReceivedKg.toDecimalPlaces(3).toFixed(3),
      cumulativeReceivedKg: dReceivedKg.toDecimalPlaces(3).toFixed(3),
      fixedCostPerKg: dInclusiveCostPerKg.toDecimalPlaces(6).toFixed(6),
      fixedCostPerKgUsd: dCostPerKgUsd.toDecimalPlaces(6).toFixed(6),
      receiptValue: dReceivedKg.times(dInclusiveCostPerKg).toDecimalPlaces(6).toFixed(6),
      receiptValueUsd: dReceivedKg.times(dCostPerKgUsd).toDecimalPlaces(6).toFixed(6),
      currencyCode,
      fxRateToUsd: String(fxRate),
      createdBy: userId,
      idempotencyKey: body.idempotencyKey || null,
    })
    .returning({ id: factoryContainerReceipts.id });
  return receipt?.id;
}

/**
 * Mix-batch sources of a first receipt. Supplier-backed sources are priced at
 * the post-offload supplier moving-average rate, not the container's own
 * landed cost; the container id is stored for provenance only.
 */
async function insertFirstReceiptMixBatchSourcesTx(tx: DbTransaction, plan: OffloadPlan, lockedRate: number) {
  const { container, containerId } = plan.request;
  for (const alloc of plan.receipt.mixBatchAllocationsArr) {
    const dAllocKg = parseMoneyInput(alloc.weightKg || "0");
    if (!alloc.mixBatchId || !dAllocKg || dAllocKg.lessThanOrEqualTo(0)) continue;
    const dAllocRate = container.supplierId ? new Decimal(lockedRate) : plan.costing.dCostPerKgUsd;
    await tx.insert(factoryMixBatchSources).values({
      mixBatchId: parseInt(alloc.mixBatchId),
      containerId,
      supplierId: container.supplierId || null,
      sourceType: container.supplierId ? "SUPPLIER_FIFO" : "CONTAINER_DIRECT",
      weightKg: dAllocKg.toFixed(),
      costPerKg: dAllocRate.toDecimalPlaces(6).toFixed(6),
      totalCost: dAllocKg.times(dAllocRate).toDecimalPlaces(6).toFixed(6),
      inventorySupplierId: container.supplierId || null,
    });
  }
}

/** The positive additional charges of a first receipt, as inserted. */
export async function insertOffloadAdditionalChargesTx(
  tx: DbTransaction,
  plan: OffloadPlan
): Promise<OffloadAdditionalChargeRow[]> {
  const { companyId, containerId } = plan.request;
  const { currencyCode, fxRate } = plan.receipt;
  const inserted: OffloadAdditionalChargeRow[] = [];
  for (const charge of plan.charges.additionalChargesArr) {
    if (!(requestNumber(charge.amount || "0") > 0)) continue;
    const [row] = await tx
      .insert(factoryOffloadAdditionalCharges)
      .values({
        companyId,
        containerId,
        description: charge.description || "Additional Charge",
        amount: String(charge.amount),
        currencyCode: charge.currencyCode || currencyCode,
        fxRateToUsd: String(charge.fxRateToUsd || (currencyCode === "USD" ? "1" : String(fxRate))),
        // The rate is either supplied on the charge or the already-resolved
        // offload rate, never an unset default, so downstream reads (recalc,
        // reversal, reconciliation) must not treat it as unresolved.
        fxRateConfirmed: true,
        ledgerAccountId: charge.ledgerAccountId ? parseInt(charge.ledgerAccountId) : null,
        supplierId: charge.supplierId ? parseInt(charge.supplierId) : null,
      })
      .returning();
    inserted.push(row);
  }
  return inserted;
}

/**
 * The stock half of a first receipt: moving average, commission, raw stock,
 * receipt event, mix-batch sources, container update and commission journal.
 */
export async function writeFirstReceiptStockTx(
  tx: DbTransaction,
  plan: OffloadPlan,
  userId: string | null
): Promise<OffloadStockResult> {
  const { companyId, containerId } = plan.request;
  const { dReceivedKg } = plan.receipt;
  const { commInsertValues, dInclusiveCostPerKg, dCostPerKgUsd } = plan.costing;
  const lockedRate = await applyFirstReceiptMovingAverage(tx, plan);

  let commission: OffloadStockResult["commission"] = null;
  if (commInsertValues) {
    [commission] = await tx.insert(factoryContainerCommissions).values(commInsertValues).returning();
  }
  const rawStock = await addFactoryRawStockTx(tx, {
    companyId,
    containerId,
    receivedKg: dReceivedKg.toDecimalPlaces(3).toFixed(3),
    costPerKg: dInclusiveCostPerKg.toDecimalPlaces(6).toFixed(6),
    costPerKgUsd: dCostPerKgUsd.toDecimalPlaces(6).toFixed(6),
  });
  const receiptId = await insertFirstReceiptTx(tx, plan, userId);
  await insertFirstReceiptMixBatchSourcesTx(tx, plan, lockedRate);

  await tx
    .update(factoryContainers)
    .set(firstReceiptContainerUpdate(plan))
    .where(eq(factoryContainers.id, containerId));
  // Wave 8.4 continuation: the commission journal follows the commission just written.
  await syncContainerCommissionJournalTx(tx, companyId, containerId);
  return { rawStock, receiptId, replayed: false, commission };
}
