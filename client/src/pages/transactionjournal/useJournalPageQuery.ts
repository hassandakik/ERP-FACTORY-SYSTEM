// The All Daybook list request: toolbar scope, server-side header rules and the pages loaded so far.
import { API } from "@/lib/api/endpoints";
import { fetchContinuousJson } from "@/lib/continuousListClient";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { journalQueryString, type TransactionJournalFilters } from "./filterState";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import type { JournalResponse, JournalVoucher } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog } from "@/i18n/catalog/transaction-journal";

type JournalRequest = Parameters<typeof journalQueryString>[0];

const vouchersOf = (response: JournalResponse) => response.vouchers;
const voucherKey = (voucher: JournalVoucher) => `${voucher.entryType || "voucher"}-${voucher.id}`;
const mergeVouchers = (first: JournalResponse, vouchers: JournalVoucher[]): JournalResponse => ({ ...first, vouchers });

export function useJournalPageQuery(
  request: JournalRequest,
  setFilter: <K extends keyof TransactionJournalFilters>(key: K, value: TransactionJournalFilters[K]) => void,
  setPage: (page: number) => void
) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  const pageUrl = (page: number) => `${API.globalTransactions.root.path}?${journalQueryString({ ...request, page })}`;
  const queryUrl = pageUrl(1);
  const query = useLoadedPages({
    page: request.page,
    onPageChange: setPage,
    scope: queryUrl,
    rowsOf: vouchersOf,
    rowKey: voucherKey,
    merge: mergeVouchers,
    pageQuery: (page) => ({
      queryKey: [API.globalTransactions.root.path, journalQueryString({ ...request, page })],
      // The page shows one fixed message for any failed list read.
      queryFn: ({ signal }) =>
        fetchContinuousJson<JournalResponse>(pageUrl(page), { signal, fallbackError: "" }).catch(() => {
          throw new Error(t("transaction-journal.failedToLoadTransactions"));
        }),
      // Keep old data visible while a background refresh or filter change is in flight —
      // this prevents the table from blanking out between fetches.
      placeholderData: (prev) => prev,
      // WebSocket invalidation is primary; keep a visible-tab fallback for missed events.
      refetchInterval: visibleTabInterval(120_000),
    }),
  });
  const columnFilters = {
    query: request.headerFilters,
    setQuery: (next: string) => setFilter("headerFilters", next),
    queryUrl,
  };
  return { ...query, columnFilters };
}
