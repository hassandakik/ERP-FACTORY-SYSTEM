// Extracted from ./useStockTransferFormModel.ts to keep that module under the source-size cap.
import { useEffect } from "react";
import { parseDateLocal } from "@/components/vouchers/PrintTemplate";
import { rememberHydratedVoucherVersion, sharedEditVersion } from "@/lib/voucherEditVersion";
import type { StockTransferFormProps } from "../stocktransferform/types";
import { useFilteredTransferInventory, useTransferRateAutofill } from "./useTransferFormDerived";
import type { StockTransferLineItem } from "./transferFormTypes";
import { useStockTransferFormQueries } from "./useStockTransferFormQueries";
import { useStockTransferFormEntryState } from "./useStockTransferFormEntryState";

type FormQueries = ReturnType<typeof useStockTransferFormQueries>;

function toFormEntry(
  item: StockTransferLineItem,
  locations: FormQueries["locations"],
  stockItems: FormQueries["stockItems"]
) {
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
}

export function useStockTransferFormState(props: StockTransferFormProps) {
  const { voucherIdToEdit, isPOS, posUser } = props;
  const queryState = useStockTransferFormQueries(posUser, isPOS, voucherIdToEdit);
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
  } = queryState;
  const entryState = useStockTransferFormEntryState(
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
  } = entryState;
  const filteredTransferInventory = useFilteredTransferInventory(transferInventory, transferSearchTerm);

  useTransferRateAutofill(transferEntries, stockTransferForm);
  useEffect(() => {
    const matchesStockTransferEditItems = () =>
      stockTransferToEdit &&
      stockTransferToEdit.items &&
      voucherToEdit &&
      typeof voucherToEdit.voucherDate === "string" &&
      voucherToEdit.voucherDate.trim().length > 0 &&
      locations.length > 0 &&
      stockItems.length > 0;
    if (matchesStockTransferEditItems()) {
      if (hydratedVoucherIdRef.current === voucherIdToEdit) return;
      const formEntries = (stockTransferToEdit.items as StockTransferLineItem[]).map((item) =>
        toFormEntry(item, locations, stockItems)
      );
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
      if (voucherIdToEdit) {
        const editVersion = sharedEditVersion(voucherToEdit, stockTransferToEdit);
        rememberHydratedVoucherVersion({ id: voucherIdToEdit, editVersion });
      }
    }
  }, [
    stockTransferToEdit,
    voucherToEdit,
    locations,
    stockItems,
    stockTransferForm,
    hydratedVoucherIdRef,
    voucherIdToEdit,
  ]);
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

export function useTransferSidebarScroll({
  showItemSidebar,
  transferHighlightedIndex,
  transferSidebarRef,
}: Pick<
  Awaited<ReturnType<typeof useStockTransferFormState>>,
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
