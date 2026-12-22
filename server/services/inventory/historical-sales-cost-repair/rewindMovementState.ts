import {
  buildBranchKey,
  compareSignatures,
  updatePromotedHistory,
  selectSurvivors,
  reverseAlternate,
  updatePrimaryHistory,
  classifyBranches,
  recordAmbiguity,
  usesLegacySale,
  skipsCheckpoint,
} from "./rewindBranches";

// Extracted from ./historicalSalesCostRepairRewind.ts: a stage of historicalSalesCostRepairRewind.
import Decimal from "decimal.js";
import { repairRate } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import { historicalIssueInverseCandidates } from "./historicalSalesCostRepairEngineReplay";
import { reverseHistoricalSalesRepairMovement } from "./historicalSalesCostRepairEngineReverse";
import {
  legacyInverseNotUniqueBlock,
  traceState,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import { movementKey } from "./historicalSalesCostRepairEvidence";
import { historicalInventoryStatesEqual } from "./historicalSalesCostRepairRecovery";
import type { HistoricalSalesRepairMovement } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import type { historicalSalesCostRepairRewindStep } from "./historicalSalesCostRepairRewindStep";
import type { RewindCheckpointArgs } from "./historicalSalesCostRepairRewindTypes";
import { defined } from "@shared/defined";

export function rewindMovementState({
  movement,
  checkpointTargetKeys,
  unavailableKeys,
  forwardReplayResolvedKeys,
  hrw1,
  rewindStates,
  priorCostMemoryRateHints,
  forwardResetProvenSaleIds,
  checks,
  companyId,
  proposalsBySaleId,
  traceRewind,
}: {
  movement: HistoricalSalesRepairMovement;
  checkpointTargetKeys: RewindCheckpointArgs["checkpointTargetKeys"];
  unavailableKeys: RewindCheckpointArgs["unavailableKeys"];
  forwardReplayResolvedKeys: RewindCheckpointArgs["forwardReplayResolvedKeys"];
  hrw1: ReturnType<typeof historicalSalesCostRepairRewindStep>;
  rewindStates: RewindCheckpointArgs["rewindStates"];
  priorCostMemoryRateHints: RewindCheckpointArgs["priorCostMemoryRateHints"];
  forwardResetProvenSaleIds: RewindCheckpointArgs["forwardResetProvenSaleIds"];
  checks: RewindCheckpointArgs["checks"];
  companyId: RewindCheckpointArgs["companyId"];
  proposalsBySaleId: RewindCheckpointArgs["proposalsBySaleId"];
  traceRewind: RewindCheckpointArgs["traceRewind"];
}) {
  const {
    rewindBoundaryReached,
    legacyInverseAmbiguity,
    rewindAlternates,
    branchOverflowKeys,
    primaryHistoryByKey,
    finishedAlternates,
    branchSignature,
    REWIND_BRANCH_LIMIT,
  } = hrw1;
  const key = movementKey(movement);
  if (skipsCheckpoint(checkpointTargetKeys, key, unavailableKeys, forwardReplayResolvedKeys, rewindBoundaryReached)) {
    return { done: true as const, value: undefined };
  }
  const stateAfter = rewindStates.get(key);
  if (!stateAfter) return { done: true as const, value: undefined };
  let reversed = reverseHistoricalSalesRepairMovement(stateAfter, movement, {
    priorCostMemoryRate: priorCostMemoryRateHints.get(movement.movementId) ?? null,
  });
  // V49 measurement: a legacy sale whose own inverse has several exact
  // pre-issue rates is priced on the primary choice (rate unchanged across
  // the issue); count them so the residual uncertainty is reported.
  const updateChecks = () => {
    if (movement.sale && reversed.reversible && usesLegacySale(movement)) {
      const primaryBefore = reversed.stateBefore;
      const alternatives = historicalIssueInverseCandidates(stateAfter, movement).filter(
        (candidate) => !historicalInventoryStatesEqual(candidate, primaryBefore)
      );
      if (alternatives.length > 0) {
        const spread = Decimal.max(
          ...alternatives.map((candidate) =>
            repairRate(candidate.averageRate).minus(repairRate(primaryBefore.averageRate)).abs()
          )
        );
        recordAmbiguity(legacyInverseAmbiguity, key, spread);
        // V50 strict proof: the sale's own cost is not uniquely determined.
        if (!forwardResetProvenSaleIds.has(movement.sale.salesItemId)) {
          checks.push(legacyInverseNotUniqueBlock(companyId, movement, primaryBefore, alternatives, "checkpoint rewind"));
        }
      }
    }
  };
  updateChecks();

  // V45: advance and branch the alternates, then let recorded evidence
  // prune them or replace a contradicted primary.
  const { branchable, currentAlternates, hasBranches } = classifyBranches(
    movement,
    rewindAlternates,
    key,
    branchOverflowKeys
  );
  if (hasBranches) {
    const { primaryHistory, withSale, next, finished } = updatePrimaryHistory(
      primaryHistoryByKey,
      key,
      movement,
      forwardResetProvenSaleIds,
      finishedAlternates
    );
    if (branchable) {
      const updateNext = () => {
        for (const candidate of historicalIssueInverseCandidates(stateAfter, movement)) {
          if (reversed.reversible && historicalInventoryStatesEqual(candidate, reversed.stateBefore)) continue;
          next.push({ state: candidate, history: withSale(primaryHistory, candidate) });
        }
      };
      updateNext();
    }
    for (const alternate of currentAlternates) {
      const befores = reverseAlternate(alternate, movement, priorCostMemoryRateHints, finished, branchable);
      for (const before of befores) next.push({ state: before, history: withSale(alternate.history, before) });
    }

    const { surviving, promotedBy } = selectSurvivors(next, movement, reversed);
    if (promotedBy) {
      const promoted = defined(surviving.shift(), "surviving alternate");
      reversed = { reversible: true, stateBefore: promoted.state };
      const promotedHistory = new Map(promoted.history);
      updatePromotedHistory(movement, promotedHistory, proposalsBySaleId);
      primaryHistoryByKey.set(key, promotedHistory);
      checks.push({
        companyId,
        locationId: movement.locationId,
        stockItemId: movement.stockItemId,
        code: "REWIND_BRANCH_PROMOTED",
        status: "pass",
        actual: traceState(promoted.state),
        detail: `At ${movement.movementId} the ${promotedBy} contradicts the primary rewind; an alternate exact inverse that agrees replaces it`,
      });
    }
    const primaryNow = primaryHistoryByKey.get(key) ?? primaryHistory;
    const deduped = compareSignatures(reversed, branchSignature, withSale, primaryNow, surviving);
    const updateBranchOverflowKeys = () => {
      if (deduped.length > REWIND_BRANCH_LIMIT) {
        branchOverflowKeys.add(key);
        rewindAlternates.set(key, []);
      } else {
        rewindAlternates.set(key, deduped);
      }
    };
    updateBranchOverflowKeys();
    finishedAlternates.set(key, finished);
  }
  const alternateCount = rewindAlternates.get(key)?.length ?? 0;
  traceRewind(key, buildBranchKey(movement, stateAfter, reversed, alternateCount));

  return { done: false as const, key, stateAfter, reversed };
}
