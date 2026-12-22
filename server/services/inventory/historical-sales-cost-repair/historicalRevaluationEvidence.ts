import Decimal from "decimal.js";
import {
  posJournalCostIsNotInventoryRate,
  isExactValuationReset,
  repairRate,
  type HistoricalSalesRepairMovement,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import { isRecordedLiveRateObservation } from "./historicalSalesCostRepairEngineReplay";
import { CANONICAL_SALE_SOURCE_TYPES, d } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import { defined } from "@shared/defined";

export function revaluationMessage(
  unrecordedRevaluation: boolean,
  nextMovement: HistoricalSalesRepairMovement | undefined,
  movement: HistoricalSalesRepairMovement,
  costMemoryReset: HistoricalSalesRepairMovement | undefined
) {
  return unrecordedRevaluation
    ? (nextMovement?.movementId ?? movement.movementId)
    : defined(costMemoryReset, "cost memory reset").movementId;
}

export function describeRateChange(
  recorded: Decimal,
  movement: HistoricalSalesRepairMovement,
  nextMovement: HistoricalSalesRepairMovement,
  issuesBetween: number
) {
  return `Locked live rate moved from ${recorded.toFixed(2)} (${movement.movementId}, ${
    movement.createdAt ?? movement.occurredAt
  }) to ${repairRate(defined(nextMovement.unitCost, "recorded unit cost")).toFixed(2)} (${nextMovement.movementId}, ${
    nextMovement.createdAt ?? nextMovement.occurredAt
  }) with ${issuesBetween ? issuesBetween + " outbound movement(s)" : "no stock movement"} between them`;
}

export function findNextMovement(
  nextMovementAtKey: (
    key: string,
    movement: HistoricalSalesRepairMovement
  ) => HistoricalSalesRepairMovement | undefined,
  key: string,
  movement: HistoricalSalesRepairMovement
) {
  let nextMovement: HistoricalSalesRepairMovement | undefined = nextMovementAtKey(key, movement);
  let issuesBetween = 0;
  while (
    nextMovement &&
    !isRecordedLiveRateObservation(nextMovement) &&
    d(nextMovement.quantityDelta).lt(0) &&
    (nextMovement.exactValue === null || nextMovement.exactValue === undefined) &&
    !isExactValuationReset(nextMovement)
  ) {
    issuesBetween += 1;
    nextMovement = nextMovementAtKey(key, nextMovement);
  }
  return { nextMovement, issuesBetween };
}

export function hasCanonicalEvidence(movement: HistoricalSalesRepairMovement) {
  return (
    movement.evidence === "canonical" &&
    CANONICAL_SALE_SOURCE_TYPES.has(movement.sourceType) &&
    !posJournalCostIsNotInventoryRate(movement) &&
    d(movement.quantityDelta).lt(0)
  );
}
