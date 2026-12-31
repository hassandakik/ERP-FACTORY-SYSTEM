// The "View All Stock" feature: its own filters, the full flattened inventory read and the combined rows.
import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchAllLocationInventory, LOCATION_INVENTORY_PATHS as PATHS } from "@/lib/api/locationInventoryReads";
import { useCombinedStockRows } from "./useCombinedStockRows";
import { useLocationInventoryView } from "./useLocationBrowseState";
import type { CombinedStockViewProps } from "./CombinedStockViewTypes";
import type { InventoryItem } from "./locationInventoryTypes";

export type AllStockViewState = Pick<
  CombinedStockViewProps,
  | "showZeroStock"
  | "setShowZeroStock"
  | "allInventoryLoading"
  | "filteredCombinedRows"
  | "allInventoryData"
  | "allInventoryLocations"
  | "allInventoryGroups"
  | "allStockSearchTerm"
  | "setAllStockSearchTerm"
  | "allStockGroupFilter"
  | "setAllStockGroupFilter"
  | "allStockLocationFilter"
  | "setAllStockLocationFilter"
  | "allStockCategoryFilter"
  | "setAllStockCategoryFilter"
  | "allStockSelectedRowIndex"
  | "allStockTableRef"
>;

/** Lives with the page so the expensive read keeps its cache observer while the view is hidden. */
export function useAllStockView(companyId: number | undefined, showAllStock: boolean): AllStockViewState {
  const [showZeroStock, setShowZeroStock] = useLocationInventoryView("allStockShowZeroStock", false);
  const [allStockGroupFilter, setAllStockGroupFilter] = useLocationInventoryView<string>("allStockGroupFilter", "");
  const [allStockSearchTerm, setAllStockSearchTerm] = useLocationInventoryView("allStockSearchTerm", "");
  const [allStockLocationFilter, setAllStockLocationFilter] = useLocationInventoryView<string[]>(
    `allStockLocations-${companyId}`,
    []
  );
  const [allStockCategoryFilter, setAllStockCategoryFilter] = useLocationInventoryView<string[]>(
    "allStockCategoryFilter",
    []
  );
  const [allStockSelectedRowIndex] = useLocationInventoryView<number>("allStockSelectedRowIndex", -1);
  const allStockTableRef = useRef<HTMLDivElement>(null);

  const { data: allInventoryRaw, isLoading: allInventoryLoading } = useQuery({
    // Full flattened inventory is not interchangeable with a single paginated response.
    queryKey: companyId ? [PATHS.inventory, companyId, "all-locations"] : [],
    queryFn: () => fetchAllLocationInventory<InventoryItem>(),
    enabled: showAllStock && !!companyId,
    // Refresh on reopening a stale view; it is compared with live Net Position.
    staleTime: 30 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnReconnect: false,
    retry: false,
  });
  // queryFn always resolves to a flat array of inventory rows.
  const allInventoryData = Array.isArray(allInventoryRaw) ? allInventoryRaw : [];

  const { allInventoryLocations, allInventoryGroups, filteredCombinedRows } = useCombinedStockRows({
    showZeroStock,
    allInventoryData,
    allStockGroupFilter,
    allStockCategoryFilter,
    allStockLocationFilter,
    allStockSearchTerm,
  });

  return {
    showZeroStock,
    setShowZeroStock,
    allInventoryLoading,
    filteredCombinedRows,
    allInventoryData,
    allInventoryLocations,
    allInventoryGroups,
    allStockSearchTerm,
    setAllStockSearchTerm,
    allStockGroupFilter,
    setAllStockGroupFilter,
    allStockLocationFilter,
    setAllStockLocationFilter,
    allStockCategoryFilter,
    setAllStockCategoryFilter,
    allStockSelectedRowIndex,
    allStockTableRef,
  };
}
