// Extracted from ./useStockTransferFormModel.ts to keep that module under the source-size cap.
import { useEffect } from "react";
import { parseDateLocal } from "@/components/vouchers/PrintTemplate";
import type { StockTransferFormProps } from "../stocktransferform/types";
import { useFilteredTransferInventory, useTransferRateAutofill } from "./useTransferFormDerived";
import type { StockTransferLineItem } from "./transferFormTypes";
import { useStockTransferFormModelPart1Part1Part1 } from "./useStockTransferFormModelPart1Part1Part1";
import { useStockTransferFormModelPart1Part1Part2 } from "./useStockTransferFormModelPart1Part1Part2";

export function useStockTransferFormModelPart1Part1(props: StockTransferFormProps) {
  const { voucherIdToEdit, isPOS, posUser } = props;
  const step1Result = useStockTransferFormModelPart1Part1Part1(posUser, isPOS, voucherIdToEdit);
  const {
    toast,
    selectedCompany,
    modeApiRequest,
    modePrefix,
    formatAmount,
    setLocation,
    posLocationId,
    hydratedVoucherIdRef,
    lastKnownTransferIdRef,
    savingTransferRevisionRef,
    stockItems,
    locations,
    myLocations,
    posLocationName,
    voucherToEdit,
    stockTransferToEdit,
  } = step1Result;
  const step2Result = useStockTransferFormModelPart1Part1Part2(
    { stockTransferToEdit, lastKnownTransferIdRef, posLocationId, locations, posLocationName },
    isPOS
  );
  const {
    stableTransferId,
    transferRevisions,
    pendingTransferRevisions,
    stockTransferForm,
    transferFields,
    appendTransfer,
    replaceTransfer,
    removeTransfer,
    transferEntries,
    transferTotal,
    activeTransferRow,
    setActiveTransferRow,
    transferInventorySource,
    setTransferInventorySource,
    transferSearchTerm,
    setTransferSearchTerm,
    transferHighlightedIndex,
    setTransferHighlightedIndex,
    transferSourceSearchTerm,
    setTransferSourceSearchTerm,
    transferSourceHighlightedIndex,
    setTransferSourceHighlightedIndex,
    showSourceSidebar,
    setShowSourceSidebar,
    showItemSidebar,
    setShowItemSidebar,
    activeFieldType,
    setActiveFieldType,
    transferSidebarRef,
    transferFocusIdRef,
    posSelectedSourceId,
    setPosSelectedSourceId,
    posSelectedSourceName,
    transferRevisionDialogOpen,
    setTransferRevisionDialogOpen,
    transferRevisionNote,
    setTransferRevisionNote,
    isTransferSavingRevision,
    setIsTransferSavingRevision,
    transferRevisionsExpanded,
    setTransferRevisionsExpanded,
    approveRevisionTarget,
    setApproveRevisionTarget,
    transferQtyDraft,
    setTransferQtyDraft,
    importDialogOpen,
    setImportDialogOpen,
    posImportDialogOpen,
    setPosImportDialogOpen,
    importFile,
    setImportFile,
    importPreview,
    setImportPreview,
    importValidationResult,
    setImportValidationResult,
    importDestLocation,
    setImportDestLocation,
    importDate,
    setImportDate,
    importNotes,
    setImportNotes,
    importConfirmDialogOpen,
    setImportConfirmDialogOpen,
    importIsValidated,
    importHasErrors,
    importValidItemsCount,
    importTotalItemsCount,
    transferInventory,
  } = step2Result;
  const filteredTransferInventory = useFilteredTransferInventory(transferInventory, transferSearchTerm);

  useTransferRateAutofill(transferEntries, stockTransferForm);
  useEffect(() => {
    if (
      stockTransferToEdit &&
      stockTransferToEdit.items &&
      voucherToEdit &&
      typeof voucherToEdit.voucherDate === "string" &&
      voucherToEdit.voucherDate.trim().length > 0 &&
      locations.length > 0 &&
      stockItems.length > 0
    ) {
      if (hydratedVoucherIdRef.current === voucherIdToEdit) return;
      const formEntries = (stockTransferToEdit.items as StockTransferLineItem[]).map((item) => {
        const sourceLocation = locations.find((l) => l.id === item.sourceLocationId);
        const stockItem = stockItems.find((s) => s.id === item.stockItemId);
        return {
          sourceLocationId: item.sourceLocationId || 0,
          sourceLocationName: sourceLocation?.name || "",
          stockItemId: item.stockItemId || 0,
          stockItemCode: stockItem?.code || "",
          stockItemName: stockItem?.name || "",
          quantity: item.quantity || "0",
          rate: item.rate || "0",
        };
      });
      stockTransferForm.reset({
        voucherDate: voucherToEdit ? parseDateLocal(voucherToEdit.voucherDate) : new Date(),
        destinationLocationId: stockTransferToEdit.destinationLocationId || 0,
        entries:
          formEntries.length > 0
            ? formEntries
            : [
                {
                  sourceLocationId: 0,
                  sourceLocationName: "",
                  stockItemId: 0,
                  stockItemCode: "",
                  stockItemName: "",
                  quantity: "",
                  rate: "",
                },
              ],
        notes: stockTransferToEdit.notes || "",
        optional: voucherToEdit?.optional || false,
      });
      hydratedVoucherIdRef.current = voucherIdToEdit;
    }
  }, [stockTransferToEdit, voucherToEdit, locations, stockItems, stockTransferForm, hydratedVoucherIdRef]); // eslint-disable-line
  return {
    activeFieldType,
    activeTransferRow,
    appendTransfer,
    approveRevisionTarget,
    filteredTransferInventory,
    formatAmount,
    hydratedVoucherIdRef,
    importConfirmDialogOpen,
    importDate,
    importDestLocation,
    importDialogOpen,
    importFile,
    importHasErrors,
    importIsValidated,
    importNotes,
    importPreview,
    importTotalItemsCount,
    importValidItemsCount,
    importValidationResult,
    isPOS,
    isTransferSavingRevision,
    lastKnownTransferIdRef,
    locations,
    modeApiRequest,
    modePrefix,
    myLocations,
    pendingTransferRevisions,
    posImportDialogOpen,
    posLocationName,
    posSelectedSourceId,
    posSelectedSourceName,
    removeTransfer,
    replaceTransfer,
    savingTransferRevisionRef,
    selectedCompany,
    setActiveFieldType,
    setActiveTransferRow,
    setApproveRevisionTarget,
    setImportConfirmDialogOpen,
    setImportDate,
    setImportDestLocation,
    setImportDialogOpen,
    setImportFile,
    setImportNotes,
    setImportPreview,
    setImportValidationResult,
    setIsTransferSavingRevision,
    setLocation,
    setPosImportDialogOpen,
    setPosSelectedSourceId,
    setShowItemSidebar,
    setShowSourceSidebar,
    setTransferHighlightedIndex,
    setTransferInventorySource,
    setTransferQtyDraft,
    setTransferRevisionDialogOpen,
    setTransferRevisionNote,
    setTransferRevisionsExpanded,
    setTransferSearchTerm,
    setTransferSourceHighlightedIndex,
    setTransferSourceSearchTerm,
    showItemSidebar,
    showSourceSidebar,
    stableTransferId,
    stockItems,
    stockTransferForm,
    stockTransferToEdit,
    toast,
    transferEntries,
    transferFields,
    transferFocusIdRef,
    transferHighlightedIndex,
    transferInventory,
    transferInventorySource,
    transferQtyDraft,
    transferRevisionDialogOpen,
    transferRevisionNote,
    transferRevisions,
    transferRevisionsExpanded,
    transferSearchTerm,
    transferSidebarRef,
    transferSourceHighlightedIndex,
    transferSourceSearchTerm,
    transferTotal,
    voucherIdToEdit,
    voucherToEdit,
  };
}

export function useStockTransferFormModelPart1Part2({
  showItemSidebar,
  transferHighlightedIndex,
  transferSidebarRef,
}: Pick<
  Awaited<ReturnType<typeof useStockTransferFormModelPart1Part1>>,
  "showItemSidebar" | "transferHighlightedIndex" | "transferSidebarRef"
>) {
  useEffect(() => {
    if (showItemSidebar && transferSidebarRef.current) {
      const container = transferSidebarRef.current;
      const highlighted = container.querySelector(`[data-transfer-idx="${transferHighlightedIndex}"]`);
      if (highlighted) highlighted.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [transferHighlightedIndex, showItemSidebar, transferSidebarRef]);
  return {};
}
