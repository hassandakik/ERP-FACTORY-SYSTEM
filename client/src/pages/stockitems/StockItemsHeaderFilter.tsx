import { ColumnFilterMenu, type ColumnFilterOptionsPage } from "@/components/ui/column-filter-menu";
import { fetchContinuousJson } from "@/lib/continuousListClient";
import {
  emptyStockItemHeaders,
  encodeStockItemHeaders,
  parseStockItemHeaders,
  stockItemHeadersFit,
} from "@shared/stockItemHeaderFilters";
import type { HeaderSelection, StockItemHeaderField, StockItemHeaders } from "@shared/stockItemHeaderFilters";
import type { StockItemsFilterState } from "./stockItemsFeatureTypes";
import { API } from "@/lib/api/endpoints";

export const stockItemHeaderLabels: Record<StockItemHeaderField, string> = {
  name: "Name",
  group: "Group",
  grade: "Grade",
  category: "Category",
  aliases: "Aliases",
  status: "Status",
};

type HeaderFilters = Pick<
  StockItemsFilterState,
  | "debouncedSearch"
  | "selectedGroupFilter"
  | "selectedGradeFilter"
  | "selectedCategoryFilter"
  | "headerFilterQuery"
  | "setHeaderFilterQuery"
>;

export function StockItemsHeaderFilter({
  field,
  companyId,
  filters: model,
  surface,
}: {
  field: StockItemHeaderField;
  companyId: number | undefined;
  filters: HeaderFilters;
  surface: "table" | "toolbar";
}) {
  const filters = parseStockItemHeaders(model.headerFilterQuery || undefined) ?? emptyStockItemHeaders;
  function save(next: StockItemHeaders) {
    if (!stockItemHeadersFit(next))
      return "Too many checked values. Narrow the list or exclude only the values you don’t want.";
    model.setHeaderFilterQuery(encodeStockItemHeaders(next) ?? "");
  }
  function apply(selection?: HeaderSelection) {
    const next = { ...filters, filters: { ...filters.filters }, conditions: { ...filters.conditions } };
    delete next.conditions[field];
    if (selection) next.filters[field] = selection;
    else delete next.filters[field];
    return save(next);
  }
  return (
    <ColumnFilterMenu
      label={stockItemHeaderLabels[field]}
      testId={`stock-column-filter-${surface}-${field}`}
      selection={filters.filters[field]}
      condition={
        field === "name"
          ? {
              kind: "text",
              current: filters.conditions?.name,
              save: (condition) => {
                const next = {
                  ...filters,
                  filters: { ...filters.filters },
                  conditions: { ...filters.conditions, name: condition },
                };
                delete next.filters.name;
                return save(next);
              },
            }
          : undefined
      }
      sort={filters.sort?.field === field ? filters.sort.direction : undefined}
      onApply={apply}
      onSort={(direction) => save({ ...filters, sort: direction ? { field, direction } : undefined })}
      queryKey={[
        API.stockItems.list.path,
        "header-values",
        companyId,
        field,
        model.debouncedSearch,
        model.selectedGroupFilter,
        model.selectedGradeFilter,
        model.selectedCategoryFilter,
        model.headerFilterQuery,
      ]}
      loadOptions={async (search, offset, signal) => {
        const params = new URLSearchParams({
          page: "1",
          headerField: field,
          headerSearch: search,
          headerOffset: String(offset),
        });
        if (model.debouncedSearch.trim()) params.set("search", model.debouncedSearch.trim());
        if (model.selectedGroupFilter !== null) params.set("stockGroupId", String(model.selectedGroupFilter));
        if (model.selectedGradeFilter !== null) params.set("gradeId", String(model.selectedGradeFilter));
        if (model.selectedCategoryFilter !== null) params.set("categoryId", String(model.selectedCategoryFilter));
        if (model.headerFilterQuery) params.set("headerFilters", model.headerFilterQuery);
        const fallbackError = "Could not load column values";
        const result = await fetchContinuousJson<ColumnFilterOptionsPage>(`/api/stock-items?${params}`, {
          signal,
          fallbackError,
        });
        if (!Array.isArray(result.values)) throw new Error(fallbackError);
        return result;
      }}
    />
  );
}
