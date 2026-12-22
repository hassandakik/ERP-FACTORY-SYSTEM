// Extracted from ./verifyDryRunCompanyCheckpoint.ts — checkpoint-to-live reconciliation and rewind inputs.
import {
  applyHistoricalSalesRepairMovement,
  createHistoricalInventoryStateFromSnapshot,
  historicalInventoryKey,
  type HistoricalInventoryState,
  type HistoricalSalesRepairMovement,
  repairMoney,
  repairQuantity,
} from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairEngine";
import { MONEY_TOLERANCE, QTY_TOLERANCE, type ValuationCheckpoint } from "../historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import {
  buildPriorCanonicalCostMemoryRateHints,
  canonicalMovementNumericId,
  compareMovementMutationAscending,
  compareMovementMutationDescending,
  movementKey,
  movementMutationTime,
} from "./historicalSalesCostRepairEvidence";
import type { collectDryRunCompanyEvidence } from "./collectDryRunCompanyEvidence";

type DryRunCompanyEvidence = Awaited<ReturnType<typeof collectDryRunCompanyEvidence>>;

/** Warns where the checkpoint plus every post-checkpoint movement does not reproduce today's live inventory. */
export function reconcileCheckpointToLive({
  companyId,
  checks,
  checkpoint,
  checkpointStates,
  checkpointTargetKeys,
  unavailableKeys,
  canonicalForReplay,
  legacyMovements,
  inventoryResult,
}: {
  companyId: number;
  checks: DryRunCompanyEvidence["checks"];
  checkpoint: ValuationCheckpoint;
  checkpointStates: Map<string, HistoricalInventoryState>;
  checkpointTargetKeys: Set<string>;
  unavailableKeys: Set<string>;
  canonicalForReplay: DryRunCompanyEvidence["canonicalForReplay"];
  legacyMovements: DryRunCompanyEvidence["legacyMovements"];
  inventoryResult: DryRunCompanyEvidence["inventoryResult"];
}): void {
  // Prove the immutable checkpoint still reaches today's active-location
  // inventory using every durable movement after the checkpoint. Canonical
  // rows use the exact checkpoint movement-id boundary; noncanonical durable
  // rows use the checkpoint timestamp.
  const liveReplayStates = new Map<string, HistoricalInventoryState>();
  for (const [key, state] of checkpointStates) {
    if (checkpointTargetKeys.has(key)) {
      liveReplayStates.set(
        key,
        createHistoricalInventoryStateFromSnapshot(state.quantity, state.averageRate, state.totalValue)
      );
    }
  }

  const postCheckpointMovements = [
    ...canonicalForReplay.filter((movement) => {
      const id = canonicalMovementNumericId(movement);
      return id !== null && id > checkpoint.movementCutoffId;
    }),
    ...legacyMovements.filter((movement) => movementMutationTime(movement) > checkpoint.createdAt.getTime()),
  ].sort(compareMovementMutationAscending);
  for (const movement of postCheckpointMovements) {
    const key = movementKey(movement);
    const matchesCheckpointTargetKeysHas = () => !checkpointTargetKeys.has(key) || unavailableKeys.has(key);
    if (matchesCheckpointTargetKeysHas()) continue;
    const resolveCurrent = () => liveReplayStates.get(key) ?? createHistoricalInventoryStateFromSnapshot("0", movement.unitCost ?? "0", "0");
    const current =
      resolveCurrent();
    liveReplayStates.set(key, applyHistoricalSalesRepairMovement(current, movement));
  }
  const liveByKey = new Map(
    inventoryResult.rows.map((row) => [
      historicalInventoryKey(companyId, Number(row.location_id), Number(row.stock_item_id)),
      row,
    ])
  );
  for (const key of checkpointTargetKeys) {
    if (unavailableKeys.has(key)) continue;
    const actual = liveReplayStates.get(key) ?? createHistoricalInventoryStateFromSnapshot("0", "0", "0");
    const live = liveByKey.get(key);
    const expectedQty = repairQuantity(live?.quantity ?? "0");
    const expectedValue = repairMoney(live?.total_value ?? "0");
    if (
      actual.quantity.minus(expectedQty).abs().gt(QTY_TOLERANCE) ||
      actual.totalValue.minus(expectedValue).abs().gt(MONEY_TOLERANCE)
    ) {
      const [, locationIdText, stockItemIdText] = key.split(":");
      checks.push({
        companyId,
        locationId: Number(locationIdText),
        stockItemId: Number(stockItemIdText),
        code: "CHECKPOINT_TO_LIVE_RECONCILIATION_MISMATCH",
        status: "warning",
        expected: `${expectedQty.toFixed(3)}|${expectedValue.toFixed(2)}`,
        actual: `${actual.quantity.toFixed(3)}|${actual.totalValue.toFixed(2)}`,
        detail:
          "Post-checkpoint journal does not reproduce today's live inventory exactly. The immutable checkpoint remains valid for pre-checkpoint sales-cost reconstruction; apply still fingerprints inventory so this warning cannot mutate current stock.",
      });
    }
  }
}

