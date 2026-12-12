// Extracted from ./FactoryLocationInventoryModel.tsx to keep that module under the source-size cap.
import {
  useFactoryLocationInventoryProformaActions,
  useFactoryLocationInventoryFinalizeDialog,
} from "./useFactoryLocationInventoryProformaActions";
import { useFactoryLocationInventoryData } from "./useFactoryLocationInventoryData";

export function useFactoryLocationInventoryProforma({
  activeInventoryData,
  autoSaveTimerRef,
  bulkCreateMutation,
  canCreateProforma,
  customerSearch,
  customers,
  editModeInitialized,
  editingProformaId,
  filteredProducts,
  isSilentAutoSaveRef,
  proformaAutoSave,
  proformaDestination,
  proformaMode,
  proformaName,
  recordChanges,
  replaceLinesMutation,
  savedProformaId,
  selectedCustomerId,
  selections,
  setFinalizeOpen,
  setOverloadWarning,
  setProformaAutoSave,
  setProformaDestination,
  setProformaMode,
  setProformaName,
  setSavedProformaId,
  setSelectedCustomerId,
  setSelections,
  setShowSelectedOnly,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactoryLocationInventoryData>>,
  | "activeInventoryData"
  | "autoSaveTimerRef"
  | "bulkCreateMutation"
  | "canCreateProforma"
  | "customerSearch"
  | "customers"
  | "editModeInitialized"
  | "editingProformaId"
  | "filteredProducts"
  | "isSilentAutoSaveRef"
  | "proformaAutoSave"
  | "proformaDestination"
  | "proformaMode"
  | "proformaName"
  | "recordChanges"
  | "replaceLinesMutation"
  | "savedProformaId"
  | "selectedCustomerId"
  | "selections"
  | "setFinalizeOpen"
  | "setOverloadWarning"
  | "setProformaAutoSave"
  | "setProformaDestination"
  | "setProformaMode"
  | "setProformaName"
  | "setSavedProformaId"
  | "setSelectedCustomerId"
  | "setSelections"
  | "setShowSelectedOnly"
  | "toast"
>) {
  const {
    applyProductionPrices,
    applySellingPrices,
    deselectAllVisible,
    grandTotal,
    handleExportExcel,
    handleExportPdf,
    handleFinalize,
    handleSaveProforma,
    removeFromFinalize,
    selectedItems,
    toggleProformaAutoSave,
    toggleSelection,
    totalSelectedBales,
    totalSelectedKg,
    updateFinalizePrice,
    updateFinalizeQty,
    updateSelectionPrice,
    updateSelectionQty,
  } = useFactoryLocationInventoryProformaActions({
    activeInventoryData,
    autoSaveTimerRef,
    bulkCreateMutation,
    canCreateProforma,
    editModeInitialized,
    editingProformaId,
    filteredProducts,
    isSilentAutoSaveRef,
    proformaAutoSave,
    proformaDestination,
    proformaMode,
    proformaName,
    recordChanges,
    replaceLinesMutation,
    savedProformaId,
    selectedCustomerId,
    selections,
    setFinalizeOpen,
    setOverloadWarning,
    setProformaAutoSave,
    setSavedProformaId,
    setSelections,
    setShowSelectedOnly,
    toast,
  });
  const { filteredCustomers, fmt, handleCloseFinalizeDialog } = useFactoryLocationInventoryFinalizeDialog({
    customerSearch,
    customers,
    savedProformaId,
    setFinalizeOpen,
    setProformaDestination,
    setProformaMode,
    setProformaName,
    setSavedProformaId,
    setSelectedCustomerId,
    setSelections,
  });
  return {
    applyProductionPrices,
    applySellingPrices,
    deselectAllVisible,
    filteredCustomers,
    fmt,
    grandTotal,
    handleCloseFinalizeDialog,
    handleExportExcel,
    handleExportPdf,
    handleFinalize,
    handleSaveProforma,
    removeFromFinalize,
    selectedItems,
    toggleProformaAutoSave,
    toggleSelection,
    totalSelectedBales,
    totalSelectedKg,
    updateFinalizePrice,
    updateFinalizeQty,
    updateSelectionPrice,
    updateSelectionQty,
  };
}
