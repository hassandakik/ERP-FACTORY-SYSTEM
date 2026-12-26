import type { RequestDelegate } from "@/lib/factoryApiHelpers";
// Extracted from ./useRawStockRecalculate.ts to keep that module under the source-size cap.
import { useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type {
  RecalcApplyResponse,
  RestoreRatesResponse,
  SourceMismatchApplyResponse,
  SupplierRatePreviewResponse,
} from "./rawstockrecalculate/types";
import { getRawStockErrorMessage, useRawStockRecalculateData } from "./getRawStockErrorMessage";
import { useRawStockRecalculateApply } from "./useRawStockRecalculateApply";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function useRawStockRecalculateRepairs({
  applyMutation,
  fixableSourceMismatches,
  fullAudit,
  includeCompletedBatches,
  includeHistoricalContainers,
  manualRates,
  modeApiRequest,
  rateAuditRows,
  rows,
  selectedRestoreIds,
  selectedZeroCostSources,
  setRecomputePreviewRows,
  setSelectedRestoreIds,
  setSelectedZeroCostSources,
  setShowRecomputeDialog,
  toast,
  wrapAdminAction,
}: Pick<
  Awaited<ReturnType<typeof useRawStockRecalculateData>> & Awaited<ReturnType<typeof useRawStockRecalculateApply>>,
  | "applyMutation"
  | "fixableSourceMismatches"
  | "fullAudit"
  | "includeCompletedBatches"
  | "includeHistoricalContainers"
  | "manualRates"
  | "modeApiRequest"
  | "rateAuditRows"
  | "rows"
  | "selectedRestoreIds"
  | "selectedZeroCostSources"
  | "setRecomputePreviewRows"
  | "setSelectedRestoreIds"
  | "setSelectedZeroCostSources"
  | "setShowRecomputeDialog"
  | "toast"
  | "wrapAdminAction"
>) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  // ── Apply All Safe (full-scan batch repair) ───────────────────────────────
  const applyAllSafeMutation = useMutation({
    mutationFn: createApplyAllSafeRequest({ modeApiRequest }),
    onSuccess: (data) => {
      if (!data.results) {
        toast({ title: t("factory-raw.nothingToRepair"), description: t("factory-raw.allContainersAreAlready") });
        return;
      }
      const results = data.results || [];
      const applied = results.filter((r) => r.applied);
      const totalBatches = results.reduce((s, r) => s + r.affectedBatches, 0);
      const totalBales = results.reduce((s, r) => s + r.affectedBales, 0);
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/preview"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/full-audit"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      toast({
        title: t("factory-raw.allSafeRepairsApplied"),
        description: t("factory-raw.fixedContainerSUpdated", {
          count: String(applied.length),
          totalBatches: String(totalBatches),
          totalBales: String(totalBales),
        }),
      });
    },
    onError: (err: unknown) => {
      toast({
        title: t("factory-raw.repairFailed"),
        description: getRawStockErrorMessage(err),
        variant: "destructive",
      });
    },
  });

  const handleApplyAllSafe = () => {
    const count = fullAudit?.summary.safeRepairsAvailable ?? "all";
    wrapAdminAction(
      () => {
        applyAllSafeMutation.mutate({ includeHistoricalContainers, includeCompletedBatches });
      },
      t("factory-raw.applyAllSafeRaw", { count: String(count) })
    );
  };

  // ── Fix All Partial Offloads ───────────────────────────────────────────────
  // Filters the preview to PARTIALLY_RECEIVED containers that have a changed cost
  // and a resolved FX rate, then applies the recalculation with both historical
  // and completed-batch flags on — since partial offload containers span history.
  const partialOffloadCandidates = useMemo(
    () =>
      (rows || []).filter(
        // Catch historical containers already promoted to OFFLOADED by checking
        // wasPartialReceipt rather than containerStatus === "PARTIALLY_RECEIVED".
        (r) => r.changed && !r.fxUnresolved && r.wasPartialReceipt === true
      ),
    [rows]
  );

  const handleFixPartialOffloads = () => {
    if (partialOffloadCandidates.length === 0) return;
    const ids = partialOffloadCandidates.map((r) => r.containerId);
    wrapAdminAction(
      () => {
        applyMutation.mutate({
          containerIds: ids,
          includeHistoricalContainers: true,
          includeCompletedBatches: true,
        });
      },
      t("factory-raw.fixCostOnPartially", { count: String(ids.length) })
    );
  };

  // ── Recompute supplier rates — dry-run first, then confirm ────────────────
  // Step 1: dry run — fetches preview without writing anything
  const recomputeDryRunMutation = useMutation({
    mutationFn: async () => {
      const res = await modeApiRequest("POST", "/api/factory/raw-stock/supplier-rate/recompute", { dryRun: true });
      return res.json() as Promise<SupplierRatePreviewResponse>;
    },
    onSuccess: (data) => {
      const changedRows = data.results.filter((r) => !r.skipped);
      if (changedRows.length === 0) {
        toast({
          title: t("factory-raw.noChangesNeeded"),
          description: t("factory-raw.allSupplierRatesAlready"),
        });
        return;
      }
      setRecomputePreviewRows(data.results);
      setShowRecomputeDialog(true);
    },
    onError: (err: unknown) => {
      toast({
        title: t("factory-raw.previewFailed"),
        description: getRawStockErrorMessage(err),
        variant: "destructive",
      });
    },
  });

  // DEFECT 12 FIX: recomputeApplyMutation removed — applying supplier rates via this
  // endpoint is deprecated. The dialog now shows a deprecation notice instead of an Apply
  // button (see the Recompute Supplier Rates dialog below). Use Historical Cost Replay.

  const handleRecomputeSupplierRates = () => {
    recomputeDryRunMutation.mutate();
  };

  // ── Restore supplier rates from audit log ─────────────────────────────────
  const restoreRatesMutation = useMutation({
    mutationFn: createRestoreRatesRequest({ modeApiRequest }),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/preview"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/supplier-rate/recompute-audit"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/source-cost-mismatches"] });
      setSelectedRestoreIds(new Set());
      toast({
        title: t("factory-raw.ratesRestored"),
        description: t("factory-raw.restoredSupplierRateS", { restored: String(data.restored) }),
      });
    },
    onError: (err: unknown) => {
      toast({
        title: t("factory-raw.restoreFailed"),
        description: getRawStockErrorMessage(err),
        variant: "destructive",
      });
    },
  });

  const handleRestoreAll = () => {
    const rows = (rateAuditRows || []).filter((r) => r.canRestore);
    if (rows.length === 0) return;
    wrapAdminAction(
      () => restoreRatesMutation.mutate(rows.map((r) => ({ supplierId: r.supplierId, rate: r.oldRate }))),
      t("factory-raw.restoreSupplierRateS", { count: String(rows.length) })
    );
  };

  const handleRestoreSelected = () => {
    const rows = (rateAuditRows || []).filter((r) => r.canRestore && selectedRestoreIds.has(r.supplierId));
    if (rows.length === 0) return;
    wrapAdminAction(
      () => restoreRatesMutation.mutate(rows.map((r) => ({ supplierId: r.supplierId, rate: r.oldRate }))),
      t("factory-raw.restoreSupplierRateS", { count: String(rows.length) })
    );
  };

  // ── Fix ALL source mismatches — delegates to the working zero-cost-sources/apply path
  const fixAllSourcesMutation = { isPending: false }; // kept so JSX references compile

  const handleFixAllSources = () => {
    const fixable = fixableSourceMismatches;
    if (fixable.length === 0) return;
    const sourceIds = fixable.map((r) => r.sourceId);
    wrapAdminAction(
      () => sourceMismatchFixMutation.mutate({ sourceIds, rates: {} }),
      t("factory-raw.fixAllFixableSource", { count: String(fixable.length) })
    );
  };

  // ── Fix source mismatches ─────────────────────────────────────────────────
  const sourceMismatchFixMutation = useMutation({
    mutationFn: createSourceMismatchFixRequest({ modeApiRequest }),
    onSuccess: (data) => {
      const results = data.results || [];
      const applied = results.filter((r) => r.applied);
      const totalBales = results.reduce((s, r) => s + (r.affectedBales || 0), 0);
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/source-cost-mismatches"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/zero-cost-sources"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      setSelectedZeroCostSources(new Set());
      toast({
        title: t("factory-raw.sourceCostRepairsApplied"),
        description: t("factory-raw.repairedSourceSUpdated", {
          count: String(applied.length),
          totalBales: String(totalBales),
        }),
      });
    },
    onError: (err: unknown) => {
      toast({
        title: t("factory-raw.repairFailed"),
        description: getRawStockErrorMessage(err),
        variant: "destructive",
      });
    },
  });

  const handleFixSourceMismatches = () => {
    if (selectedZeroCostSources.size === 0) return;
    const rates: Record<number, number> = {};
    for (const id of selectedZeroCostSources) {
      const raw = manualRates[id];
      if (raw) {
        const parsed = parseFloat(raw);
        if (!isNaN(parsed) && parsed > 0) rates[id] = parsed;
      }
    }
    wrapAdminAction(
      () => {
        sourceMismatchFixMutation.mutate({ sourceIds: Array.from(selectedZeroCostSources), rates });
      },
      t("factory-raw.repairSourceCostFor", { size: String(selectedZeroCostSources.size) })
    );
  };
  return {
    applyAllSafeMutation,
    fixAllSourcesMutation,
    handleApplyAllSafe,
    handleFixAllSources,
    handleFixPartialOffloads,
    handleFixSourceMismatches,
    handleRecomputeSupplierRates,
    handleRestoreAll,
    handleRestoreSelected,
    partialOffloadCandidates,
    recomputeDryRunMutation,
    restoreRatesMutation,
    sourceMismatchFixMutation,
  };
}

