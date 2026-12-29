// Extracted from ./useSupplierProfitCheckModel.tsx to keep that module under the source-size cap.
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog } from "@/i18n/catalog/supplierprofitcheck";
import { useSaveAction } from "@/hooks/use-save-action";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest } from "@/lib/queryClient";
import { useSupplierProfitCheckContext } from "./useSupplierProfitCheckContext";
import {
  useSupplierProfitCheckInputs,
  type ProfitSourceType,
  type SellPriceSource,
} from "./useSupplierProfitCheckInputs";
export {
  errorMessage,
  type SupplierOption,
  type StockGroupOption,
  type ProformaOption,
  type ImportedPriceRow,
  type ImportPreview,
  type SaveProformaResult,
  type ProfitSourceType,
  type SellPriceSource,
} from "./useSupplierProfitCheckInputs";

/** Saves a price typed over the purchase or average price of one item. */
function useSaveOverride(recordChanges: ReturnType<typeof useExistingRecordChangeAccess>) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  return useSaveAction({
    mutationFn: async (payload: { supplierId: number; stockItemId: number; poPrice?: number; avgPrice?: number }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await apiRequest("PUT", "/api/supplier-profit-check/po-overrides", payload);
      return response.json();
    },
    errorTitle: t("supplierprofitcheck.failedToSavePrice"),
  });
}

export function useSupplierProfitCheckState() {
  const context = useSupplierProfitCheckContext();
  const { selectedCompany, toast } = context;
  const recordChanges = useExistingRecordChangeAccess();
  const queryClient = useQueryClient();
  const companyId = selectedCompany?.id;

  const [supplierId, setSupplierId] = useState("");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>({ fromDate: "", toDate: "", preset: "all_time" });
  const [sourceType, setSourceType] = useState<ProfitSourceType>("all");
  const [proformaId, setProformaId] = useState("");
  const [otwContainerIds, setOtwContainerIds] = useState<number[]>([]);
  const [sellPriceSource, setSellPriceSource] = useState<SellPriceSource>("avg");
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const inputs = useSupplierProfitCheckInputs(
    { toast },
    companyId,
    supplierId,
    recordChanges,
    queryClient,
    sourceType,
    proformaId,
    otwContainerIds,
    periodFilter,
    sellPriceSource,
    selectedLocationId
  );
  const {
    manualPoPrices,
    setManualPoPrices,
    manualAvgPrices,
    setManualAvgPrices,
    freight,
    setFreight,
    duties,
    setDuties,
    otherCharges,
    setOtherCharges,
    surcharge,
    setSurcharge,
    colVisibility,
    setColVisibility,
    showColPicker,
    setShowColPicker,
    showStatusPicker,
    setShowStatusPicker,
    qtyMap,
    setQtyMap,
    search,
    setSearch,
    activeStatuses,
    setActiveStatuses,
    savedProforma,
    setSavedProforma,
    showConfirmModal,
    setShowConfirmModal,
    isSaving,
    setIsSaving,
    proformaRef,
    setProformaRef,
    proformaNotes,
    setProformaNotes,
    showAddItemDialog,
    setShowAddItemDialog,
    autosaveStatus,
    setAutosaveStatus,
    qtyVersion,
    setQtyVersion,
    autosaveTimerRef,
    showImportDialog,
    setShowImportDialog,
    importedRows,
    setImportedRows,
    importParsed,
    setImportParsed,
    importPreview,
    setImportPreview,
    importLoading,
    setImportLoading,
    importFileRef,
    suppliers,
    stockGroups,
    selectedSupplier,
    linkStockGroupMutation,
    proformas,
    locationGroups,
    otwContainers,
    isLoadingOtw,
    queryEnabled,
    rows,
    isLoading,
    overridesData,
  } = inputs;

  useEffect(() => {
    const initialPo: Record<number, string> = {};
    const initialAverage: Record<number, string> = {};
    for (const override of overridesData ?? []) {
      if (override.poPrice != null)
        initialPo[override.stockItemId] = String(parseFloat(parseFloat(String(override.poPrice)).toFixed(2)));
      if (override.avgPrice != null)
        initialAverage[override.stockItemId] = String(parseFloat(parseFloat(String(override.avgPrice)).toFixed(2)));
    }
    setManualPoPrices(initialPo);
    setManualAvgPrices(initialAverage);
  }, [overridesData, setManualPoPrices, setManualAvgPrices]);

  useEffect(() => {
    if (sellPriceSource === "location_group" && locationGroups.length > 0 && !selectedLocationId)
      setSelectedLocationId(String(locationGroups[0].id));
  }, [locationGroups, sellPriceSource, selectedLocationId, setSelectedLocationId]);

  const saveOverrideMutation = useSaveOverride(recordChanges);
  return {
    activeStatuses,
    autosaveStatus,
    autosaveTimerRef,
    colVisibility,
    duties,
    freight,
    importFileRef,
    importLoading,
    importParsed,
    importPreview,
    importedRows,
    isLoading,
    isLoadingOtw,
    isSaving,
    linkStockGroupMutation,
    locationGroups,
    manualAvgPrices,
    manualPoPrices,
    otherCharges,
    otwContainerIds,
    otwContainers,
    periodFilter,
    proformaId,
    proformaNotes,
    proformaRef,
    proformas,
    qtyMap,
    qtyVersion,
    queryClient,
    queryEnabled,
    recordChanges,
    rows,
    saveOverrideMutation,
    savedProforma,
    search,
    selectedLocationId,
    selectedSupplier,
    sellPriceSource,
    setActiveStatuses,
    setAutosaveStatus,
    setColVisibility,
    setDuties,
    setFreight,
    setImportLoading,
    setImportParsed,
    setImportPreview,
    setImportedRows,
    setIsSaving,
    setManualAvgPrices,
    setManualPoPrices,
    setOtherCharges,
    setOtwContainerIds,
    setPeriodFilter,
    setProformaId,
    setProformaNotes,
    setProformaRef,
    setQtyMap,
    setQtyVersion,
    setSavedProforma,
    setSearch,
    setSelectedLocationId,
    setSellPriceSource,
    setShowAddItemDialog,
    setShowColPicker,
    setShowConfirmModal,
    setShowImportDialog,
    setShowStatusPicker,
    setSourceType,
    setSupplierId,
    setSurcharge,
    showAddItemDialog,
    showColPicker,
    showConfirmModal,
    showImportDialog,
    showStatusPicker,
    sourceType,
    stockGroups,
    supplierId,
    suppliers,
    surcharge,
    toast,
  };
}
