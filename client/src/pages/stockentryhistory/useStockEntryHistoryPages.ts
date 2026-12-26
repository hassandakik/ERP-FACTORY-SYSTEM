/**
 * The paged Stock Entry History groups (100 a page, loaded on scroll) and their
 * column rules. Rules travel as `headerFilters`; the server applies them to the
 * whole toolbar result before its group count and page, so later pages hold the
 * next matching groups. Rules belong to one company and toolbar scope and reset
 * when either changes; switching between condensed and detailed keeps them.
 * While rules are active the summary cards read the unfiltered totals.
 */
import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { fetchContinuousJson } from "@/lib/continuousListClient";
import type { ServerHeaderState } from "@/pages/stock-ledger/ServerHeaderFilterMenu";
import type { StockEntryHistoryPage } from "./types";
import { stockItemsText } from "@/i18n/catalog/stock-items";

async function readPage(endpoint: string, params: URLSearchParams, page: number, signal?: AbortSignal) {
  const pageParams = new URLSearchParams(params);
  pageParams.set("page", String(page));
  const data = await fetchContinuousJson<StockEntryHistoryPage>(`${endpoint}?${pageParams}`, {
    signal,
    fallbackError: stockItemsText("stock-items.stockEntryHistoryFailed"),
  });
  if (!Array.isArray(data.items)) throw new Error(stockItemsText("stock-items.invalidResponseItemsIs"));
  return data;
}

function useScopedRules(scope: string) {
  const [rules, setRules] = useState({ scope, query: "" });
  return { query: rules.scope === scope ? rules.query : "", setQuery: (query: string) => setRules({ scope, query }) };
}

/**
 * `endpoint` is the bounded stock-entry history read; `params` is the toolbar
 * request (with `limit` and, in the condensed view, `lite`).
 */
export function useStockEntryHistoryPages(
  endpoint: string,
  companyId: number | undefined,
  params: URLSearchParams,
  enabled: boolean
) {
  const toolbar = new URLSearchParams(params);
  toolbar.delete("lite");
  const rules = useScopedRules(`${companyId}|${toolbar}`);
  const listParams = new URLSearchParams(params);
  if (rules.query) listParams.set("headerFilters", rules.query);
  const pages = useInfiniteQuery<StockEntryHistoryPage, Error>({
    queryKey: companyQueryKey(endpoint, companyId, listParams.toString()),
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => readPage(endpoint, listParams, Number(pageParam), signal),
    getNextPageParam: (lastPage) => (lastPage.hasNextPage ? lastPage.page + 1 : undefined),
    enabled,
    staleTime: 30_000,
    refetchOnMount: true,
    // Refocusing the browser (including after Find) must not replay every loaded page.
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  });
  const overviewParams = new URLSearchParams(toolbar);
  overviewParams.set("lite", "1");
  overviewParams.set("limit", "1");
  const overview = useQuery({
    queryKey: companyQueryKey(endpoint, companyId, "overview", overviewParams.toString()),
    queryFn: ({ signal }) => readPage(endpoint, overviewParams, 1, signal),
    enabled: enabled && Boolean(rules.query),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const facetParams = new URLSearchParams(toolbar);
  facetParams.set("pagination", "1");
  const state: ServerHeaderState = { ...rules, queryUrl: `${endpoint}?${facetParams}` };
  return { pages, columnRules: { state, overview: rules.query ? (overview.data ?? null) : null } };
}
