// The Stock Items page reads: the items loaded so far, the lookup lists, rate visibility and the row selection.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import { API } from "@/lib/api/endpoints";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { fetchStockItemCodeAliases, fetchStockItemsPage, STOCK_ITEMS_PATHS } from "@/lib/api/stockItemsReads";
import type { Location, PagedStockItemsResponse, StockCategory, StockGrade, StockGroup, StockItem } from "./types";
import type {
  StockItemLookups,
  StockItemSelection,
  StockItemsFilterState,
  StockItemsPage,
} from "./stockItemsFeatureTypes";
import { PAGE_SIZE } from "./utils";

/** Whether this user's page access hides stock rates (and whether that answer has loaded). */
export function useStockRateVisibility(companyId: number | undefined) {
  const { data: myErpPages } = useQuery<{ hiddenErpCostFields?: string[]; financialFields?: string[] }>({
    ...erpPageAccessQueryOptions(companyId, true),
  });
  const hideStockRates = (myErpPages?.hiddenErpCostFields ?? []).includes("stock_rates");
  return { accessLoaded: myErpPages !== undefined, hideStockRates, financialFields: myErpPages?.financialFields };
}

function buildAliasMap(aliases: { stockItemId: number; aliasCode: string }[]) {
  const aliasMap = new Map<number, string[]>();
  for (const alias of aliases) {
    let aliases = aliasMap.get(alias.stockItemId);
    if (!aliases) {
      aliases = [];
      aliasMap.set(alias.stockItemId, aliases);
    }
    aliases.push(alias.aliasCode);
  }
  return aliasMap;
}

const itemsOf = (response: PagedStockItemsResponse) => response.data;
const itemKey = (item: StockItem) => item.id;
const mergeItems = (first: PagedStockItemsResponse, data: StockItem[]): PagedStockItemsResponse => ({ ...first, data });

/** The items loaded so far for the current filters, and every item's alias codes. */
export function useStockItemsPage(companyId: number | undefined, filters: StockItemsFilterState): StockItemsPage {
  const { debouncedSearch, headerFilterQuery, selectedGroupFilter, selectedGradeFilter } = filters;
  const { selectedCategoryFilter } = filters;
  const scope = {
    pageSize: PAGE_SIZE,
    companyId,
    search: debouncedSearch,
    headerFilterQuery,
    stockGroupId: selectedGroupFilter,
    gradeId: selectedGradeFilter,
    categoryId: selectedCategoryFilter,
  };
  const pageQuery = (page: number) => ({
    queryKey: [API.stockItems.list.path, { page, ...scope }],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
      if (selectedGroupFilter !== null) params.set("stockGroupId", String(selectedGroupFilter));
      if (selectedGradeFilter !== null) params.set("gradeId", String(selectedGradeFilter));
      if (selectedCategoryFilter !== null) params.set("categoryId", String(selectedCategoryFilter));
      if (headerFilterQuery) params.set("headerFilters", headerFilterQuery);
      return fetchStockItemsPage<PagedStockItemsResponse>(params);
    },
  });
  const { data, isLoading, isError, error, refetch, pager } = useLoadedPages({
    page: filters.currentPage,
    onPageChange: filters.setCurrentPage,
    scope: JSON.stringify(scope),
    pageQuery,
    rowsOf: itemsOf,
    rowKey: itemKey,
    merge: mergeItems,
  });
  const { data: aliases = [] } = useQuery<{ stockItemId: number; aliasCode: string }[]>({
    queryKey: [STOCK_ITEMS_PATHS.codeAliases],
    queryFn: () => fetchStockItemCodeAliases<{ stockItemId: number; aliasCode: string }>(),
    staleTime: 60 * 1000,
  });

  return {
    displayItems: data?.data ?? [],
    totalItems: data?.total ?? 0,
    totalPages: data?.totalPages ?? 1,
    pager,
    aliasMap: buildAliasMap(aliases),
    isLoading,
    isError,
    error,
    refetch,
  };
}

/** Groups, grades, categories and locations, and the names the list shows for an item. */
export function useStockItemLookups(): StockItemLookups {
  const { data: stockGroups = [] } = useQuery<StockGroup[]>({ queryKey: [API.stockGroups.list.path] });
  const { data: stockGrades = [] } = useQuery<StockGrade[]>({ queryKey: [STOCK_ITEMS_PATHS.stockGrades] });
  const { data: stockCategories = [] } = useQuery<StockCategory[]>({
    queryKey: [STOCK_ITEMS_PATHS.stockCategories],
  });
  const { data: locations = [] } = useQuery<Location[]>({ queryKey: [API.locations.list.path] });
  return {
    stockGroups,
    stockGrades,
    stockCategories,
    locations,
    groupName: (id) => (id ? (stockGroups.find((group) => group.id === id)?.name ?? null) : null),
    gradeName: (id) => (id ? (stockGrades.find((grade) => grade.id === id)?.name ?? null) : null),
    categoryName: (id) => (id ? (stockCategories.find((category) => category.id === id)?.name ?? null) : null),
  };
}

/** The checked items; "select all" covers the items loaded so far. */
export function useStockItemSelection(displayItems: StockItem[]): StockItemSelection {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  return {
    selectedIds,
    allPageSelected: displayItems.length > 0 && displayItems.every((item) => selectedIds.includes(item.id)),
    selectAll: (checked) => setSelectedIds(checked ? displayItems.map((item) => item.id) : []),
    selectItem: (id, checked) =>
      setSelectedIds((prev) => (checked ? [...prev, id] : prev.filter((itemId) => itemId !== id))),
    clear: () => setSelectedIds([]),
  };
}
