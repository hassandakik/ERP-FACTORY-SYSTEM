// Extracted from ./FactoryLocationInventoryModel.tsx to keep that module under the source-size cap.
import { useEffect, useEffectEvent } from "react";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { downloadFactoryPdf } from "../shared/downloadFactoryPdf";
import { useFactoryLocationInventoryState } from "./useFactoryLocationInventoryState";
import { useFactoryLocationInventoryActions } from "./useFactoryLocationInventoryActions";
import { useFactoryLocationInventorySelection } from "./useFactoryLocationInventorySelection";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

export function useFactoryLocationInventoryProformaActions({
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
}: Pick<
  Awaited<ReturnType<typeof useFactoryLocationInventoryState>> &
    Awaited<ReturnType<typeof useFactoryLocationInventoryActions>>,
  | "activeInventoryData"
  | "autoSaveTimerRef"
  | "bulkCreateMutation"
  | "canCreateProforma"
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
  | "setSavedProformaId"
  | "setSelections"
  | "setShowSelectedOnly"
  | "toast"
>) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const {
    deselectAllVisible,
    toggleSelection,
    updateSelectionQty,
    updateSelectionPrice,
    applySellingPrices,
    applyProductionPrices,
    updateFinalizePrice,
    updateFinalizeQty,
    removeFromFinalize,
    selectedItems,
    grandTotal,
    totalSelectedBales,
    totalSelectedKg,
    getOverloadedItems,
    handleFinalize,
    doSaveProforma,
  } = useFactoryLocationInventorySelection({
    activeInventoryData,
    bulkCreateMutation,
    canCreateProforma,
    editingProformaId,
    filteredProducts,
    proformaDestination,
    proformaName,
    recordChanges,
    replaceLinesMutation,
    selectedCustomerId,
    selections,
    setFinalizeOpen,
    setOverloadWarning,
    setSavedProformaId,
    setSelections,
    setShowSelectedOnly,
    toast,
  });

  const handleSaveProforma = () => {
    if (!selectedCustomerId) {
      toast({ title: t("factory-stock.selectACustomer"), variant: "destructive" });
      return;
    }
    if (!proformaName.trim()) {
      toast({ title: t("factory-stock.enterAProformaName"), variant: "destructive" });
      return;
    }
    if (!editingProformaId && !proformaDestination.trim()) {
      toast({ title: t("factory-stock.enterADestination"), variant: "destructive" });
      return;
    }
    const overloaded = getOverloadedItems();
    if (overloaded.length > 0) {
      setOverloadWarning({ open: true, items: overloaded, pendingFn: doSaveProforma });
      return;
    }
    doSaveProforma();
  };

  const toggleProformaAutoSave = () => {
    const next = !proformaAutoSave;
    setProformaAutoSave(next);
    try {
      localStorage.setItem("proforma-inventory-autosave", String(next));
    } catch {
      // Storage is unavailable in private mode and can throw on quota; the value is a convenience, not state we need.
    }
    if (!next && autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  };

  // The timer reads the latest save function; only these inputs reschedule it.
  const autoSaveProforma = useEffectEvent(() => {
    isSilentAutoSaveRef.current = true;
    doSaveProforma();
    autoSaveTimerRef.current = null;
  });
  useEffect(() => {
    if (!proformaAutoSave || !proformaMode || !editingProformaId || selections.size === 0 || !editModeInitialized)
      return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => autoSaveProforma(), 2000);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [proformaAutoSave, proformaMode, editingProformaId, selections, editModeInitialized, autoSaveTimerRef]);

  const handleExportExcel = async () => {
    if (!savedProformaId) return;
    await downloadProformaExcel(savedProformaId, proformaName, toast);
  };

  const handleExportPdf = async () => {
    if (!savedProformaId) return;
    await downloadFactoryPdf(
      `/api/factory/customer-proformas/${savedProformaId}/export/pdf`,
      `proforma ${proformaName || savedProformaId}`,
      toast
    );
  };
  return {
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
  };
}

export function useFactoryLocationInventoryFinalizeDialog({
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
}: Pick<
  Awaited<ReturnType<typeof useFactoryLocationInventoryState>>,
  | "customerSearch"
  | "customers"
  | "savedProformaId"
  | "setFinalizeOpen"
  | "setProformaDestination"
  | "setProformaMode"
  | "setProformaName"
  | "setSavedProformaId"
  | "setSelectedCustomerId"
  | "setSelections"
>) {
  const handleCloseFinalizeDialog = () => {
    setFinalizeOpen(false);
    if (savedProformaId) {
      setProformaMode(false);
      setSelections(new Map());
      setSavedProformaId(null);
      setProformaName("");
      setProformaDestination("");
      setSelectedCustomerId("");
    }
  };

  const filteredCustomers = customers.filter((c) => c.legalName.toLowerCase().includes(customerSearch.toLowerCase()));

  const fmt = (n: number | null | undefined) => {
    if (n == null || isNaN(n)) return "0";
    return formatNumber(n, { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
  };
  return { filteredCustomers, fmt, handleCloseFinalizeDialog };
}

/** Downloads the saved proforma as Excel; a failure is shown to the user. */
async function downloadProformaExcel(
  savedProformaId: number,
  proformaName: string,
  toast: Awaited<ReturnType<typeof useFactoryLocationInventoryState>>["toast"]
) {
  try {
    await downloadFromUrl(`/api/factory/customer-proformas/${savedProformaId}/export/excel`, {
      fileName: exportFileName(`proforma ${proformaName || savedProformaId}`, "xlsx"),
    });
  } catch (error) {
    toast({
      title: factoryStockText("factory-stock.exportFailed"),
      description: error instanceof Error ? error.message : factoryStockText("factory-stock.pleaseTryAgain"),
      variant: "destructive",
    });
  }
}
