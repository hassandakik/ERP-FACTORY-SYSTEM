import type { CameraScanFeedback } from "@/components/useMobileBarcodeScannerState";
import type { Dispatch, SetStateAction, RefObject } from "react";
// Extracted from ./FactoryInvoiceLoadingScan.tsx to keep that module under the source-size cap.
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
import { translateCameraScanMessage } from "@/i18n/mobileCameraScanTranslations";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { refreshLists } from "@/lib/refreshGroups";
import { useFactoryInvoiceLoadingScanData } from "./useFactoryInvoiceLoadingScanData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import type { ClientErrorLike } from "@/lib/clientError";

/**
 * Leaves a session that was just completed or cancelled. The summary read before
 * it was resumed still calls it open, and would resume it again, so it is dropped.
 */
function leaveClosedSession(invoiceId: number | null, setActiveSessionId: (id: number | null) => void) {
  const summaryKey = `/api/factory/invoices/${invoiceId}/loading-summary`;
  queryClient.removeQueries({ queryKey: [summaryKey, null], exact: true });
  setActiveSessionId(null);
  refreshLists([[summaryKey]]);
}

export function useFactoryInvoiceLoadingScanState() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const factoryInvoiceLoadingScanData = useFactoryInvoiceLoadingScanData();
  const {
    navigate,
    invoiceId,
    exportSessionExcel,
    language,
    formatDisplayDate,
    activeSessionId,
    setActiveSessionId,
    showStartForm,
    setShowStartForm,
    truckNo,
    setTruckNo,
    driverName,
    setDriverName,
    notes,
    setNotes,
    autosaveForm,
    scanInput,
    setScanInput,
    scanFlash,
    scanMessage,
    cameraScanFeedback,
    setCameraScanFeedback,
    scanRef,
    cancelDialogOpen,
    setCancelDialogOpen,
    completeDialogOpen,
    setCompleteDialogOpen,
    baleRefLine,
    setBaleRefLine,
    viewSessionId,
    setViewSessionId,
    summary,
    isLoading,
    isError,
    error,
    flashFeedback,
    createSessionMutation,
  } = factoryInvoiceLoadingScanData;

  const scanBaleMutation = useSaveAction({
    mutationFn: createScanBaleRequest({ activeSessionId }),
    invalidate: [[`/api/factory/invoices/${invoiceId}/loading-summary`]],
    onSaved: (data, barcode) => {
      setScanInput("");
      const reference = data.bale?.referenceNumber || data.loadingBale?.baleReference;
      flashFeedback("success", t("factory-loading.scanned2", { referenceNumber: String(reference) }));
      setCameraScanFeedback({
        type: "success",
        referenceNumber: reference || barcode,
        message: translateCameraScanMessage("invoiceSuccess", language),
      });
      setTimeout(() => scanRef.current?.focus(), 50);
    },
    // The scan line shows why a bale was refused.
    errorTitle: shownOnScreen,
    onFailed: createScanBaleOnError({ setScanInput, flashFeedback, setCameraScanFeedback, scanRef }),
  });

  const removeBaleFromSessionMutation = useSaveAction({
    mutationFn: async ({ sessionId, baleId }: { sessionId: number; baleId: number }) => {
      const res = await apiRequest("DELETE", `/api/factory/invoice-loading-sessions/${sessionId}/bales/${baleId}`);
      return res.json();
    },
    invalidate: [[`/api/factory/invoices/${invoiceId}/loading-summary`]],
    success: { title: t("factory-loading.removed"), description: t("factory-loading.baleRemovedAndReturned") },
    errorTitle: t("factory-loading.removeFailed"),
  });

  const completeSessionMutation = useSaveAction({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/invoice-loading-sessions/${activeSessionId}/complete`);
      return res.json();
    },
    success: {
      title: t("factory-loading.completed"),
      description: t("factory-loading.loadingSessionCompletedSuccess"),
    },
    onSaved: () => {
      leaveClosedSession(invoiceId, setActiveSessionId);
    },
    errorTitle: t("factory-loading.updateFailed"),
  });

  const cancelSessionMutation = useSaveAction({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/invoice-loading-sessions/${activeSessionId}/cancel`);
      return res.json();
    },
    success: { title: t("factory-loading.cancelled"), description: t("factory-loading.loadingSessionCancelled") },
    onSaved: () => {
      leaveClosedSession(invoiceId, setActiveSessionId);
    },
    errorTitle: t("factory-loading.cancelFailed"),
  });

  const createRemainingProformaMutation = useSaveAction({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/invoices/${invoiceId}/create-remaining-proforma`);
      return res.json() as Promise<{ proformaId: number; proformaName: string }>;
    },
    success: (data) => ({
      title: t("factory-loading.proformaCreated"),
      description: t("factory-loading.isReadyOpeningNow", { proformaName: String(data.proformaName) }),
    }),
    onSaved: (data) => {
      navigate(`/factory/sales/proformas/${data.proformaId}`);
    },
    errorTitle: t("factory-loading.saveFailed"),
  });

  const handleScan = (e: React.FormEvent) => {
    e.preventDefault();
    const code = scanInput.trim();
    if (!code) return;
    scanBaleMutation.mutate(code);
  };

  const currentSession = summary?.sessions.find((s) => s.id === activeSessionId);
  const currentBales = summary?.currentSessionBales || [];
  const isFullyLoaded = (summary?.totals.remaining ?? 1) <= 0;
  const show50Warning = currentBales.length >= 50;
  const pendingLines = summary?.lines.filter((l) => l.remaining > 0) ?? [];
  const doneLineCount = (summary?.lines.length ?? 0) - pendingLines.length;
  return {
    activeSessionId,
    autosaveForm,
    baleRefLine,
    cameraScanFeedback,
    cancelDialogOpen,
    cancelSessionMutation,
    completeDialogOpen,
    completeSessionMutation,
    createRemainingProformaMutation,
    createSessionMutation,
    currentBales,
    currentSession,
    doneLineCount,
    driverName,
    error,
    exportSessionExcel,
    formatDisplayDate,
    handleScan,
    invoiceId,
    isError,
    isFullyLoaded,
    isLoading,
    navigate,
    notes,
    pendingLines,
    removeBaleFromSessionMutation,
    scanBaleMutation,
    scanFlash,
    scanInput,
    scanMessage,
    scanRef,
    setActiveSessionId,
    setBaleRefLine,
    setCancelDialogOpen,
    setCompleteDialogOpen,
    setDriverName,
    setNotes,
    setScanInput,
    setShowStartForm,
    setTruckNo,
    setViewSessionId,
    show50Warning,
    showStartForm,
    summary,
    truckNo,
    viewSessionId,
  };
}

function createScanBaleRequest({ activeSessionId }: { activeSessionId: number | null }) {
  return async (barcode: string) => {
    const res = await apiRequest("POST", `/api/factory/invoice-loading-sessions/${activeSessionId}/scan-bale`, {
      barcode,
    });
    return res.json();
  };
}

function createScanBaleOnError({
  setScanInput,
  flashFeedback,
  setCameraScanFeedback,
  scanRef,
}: {
  setScanInput: Dispatch<SetStateAction<string>>;
  flashFeedback: (type: "success" | "error", msg: string) => void;
  setCameraScanFeedback: Dispatch<SetStateAction<CameraScanFeedback | null>>;
  scanRef: RefObject<HTMLInputElement | null>;
}) {
  return ({ message = "" }: ClientErrorLike, barcode: string) => {
    setScanInput("");
    flashFeedback("error", message);
    setCameraScanFeedback({
      type: /already (?:been )?(?:scanned|loaded|added|in)|reserved for another loading/i.test(message)
        ? "duplicate"
        : "error",
      referenceNumber: barcode,
      message,
    });
    setTimeout(() => scanRef.current?.focus(), 50);
  };
}
