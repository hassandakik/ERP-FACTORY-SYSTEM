// Extracted from ./useRetailInventoryState.tsx to keep that module under the source-size cap.
import { useRetailInventoryFilterState, useRetailInventorySelectionState } from "./useRetailInventoryFilterState";
import { useRetailCatalogFilterKey, useRetailSelectionReset } from "./useRetailInventoryViewEffects";
import { useRetailCompanyReset } from "./useRetailCompanyReset";

/** Filter, editor and label-selection state for the retail inventory workspace; reset per company. */
export function useRetailInventoryViewState(companyKey: number) {
  const { filters, setDebouncedSearch } = useRetailInventoryFilterState();
  const selection = useRetailInventorySelectionState();
  const filterKey = useRetailCatalogFilterKey(filters, setDebouncedSearch);
  useRetailCompanyReset(companyKey, filters, selection, setDebouncedSearch);
  useRetailSelectionReset(companyKey, filters.search, filterKey, selection);
  return { ...filters, ...selection };
}

export type RetailInventoryViewState = ReturnType<typeof useRetailInventoryViewState>;
