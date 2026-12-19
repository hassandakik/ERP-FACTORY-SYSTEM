import Decimal from "decimal.js";
import {
  HistoricalInventoryState,
  HistoricalSalesRepairMovement,
  ZERO,
  applyHistoricalSalesRepairMovement,
  decimal,
  rawHistoricalInventoryState,
  repairMoney,
  repairQuantity,
  repairRate,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import {
  legacyIssueRateOnlyRecovery,
  statesEqual,
  statesEqualQuantityAndValue,
  type HistoricalInventoryReverseResult,
} from "./historicalSalesCostRepairEngineReverseStatesEqual";
import { canonicalRateOnlyRecovery, legacyExactReceiptRateOnlyRecovery } from "./canonicalRateOnlyRecovery";

export function resolveInvalidInverse(
  primary: HistoricalInventoryReverseResult,
  stateAfter: HistoricalInventoryState,
  movement: HistoricalSalesRepairMovement
) {
  if (primary.reversible || primary.reason !== "MOVEMENT_INVERSE_INVALID") {
    return primary;
  }

  return (
    legacyIssueRateOnlyRecovery(stateAfter, movement) ?? canonicalRateOnlyRecovery(stateAfter, movement) ?? primary
  );
}

export function hasRecordedIssueRate(
  movement: HistoricalSalesRepairMovement,
  posJournalCostIgnored: boolean,
  delta: Decimal
): movement is HistoricalSalesRepairMovement & { unitCost: string } {
  return (
    movement.evidence === "canonical" &&
    !posJournalCostIgnored &&
    (movement.sourceType === "pos-sale" || movement.sourceType === "canonical-sale-lifecycle-correction") &&
    delta.lt(ZERO) &&
    movement.unitCost !== null &&
    movement.unitCost !== undefined
  );
}

export function reverseQuantity(
  stateAfter: HistoricalInventoryState,
  delta: Decimal,
  exactValue: string,
  movement: HistoricalSalesRepairMovement
): HistoricalInventoryReverseResult {
  const previousQty = repairQuantity(stateAfter.quantity.plus(delta.abs()));
  if (!previousQty.gt(ZERO)) {
    return { reversible: false, reason: "COST_MEMORY_IRREVERSIBLE" };
  }
  const beforeValue = repairMoney(stateAfter.totalValue.plus(repairMoney(exactValue)));
  const beforeRate = repairRate(beforeValue.dividedBy(previousQty));
  const stateBefore = rawHistoricalInventoryState(previousQty, beforeRate, beforeValue);
  if (statesEqual(applyHistoricalSalesRepairMovement(stateBefore, movement), stateAfter)) {
    return { reversible: true, stateBefore };
  }
  return (
    canonicalRateOnlyRecovery(stateAfter, movement) ?? {
      reversible: false,
      reason: "MOVEMENT_INVERSE_INVALID",
    }
  );
}

export function recoverCostMemory(
  input: { priorCostMemoryRate?: Decimal.Value | null } | undefined,
  previousQty: Decimal,
  movement: HistoricalSalesRepairMovement,
  stateAfter: HistoricalInventoryState
): HistoricalInventoryReverseResult {
  if (input?.priorCostMemoryRate !== null && input?.priorCostMemoryRate !== undefined) {
    const priorRate = repairRate(
      Decimal.max(decimal(input.priorCostMemoryRate, "prior offload cost memory rate"), ZERO)
    );
    const stateBefore = rawHistoricalInventoryState(previousQty, priorRate, ZERO);
    return statesEqual(applyHistoricalSalesRepairMovement(stateBefore, movement), stateAfter)
      ? { reversible: true, stateBefore }
      : { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };
  }

  // V41: an exact-value offload into exactly empty stock fixes the after
  // state independently of the erased cost memory.
  if (
    previousQty.isZero() &&
    !statesEqualQuantityAndValue(
      applyHistoricalSalesRepairMovement(rawHistoricalInventoryState(ZERO, ZERO, ZERO), movement),
      stateAfter
    )
  ) {
    return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };
  }
  return { reversible: false, reason: "COST_MEMORY_IRREVERSIBLE" };
}

export function reverseExactValue(
  stateAfter: HistoricalInventoryState,
  exactValue: Decimal,
  previousQty: Decimal,
  movement: HistoricalSalesRepairMovement
): HistoricalInventoryReverseResult {
  const beforeValue = repairMoney(stateAfter.totalValue.minus(exactValue));
  if (beforeValue.lt(ZERO)) {
    return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };
  }
  const beforeRate = repairRate(beforeValue.dividedBy(previousQty));
  const stateBefore = rawHistoricalInventoryState(previousQty, beforeRate, beforeValue);
  if (statesEqual(applyHistoricalSalesRepairMovement(stateBefore, movement), stateAfter)) {
    return { reversible: true, stateBefore };
  }
  return (
    legacyExactReceiptRateOnlyRecovery(stateAfter, movement) ??
    canonicalRateOnlyRecovery(stateAfter, movement) ?? {
      reversible: false,
      reason: "MOVEMENT_INVERSE_INVALID",
    }
  );
}
