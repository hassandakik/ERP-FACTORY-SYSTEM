import { useId, useMemo, useState } from "react";
import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { loadedColumnFacet, searchLoadedColumnFacet } from "@shared/loadedColumnHeaders";
import {
  applyLocationItemHeaders,
  locationItemContract,
  locationItemFields,
  locationItemKinds,
  locationItemLabels,
  locationItemValues,
  type LocationItemField,
} from "./locationItemHeaders";
import type { InventoryItem } from "./locationInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function useLocationItemHeaderFilters(rows: InventoryItem[], locationId: number, onSelectionReset: () => void) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const [query, setQuery] = useState(locationItemContract.empty);
  const instance = useId();
  const active = locationItemContract.encode(query) !== null;
  const narrowed = Object.keys(query.filters).length > 0 || Object.keys(query.conditions ?? {}).length > 0;
  const scopedRows = useMemo(() => rows.filter((row) => row.locationId === locationId), [rows, locationId]);
  const filtered = useMemo(() => applyLocationItemHeaders(rows, locationId, query), [rows, locationId, query]);
  const facets = useMemo(
    () =>
      Object.fromEntries(
        locationItemFields.map((field) => [
          field,
          loadedColumnFacet(scopedRows, query, locationItemValues, field, locationItemKinds),
        ])
      ) as Record<LocationItemField, (string | null)[]>,
    [scopedRows, query]
  );

  function save(next: typeof query) {
    if (!locationItemContract.fits(next)) return t("location-inventory.tooManySelectedValues");
    setQuery(next);
    onSelectionReset();
  }

  function render(field: LocationItemField, surface: "desktop" | "mobile") {
    return (
      <ColumnFilterMenu
        label={locationItemLabels[field]}
        testId={`location-item-column-${surface}-${field}`}
        selection={query.filters[field]}
        condition={{
          kind: locationItemKinds[field],
          current: query.conditions?.[field],
          save: (condition) => {
            const next = {
              ...query,
              filters: { ...query.filters },
              conditions: { ...query.conditions, [field]: condition },
            };
            delete next.filters[field];
            return save(next);
          },
        }}
        sort={query.sort?.field === field ? query.sort.direction : undefined}
        onApply={(selection) => {
          const next = { ...query, filters: { ...query.filters }, conditions: { ...query.conditions } };
          delete next.conditions[field];
          if (selection) next.filters[field] = selection;
          else delete next.filters[field];
          return save(next);
        }}
        onSort={(direction) => save({ ...query, sort: direction ? { field, direction } : undefined })}
        queryKey={["location-item-facet", instance, locationId, field, facets[field]]}
        loadOptions={async (search, offset) => searchLoadedColumnFacet(facets[field], search, offset)}
      />
    );
  }
  return { active, narrowed, filtered, render, reset: () => save(locationItemContract.empty) };
}
