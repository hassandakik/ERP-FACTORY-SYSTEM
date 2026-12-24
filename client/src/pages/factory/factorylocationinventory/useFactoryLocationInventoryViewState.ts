import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./useFactoryLocationInventoryStockData.ts
import { useCallback, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { getApiRequest } from "@/lib/factoryApi";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { useLabelDesignColors } from "@/hooks/useLabelDesignColors";
import { usePrintAllRows } from "@/components/PrintAllRows";
import type { FactoryBaleProduct, FactoryProformaLine, Location, ProformaSelection, SortDir, SortField } from "./types";
import { useFactoryLocationReprint } from "./useFactoryLocationReprint";
import { useFactoryLocationInventoryViewQueries } from "./useFactoryLocationInventoryViewQueries";
import { API } from "@/lib/api/endpoints";

const useView = scopedHistoryViewState("factory-location");

/** The selected location is kept by ID and resolved from current company data, never a stale object. */
function useSelectedFactoryLocation(companyId: number | undefined) {
  const { data: locations = [], isLoading: locationsLoading } = useQuery<Location[]>({
    queryKey: companyQueryKey(API.locations.list.path, companyId),
    enabled: Boolean(companyId),
  });
  const [selectedLocationId, setSelectedLocationId] = useView<number | null>("selectedLocationId", null);
  const selectedLocation = locations.find((location) => location.id === selectedLocationId) ?? null;
  const setSelectedLocation = useCallback(
    (location: Location | null) => setSelectedLocationId(location?.id ?? null),
    [setSelectedLocationId]
  );
  return { locations, locationsLoading, selectedLocation, setSelectedLocation };
}

export function useFactoryLocationInventoryViewState() {
  const { colors } = useLabelDesignColors(true);
  const { selectedCompany } = useCompany();
  const { locations, locationsLoading, selectedLocation, setSelectedLocation } = useSelectedFactoryLocation(
    selectedCompany?.id
  );
  const [locationSearch, setLocationSearch] = useView("locationSearch", "");
  const [categoryFilter, setCategoryFilter] = useView<string[]>("categoryFilter", []);
  const [hiddenColumns, setHiddenColumns] = useView("hiddenColumns", new Set<string>());
  const [productSearch, setProductSearch] = useView("productSearch", "");
  const [prodSortField, setProdSortField] = useView<SortField>("prodSortField", "name");
  const [prodSortDir, setProdSortDir] = useView<SortDir>("prodSortDir", "asc");
  const [, navigate] = useLocation();
  const { formatAmount } = useCurrencyContext();
  const { toast } = useToast();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const recordChanges = useExistingRecordChangeAccess();
  const canCreateCustomer = recordChanges.canCreate("POST", API.factory.customers.path);
  const canCreateProforma = recordChanges.canCreate("POST", "/api/factory/customer-proformas/bulk");

  const [proformaMode, setProformaMode] = useState(false);
  const [showZeroStock, setShowZeroStock] = useView("showZeroStock", false);
  const [hideZeroAvailable, setHideZeroAvailable] = useView("hideZeroAvailable", true);
  const [selections, setSelections] = useState<Map<number, ProformaSelection>>(new Map());
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [proformaAutoSave, setProformaAutoSave] = useState<boolean>(() => {
    try {
      return localStorage.getItem("proforma-inventory-autosave") === "true";
    } catch {
      return false;
    }
  });
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSilentAutoSaveRef = useRef(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [proformaName, setProformaName] = useState("");
  const [proformaDestination, setProformaDestination] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [showCreateCustomer, setShowCreateCustomer] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [savedProformaId, setSavedProformaId] = useState<number | null>(null);

  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [renamingLocation, setRenamingLocation] = useState<Location | null>(null);
  const [renameInput, setRenameInput] = useState("");

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteProduct, setDeleteProduct] = useState<FactoryBaleProduct | null>(null);
  const [deleteQty, setDeleteQty] = useState(1);
  const [deleteSupervisorUser, setDeleteSupervisorUser] = useState("");
  const [deleteSupervisorPass, setDeleteSupervisorPass] = useState("");
  const [deleteReason, setDeleteReason] = useState("");

  const {
    reprintDialogOpen,
    setReprintDialogOpen,
    reprintProduct,
    setReprintProduct,
    reprintBales,
    setReprintBales,
    reprintLoading,
    reprintDesignPickerOpen,
    setReprintDesignPickerOpen,
    reprintPendingLabels,
    openBrowserReprintLabels,
    handleReprintProduct,
    handleDoPrint,
    canReprint,
  } = useFactoryLocationReprint(selectedLocation);

  const [editingProformaId, setEditingProformaId] = useState<number | null>(null);
  const [editProformaLines, setEditProformaLines] = useState<FactoryProformaLine[]>([]);
  const [editModeInitialized, setEditModeInitialized] = useState(false);

  const [overloadWarning, setOverloadWarning] = useState<{
    open: boolean;
    items: Array<{ articleCode: string; productName: string; requested: number; available: number }>;
    pendingFn: (() => void) | null;
  }>({ open: false, items: [], pendingFn: null });

  const { printRef, printingAll, handlePrint } = usePrintAllRows();

  const {
    myAccess,
    hideSellingPrice,
    hideAvgCost,
    inventoryData,
    inventoryLoading,
    bookInventoryData,
    bookInventoryLoading,
    bookInventoryError,
    refetchBookInventory,
    availableInventoryData,
    availableLoading,
    catalogBaleProducts,
    catalogReady,
  } = useFactoryLocationInventoryViewQueries({
    companyId: selectedCompany?.id,
    selectedLocation,
    proformaMode,
    showZeroStock,
  });
  const locationControls = { selectedLocation, setSelectedLocation, locationSearch, setLocationSearch };
  return {
    colors,
    ...locationControls,
    categoryFilter,
    setCategoryFilter,
    hiddenColumns,
    setHiddenColumns,
    productSearch,
    setProductSearch,
    prodSortField,
    setProdSortField,
    prodSortDir,
    setProdSortDir,
    navigate,
    printRef,
    formatAmount,
    toast,
    selectedCompany,
    modeApiRequest,
    recordChanges,
    canCreateCustomer,
    canCreateProforma,
    proformaMode,
    setProformaMode,
    showZeroStock,
    setShowZeroStock,
    hideZeroAvailable,
    setHideZeroAvailable,
    selections,
    setSelections,
    showSelectedOnly,
    setShowSelectedOnly,
    proformaAutoSave,
    setProformaAutoSave,
    autoSaveTimerRef,
    isSilentAutoSaveRef,
    finalizeOpen,
    setFinalizeOpen,
    selectedCustomerId,
    setSelectedCustomerId,
    proformaName,
    setProformaName,
    proformaDestination,
    setProformaDestination,
    customerSearch,
    setCustomerSearch,
    showCreateCustomer,
    setShowCreateCustomer,
    newCustomerName,
    setNewCustomerName,
    savedProformaId,
    setSavedProformaId,
    renameDialogOpen,
    setRenameDialogOpen,
    renamingLocation,
    setRenamingLocation,
    renameInput,
    setRenameInput,
    deleteDialogOpen,
    setDeleteDialogOpen,
    deleteProduct,
    setDeleteProduct,
    deleteQty,
    setDeleteQty,
    deleteSupervisorUser,
    setDeleteSupervisorUser,
    deleteSupervisorPass,
    setDeleteSupervisorPass,
    deleteReason,
    setDeleteReason,
    reprintDialogOpen,
    setReprintDialogOpen,
    reprintProduct,
    setReprintProduct,
    reprintBales,
    setReprintBales,
    reprintLoading,
    reprintDesignPickerOpen,
    setReprintDesignPickerOpen,
    reprintPendingLabels,
    openBrowserReprintLabels,
    handleReprintProduct,
    handleDoPrint,
    canReprint,
    editingProformaId,
    setEditingProformaId,
    editProformaLines,
    setEditProformaLines,
    editModeInitialized,
    setEditModeInitialized,
    overloadWarning,
    setOverloadWarning,
    handlePrint,
    printingAll,
    locations,
    locationsLoading,
    myAccess,
    hideSellingPrice,
    hideAvgCost,
    inventoryData,
    inventoryLoading,
    bookInventoryData,
    bookInventoryLoading,
    bookInventoryError,
    refetchBookInventory,
    availableInventoryData,
    availableLoading,
    catalogBaleProducts,
    catalogReady,
  };
}
