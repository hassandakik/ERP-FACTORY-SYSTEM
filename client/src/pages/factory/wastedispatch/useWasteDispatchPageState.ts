import { useHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./useWasteDispatchModel.ts
import { useEffect, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";
import { readWasteJson } from "./optimizedData";
import { today } from "./utils";
import type { HistoryBale, HistoryResponse, PrintDispatch, SummaryResponse, WasteBale } from "./optimizedTypes";

export const GROUP_PAGE_SIZE = 25;

export const HISTORY_PAGE_SIZE = 10;

export function useWasteDispatchPageState() {
  const { toast } = useToast();
  const [search, setSearch] = useHistoryViewState("waste-dispatch:search", "");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [balePage, setBalePage] = useState(1);
  // Reuse the same preset-date contract as Analytics and Accounts.
  // All Time preserves the previously unfiltered history on first load.
  const [historyPeriod, setHistoryPeriod] = useHistoryViewState<PeriodFilterValue>("waste-dispatch:historyPeriod", () => getDefaultPeriodValue("all_time"));
  const historyStartDate = historyPeriod.fromDate;
  const historyEndDate = historyPeriod.toDate;
  const [historyView, setHistoryView] = useHistoryViewState<"condensed" | "detailed">("waste-dispatch:historyView", "condensed");
  const [scanInput, setScanInput] = useState("");
  const [dispatchDate, setDispatchDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [selected, setSelected] = useState<Map<number, WasteBale>>(new Map());
  const [expandedGroups, setExpandedGroups] = useHistoryViewState<Set<number>>("waste-dispatch:expandedGroups", new Set());
  const [expandedHistoryIds, setExpandedHistoryIds] = useHistoryViewState<Set<number>>("waste-dispatch:expandedHistoryIds", new Set());
  const [confirming, setConfirming] = useState(false);
  const [deleteDispatchId, setDeleteDispatchId] = useState<number | null>(null);
  const [printData, setPrintData] = useState<{ dispatch: PrintDispatch; bales: HistoryBale[] } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setBalePage(1);
      setExpandedGroups(new Set());
    }, 400);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setExpandedGroups(new Set());
  }, [balePage]);

  useEffect(() => {
    setExpandedHistoryIds(new Set());
  }, [historyStartDate, historyEndDate, historyView]);

  const summaryParams = new URLSearchParams({
    page: String(balePage),
    limit: String(GROUP_PAGE_SIZE),
  });
  if (debouncedSearch) summaryParams.set("search", debouncedSearch);

  const { data: summary, isLoading: summaryLoading } = useQuery<SummaryResponse>({
    queryKey: ["/api/factory/waste-dispatch/summary", balePage, debouncedSearch],
    queryFn: () => readWasteJson(`/api/factory/waste-dispatch/summary?${summaryParams.toString()}`),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    placeholderData: (previous) => previous,
  });

  // Load dispatches as the user scrolls; query keys include dates so old results never
  // appear in a newly filtered history. The server returns grand totals on page 1.
  const {
    data: history,
    isLoading: historyLoading,
    isError: historyError,
    error: historyFetchError,
    isFetchingNextPage: historyFetchingNextPage,
    hasNextPage: historyHasNextPage,
    fetchNextPage: fetchNextHistoryPage,
    refetch: refetchHistory,
  } = useInfiniteQuery({
    queryKey: ["/api/factory/waste-dispatch/history-summary", historyStartDate, historyEndDate],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ page: String(pageParam), limit: String(HISTORY_PAGE_SIZE) });
      if (historyStartDate) params.set("startDate", historyStartDate);
      if (historyEndDate) params.set("endDate", historyEndDate);
      return readWasteJson<HistoryResponse>(`/api/factory/waste-dispatch/history-summary?${params}`);
    },
    getNextPageParam: (lastPage) =>
      lastPage.pagination.page < lastPage.pagination.totalPages ? lastPage.pagination.page + 1 : undefined,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    const totalPages = summary?.pagination.totalPages || 1;
    if (balePage > totalPages) setBalePage(totalPages);
  }, [balePage, summary?.pagination.totalPages]);
  return {
    toast,
    search,
    setSearch,
    debouncedSearch,
    balePage,
    setBalePage,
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
    history,
    historyLoading,
    historyError,
    historyFetchError,
    historyFetchingNextPage,
    historyHasNextPage,
    fetchNextHistoryPage,
    refetchHistory,
  };
}
