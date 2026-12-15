// Extracted from ./historicalSalesCostRepairEras.ts
import type Decimal from "decimal.js";

import {
  applyHistoricalSalesRepairMovement,
  repairQuantity,
  repairRate,
  type HistoricalInventoryState,
  type HistoricalSalesRepairMovement,
  type HistoricalSalesRepairProposal,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import {
  historicalSaleProposalFromState,
  isRecordedLiveRateObservation,
} from "./historicalSalesCostRepairEngineReplay";
import type { EraProofContext, EraProofCounts } from "./historicalSalesCostRepairErasTypes";
import { defined } from "@shared/defined";

// V53: the opening era. An evidenced location opening (see
// evidencedOpeningStates) is a determined start just like a receipt into
// empty stock: forward from it until stock first reaches zero or goes
// short (closed), or, if it never does before the canonical journal,
// until it reproduces the first two recorded live rates (observed).
function acceptEra(
  {
    companyId,
    checks,
    proposalsBySaleId,
    closedEraProvenSaleIds,
    REWIND_FAILURE_BLOCKS,
    blockedSaleCodes,
  }: EraProofContext,
  key: string,
  eraProposals: HistoricalSalesRepairProposal[],
  label: string,
  code: string
): EraProofCounts {
  let proven = 0;
  let conflicts = 0;
  for (const proposal of eraProposals) {
    const blocks = (blockedSaleCodes.get(proposal.salesItemId) ?? []).filter((block) => block.status === "block");
    const existing = proposalsBySaleId.get(proposal.salesItemId);
    if (blocks.length === 0) {
      if (existing && existing.proposedCostPrice !== proposal.proposedCostPrice) {
        conflicts += 1;
        checks.push({
          companyId,
          locationId: proposal.locationId,
          stockItemId: proposal.stockItemId,
          salesItemId: proposal.salesItemId,
          code: "OPENING_ERA_FORWARD_DISAGREES",
          status: "block",
          expected: proposal.proposedCostPrice,
          actual: existing.proposedCostPrice,
          detail: `Sales item ${proposal.salesItemId}: ${label} gives a different cost than the checkpoint rewind`,
        });
      }
      continue;
    }
    if (!blocks.every((block) => REWIND_FAILURE_BLOCKS.test(block.code))) continue;
    for (const block of blocks) {
      block.status = "warning";
      block.detail = `${block.detail ?? ""} (superseded: ${label})`;
    }
    proposalsBySaleId.set(proposal.salesItemId, proposal);
    closedEraProvenSaleIds.add(proposal.salesItemId);
    proven += 1;
  }
  if (proven > 0 || conflicts > 0) {
    const [, locationIdText, stockItemIdText] = key.split(":");
    checks.push({
      companyId,
      locationId: Number(locationIdText),
      stockItemId: Number(stockItemIdText),
      code,
      status: "pass",
      expected: String(eraProposals.length),
      actual: String(proven),
      detail: `${label}; ${proven} blocked sale(s) priced by forward replay, ${conflicts} conflict(s) with the checkpoint rewind`,
    });
  }
  return { proven, conflicts };
}

/** Forward proof of the era that starts at an evidenced location opening. */
export function proveOpeningEra(
  context: EraProofContext,
  key: string,
  movements: HistoricalSalesRepairMovement[],
  quantityBefore: Decimal[],
  opening: HistoricalInventoryState | undefined
): EraProofCounts & { openingEraEnd: number } {
  const { companyId, checks } = context;
  let proven = 0;
  let conflicts = 0;
  let openingEraEnd = -1;
  if (opening && movements.length > 0 && quantityBefore[0].eq(repairQuantity(opening.quantity))) {
    let state = opening;
    const eraProposals: HistoricalSalesRepairProposal[] = [];
    let matched = 0;
    let rejected = false;
    let closedAt = -1;
    let sawObservation = false;
    for (let cursor = 0; cursor < movements.length; cursor += 1) {
      const movement = movements[cursor];
      if (isRecordedLiveRateObservation(movement)) {
        sawObservation = true;
        if (!repairRate(defined(movement.unitCost, "recorded unit cost")).eq(repairRate(state.averageRate))) {
          rejected = true;
          break;
        }
        matched += 1;
        if (matched >= 2) break;
      } else if (movement.sale && !sawObservation) {
        eraProposals.push(historicalSaleProposalFromState(movement, state));
      }
      state = applyHistoricalSalesRepairMovement(state, movement);
      if (!sawObservation && state.quantity.lte(0)) {
        closedAt = cursor;
        break;
      }
    }
    if (!rejected && closedAt >= 0) {
      // V54: an opening era validated only by stock running out is not
      // evidence. Run #60 compared it with checkpoint-proven sales: 765
      // disagreed and 78 agreed, so the assumption that each location
      // opened at the pinned item rate does not hold. Recorded as a
      // diagnostic only; later eras still start after its close.
      const [, locationIdText, stockItemIdText] = key.split(":");
      checks.push({
        companyId,
        locationId: Number(locationIdText),
        stockItemId: Number(stockItemIdText),
        code: "OPENING_ERA_UNVALIDATED",
        status: "warning",
        expected: String(eraProposals.length),
        detail: `Opening era closed at ${movements[closedAt].movementId} without a recorded live rate; not used as evidence`,
      });
      openingEraEnd = closedAt;
    } else if (!rejected && matched >= 2) {
      const accepted = acceptEra(
        context,
        key,
        eraProposals,
        `opening era ${key} validated by two recorded live rates`,
        "OPENING_ERA_OBSERVED_PROVEN"
      );
      proven += accepted.proven;
      conflicts += accepted.conflicts;
    }
  }
  return { openingEraEnd, proven, conflicts };
}
