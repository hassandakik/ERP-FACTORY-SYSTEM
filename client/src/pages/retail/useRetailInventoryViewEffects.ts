// Extracted from ./useRetailInventoryState.tsx to keep that module under the source-size cap.
import { useEffect } from "react";
import type { RetailInventoryFilters, RetailInventorySelection } from "./useRetailInventoryFilterState";

type SetDebouncedSearch = (value: string) => void;

/** Debounce the search box and reset to the first page whenever any catalog filter changes. */
export function useRetailCatalogFilterKey(f: RetailInventoryFilters, setDebouncedSearch: SetDebouncedSearch) {
  const { search, setPage } = f;
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search, setDebouncedSearch]);

  // One stable key for "any catalog filter changed"; JSON keeps null and "" distinct.
  const filterKey = JSON.stringify([
    f.debouncedSearch,
    f.color,
    f.size,
    f.categoryKey,
    f.expandedBrandKey,
    f.locationId,
    f.stockStatus,
    f.showArchived,
    f.viewAll,
    f.photoStatus,
    f.priceStatus,
    f.sort,
    f.receiptFilters,
  ]);
  useEffect(() => {
    setPage(1);
  }, [filterKey, setPage]);
  return filterKey;
}

/** Filters and company changes invalidate selections, but page changes do not. */
export function useRetailSelectionReset(
  companyKey: number,
  search: string,
  filterKey: string,
  { setSelected, selectionCache, selectionLoad, setBulkSelecting }: RetailInventorySelection
) {
  useEffect(() => {
    setSelected(new Set());
    selectionCache.current.clear();
    selectionLoad.current?.abort();
    selectionLoad.current = null;
    setBulkSelecting(false);
    return () => selectionLoad.current?.abort();
  }, [companyKey, search, filterKey, setSelected, selectionCache, selectionLoad, setBulkSelecting]);
}
