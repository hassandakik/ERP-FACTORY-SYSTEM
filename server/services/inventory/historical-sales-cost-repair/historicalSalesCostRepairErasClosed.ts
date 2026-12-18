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

/** Forward proofs of the closed zero-stock eras after the opening era. */
export function proveClosedEras(
  {
    companyId,
    checks,
    proposalsBySaleId,
    closedEraProvenSaleIds,
    REWIND_FAILURE_BLOCKS,
    blockedSaleCodes,
  }: EraProofContext,
  movements: HistoricalSalesRepairMovement[],
  quantityBefore: Decimal[],
  openingEraEnd: number
): EraProofCounts {
  let eraProvenSales = 0;
  let eraConflictSales = 0;
  let index = openingEraEnd + 1;
  while (index < movements.length) {
    const anchor = movements[index];
    const delta = repairQuantity(anchor.quantityDelta);
    const priced = getPriced(anchor);
    if (pricedDelta(delta, priced, quantityBefore, index, anchor)) {
      index += 1;
      continue;
    }
    const traceClosedEra = () => {
      let state = applyHistoricalSalesRepairMovement(createHistoricalInventoryStateFromSnapshot("0", "0", "0"), anchor);
      const eraProposals: HistoricalSalesRepairProposal[] = [];
      let closedAt = -1;
      let rejected = false;
      for (let cursor = index + 1; cursor < movements.length; cursor += 1) {
        const movement = movements[cursor];
        if (
          isRecordedLiveRateObservation(movement) &&
          !repairRate(defined(movement.unitCost, "recorded unit cost")).eq(repairRate(state.averageRate))
        ) {
          rejected = true;
          break;
        }
        if (movement.sale) eraProposals.push(historicalSaleProposalFromState(movement, state));
        state = applyHistoricalSalesRepairMovement(state, movement);
        // V52: the era closes when stock reaches zero or goes short; every
        // sale up to that point was priced from a determined state.
        if (state.quantity.lte(0)) {
          closedAt = cursor;
          break;
        }
      }
      return { closedAt, rejected, eraProposals };
    };
    const { closedAt, rejected, eraProposals } = traceClosedEra();
    if (rejected || closedAt < 0) {
      index += 1;
      continue;
    }
    const applyEraProposals = () => {
      let proven = 0;
      let conflicts = 0;
      for (const proposal of eraProposals) {
        const blocks = blockedSaleCodes.get(proposal.salesItemId) ?? [];
        const existing = proposalsBySaleId.get(proposal.salesItemId);
        if (blocks.length === 0) {
          if (existing && existing.proposedCostPrice !== proposal.proposedCostPrice) {
            conflicts += 1;
            checks.push({
              companyId,
              locationId: proposal.locationId,
              stockItemId: proposal.stockItemId,
              salesItemId: proposal.salesItemId,
              code: "CLOSED_ERA_FORWARD_DISAGREES",
              status: "block",
              expected: proposal.proposedCostPrice,
              actual: existing.proposedCostPrice,
              detail: `Sales item ${proposal.salesItemId}: closed zero-stock era from ${anchor.movementId} gives a different cost than the checkpoint rewind`,
            });
          }
          continue;
        }
        if (!blocks.every((block) => REWIND_FAILURE_BLOCKS.test(block.code))) continue;
        for (const block of blocks) {
          block.status = "warning";
          block.detail = `${block.detail ?? ""} (superseded: closed zero-stock era ${anchor.movementId}..${movements[closedAt].movementId})`;
        }
        proposalsBySaleId.set(proposal.salesItemId, proposal);
        closedEraProvenSaleIds.add(proposal.salesItemId);
        proven += 1;
      }
      return { proven, conflicts };
    };
    const { proven, conflicts } = applyEraProposals();
    eraProvenSales += proven;
    eraConflictSales += conflicts;
    if (proven > 0 || conflicts > 0) {
      checks.push({
        companyId,
        locationId: anchor.locationId,
        stockItemId: anchor.stockItemId,
        code: "CLOSED_ZERO_STOCK_ERA_PROVEN",
        status: "pass",
        expected: String(eraProposals.length),
        actual: String(proven),
        detail: `Era ${anchor.movementId}..${movements[closedAt].movementId} opens with a priced receipt into empty stock and closes at zero stock; ${proven} blocked sale(s) priced by forward replay, ${conflicts} conflict(s) with the checkpoint rewind`,
      });
    }
    index = closedAt + 1;
  }
  return { proven: eraProvenSales, conflicts: eraConflictSales };
}

function getPriced(anchor: HistoricalSalesRepairMovement) {
  return (
    (anchor.exactValue !== null && anchor.exactValue !== undefined) ||
    (anchor.unitCost !== null && anchor.unitCost !== undefined && !posJournalCostIsNotInventoryRate(anchor))
  );
}

function pricedDelta(
  delta: Decimal,
  priced: boolean,
  quantityBefore: Decimal[],
  index: number,
  anchor: HistoricalSalesRepairMovement
) {
  return !delta.gt(0) || !priced || !quantityBefore[index].isZero() || isExactValuationReset(anchor);
}
