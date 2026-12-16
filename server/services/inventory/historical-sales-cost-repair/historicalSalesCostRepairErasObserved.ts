// Extracted from ./historicalSalesCostRepairEras.ts
import type Decimal from "decimal.js";

import {
  applyHistoricalSalesRepairMovement,
  createHistoricalInventoryStateFromSnapshot,
  repairQuantity,
  posJournalCostIsNotInventoryRate,
  isExactValuationReset,
  repairRate,
  type HistoricalSalesRepairMovement,
  type HistoricalSalesRepairProposal,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import {
  historicalSaleProposalFromState,
  isRecordedLiveRateObservation,
} from "./historicalSalesCostRepairEngineReplay";
import type { EraProofContext, EraProofCounts } from "./historicalSalesCostRepairErasTypes";
import { defined } from "@shared/defined";

/** Forward proof of the open era before the canonical journal, validated by recorded live rates. */
export function proveObservedEra(
  {
    companyId,
    checks,
    proposalsBySaleId,
    closedEraProvenSaleIds,
    REWIND_FAILURE_BLOCKS,
    blockedSaleCodes,
  }: EraProofContext,
  movements: HistoricalSalesRepairMovement[],
  quantityBefore: Decimal[]
): EraProofCounts {
  let eraProvenSales = 0;
  let eraConflictSales = 0;
  // V51: the open era before the canonical journal. From the last priced
  // receipt into exactly empty stock before the first recorded live rate,
  // a forward replay is exact if the movement model is; it is accepted
  // only when it reproduces the first two recorded live rates exactly
  // (observation-validated era), and then prices the legacy sales before
  // the first observation, replacing their rewind-failure blocks.
  const observationIndexes = movements
    .map((movement, position) => (isRecordedLiveRateObservation(movement) ? position : -1))
    .filter((position) => position >= 0);
  if (observationIndexes.length >= 2) {
    const firstObservation = observationIndexes[0];
    let start = -1;
    for (let position = firstObservation - 1; position >= 0; position -= 1) {
      const candidate = movements[position];
      const candidatePriced = priceCandidate(candidate);
      if (getRepairQuantity(candidate, candidatePriced, quantityBefore, position)) {
        start = position;
        break;
      }
    }
    if (start >= 0) {
      let state = applyHistoricalSalesRepairMovement(
        createHistoricalInventoryStateFromSnapshot("0", "0", "0"),
        movements[start]
      );
      const openProposals: HistoricalSalesRepairProposal[] = [];
      let matched = 0;
      let failed = false;
      for (let cursor = start + 1; cursor < movements.length && matched < 2; cursor += 1) {
        const movement = movements[cursor];
        if (isRecordedLiveRateObservation(movement)) {
          if (!repairRate(defined(movement.unitCost, "recorded unit cost")).eq(repairRate(state.averageRate))) {
            failed = true;
            break;
          }
          matched += 1;
        } else if (movement.sale && cursor < firstObservation) {
          openProposals.push(historicalSaleProposalFromState(movement, state));
        }
        state = applyHistoricalSalesRepairMovement(state, movement);
        if (state.quantity.lt(0)) {
          failed = true;
          break;
        }
      }
      if (hasFailedMatch(failed, matched, openProposals)) {
        let proven = 0;
        let conflicts = 0;
        for (const proposal of openProposals) {
          const getBlocks = () =>
            (blockedSaleCodes.get(proposal.salesItemId) ?? []).filter((block) => block.status === "block");
          const blocks = getBlocks();
          const existing = proposalsBySaleId.get(proposal.salesItemId);
          if (blocks.length === 0) {
            if (existing && existing.proposedCostPrice !== proposal.proposedCostPrice) {
              conflicts += 1;
              checks.push({
                companyId,
                locationId: proposal.locationId,
                stockItemId: proposal.stockItemId,
                salesItemId: proposal.salesItemId,
                code: "OBSERVED_ERA_FORWARD_DISAGREES",
                status: "block",
                expected: proposal.proposedCostPrice,
                actual: existing.proposedCostPrice,
                detail: `Sales item ${proposal.salesItemId}: the observation-validated era from ${movements[start].movementId} gives a different cost than the checkpoint rewind`,
              });
            }
            continue;
          }
          if (!blocks.every((block) => REWIND_FAILURE_BLOCKS.test(block.code))) continue;
          const collectBlockers = () => {
            for (const block of blocks) {
              block.status = "warning";
              block.detail = `${block.detail ?? ""} (superseded: observation-validated era ${movements[start].movementId}..${movements[firstObservation].movementId})`;
            }
            proposalsBySaleId.set(proposal.salesItemId, proposal);
          };
          collectBlockers();
          closedEraProvenSaleIds.add(proposal.salesItemId);
          proven += 1;
        }
        eraProvenSales += proven;
        eraConflictSales += conflicts;
        if (proven > 0 || conflicts > 0) {
          checks.push({
            companyId,
            locationId: movements[start].locationId,
            stockItemId: movements[start].stockItemId,
            code: "OBSERVED_ERA_FORWARD_PROVEN",
            status: "pass",
            expected: String(openProposals.length),
            actual: String(proven),
            detail: `Era from ${movements[start].movementId} (priced receipt into empty stock) replays exactly to the recorded live rates at ${movements[observationIndexes[0]].movementId} and ${movements[observationIndexes[1]].movementId}; ${proven} blocked sale(s) priced, ${conflicts} conflict(s)`,
          });
        }
      }
    }
  }
  return { proven: eraProvenSales, conflicts: eraConflictSales };
}

function priceCandidate(candidate: HistoricalSalesRepairMovement) {
  return (
    (candidate.exactValue !== null && candidate.exactValue !== undefined) ||
    (candidate.unitCost !== null && candidate.unitCost !== undefined && !posJournalCostIsNotInventoryRate(candidate))
  );
}

function getRepairQuantity(
  candidate: HistoricalSalesRepairMovement,
  candidatePriced: boolean,
  quantityBefore: Decimal[],
  position: number
) {
  return (
    repairQuantity(candidate.quantityDelta).gt(0) &&
    candidatePriced &&
    quantityBefore[position].isZero() &&
    !isExactValuationReset(candidate)
  );
}

function hasFailedMatch(failed: boolean, matched: number, openProposals: HistoricalSalesRepairProposal[]) {
  return !failed && matched === 2 && openProposals.length > 0;
}
