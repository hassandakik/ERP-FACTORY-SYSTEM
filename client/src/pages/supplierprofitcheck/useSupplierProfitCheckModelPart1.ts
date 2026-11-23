// Extracted from ./useSupplierProfitCheckModel.tsx to keep that module under the source-size cap.
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest } from "@/lib/queryClient";
import { useSupplierProfitCheckModelPart1Part1 } from "./useSupplierProfitCheckModelPart1Part1";
import {
  useSupplierProfitCheckModelPart1Part2,
  type ProfitSourceType,
  type SellPriceSource,
} from "./useSupplierProfitCheckModelPart1Part2";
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
} from "./useSupplierProfitCheckModelPart1Part2";

export function useSupplierProfitCheckModelPart1() {
  const step1Result = useSupplierProfitCheckModelPart1Part1();
  const { selectedCompany, toast } = step1Result;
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
  const step2Result = useSupplierProfitCheckModelPart1Part2(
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
    newItemCode,
    setNewItemCode,
    newItemName,
    setNewItemName,
    newItemGroupId,
    setNewItemGroupId,
    newItemDubaiPrice,
    setNewItemDubaiPrice,
    newItemAvgSell,
    setNewItemAvgSell,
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
  } = step2Result;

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
  }, [locationGroups, sellPriceSource]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveOverrideMutation = useMutation({
    mutationFn: async (payload: { supplierId: number; stockItemId: number; poPrice?: number; avgPrice?: number }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await apiRequest("PUT", "/api/supplier-profit-check/po-overrides", payload);
      return response.json();
    },
  });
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
    newItemAvgSell,
    newItemCode,
    newItemDubaiPrice,
    newItemGroupId,
    newItemName,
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
    setNewItemAvgSell,
    setNewItemCode,
    setNewItemDubaiPrice,
    setNewItemGroupId,
    setNewItemName,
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
