import type { HistoricalInventoryReverseResult } from "./historicalSalesCostRepairEngineReverseStatesEqual";
import Decimal from "decimal.js";
import {
  repairQuantity,
  repairRate,
  type HistoricalInventoryState,
  type HistoricalSalesRepairProposal,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import {
  historicalSaleProposalFromState,
  historicalIssueInverseCandidates,
  isLiveRateIssueWithUnpinnedRate,
  isRecordedLiveRateObservation,
} from "./historicalSalesCostRepairEngineReplay";
import { reverseHistoricalSalesRepairMovement } from "./historicalSalesCostRepairEngineReverse";
import { RewindAlternate, traceState } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import { historicalInventoryStatesEqual } from "./historicalSalesCostRepairRecovery";
import type { HistoricalSalesRepairMovement } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import { defined } from "@shared/defined";

export function buildBranchKey(
  movement: HistoricalSalesRepairMovement,
  stateAfter: HistoricalInventoryState,
  reversed: HistoricalInventoryReverseResult,
  alternateCount: number
) {
  return [
    movement.createdAt ?? movement.occurredAt,
    movement.movementId,
    movement.sourceType + (movement.canonicalPosRole ? "/" + movement.canonicalPosRole : ""),
    "dq=" + repairQuantity(movement.quantityDelta).toFixed(3),
    "uc=" + (movement.unitCost == null ? "-" : String(movement.unitCost)),
    "ev=" + (movement.exactValue == null ? "-" : String(movement.exactValue)),
    "after=" + traceState(stateAfter),
    reversed.reversible
      ? "before=" + traceState(reversed.stateBefore) + (reversed.recovery ? " via " + reversed.recovery : "")
      : "IRREVERSIBLE " + reversed.reason,
    movement.sale ? "sale=" + movement.sale.salesItemId : "",
    alternateCount > 0 ? "alts=" + alternateCount : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function compareSignatures(
  reversed: HistoricalInventoryReverseResult,
  branchSignature: (state: HistoricalInventoryState, history: Map<number, HistoricalSalesRepairProposal>) => string,
  withSale: (
    history: Map<number, HistoricalSalesRepairProposal>,
    state: HistoricalInventoryState
  ) => Map<number, HistoricalSalesRepairProposal>,
  primaryNow: Map<number, HistoricalSalesRepairProposal>,
  surviving: RewindAlternate[]
) {
  const primarySignature = reversed.reversible
    ? branchSignature(reversed.stateBefore, withSale(primaryNow, reversed.stateBefore))
    : null;
  const seen = new Set<string>(primarySignature ? [primarySignature] : []);
  const deduped: RewindAlternate[] = [];
  for (const alternate of surviving) {
    const signature = branchSignature(alternate.state, alternate.history);
    if (seen.has(signature)) continue;
    seen.add(signature);
    deduped.push(alternate);
  }
  return deduped;
}

export function updatePromotedHistory(
  movement: HistoricalSalesRepairMovement,
  promotedHistory: Map<number, HistoricalSalesRepairProposal>,
  proposalsBySaleId: Map<number, HistoricalSalesRepairProposal>
) {
  if (movement.sale) promotedHistory.delete(movement.sale.salesItemId);
  for (const [salesItemId, proposal] of promotedHistory) proposalsBySaleId.set(salesItemId, proposal);
}

export function selectSurvivors(
  next: RewindAlternate[],
  movement: HistoricalSalesRepairMovement,
  reversed: HistoricalInventoryReverseResult
) {
  let surviving = next;
  let promotedBy: string | null = null;
  if (isRecordedLiveRateObservation(movement)) {
    const recorded = repairRate(defined(movement.unitCost, "recorded unit cost"));
    surviving = next.filter((alternate) => repairRate(alternate.state.averageRate).eq(recorded));
    const primaryAgrees = reversed.reversible && repairRate(reversed.stateBefore.averageRate).eq(recorded);
    if (!primaryAgrees && surviving.length > 0) promotedBy = "recorded live rate " + recorded.toFixed(2);
  } else if (!reversed.reversible && reversed.reason === "MOVEMENT_INVERSE_INVALID" && surviving.length > 0) {
    promotedBy = "exact inverse";
  }
  return { surviving, promotedBy };
}

export function reverseAlternate(
  alternate: RewindAlternate,
  movement: HistoricalSalesRepairMovement,
  priorCostMemoryRateHints: Map<string, string>,
  finished: RewindAlternate[],
  branchable: boolean
) {
  const alternateReversed = reverseHistoricalSalesRepairMovement(alternate.state, movement, {
    priorCostMemoryRate: priorCostMemoryRateHints.get(movement.movementId) ?? null,
  });
  const befores: HistoricalInventoryState[] = [];
  if (alternateReversed.reversible) befores.push(alternateReversed.stateBefore);
  else if (alternateReversed.reason === "COST_MEMORY_IRREVERSIBLE") finished.push(alternate);
  if (branchable) {
    for (const candidate of historicalIssueInverseCandidates(alternate.state, movement)) {
      if (!befores.some((before) => historicalInventoryStatesEqual(before, candidate))) befores.push(candidate);
    }
  }
  return befores;
}

export function updatePrimaryHistory(
  primaryHistoryByKey: Map<string, Map<number, HistoricalSalesRepairProposal>>,
  key: string,
  movement: HistoricalSalesRepairMovement,
  forwardResetProvenSaleIds: Set<number>,
  finishedAlternates: Map<string, RewindAlternate[]>
) {
  const primaryHistory = primaryHistoryByKey.get(key) ?? new Map<number, HistoricalSalesRepairProposal>();
  const withSale = (history: Map<number, HistoricalSalesRepairProposal>, state: HistoricalInventoryState) => {
    if (!movement.sale || forwardResetProvenSaleIds.has(movement.sale.salesItemId)) return history;
    return new Map(history).set(movement.sale.salesItemId, historicalSaleProposalFromState(movement, state));
  };
  const next: RewindAlternate[] = [];
  const finished = finishedAlternates.get(key) ?? [];
  return { primaryHistory, withSale, next, finished };
}

export function classifyBranches(
  movement: HistoricalSalesRepairMovement,
  rewindAlternates: Map<string, RewindAlternate[]>,
  key: string,
  branchOverflowKeys: ReadonlySet<string>
) {
  const branchable = movement.evidence === "canonical" && isLiveRateIssueWithUnpinnedRate(movement);
  const currentAlternates = rewindAlternates.get(key) ?? [];
  return {
    branchable,
    currentAlternates,
    hasBranches: (branchable || currentAlternates.length > 0) && !branchOverflowKeys.has(key),
  };
}

export function recordAmbiguity(
  legacyInverseAmbiguity: Map<string, { sales: number; maxSpread: Decimal }>,
  key: string,
  spread: Decimal
) {
  const entry = legacyInverseAmbiguity.get(key) ?? { sales: 0, maxSpread: new Decimal(0) };
  entry.sales += 1;
  if (spread.gt(entry.maxSpread)) entry.maxSpread = spread;
  legacyInverseAmbiguity.set(key, entry);
}

export function usesLegacySale(movement: HistoricalSalesRepairMovement) {
  return movement.evidence === "legacy" && isLiveRateIssueWithUnpinnedRate(movement);
}

export function skipsCheckpoint(
  checkpointTargetKeys: Set<string>,
  key: string,
  unavailableKeys: Set<string>,
  forwardReplayResolvedKeys: Set<string>,
  rewindBoundaryReached: Set<string>
) {
  return (
    !checkpointTargetKeys.has(key) ||
    unavailableKeys.has(key) ||
    forwardReplayResolvedKeys.has(key) ||
    rewindBoundaryReached.has(key)
  );
}
