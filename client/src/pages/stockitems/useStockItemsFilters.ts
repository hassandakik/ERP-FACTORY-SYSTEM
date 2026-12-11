import { useEffect, useState } from "react";
import { usePaginatedFilterState, type FilterStateAction } from "@/hooks/use-paginated-filter-state";
import type { StockCategoryFilter, StockItemsFilterState } from "./stockItemsFeatureTypes";

interface StockItemsFilters extends Record<string, unknown> {
  searchTerm: string;
  headerFilterQuery: string;
  selectedGroupFilter: number | null;
  selectedGradeFilter: number | null;
  selectedCategoryFilter: StockCategoryFilter;
}

/**
 * Filters persist per company for the session and reset pagination on every
 * change; the search is debounced here.
 */
export function useStockItemsFilters(companyId: number | undefined): StockItemsFilterState {
  const state = usePaginatedFilterState<StockItemsFilters>({
    createInitialFilters: () => ({
      searchTerm: "",
      headerFilterQuery: "",
      selectedGroupFilter: null,
      selectedGradeFilter: null,
      selectedCategoryFilter: null,
    }),
    storageKey: companyId ? `erp-stock-items-filters-v1:${companyId}` : undefined,
  });
  const { searchTerm, selectedGroupFilter, selectedGradeFilter, selectedCategoryFilter, headerFilterQuery } =
    state.filters;
  const { setPage } = state;
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm, setPage]);

  useEffect(() => {
    setPage(1);
  }, [selectedGroupFilter, selectedGradeFilter, selectedCategoryFilter, setPage]);

  return {
    searchTerm,
    setSearchTerm: (next: FilterStateAction<string>) => state.setFilter("searchTerm", next),
    debouncedSearch,
    headerFilterQuery,
    setHeaderFilterQuery: (next: string) => state.setFilter("headerFilterQuery", next),
    selectedGroupFilter,
    setSelectedGroupFilter: (next: FilterStateAction<number | null>) => state.setFilter("selectedGroupFilter", next),
    selectedGradeFilter,
    setSelectedGradeFilter: (next: FilterStateAction<number | null>) => state.setFilter("selectedGradeFilter", next),
    selectedCategoryFilter,
    setSelectedCategoryFilter: (next: FilterStateAction<StockCategoryFilter>) =>
      state.setFilter("selectedCategoryFilter", next),
    resetFilters: state.resetFilters,
    hasActiveFilters: state.hasActiveFilters,
    currentPage: state.page,
    setCurrentPage: setPage,
  };
}
