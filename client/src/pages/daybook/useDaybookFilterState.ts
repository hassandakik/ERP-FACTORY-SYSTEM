import { useEffect, useMemo } from "react";
import { usePaginatedFilterState, type FilterStateAction } from "@/hooks/use-paginated-filter-state";
import { createDaybookFilters, type DaybookFiltersState } from "./filterState";

export function useDaybookFilterState(companyId: number | undefined) {
  const state = usePaginatedFilterState<DaybookFiltersState>({
    createInitialFilters: createDaybookFilters,
    storageKey: `erp-daybook-filters-v1:${companyId ?? "none"}`,
  });

  const savedFilters = state.filters.filters;
  // Saved filters from older versions must not re-enable the retired control.
  const filters = useMemo(
    () => (savedFilters.showHistoricalOtw ? { ...savedFilters, showHistoricalOtw: false } : savedFilters),
    [savedFilters]
  );
  const setFilter = state.setFilter;
  useEffect(() => {
    if (savedFilters.showHistoricalOtw) {
      setFilter("filters", (current) => ({ ...current, showHistoricalOtw: false }));
    }
  }, [savedFilters.showHistoricalOtw, setFilter]);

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
