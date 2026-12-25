import {
  repairRate,
  type HistoricalInventoryState,
  type HistoricalSalesRepairMovement,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import {
  historicalIssueInverseCandidates,
  isRecordedLiveRateObservation,
} from "./historicalSalesCostRepairEngineReplay";
import { reverseHistoricalSalesRepairMovement } from "./historicalSalesCostRepairEngineReverse";
import { historicalInventoryStatesEqual } from "./historicalSalesCostRepairRecoveryHelpers";
import { defined } from "@shared/defined";

/**
 * Every distinct state the movement can have started from, and the last reason a direct reversal failed.
 * A recorded live rate keeps only the states at that rate.
 */
export function statesBeforeMovement(
  statesAfter: HistoricalInventoryState[],
  movement: HistoricalSalesRepairMovement,
  priorCostMemoryRate: string | null
) {
  const next: HistoricalInventoryState[] = [];
  let lastReason = "";
  const matchesRecordedRate = (before: HistoricalInventoryState) =>
    !isRecordedLiveRateObservation(movement) ||
    repairRate(defined(movement.unitCost, "recorded unit cost")).eq(repairRate(before.averageRate));
  for (const stateAfter of statesAfter) {
    const reversed = reverseHistoricalSalesRepairMovement(stateAfter, movement, { priorCostMemoryRate });
    if (!reversed.reversible) lastReason = reversed.reason;
    const befores = [
      ...(reversed.reversible ? [reversed.stateBefore] : []),
      ...(movement.evidence === "canonical" ? historicalIssueInverseCandidates(stateAfter, movement) : []),
    ];
    for (const before of befores.filter(matchesRecordedRate)) {
      if (!next.some((existing) => historicalInventoryStatesEqual(existing, before))) next.push(before);
    }
  }
  return { next, lastReason };
}
