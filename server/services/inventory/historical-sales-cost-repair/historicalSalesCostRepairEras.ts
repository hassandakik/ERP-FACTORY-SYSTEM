/** Closed zero-stock era proofs and rewind coverage diagnostics for the historical sales-cost repair dry run. */
import Decimal from "decimal.js";

import {
  repairQuantity,
  type HistoricalInventoryState,
  type HistoricalSalesRepairMovement,
  type HistoricalSalesRepairProposal,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import {
  RepairCheck,
  RewindAmplification,
  SaleRow,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import { originalProposalForSale } from "./historicalSalesCostRepairEvidence";
import { MergedRecoveryResult } from "./historicalSalesCostRepairRecovery";
import { proveClosedEras } from "./historicalSalesCostRepairErasClosed";
import { proveObservedEra } from "./historicalSalesCostRepairErasObserved";
import { proveOpeningEra } from "./historicalSalesCostRepairErasOpening";

/** Replaces rewind-failure blocks with forward proofs inside closed zero-stock eras. */
export function proveClosedZeroStockEras({
  companyId,
  checks,
  proposalsBySaleId,
  closedEraProvenSaleIds,
  evidencedOpeningStates,
  checkpointStates,
  forwardReplayResolvedKeys,
  movementsByTargetKey,
}: {
  companyId: number;
  checks: RepairCheck[];
  proposalsBySaleId: Map<number, HistoricalSalesRepairProposal>;
  closedEraProvenSaleIds: Set<number>;
  evidencedOpeningStates: Map<string, HistoricalInventoryState>;
  checkpointStates: Map<string, HistoricalInventoryState>;
  forwardReplayResolvedKeys: Set<string>;
  movementsByTargetKey: Map<string, HistoricalSalesRepairMovement[]>;
}): {
  REWIND_FAILURE_BLOCKS: RegExp;
  blockedSaleCodes: Map<number, RepairCheck[]>;
  eraProvenSales: number;
  eraConflictSales: number;
} {
  // V47: closed zero-stock eras. A priced receipt into exactly empty stock
  // fixes quantity, value and rate from the receipt alone, whatever came
  // before; when stock later returns to exactly zero, every sale in between
  // depends only on movements inside that era. The checkpoint rewind can
  // only reach such an era by guessing the erased cost memory at the zero,
  // so a forward replay inside the closed era replaces rewind-failure blocks
  // for its sales. The era is rejected if stock goes negative inside it or a
  // recorded live rate inside it disagrees; a sale the rewind already priced
  // differently is blocked rather than repriced.
  const REWIND_FAILURE_BLOCKS =
    /^(LEGACY_REWIND_|CHECKPOINT_REWIND_|CANONICAL_SALE_COST_EVIDENCE_MISMATCH$|LEGACY_REWIND_ERROR_AMPLIFICATION_EXCEEDED$|LEGACY_SALE_INVERSE_NOT_UNIQUE$)/;
  const blockedSaleCodes = new Map<number, RepairCheck[]>();
  for (const check of checks) {
    if (check.status !== "block" || !check.salesItemId) continue;
    const list = blockedSaleCodes.get(check.salesItemId) ?? [];
    list.push(check);
    blockedSaleCodes.set(check.salesItemId, list);
  }
  let eraProvenSales = 0;
  let eraConflictSales = 0;
  const context = {
    companyId,
    checks,
    proposalsBySaleId,
    closedEraProvenSaleIds,
    REWIND_FAILURE_BLOCKS,
    blockedSaleCodes,
  };
  for (const [key, movements] of movementsByTargetKey) {
    if (forwardReplayResolvedKeys.has(key)) continue;
    const checkpointState = checkpointStates.get(key);
    if (!checkpointState) continue;
    const quantityBefore = new Array<Decimal>(movements.length);
    let quantityAfter = repairQuantity(checkpointState.quantity);
    for (let index = movements.length - 1; index >= 0; index -= 1) {
      quantityBefore[index] = repairQuantity(quantityAfter.minus(repairQuantity(movements[index].quantityDelta)));
      quantityAfter = quantityBefore[index];
    }
    const opening = evidencedOpeningStates.get(key);
    const openingEra = proveOpeningEra(context, key, movements, quantityBefore, opening);
    eraProvenSales += openingEra.proven;
    eraConflictSales += openingEra.conflicts;
    const { openingEraEnd } = openingEra;

    const closedEras = proveClosedEras(context, movements, quantityBefore, openingEraEnd);
    eraProvenSales += closedEras.proven;
    eraConflictSales += closedEras.conflicts;

    const observedEra = proveObservedEra(context, movements, quantityBefore);
    eraProvenSales += observedEra.proven;
    eraConflictSales += observedEra.conflicts;
  }
  return { REWIND_FAILURE_BLOCKS, blockedSaleCodes, eraProvenSales, eraConflictSales };
}

function warnAboutRewindAmplification(
  rewindAmplification: Map<string, RewindAmplification>,
  checks: RepairCheck[],
  companyId: number
) {
  for (const [key, amplification] of rewindAmplification) {
    if (!amplification.max.gt(1)) continue;
    const [, locationIdText, stockItemIdText] = key.split(":");
    checks.push({
      companyId,
      locationId: Number(locationIdText),
      stockItemId: Number(stockItemIdText),
      code: "REWIND_ERROR_AMPLIFICATION",
      status: "warning",
      expected: "<=1.00",
      actual: amplification.max.toFixed(2),
      detail: `Rewound rate moves up to ${amplification.max.toFixed(
        2
      )} cents per cent of checkpoint-side model error (worst: sales item ${amplification.maxSalesItemId}); ${
        amplification.proposals
      } rewound proposals, ${amplification.over10} above 10x, ${amplification.over100} above 100x`,
    });
  }
}

/** Records the era-gap, amplification and rewind-coverage diagnostics for the company. */
export function reportCheckpointRewindCoverage({
  companyId,
  checks,
  legacySales,
  proposalsBySaleId,
  targetKeys,
  checkpointStates,
  mergedRecovery,
  unavailableKeys,
  checkpointTargetKeys,
  forwardReplayResolvedKeys,
  movementsByTargetKey,
  rewindAmplification,
  REWIND_FAILURE_BLOCKS,
  blockedSaleCodes,
  eraProvenSales,
  eraConflictSales,
}: {
  companyId: number;
  checks: RepairCheck[];
  legacySales: SaleRow[];
  proposalsBySaleId: Map<number, HistoricalSalesRepairProposal>;
  targetKeys: Set<string>;
  checkpointStates: Map<string, HistoricalInventoryState>;
  mergedRecovery: MergedRecoveryResult;
  unavailableKeys: Set<string>;
  checkpointTargetKeys: Set<string>;
  forwardReplayResolvedKeys: Set<string>;
  movementsByTargetKey: Map<string, HistoricalSalesRepairMovement[]>;
  rewindAmplification: Map<string, RewindAmplification>;
  REWIND_FAILURE_BLOCKS: RegExp;
  blockedSaleCodes: Map<number, RepairCheck[]>;
  eraProvenSales: number;
  eraConflictSales: number;
}): void {
  // V52 diagnostic: why each remaining rewind-failure sale is not in an era.
  const eraGap = { noDeterminedStartBefore: 0, eraNeverCloses: 0, other: 0 };
  const classifyEraCoverageGaps = () => {
    for (const [key, movements] of movementsByTargetKey) {
      if (forwardReplayResolvedKeys.has(key)) continue;
      const checkpointState = checkpointStates.get(key);
      if (!checkpointState) continue;
      let quantityAfterGap = repairQuantity(checkpointState.quantity);
      const startIndexes: number[] = [];
      for (let position = movements.length - 1; position >= 0; position -= 1) {
        const before = repairQuantity(quantityAfterGap.minus(repairQuantity(movements[position].quantityDelta)));
        if (repairQuantity(movements[position].quantityDelta).gt(0) && before.isZero()) startIndexes.push(position);
        quantityAfterGap = before;
      }
      movements.forEach((movement, position) => {
        if (!movement.sale) return;
        const blocks = (blockedSaleCodes.get(movement.sale.salesItemId) ?? []).filter(
          (block) => block.status === "block"
        );
        if (blocks.length === 0 || !blocks.every((block) => REWIND_FAILURE_BLOCKS.test(block.code))) return;
        if (!startIndexes.some((startIndex) => startIndex < position)) eraGap.noDeterminedStartBefore += 1;
        else if (!startIndexes.some((startIndex) => startIndex > position)) eraGap.eraNeverCloses += 1;
        else eraGap.other += 1;
      });
    }
  };
  classifyEraCoverageGaps();
  checks.push({
    companyId,
    locationId: null,
    stockItemId: null,
    code: "ERA_COVERAGE_GAP_DIAGNOSTIC",
    status: "warning",
    actual: JSON.stringify(eraGap),
    detail:
      "Remaining rewind-failure sales: no receipt into empty stock before them / no later return to empty stock / other (era rejected by a recorded rate or unpriced start)",
  });
  checks.push({
    companyId,
    locationId: null,
    stockItemId: null,
    code: "CLOSED_ZERO_STOCK_ERAS",
    status: "pass",
    expected: String(eraProvenSales),
    actual: String(eraConflictSales),
    detail:
      "Sales priced by closed zero-stock era forward replay (expected) and sales blocked for disagreeing with the checkpoint rewind (actual)",
  });

  warnAboutRewindAmplification(rewindAmplification, checks, companyId);

  for (const sale of legacySales) {
    if (!sale.location_id) continue;
    if (!proposalsBySaleId.has(Number(sale.sales_item_id))) {
      proposalsBySaleId.set(Number(sale.sales_item_id), originalProposalForSale(companyId, sale));
    }
  }

  const rewindReadyKeys =
    [...checkpointTargetKeys].filter((key) => !unavailableKeys.has(key)).length + mergedRecovery.recoveredKeys.size;
  checks.push({
    companyId,
    locationId: null,
    stockItemId: null,
    code: "CHECKPOINT_REWIND_COVERAGE",
    status: rewindReadyKeys === targetKeys.size ? "pass" : "warning",
    expected: String(targetKeys.size),
    actual: String(rewindReadyKeys),
    detail: "Legacy sale item/location keys with a fully provable checkpoint rewind",
  });
}
