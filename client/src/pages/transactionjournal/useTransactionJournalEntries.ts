// Extracted from ./useTransactionJournalModel.ts
import { useState, useEffect, useCallback, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import { apiRequest } from "@/lib/queryClient";
import { PeriodFilterValue } from "@/components/ui/period-filter";
import { useJournalPageQuery } from "./useJournalPageQuery";
import type { useTransactionJournalFilterState } from "./useTransactionJournalFilterState";
import { transactionJournalText } from "@/i18n/catalog/transaction-journal";

export const JOURNAL_PAGE_LIMIT = 50;

type JournalFilters = Pick<
  ReturnType<typeof useTransactionJournalFilterState>,
  | "setFilter"
  | "selectedCompany"
  | "toast"
  | "periodFilter"
  | "voucherType"
  | "currency"
  | "optionalFilter"
  | "includeFactory"
  | "page"
  | "setPage"
  | "search"
  | "selectedCos"
  | "headerFilters"
>;

export function useTransactionJournalEntries({
  setFilter,
  selectedCompany,
  toast,
  periodFilter,
  voucherType,
  currency,
  optionalFilter,
  includeFactory,
  page,
  setPage,
  search,
  selectedCos,
  headerFilters,
}: JournalFilters) {
  const setPeriodFilter = useCallback(
    (next: PeriodFilterValue | ((current: PeriodFilterValue) => PeriodFilterValue)) => setFilter("periodFilter", next),
    [setFilter]
  );
  const setSelectedCos = useCallback(
    (next: number[] | ((current: number[]) => number[])) => setFilter("selectedCos", next),
    [setFilter]
  );
  const setVoucherType = useCallback((next: string) => setFilter("voucherType", next), [setFilter]);
  const setCurrency = useCallback((next: string) => setFilter("currency", next), [setFilter]);
  const setOptionalFilter = useCallback((next: string) => setFilter("optionalFilter", next), [setFilter]);
  const setIncludeFactory = useCallback(
    (next: boolean | ((current: boolean) => boolean)) => setFilter("includeFactory", next),
    [setFilter]
  );
  const setSearchInput = useCallback((next: string) => setFilter("searchInput", next), [setFilter]);
  const setSearch = useCallback((next: string) => setFilter("search", next), [setFilter]);
  const LIMIT = JOURNAL_PAGE_LIMIT;

  // ── Hide amounts toggle (local + user preference) ──
  const { data: myErpPages } = useQuery<{ hiddenErpCostFields?: string[] }>({
    ...erpPageAccessQueryOptions(selectedCompany?.id, true),
  });
  const prefHidden = (myErpPages?.hiddenErpCostFields ?? []).includes("daybook_amounts");
  const [hideAmountsLocal, setHideAmountsLocal] = useState<boolean | null>(null);
  const hideAmounts = hideAmountsLocal !== null ? hideAmountsLocal : prefHidden;
  const toggleHideAmounts = () => setHideAmountsLocal((v) => !(v !== null ? v : prefHidden));

  // ── Hidden rows (per-user durable preference) ──
  const { data: userPreferences } = useQuery<{ hiddenTransactionJournalVoucherIds?: number[] }>({
    queryKey: ["/api/user-preferences"],
  });
  const [hiddenRowIds, setHiddenRowIds] = useState<Set<number>>(new Set());
  const [showHidden, setShowHidden] = useState(false);
  const hiddenRowsSaveChain = useRef<Promise<void>>(Promise.resolve());

  const preferencesLoaded = Boolean(userPreferences);
  const storedHiddenVoucherIds = userPreferences?.hiddenTransactionJournalVoucherIds;
  useEffect(() => {
    if (!preferencesLoaded) return;
    setHiddenRowIds(new Set((storedHiddenVoucherIds ?? []).filter((id) => Number.isSafeInteger(id) && id > 0)));
  }, [preferencesLoaded, storedHiddenVoucherIds]);

  const persistHiddenRows = useCallback(
    (ids: Set<number>) => {
      const hiddenTransactionJournalVoucherIds = Array.from(ids).sort((left, right) => left - right);
      hiddenRowsSaveChain.current = hiddenRowsSaveChain.current
        .catch(() => undefined)
        .then(async () => {
          await apiRequest("PUT", "/api/user-preferences", { hiddenTransactionJournalVoucherIds });
        })
        .catch(() => {
          toast({
            title: transactionJournalText("transaction-journal.couldNotSaveHidden"),
            description: transactionJournalText("transaction-journal.theRowVisibilityChange"),
            variant: "destructive",
          });
        });
    },
    [toast]
  );

  const toggleHideRow = useCallback(
    (id: number) => {
      setHiddenRowIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        persistHiddenRows(next);
        return next;
      });
    },
    [persistHiddenRows]
  );

  const clearHiddenRows = useCallback(() => {
    const next = new Set<number>();
    setHiddenRowIds(next);
    setShowHidden(false);
    persistHiddenRows(next);
  }, [persistHiddenRows]);

  // ── Build query string (memoized to avoid spurious refetches) ──
  const { data, error, isLoading, isFetching, refetch, pager, columnFilters } = useJournalPageQuery(
    {
      periodFilter,
      voucherType,
      currency,
      optionalFilter,
      includeFactory,
      page,
      search,
      selectedCos,
      headerFilters,
      limit: LIMIT,
    },
    setFilter,
    setPage
  );

  const { data: voucherTypes } = useQuery<string[]>({
    queryKey: ["/api/global/transactions/voucher-types"],
  });

  return {
    setPeriodFilter,
    setSelectedCos,
    setVoucherType,
    setCurrency,
    setOptionalFilter,
    setIncludeFactory,
    setSearchInput,
    setSearch,
    LIMIT,
    hideAmounts,
    toggleHideAmounts,
    hiddenRowIds,
    showHidden,
    setShowHidden,
    toggleHideRow,
    clearHiddenRows,
    data,
    error,
    isLoading,
    isFetching,
    refetch,
    pager,
    voucherTypes,
    columnFilters,
  };
}
