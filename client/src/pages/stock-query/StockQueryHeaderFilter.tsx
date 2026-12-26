import { ColumnFilterMenu, type ColumnFilterOptionsPage } from "@/components/ui/column-filter-menu";
import { fetchContinuousJson } from "@/lib/continuousListClient";
import type { HeaderSelection } from "@shared/columnHeaderFilters";
import {
  stockQueryDirectoryContract,
  stockQueryDirectoryKinds,
  type StockQueryDirectoryField,
} from "@shared/stockQueryDirectoryHeaders";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockQueryCatalog, stockQueryText } from "@/i18n/catalog/stock-query";

const labels: Record<StockQueryDirectoryField, string> = {
  get code() {
    return stockQueryText("stock-query.code");
  },
  get name() {
    return stockQueryText("stock-query.name");
  },
  get status() {
    return stockQueryText("stock-query.status");
  },
};

export function StockQueryHeaderFilter({
  field,
  encoded,
  setEncoded,
  companyId,
  search,
  surface,
}: {
  field: StockQueryDirectoryField;
  encoded: string;
  setEncoded: (value: string) => void;
  companyId?: number;
  search: string;
  surface: "table" | "toolbar";
}) {
  const { t } = useModuleTranslation(stockQueryCatalog);
  const headers = stockQueryDirectoryContract.parse(encoded || undefined) ?? stockQueryDirectoryContract.empty;
  const save = (next: typeof headers) => {
    if (!stockQueryDirectoryContract.fits(next)) return t("stock-query.tooManySelectedValues");
    setEncoded(stockQueryDirectoryContract.encode(next) ?? "");
  };
  const apply = (selection?: HeaderSelection) => {
    const next = { ...headers, filters: { ...headers.filters }, conditions: { ...headers.conditions } };
    delete next.conditions?.[field];
    if (selection) next.filters[field] = selection;
    else delete next.filters[field];
    return save(next);
  };
  return (
    <ColumnFilterMenu
      label={labels[field]}
      testId={`stock-query-${surface}-${field}`}
      selection={headers.filters[field]}
      condition={{
        kind: stockQueryDirectoryKinds[field],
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
      queryKey={["stock-query-directory", "facets", companyId, search, encoded, field]}
      loadOptions={async (facetSearch, offset, signal) => {
        const params = new URLSearchParams({
          page: "1",
          headerField: field,
          headerSearch: facetSearch,
          headerOffset: String(offset),
        });
        if (search.trim()) params.set("search", search.trim());
        if (encoded) params.set("headerFilters", encoded);
        return fetchContinuousJson<ColumnFilterOptionsPage>(`/api/stock-query/directory?${params}`, {
          signal,
          fallbackError: t("stock-query.couldNotLoadColumn"),
        });
      }}
    />
  );
}
