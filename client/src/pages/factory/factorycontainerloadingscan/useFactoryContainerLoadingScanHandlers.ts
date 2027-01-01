// Extracted from ./useFactoryContainerLoadingScanModel.ts to keep that module under the source-size cap.
import { type ChangeEvent, type KeyboardEvent, useCallback, useMemo, type Dispatch, type SetStateAction } from "react";
import { getErrorDetails } from "@shared/errorUtils";
import { summarizeLoadedBales } from "./loadedBales";
import { useProformaComparison } from "./useProformaComparison";
import { BALE_IMPORT_EMPTY_HINT, baleImportRowCount, parseBaleImportWorkbook } from "./baleImportFile";
import { useFactoryContainerLoadingScanData } from "./useFactoryContainerLoadingScanData";
import { useFactoryContainerLoadingScanMutations } from "./useFactoryContainerLoadingScanMutations";
import { useFactoryContainerLoadingScanStartActions } from "./useFactoryContainerLoadingScanStartActions";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

export function useFactoryContainerLoadingScanHandlers({
  addBaleMutation,
  bulkImportMutation,
  canCreateLoading,
  chosenProforma,
  createOrderMutation,
  customerId,
  ignoreProformaRef,
  importMode,
  importPreview,
  importRefNumbers,
  loadingNote,
  orderDate,
  orderDetail,
  orderId,
  pendingBypassBaleRef,
  pendingBypassOverloadRef,
  proformaCapacity,
  proformas,
  recordChanges,
  scanFlash,
  scanSubmissionInFlightRef,
  selectedLocationId,
  setExpandedGroups,
  setImportMode,
  setImportPreview,
  setImportRefNumbers,
  setPendingBypassBaleRef,
  setPendingBypassOverloadRef,
  setPendingOrders,
  setScanCode,
  setShowImportDialog,
  setShowPendingWarning,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactoryContainerLoadingScanData>> &
    Awaited<ReturnType<typeof useFactoryContainerLoadingScanMutations>>,
  | "addBaleMutation"
  | "bulkImportMutation"
  | "canCreateLoading"
  | "chosenProforma"
  | "createOrderMutation"
  | "customerId"
  | "ignoreProformaRef"
  | "importMode"
  | "importPreview"
  | "importRefNumbers"
  | "loadingNote"
  | "orderDate"
  | "orderDetail"
  | "orderId"
  | "pendingBypassBaleRef"
  | "pendingBypassOverloadRef"
  | "proformaCapacity"
  | "proformas"
  | "recordChanges"
  | "scanFlash"
  | "scanSubmissionInFlightRef"
  | "selectedLocationId"
  | "setExpandedGroups"
  | "setImportMode"
  | "setImportPreview"
  | "setImportRefNumbers"
  | "setPendingBypassBaleRef"
  | "setPendingBypassOverloadRef"
  | "setPendingOrders"
  | "setScanCode"
  | "setShowImportDialog"
  | "setShowPendingWarning"
  | "toast"
>) {
  const { handleStartLoading, startNewLoadingAnyway, downloadTemplate } = useFactoryContainerLoadingScanStartActions({
    canCreateLoading,
    chosenProforma,
    createOrderMutation,
    customerId,
    loadingNote,
    orderDate,
    selectedLocationId,
    setPendingOrders,
    setShowPendingWarning,
  });

  const submitScannedCode = useCallback(
    (code: string) => {
      if (!code.trim() || !orderId || !selectedLocationId || !recordChanges.allowed) return;

      // Hardware scanners can emit duplicate Enter events before React renders
      // mutation.isPending=true. Lock synchronously so one scan yields one POST.
      if (scanSubmissionInFlightRef.current || addBaleMutation.isPending) return;

      // Avoid posting into a stale/non-scannable loading from an old UI state.
      if (!orderDetail) return;
      const orderIsScannable =
        orderDetail.status === "DRAFT" ||
        orderDetail.status === "LOADING" ||
        (orderDetail.status === "PENDING_VERIFICATION" && !orderDetail.proformaIdUsed);
      if (!orderIsScannable) {
        toast({
          title: factoryLoadingText("factory-loading.loadingIsNoLonger"),
          description: factoryLoadingText("factory-loading.refreshOrReopenThe"),
          variant: "destructive",
        });
        return;
      }
      const trimmed = code.trim();
      // A fresh second scan of exactly the rejected code is the intended override.
      const isBypassProforma = pendingBypassBaleRef !== null && pendingBypassBaleRef === trimmed;
      const isBypassOverload = pendingBypassOverloadRef !== null && pendingBypassOverloadRef === trimmed;
      setPendingBypassBaleRef(null);
      setPendingBypassOverloadRef(null);
      scanSubmissionInFlightRef.current = true;
      const buildMutateInput = () => ({
        scanCode: trimmed,
        locationId: parseInt(selectedLocationId),
        // Ignore Proforma retains its original full-bypass behavior.
        allowBypassProforma: ignoreProformaRef.current ? true : isBypassProforma || undefined,
        allowBypassOverload: isBypassOverload || undefined,
      });
      addBaleMutation.mutate(buildMutateInput());
      return true;
    },
    [
      orderId,
      selectedLocationId,
      recordChanges.allowed,
      orderDetail,
      pendingBypassBaleRef,
      pendingBypassOverloadRef,
      addBaleMutation,
      toast,
      ignoreProformaRef,
      scanSubmissionInFlightRef,
      setPendingBypassBaleRef,
      setPendingBypassOverloadRef,
    ]
  );

  const handleScan = useHandleScan(submitScannedCode, setScanCode);

  const handleImportFile = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const result = await parseBaleImportWorkbook(evt.target?.result as ArrayBuffer);
          if (baleImportRowCount(result) === 0) {
            toast({
              title: factoryLoadingText("factory-loading.noValidRowsFound"),
              description: BALE_IMPORT_EMPTY_HINT[result.mode],
              variant: "destructive",
            });
            return;
          }
          setImportMode(result.mode);
          setImportRefNumbers(result.mode === "refNumber" ? result.refNumbers : []);
          setImportPreview(result.mode === "articleCode" ? result.rows : []);
          setShowImportDialog(true);
        } catch (err) {
          toast({
            title: factoryLoadingText("factory-loading.parseError"),
            description: getErrorDetails(err).message,
            variant: "destructive",
          });
        }
      };
      reader.readAsArrayBuffer(file);
      e.target.value = "";
    },
    [toast, setImportMode, setImportPreview, setImportRefNumbers, setShowImportDialog]
  );

  const toggleGroup = useCallback(
    (articleCode: string) => {
      setExpandedGroups((prev) => {
        const next = new Set(prev);
        if (next.has(articleCode)) next.delete(articleCode);
        else next.add(articleCode);
        return next;
      });
    },
    [setExpandedGroups]
  );

  const closeImportDialog = createCloseImportDialog({ setShowImportDialog, setImportPreview, setImportRefNumbers });

  const submitImport = () => {
    if (importMode === "refNumber") {
      bulkImportMutation.mutate({ mode: "refNumber", refNumbers: importRefNumbers });
    } else {
      bulkImportMutation.mutate({ mode: "articleCode", items: importPreview });
    }
  };

  const { bales, groupedBalesMap, orderedGroups, totalWeight, loadedByArticle } = useLoadedBaleSummary(
    orderDetail?.bales
  );

  const {
    stockCounts,
    stockLocationId,
    linkedProforma,
    proformaProgress,
    fulfilledCount,
    totalLines,
    remainingProformaBales,
    extraArticles,
  } = useProformaComparison({ proformaCapacity, proformas, orderDetail, selectedLocationId, loadedByArticle });

  const scanInputClass =
    scanFlash === "success"
      ? "ring-2 ring-success bg-success-soft transition-all"
      : scanFlash === "error"
        ? "ring-2 ring-destructive bg-destructive-soft transition-all"
        : "";
  return {
    bales,
    closeImportDialog,
    downloadTemplate,
    extraArticles,
    fulfilledCount,
    groupedBalesMap,
    handleImportFile,
    handleScan,
    handleStartLoading,
    linkedProforma,
    loadedByArticle,
    orderedGroups,
    proformaProgress,
    remainingProformaBales,
    scanInputClass,
    startNewLoadingAnyway,
    stockCounts,
    stockLocationId,
    submitImport,
    submitScannedCode,
    toggleGroup,
    totalLines,
    totalWeight,
  };
}

