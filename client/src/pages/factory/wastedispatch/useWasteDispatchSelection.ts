// Extracted from ./useWasteDispatchModel.ts
import { useMemo, type KeyboardEvent } from "react";
import { useMutation, useQueries } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { baleMatchesSearch, fetchGroupBales, readWasteJson } from "./optimizedData";
import type { GroupSummary, HistoryBale, WasteBale } from "./optimizedTypes";
import type { useWasteDispatchPageState } from "./useWasteDispatchPageState";
import { GROUP_PAGE_SIZE, HISTORY_PAGE_SIZE } from "./useWasteDispatchPageState";

export const DETAIL_STALE_MS = 5 * 60_000;

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function isGloballyHandled(error: unknown): boolean {
  return Boolean(
    typeof error === "object" &&
    error !== null &&
    "_handledGlobally" in error &&
    (error as { _handledGlobally?: boolean })._handledGlobally
  );
}

export function useWasteDispatchSelection({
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
}: Pick<
  ReturnType<typeof useWasteDispatchPageState>,
  | "companyId"
  | "summary"
  | "history"
  | "expandedGroups"
  | "debouncedSearch"
  | "selected"
  | "setSelected"
  | "setExpandedGroups"
  | "toast"
  | "setScanInput"
  | "scanInput"
  | "dispatchDate"
  | "notes"
  | "setNotes"
  | "setConfirming"
  | "setPrintData"
>) {
  const groups = useMemo(() => summary?.groups ?? [], [summary?.groups]);
  const summaryTotals = summary?.totals ?? { bales: 0, weight: 0, cost: 0 };
  const summaryPagination = summary?.pagination ?? { page: 1, limit: GROUP_PAGE_SIZE, total: 0, totalPages: 1 };
  const historyItems = useMemo(() => history?.pages.flatMap((page) => page.items) ?? [], [history?.pages]);
  const historyPagination = history?.pages[0]?.pagination ?? {
    page: 1,
    limit: HISTORY_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  };
  const historyTotals = history?.pages[0]?.totals ?? { bales: 0, weightKg: 0, amount: 0 };

  const visibleExpandedProductIds = useMemo(
    () => Array.from(expandedGroups).filter((productId) => groups.some((group) => group.productId === productId)),
    [expandedGroups, groups]
  );
  const groupQueries = useQueries({
    queries: visibleExpandedProductIds.map((productId) => ({
      queryKey: companyQueryKey("/api/factory/waste-dispatch/group-bales", companyId, productId, debouncedSearch),
      queryFn: () => fetchGroupBales(productId, debouncedSearch),
      staleTime: DETAIL_STALE_MS,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    })),
  });
  const groupQueryById = useMemo(
    () => new Map(visibleExpandedProductIds.map((productId, index) => [productId, groupQueries[index]])),
    [visibleExpandedProductIds, groupQueries]
  );

  const selectedBales = useMemo(() => Array.from(selected.values()), [selected]);
  const selectedTotals = useMemo(
    () => ({
      weight: selectedBales.reduce((sum, bale) => sum + Number(bale.weightKg || 0), 0),
      cost: selectedBales.reduce((sum, bale) => sum + Number(bale.totalCost || 0), 0),
    }),
    [selectedBales]
  );

  const clearSelectedBales = () => setSelected(new Map<number, WasteBale>());

  const toggleBale = (bale: WasteBale) => {
    setSelected((previous) => {
      const next = new Map(previous);
      if (next.has(bale.id)) next.delete(bale.id);
      else next.set(bale.id, bale);
      return next;
    });
  };

  const toggleExpandGroup = (productId: number) => {
    setExpandedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const toggleGroupSelection = async (group: GroupSummary) => {
    try {
      const bales = await queryClient.fetchQuery({
        queryKey: companyQueryKey(
          "/api/factory/waste-dispatch/group-bales",
          companyId,
          group.productId,
          debouncedSearch
        ),
        queryFn: () => fetchGroupBales(group.productId, debouncedSearch),
        staleTime: DETAIL_STALE_MS,
      });
      setSelected((previous) => {
        const allSelected = bales.length > 0 && bales.every((bale) => previous.has(bale.id));
        const next = new Map(previous);
        for (const bale of bales) {
          if (allSelected) next.delete(bale.id);
          else next.set(bale.id, bale);
        }
        return next;
      });
    } catch (error: unknown) {
      toast({ title: "Could not load product bales", description: errorMessage(error), variant: "destructive" });
    }
  };

  const selectAllMutation = useMutation({
    mutationFn: async () => {
      const params = new URLSearchParams();
      if (debouncedSearch) params.set("search", debouncedSearch);
      return readWasteJson<{ bales: WasteBale[] }>(`/api/factory/waste-dispatch/select-all?${params.toString()}`);
    },
    onSuccess: ({ bales }) => {
      setSelected(new Map(bales.map((bale) => [bale.id, bale])));
      toast({ title: "Selection updated", description: `${bales.length} matching bale(s) selected.` });
    },
    onError: (error: unknown) => {
      toast({ title: "Could not select bales", description: errorMessage(error), variant: "destructive" });
    },
  });

  const scanReference = async (code: string) => {
    const reference = code.trim();
    if (!reference) return;
    try {
      const response = await readWasteJson<{ bale: WasteBale }>(
        `/api/factory/waste-dispatch/scan?ref=${encodeURIComponent(reference)}`
      );
      setSelected((previous) => new Map(previous).set(response.bale.id, response.bale));
      if (baleMatchesSearch(response.bale, debouncedSearch)) {
        setExpandedGroups((previous) => new Set(previous).add(response.bale.productId));
      }
      setScanInput("");
      toast({ title: "Bale added", description: `${response.bale.referenceNumber} — ${response.bale.productName}` });
    } catch (error: unknown) {
      toast({ title: "Not found", description: errorMessage(error), variant: "destructive" });
      setScanInput("");
    }
  };

  const handleScan = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void scanReference(scanInput);
    }
  };

  const invalidateWasteReads = () => {
    void queryClient.invalidateQueries({ queryKey: ["/api/factory/waste-dispatch/summary"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/factory/waste-dispatch/group-bales"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/factory/waste-dispatch/history-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/factory/waste-dispatch/history-bales"] });
  };

  const submitMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/factory/waste-dispatch/submit", {
        baleIds: Array.from(selected.keys()),
        dispatchDate,
        notes: notes.trim() || undefined,
      });
      return response.json();
    },
    onSuccess: (result) => {
      const dispatchedBales: HistoryBale[] = Array.from(selected.values()).map((bale) => ({
        id: bale.id,
        referenceNumber: bale.referenceNumber,
        productName: bale.productName,
        weightKg: bale.weightKg,
        totalCost: bale.totalCost,
      }));
      invalidateWasteReads();
      setSelected(new Map<number, WasteBale>());
      setExpandedGroups(new Set());
      setNotes("");
      setConfirming(false);
      setPrintData({
        dispatch: {
          dispatchNumber: result.dispatch.dispatchNumber,
          dispatchDate: result.dispatch.dispatchDate,
          notes: result.dispatch.notes,
        },
        bales: dispatchedBales,
      });
      toast({
        title: "Waste disposed",
        description: `${result.totalBales} bale(s) marked as disposed (${result.dispatch.dispatchNumber})`,
      });
    },
    onError: (error: unknown) => {
      if (isGloballyHandled(error)) return;
      toast({ title: "Save failed", description: errorMessage(error), variant: "destructive" });
      setConfirming(false);
    },
  });
  return {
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
  };
}
