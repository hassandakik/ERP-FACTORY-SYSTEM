import type { Decimal } from "decimal.js";
import type { StableSupplierCostResult } from "../rawStockStableCost";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { type MixBatchForSourceReview, type MixSourceForReview } from "./diffMixSourceEdit";

export function buildReviewState(batch: MixBatchForSourceReview) {
  return {
    status: batch.status,
    updatedAt: batch.updatedAt?.toISOString() ?? null,
    kg: batch.totalWeightKg,
    used: batch.usedKg,
    cost: batch.totalCost,
    date: batch.batchDate ?? null,
    name: batch.name ?? null,
    notes: batch.notes ?? null,
  };
}

export function calculateFreeStock(
  raw: StableSupplierCostResult,
  proposedSuppliers: Map<number, Decimal>,
  supplierId: number,
  warnings: string[],
  releasedKg: Decimal
) {
  const free = raw.rows.reduce(
    (sum, row) => sum.plus(toMoney(row.receivedKg).minus(toMoney(row.usedKg))),
    new MoneyDecimal(0)
  );
  const nextKg = proposedSuppliers.get(supplierId) ?? new MoneyDecimal(0);
  if (!raw.rows.length && nextKg.gt(0)) {
    warnings.push(
      `Supplier #${supplierId} has no raw-stock allocation rows; its edit needs a separately reviewed manual-material reconciliation.`
    );
  }
  if (raw.rows.length && nextKg.gt(free.plus(releasedKg).plus(0.001))) {
    warnings.push(`Supplier #${supplierId} does not have enough available kilograms for the proposed allocation.`);
  }
  return nextKg;
}

export function indexRawStock(
  raw: StableSupplierCostResult,
  oldBySupplier: Map<number, MixSourceForReview[]>,
  supplierId: number,
  warnings: string[],
  oldByContainer: Map<number, Decimal>
) {
  const rowByContainer = new Map(raw.rows.map((row) => [row.containerId, row]));
  let releasedKg = new MoneyDecimal(0);
  for (const old of oldBySupplier.get(supplierId) ?? []) {
    if (old.containerId === null) {
      warnings.push(
        `Supplier #${supplierId} has unallocated legacy/manual sources; their original stock impact cannot be proven for automatic reversal.`
      );
      continue;
    }
    const row = rowByContainer.get(old.containerId);
    if (!row) {
      warnings.push(`Supplier #${supplierId} has a source/container ownership mismatch; correct that link first.`);
      continue;
    }
    if (toMoney(row.usedKg).lessThan(toMoney(oldByContainer.get(old.containerId) ?? 0))) {
      warnings.push(`Supplier #${supplierId} has insufficient recorded consumption to reverse safely.`);
    }
    releasedKg = releasedKg.plus(old.weightKg);
  }
  return releasedKg;
}

export function rejectLinkedProduction(
  linkedBales: { id: number }[],
  linkedPressing: { id: number }[],
  linkedUsage: { id: number }[],
  linkedDownstreamMix: { id: number }[],
  warnings: string[]
) {
  if (linkedBales.length || linkedPressing.length || linkedUsage.length || linkedDownstreamMix.length) {
    warnings.push(
      "This mix has dependent bale, pressing, consumption or downstream mix records; reconcile them before editing sources."
    );
  }
}