function useHandleScan(
  submitScannedCode: (code: string) => true | undefined,
  setScanCode: React.Dispatch<React.SetStateAction<string>>
) {
  return useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      if (event.repeat) return;
      // Read the live input rather than the previous React render. Consume
      // it immediately so an extra Enter cannot replay the rejected barcode.
      if (submitScannedCode(event.currentTarget.value)) {
        event.currentTarget.value = "";
        setScanCode("");
      }
    },
    [setScanCode, submitScannedCode]
  );
}

/** Groups and totals of the loaded bales, derived once per order response, not on every scan-field keystroke. */
function useLoadedBaleSummary<Bale extends Parameters<typeof summarizeLoadedBales>[0][number]>(
  orderBales: Bale[] | undefined
) {
  const bales = useMemo(() => orderBales || [], [orderBales]);
  const summary = useMemo(() => summarizeLoadedBales(bales), [bales]);
  return { bales, ...summary };
}

function createCloseImportDialog({
  setShowImportDialog,
  setImportPreview,
  setImportRefNumbers,
}: {
  setShowImportDialog: Dispatch<SetStateAction<boolean>>;
  setImportPreview: Dispatch<SetStateAction<{ articleCode: string; qty: number }[]>>;
  setImportRefNumbers: Dispatch<SetStateAction<string[]>>;
}) {
  return () => {
    setShowImportDialog(false);
    setImportPreview([]);
    setImportRefNumbers([]);
  };
}
