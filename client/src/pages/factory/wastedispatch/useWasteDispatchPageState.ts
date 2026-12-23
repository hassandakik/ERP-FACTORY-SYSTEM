import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
import { useUpdateEffect } from "@/hooks/use-update-effect";
// Extracted from ./useWasteDispatchModel.ts
import { useEffect, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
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

  useUpdateEffect(() => setExpandedGroups(new Set()), [balePage]);
  useUpdateEffect(() => setExpandedHistoryIds(new Set()), [historyStartDate, historyEndDate, historyView]);

  const summaryParams = new URLSearchParams({
    page: String(balePage),
    limit: String(GROUP_PAGE_SIZE),
  });
  if (debouncedSearch) summaryParams.set("search", debouncedSearch);

  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
    refetch: refetchSummary,
  } = useQuery<SummaryResponse>({
    queryKey: companyQueryKey("/api/factory/waste-dispatch/summary", companyId, balePage, debouncedSearch),
    queryFn: () => readWasteJson(`/api/factory/waste-dispatch/summary?${summaryParams.toString()}`),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    placeholderData: (previous) => previous,
  });

  const {
    data: history,
    isLoading: historyLoading,
    isError: historyError,
    error: historyFetchError,
    isFetchingNextPage: historyFetchingNextPage,
    hasNextPage: historyHasNextPage,
    fetchNextPage: fetchNextHistoryPage,
    refetch: refetchHistory,
  } = useWasteDispatchHistory(companyId, historyStartDate, historyEndDate);

  useEffect(() => {
    const totalPages = summary?.pagination.totalPages || 1;
    if (balePage > totalPages) setBalePage(totalPages);
  }, [balePage, summary?.pagination.totalPages]);
  return {
    companyId,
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
    summaryError: summaryError && !summary,
    refetchSummary,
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

// Load dispatches as the user scrolls; query keys include dates so old results never
// appear in a newly filtered history. The server returns grand totals on page 1.
function useWasteDispatchHistory(companyId: number | undefined, startDate: string, endDate: string) {
  return useInfiniteQuery({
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
}
