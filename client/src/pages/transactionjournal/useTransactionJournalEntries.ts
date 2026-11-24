// Extracted from ./useTransactionJournalModel.ts
import { visibleTabInterval } from "@/lib/queryPolicies";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import { apiRequest } from "@/lib/queryClient";
import { PeriodFilterValue } from "@/components/ui/period-filter";
import type {
  JournalPurchaseOrder,
  JournalResponse,
  JournalViewEntry,
  JournalViewEntriesResponse,
  VoucherDetail,
} from "./types";
import type { useTransactionJournalFilterState } from "./useTransactionJournalFilterState";

export const JOURNAL_PAGE_LIMIT = 50;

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
  search,
  selectedCos,
}: Pick<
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
  | "search"
  | "selectedCos"
>) {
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
            title: "Could not save hidden rows",
            description: "The row visibility change may not persist after you reload the page.",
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

  // ── Detail dialog ──
  const [detailId, setDetailId] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [entryBalances, setEntryBalances] = useState<Record<number, string>>({});

  // ── Build query string (memoized to avoid spurious refetches) ──
  const queryParamsStr = useMemo(() => {
    const p = new URLSearchParams({
      ...(periodFilter.fromDate ? { startDate: periodFilter.fromDate } : {}),
      ...(periodFilter.toDate ? { endDate: periodFilter.toDate } : {}),
      voucherType,
      currency,
      optional: optionalFilter,
      includeFactory: String(includeFactory),
      page: String(page),
      limit: String(LIMIT),
      ...(search ? { search } : {}),
      ...(selectedCos.length ? { companyIds: selectedCos.join(",") } : {}),
    });
    return p.toString();
  }, [periodFilter, voucherType, currency, optionalFilter, includeFactory, page, search, selectedCos, LIMIT]);

  const { data, error, isLoading, isFetching, refetch } = useQuery<JournalResponse>({
    queryKey: ["/api/global/transactions", queryParamsStr],
    queryFn: async () => {
      const res = await fetch(`/api/global/transactions?${queryParamsStr}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load transactions");
      return res.json();
    },
    // Keep old data visible while a background refresh or filter change is in flight —
    // this prevents the table from blanking out between fetches.
    placeholderData: (prev) => prev,
    // WebSocket invalidation is primary; keep a visible-tab fallback for missed events.
    refetchInterval: visibleTabInterval(120_000),
  });

  const { data: voucherTypes } = useQuery<string[]>({
    queryKey: ["/api/global/transactions/voucher-types"],
  });

  const { data: detailData, isLoading: detailLoading } = useQuery<VoucherDetail>({
    queryKey: ["/api/global/transactions", detailId, "detail"],
    queryFn: async () => {
      const res = await fetch(`/api/global/transactions/${detailId}/detail`);
      if (!res.ok) throw new Error("Not found");
      return res.json();
    },
    enabled: !!detailId,
  });

  const { data: viewEntriesRaw, isLoading: viewEntriesLoading } = useQuery<JournalViewEntriesResponse>({
    queryKey: ["/api/global/transactions", detailId, "view-entries"],
    queryFn: async () => {
      const res = await fetch(`/api/global/transactions/${detailId}/view-entries`);
      if (!res.ok) throw new Error("Not found");
      return res.json();
    },
    enabled: !!detailId && drawerOpen,
  });

  // Normalise view-entries response (may be array or { entries, purchaseOrder, items })
  const viewEntries: JournalViewEntry[] = Array.isArray(viewEntriesRaw)
    ? viewEntriesRaw
    : (viewEntriesRaw?.entries ?? []);
  const viewPurchaseOrder: JournalPurchaseOrder | null = Array.isArray(viewEntriesRaw)
    ? null
    : (viewEntriesRaw?.purchaseOrder ?? null);
  const viewPurchaseItems: JournalViewEntry[] = Array.isArray(viewEntriesRaw) ? [] : (viewEntriesRaw?.items ?? []);

  const openDetail = (id: number) => {
    setEntryBalances({});
    setDetailId(id);
    setDrawerOpen(true);
  };

  // Fetch per-entry account balances for ledger entries when detail opens
  useEffect(() => {
    if (!drawerOpen || !detailData) return;
    const entries = detailData.entries.filter((e) => e.ledgerAccountId || e.customerId);
    if (entries.length === 0) return;
    let cancelled = false;
    (async () => {
      const results: Record<number, string> = {};
      await Promise.all(
        entries.map(async (e) => {
          try {
            let url: string | null = null;
            if (e.ledgerAccountId) {
              url = `/api/accounts/ledger/${e.ledgerAccountId}/balance`;
            } else if (e.customerId) {
              url = `/api/customers/${e.customerId}/balance`;
            }
            if (!url) return;
            const res = await fetch(url, { credentials: "include" });
            if (!res.ok) return;
            const data = await res.json();
            if (!cancelled) results[e.id] = data.balance?.toString() ?? "0";
          } catch {
            /* ignore */
          }
        })
      );
      if (!cancelled) setEntryBalances(results);
    })();
    return () => {
      cancelled = true;
    };
  }, [drawerOpen, detailData]);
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
    drawerOpen,
    setDrawerOpen,
    entryBalances,
    data,
    error,
    isLoading,
    isFetching,
    refetch,
    voucherTypes,
    detailData,
    detailLoading,
    viewEntriesLoading,
    viewEntries,
    viewPurchaseOrder,
    viewPurchaseItems,
    openDetail,
  };
}
