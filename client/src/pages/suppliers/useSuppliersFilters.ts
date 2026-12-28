import { usePaginatedFilterState, type FilterStateAction } from "@/hooks/use-paginated-filter-state";
import type { SupplierDateFilter } from "./ledgerSummaries";
import type { SupplierBalanceSide } from "./supplierDirectoryRows";

interface SuppliersFilters extends Record<string, unknown> {
  companyFilter: string;
  hideZeroBalance: boolean;
  searchTerm: string;
  dateFilter: SupplierDateFilter;
  hidePayments: boolean;
  balanceSide: SupplierBalanceSide;
}

export function useSuppliersFilters(companyId: number | undefined, isProperties = false) {
  const state = usePaginatedFilterState<SuppliersFilters>({
    createInitialFilters: () => ({
      companyFilter: "all",
      hideZeroBalance: true,
      searchTerm: "",
      dateFilter: "all",
      hidePayments: false,
      balanceSide: "all",
    }),
    // Properties is on v2 so an open tab does not keep the earlier default of listing settled suppliers.
    storageKey: companyId
      ? `${isProperties ? "properties-suppliers-filters-v2" : "erp-suppliers-filters-v1"}:${companyId}`
      : undefined,
  });

  return {
    ...state,
    setCompanyFilter: (next: string) => state.setFilter("companyFilter", next),
    setDateFilter: (next: SupplierDateFilter) => state.setFilter("dateFilter", next),
    setHidePayments: (next: FilterStateAction<boolean>) => state.setFilter("hidePayments", next),
  };
}
