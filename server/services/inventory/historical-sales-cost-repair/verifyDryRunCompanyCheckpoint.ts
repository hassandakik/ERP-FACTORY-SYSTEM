// Extracted from ./historicalSalesCostRepairDryRun.ts to keep that module under the source-size cap.
import {
  createHistoricalInventoryStateFromSnapshot,
  historicalInventoryKey,
  type HistoricalInventoryState,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import { InventoryRow } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import { originalProposalForSale } from "./historicalSalesCostRepairEvidence";
import { recoverHistoricalMergedSales } from "./historicalSalesCostRepairRecovery";
import { proveOpeningForwardReplay } from "./historicalSalesCostRepairForwardReplay";
import { proveForwardCostMemoryResets, resolveRewindBranchesAndReanchor } from "./historicalSalesCostRepairReanchor";
import { rewindCheckpointToLegacySales } from "./historicalSalesCostRepairRewind";
import { proveClosedZeroStockEras, reportCheckpointRewindCoverage } from "./historicalSalesCostRepairEras";
import { collectDryRunCompanyEvidence } from "./collectDryRunCompanyEvidence";
import { prepareCheckpointRewind, reconcileCheckpointToLive } from "./dryRunCheckpointReconciliation";
import type { ValuationCheckpoint } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypesTypes";

function checkpointStatesByKey(checkpoint: ValuationCheckpoint, companyId: number) {
  const checkpointByKey = new Map<string, InventoryRow>();
  const checkpointStates = new Map<string, HistoricalInventoryState>();
  for (const row of checkpoint.rows) {
    const key = historicalInventoryKey(companyId, Number(row.location_id), Number(row.stock_item_id));
    checkpointByKey.set(key, row);
    checkpointStates.set(
      key,
      createHistoricalInventoryStateFromSnapshot(row.quantity, row.average_rate, row.total_value)
    );
  }
  return checkpointStates;
}

export function verifyDryRunCompanyCheckpoint(
  {
    canonicalForReplay,
    checkpoint,
    checks,
    closedEraProvenSaleIds,
    evidencedOpeningStates,
    historicalMerges,
    inventoryResult,
    legacyMovements,
    legacySales,
    legacyTransferFallbackMovements,
    normalizedCanonicalPosReplay,
    proposalsBySaleId,
    stockItems,
    targetKeys,
    traceRewind,
  }: Pick<
    Awaited<ReturnType<typeof collectDryRunCompanyEvidence>>,
    | "canonicalForReplay"
    | "checkpoint"
    | "checks"
    | "closedEraProvenSaleIds"
    | "evidencedOpeningStates"
    | "historicalMerges"
    | "inventoryResult"
    | "legacyMovements"
    | "legacySales"
    | "legacyTransferFallbackMovements"
    | "normalizedCanonicalPosReplay"
    | "proposalsBySaleId"
    | "stockItems"
    | "targetKeys"
    | "traceRewind"
  >,
  companyId: number
) {
  if (!checkpoint || checkpoint.rows.length === 0) {
    checks.push({
      companyId,
      locationId: null,
      stockItemId: null,
      code: "VALUATION_CHECKPOINT_MISSING",
      status: "block",
      detail: "Phase 3 inventory valuation checkpoint is missing for this company",
    });
    for (const sale of legacySales) {
      if (sale.location_id) proposalsBySaleId.set(Number(sale.sales_item_id), originalProposalForSale(companyId, sale));
    }
  } else {
    checks.push({
      companyId,
      locationId: null,
      stockItemId: null,
      code: "VALUATION_CHECKPOINT_PRESENT",
      status: "pass",
      expected: String(checkpoint.movementCutoffId),
      actual: String(checkpoint.movementCutoffId),
      detail: checkpoint.createdAt.toISOString(),
    });

    const checkpointStates = checkpointStatesByKey(checkpoint, companyId);

    const mergedRecovery = recoverHistoricalMergedSales({
      companyId,
      targetKeys,
      checkpoint,
      checkpointStates,
      historicalMerges,
      canonical: canonicalForReplay,
      legacyMovements,
    });
    checks.push(...mergedRecovery.checks);
    for (const proposal of mergedRecovery.proposals) {
      proposalsBySaleId.set(proposal.salesItemId, proposal);
    }

    const identifyUnavailableTargets = () => {
      const mergedSourceIds = new Set(historicalMerges.map((merge) => Number(merge.source_item_id)));
      const unavailableKeys = new Set<string>();
      for (const key of targetKeys) {
        if (checkpointStates.has(key) || mergedRecovery.recoveredKeys.has(key)) continue;
        const [, locationIdText, stockItemIdText] = key.split(":");
        const locationId = Number(locationIdText);
        const stockItemId = Number(stockItemIdText);
        unavailableKeys.add(key);
        const alreadyBlocked = checks.some(
          (check) =>
            check.status === "block" &&
            check.companyId === companyId &&
            check.stockItemId === stockItemId &&
            (check.locationId === null || check.locationId === locationId)
        );
        if (!alreadyBlocked) {
          checks.push({
            companyId,
            locationId,
            stockItemId,
            code: mergedSourceIds.has(stockItemId) ? "MERGED_ITEM_RECOVERY_FAILED" : "VALUATION_CHECKPOINT_KEY_MISSING",
            status: "block",
            detail: mergedSourceIds.has(stockItemId)
              ? "Historical merged item could not be reconstructed uniquely"
              : "Legacy sale item/location has no row in the immutable Phase 3 valuation checkpoint",
          });
        }
      }
      return unavailableKeys;
    };
    const unavailableKeys = identifyUnavailableTargets();
    const checkpointTargetKeys = new Set(
      [...targetKeys].filter((key) => checkpointStates.has(key) && !unavailableKeys.has(key))
    );

    reconcileCheckpointToLive({
      companyId,
      checks,
      checkpoint,
      checkpointStates,
      checkpointTargetKeys,
      unavailableKeys,
      canonicalForReplay,
      legacyMovements,
      inventoryResult,
    });

    const {
      rewindStates,
      movementsInCheckpoint,
      normalizedMovementsAscending,
      priorCostMemoryRateHints,
      fallbackMovementsInCheckpoint,
      legacyTransferFallbackItemIds,
      targetLegacySaleMovementsByKey,
      forwardReplayResolvedKeys,
      fallbackProvenItemIds,
      movementsAscending,
      stockItemById,
      targetKeysByItem,
    } = prepareCheckpointRewind({
      checkpoint,
      checkpointStates,
      checkpointTargetKeys,
      unavailableKeys,
      canonicalForReplay,
      normalizedCanonicalPosReplay,
      legacyMovements,
      legacyTransferFallbackMovements,
      stockItems,
    });

    proveOpeningForwardReplay({
      companyId,
      checkpoint,
      checks,
      proposalsBySaleId,
      evidencedOpeningStates,
      checkpointStates,
      checkpointTargetKeys,
      normalizedMovementsAscending,
      fallbackMovementsInCheckpoint,
      legacyTransferFallbackItemIds,
      forwardReplayResolvedKeys,
      fallbackProvenItemIds,
      movementsAscending,
      stockItemById,
      targetKeysByItem,
    });

    const { forwardResetProvenSaleIds, movementsByTargetKey } = proveForwardCostMemoryResets({
      companyId,
      checks,
      proposalsBySaleId,
      checkpointStates,
      unavailableKeys,
      checkpointTargetKeys,
      forwardReplayResolvedKeys,
      movementsAscending,
    });

    const {
      reanchorRequests,
      rewindAlternates,
      finishedAlternates,
      primaryHistoryByKey,
      branchOverflowKeys,
      legacyInverseAmbiguity,
      REWIND_AMPLIFICATION_LIMIT,
      REANCHOR_MAX_CANDIDATES,
      rewindAmplification,
    } = rewindCheckpointToLegacySales({
      companyId,
      traceRewind,
      checks,
      proposalsBySaleId,
      unavailableKeys,
      checkpointTargetKeys,
      rewindStates,
      movementsInCheckpoint,
      priorCostMemoryRateHints,
      targetLegacySaleMovementsByKey,
      forwardReplayResolvedKeys,
      movementsAscending,
      forwardResetProvenSaleIds,
    });

    resolveRewindBranchesAndReanchor({
      companyId,
      checks,
      proposalsBySaleId,
      movementsInCheckpoint,
      priorCostMemoryRateHints,
      forwardResetProvenSaleIds,
      reanchorRequests,
      rewindAlternates,
      finishedAlternates,
      primaryHistoryByKey,
      branchOverflowKeys,
      legacyInverseAmbiguity,
      REWIND_AMPLIFICATION_LIMIT,
      REANCHOR_MAX_CANDIDATES,
    });

    const { REWIND_FAILURE_BLOCKS, blockedSaleCodes, eraProvenSales, eraConflictSales } = proveClosedZeroStockEras({
      companyId,
      checks,
      proposalsBySaleId,
      closedEraProvenSaleIds,
      evidencedOpeningStates,
      checkpointStates,
      forwardReplayResolvedKeys,
      movementsByTargetKey,
    });
    reportCheckpointRewindCoverage({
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
    });
  }
  return {};
}
