// Extracted from ./useBalesHistoryUiState.ts
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { useState } from "react";
import { useQuery, type UseQueryOptions } from "@tanstack/react-query";
import { useDebounce } from "@/hooks/use-debounce";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { getQueryFn } from "@/lib/queryClient";
import type { ServerHeaderState } from "@/pages/stock-ledger/ServerHeaderFilterMenu";
import type { BaleRow, BalesPage } from "./useBalesHistoryModelTypes";
import { API } from "@/lib/api/endpoints";

const endpoint = API.factory.bales.path;

/** A text search spans production dates. Only effective filters identify a result set. */
function toolbarFilters(search: string, date: string, status: string, batch: string) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  else if (date) params.set("date", date);
  if (status !== "all") params.set("status", status);
  if (batch !== "all") params.set("mixBatchId", batch);
  return params.toString();
}

/** A reply without a list shows no bales, as the page itself reads it, instead of failing the whole screen. */
const balesOf = (response: Partial<BalesPage>) => response.items ?? [];
const baleKey = (row: BaleRow) => row.bale.id;
const mergeBales = (first: BalesPage, items: BaleRow[]): BalesPage => ({ ...first, items });

function balesPageQuery(companyId: number | undefined | null, filters: string, page: number, headerQuery = "") {
  const params = new URLSearchParams(filters);
  params.set("lite", "1");
  params.set("page", String(page));
  params.set("limit", "100");
  if (headerQuery) params.set("headerFilters", headerQuery);
  const url = `${endpoint}?${params}`;
  const options: UseQueryOptions<BalesPage, Error, BalesPage, readonly unknown[]> = {
    queryKey: companyQueryKey(endpoint, companyId, filters, page, ...(headerQuery ? [headerQuery] : [])),
    queryFn: (context) => getQueryFn<BalesPage>({ on401: "throw" })({ ...context, queryKey: [url] }),
    enabled: Boolean(companyId),
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: true,
  };
  return { url, options };
}

/** Rules belong to one company and toolbar result (`scope`); changing either starts with none. */
function useScopedRules(scope: string) {
  const [rules, setRules] = useState({ scope, query: "" });
  return { query: rules.scope === scope ? rules.query : "", setQuery: (query: string) => setRules({ scope, query }) };
}

/** The page number resets to 1 whenever the result set (`key`) changes. */
function usePaging(key: string) {
  const [paging, setPaging] = useState({ key, page: 1 });
  const sameResults = paging.key === key;
  const currentPage = sameResults ? paging.page : 1;
  const setCurrentPage = (page: number) => setPaging({ key, page });
  if (!sameResults) setCurrentPage(1);
  return { currentPage, setCurrentPage };
}

function columnRulesOf(state: ServerHeaderState, list: BalesPage | undefined, overview: BaleRow[] | undefined) {
  const active = Boolean(state.query);
  return {
    state,
    overviewItems: active ? (overview ?? null) : null,
    unfilteredTotal: active ? (list?.unfilteredTotal ?? null) : null,
  };
}

/**
 * Bales History reads 100 bales at a time and adds the next 100 as the reader scrolls. Column rules travel as
 * `headerFilters` and are applied by the server before its count and page;
 * they belong to one company and toolbar result and reset when either changes.
 * While rules are active the overview cards keep the unfiltered first page.
 */
export function useBalesHistoryPage(
  companyId: number | undefined | null,
  date: string,
  status: string,
  batch: string,
  searchTerm: string
) {
  const search = useDebounce(searchTerm.trim(), 300);
  const filters = toolbarFilters(search, date, status, batch);
  const scope = `${companyId}|${filters}`;
  const rules = useScopedRules(scope);
  const { currentPage, setCurrentPage } = usePaging(`${scope}|${rules.query}`);
  const pageQuery = (page: number) => balesPageQuery(companyId, filters, page, rules.query);
  const list = useLoadedPages({
    page: currentPage,
    onPageChange: setCurrentPage,
    scope: `${scope}|${rules.query}`,
    rowsOf: balesOf,
    rowKey: baleKey,
    merge: mergeBales,
    pageQuery: (page) => pageQuery(page).options,
  });
  const overview = useQuery(balesPageQuery(companyId, filters, 1).options);
  return {
    balesResponse: list.data,
    isLoading: list.isLoading,
    balesPager: list.pager,
    columnRules: columnRulesOf({ ...rules, queryUrl: pageQuery(1).url }, list.data, overview.data?.items),
  };
}
