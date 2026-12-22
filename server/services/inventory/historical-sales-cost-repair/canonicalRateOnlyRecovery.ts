// Extracted from ./historicalSalesCostRepairEngineReverse.ts to keep that module under the source-size cap.
import Decimal from "decimal.js";
import {
  applyHistoricalInventoryMovement,
  applyHistoricalSalesRepairMovement,
  decimal,
  EXACT_OFFLOAD_REMOVAL_SOURCE_TYPES,
  HistoricalInventoryState,
  HistoricalSalesRepairMovement,
  INITIAL_OFFLOAD_SOURCE_TYPES,
  movementSuppliesIncomingRate,
  posJournalCostIsNotInventoryRate,
  rawHistoricalInventoryState,
  repairMoney,
  repairQuantity,
  repairRate,
  ZERO,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import {
  candidateRatesAround,
  canonicalAdjustmentEditApplyValueInverse,
  derivedRateCandidateCenter,
  stateRateDisagreesWithValue,
  statesEqualQuantityAndValue,
  type HistoricalInventoryReverseResult,
} from "./historicalSalesCostRepairEngineReverseStatesEqual";

export function canonicalRateOnlyRecovery(
  stateAfter: HistoricalInventoryState,
  movement: HistoricalSalesRepairMovement
): HistoricalInventoryReverseResult | null {
  if (!hasStaleCanonicalRate(stateAfter, movement)) return null;

  const delta = repairQuantity(movement.quantityDelta);
  if (delta.isZero()) return null;
  const previousQty = repairQuantity(stateAfter.quantity.minus(delta));
  if (!previousQty.gt(ZERO)) return null;

  const adjustmentEditRecovery = canonicalAdjustmentEditApplyValueInverse(stateAfter, movement);
  if (adjustmentEditRecovery) return adjustmentEditRecovery;

  const recoverPreviousState = (): HistoricalInventoryState | null => {
    if (isValuedOffload(movement, delta)) {
      const beforeValue = repairMoney(stateAfter.totalValue.minus(repairMoney(movement.exactValue)));
      if (beforeValue.lt(ZERO)) return null;
      return rawHistoricalInventoryState(previousQty, repairRate(beforeValue.dividedBy(previousQty)), beforeValue);
    }
    if (isValuedOffloadRemoval(movement, delta)) {
      const beforeValue = repairMoney(stateAfter.totalValue.plus(repairMoney(movement.exactValue)));
      return rawHistoricalInventoryState(previousQty, repairRate(beforeValue.dividedBy(previousQty)), beforeValue);
    }
    if (delta.gt(ZERO) && movement.sourceType === "pos-sale") {
      return recoverPosReceipt(stateAfter, movement, delta, previousQty);
    }
    if (delta.gt(ZERO) && movement.sourceType !== "pos-sale" && movementSuppliesIncomingRate(movement)) {
      const incomingRate = Decimal.max(decimal(movement.unitCost, "canonical incoming movement cost"), ZERO);
      const beforeValue = repairMoney(stateAfter.totalValue.minus(delta.times(incomingRate)));
      if (beforeValue.lt(ZERO)) return null;
      return rawHistoricalInventoryState(previousQty, repairRate(beforeValue.dividedBy(previousQty)), beforeValue);
    }
    if (isTransferOrPosEditIssue(delta, movement)) {
      return recoverIssue(stateAfter, movement, delta, previousQty);
    }
    if (isCostedSaleIssue(delta, movement)) {
      // Canonical POS issue unit_cost is the locked pre-sale inventory average
      // recorded in the same transaction as the deduction. A negative lifecycle
      // correction is synthesized from latestNegativeRate, the quantity-weighted
      // canonical issue rate pinned to that sale's latest mutation. Both are
      // direct canonical evidence of the cost basis used for the missing issue.
      const recordedRate = repairRate(Decimal.max(decimal(movement.unitCost, "canonical POS issue cost"), ZERO));
      const beforeValue = repairMoney(stateAfter.totalValue.plus(delta.abs().times(recordedRate)));
      return rawHistoricalInventoryState(previousQty, recordedRate, beforeValue);
    }
    return null;
  };
  const stateBefore = recoverPreviousState();
  if (!stateBefore) return null;

  const replayed =
    movement.sourceType === "pos-sale" && delta.gt(ZERO)
      ? applyHistoricalInventoryMovement(stateBefore, {
          quantityDelta: movement.quantityDelta,
          unitCost: null,
        })
      : applyHistoricalSalesRepairMovement(stateBefore, movement);
  if (!statesEqualQuantityAndValue(replayed, stateAfter)) return null;
  if (repairRate(replayed.averageRate).eq(repairRate(stateAfter.averageRate))) return null;

  return {
    reversible: true,
    stateBefore,
    recovery: "CANONICAL_RATE_ONLY",
  };
}

export function legacyExactReceiptRateOnlyRecovery(
  stateAfter: HistoricalInventoryState,
  movement: HistoricalSalesRepairMovement
): HistoricalInventoryReverseResult | null {
  if (
    movement.evidence !== "legacy" ||
    movement.sourceType !== "legacy-container-offload" ||
    movement.exactValue === null ||
    movement.exactValue === undefined
  ) {
    return null;
  }
  if (!stateRateDisagreesWithValue(stateAfter)) return null;

  const delta = repairQuantity(movement.quantityDelta);
  if (!delta.gt(ZERO)) return null;
  const previousQty = repairQuantity(stateAfter.quantity.minus(delta));
  if (!repairQuantity(stateAfter.quantity).gt(ZERO) || !previousQty.gt(ZERO)) {
    return null;
  }

  const beforeValue = repairMoney(stateAfter.totalValue.minus(repairMoney(movement.exactValue)));
  if (beforeValue.lt(ZERO)) return null;

  const stateBefore = rawHistoricalInventoryState(
    previousQty,
    repairRate(beforeValue.dividedBy(previousQty)),
    beforeValue
  );
  const replayed = applyHistoricalSalesRepairMovement(stateBefore, movement);
  if (!statesEqualQuantityAndValue(replayed, stateAfter)) return null;
  if (repairRate(replayed.averageRate).eq(repairRate(stateAfter.averageRate))) {
    return null;
  }

  return {
    reversible: true,
    stateBefore,
    recovery: "LEGACY_RECEIPT_RATE_ONLY",
  };
}

function uniqueInverse(
  stateAfter: HistoricalInventoryState,
  evaluateCandidates: (center: Decimal) => HistoricalInventoryState[]
) {
  const primaryCandidates = evaluateCandidates(stateAfter.averageRate);
  if (primaryCandidates.length > 1) return null;
  if (primaryCandidates.length === 1) return primaryCandidates[0];
  const derivedCenter = derivedRateCandidateCenter(stateAfter);
  if (!derivedCenter) return null;
  const derivedCandidates = evaluateCandidates(derivedCenter);
  if (derivedCandidates.length !== 1) return null;
  return derivedCandidates[0];
}

function recoverPosReceipt(
  stateAfter: HistoricalInventoryState,
  movement: HistoricalSalesRepairMovement,
  delta: Decimal,
  previousQty: Decimal
) {
  // Historical POS edit/delete reversals restored quantity without passing
  // the old sale-line cost to the adjustInventory helper. V19 proved that replacing
  // every POS receipt inverse globally is not monotonic, so V23 only reaches
  // this branch after the primary V22 inverse has already failed.
  //
  // Search the narrow 2dp rate neighborhood for a UNIQUE self-consistent
  // pre-state whose unpriced replay reproduces quantity and total value
  // exactly. The post-state average-rate field is allowed to disagree because
  // this helper is invoked only when stateRateDisagreesWithValue() already
  // proved that the reconstructed intermediate rate is stale.
  const evaluateCandidates = (center: Decimal): HistoricalInventoryState[] => {
    const candidates: HistoricalInventoryState[] = [];
    for (const candidateRate of candidateRatesAround(center)) {
      const beforeValue = repairMoney(stateAfter.totalValue.minus(delta.times(candidateRate)));
      if (beforeValue.lt(ZERO)) continue;
      const candidate = rawHistoricalInventoryState(previousQty, candidateRate, beforeValue);
      if (!repairRate(beforeValue.dividedBy(previousQty)).eq(candidateRate)) {
        continue;
      }
      const replayed = applyHistoricalInventoryMovement(candidate, {
        quantityDelta: delta,
        unitCost: null,
      });
      if (statesEqualQuantityAndValue(replayed, stateAfter)) {
        candidates.push(candidate);
      }
    }
    return candidates;
  };

  return uniqueInverse(stateAfter, evaluateCandidates);
}

function recoverIssue(
  stateAfter: HistoricalInventoryState,
  movement: HistoricalSalesRepairMovement,
  delta: Decimal,
  previousQty: Decimal
) {
  // A POS edit re-issue also consumed the live stored rate while journaling
  // the preserved old line cost, so it uses the same unique source-rate search.
  // The transfer document rate is recorded in the canonical journal, but the
  // source-side deduction in the adjustInventory helper consumes stock at the source
  // inventory average rate. When the reconstructed intermediate rate is stale,
  // recover only a UNIQUE self-consistent source-rate candidate whose issue
  // replay preserves quantity and total value exactly.
  const evaluateCandidates = (center: Decimal): HistoricalInventoryState[] => {
    const candidates: HistoricalInventoryState[] = [];
    for (const candidateRate of candidateRatesAround(center)) {
      const beforeValue = repairMoney(stateAfter.totalValue.plus(delta.abs().times(candidateRate)));
      const candidate = rawHistoricalInventoryState(previousQty, candidateRate, beforeValue);
      if (!repairRate(beforeValue.dividedBy(previousQty)).eq(candidateRate)) {
        continue;
      }
      const replayed = applyHistoricalInventoryMovement(candidate, {
        quantityDelta: delta,
        unitCost: movement.unitCost,
      });
      if (statesEqualQuantityAndValue(replayed, stateAfter)) {
        candidates.push(candidate);
      }
    }
    return candidates;
  };

  return uniqueInverse(stateAfter, evaluateCandidates);
}

function hasStaleCanonicalRate(stateAfter: HistoricalInventoryState, movement: HistoricalSalesRepairMovement) {
  return (
    movement.evidence === "canonical" &&
    repairQuantity(stateAfter.quantity).gt(ZERO) &&
    stateRateDisagreesWithValue(stateAfter)
  );
}

function isValuedOffload(
  movement: HistoricalSalesRepairMovement,
  delta: Decimal
): movement is HistoricalSalesRepairMovement & {
  exactValue: NonNullable<HistoricalSalesRepairMovement["exactValue"]>;
} {
  return (
    INITIAL_OFFLOAD_SOURCE_TYPES.has(movement.sourceType) &&
    delta.gt(ZERO) &&
    movement.exactValue !== null &&
    movement.exactValue !== undefined
  );
}

function isValuedOffloadRemoval(
  movement: HistoricalSalesRepairMovement,
  delta: Decimal
): movement is HistoricalSalesRepairMovement & {
  exactValue: NonNullable<HistoricalSalesRepairMovement["exactValue"]>;
} {
  return (
    EXACT_OFFLOAD_REMOVAL_SOURCE_TYPES.has(movement.sourceType) &&
    delta.lt(ZERO) &&
    movement.exactValue !== null &&
    movement.exactValue !== undefined
  );
}

function isTransferOrPosEditIssue(delta: Decimal, movement: HistoricalSalesRepairMovement) {
  return (
    delta.lt(ZERO) &&
    (movement.sourceType === "stock-transfer" ||
      (movement.sourceType === "pos-sale" &&
        (movement.canonicalPosRole === "edit-issue" || movement.canonicalPosRole === "dropped-line")))
  );
}

function isCostedSaleIssue(
  delta: Decimal,
  movement: HistoricalSalesRepairMovement
): movement is HistoricalSalesRepairMovement & { unitCost: NonNullable<HistoricalSalesRepairMovement["unitCost"]> } {
  return (
    delta.lt(ZERO) &&
    !posJournalCostIsNotInventoryRate(movement) &&
    (movement.sourceType === "pos-sale" || movement.sourceType === "canonical-sale-lifecycle-correction") &&
    movement.unitCost !== null &&
    movement.unitCost !== undefined
  );
}
