import { useEffect, useMemo } from "react";
import { usePaginatedFilterState, type FilterStateAction } from "@/hooks/use-paginated-filter-state";
import { createDaybookFilters, type DaybookFiltersState } from "./filterState";

export function useDaybookFilterState(companyId: number | undefined, hideHistoricalTransfers = false) {
  const state = usePaginatedFilterState<DaybookFiltersState>({
    createInitialFilters: createDaybookFilters,
    storageKey: `erp-daybook-filters-v1:${companyId ?? "none"}`,
  });

  const savedFilters = state.filters.filters;
  // A saved Properties filter must not silently re-enable the retired control.
  const filters = useMemo(
    () => hideHistoricalTransfers && savedFilters.showHistoricalOtw
      ? { ...savedFilters, showHistoricalOtw: false }
      : savedFilters,
    [hideHistoricalTransfers, savedFilters]
  );
  const setFilter = state.setFilter;
  useEffect(() => {
    if (hideHistoricalTransfers && savedFilters.showHistoricalOtw) {
      setFilter("filters", (current) => ({ ...current, showHistoricalOtw: false }));
    }
  }, [hideHistoricalTransfers, savedFilters.showHistoricalOtw, setFilter]);

  return {
    periodFilter: state.filters.periodFilter,
    filters,
    voucherPage: state.page,
    setVoucherPage: state.setPage,
    setPeriodFilter: (next: FilterStateAction<DaybookFiltersState["periodFilter"]>) =>
      state.setFilter("periodFilter", next),
    setFilters: (next: FilterStateAction<DaybookFiltersState["filters"]>) => state.setFilter("filters", next),
    resetFilters: state.resetFilters,
    hasActiveFilters: state.hasActiveFilters,
  };
}
