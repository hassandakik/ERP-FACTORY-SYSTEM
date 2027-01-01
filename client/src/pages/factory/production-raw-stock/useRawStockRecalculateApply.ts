import { formatDateTime } from "@/lib/format";
import { refreshGroups } from "@/lib/refreshGroups";
import type { RequestDelegate } from "@/lib/factoryApiHelpers";
// Extracted from ./useRawStockRecalculate.ts to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import type {
  HistoricalReplayApplyResponse,
  RecalcApplyResponse,
  UndoApplyResponse,
  UndoLogRow,
} from "./rawstockrecalculate/types";
import { getRawStockErrorMessage, useRawStockRecalculateData } from "./getRawStockErrorMessage";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

export function useRawStockRecalculateApply({
  allSelected,
  allSourceMismatchSelected,
  fixableSourceMismatches,
  includeCompletedBatches,
  includeHistoricalContainers,
  modeApiRequest,
  refetchReplay,
  selected,
  setExpandedBatchSources,
  setPreparedReplayToken,
  setSelected,
  setSelectedZeroCostSources,
  visibleChangedRows,
  wrapAdminAction,
}: Pick<
  Awaited<ReturnType<typeof useRawStockRecalculateData>>,
  | "allSelected"
  | "allSourceMismatchSelected"
  | "fixableSourceMismatches"
  | "includeCompletedBatches"
  | "includeHistoricalContainers"
  | "modeApiRequest"
  | "refetchReplay"
  | "selected"
  | "setExpandedBatchSources"
  | "setPreparedReplayToken"
  | "setSelected"
  | "setSelectedZeroCostSources"
  | "visibleChangedRows"
  | "wrapAdminAction"
>) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const replayApplyMutation = useSaveAction({
    mutationFn: createReplayApplyRequest({ modeApiRequest }),
    invalidate: [...refreshGroups.mixesAndRawStock, ["/api/factory/raw-stock/recalc"]],
    success: (data) => ({
      title: t("factory-raw.historicalReplayApplied"),
      description: factoryRawText("factory-raw.updatedSupplierSSourceS", {
        suppliers: data.suppliersApplied,
        sources: data.sourcesUpdated,
        batches: data.batchesUpdated,
        bales: data.balesUpdated,
      }),
    }),
    onSaved: () => {
      setPreparedReplayToken(null);
      void refetchReplay();
    },
    errorTitle: t("factory-raw.historicalReplayFailed"),
    errorFallback: t("factory-raw.anUnexpectedErrorOccurred"),
  });

  const autoApplyFxMutation = useSaveAction({
    mutationFn: createAutoApplyFxRequest({ modeApiRequest }),
    invalidate: [["/api/factory/raw-stock/recalc/full-audit"], ["/api/factory/raw-stock/recalc/preview"]],
    success: (data) => ({
      title: t("factory-raw.fxAppliedToContainer", { applied: String(data.applied) }),
      description: data.results
        .map((r) =>
          r.applied
            ? factoryRawText("factory-raw.applied2", { containerNumber: r.containerNumber, rate: r.rate })
            : factoryRawText("factory-raw.skipped", { containerNumber: r.containerNumber, reason: r.reason })
        )
        .join(" · "),
    }),
    errorTitle: t("factory-raw.autoApplyFxFailed"),
    errorText: getRawStockErrorMessage,
  });

  const undoMutation = useSaveAction({
    mutationFn: async (undoLogId: number) => {
      const res = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/undo", { undoLogId });
      return res.json() as Promise<UndoApplyResponse>;
    },
    invalidate: [
      ...refreshGroups.mixesAndRawStock,
      ["/api/factory/raw-stock/recalc/preview"],
      ["/api/factory/raw-stock/recalc/full-audit"],
      ["/api/factory/raw-stock/recalc/undo-log"],
    ],
    success: (data) => ({
      title: t("factory-raw.undoApplied"),
      description: factoryRawText("factory-raw.restoredContainerSMixBatch", {
        containers: data.containersRestored,
        batches: data.mixBatchesRestored,
        bales: data.balesRestored,
      }),
    }),
    errorTitle: t("factory-raw.undoFailed"),
    errorFallback: t("factory-raw.anUnexpectedErrorOccurred"),
  });

  const handleUndo = (row: UndoLogRow) => {
    wrapAdminAction(
      () => undoMutation.mutate(row.id),
      t("factory-raw.undoRecalculationAppliedRestor", {
        value: formatDateTime(row.appliedAt),
        containerCount: String(row.containerCount),
      })
    );
  };

  // ── Actions ───────────────────────────────────────────────────────────────
  const toggleAll = () => {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(visibleChangedRows.map((r) => r.containerId)));
    }
  };
  const toggleOne = (containerId: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(containerId)) next.delete(containerId);
      else next.add(containerId);
      return next;
    });
  };

  const toggleSourceMismatch = (sourceId: number) => {
    setSelectedZeroCostSources((prev) => {
      const next = new Set(prev);
      if (next.has(sourceId)) next.delete(sourceId);
      else next.add(sourceId);
      return next;
    });
  };
  const toggleAllSourceMismatches = () => {
    if (allSourceMismatchSelected) {
      setSelectedZeroCostSources(new Set());
    } else {
      setSelectedZeroCostSources(new Set(fixableSourceMismatches.map((r) => r.sourceId)));
    }
  };

  const toggleBatchSourcesExpanded = (batchId: number) => {
    setExpandedBatchSources((prev) => {
      const next = new Set(prev);
      if (next.has(batchId)) next.delete(batchId);
      else next.add(batchId);
      return next;
    });
  };

  // ── Apply container cost recalculation ───────────────────────────────────
  const applyMutation = useSaveAction({
    mutationFn: async ({
      containerIds,
      includeCompletedBatches,
      includeHistoricalContainers,
    }: {
      containerIds: number[];
      includeCompletedBatches: boolean;
      includeHistoricalContainers: boolean;
    }) => {
      const dryRun = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/apply", {
        containerIds,
        includeCompletedBatches,
        includeHistoricalContainers,
      });
      const dryRunData: RecalcApplyResponse & { confirmationToken?: string } = await dryRun.json();
      const res = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/apply", {
        containerIds,
        includeCompletedBatches,
        includeHistoricalContainers,
        confirm: true,
        confirmationToken: dryRunData.confirmationToken,
      });
      return res.json() as Promise<RecalcApplyResponse>;
    },
    invalidate: [
      ...refreshGroups.mixesAndRawStock,
      ["/api/factory/raw-stock/recalc/preview"],
      ["/api/factory/raw-stock/recalc/full-audit"],
      [API.factory.containers.path],
      ["/api/factory/raw-stock/available-containers"],
      [API.factory.bales.path],
    ],
    success: (data) => ({
      title: t("factory-raw.recalculationApplied"),
      description: recalculationSummary(data.results || []),
    }),
    onSaved: () => setSelected(new Set()),
    errorTitle: t("factory-raw.recalculationFailed"),
    errorText: getRawStockErrorMessage,
  });

  const handleApply = () => {
    if (selected.size === 0) return;
    const label = [
      factoryRawText("factory-raw.applyCostRecalculationToContainer", { count: selected.size }),
      includeCompletedBatches && factoryRawText("factory-raw.includingRewritingCompletedClosedMix"),
      includeHistoricalContainers && factoryRawText("factory-raw.includingClosedCompletedContainers"),
    ]
      .filter(Boolean)
      .join(", ");
    wrapAdminAction(() => {
      applyMutation.mutate({
        containerIds: Array.from(selected),
        includeCompletedBatches,
        includeHistoricalContainers,
      });
    }, label);
  };
  return {
    applyMutation,
    autoApplyFxMutation,
    handleApply,
    handleUndo,
    replayApplyMutation,
    toggleAll,
    toggleAllSourceMismatches,
    toggleBatchSourcesExpanded,
    toggleOne,
    toggleSourceMismatch,
    undoMutation,
  };
}

