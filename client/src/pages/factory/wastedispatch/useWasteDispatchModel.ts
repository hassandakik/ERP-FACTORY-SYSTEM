import { useWasteDispatchMoney } from "./useWasteDispatchMoney";
/**
 * Data and selection model for the Waste Dispatch page.
 *
 * Extracted from WasteDispatchOptimized.tsx during the P1 god-file split.
 * Owns the paged summary/history queries, the lazy per-group and per-dispatch
 * bale detail queries, the bale selection state, and the submit/delete
 * mutations — so the page component can stay pure composition.
 */

import { useMutation } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { fetchHistoryBales } from "./optimizedData";
import { printDispatchDocument } from "./optimizedPrint";
import type { HistoryItem } from "./optimizedTypes";
import { useWasteDispatchPageState } from "./useWasteDispatchPageState";
import {
  useWasteDispatchSelection,
  DETAIL_STALE_MS,
  errorMessage,
  isGloballyHandled,
} from "./useWasteDispatchSelection";

export function useWasteDispatchModel() {
  const fmt = useWasteDispatchMoney();
  const wasteDispatchPageState = useWasteDispatchPageState();
  const {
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
    summaryError,
    refetchSummary,
    history,
    historyLoading,
    historyError,
    historyFetchError,
    historyFetchingNextPage,
    historyHasNextPage,
    fetchNextHistoryPage,
    refetchHistory,
  } = wasteDispatchPageState;

  const wasteDispatchSelection = useWasteDispatchSelection({
    companyId,
    summary,
    history,
    expandedGroups,
    debouncedSearch,
    selected,
    setSelected,
    setExpandedGroups,
    toast,
    setScanInput,
    scanInput,
    dispatchDate,
    notes,
    setNotes,
    setConfirming,
    setPrintData,
  });
  const {
    groups,
    summaryTotals,
    summaryPagination,
    historyItems,
    historyPagination,
    historyTotals,
    groupQueryById,
    selectedBales,
    selectedTotals,
    clearSelectedBales,
    toggleBale,
    toggleExpandGroup,
    toggleGroupSelection,
    selectAllMutation,
    scanReference,
    handleScan,
    invalidateWasteReads,
    submitMutation,
  } = wasteDispatchSelection;

  const deleteDispatchMutation = useDeleteWasteDispatch({
    companyId,
    toast,
    setDeleteDispatchId,
    setExpandedHistoryIds,
    invalidateWasteReads,
  });

  const toggleHistoryItem = (id: number) => {
    setExpandedHistoryIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleHistoryPrint = async (dispatch: HistoryItem) => {
    try {
      const bales = await queryClient.fetchQuery({
        queryKey: companyQueryKey("/api/factory/waste-dispatch/history-bales", companyId, dispatch.id),
        queryFn: () => fetchHistoryBales(dispatch.id),
        staleTime: DETAIL_STALE_MS,
      });
      printDispatchDocument(dispatch, bales, fmt);
    } catch (error: unknown) {
      toast({ title: "Could not load dispatch", description: errorMessage(error), variant: "destructive" });
    }
  };

  return {
    // state
    companyId,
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
    expandedGroups,
    expandedHistoryIds,
    confirming,
    setConfirming,
    deleteDispatchId,
    setDeleteDispatchId,
    printData,
    setPrintData,
    // data
    summaryLoading,
    summaryError,
    refetchSummary,
    historyLoading,
    historyError,
    historyFetchError,
    historyFetchingNextPage,
    historyHasNextPage,
    fetchNextHistoryPage,
    refetchHistory,
    groups,
    summaryTotals,
    summaryPagination,
    historyItems,
    historyPagination,
    historyTotals,
    groupQueryById,
    selectedBales,
    selectedTotals,
    // actions
    clearSelectedBales,
    toggleBale,
    toggleExpandGroup,
    toggleGroupSelection,
    selectAllMutation,
    handleScan,
    scanReference,
    submitMutation,
    deleteDispatchMutation,
    toggleHistoryItem,
    handleHistoryPrint,
  };
}

function useDeleteWasteDispatch({
  companyId,
  toast,
  setDeleteDispatchId,
  setExpandedHistoryIds,
  invalidateWasteReads,
}: Pick<
  ReturnType<typeof useWasteDispatchPageState>,
  "companyId" | "toast" | "setDeleteDispatchId" | "setExpandedHistoryIds"
> &
  Pick<ReturnType<typeof useWasteDispatchSelection>, "invalidateWasteReads">) {
  const deleteDispatchMutation = useMutation({
    mutationFn: async (id: number) => {
      const response = await apiRequest("DELETE", `/api/factory/waste-dispatch/${id}`);
      return response.json();
    },
    onSuccess: (result, id) => {
      invalidateWasteReads();
      queryClient.removeQueries({
        queryKey: companyQueryKey("/api/factory/waste-dispatch/history-bales", companyId, id),
      });
      setDeleteDispatchId(null);
      setExpandedHistoryIds((previous) => {
        const next = new Set(previous);
        next.delete(id);
        return next;
      });
      toast({ title: "Dispatch deleted", description: `${result.restoredBales} bale(s) restored to stock.` });
    },
    onError: (error: unknown) => {
      if (isGloballyHandled(error)) return;
      toast({ title: "Delete failed", description: errorMessage(error), variant: "destructive" });
      setDeleteDispatchId(null);
    },
  });
  return deleteDispatchMutation;
}
