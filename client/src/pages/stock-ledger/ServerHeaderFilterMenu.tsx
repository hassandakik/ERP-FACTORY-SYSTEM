/**
 * One header menu whose rules and facet values are evaluated by the server over
 * the whole toolbar-scoped result (before any page or row cap). The encoded
 * rules live in `query`; facets reuse `queryUrl` with headerField/Search/Offset.
 */
import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { fetchContinuousJson } from "@/lib/continuousListClient";
import type { ColumnHeaderFilters, HeaderSelection, HeaderValue } from "@shared/columnHeaderFilters";
import type { HeaderCondition, HeaderKind } from "@shared/columnHeaderConditions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockLedgerCatalog } from "@/i18n/catalog/stock-ledger";

export type ServerHeaderContract<Field extends string> = {
  parse(value: unknown): ColumnHeaderFilters<Field> | null;
  encode(value: ColumnHeaderFilters<Field>): string | null;
  fits(value: ColumnHeaderFilters<Field>): boolean;
  empty: ColumnHeaderFilters<Field>;
};

export type ServerHeaderState = { query: string; setQuery: (next: string) => void; queryUrl: string };

export function ServerHeaderFilterMenu<Field extends string>({
  field,
  contract,
  label,
  kind,
  state,
  testId,
  facetKey,
  fallbackError,
}: {
  field: Field;
  contract: ServerHeaderContract<Field>;
  label: string;
  kind: HeaderKind;
  state: ServerHeaderState;
  testId: string;
  facetKey: string;
  fallbackError: string;
}) {
  const { t } = useModuleTranslation(stockLedgerCatalog);
  const { query, setQuery, queryUrl } = state;
  const filters = contract.parse(query || undefined) ?? contract.empty;
  const save = (next: ColumnHeaderFilters<Field>) => {
    if (!contract.fits(next)) return t("stock-ledger.tooManySelectedValues");
    setQuery(contract.encode(next) ?? "");
  };
  return (
    <ColumnFilterMenu
      label={label}
      testId={testId}
      selection={filters.filters[field]}
      condition={{
        kind,
        strictComparisons: true,
        current: filters.conditions?.[field],
        save: (condition) => {
          const next = {
            ...filters,
            filters: { ...filters.filters },
            conditions: { ...filters.conditions, [field]: condition },
          };
          delete next.filters[field];
          return save(next);
        },
      }}
      onApply={(selection?: HeaderSelection) => {
        const conditions: Partial<Record<Field, HeaderCondition>> = { ...filters.conditions };
        delete conditions[field];
        const next = { ...filters, filters: { ...filters.filters }, conditions };
        if (selection) next.filters[field] = selection;
        else delete next.filters[field];
        return save(next);
      }}
      sort={filters.sort?.field === field ? filters.sort.direction : undefined}
      onSort={(direction) => save({ ...filters, sort: direction ? { field, direction } : undefined })}
      queryKey={[facetKey, queryUrl, field, query]}
      loadOptions={(search, offset, signal) => {
        const [path, existing = ""] = queryUrl.split("?", 2);
        const params = new URLSearchParams(existing);
        params.set("headerField", field);
        params.set("headerSearch", search);
        params.set("headerOffset", String(offset));
        return fetchContinuousJson<{ values: HeaderValue[]; nextOffset: number | null }>(`${path}?${params}`, {
          signal,
          fallbackError,
        });
      }}
    />
  );
}
