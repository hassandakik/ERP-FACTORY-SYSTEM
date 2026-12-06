// Extracted from ./TransporterStatement.tsx: state, queries and handlers for TransporterStatement.
import type { ClientErrorLike } from "@/lib/clientError";
import { getErrorDetails } from "@shared/errorUtils";
import { useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { monthAgo, today } from "./transporterstatement/utils";
import { TransporterStatementTransporterSelect } from "./TransporterStatementTransporterSelect";
import { useTransporterStatementData } from "./useTransporterStatementData";
import { useTransporterStatementPdfExport } from "./useTransporterStatementPdfExport";

export function useTransporterStatementModel() {
  const transporterStatementData = useTransporterStatementData();
  const {
    toast,
    isTester,
    isViewer,
    queryClient,
    formatDate,
    selectedAccountId,
    setSelectedAccountId,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    transporters,
    loadingTransporters,
    statement,
    loadingStatement,
    isFetching,
    statementError,
    statementErrorObj,
    handleSettingsSaved,
    handleDueDateSave,
    waSending,
    setWaSending,
    pdfExporting,
    setPdfExporting,
    stats,
  } = transporterStatementData;

  const transporterStatementPdfExport = useTransporterStatementPdfExport({
    transporters,
    selectedAccountId,
    statement,
    dateFrom,
    dateTo,
    stats,
    setPdfExporting,
    toast,
  });
  const { selectedTransporter, buildCapture, handleExportPDF } = transporterStatementPdfExport;

  // Send WhatsApp image
  const handleSendWhatsApp = useCallback(async () => {
    const el = buildCapture();
    if (!el) return;
    setWaSending(true);
    try {
      const html2canvas = (await import("html2canvas")).default;
      const canvas = await html2canvas(el, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: "#ffffff",
        logging: false,
        width: 1060,
        height: el.scrollHeight,
        windowWidth: 1060,
        windowHeight: el.scrollHeight,
      });
      document.body.removeChild(el);
      const imageBase64 = canvas.toDataURL("image/png");
      const response = await apiRequest("POST", `/api/transporter-statement/${selectedAccountId}/send-whatsapp`, {
        dateFrom,
        dateTo,
        imageBase64,
      });
      // apiRequest resolves to the Response; the recipient count is in its JSON body.
      const data = (await response.json().catch(() => ({}))) as { sent?: number };
      toast({ title: "WhatsApp sent", description: `Delivered to ${data?.sent ?? 0} recipient(s).` });
    } catch (err) {
      if (el.parentNode) document.body.removeChild(el);
      toast({ title: "WhatsApp failed", description: getErrorDetails(err).optionalMessage, variant: "destructive" });
    } finally {
      setWaSending(false);
    }
  }, [buildCapture, selectedAccountId, dateFrom, dateTo, toast, setWaSending]);

  // Reallocate mutation (FIFO)
  const reallocateMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/transporter-statement/${selectedAccountId}/reallocate`, {}),
    onSuccess: () => {
      toast({ title: "Allocations updated", description: "FIFO allocation has been re-run." });
      queryClient.invalidateQueries({
        queryKey: ["/api/transporter-statement", selectedAccountId, "statement"],
      });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Reallocation failed", description: err?.message, variant: "destructive" });
    },
  });

  // Print handler

  const closingBal = statement ? parseFloat(statement.closingBalance) : 0;

  const transporterControl = (
    <TransporterStatementTransporterSelect
      loadingTransporters={loadingTransporters}
      selectedAccountId={selectedAccountId}
      setSelectedAccountId={setSelectedAccountId}
      transporters={transporters}
    />
  );
  const customPeriodCount = Number(dateFrom !== monthAgo()) + Number(dateTo !== today());
  const resetPeriod = () => {
    setDateFrom(monthAgo());
    setDateTo(today());
  };

  return {
    isTester,
    isViewer,
    formatDate,
    selectedAccountId,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    statement,
    loadingStatement,
    isFetching,
    statementError,
    statementErrorObj,
    handleSettingsSaved,
    handleDueDateSave,
    waSending,
    pdfExporting,
    stats,
    selectedTransporter,
    handleExportPDF,
    handleSendWhatsApp,
    reallocateMutation,
    closingBal,
    statementFilterScope: transporterStatementData.statementFilterScope,
    transporterControl,
    customPeriodCount,
    resetPeriod,
  };
}

export type TransporterStatementModel = ReturnType<typeof useTransporterStatementModel>;
