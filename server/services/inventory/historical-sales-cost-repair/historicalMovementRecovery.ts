import type { HistoricalInventoryReverseResult } from "./historicalSalesCostRepairEngineReverseStatesEqual";
import Decimal from "decimal.js";
import {
  applyHistoricalInventoryMovement,
  createHistoricalInventoryStateFromSnapshot,
  decimal,
  HistoricalInventoryState,
  repairMoney,
  repairRate,
  ZERO,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import {
  candidateRatesAround,
  statesEqual,
  statesEqualQuantityAndValue,
} from "./historicalSalesCostRepairEngineReverseStatesEqual";

export function resolveDirectRate(
  stateAfter: HistoricalInventoryState,
  issueQty: Decimal,
  previousQty: Decimal,
  delta: Decimal,
  input: { quantityDelta: Decimal.Value; unitCost?: Decimal.Value | null; priorCostMemoryRate?: Decimal.Value | null }
): HistoricalInventoryReverseResult {
  const directRate = repairRate(stateAfter.averageRate);
  const directBeforeValue = repairMoney(stateAfter.totalValue.plus(issueQty.times(directRate)));
  const directStateBefore = createHistoricalInventoryStateFromSnapshot(previousQty, directRate, directBeforeValue);
  const directReplay = applyHistoricalInventoryMovement(directStateBefore, {
    quantityDelta: delta,
    unitCost: input.unitCost,
  });
  if (statesEqual(directReplay, stateAfter)) {
    return { reversible: true, stateBefore: directStateBefore };
  }

  const candidates: HistoricalInventoryState[] = [];
  for (const candidateRate of candidateRatesAround(stateAfter.averageRate)) {
    const beforeValue = repairMoney(stateAfter.totalValue.plus(issueQty.times(candidateRate)));
    const stateBefore = createHistoricalInventoryStateFromSnapshot(previousQty, candidateRate, beforeValue);
    if (!repairRate(stateBefore.totalValue.dividedBy(previousQty)).eq(candidateRate)) continue;
    const replayed = applyHistoricalInventoryMovement(stateBefore, {
      quantityDelta: delta,
      unitCost: input.unitCost,
    });
    if (statesEqual(replayed, stateAfter)) candidates.push(stateBefore);
  }

  return candidates.length === 1
    ? { reversible: true, stateBefore: candidates[0] }
    : {
        reversible: false,
        reason: candidates.length === 0 ? "MOVEMENT_INVERSE_INVALID" : "MOVEMENT_INVERSE_NOT_UNIQUE",
      };
}

export function validatePreviousQuantity(
  previousQty: Decimal,
  stateAfter: HistoricalInventoryState,
  delta: Decimal
): HistoricalInventoryReverseResult {
  if (previousQty.lte(ZERO)) {
    const stateBefore = createHistoricalInventoryStateFromSnapshot(previousQty, stateAfter.averageRate, ZERO);
    const replayed = applyHistoricalInventoryMovement(stateBefore, { quantityDelta: delta, unitCost: null });
    return statesEqual(replayed, stateAfter)
      ? { reversible: true, stateBefore }
      : { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };
  }

  const candidates: HistoricalInventoryState[] = [];
  for (const candidateRate of candidateRatesAround(stateAfter.averageRate)) {
    const beforeValue = repairMoney(stateAfter.totalValue.minus(delta.times(candidateRate)));
    if (beforeValue.lt(ZERO)) continue;
    const stateBefore = createHistoricalInventoryStateFromSnapshot(previousQty, candidateRate, beforeValue);
    if (!repairRate(stateBefore.totalValue.dividedBy(previousQty)).eq(candidateRate)) continue;
    const replayed = applyHistoricalInventoryMovement(stateBefore, { quantityDelta: delta, unitCost: null });
    if (statesEqual(replayed, stateAfter)) candidates.push(stateBefore);
  }
  return candidates.length === 1
    ? { reversible: true, stateBefore: candidates[0] }
    : {
        reversible: false,
        reason: candidates.length === 0 ? "MOVEMENT_INVERSE_INVALID" : "MOVEMENT_INVERSE_NOT_UNIQUE",
      };
}

export function recoverPriorRate(
  input: { quantityDelta: Decimal.Value; unitCost?: Decimal.Value | null; priorCostMemoryRate?: Decimal.Value | null },
  previousQty: Decimal,
  delta: Decimal,
  stateAfter: HistoricalInventoryState
): HistoricalInventoryReverseResult {
  if (input.priorCostMemoryRate !== null && input.priorCostMemoryRate !== undefined) {
    const priorRate = repairRate(Decimal.max(decimal(input.priorCostMemoryRate, "prior cost memory rate"), ZERO));
    const stateBefore = createHistoricalInventoryStateFromSnapshot(previousQty, priorRate, ZERO);
    const replayed = applyHistoricalInventoryMovement(stateBefore, {
      quantityDelta: delta,
      unitCost: input.unitCost,
    });
    if (statesEqual(replayed, stateAfter)) {
      return { reversible: true, stateBefore };
    }
    return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };
  }
  // V41: into exactly empty stock the receipt alone sets quantity, value
  // and rate, whatever the erased cost memory was. A rewound state that
  // disagrees proves the model above this point wrong.
  if (previousQty.isZero()) {
    const replayed = applyHistoricalInventoryMovement(createHistoricalInventoryStateFromSnapshot(ZERO, ZERO, ZERO), {
      quantityDelta: delta,
      unitCost: input.unitCost,
    });
    if (!statesEqualQuantityAndValue(replayed, stateAfter))
      return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };
  }
  return { reversible: false, reason: "COST_MEMORY_IRREVERSIBLE" };
}
