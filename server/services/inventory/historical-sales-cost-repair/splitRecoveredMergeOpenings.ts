import Decimal from "decimal.js";
import {
  createHistoricalInventoryStateFromSnapshot,
  repairMoney,
  repairQuantity,
  repairRate,
  type HistoricalInventoryState,
  type HistoricalSalesRepairProposal,
  type HistoricalSalesRepairMovement,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import {
  historicalSaleProposalFromState,
  historicalIssueInverseCandidates,
  isRecordedLiveRateObservation,
} from "./historicalSalesCostRepairEngineReplay";
import { reverseHistoricalSalesRepairMovement } from "./historicalSalesCostRepairEngineReverse";
import {
  MONEY_TOLERANCE,
  QTY_TOLERANCE,
  type HistoricalMergeRow,
  type RepairCheck,
  legacyInverseNotUniqueBlock,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import {
  compareMovementMutationDescending,
  type buildPriorCanonicalCostMemoryRateHints,
} from "./historicalSalesCostRepairEvidence";
import {
  remainingMergeOpening,
  stateForZeroOpening,
  historicalInventoryStatesEqual,
  replayMergedSourceLocationForward,
} from "./historicalSalesCostRepairRecoveryHelpers";
import type { historicalSalesCostRepairRecoveryStep } from "./historicalSalesCostRepairRecoveryStep";
import { defined } from "@shared/defined";

export function splitRecoveredMergeOpenings({
  hrr1,
  priorCostMemoryRateHints,
  input,
  sourceItemId,
  allMovements,
  blockSourceKeys,
  checks,
}: {
  // Only the merge's kept opening rate and the company id are read.
  hrr1: Omit<Extract<ReturnType<typeof historicalSalesCostRepairRecoveryStep>, { done: false }>, "merge"> & {
    merge: Pick<HistoricalMergeRow, "kept_opening_rate">;
  };
  priorCostMemoryRateHints: ReturnType<typeof buildPriorCanonicalCostMemoryRateHints>;
  input: { companyId: number };
  sourceItemId: number;
  allMovements: HistoricalSalesRepairMovement[];
  blockSourceKeys: (sourceItemId: number, code: string, detail: string) => void;
  checks: RepairCheck[];
}) {
  const {
    combinedAtMergeByLocation,
    keptPostMovements,
    relevantLocations,
    sourceOpeningQty,
    sourceOpeningValue,
    keptBeforeByLocation,
    merge,
    sourceOpeningRate,
    mergeAtMs,
    sourcePreMovements,
    sourceTargetLocations,
  } = hrr1;

  if (!hrr1.keptRewindFailure) {
    // Retain exact rewind branches until a unique state survives per location.
    const keptCandidates = new Map<number, HistoricalInventoryState[]>(
      [...combinedAtMergeByLocation.entries()].map(([locationId, state]) => [locationId, [state]])
    );
    const rewindKeptLocations = () => {
      for (const movement of keptPostMovements) {
        if (!relevantLocations.has(movement.locationId)) continue;
        const current = keptCandidates.get(movement.locationId);
        if (!current) continue;
        const next: HistoricalInventoryState[] = [];
        let lastReason = "";
        const collectCandidates = (stateAfter: HistoricalInventoryState) => {
          const befores: HistoricalInventoryState[] = [];
          const reversed = reverseHistoricalSalesRepairMovement(stateAfter, movement, {
            priorCostMemoryRate: priorCostMemoryRateHints.get(movement.movementId) ?? null,
          });
          if (reversed.reversible) befores.push(reversed.stateBefore);
          else lastReason = reversed.reason;
          if (movement.evidence === "canonical")
            befores.push(...historicalIssueInverseCandidates(stateAfter, movement));
          for (const before of befores) {
            if (
              isRecordedLiveRateObservation(movement) &&
              !repairRate(defined(movement.unitCost, "recorded unit cost")).eq(repairRate(before.averageRate))
            ) {
              continue;
            }
            if (!next.some((existing) => historicalInventoryStatesEqual(existing, before))) next.push(before);
          }
        };
        for (const stateAfter of current) collectCandidates(stateAfter);
        if (next.length === 0) {
          hrr1.keptRewindFailure = {
            locationId: movement.locationId,
            detail: lastReason
              ? `Cannot rewind kept item movement ${movement.movementId}: ${lastReason}`
              : `Canonical kept-item sale ${movement.movementId} disagrees with every exact checkpoint rewind branch`,
          };
          break;
        }
        if (next.length > 64) {
          hrr1.keptRewindFailure = {
            locationId: movement.locationId,
            detail: `Kept item rewind exceeded the branch limit at ${movement.movementId}`,
          };
          break;
        }
        keptCandidates.set(movement.locationId, next);
      }
    };
    rewindKeptLocations();
    const resolveMergeState = (locationId: number, states: HistoricalInventoryState[]) => {
      if (states.length > 1 && sourceOpeningQty.isZero() && sourceOpeningValue.isZero()) {
        // Exact zero openings determine the source contribution at merge time.
        const keptBefore = keptBeforeByLocation.get(locationId) ?? stateForZeroOpening(merge.kept_opening_rate);
        const contribution = replayMergedSourceLocationForward({
          companyId: input.companyId,
          sourceItemId,
          locationId,
          opening: stateForZeroOpening(sourceOpeningRate),
          movements: allMovements,
          mergeAtMs,
        }).stateAtMerge;
        const expectedQty = repairQuantity(keptBefore.quantity.plus(contribution.quantity));
        const expectedValue = repairMoney(keptBefore.totalValue.plus(contribution.totalValue));
        const matching = states.filter(
          (state) => repairQuantity(state.quantity).eq(expectedQty) && repairMoney(state.totalValue).eq(expectedValue)
        );
        if (matching.length === 1) {
          keptCandidates.set(locationId, matching);
          combinedAtMergeByLocation.set(locationId, matching[0]);
          return;
        }
      }
      if (states.length !== 1) {
        hrr1.keptRewindFailure = {
          locationId,
          detail: `Kept item rewind has ${states.length} exact states at the merge`,
        };
        return;
      }
      combinedAtMergeByLocation.set(locationId, states[0]);
    };
    for (const [locationId, states] of keptCandidates) {
      if (hrr1.keptRewindFailure) break;
      resolveMergeState(locationId, states);
    }
  }

  if (hrr1.keptRewindFailure) {
    blockSourceKeys(sourceItemId, "MERGED_ITEM_KEPT_REWIND_FAILED", hrr1.keptRewindFailure.detail);
    return { done: true as const, value: undefined };
  }

  const subtractKeptBalances = () => {
    const sourceAtMergeByLocation = new Map<number, HistoricalInventoryState>();
    let subtractionFailure: { locationId: number; detail: string } | null = null;
    for (const locationId of relevantLocations) {
      const combined = defined(combinedAtMergeByLocation.get(locationId), "combined state at merge");
      const keptBefore = keptBeforeByLocation.get(locationId) ?? stateForZeroOpening(merge.kept_opening_rate);
      const sourceQty = repairQuantity(combined.quantity.minus(keptBefore.quantity));
      const sourceValue = repairMoney(combined.totalValue.minus(keptBefore.totalValue));
      if (sourceValue.lt(MONEY_TOLERANCE.negated())) {
        subtractionFailure = {
          locationId,
          detail: `Merge subtraction produced negative source value ${sourceValue.toFixed(2)}`,
        };
        break;
      }
      const normalizedValue = sourceValue.abs().lte(MONEY_TOLERANCE) ? new Decimal(0) : sourceValue;
      const sourceRate = sourceQty.gt(0) ? repairRate(normalizedValue.dividedBy(sourceQty)) : sourceOpeningRate;
      const sourceState = createHistoricalInventoryStateFromSnapshot(sourceQty, sourceRate, normalizedValue);

      const combinedQty = repairQuantity(keptBefore.quantity.plus(sourceState.quantity));
      const combinedValue = repairMoney(keptBefore.totalValue.plus(sourceState.totalValue));
      const combinedRate = combinedQty.gt(0) ? repairRate(combinedValue.dividedBy(combinedQty)) : new Decimal(0);
      if (
        !combinedQty.eq(repairQuantity(combined.quantity)) ||
        !combinedValue.eq(repairMoney(combined.totalValue)) ||
        !combinedRate.eq(repairRate(combined.averageRate))
      ) {
        subtractionFailure = {
          locationId,
          detail: "Source/kept split does not replay the exact post-merge checkpoint-rewound state",
        };
        break;
      }
      sourceAtMergeByLocation.set(locationId, sourceState);
    }
    return { sourceAtMergeByLocation, subtractionFailure };
  };
  const { sourceAtMergeByLocation, subtractionFailure } = subtractKeptBalances();

  if (subtractionFailure) {
    blockSourceKeys(sourceItemId, "MERGED_ITEM_VALUE_SPLIT_FAILED", subtractionFailure.detail);
    return { done: true as const, value: undefined };
  }

  const tempProposals: HistoricalSalesRepairProposal[] = [];
  const openingByLocation = new Map<number, HistoricalInventoryState>();
  const unresolvedLocations: number[] = [];
  const rewindSourceLocations = () => {
    let sourceRewindFailure: { locationId: number; detail: string } | null = null;

    for (const locationId of relevantLocations) {
      const sourceAtMerge = defined(sourceAtMergeByLocation.get(locationId), "source state at merge");
      const movements = sourcePreMovements
        .filter((movement) => movement.locationId === locationId)
        .sort(compareMovementMutationDescending);

      if (sourceAtMerge.quantity.lte(0)) {
        unresolvedLocations.push(locationId);
        continue;
      }

      let stateAfter = sourceAtMerge;
      const locationProposals: HistoricalSalesRepairProposal[] = [];
      for (const movement of movements) {
        const reversed = reverseHistoricalSalesRepairMovement(stateAfter, movement, {
          priorCostMemoryRate: priorCostMemoryRateHints.get(movement.movementId) ?? null,
        });
        if (!reversed.reversible) {
          sourceRewindFailure = {
            locationId,
            detail: `Cannot rewind source movement ${movement.movementId}: ${reversed.reason}`,
          };
          break;
        }
        if (movement.sale) {
          locationProposals.push(historicalSaleProposalFromState(movement, reversed.stateBefore));
          const primaryBefore = reversed.stateBefore;
          const alternatives = historicalIssueInverseCandidates(stateAfter, movement).filter(
            (candidate) => !historicalInventoryStatesEqual(candidate, primaryBefore)
          );
          if (alternatives.length > 0) {
            checks.push(
              legacyInverseNotUniqueBlock(
                input.companyId,
                movement,
                primaryBefore,
                alternatives,
                "merged source rewind"
              )
            );
          }
        }
        stateAfter = reversed.stateBefore;
      }
      if (sourceRewindFailure) break;
      openingByLocation.set(locationId, stateAfter);
      tempProposals.push(...locationProposals);
    }
    return sourceRewindFailure;
  };
  const sourceRewindFailure = rewindSourceLocations();

  if (sourceRewindFailure) {
    blockSourceKeys(sourceItemId, "MERGED_ITEM_SOURCE_REWIND_FAILED", sourceRewindFailure.detail);
    return { done: true as const, value: undefined };
  }

  const remaining = remainingMergeOpening(openingByLocation.values(), sourceOpeningQty, sourceOpeningValue);
  const { remainingOpeningQty, remainingOpeningValue } = remaining;
  if (remainingOpeningQty.lt(QTY_TOLERANCE.negated()) || remainingOpeningValue.lt(MONEY_TOLERANCE.negated())) {
    blockSourceKeys(
      sourceItemId,
      "MERGED_ITEM_OPENING_RECONCILIATION_FAILED",
      `Rewind exceeded source opening: remaining ${remainingOpeningQty.toFixed(3)} / ${remainingOpeningValue.toFixed(2)}`
    );
    return { done: true as const, value: undefined };
  }

  const unresolvedWithActivity = unresolvedLocations.filter(
    (locationId) =>
      sourcePreMovements.some((movement) => movement.locationId === locationId) ||
      sourceTargetLocations.includes(locationId)
  );

  return {
    done: false as const,
    sourceAtMergeByLocation,
    tempProposals,
    openingByLocation,
    remainingOpeningQty,
    remainingOpeningValue,
    unresolvedWithActivity,
  };
}
