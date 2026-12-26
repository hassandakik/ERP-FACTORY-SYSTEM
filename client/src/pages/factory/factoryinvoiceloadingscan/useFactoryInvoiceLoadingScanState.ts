import type { CameraScanFeedback } from "@/components/useMobileBarcodeScannerState";
import type { Dispatch, SetStateAction, RefObject } from "react";
// Extracted from ./FactoryInvoiceLoadingScan.tsx to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { translateCameraScanMessage } from "@/i18n/mobileCameraScanTranslations";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useFactoryInvoiceLoadingScanData } from "./useFactoryInvoiceLoadingScanData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { saveErrorToast } from "@/lib/saveErrorToast";

/**
 * Leaves a session that was just completed or cancelled. The summary read before
 * it was resumed still calls it open, and would resume it again, so it is dropped.
 */
function leaveClosedSession(invoiceId: number | null, setActiveSessionId: (id: number | null) => void) {
  const summaryKey = `/api/factory/invoices/${invoiceId}/loading-summary`;
  queryClient.removeQueries({ queryKey: [summaryKey, null], exact: true });
  setActiveSessionId(null);
  void queryClient.invalidateQueries({ queryKey: [summaryKey] });
}

export function useFactoryInvoiceLoadingScanState() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const factoryInvoiceLoadingScanData = useFactoryInvoiceLoadingScanData();
  const {
    navigate,
    invoiceId,
    toast,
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

  const scanBaleMutation = useMutation({
    mutationFn: createScanBaleRequest({ activeSessionId }),
    onSuccess: (data, barcode) => {
      setScanInput("");
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/invoices/${invoiceId}/loading-summary`] });
      flashFeedback(
        "success",
        t("factory-loading.scanned2", {
          referenceNumber: String(data.bale?.referenceNumber || data.loadingBale?.baleReference),
        })
      );
      setCameraScanFeedback({
        type: "success",
        referenceNumber: data.bale?.referenceNumber || data.loadingBale?.baleReference || barcode,
        message: translateCameraScanMessage("invoiceSuccess", language),
      });
      setTimeout(() => scanRef.current?.focus(), 50);
    },
    onError: createScanBaleOnError({ setScanInput, flashFeedback, setCameraScanFeedback, scanRef }),
  });

  const removeBaleFromSessionMutation = useMutation({
    mutationFn: async ({ sessionId, baleId }: { sessionId: number; baleId: number }) => {
      const res = await apiRequest("DELETE", `/api/factory/invoice-loading-sessions/${sessionId}/bales/${baleId}`);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/invoices/${invoiceId}/loading-summary`] });
      toast({ title: t("factory-loading.removed"), description: t("factory-loading.baleRemovedAndReturned") });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.removeFailed") }),
  });

  const completeSessionMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/invoice-loading-sessions/${activeSessionId}/complete`);
      return res.json();
    },
    onSuccess: () => {
      leaveClosedSession(invoiceId, setActiveSessionId);
      toast({
        title: t("factory-loading.completed"),
        description: t("factory-loading.loadingSessionCompletedSuccess"),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.updateFailed") }),
  });

  const cancelSessionMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/invoice-loading-sessions/${activeSessionId}/cancel`);
      return res.json();
    },
    onSuccess: () => {
      leaveClosedSession(invoiceId, setActiveSessionId);
      toast({ title: t("factory-loading.cancelled"), description: t("factory-loading.loadingSessionCancelled") });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.cancelFailed") }),
  });

  const createRemainingProformaMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/invoices/${invoiceId}/create-remaining-proforma`);
      return res.json() as Promise<{ proformaId: number; proformaName: string }>;
    },
    onSuccess: (data) => {
      toast({
        title: t("factory-loading.proformaCreated"),
        description: t("factory-loading.isReadyOpeningNow", { proformaName: String(data.proformaName) }),
      });
      navigate(`/factory/sales/proformas/${data.proformaId}`);
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.saveFailed") }),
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
  return (err: Error, barcode: string) => {
    setScanInput("");
    flashFeedback("error", err.message);
    setCameraScanFeedback({
      type: /already (?:been )?(?:scanned|loaded|added|in)|reserved for another loading/i.test(err.message)
        ? "duplicate"
        : "error",
      referenceNumber: barcode,
      message: err.message,
    });
    setTimeout(() => scanRef.current?.focus(), 50);
  };
}
