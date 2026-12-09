import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
import { getErrorDetails } from "@shared/errorUtils";
import { useState, useRef, useEffect } from "react";
import { useUpdateEffect } from "@/hooks/use-update-effect";
import { useLocation } from "@/contexts/LocationContext";
import { queryClient } from "@/lib/queryClient";
import { apiRequest } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import type {
  InventoryLocation as Location,
  StockGroupSummary,
  StockMovementItem,
  StockMovementMonth,
  StockMovementPeriod,
} from "./locationInventoryTypes";
import { API } from "@/lib/api/endpoints";

const useView = scopedHistoryViewState("erp-location-inventory");

function invalidateLocationCatalog(): void {
  queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
  // The full inventory query key already includes companyId — React Query
  // uses a different cache entry automatically when the company changes,
  // so no manual invalidation is needed here (it would only cause a
  // redundant 1.2 MB refetch for every company switch).
  queryClient.invalidateQueries({ queryKey: ["/api/stock-categories"] });
}

interface UseLocationInventoryStateParams {
  companyId: number | undefined;
  toast: (opts: { title: string; description?: string; variant?: "destructive" | "default" }) => void;
}

export function useLocationInventoryState({ companyId, toast }: UseLocationInventoryStateParams) {
  const { setSelectedLocation } = useLocation();
  const recordChanges = useExistingRecordChangeAccess();

  // ─── Main view state ──────────────────────────────────────────────────────
  const [selectedLocationLocal, setSelectedLocationLocal] = useState<Location | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<StockGroupSummary | null>(null);
  const [selectedRowIndex, setSelectedRowIndex] = useView<number>("selectedRowIndex", 0);
  const [viewAllItems, setViewAllItems] = useView<boolean>("viewAllItems", false);
  const [locationSearchTerm, setLocationSearchTerm] = useView("locationSearchTerm", "");
  const [groupSearchTerm, setGroupSearchTerm] = useView("groupSearchTerm", "");
  const [itemSearchTerm, setItemSearchTerm] = useView("itemSearchTerm", "");
  const [asOfDate, setAsOfDate] = useView<string>("asOfDate", "");
  const [fromDate, setFromDate] = useView<string>("fromDate", "");
  const [showNegativeStock, setShowNegativeStock] = useView("showNegativeStock", false);
  const [showZeroStock, setShowZeroStock] = useView("showZeroStock", false);
  const [negativeSearchTerm, setNegativeSearchTerm] = useView("negativeSearchTerm", "");
  const [showAllStock, setShowAllStock] = useView("showAllStock", false);
  const [allStockGroupFilter, setAllStockGroupFilter] = useView<string>("allStockGroupFilter", "");
  const [allStockSearchTerm, setAllStockSearchTerm] = useView("allStockSearchTerm", "");
  const [allStockLocationFilter, setAllStockLocationFilter] = useView<string>("allStockLocationFilter", "");
  const [allStockCategoryFilter, setAllStockCategoryFilter] = useView<string[]>("allStockCategoryFilter", []);
  const [itemCategoryFilter, setItemCategoryFilter] = useView<string[]>("itemCategoryFilter", []);
  const [groupCategoryFilter, setGroupCategoryFilter] = useView<string>("groupCategoryFilter", "");
  const tableRef = useRef<HTMLDivElement>(null);
  const [allStockSelectedRowIndex, setAllStockSelectedRowIndex] = useView<number>("allStockSelectedRowIndex", -1);
  const [stockMovementOpen, setStockMovementOpen] = useState(false);
  const [stockMovementItem, setStockMovementItem] = useState<StockMovementItem | null>(null);
  const [stockMovementPeriod, setStockMovementPeriod] = useState<StockMovementPeriod>(() =>
    getDefaultPeriodValue("this_month")
  );
  const [drillMonth, setDrillMonth] = useState<StockMovementMonth | null>(null);
  const allStockTableRef = useRef<HTMLDivElement>(null);

  // Keep the shared location context aligned with the Location Inventory page so
  // header-level actions can safely target the exact location currently open.
  useEffect(() => {
    setSelectedLocation(selectedLocationLocal);
  }, [selectedLocationLocal, setSelectedLocation]);

  // ─── Dialog state ─────────────────────────────────────────────────────────
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [archiveDialogOpen, setArchiveDialogOpen] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [renamingLocation, setRenamingLocation] = useState<Location | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const [renameDeductionInput, setRenameDeductionInput] = useState("");
  const [waGroupDialogOpen, setWaGroupDialogOpen] = useState(false);
  const [waGroupLocation, setWaGroupLocation] = useState<Location | null>(null);
  const [waGroupSearch, setWaGroupSearch] = useState("");
  const [waGroupSelectedId, setWaGroupSelectedId] = useState<string>("");
  const [createLocationOpen, setCreateLocationOpen] = useState(false);
  const [createLocationName, setCreateLocationName] = useState("");

  // ─── Company-change reset ─────────────────────────────────────────────────
  // Resets run only on an actual company switch, so a restored history visit keeps its browsing state.
  useUpdateEffect(() => {
    setSelectedLocationLocal(null);
    setSelectedGroup(null);
    setViewAllItems(false);
    setLocationSearchTerm("");
    setGroupSearchTerm("");
    setItemSearchTerm("");
  }, [companyId]);
  useEffect(() => invalidateLocationCatalog(), [companyId]);

  // ─── Dialog openers ───────────────────────────────────────────────────────
  const openRenameDialog = (loc: Location, e?: { stopPropagation: () => void }) => {
    e?.stopPropagation();
    setRenamingLocation(loc);
    setRenameInput(loc.name);
    setRenameDeductionInput(parseFloat(String(loc.supplierPartnerPayableDeductionPerQty ?? "0")).toString());
    setRenameDialogOpen(true);
  };

  const openWaGroupDialog = (loc: Location, e?: { stopPropagation: () => void }) => {
    e?.stopPropagation();
    setWaGroupLocation(loc);
    setWaGroupSelectedId(loc.whatsappGroupChatId ?? "");
    setWaGroupSearch("");
    setWaGroupDialogOpen(true);
  };

  // ─── Action handlers ──────────────────────────────────────────────────────
  const handleDeleteLocation = async () => {
    if (!selectedLocationLocal || !recordChanges.allowed) return;
    setIsDeleting(true);
    try {
      await apiRequest("DELETE", `/api/locations/${selectedLocationLocal.id}`);
      queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      toast({ title: "Location Deleted", description: `${selectedLocationLocal.name} deleted` });
      setSelectedLocationLocal(null);
      setDeleteDialogOpen(false);
    } catch (error) {
      toast({ title: "Delete Failed", description: getErrorDetails(error).message, variant: "destructive" });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleArchiveStockGroup = async () => {
    if (!selectedLocationLocal || !selectedGroup || !recordChanges.allowed) return;
    setIsArchiving(true);
    try {
      await apiRequest("POST", "/api/stock-group-archives", {
        locationId: selectedLocationLocal.id,
        stockGroupId: selectedGroup.groupId,
      });
      queryClient.invalidateQueries({ queryKey: [`/api/locations/${selectedLocationLocal.id}/inventory`] });
      toast({ title: "Stock Group Archived" });
      setSelectedGroup(null);
      setArchiveDialogOpen(false);
    } catch (error) {
      toast({ title: "Archive Failed", description: getErrorDetails(error).message, variant: "destructive" });
    } finally {
      setIsArchiving(false);
    }
  };

  const goBackToLocations = () => {
    setSelectedLocationLocal(null);
    setSelectedGroup(null);
    setViewAllItems(false);
    setGroupSearchTerm("");
    setItemSearchTerm("");
    setGroupCategoryFilter("");
  };

  return {
    // View state
    selectedLocationLocal,
    setSelectedLocationLocal,
    selectedGroup,
    setSelectedGroup,
    selectedRowIndex,
    setSelectedRowIndex,
    viewAllItems,
    setViewAllItems,
    locationSearchTerm,
    setLocationSearchTerm,
    groupSearchTerm,
    setGroupSearchTerm,
    itemSearchTerm,
    setItemSearchTerm,
    asOfDate,
    setAsOfDate,
    fromDate,
    setFromDate,
    showNegativeStock,
    setShowNegativeStock,
    showZeroStock,
    setShowZeroStock,
    negativeSearchTerm,
    setNegativeSearchTerm,
    showAllStock,
    setShowAllStock,
    allStockGroupFilter,
    setAllStockGroupFilter,
    allStockSearchTerm,
    setAllStockSearchTerm,
    allStockLocationFilter,
    setAllStockLocationFilter,
    allStockCategoryFilter,
    setAllStockCategoryFilter,
    itemCategoryFilter,
    setItemCategoryFilter,
    groupCategoryFilter,
    setGroupCategoryFilter,
    tableRef,
    allStockSelectedRowIndex,
    setAllStockSelectedRowIndex,
    stockMovementOpen,
    setStockMovementOpen,
    stockMovementItem,
    setStockMovementItem,
    stockMovementPeriod,
    setStockMovementPeriod,
    drillMonth,
    setDrillMonth,
    allStockTableRef,
    // Dialog state
    deleteDialogOpen,
    setDeleteDialogOpen,
    isDeleting,
    archiveDialogOpen,
    setArchiveDialogOpen,
    isArchiving,
    renameDialogOpen,
    setRenameDialogOpen,
    renamingLocation,
    renameInput,
    setRenameInput,
    renameDeductionInput,
    setRenameDeductionInput,
    waGroupDialogOpen,
    setWaGroupDialogOpen,
    waGroupLocation,
    waGroupSearch,
    setWaGroupSearch,
    waGroupSelectedId,
    setWaGroupSelectedId,
    createLocationOpen,
    setCreateLocationOpen,
    createLocationName,
    setCreateLocationName,
    // Handlers
    openRenameDialog,
    openWaGroupDialog,
    handleDeleteLocation,
    handleArchiveStockGroup,
    goBackToLocations,
    canChangeExistingRecords: recordChanges.allowed,
  };
}
