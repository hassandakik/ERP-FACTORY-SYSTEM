// Extracted from ./useRawStockRecalculate.ts to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import type { PreparedReplayData } from "./rawstockrecalculate/types";
import { useRawStockRecalculateState } from "./useRawStockRecalculateState";
import { useRawStockRecalculateQueries } from "./useRawStockRecalculateQueries";

export function getRawStockErrorMessage(error: unknown, fallback = "An unexpected error occurred"): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function useRawStockRecalculateData() {
  const rawStockRecalculateState = useRawStockRecalculateState();
  const {
    toast,
    wrapAdminAction,
    AdminDialog,
    modeApiRequest,
    selected,
    setSelected,
    includeCompletedBatches,
    setIncludeCompletedBatches,
    includeHistoricalContainers,
    setIncludeHistoricalContainers,
    detailBatchId,
    setDetailBatchId,
    selectedZeroCostSources,
    setSelectedZeroCostSources,
    manualRates,
    setManualRates,
    expandedBatchSources,
    setExpandedBatchSources,
    activeTab,
    setActiveTab,
    showReplayConfirmDialog,
    setShowReplayConfirmDialog,
    replayConfirmText,
    setReplayConfirmText,
    includeFinalizedBales,
    setIncludeFinalizedBales,
    selectedSupplierIds,
    setSelectedSupplierIds,
    preparedReplayToken,
    setPreparedReplayToken,
    recomputePreviewRows,
    setRecomputePreviewRows,
    showRecomputeDialog,
    setShowRecomputeDialog,
    selectedRestoreIds,
    setSelectedRestoreIds,
    rows,
    isLoading,
    isPreviewError,
    previewErrorMsg,
    refetch,
  } = rawStockRecalculateState;

  const rawStockRecalculateQueries = useRawStockRecalculateQueries({
    rows,
    includeHistoricalContainers,
    selected,
    includeCompletedBatches,
    modeApiRequest,
    activeTab,
    selectedZeroCostSources,
  });
  const {
    fxUnresolvedRows,
    unchangedCount,
    visibleChangedRows,
    hiddenHistoricalCount,
    allSelected,
    selectedIds,
    affectedBatches,
    batchesLoading,
    sourceMismatches,
    sourceMismatchLoading,
    refetchSources,
    fixableSourceMismatches,
    manualSourceMismatches,
    allSourceMismatchSelected,
    fullAudit,
    auditLoading,
    refetchAudit,
    undoLog,
    undoLogLoading,
    refetchUndoLog,
    rateAuditRows,
    rateAuditLoading,
    refetchRateAudit,
    restorableRows,
    replayPreview,
    replayLoading,
    isReplayError,
    replayErrorMsg,
    refetchReplay,
  } = rawStockRecalculateQueries;

  // FIX 12: Three-stage Prepare → Review → Apply flow.
  //
  // Stage 1 (Prepare) — dry-run call that issues a signed confirmation token.
  //   The "Prepare Historical Replay" button fires this mutation. On success it
  //   stores the token in `preparedReplayToken` and opens the confirm dialog.
  //
  // Stage 2 (Review) — the admin reads the exact scope shown in the dialog, types
  //   the confirmation phrase to prove intent, then clicks "Apply".
  //
  // Stage 3 (Apply) — uses the already-stored token. No second dry-run is needed;
  //   the route's fingerprint check guarantees the DB hasn't changed between stages.
  //
  // This separation means the token is fetched exactly once. In the old design a
  // single mutation fetched the token AND immediately consumed it in the same JS
  // microtask, so any mid-flight crash left an unconsumed token with no audit log.

  const replayPrepareMutation = useMutation({
    mutationFn: async (opts: {
      supplierIds: number[];
      forceSupplierIds: number[];
      includeCompletedBatches: boolean;
      includeFinalizedBales: boolean;
    }) => {
      const res = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/historical-replay/apply", {
        dryRun: true,
        supplierIds: opts.supplierIds,
        forceSupplierIds: opts.forceSupplierIds,
        includeCompletedBatches: opts.includeCompletedBatches,
        includeFinalizedBales: opts.includeFinalizedBales,
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || "Dry-run failed");
      // DEFECT 9 FIX: return the full dry-run response, not just the token string.
      return res.json() as Promise<PreparedReplayData>;
    },
    onSuccess: (data) => {
      // DEFECT 9 FIX: store the full prepared-replay object, not just the token.
      setPreparedReplayToken(data);
      setReplayConfirmText("");
      setShowReplayConfirmDialog(true);
    },
    onError: (err: unknown) => {
      toast({ title: "Prepare failed", description: getRawStockErrorMessage(err), variant: "destructive" });
    },
  });
  return {
    AdminDialog,
    activeTab,
    affectedBatches,
    allSelected,
    allSourceMismatchSelected,
    auditLoading,
    batchesLoading,
    detailBatchId,
    expandedBatchSources,
    fixableSourceMismatches,
    fullAudit,
    fxUnresolvedRows,
    hiddenHistoricalCount,
    includeCompletedBatches,
    includeFinalizedBales,
    includeHistoricalContainers,
    isLoading,
    isPreviewError,
    isReplayError,
    manualRates,
    manualSourceMismatches,
    modeApiRequest,
    preparedReplayToken,
    previewErrorMsg,
    rateAuditLoading,
    rateAuditRows,
    recomputePreviewRows,
    refetch,
    refetchAudit,
    refetchRateAudit,
    refetchReplay,
    refetchSources,
    refetchUndoLog,
    replayConfirmText,
    replayErrorMsg,
    replayLoading,
    replayPrepareMutation,
    replayPreview,
    restorableRows,
    rows,
    selected,
    selectedIds,
    selectedRestoreIds,
    selectedSupplierIds,
    selectedZeroCostSources,
    setActiveTab,
    setDetailBatchId,
    setExpandedBatchSources,
    setIncludeCompletedBatches,
    setIncludeFinalizedBales,
    setIncludeHistoricalContainers,
    setManualRates,
    setPreparedReplayToken,
    setRecomputePreviewRows,
    setReplayConfirmText,
    setSelected,
    setSelectedRestoreIds,
    setSelectedSupplierIds,
    setSelectedZeroCostSources,
    setShowRecomputeDialog,
    setShowReplayConfirmDialog,
    showRecomputeDialog,
    showReplayConfirmDialog,
    sourceMismatchLoading,
    sourceMismatches,
    toast,
    unchangedCount,
    undoLog,
    undoLogLoading,
    visibleChangedRows,
    wrapAdminAction,
  };
}
