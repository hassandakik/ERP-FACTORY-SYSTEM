import type { RequestDelegate } from "@/lib/factoryApiHelpers";
// Extracted from ./useRawStockRecalculate.ts to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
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
  toast,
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
  | "toast"
  | "visibleChangedRows"
  | "wrapAdminAction"
>) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const replayApplyMutation = useMutation({
    mutationFn: createReplayApplyRequest({ modeApiRequest }),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      toast({
        title: t("factory-raw.historicalReplayApplied"),
        description: factoryRawText("factory-raw.updatedSupplierSSourceS", {
          suppliers: data.suppliersApplied,
          sources: data.sourcesUpdated,
          batches: data.batchesUpdated,
          bales: data.balesUpdated,
        }),
      });
      setPreparedReplayToken(null);
      void refetchReplay();
    },
    onError: (err: unknown) => {
      toast({
        title: t("factory-raw.historicalReplayFailed"),
        description: getRawStockErrorMessage(err),
        variant: "destructive",
      });
    },
  });

  const autoApplyFxMutation = useMutation({
    mutationFn: createAutoApplyFxRequest({ modeApiRequest }),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/full-audit"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/preview"] });
      const lines = data.results.map((r) =>
        r.applied
          ? factoryRawText("factory-raw.applied2", { containerNumber: r.containerNumber, rate: r.rate })
          : factoryRawText("factory-raw.skipped", { containerNumber: r.containerNumber, reason: r.reason })
      );
      toast({
        title: t("factory-raw.fxAppliedToContainer", { applied: String(data.applied) }),
        description: lines.join(" · "),
      });
    },
    onError: (err: unknown) => {
      toast({
        title: t("factory-raw.autoApplyFxFailed"),
        description: getRawStockErrorMessage(err),
        variant: "destructive",
      });
    },
  });

  const undoMutation = useMutation({
    mutationFn: async (undoLogId: number) => {
      const res = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/undo", { undoLogId });
      return res.json() as Promise<UndoApplyResponse>;
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/preview"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/full-audit"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/undo-log"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      toast({
        title: t("factory-raw.undoApplied"),
        description: factoryRawText("factory-raw.restoredContainerSMixBatch", {
          containers: data.containersRestored,
          batches: data.mixBatchesRestored,
          bales: data.balesRestored,
        }),
      });
    },
    onError: (err: unknown) => {
      toast({ title: t("factory-raw.undoFailed"), description: getRawStockErrorMessage(err), variant: "destructive" });
    },
  });

  const handleUndo = (row: UndoLogRow) => {
    wrapAdminAction(
      () => {
        undoMutation.mutate(row.id);
      },
      t("factory-raw.undoRecalculationAppliedRestor", {
        value: String(new Date(row.appliedAt).toLocaleString()),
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
  const applyMutation = useMutation({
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
    onSuccess: (data) => {
      const results = data.results || [];
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/preview"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/full-audit"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.containers.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/available-containers"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      setSelected(new Set());
      toast({
        title: t("factory-raw.recalculationApplied"),
        description: recalculationSummary(results),
      });
    },
    onError: (err: unknown) => {
      toast({
        title: t("factory-raw.recalculationFailed"),
        description: getRawStockErrorMessage(err),
        variant: "destructive",
      });
    },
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
