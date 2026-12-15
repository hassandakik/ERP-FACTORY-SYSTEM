// Extracted from ./StockEntryHistory.tsx: state, queries and handlers for StockEntryHistory.
import { defined } from "@shared/defined";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { canUseFactorySurface } from "@/lib/factoryClientAccess";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { fetchProduction, type ProductionResponse } from "../factory/factoryProductionTargetsModel";
import type { StockEntryWorker } from "./derived";
import type { GroupRow, StockEntryHistoryPage, StockEntryHistoryProps } from "./types";
import { buildStockEntryWorkerGroups, buildStockEntryWorkerTargets } from "./stockEntryHistoryWorkerGroups";
import { createStockEntryHistoryGroupBaleHelpers, groupBalesQuery, groupKey } from "./groupBaleHelpers";
import { useStockEntryHistoryMutations } from "./useStockEntryHistoryMutations";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
function fetchProductionForDay(targetDate: string | null) {
  const day = defined(targetDate, "production target date");
  return fetchProduction("daily", day, day);
}

export function useStockEntryHistoryModel({
  onActiveDateChange,
}: {
  onActiveDateChange: StockEntryHistoryProps["onActiveDateChange"];
}) {
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { selectedCompany } = useCompany();
  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60_000,
  });
  const companyAccess = myAccess?.companyId === selectedCompany?.id && selectedCompany?.id ? myAccess : undefined;
  const canReadWorkerPicker =
    canUseFactorySurface(companyAccess, "factory/stock-entry", ["hide_tab_stockentry_history"]) ||
    canUseFactorySurface(companyAccess, "factory/payroll-hub", ["hide_tab_payrollhub_workers"]);
  const canReadProductionTargets = canUseFactorySurface(companyAccess, "factory/stock-entry", [
    "hide_tab_stockentry_production_targets",
  ]);
  const today = toIsoLocalDate(new Date());

  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [selectedWorkerId, setSelectedWorkerId] = useState("all");
  const dateRangeValid = !!fromDate && !!toDate && fromDate <= toDate;
  const isSingleDay = dateRangeValid && fromDate === toDate;
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [includeUnassigned, setIncludeUnassigned] = useState(true);
  const [editingDateKey, setEditingDateKey] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"condensed" | "detailed">("condensed");
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    onActiveDateChange?.(isSingleDay ? fromDate : null);
  }, [onActiveDateChange, isSingleDay, fromDate]);

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(timeout);
  }, [search]);

  const useLite = viewMode === "condensed";
  const params = new URLSearchParams();
  if (dateRangeValid) {
    params.set("startDate", fromDate);
    params.set("endDate", toDate);
  }
  if (selectedWorkerId !== "all") params.set("workerId", selectedWorkerId);
  if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
  if (!includeUnassigned) params.set("includeUnassigned", "false");
  if (useLite) params.set("lite", "1");
  // Keep the initial response and detailed table small for broad historical ranges.
  params.set("limit", "100");

  const {
    data: historyPages,
    isLoading,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    isFetching,
    fetchNextPage,
  } = useInfiniteQuery<StockEntryHistoryPage, Error>({
    queryKey: companyQueryKey("/api/factory/bales/stock-entry-history", selectedCompany?.id, params.toString()),
    initialPageParam: 1,
    queryFn: async ({ pageParam, signal }) => {
      const pageParams = new URLSearchParams(params);
      pageParams.set("page", String(pageParam));
      const response = await fetch(`/api/factory/bales/stock-entry-history?${pageParams.toString()}`, {
        credentials: "include",
        signal,
      });
      if (!response.ok) throw new Error(`Stock entry history failed: ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data.items)) throw new Error("Invalid response: items is not an array");
      return data as StockEntryHistoryPage;
    },
    getNextPageParam: (lastPage) => (lastPage.hasNextPage ? lastPage.page + 1 : undefined),
    enabled: Boolean(selectedCompany?.id) && dateRangeValid,
    staleTime: 30_000,
    refetchOnMount: true,
    // Refocusing the browser (including after Find) must not replay every loaded page.
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  });

  useEffect(() => {
    const element = loadMoreRef.current;
    if (!element || !hasNextPage || isFetching || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void fetchNextPage({ cancelRefetch: false });
      },
      { rootMargin: "300px" }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasNextPage, isFetching, fetchNextPage, viewMode]);

  const firstPage = historyPages?.pages[0];
  const groups: GroupRow[] = useMemo(() => historyPages?.pages.flatMap((page) => page.items) ?? [], [historyPages]);
  const allBales = useMemo(() => groups.flatMap((group) => group.bales ?? []), [groups]);
  const totalBales = firstPage?.totalBales ?? 0;
  const totalWeight = firstPage?.totalWeight ?? 0;

  const { data: workers = [] } = useQuery<StockEntryWorker[]>({
    queryKey: companyQueryKey("/api/factory/workers?profile=picker", selectedCompany?.id),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    enabled: canReadWorkerPicker,
  });

  const targetDate = isSingleDay ? fromDate : null;
  const { data: productionTargets } = useQuery<ProductionResponse>({
    // prettier-ignore
    queryKey: companyQueryKey("/api/factory/staff-tracking", selectedCompany?.id, "production", "daily", targetDate, targetDate),
    queryFn: () => fetchProductionForDay(targetDate),
    enabled: canReadProductionTargets && Boolean(targetDate),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const workerTargets = useMemo(() => buildStockEntryWorkerTargets(productionTargets), [productionTargets]);

  const workerGroups = useMemo(
    () => buildStockEntryWorkerGroups(groups, workerTargets, workers),
    [groups, workerTargets, workers]
  );

  const expandedGroups = useMemo(
    () =>
      useLite && dateRangeValid && selectedCompany?.id
        ? groups.filter(
            (group) =>
              expandedKeys.has(String(group.workerId ?? "unassigned")) && expandedKeys.has(groupKey(group) + "-bales")
          )
        : [],
    [useLite, dateRangeValid, selectedCompany?.id, groups, expandedKeys]
  );
  const groupBaleQueries = useQueries({
    queries: expandedGroups.map((group) => groupBalesQuery(group, selectedCompany?.id, params)),
  });

  const { getGroupBales, resolveGroupBaleIds, isGroupBalesLoading } = createStockEntryHistoryGroupBaleHelpers({
    useLite,
    groupBaleQueries: new Map(expandedGroups.map((group, index) => [groupKey(group), groupBaleQueries[index]])),
    queryClient,
    params,
    companyId: selectedCompany?.id,
  });

  function toggleExpand(key: string) {
    setExpandedKeys((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const { updateDateMutation, bulkAssignMutation } = useStockEntryHistoryMutations({
    fromActive: isSingleDay,
    fromDate: fromDate || today,
    today,
    setEditingDateKey,
  });

  return {
    formatDisplayDate,
    toast,
    fromDate,
    setFromDate,
    toDate,
    setToDate,
    selectedWorkerId,
    setSelectedWorkerId,
    dateRangeValid,
    loadMoreRef,
    search,
    setSearch,
    includeUnassigned,
    setIncludeUnassigned,
    editingDateKey,
    setEditingDateKey,
    viewMode,
    setViewMode,
    expandedKeys,
    historyPages,
    isLoading,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    isFetching,
    fetchNextPage,
    firstPage,
    groups,
    allBales,
    totalBales,
    totalWeight,
    workers,
    workerTargets,
    workerGroups,
    getGroupBales,
    resolveGroupBaleIds,
    isGroupBalesLoading,
    toggleExpand,
    updateDateMutation,
    bulkAssignMutation,
  };
}

export type StockEntryHistoryModel = ReturnType<typeof useStockEntryHistoryModel>;
