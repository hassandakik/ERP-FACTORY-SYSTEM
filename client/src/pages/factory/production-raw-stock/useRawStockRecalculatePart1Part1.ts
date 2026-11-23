// Extracted from ./getRawStockErrorMessage.ts
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppMode } from "@/contexts/AppModeContext";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useToast } from "@/hooks/use-toast";
import { getApiRequest } from "@/lib/factoryApi";
import type { PreparedReplayData, RecalcRow, SupplierRatePreviewRow } from "./rawstockrecalculate/types";

export function useRawStockRecalculatePart1Part1() {
  const { toast } = useToast();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [includeCompletedBatches, setIncludeCompletedBatches] = useState(false);
  const [includeHistoricalContainers, setIncludeHistoricalContainers] = useState(false);
  const [detailBatchId, setDetailBatchId] = useState<number | null>(null);
  const [selectedZeroCostSources, setSelectedZeroCostSources] = useState<Set<number>>(new Set());
  const [manualRates, setManualRates] = useState<Record<number, string>>({});
  const [expandedBatchSources, setExpandedBatchSources] = useState<Set<number>>(new Set());
  const [activeTab, setActiveTab] = useState<"recalc" | "sources" | "audit" | "history" | "replay" | "partialfix">(
    "recalc"
  );

  // ── Historical Replay confirmation dialog (requires typing "APPLY HISTORICAL REPLAY") ──
  const [showReplayConfirmDialog, setShowReplayConfirmDialog] = useState(false);
  const [replayConfirmText, setReplayConfirmText] = useState("");
  const [includeFinalizedBales, setIncludeFinalizedBales] = useState(false);

  // FIX 11: Per-supplier selection for Historical Replay. Only safe suppliers that
  // are selected will be included in the Prepare call.
  const [selectedSupplierIds, setSelectedSupplierIds] = useState<Set<number>>(new Set());

  // DEFECT 3+9 FIX: Store the full dry-run response so the confirm dialog can
  // surface scope summary data and pass the STORED supplierIds on apply (not the
  // UI selection state which may have changed after Prepare was clicked).
  const [preparedReplayToken, setPreparedReplayToken] = useState<PreparedReplayData | null>(null);

  // ── Recompute dry-run / confirmation dialog ────────────────────────────────
  const [recomputePreviewRows, setRecomputePreviewRows] = useState<SupplierRatePreviewRow[] | null>(null);
  const [showRecomputeDialog, setShowRecomputeDialog] = useState(false);

  // ── Restore from audit — per-row selection ────────────────────────────────
  const [selectedRestoreIds, setSelectedRestoreIds] = useState<Set<number>>(new Set());

  // ── Main preview ──────────────────────────────────────────────────────────
  const {
    data: rows,
    isLoading,
    isError: isPreviewError,
    error: previewErrorMsg,
    refetch,
  } = useQuery<RecalcRow[]>({
    queryKey: ["/api/factory/raw-stock/recalc/preview"],
    queryFn: async () => {
      const res = await modeApiRequest("GET", "/api/factory/raw-stock/recalc/preview");
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || "Failed to load recalc preview");
      return res.json();
    },
    retry: false,
  });
  return {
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
  };
}