function createApplyAllSafeRequest({ modeApiRequest }: { modeApiRequest: RequestDelegate }) {
  return async ({
    includeHistoricalContainers,
    includeCompletedBatches,
  }: {
    includeHistoricalContainers: boolean;
    includeCompletedBatches: boolean;
  }) => {
    const dryRun = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/apply-all-safe", {
      includeHistoricalContainers,
      includeCompletedBatches,
    });
    const dryRunData = (await dryRun.json()) as RecalcApplyResponse & { confirmationToken?: string };
    if (!dryRunData.confirmationToken) {
      return dryRunData; // 0 safe containers — nothing to do
    }
    const res = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/apply-all-safe", {
      includeHistoricalContainers,
      includeCompletedBatches,
      confirm: true,
      confirmationToken: dryRunData.confirmationToken,
    });
    return res.json() as Promise<RecalcApplyResponse>;
  };
}

function createRestoreRatesRequest({ modeApiRequest }: { modeApiRequest: RequestDelegate }) {
  return async (restorations: Array<{ supplierId: number; rate: number }>) => {
    const res = await modeApiRequest("POST", "/api/factory/raw-stock/supplier-rate/restore-from-audit", {
      restorations,
    });
    return res.json() as Promise<RestoreRatesResponse>;
  };
}

function createSourceMismatchFixRequest({ modeApiRequest }: { modeApiRequest: RequestDelegate }) {
  return async ({ sourceIds, rates }: { sourceIds: number[]; rates: Record<number, number> }) => {
    const dryRun = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/zero-cost-sources/apply", {
      sourceIds,
      manualRates: rates,
    });
    const dryRunData = await dryRun.json();
    const res = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/zero-cost-sources/apply", {
      sourceIds,
      manualRates: rates,
      confirm: true,
      confirmationToken: dryRunData.confirmationToken,
    });
    return res.json() as Promise<SourceMismatchApplyResponse>;
  };
}