/** Builds the rewind states and the movement sets the forward replay and checkpoint rewind read. */
export function prepareCheckpointRewind({
  checkpoint,
  checkpointStates,
  checkpointTargetKeys,
  unavailableKeys,
  canonicalForReplay,
  normalizedCanonicalPosReplay,
  legacyMovements,
  legacyTransferFallbackMovements,
  stockItems,
}: {
  checkpoint: ValuationCheckpoint;
  checkpointStates: Map<string, HistoricalInventoryState>;
  checkpointTargetKeys: Set<string>;
  unavailableKeys: Set<string>;
  canonicalForReplay: DryRunCompanyEvidence["canonicalForReplay"];
  normalizedCanonicalPosReplay: DryRunCompanyEvidence["normalizedCanonicalPosReplay"];
  legacyMovements: DryRunCompanyEvidence["legacyMovements"];
  legacyTransferFallbackMovements: DryRunCompanyEvidence["legacyTransferFallbackMovements"];
  stockItems: DryRunCompanyEvidence["stockItems"];
}) {
  const rewindStates = new Map<string, HistoricalInventoryState>();
  for (const [key, state] of checkpointStates) {
    if (checkpointTargetKeys.has(key) && !unavailableKeys.has(key)) {
      rewindStates.set(
        key,
        createHistoricalInventoryStateFromSnapshot(state.quantity, state.averageRate, state.totalValue)
      );
    }
  }

  // Rewind every durable movement represented in the checkpoint in actual
  // mutation order. This includes durable legacy rows that never received a
  // canonical journal counterpart after canonical journaling began.
  const movementsInCheckpoint = [
    ...canonicalForReplay.filter((movement) => {
      const id = canonicalMovementNumericId(movement);
      return id !== null && id <= checkpoint.movementCutoffId;
    }),
    ...legacyMovements.filter((movement) => movementMutationTime(movement) <= checkpoint.createdAt.getTime()),
  ].sort(compareMovementMutationDescending);
  const normalizedMovementsAscending = [
    ...normalizedCanonicalPosReplay.filter((movement) => {
      const id = canonicalMovementNumericId(movement);
      return id !== null && id <= checkpoint.movementCutoffId;
    }),
    ...legacyMovements.filter((movement) => movementMutationTime(movement) <= checkpoint.createdAt.getTime()),
  ].sort(compareMovementMutationAscending);
  const priorCostMemoryRateHints = buildPriorCanonicalCostMemoryRateHints(movementsInCheckpoint);
  const fallbackMovementsInCheckpoint = legacyTransferFallbackMovements
    .filter((movement) => movementMutationTime(movement) <= checkpoint.createdAt.getTime())
    .sort(compareMovementMutationAscending);
  const legacyTransferFallbackItemIds = new Set(fallbackMovementsInCheckpoint.map((movement) => movement.stockItemId));
  const targetLegacySaleMovementsByKey = new Map<string, HistoricalSalesRepairMovement[]>();
  for (const movement of legacyMovements) {
    if (!movement.sale) continue;
    const key = movementKey(movement);
    const rows = targetLegacySaleMovementsByKey.get(key) ?? [];
    rows.push(movement);
    targetLegacySaleMovementsByKey.set(key, rows);
  }

  // Reverse replay can lose pre-reset cost memory. Before blocking older
  // sales, derive location opening quantities from the immutable checkpoint,
  // reconcile them to the pinned stock-item opening balance, replay every
  // durable movement forward, and accept only an exact checkpoint match.
  const forwardReplayResolvedKeys = new Set<string>();
  const fallbackProvenItemIds = new Set<number>();
  const movementsAscending = [...movementsInCheckpoint].sort(compareMovementMutationAscending);
  const stockItemById = new Map(stockItems.map((item) => [Number(item.id), item]));
  const targetKeysByItem = new Map<number, string[]>();
  for (const key of checkpointTargetKeys) {
    const stockItemId = Number(key.split(":")[2]);
    const rows = targetKeysByItem.get(stockItemId) ?? [];
    rows.push(key);
    targetKeysByItem.set(stockItemId, rows);
  }

  return {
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
  };
}
