// Browsing state of the Location Inventory page: filters, period and the open location/group.
import { useCallback, useEffect, useState } from "react";
import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
import { useUpdateEffect } from "@/hooks/use-update-effect";
import { useLocation } from "@/contexts/LocationContext";
import { queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { LOCATION_INVENTORY_PATHS as PATHS } from "@/lib/api/locationInventoryReads";
import type { InventoryLocation, StockGroupSummary } from "./locationInventoryTypes";
import type { LocationPeriod, LocationSelection, LocationStockFilters } from "./locationInventoryFeatureTypes";

/** History-visit browsing state shared by every Location Inventory hook and view. */
export const useLocationInventoryView = scopedHistoryViewState("erp-location-inventory");

function invalidateLocationCatalog(): void {
  void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
  // The full inventory query key already includes companyId — React Query
  // uses a different cache entry automatically when the company changes,
  // so no manual invalidation is needed here (it would only cause a
  // redundant 1.2 MB refetch for every company switch).
  void queryClient.invalidateQueries({ queryKey: [PATHS.stockCategories] });
}

export function useLocationStockFilters(): LocationStockFilters {
  const [groupSearchTerm, setGroupSearchTerm] = useLocationInventoryView("groupSearchTerm", "");
  const [groupCategoryFilter, setGroupCategoryFilter] = useLocationInventoryView<string>("groupCategoryFilter", "");
  const [itemSearchTerm, setItemSearchTerm] = useLocationInventoryView("itemSearchTerm", "");
  const [itemCategoryFilter, setItemCategoryFilter] = useLocationInventoryView<string[]>("itemCategoryFilter", []);
  const [selectedRowIndex, setSelectedRowIndex] = useLocationInventoryView<number>("selectedRowIndex", 0);
  return {
    groupSearchTerm,
    setGroupSearchTerm,
    groupCategoryFilter,
    setGroupCategoryFilter,
    itemSearchTerm,
    setItemSearchTerm,
    itemCategoryFilter,
    setItemCategoryFilter,
    selectedRowIndex,
    setSelectedRowIndex,
  };
}

export function useLocationPeriod(): LocationPeriod {
  const [fromDate, setFromDate] = useLocationInventoryView<string>("fromDate", "");
  const [asOfDate, setAsOfDate] = useLocationInventoryView<string>("asOfDate", "");
  const [showZeroStock, setShowZeroStock] = useLocationInventoryView("showZeroStock", false);
  return { fromDate, setFromDate, asOfDate, setAsOfDate, showZeroStock, setShowZeroStock };
}

type FilterResetters = Pick<
  LocationStockFilters,
  "setGroupSearchTerm" | "setItemSearchTerm" | "setGroupCategoryFilter"
>;

export function useLocationSelection(companyId: number | undefined, filters: FilterResetters): LocationSelection {
  const { setSelectedLocation } = useLocation();
  const { setGroupSearchTerm, setItemSearchTerm, setGroupCategoryFilter } = filters;
  const [location, setLocation] = useState<InventoryLocation | null>(null);
  const [group, setGroup] = useState<StockGroupSummary | null>(null);
  const [viewAllItems, setViewAllItems] = useLocationInventoryView<boolean>("viewAllItems", false);
  const [showAllStock, setShowAllStock] = useLocationInventoryView(
    "showAllStock",
    () => new URLSearchParams(window.location.search).get("view") === "all-stock"
  );
  const [showNegativeStock, setShowNegativeStock] = useLocationInventoryView("showNegativeStock", false);
  const [locationSearchTerm, setLocationSearchTerm] = useLocationInventoryView("locationSearchTerm", "");

  // Keep the shared location context aligned with the Location Inventory page so
  // header-level actions can safely target the exact location currently open.
  useEffect(() => {
    setSelectedLocation(location);
  }, [location, setSelectedLocation]);

  // Resets run only on an actual company switch, so a restored history visit keeps its browsing state.
  useUpdateEffect(() => {
    setLocation(null);
    setGroup(null);
    setViewAllItems(false);
    setLocationSearchTerm("");
    setGroupSearchTerm("");
    setItemSearchTerm("");
  }, [companyId]);
  useEffect(() => invalidateLocationCatalog(), [companyId]);

  const selectLocation = (loc: InventoryLocation | null) => {
    setLocation(loc);
    setGroup(null);
    setViewAllItems(false);
    setGroupSearchTerm("");
    setItemSearchTerm("");
    setGroupCategoryFilter("");
  };

  const backToLocation = () => {
    setGroup(null);
    setViewAllItems(false);
    setItemSearchTerm("");
  };

  const replaceLocation = useCallback((updated: InventoryLocation) => {
    setLocation((current) => (current?.id === updated.id ? updated : current));
  }, []);
  const clearLocation = useCallback(() => setLocation(null), []);

  return {
    location,
    group,
    setGroup,
    viewAllItems,
    setViewAllItems,
    showAllStock,
    setShowAllStock,
    showNegativeStock,
    setShowNegativeStock,
    locationSearchTerm,
    setLocationSearchTerm,
    selectLocation,
    backToLocation,
    replaceLocation,
    clearLocation,
  };
}
