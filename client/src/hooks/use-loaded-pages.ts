import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQuery, type UseQueryOptions, type UseQueryResult } from "@tanstack/react-query";
import type { ListPager, LoadMoreState } from "@/components/PaginationBar";

type PageQueryOptions<TPage> = UseQueryOptions<TPage, Error, TPage, readonly unknown[]>;

export interface LoadedPagesOptions<TPage, TRow> {
  /** Page state owned by the caller; it now means "pages loaded so far". */
  page: number;
  onPageChange: (page: number) => void;
  /** Company, filters and search. When it changes, only page 1 is requested again. */
  scope: string;
  /** The query for one page. Each page keeps its own key, so it is fetched once and cached. */
  pageQuery: (page: number) => PageQueryOptions<TPage>;
  /** `rowsOf`, `rowKey` and `merge` describe the response: declare them outside the component. */
  rowsOf: (page: TPage) => readonly TRow[] | undefined;
  /** Left out only for rows without an identity; a row that moved between pages then shows twice. */
  rowKey?: (row: TRow) => string | number;
  /** One response holding every loaded row. Totals come from the first page, `last` knows what is left. */
  merge: (first: TPage, rows: TRow[], last: TPage) => TPage;
}

/** Page 1 through the last page that has arrived without a gap. */
function arrivedPages<TPage>(first: TPage, later: readonly (TPage | undefined)[]): TPage[] {
  const gap = later.findIndex((page) => page === undefined);
  return [first, ...((gap === -1 ? later : later.slice(0, gap)) as TPage[])];
}

/** A row that moved to the next page while the reader scrolled appears once, at its first place. */
function uniqueRows<TRow>(rows: TRow[], rowKey: LoadedPagesOptions<unknown, TRow>["rowKey"]): TRow[] {
  if (!rowKey) return rows;
  const seen = new Set<string | number>();
  return rows.filter((row) => {
    const key = rowKey(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Back to one page while the scope changes, so a new search never asks for every page at once. */
function useScopedPageCount(page: number, scope: string, onPageChange: (page: number) => void) {
  const [settledScope, setSettledScope] = useState(scope);
  const isSettled = settledScope === scope;
  useEffect(() => {
    if (isSettled) return;
    setSettledScope(scope);
    if (page !== 1) onPageChange(1);
  }, [isSettled, onPageChange, page, scope]);
  return isSettled ? Math.max(1, page) : 1;
}

function combineLaterPages<TPage>(results: UseQueryResult<TPage, Error>[]) {
  return {
    pages: results.map((result) => result.data),
    isPending: results.some((result) => result.isLoading),
    isFetching: results.some((result) => result.isFetching),
    isError: results.some((result) => result.isError && result.data === undefined),
    refetches: results.map((result) => result.refetch),
  };
}

/** Which rows page 1 holds, or undefined while it is loading or still shows the previous filters. */
function firstPageRows<TPage, TRow>(
  page: TPage | undefined,
  { rowsOf, rowKey }: { rowsOf: (page: TPage) => readonly TRow[] } & Pick<LoadedPagesOptions<TPage, TRow>, "rowKey">
) {
  return page === undefined ? undefined : JSON.stringify(rowKey ? rowsOf(page).map(rowKey) : rowsOf(page));
}

/**
 * A record added or removed on page 1 pushes rows across every later page. Those pages are read
 * again, or the row that left page 1 would be on none of them.
 */
function useRefreshAfterShift(scope: string, firstRows: string | undefined, refetches: UseQueryResult["refetch"][]) {
  const seen = useRef<{ scope: string; firstRows: string } | null>(null);
  const latestRefetches = useRef(refetches);
  useEffect(() => {
    latestRefetches.current = refetches;
  }, [refetches]);
  useEffect(() => {
    if (firstRows === undefined) return;
    const before = seen.current;
    seen.current = { scope, firstRows };
    if (before?.scope !== scope || before.firstRows === firstRows) return;
    // A page already on its way, as after a save, is not asked for twice.
    for (const refetch of latestRefetches.current) void refetch({ cancelRefetch: false });
  }, [firstRows, scope]);
}

/**
 * A server-paged list that grows as the reader scrolls: page 1 first, then one more page each time
 * PaginationBar asks. Returns the page 1 query with `data` holding every loaded row, plus `pager`
 * for PaginationBar and `lastPage`, the newest response as it arrived, for lists without a total.
 */
export function useLoadedPages<TPage, TRow>(options: LoadedPagesOptions<TPage, TRow>) {
  const { pageQuery, rowsOf: listedRows, rowKey, merge } = options;
  // A reply without its list has no rows; it must not take the whole screen down.
  const rowsOf = useCallback((page: TPage) => listedRows(page) ?? [], [listedRows]);
  const loadedPages = useScopedPageCount(options.page, options.scope, options.onPageChange);
  const first = useQuery(pageQuery(1));
  const ready = first.data !== undefined && !first.isPlaceholderData;
  const later = useQueries({
    queries: Array.from({ length: ready ? loadedPages - 1 : 0 }, (_, index) => ({
      ...pageQuery(index + 2),
      // The first page alone keeps polling; it is where new records appear.
      refetchInterval: false as const,
      placeholderData: undefined,
    })),
    combine: combineLaterPages<TPage>,
  });

  const firstPage = first.data;
  const firstRows = useMemo(
    () => firstPageRows(ready ? firstPage : undefined, { rowsOf, rowKey }),
    [firstPage, ready, rowKey, rowsOf]
  );
  useRefreshAfterShift(options.scope, firstRows, later.refetches);
  const { data, lastPage } = useMemo(() => {
    if (firstPage === undefined) return { data: undefined, lastPage: undefined };
    const pages = arrivedPages(firstPage, later.pages);
    const latest = pages[pages.length - 1];
    if (pages.length === 1) return { data: firstPage, lastPage: latest };
    return { data: merge(firstPage, uniqueRows(pages.flatMap(rowsOf), rowKey), latest), lastPage: latest };
  }, [firstPage, later.pages, merge, rowKey, rowsOf]);

  const loadMore: LoadMoreState = {
    // Rows of the previous filters stay up while the new ones load; there is nothing to add to yet.
    isPending: later.isPending || first.isPlaceholderData,
    isError: later.isError,
    retry: () => {
      later.pages.forEach((page, index) => {
        if (page === undefined) void later.refetches[index]();
      });
    },
  };
  const pager: ListPager = { page: loadedPages, onPageChange: options.onPageChange, loadMore };
  const refetch = async () => {
    const [result] = await Promise.all([first.refetch(), ...later.refetches.map((refetchPage) => refetchPage())]);
    return result;
  };
  return { ...first, data, lastPage, refetch, isFetching: first.isFetching || later.isFetching, loadMore, pager };
}