function createReplayApplyRequest({ modeApiRequest }: { modeApiRequest: RequestDelegate }) {
  return async (opts: { supplierIds: number[]; includeCompletedBatches: boolean; confirmationToken: string }) => {
    const applyRes = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/historical-replay/apply", {
      dryRun: false,
      confirmationToken: opts.confirmationToken,
      supplierIds: opts.supplierIds,
      includeCompletedBatches: opts.includeCompletedBatches,
    });
    return applyRes.json() as Promise<HistoricalReplayApplyResponse>;
  };
}

/** What the recalculation changed, and why the skipped containers were left. */
function recalculationSummary(results: NonNullable<RecalcApplyResponse["results"]>) {
  const applied = results.filter((r) => r.applied === true);
  const skipped = results.filter((r) => !r.applied);
  const totalBatches = results.reduce((s, r) => s + r.affectedBatches, 0);
  const totalBales = results.reduce((s, r) => s + r.affectedBales, 0);
  const totalCompleted = results.reduce((s, r) => s + (r.completedBatchesRewritten || 0), 0);
  const skipSummary =
    skipped.length > 0
      ? ` (${factoryRawText("factory-raw.skipped2", { count: skipped.length, reasons: [...new Set(skipped.map((r) => r.skippedReason).filter(Boolean))].join("; ") })})`
      : "";
  return (
    factoryRawText("factory-raw.fixedOfContainerSUpdated", {
      applied: applied.length,
      total: results.length,
      batches: totalBatches,
      bales: totalBales,
    }) +
    (totalCompleted > 0
      ? ` (${factoryRawText("factory-raw.wereCompletedClosedBatches", { count: totalCompleted })})`
      : "") +
    skipSummary
  );
}

function createAutoApplyFxRequest({ modeApiRequest }: { modeApiRequest: RequestDelegate }) {
  return async (containerIds: number[]) => {
    const res = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/auto-apply-fx", { containerIds });
    return res.json() as Promise<{
      results: { containerNumber: string; rate: number | null; applied: boolean; reason?: string }[];
      applied: number;
    }>;
  };
}
