// Extracted from ./FactoryInvoiceLoadingScan.tsx to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { translateCameraScanMessage } from "@/i18n/mobileCameraScanTranslations";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useFactoryInvoiceLoadingScanData } from "./useFactoryInvoiceLoadingScanData";

export function useFactoryInvoiceLoadingScanState() {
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
    mutationFn: async (barcode: string) => {
      const res = await apiRequest("POST", `/api/factory/invoice-loading-sessions/${activeSessionId}/scan-bale`, {
        barcode,
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message);
      }
      return res.json();
    },
    onSuccess: (data, barcode) => {
      setScanInput("");
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/invoices/${invoiceId}/loading-summary`] });
      flashFeedback("success", `Scanned: ${data.bale?.referenceNumber || data.loadingBale?.baleReference}`);
      setCameraScanFeedback({
        type: "success",
        referenceNumber: data.bale?.referenceNumber || data.loadingBale?.baleReference || barcode,
        message: translateCameraScanMessage("invoiceSuccess", language),
      });
      setTimeout(() => scanRef.current?.focus(), 50);
    },
    onError: (err, barcode) => {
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
    },
  });

  const removeBaleFromSessionMutation = useMutation({
    mutationFn: async ({ sessionId, baleId }: { sessionId: number; baleId: number }) => {
      const res = await apiRequest("DELETE", `/api/factory/invoice-loading-sessions/${sessionId}/bales/${baleId}`);
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/invoices/${invoiceId}/loading-summary`] });
      toast({ title: "Removed", description: "Bale removed and returned to unloaded." });
    },
    onError: (err) => {
      toast({ title: "Remove failed", description: err.message, variant: "destructive" });
    },
  });

  const completeSessionMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/invoice-loading-sessions/${activeSessionId}/complete`);
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    onSuccess: () => {
      setActiveSessionId(null);
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/invoices/${invoiceId}/loading-summary`] });
      toast({ title: "Completed", description: "Loading session completed successfully." });
    },
    onError: (err) => {
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    },
  });

  const cancelSessionMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/invoice-loading-sessions/${activeSessionId}/cancel`);
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    onSuccess: () => {
      setActiveSessionId(null);
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/invoices/${invoiceId}/loading-summary`] });
      toast({ title: "Cancelled", description: "Loading session cancelled." });
    },
    onError: (err) => {
      toast({ title: "Cancel failed", description: err.message, variant: "destructive" });
    },
  });

  const createRemainingProformaMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/factory/invoices/${invoiceId}/create-remaining-proforma`);
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json() as Promise<{ proformaId: number; proformaName: string }>;
    },
    onSuccess: (data) => {
      toast({ title: "Proforma created", description: `"${data.proformaName}" is ready. Opening now…` });
      navigate(`/factory/sales/proformas/${data.proformaId}`);
    },
    onError: (err) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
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
