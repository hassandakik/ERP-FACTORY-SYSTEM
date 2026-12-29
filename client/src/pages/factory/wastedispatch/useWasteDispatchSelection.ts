// Extracted from ./useWasteDispatchModel.ts
import { useMemo, type KeyboardEvent, type Dispatch, type SetStateAction } from "react";
import { useQueries } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { baleMatchesSearch, fetchGroupBales, readWasteJson } from "./optimizedData";
import type { GroupSummary, HistoryBale, WasteBale } from "./optimizedTypes";
import type { useWasteDispatchPageState } from "./useWasteDispatchPageState";
import { GROUP_PAGE_SIZE, HISTORY_PAGE_SIZE } from "./useWasteDispatchPageState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";
import { useSaveAction } from "@/hooks/use-save-action";
import { isHandledGlobally } from "@/lib/saveErrorToast";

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

const groupBalesQuery = (companyId: number | undefined, productId: number, search: string) => ({
  queryKey: companyQueryKey("/api/factory/waste-dispatch/group-bales", companyId, productId, search),
  queryFn: () => fetchGroupBales(productId, search),
  staleTime: DETAIL_STALE_MS,
});

const invalidateWasteReads = () => {
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/waste-dispatch/summary"] });
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/waste-dispatch/group-bales"] });
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/waste-dispatch/history-summary"] });
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/waste-dispatch/history-bales"] });
};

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
  const { t } = useModuleTranslation(factoryRawCatalog);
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
      ...groupBalesQuery(companyId, productId, debouncedSearch),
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

  const toggleBale = createToggleBale({ setSelected });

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
      const bales = await queryClient.fetchQuery(groupBalesQuery(companyId, group.productId, debouncedSearch));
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
      toast({ title: t("factory-raw.couldNotLoadProduct"), description: errorMessage(error), variant: "destructive" });
    }
  };

  const selectAllMutation = useSaveAction({
    mutationFn: createSelectAllRequest({ debouncedSearch }),
    success: ({ bales }) => ({
      title: t("factory-raw.selectionUpdated"),
      description: t("factory-raw.matchingBaleSSelected", { count: String(bales.length) }),
    }),
    onSaved: ({ bales }) => setSelected(new Map(bales.map((bale) => [bale.id, bale]))),
    errorTitle: t("factory-raw.couldNotSelectBales"),
    errorText: (error) => errorMessage(error),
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
      toast({
        title: t("factory-raw.baleAdded"),
        description: `${response.bale.referenceNumber} — ${response.bale.productName}`,
      });
    } catch (error: unknown) {
      toast({ title: t("factory-raw.notFound"), description: errorMessage(error), variant: "destructive" });
      setScanInput("");
    }
  };

  const handleScan = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void scanReference(scanInput);
    }
  };

  const submitMutation = useSaveAction({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/factory/waste-dispatch/submit", {
        baleIds: Array.from(selected.keys()),
        dispatchDate,
        notes: notes.trim() || undefined,
      });
      return response.json();
    },
    success: (result) => ({
      title: t("factory-raw.wasteDisposed"),
      description: t("factory-raw.baleSMarkedAs", {
        totalBales: String(result.totalBales),
        dispatchNumber: String(result.dispatch.dispatchNumber),
      }),
    }),
    onSaved: (result) => {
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
    },
    errorTitle: t("factory-raw.saveFailed"),
    errorText: (error) => errorMessage(error),
    onFailed: (error) => {
      if (isHandledGlobally(error)) return;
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

function createToggleBale({ setSelected }: { setSelected: Dispatch<SetStateAction<Map<number, WasteBale>>> }) {
  return (bale: WasteBale) => {
    setSelected((previous) => {
      const next = new Map(previous);
      if (next.has(bale.id)) next.delete(bale.id);
      else next.set(bale.id, bale);
      return next;
    });
  };
}

function createSelectAllRequest({ debouncedSearch }: { debouncedSearch: string }) {
  return async () => {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set("search", debouncedSearch);
    return readWasteJson<{ bales: WasteBale[] }>(`/api/factory/waste-dispatch/select-all?${params.toString()}`);
  };
}
