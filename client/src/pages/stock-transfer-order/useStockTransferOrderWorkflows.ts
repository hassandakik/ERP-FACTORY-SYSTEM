import { formatDate } from "@/lib/format";
import { exportFileName } from "@/lib/exportFile";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  useStockTransferOrderRevisionAndImport,
  type UseStockTransferOrderWorkflowsInput,
} from "./useStockTransferOrderRevisionAndImport";
import { API } from "@/lib/api/endpoints";
import { STOCK_TRANSFER_PATHS } from "@/lib/api/stockTransferPaths";
import { toIsoLocalDate } from "@/lib/format";
import { saveStockTransferEdit } from "@/lib/stockTransferEdit";
import { transferOrderLine } from "./stockTransferOrderSubmit";
import { useSaveErrorText } from "@/hooks/use-save-error-text";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog, stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

export function useStockTransferOrderWorkflows({
  editVoucherId,
  existingTransfer,
  existingDescription,
  locations,
  stockItems,
  orderItems,
  setOrderItems,
  summaryData,
  destinationLocationId,
  transferDate,
  isOptional,
  revisionCount,
  validateOrder,
  setValidationErrors,
}: UseStockTransferOrderWorkflowsInput) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const {
    toast,
    navigate,
    setRevisionDialogOpen,
    revisionDialogOpen,
    revisionNote,
    setRevisionNote,
    setIsSavingRevision,
    isSavingRevision,
    setImportDialogOpen,
    importDialogOpen,
    importPreview,
    setImportPreview,
    importLoading,
    importFileRef,
    computeRevisionItems,
    downloadImportTemplate,
    handleImportFile,
  } = useStockTransferOrderRevisionAndImport({ existingTransfer, locations, stockItems, orderItems, summaryData });
  const refuse = (title: string, description: string) => toast({ title, description, variant: "destructive" });

  const applyImport = () => {
    const updated = [...orderItems];

    for (const row of importPreview) {
      if (row.status === "not_found") continue;
      const index = updated.findIndex((item) => item.stockItemId === row.stockItemId);
      if (index >= 0) {
        const newQty = updated[index].quantity + row.change;
        if (newQty <= 0) updated.splice(index, 1);
        else updated[index] = { ...updated[index], quantity: newQty };
        continue;
      }

      if (!row.stockItemId || row.newQty <= 0 || !row.sourceLocationId) continue;
      const stockItem = stockItems.find((item) => item.id === row.stockItemId);
      const availableQty = availableImportedStock(summaryData, row.stockItemId, row.sourceLocationId);

      updated.push({
        stockItemId: row.stockItemId,
        stockItemName: row.stockItemName,
        stockItemCode: stockItem?.code || "",
        uom: stockItem?.uom || "",
        sourceLocationId: row.sourceLocationId,
        sourceLocationName: row.sourceLocationName,
        quantity: row.newQty,
        availableQty,
        rate: 0,
      });
    }

    setOrderItems(updated);
    setImportDialogOpen(false);
    setImportPreview([]);
    toast({
      title: t("stock-transfer-order.importApplied"),
      description: updatedItemsText(importPreview),
    });
  };

  const exportPreviewExcel = async () => {
    const { utils, writeFile } = await import("@/lib/excelHelper");
    const workbook = utils.book_new();
    const worksheet = workbook.addWorksheet("Transfer Order");
    worksheet.addRow(["Item Name", "Qty"]);
    worksheet.getRow(1).font = { bold: true };

    for (const row of importPreview.filter((item) => item.newQty > 0 && item.status !== "not_found")) {
      worksheet.addRow([row.stockItemName, row.newQty]);
    }

    worksheet.getColumn(1).width = 36;
    worksheet.getColumn(2).width = 12;
    await writeFile(workbook, exportFileName("transfer order preview", "xlsx"));
  };

  const exportPreviewPDF = async () => {
    const { jsPDF } = await import("jspdf");
    const autoTable = (await import("jspdf-autotable")).default;
    const document = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    document.setFontSize(14);
    document.text("Transfer Order Preview", 14, 18);
    document.setFontSize(10);
    document.text(`Generated: ${formatDate(new Date())}`, 14, 25);

    const rows = importPreview
      .filter((row) => row.newQty > 0 && row.status !== "not_found")
      .map((row, index) => [index + 1, row.stockItemName, row.newQty]);
    autoTable(document, {
      startY: 30,
      head: [["#", "Item Name", "Qty"]],
      body: rows,
      styles: { fontSize: 9 },
      headStyles: { fillColor: [30, 30, 30] },
      columnStyles: {
        0: { cellWidth: 12 },
        2: { cellWidth: 20, halign: "right" },
      },
    });
    document.save(exportFileName("transfer order preview", "pdf"));
  };

  const handleSaveAsRevision = async () => {
    const errors = validateOrder();
    if (errors.length > 0) {
      setValidationErrors(errors);
      refuse(t("stock-transfer-order.cannotSave"), t("stock-transfer-order.pleaseFixValidationErrors"));
      return;
    }
    setRevisionDialogOpen(true);
  };

  const saveErrorText = useSaveErrorText();
  const confirmSaveAsRevision = async () => {
    const revisionItems = computeRevisionItems();
    if (revisionItems.length === 0) {
      refuse(t("stock-transfer-order.noChanges"), t("stock-transfer-order.noDifferencesFoundCompared"));
      setRevisionDialogOpen(false);
      return;
    }

    if (!destinationLocationId || !existingTransfer?.id || !editVoucherId) return;

    setIsSavingRevision(true);
    try {
      const nonZeroItems = orderItems.filter((item) => item.quantity > 0);
      const persistedDescription =
        existingTransfer.notes?.trim() ||
        existingDescription?.trim() ||
        `Stock Transfer Order - ${nonZeroItems.length} items`;

      if (nonZeroItems.length === 0) {
        refuse(t("stock-transfer-order.cannotSave"), t("stock-transfer-order.allItemsHaveBeen"));
        setRevisionDialogOpen(false);
        return;
      }

      if ("chargeLifecycleStatus" in existingTransfer && existingTransfer.chargeLifecycleStatus === "draft") {
        if (!isOptional || !("chargeRevision" in existingTransfer) || !existingTransfer.chargeRevision) {
          refuse(t("stock-transfer-order.cannotSave"), t("stock-transfer-order.restoreTheSavedCharges"));
          return;
        }
        await apiRequest("POST", STOCK_TRANSFER_PATHS.draftRevisions(existingTransfer.id), {
          voucherId: editVoucherId,
          chargeRevision: existingTransfer.chargeRevision,
          destinationLocationId,
          voucherDate: toIsoLocalDate(transferDate),
          note: revisionNote.trim() || null,
          items: revisionItems,
        });
      } else {
        await saveStockTransferEdit(apiRequest, {
          voucherId: editVoucherId,
          transferId: existingTransfer.id,
          header: {
            voucherDate: toIsoLocalDate(transferDate),
            description: persistedDescription,
            optional: isOptional,
          },
          lines: { destinationLocationId, notes: persistedDescription, items: nonZeroItems.map(transferOrderLine) },
        });
        await apiRequest("POST", STOCK_TRANSFER_PATHS.revisions(existingTransfer.id), {
          note: revisionNote.trim() || null,
          items: revisionItems,
        });
      }

      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockTransfers.root.path, editVoucherId] });
      void queryClient.invalidateQueries({
        queryKey: [API.stockTransfers.root.path, existingTransfer.id, "revisions"],
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/inventory-by-location"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/location-summary"] });
      setRevisionNote("");
      setRevisionDialogOpen(false);
      toast({
        title: t("stock-transfer-order.revisionSaved"),
        description: t("stock-transfer-order.revRecordedAndOrder", { value: String(revisionCount + 1) }),
      });
      navigate("/daybook");
    } catch (error) {
      const description =
        error instanceof Error
          ? saveErrorText(error, error.message)
          : stockTransferOrderText("stock-transfer-order.failedToSaveRevision");
      toast({ title: t("stock-transfer-order.saveFailed"), description, variant: "destructive" });
    } finally {
      setIsSavingRevision(false);
    }
  };

  return {
    revisionDialogOpen,
    setRevisionDialogOpen,
    revisionNote,
    setRevisionNote,
    isSavingRevision,
    importDialogOpen,
    setImportDialogOpen,
    importPreview,
    setImportPreview,
    importLoading,
    importFileRef,
    computeRevisionItems,
    downloadImportTemplate,
    handleImportFile,
    applyImport,
    exportPreviewExcel,
    exportPreviewPDF,
    handleSaveAsRevision,
    confirmSaveAsRevision,
  };
}

function availableImportedStock(
  summaryData: UseStockTransferOrderWorkflowsInput["summaryData"],
  stockItemId: number,
  sourceLocationId: number
) {
  let availableQty = 0;
  for (const group of summaryData?.stockGroups ?? []) {
    const summaryItem = group.items.find((item) => item.id === stockItemId);
    const locationData = summaryItem?.locationData[sourceLocationId];
    if (locationData) availableQty = locationData.quantity;
  }
  return availableQty;
}

function updatedItemsText(rows: readonly { status: string }[]) {
  const count = rows.filter((row) => row.status !== "not_found").length;
  return stockTransferOrderText("stock-transfer-order.itemsUpdatedCount", { count });
}
