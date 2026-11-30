// Extracted from ./useRetailInventoryState.tsx to keep that module under the source-size cap.
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { appendReceiptFilters, type ReceiptFilterValues } from "./RetailReceiptFilterFields";
import { getJson, type RetailInventoryFilterFacets } from "./retailInventoryTypes";

interface FacetScope {
  companyKey: number;
  enabled: boolean;
  locationId: string;
  stockStatus: string;
  showArchived: boolean;
  receiptFilters: ReceiptFilterValues;
}

interface FacetSelection {
  expandedBrandKey: string | null;
  categoryKey: string | null;
  color: string;
  size: string;
  setExpandedBrandKey: (value: string | null) => void;
  setCategoryKey: (value: string | null) => void;
  setColor: (value: string) => void;
  setSize: (value: string) => void;
}

/** Dropdown choices use the complete matching inventory at the selected location,
 * independently of the current catalog page. Choices that no longer exist in the
 * newly scoped inventory are cleared. */
export function useRetailInventoryFacets(scope: FacetScope, selection: FacetSelection) {
  const facetParams = new URLSearchParams({
    scope: "inventory",
    stockStatus: scope.stockStatus,
    archived: scope.showArchived ? "include" : "exclude",
  });
  if (scope.locationId) facetParams.set("locationId", scope.locationId);
  appendReceiptFilters(facetParams, scope.receiptFilters);
  const { data: filterFacets, refetch: refetchFilters } = useQuery<RetailInventoryFilterFacets>({
    queryKey: ["retail-catalog-facets", scope.companyKey, facetParams.toString()],
    queryFn: ({ signal }) => getJson(`/api/retail/catalog-facets?${facetParams}`, signal),
    enabled: scope.enabled,
    staleTime: 15_000,
  });
  const { expandedBrandKey, categoryKey, color, size, setExpandedBrandKey, setCategoryKey, setColor, setSize } =
    selection;
  useEffect(() => {
    if (!filterFacets) return;
    if (expandedBrandKey && !filterFacets.brandKeys.includes(expandedBrandKey)) setExpandedBrandKey(null);
    if (
      categoryKey &&
      !(categoryKey === "__uncategorized__"
        ? filterFacets.hasUncategorized
        : filterFacets.categories.some((category) => category.trim().toLowerCase() === categoryKey))
    )
      setCategoryKey(null);
    if (color && !filterFacets.colors.includes(color)) setColor("");
    if (size && !filterFacets.sizes.includes(size)) setSize("");
  }, [
    filterFacets,
    expandedBrandKey,
    categoryKey,
    color,
    size,
    setExpandedBrandKey,
    setCategoryKey,
    setColor,
    setSize,
  ]);
  return { filterFacets, refetchFilters };
}
