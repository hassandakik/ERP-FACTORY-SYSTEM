import { useId, useMemo, useState } from "react";
import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { createColumnHeaderContract, type HeaderSelection } from "@shared/columnHeaderFilters";
import type { HeaderKind } from "@shared/columnHeaderConditions";
import {
  applyLoadedColumnHeaders,
  loadedColumnFacet,
  searchLoadedColumnFacet,
  type ColumnValues,
} from "@shared/loadedColumnHeaders";
import {
  combinedInventoryFields,
  combinedInventoryKinds,
  combinedInventoryLabels,
  combinedInventoryValues,
  type CombinedInventoryField,
} from "./combinedInventoryColumnFilters";
import type { CombinedStockRow, InventoryLocationOption } from "./locationInventoryTypes";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

const NO_LOCATIONS: readonly InventoryLocationOption[] = [];

function combinedInventoryColumns(
  locations: readonly InventoryLocationOption[],
  showCategory: boolean,
  canFilterCost: boolean
) {
  const fields = [
    ...combinedInventoryFields.filter((field) => field !== "category" || showCategory),
    ...locations.map((loc) => `location:${loc.id}` as const),
    ...(canFilterCost ? (["avgCost", "totalValue"] as const) : []),
  ] satisfies CombinedInventoryField[];
  const labels = {
    ...combinedInventoryLabels,
    ...Object.fromEntries(locations.map((loc) => [`location:${loc.id}`, loc.name])),
    avgCost: locationInventoryText("location-inventory.avgCost"),
    totalValue: locationInventoryText("location-inventory.totalValue2"),
  } as Record<CombinedInventoryField, string>;
  const kinds = {
    ...combinedInventoryKinds,
    ...Object.fromEntries(locations.map((loc) => [`location:${loc.id}`, "number"])),
    avgCost: "number",
    totalValue: "number",
  } as Record<CombinedInventoryField, HeaderKind>;
  const values = {
    ...combinedInventoryValues,
    ...Object.fromEntries(
      locations.map((loc) => [
        `location:${loc.id}`,
        (row: CombinedStockRow) => String(row.qtyByLocationName[loc.name] ?? 0),
      ])
    ),
    avgCost: (row: CombinedStockRow) => (Number.isFinite(row.avgCost) ? String(row.avgCost) : null),
    totalValue: (row: CombinedStockRow) => (Number.isFinite(row.totalValue) ? String(row.totalValue) : null),
  } as ColumnValues<CombinedStockRow, CombinedInventoryField>;
  return { fields, labels, kinds, values };
}

/** All columns are projected from the complete company-authorized all-location read.
 * Location keys use stable IDs; names match the existing deduplicated pivot columns.
 */
export function useCombinedInventoryHeaderFilters(
  baseRows: CombinedStockRow[],
  locations: readonly InventoryLocationOption[] = NO_LOCATIONS,
  showCategory = true,
  canFilterCost = false,
  scopeKey = ""
) {
  const { fields, labels, kinds, values } = useMemo(
    () => combinedInventoryColumns(locations, showCategory, canFilterCost),
    [locations, showCategory, canFilterCost]
  );
  const scope = JSON.stringify([scopeKey, fields, locations.map((loc) => loc.name)]);
  const contract = createColumnHeaderContract(fields, kinds, true);
  const [saved, setSaved] = useState<{ scope: string; encoded: string | null }>({ scope, encoded: null });
  if (saved.scope !== scope) setSaved({ scope, encoded: null });
  const encoded = saved.scope === scope ? saved.encoded : null;
  const state = contract.parse(encoded ?? undefined) ?? contract.empty;
  const instance = useId();
  const filteredCombinedRows = applyLoadedColumnHeaders(baseRows, state, values, kinds);
  const facets = useMemo(
    () =>
      Object.fromEntries(
        fields.map((field) => [field, loadedColumnFacet(baseRows, state, values, field, kinds)])
      ) as Record<CombinedInventoryField, (string | null)[]>,
    [baseRows, state, values, kinds, fields]
  );
  function save(next: typeof state) {
    if (!contract.fits(next)) return locationInventoryText("location-inventory.tooManySelectedValues");
    setSaved({ scope, encoded: contract.encode(next) });
  }
  function menu(field: CombinedInventoryField, surface: "table" | "mobile") {
    if (!fields.includes(field)) return labels[field] ?? field;
    return (
      <ColumnFilterMenu
        key={JSON.stringify([scope, surface, field])}
        label={labels[field]}
        testId={`combined-stock-header-${surface}-${field}`}
        selection={state.filters[field]}
        condition={{
          kind: kinds[field],
          strictComparisons: true,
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
        queryKey={["combined-stock-header", instance, scope, field, facets[field]]}
        loadOptions={async (search, offset) => searchLoadedColumnFacet(facets[field], search, offset)}
      />
    );
  }
  return {
    fields,
    filteredCombinedRows,
    filtersActive: encoded !== null,
    menu,
    sortActive: !!state.sort,
    reset: () => setSaved({ scope, encoded: null }),
  };
}
