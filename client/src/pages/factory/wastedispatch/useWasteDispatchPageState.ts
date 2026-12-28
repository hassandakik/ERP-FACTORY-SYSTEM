import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
import { useUpdateEffect } from "@/hooks/use-update-effect";
// Extracted from ./useWasteDispatchModel.ts
import { useEffect, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import { readWasteJson } from "./optimizedData";
import { today } from "./utils";
import type { HistoryBale, HistoryResponse, PrintDispatch, SummaryResponse, WasteBale } from "./optimizedTypes";

const useView = scopedHistoryViewState("waste-dispatch");

export const GROUP_PAGE_SIZE = 25;

export const HISTORY_PAGE_SIZE = 10;

type WasteGroup = SummaryResponse["groups"][number];
const groupsOf = (response: SummaryResponse) => response.groups;
const groupKey = (group: WasteGroup) => group.productId;
const mergeGroups = (first: SummaryResponse, groups: WasteGroup[]): SummaryResponse => ({ ...first, groups });

function readWasteSummary(page: number, search: string) {
  const params = new URLSearchParams({ page: String(page), limit: String(GROUP_PAGE_SIZE) });
  if (search) params.set("search", search);
  return readWasteJson<SummaryResponse>(`/api/factory/waste-dispatch/summary?${params.toString()}`);
}

function useWasteSummaryPages(
  companyId: number | undefined,
  search: string,
  page: number,
  setPage: (page: number) => void
) {
  return useLoadedPages({
    page,
    onPageChange: setPage,
    scope: JSON.stringify([companyId, search]),
    rowsOf: groupsOf,
    rowKey: groupKey,
    merge: mergeGroups,
    pageQuery: (requestedPage) => ({
      queryKey: companyQueryKey("/api/factory/waste-dispatch/summary", companyId, requestedPage, search),
      queryFn: () => readWasteSummary(requestedPage, search),
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      placeholderData: (previous) => previous,
    }),
  });
}

export function useWasteDispatchPageState() {
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const [search, setSearch] = useView("search", "");
  const [debouncedSearch, setDebouncedSearch] = useState(() => search.trim());
  const [balePage, setBalePage] = useState(1);
  // Reuse the same preset-date contract as Analytics and Accounts.
  // All Time preserves the previously unfiltered history on first load.
  const [historyPeriod, setHistoryPeriod] = useView("historyPeriod", () => getDefaultPeriodValue("all_time"));
  const historyStartDate = historyPeriod.fromDate;
  const historyEndDate = historyPeriod.toDate;
  const [historyView, setHistoryView] = useView<"condensed" | "detailed">("historyView", "condensed");
  const [scanInput, setScanInput] = useState("");
  const [dispatchDate, setDispatchDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [selected, setSelected] = useState<Map<number, WasteBale>>(new Map());
  const [expandedGroups, setExpandedGroups] = useView("expandedGroups", new Set<number>());
  const [expandedHistoryIds, setExpandedHistoryIds] = useView("expandedHistoryIds", new Set<number>());
  const [confirming, setConfirming] = useState(false);
  const [deleteDispatchId, setDeleteDispatchId] = useState<number | null>(null);
  const [printData, setPrintData] = useState<{ dispatch: PrintDispatch; bales: HistoryBale[] } | null>(null);

  useEffect(() => {
    // A visit restored with its search already applied must keep its expanded groups.
    if (search.trim() === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setBalePage(1);
      setExpandedGroups(new Set());
    }, 400);
    return () => window.clearTimeout(timer);
  }, [search, debouncedSearch, setExpandedGroups]);

  useUpdateEffect(() => setExpandedHistoryIds(new Set()), [historyStartDate, historyEndDate, historyView]);

  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
    refetch: refetchSummary,
    pager: groupsPager,
  } = useWasteSummaryPages(companyId, debouncedSearch, balePage, setBalePage);

  const dispatchHistory = useWasteDispatchHistory(companyId, historyStartDate, historyEndDate);

  useEffect(() => {
    const totalPages = summary?.pagination.totalPages || 1;
    if (balePage > totalPages) setBalePage(totalPages);
  }, [balePage, summary?.pagination.totalPages]);
  return {
    ...dispatchHistory,
    companyId,
    toast,
    search,
    setSearch,
    debouncedSearch,
    groupsPager,
    historyPeriod,
    setHistoryPeriod,
    historyView,
    setHistoryView,
    scanInput,
    setScanInput,
    dispatchDate,
    setDispatchDate,
    notes,
    setNotes,
    selected,
    setSelected,
    expandedGroups,
    setExpandedGroups,
    expandedHistoryIds,
    setExpandedHistoryIds,
    confirming,
    setConfirming,
    deleteDispatchId,
    setDeleteDispatchId,
    printData,
    setPrintData,
    summary,
    summaryLoading,
    summaryError: summaryError && !summary,
    refetchSummary,
  };
}

// Load dispatches as the user scrolls; query keys include dates so old results never
// appear in a newly filtered history. The server returns grand totals on page 1.
function useWasteDispatchHistory(companyId: number | undefined, startDate: string, endDate: string) {
  const query = useInfiniteQuery({
    queryKey: companyQueryKey("/api/factory/waste-dispatch/history-summary", companyId, startDate, endDate),
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ page: String(pageParam), limit: String(HISTORY_PAGE_SIZE) });
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      return readWasteJson<HistoryResponse>(`/api/factory/waste-dispatch/history-summary?${params}`);
    },
    getNextPageParam: (lastPage) =>
      lastPage.pagination.page < lastPage.pagination.totalPages ? lastPage.pagination.page + 1 : undefined,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return {
    history: query.data,
    historyLoading: query.isLoading,
    historyError: query.isError,
    historyFetchError: query.error,
    historyFetchingNextPage: query.isFetchingNextPage,
    historyHasNextPage: query.hasNextPage,
    fetchNextHistoryPage: query.fetchNextPage,
    refetchHistory: query.refetch,
  };
}
