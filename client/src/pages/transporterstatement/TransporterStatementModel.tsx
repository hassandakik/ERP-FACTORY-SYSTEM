// Extracted from ./TransporterStatement.tsx: state, queries and handlers for TransporterStatement.
import { useSaveAction } from "@/hooks/use-save-action";
import { getErrorDetails } from "@shared/errorUtils";
import { useCallback } from "react";
import { apiRequest } from "@/lib/queryClient";
import { captureStatementCard } from "./captureStatementCard";
import { monthAgo, today } from "./utils";
import { TransporterStatementTransporterSelect } from "./TransporterStatementTransporterSelect";
import { useTransporterStatementData } from "./useTransporterStatementData";
import { useTransporterStatementPdfExport } from "./useTransporterStatementPdfExport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transporterstatementCatalog, transporterstatementText } from "@/i18n/catalog/transporterstatement";

export function useTransporterStatementModel() {
  const { t } = useModuleTranslation(transporterstatementCatalog);
  const transporterStatementData = useTransporterStatementData();
  const {
    toast,
    isTester,
    isViewer,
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
      const canvas = await captureStatementCard(el);
      document.body.removeChild(el);
      const imageBase64 = canvas.toDataURL("image/png");
      const response = await apiRequest("POST", `/api/transporter-statement/${selectedAccountId}/send-whatsapp`, {
        dateFrom,
        dateTo,
        imageBase64,
      });
      // apiRequest resolves to the Response; the recipient count is in its JSON body.
      const data = (await response.json().catch(() => ({}))) as { sent?: number };
      toast({
        title: transporterstatementText("transporterstatement.whatsappSent"),
        description: transporterstatementText("transporterstatement.deliveredToRecipientS", {
          sent: String(data?.sent ?? 0),
        }),
      });
    } catch (err) {
      if (el.parentNode) document.body.removeChild(el);
      toast({
        title: transporterstatementText("transporterstatement.whatsappFailed"),
        description: getErrorDetails(err).optionalMessage,
        variant: "destructive",
      });
    } finally {
      setWaSending(false);
    }
  }, [buildCapture, selectedAccountId, dateFrom, dateTo, toast, setWaSending]);

  // Reallocate mutation (FIFO)
  const reallocateMutation = useSaveAction({
    mutationFn: () => apiRequest("POST", `/api/transporter-statement/${selectedAccountId}/reallocate`, {}),
    invalidate: [["/api/transporter-statement", selectedAccountId, "statement"]],
    success: {
      title: t("transporterstatement.allocationsUpdated"),
      description: t("transporterstatement.fifoAllocationHasBeen"),
    },
    errorTitle: t("transporterstatement.reallocationFailed"),
  });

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
