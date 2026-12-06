import { useId, useMemo, useState } from "react";
import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import type { HeaderSelection } from "@shared/columnHeaderFilters";
import { applyLoadedColumnHeaders, loadedColumnFacet, searchLoadedColumnFacet } from "@shared/loadedColumnHeaders";
import {
  combinedInventoryContract,
  combinedInventoryFields,
  combinedInventoryKinds,
  combinedInventoryLabels,
  combinedInventoryValues,
  type CombinedInventoryField,
} from "./combinedInventoryColumnFilters";
import type { CombinedStockRow } from "./locationInventoryTypes";

export function useCombinedInventoryHeaderFilters(baseRows: CombinedStockRow[]) {
  const [query, setQuery] = useState<string | null>(null);
  const instance = useId();
  const state = useMemo(
    () => combinedInventoryContract.parse(query ?? undefined) ?? combinedInventoryContract.empty,
    [query]
  );
  // useLocationInventoryQueries resolves only after every company-authorized page returns.
  const filteredCombinedRows = useMemo(
    () => applyLoadedColumnHeaders(baseRows, state, combinedInventoryValues, combinedInventoryKinds),
    [baseRows, state]
  );
  const facets = useMemo(
    () =>
      Object.fromEntries(
        combinedInventoryFields.map((field) => [
          field,
          loadedColumnFacet(baseRows, state, combinedInventoryValues, field, combinedInventoryKinds),
        ])
      ) as Record<CombinedInventoryField, ReturnType<typeof loadedColumnFacet>>,
    [baseRows, state]
  );
  const filtersActive = query !== null;
  function save(next: typeof state) {
    if (!combinedInventoryContract.fits(next)) return "Too many selected values.";
    setQuery(combinedInventoryContract.encode(next));
  }
  function menu(field: CombinedInventoryField, surface: "table" | "mobile") {
    return (
      <ColumnFilterMenu
        label={combinedInventoryLabels[field]}
        testId={`combined-stock-header-${surface}-${field}`}
        selection={state.filters[field]}
        condition={{
          kind: combinedInventoryKinds[field],
          current: state.conditions?.[field],
          save: (condition) => {
            const next = {
              ...state,
              filters: { ...state.filters },
              conditions: { ...state.conditions, [field]: condition },
            };
            delete next.filters[field];
            return save(next);
          },
        }}
        sort={state.sort?.field === field ? state.sort.direction : undefined}
        onApply={(selection?: HeaderSelection) => {
          const next = { ...state, filters: { ...state.filters }, conditions: { ...state.conditions } };
          delete next.conditions[field];
          if (selection) next.filters[field] = selection;
          else delete next.filters[field];
          return save(next);
        }}
        onSort={(direction) => save({ ...state, sort: direction ? { field, direction } : undefined })}
        queryKey={["combined-stock-header", instance, field, facets[field]]}
        loadOptions={async (search, offset) => searchLoadedColumnFacet(facets[field], search, offset)}
      />
    );
  }

  return { filteredCombinedRows, filtersActive, menu, sortActive: !!state.sort, reset: () => setQuery(null) };
}
