// Extracted from ./getRawStockErrorMessage.ts
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  AffectedMixBatchRow,
  FullAuditResult,
  HistoricalReplayResult,
  SourceMismatchRow,
  SupplierRateAuditRow,
  UndoLogRow,
} from "./rawstockrecalculate/types";
import type { useRawStockRecalculateState } from "./useRawStockRecalculateState";

type ModeApiRequest = ReturnType<typeof useRawStockRecalculateState>["modeApiRequest"];

async function readRecalc(modeApiRequest: ModeApiRequest, report: string, failure: string) {
  const res = await modeApiRequest("GET", `/api/factory/raw-stock/recalc/${report}`);
  if (!res.ok) throw new Error(failure);
  return res.json();
}

/** Why the open tab has nothing to show, when its figures could not be loaded. */
function errorOfTab(errors: Record<string, Error | null>, tab: string): Error | null {
  return errors[tab] ?? null;
}

export function useRawStockRecalculateQueries({
  rows,
  includeHistoricalContainers,
  selected,
  includeCompletedBatches,
  modeApiRequest,
  activeTab,
  selectedZeroCostSources,
}: Pick<
  ReturnType<typeof useRawStockRecalculateState>,
  | "rows"
  | "includeHistoricalContainers"
  | "selected"
  | "includeCompletedBatches"
  | "modeApiRequest"
  | "activeTab"
  | "selectedZeroCostSources"
>) {
  const changedRows = useMemo(() => (rows || []).filter((r) => r.changed), [rows]);
  const fxUnresolvedRows = useMemo(() => (rows || []).filter((r) => r.fxUnresolved), [rows]);
  const unchangedCount = (rows?.length || 0) - changedRows.length - fxUnresolvedRows.length;

  // Hide CLOSED/COMPLETED containers unless "include historical" is toggled
  const visibleChangedRows = useMemo(
    () =>
      includeHistoricalContainers
        ? changedRows
        : changedRows.filter((r) => !["CLOSED", "COMPLETED"].includes(r.containerStatus)),
    [changedRows, includeHistoricalContainers]
  );
  const hiddenHistoricalCount = changedRows.length - visibleChangedRows.length;

  const allSelected = visibleChangedRows.length > 0 && visibleChangedRows.every((r) => selected.has(r.containerId));
  const selectedIds = useMemo(() => Array.from(selected).sort((a, b) => a - b), [selected]);

  // ── Affected mix batches ──────────────────────────────────────────────────
  const {
    data: affectedBatches,
    isLoading: batchesLoading,
    error: batchesError,
  } = useQuery<AffectedMixBatchRow[]>({
    queryKey: ["/api/factory/raw-stock/recalc/mix-batches-preview", selectedIds, includeCompletedBatches],
    queryFn: async () => {
      const res = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/mix-batches-preview", {
        containerIds: selectedIds,
        includeCompletedBatches,
      });
      if (!res.ok) throw new Error("Failed to load affected mix batches");
      return res.json();
    },
    enabled: selectedIds.length > 0,
  });

  // ── Source cost mismatches (full scan, replaces zero-cost-only) ───────────
  const {
    data: sourceMismatches,
    error: sourcesError,
    isLoading: sourceMismatchLoading,
    refetch: refetchSources,
  } = useQuery<SourceMismatchRow[]>({
    queryKey: ["/api/factory/raw-stock/recalc/source-cost-mismatches"],
    queryFn: () => readRecalc(modeApiRequest, "source-cost-mismatches", "Failed to load source cost mismatches"),
    enabled: activeTab === "sources",
  });

  const fixableSourceMismatches = useMemo(() => (sourceMismatches || []).filter((r) => r.fixable), [sourceMismatches]);
  const manualSourceMismatches = useMemo(
    () => (sourceMismatches || []).filter((r) => !r.fixable && r.containerId == null),
    [sourceMismatches]
  );
  const allSourceMismatchSelected =
    fixableSourceMismatches.length > 0 && fixableSourceMismatches.every((r) => selectedZeroCostSources.has(r.sourceId));

  // ── Full audit ────────────────────────────────────────────────────────────
  const {
    data: fullAudit,
    error: auditError,
    isLoading: auditLoading,
    refetch: refetchAudit,
  } = useQuery<FullAuditResult>({
    queryKey: ["/api/factory/raw-stock/recalc/full-audit"],
    queryFn: () => readRecalc(modeApiRequest, "full-audit", "Failed to run full audit"),
    enabled: activeTab === "audit",
  });

  // ── Undo log ──────────────────────────────────────────────────────────────
  const {
    data: undoLog,
    error: undoLogError,
    isLoading: undoLogLoading,
    refetch: refetchUndoLog,
  } = useQuery<UndoLogRow[]>({
    queryKey: ["/api/factory/raw-stock/recalc/undo-log"],
    queryFn: () => readRecalc(modeApiRequest, "undo-log", "Failed to load undo log"),
    enabled: activeTab === "history",
  });

  // ── Rate recompute audit (what did "Recompute Supplier Rates" overwrite?) ──
  const {
    data: rateAuditRows,
    error: rateAuditError,
    isLoading: rateAuditLoading,
    refetch: refetchRateAudit,
  } = useQuery<SupplierRateAuditRow[]>({
    queryKey: ["/api/factory/raw-stock/supplier-rate/recompute-audit"],
    queryFn: async () => {
      const res = await modeApiRequest("GET", "/api/factory/raw-stock/supplier-rate/recompute-audit");
      if (!res.ok) throw new Error("Failed to load rate audit");
      return res.json();
    },
    enabled: activeTab === "history",
  });

  const restorableRows = useMemo(() => (rateAuditRows || []).filter((r) => r.canRestore), [rateAuditRows]);

  // ── Historical Cost Replay ────────────────────────────────────────────────
  const {
    data: replayPreview,
    isLoading: replayLoading,
    isError: isReplayError,
    error: replayErrorMsg,
    refetch: refetchReplay,
  } = useQuery<HistoricalReplayResult>({
    queryKey: ["/api/factory/raw-stock/recalc/historical-replay"],
    queryFn: async () => {
      const res = await modeApiRequest("GET", "/api/factory/raw-stock/recalc/historical-replay");
      if (!res.ok)
        throw new Error((await res.json().catch(() => ({}))).message || "Failed to load historical replay preview");
      return res.json();
    },
    enabled: activeTab === "replay",
    retry: false,
  });
  const tabErrors = {
    recalc: batchesError,
    sources: sourcesError,
    audit: auditError,
    history: undoLogError ?? rateAuditError,
  };
  return {
    tabError: errorOfTab(tabErrors, activeTab),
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
  };
}
