// The All Daybook page request: toolbar scope, server-side header rules and page.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { API } from "@/lib/api/endpoints";
import { fetchContinuousJson } from "@/lib/continuousListClient";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { journalQueryString, type TransactionJournalFilters } from "./filterState";
import type { JournalResponse } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog } from "@/i18n/catalog/transaction-journal";

type JournalRequest = Parameters<typeof journalQueryString>[0];

export function useJournalPageQuery(
  request: JournalRequest,
  setFilter: <K extends keyof TransactionJournalFilters>(key: K, value: TransactionJournalFilters[K]) => void
) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  const { periodFilter, voucherType, currency, optionalFilter, includeFactory, page, search, selectedCos } = request;
  const { headerFilters, limit } = request;
  const queryParamsStr = useMemo(
    () =>
      journalQueryString({
        periodFilter,
        voucherType,
        currency,
        optionalFilter,
        includeFactory,
        page,
        search,
        selectedCos,
        headerFilters,
        limit,
      }),
    [
      periodFilter,
      voucherType,
      currency,
      optionalFilter,
      includeFactory,
      page,
      search,
      selectedCos,
      headerFilters,
      limit,
    ]
  );
  const queryUrl = `${API.globalTransactions.root.path}?${queryParamsStr}`;
  const query = useQuery<JournalResponse>({
    queryKey: [API.globalTransactions.root.path, queryParamsStr],
    // The page shows one fixed message for any failed list read.
    queryFn: ({ signal }) =>
      fetchContinuousJson<JournalResponse>(queryUrl, { signal, fallbackError: "" }).catch(() => {
        throw new Error(t("transaction-journal.failedToLoadTransactions"));
      }),
    // Keep old data visible while a background refresh or filter change is in flight —
    // this prevents the table from blanking out between fetches.
    placeholderData: (prev) => prev,
    // WebSocket invalidation is primary; keep a visible-tab fallback for missed events.
    refetchInterval: visibleTabInterval(120_000),
  });
  const columnFilters = {
    query: headerFilters,
    setQuery: (next: string) => setFilter("headerFilters", next),
    queryUrl,
  };
  return { ...query, columnFilters };
}
