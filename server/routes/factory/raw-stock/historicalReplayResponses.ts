import type { ReplayWriteScope } from "../../../services/factory/historical-replay/types";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { StaleTokenError } from "../../../services/factory/historicalCostReplay";

export function respondToFailure(error: unknown) {
  return {
    message: getErrorMessage(error) || "Failed to apply historical replay",
  };
}

export function respondToConflict(error: unknown) {
  return {
    message: getErrorMessage(error),
    code: (error as { code?: string }).code ?? "STALE_TOKEN",
  };
}

export function isReplayConflict(error: unknown) {
  return (
    error instanceof StaleTokenError ||
    (error as { code?: string }).code === "STALE_TOKEN" ||
    (error as { code?: string }).code === "HISTORICAL_REPLAY_SCOPE_VIOLATION" ||
    (error as { code?: string }).code === "HISTORICAL_REPLAY_INVARIANT_VIOLATION" ||
    (error as { code?: string }).code === "HISTORICAL_REPLAY_DOWNSTREAM_UNRECONCILED"
  );
}

export function summarizeScope(normalizedScope: ReplayWriteScope, wantsFinalizedBales: boolean) {
  return {
    suppliers: normalizedScope.supplierIds.length,
    containers: normalizedScope.containerIdsToUpdate.length,
    rawStockRows: normalizedScope.rawStockIdsToUpdate.length,
    supplierSources: normalizedScope.sourceIdsToUpdate.length,
    batches: normalizedScope.batchIdsToUpdate.length,
    availableBales: normalizedScope.availableBaleIdsToUpdate.length,
    finalizedBales: wantsFinalizedBales ? normalizedScope.finalizedBaleIdsToUpdate.length : 0,
    excludedFinalizedBales: wantsFinalizedBales ? 0 : normalizedScope.finalizedBaleIdsToUpdate.length,
    blockedBatches: normalizedScope.blockedBatches.length,
  };
}
