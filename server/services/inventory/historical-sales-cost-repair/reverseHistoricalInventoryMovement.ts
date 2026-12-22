import { resolveDirectRate, validatePreviousQuantity, recoverPriorRate } from "./historicalMovementRecovery";
// Extracted from ./historicalSalesCostRepairEngineReverse.ts to keep that module under the source-size cap.
import Decimal from "decimal.js";
import {
  applyHistoricalInventoryMovement,
  createHistoricalInventoryState,
  createHistoricalInventoryStateFromSnapshot,
  decimal,
  HistoricalInventoryState,
  historicalStateRateMatchesValue,
  repairMoney,
  repairQuantity,
  repairRate,
  ZERO,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import {
  statesEqual,
  type HistoricalInventoryReverseResult,
} from "./historicalSalesCostRepairEngineReverseStatesEqual";

/**
 * Inverts one inventory movement using the same rounded quantity/value/rate
 * semantics as applyHistoricalInventoryMovement().
 *
 * A priced receipt that starts at zero/negative stock overwrites the previous
 * cost-memory rate. That earlier rate is mathematically unrecoverable from the
 * post-receipt state alone, so callers must quarantine the key instead of
 * guessing.
 */
export function reverseHistoricalInventoryMovement(
  stateAfterInput: HistoricalInventoryState,
  input: {
    quantityDelta: Decimal.Value;
    unitCost?: Decimal.Value | null;
    priorCostMemoryRate?: Decimal.Value | null;
  }
): HistoricalInventoryReverseResult {
  const stateAfter = createHistoricalInventoryStateFromSnapshot(
    stateAfterInput.quantity,
    stateAfterInput.averageRate,
    stateAfterInput.totalValue
  );
  const delta = repairQuantity(input.quantityDelta);
  const previousQty = repairQuantity(stateAfter.quantity.minus(delta));

  if (delta.isZero()) {
    return { reversible: true, stateBefore: stateAfter };
  }

  if (delta.gt(ZERO)) return reverseReceipt(stateAfter, previousQty, delta, input);
  return reverseIssue(stateAfter, previousQty, delta, input);
}

type MovementInput = Parameters<typeof reverseHistoricalInventoryMovement>[1];

function reverseReceipt(
  stateAfter: HistoricalInventoryState,
  previousQty: Decimal,
  delta: Decimal,
  input: MovementInput
): HistoricalInventoryReverseResult {
  if (input.unitCost !== null && input.unitCost !== undefined && previousQty.lte(ZERO)) {
    return recoverPriorRate(input, previousQty, delta, stateAfter);
  }

  if (input.unitCost !== null && input.unitCost !== undefined) {
    // Production multiplies receipt quantity by the full incoming cost
    // precision and only rounds the stored inventory value/rate afterwards.
    // Canonical movement unit_cost is 6dp, so do not round it to the 2dp
    // inventory-rate scale before reconstructing value.
    const incomingRate = Decimal.max(decimal(input.unitCost, "movement unit cost"), ZERO);
    if (previousQty.lte(ZERO)) {
      return { reversible: false, reason: "COST_MEMORY_IRREVERSIBLE" };
    }
    const beforeValue = repairMoney(stateAfter.totalValue.minus(delta.times(incomingRate)));
    if (beforeValue.lt(ZERO)) {
      return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };
    }
    const beforeRate = repairRate(beforeValue.dividedBy(previousQty));
    const stateBefore = createHistoricalInventoryStateFromSnapshot(previousQty, beforeRate, beforeValue);
    const replayed = applyHistoricalInventoryMovement(stateBefore, {
      quantityDelta: delta,
      unitCost: input.unitCost,
    });
    return statesEqual(replayed, stateAfter)
      ? { reversible: true, stateBefore }
      : { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };
  }

  return validatePreviousQuantity(previousQty, stateAfter, delta);
}

function reverseIssue(
  stateAfter: HistoricalInventoryState,
  previousQty: Decimal,
  delta: Decimal,
  input: MovementInput
): HistoricalInventoryReverseResult {
  const issueQty = delta.abs();
  if (previousQty.lte(ZERO)) {
    return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };
  }

  if (stateAfter.quantity.lte(ZERO)) {
    const stateBefore = createHistoricalInventoryState(previousQty, stateAfter.averageRate);
    const replayed = applyHistoricalInventoryMovement(stateBefore, {
      quantityDelta: delta,
      unitCost: input.unitCost,
    });
    return statesEqual(replayed, stateAfter)
      ? { reversible: true, stateBefore }
      : { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };
  }

  // Canonical issue rows carry the transaction-time cost. For an outbound
  // movement that leaves positive stock, that rate is the exact cost memory
  // used by applyHistoricalInventoryMovement(), so try it before any inference.
  // V31: a recorded rate is accepted only when it is a production-consistent
  // pre-issue state. A document rate that differs from the live average (old
  // POS line cost, caller-supplied transfer rate) yields a state production
  // could never have stored, so inference continues from the exact value.
  if (input.unitCost !== null && input.unitCost !== undefined) {
    const recordedRate = repairRate(Decimal.max(decimal(input.unitCost, "movement unit cost"), ZERO));
    const beforeValue = repairMoney(stateAfter.totalValue.plus(issueQty.times(recordedRate)));
    const stateBefore = createHistoricalInventoryStateFromSnapshot(previousQty, recordedRate, beforeValue);
    const replayed = applyHistoricalInventoryMovement(stateBefore, {
      quantityDelta: delta,
      unitCost: recordedRate,
    });
    if (statesEqual(replayed, stateAfter) && historicalStateRateMatchesValue(stateBefore)) {
      return { reversible: true, stateBefore };
    }
  }

  // Issues do not intentionally reprice inventory. In most legacy cases the
  // rounded post-issue average is therefore also the pre-issue average.
  return resolveDirectRate(stateAfter, issueQty, previousQty, delta, input);
}
