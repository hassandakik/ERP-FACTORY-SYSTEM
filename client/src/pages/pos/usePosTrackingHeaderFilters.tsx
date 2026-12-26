import { useId, useMemo, useState } from "react";
import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { applyLoadedColumnHeaders, loadedColumnFacet, searchLoadedColumnFacet } from "@shared/loadedColumnHeaders";
import {
  onlyVisiblePosTrackingHeaders,
  posTrackingHeaderContract as contract,
  posTrackingHeaderValues,
  posTrackingKinds,
} from "./posTrackingHeaderFilters";
import { COLUMN_DEFS, type ColumnKey, type PosContainerRow } from "./usePOSContainerTrackingStateHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
import { type ColumnHeaderFilters, type HeaderValue } from "@shared/columnHeaderFilters";

export function usePosTrackingHeaderFilters(
  rows: PosContainerRow[],
  visible: Set<ColumnKey>,
  scope: string,
  todayISO: string
) {
  const { t } = useModuleTranslation(posCatalog);
  const [saved, setSaved] = useState({ scope, query: contract.empty });
  const instance = useId();
  const query = useMemo(
    () => onlyVisiblePosTrackingHeaders(saved.scope === scope ? saved.query : contract.empty, visible),
    [saved, scope, visible]
  );
  const values = useMemo(() => posTrackingHeaderValues(todayISO), [todayISO]);
  const filteredRows = useMemo(
    () => applyLoadedColumnHeaders(rows, query, values, posTrackingKinds),
    [rows, query, values]
  );
  const facets = useMemo(() => buildFacets(visible, rows, query, values), [rows, query, values, visible]);

  function save(next: typeof query) {
    if (!contract.fits(next)) return t("pos.tooManySelectedValues");
    setSaved({ scope, query: next });
  }

  function render(field: ColumnKey, surface: "desktop" | "mobile") {
    const label = COLUMN_DEFS.find((column) => column.key === field)?.label ?? field;
    return (
      <ColumnFilterMenu
        label={label}
        testId={`pos-tracking-header-${surface}-${field}`}
        selection={query.filters[field]}
        condition={{
          kind: posTrackingKinds[field],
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
        queryKey={["pos-tracking-column", instance, scope, field, facets[field]]}
        loadOptions={async (search, offset) => searchLoadedColumnFacet(facets[field] ?? [], search, offset)}
      />
    );
  }

  return {
    active: contract.encode(query) !== null,
    filteredRows,
    render,
    clear: () => save(contract.empty),
    hide: (field: ColumnKey) => {
      const remaining = new Set(visible);
      remaining.delete(field);
      save(onlyVisiblePosTrackingHeaders(query, remaining));
    },
  };
}

function buildFacets(
  visible: Set<ColumnKey>,
  rows: PosContainerRow[],
  query: ColumnHeaderFilters<ColumnKey>,
  values: Readonly<Record<ColumnKey, (row: PosContainerRow) => HeaderValue>>
): Partial<Record<ColumnKey, (string | null)[]>> {
  return Object.fromEntries(
    COLUMN_DEFS.filter((column) => visible.has(column.key)).map(({ key }) => [
      key,
      loadedColumnFacet(rows, query, values, key, posTrackingKinds),
    ])
  ) as Partial<Record<ColumnKey, (string | null)[]>>;
}
