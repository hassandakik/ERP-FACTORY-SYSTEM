import { ColumnFilterMenu, type ColumnFilterOptionsPage } from "@/components/ui/column-filter-menu";
import { getJson } from "./retailInventoryTypes";
import {
  retailCatalogHeaderContract,
  retailCatalogHeaderKinds,
  type RetailCatalogHeaderField,
} from "@shared/retailCatalogHeaderFilters";
import type { HeaderSelection } from "@shared/columnHeaderFilters";
import type { useRetailInventoryState } from "./useRetailInventoryState";

type State = ReturnType<typeof useRetailInventoryState>;
const labels: Record<RetailCatalogHeaderField, string> = {
  product: "Product",
  variants: "Variants",
  units: "Units",
  location: "Location",
  minSellingPrice: "Min selling price",
  maxSellingPrice: "Max selling price",
};

export function RetailCatalogColumnFilter({
  state,
  field,
  surface,
}: {
  state: State;
  field: RetailCatalogHeaderField;
  surface: "desktop" | "mobile";
}) {
  const headers =
    retailCatalogHeaderContract.parse(state.headerFilters || undefined) ?? retailCatalogHeaderContract.empty;
  function save(next: typeof headers) {
    if (!retailCatalogHeaderContract.fits(next)) return "Too many selected values.";
    state.setHeaderFilters(retailCatalogHeaderContract.encode(next) ?? "");
    state.setPage(1);
    state.setSelected(new Set());
  }
  function apply(selection?: HeaderSelection) {
    const next = { ...headers, filters: { ...headers.filters }, conditions: { ...headers.conditions } };
    delete next.conditions?.[field];
    if (selection) next.filters[field] = selection;
    else delete next.filters[field];
    return save(next);
  }
  return (
    <ColumnFilterMenu
      label={labels[field]}
      testId={`retail-catalog-${surface}-${field}`}
      selection={headers.filters[field]}
      condition={{
        kind: retailCatalogHeaderKinds[field],
        strictComparisons: true,
        current: headers.conditions?.[field],
        save: (condition) => {
          const next = {
            ...headers,
            filters: { ...headers.filters },
            conditions: { ...headers.conditions, [field]: condition },
          };
          delete next.filters[field];
          return save(next);
        },
      }}
      sort={headers.sort?.field === field ? headers.sort.direction : undefined}
      onApply={apply}
      onSort={(direction) => save({ ...headers, sort: direction ? { field, direction } : undefined })}
      queryKey={["retail-catalog-column", state.companyKey, state.catalogBaseParams, state.headerFilters, field]}
      loadOptions={async (search, offset, signal) => {
        const params = new URLSearchParams(state.catalogBaseParams);
        params.set("headerField", field);
        params.set("headerSearch", search);
        params.set("headerOffset", String(offset));
        if (state.headerFilters) params.set("headerFilters", state.headerFilters);
        return getJson<ColumnFilterOptionsPage>(`/api/retail/products-page?${params}`, signal);
      }}
    />
  );
}
