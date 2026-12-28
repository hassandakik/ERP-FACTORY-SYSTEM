import { useMemo } from "react";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { useDebounce } from "@/hooks/use-debounce";
import {
  canonicalApiUrl,
  frontendQueryPolicies,
  paginatedCompanyDataKey,
  unwrapList,
  type QueryParams,
} from "@/lib/frontendDataArchitecture";
import type { Voucher, DaybookRow } from "./types";
import { collectCompleteDaybookRows } from "@/lib/completeErpDaybookRows";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { daybookText } from "@/i18n/catalog/daybook";

interface DaybookFilterState {
  voucherType: string;
  searchQuery: string;
  sortOrder: "asc" | "desc";
  minAmount: string;
  maxAmount: string;
  statusFilter: "all" | "active" | "optional";
  costCenterId: string;
}

interface UsePaginatedDaybookVouchersOptions {
  companyId?: number;
  retail?: boolean;
  fromDate: string;
  toDate: string;
  filters: DaybookFilterState;
  /** Pages loaded so far. */
  page: number;
  onPageChange: (page: number) => void;
  pageSize: number;
  headerFilters?: string;
  hideHistoricalOtw?: boolean;
}

export interface PaginatedVoucherResponse {
  items?: DaybookRow[];
  data: Voucher[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
  summary: {
    total: number;
    active: number;
    optional: number;
    totalAmount: number;
  };
}

type DaybookResponse = PaginatedVoucherResponse | Voucher[];
const rowsOf = (response: DaybookResponse): DaybookRow[] =>
  Array.isArray(response) ? response.map((data) => ({ _type: "voucher" as const, data })) : (response.items ?? []);
const rowKey = (row: DaybookRow) => `${row._type}-${row.data.id}`;
const vouchersIn = (rows: DaybookRow[]) => rows.flatMap((row) => (row._type === "voucher" ? [row.data] : []));
const mergeRows = (first: DaybookResponse, items: DaybookRow[], last: DaybookResponse): DaybookResponse =>
  Array.isArray(first)
    ? vouchersIn(items)
    : { ...first, items, data: vouchersIn(items), hasMore: !Array.isArray(last) && last.hasMore };

async function readDaybookPage(url: string, signal: AbortSignal): Promise<DaybookResponse> {
  const response = await fetch(url, { credentials: "include", signal });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ message: daybookText("daybook.failedToLoadVouchers") }));
    throw new Error(body.message || daybookText("daybook.failedToLoadVouchers"));
  }
  const payload = await response.json();
  if (!Array.isArray(payload.items)) throw new Error(daybookText("daybook.invalidDaybookResponse"));
  return {
    ...payload,
    data: vouchersIn(payload.items as DaybookRow[]),
    pageSize: payload.limit,
    hasMore: payload.hasNextPage,
  };
}

export function usePaginatedDaybookVouchers(options: UsePaginatedDaybookVouchersOptions) {
  const debouncedSearch = useDebounce(options.filters.searchQuery, 250);
  const queryParams = useMemo<QueryParams>(
    () => ({
      profile: "page",
      retailTransfers: options.retail ? "1" : undefined,
      page: 1,
      pageSize: options.pageSize,
      startDate: options.fromDate,
      endDate: options.toDate,
      sort: options.filters.sortOrder,
      sortOrder: options.filters.sortOrder,
      type: options.filters.voucherType !== "all" ? options.filters.voucherType : undefined,
      voucherType: options.filters.voucherType !== "all" ? options.filters.voucherType : undefined,
      status: options.filters.statusFilter !== "all" ? options.filters.statusFilter : undefined,
      statusFilter: options.filters.statusFilter !== "all" ? options.filters.statusFilter : undefined,
      search: debouncedSearch.trim() || undefined,
      minAmount: options.filters.minAmount || undefined,
      maxAmount: options.filters.maxAmount || undefined,
      costCenterId: options.filters.costCenterId !== "all" ? options.filters.costCenterId : undefined,
      headerFilters: options.headerFilters || undefined,
      hideHistoricalOtw: options.hideHistoricalOtw ? "1" : undefined,
    }),
    [
      options.retail,
      options.pageSize,
      options.fromDate,
      options.toDate,
      options.filters.voucherType,
      options.filters.statusFilter,
      options.filters.sortOrder,
      options.filters.minAmount,
      options.filters.maxAmount,
      options.filters.costCenterId,
      options.hideHistoricalOtw,
      debouncedSearch,
      options.headerFilters,
    ]
  );
  const endpoint = API.daybook.root.path;
  const queryUrl = useMemo(() => canonicalApiUrl(endpoint, queryParams), [endpoint, queryParams]);

  const query = useLoadedPages<DaybookResponse, DaybookRow>({
    page: options.page,
    onPageChange: options.onPageChange,
    scope: JSON.stringify([options.companyId, queryUrl]),
    rowsOf,
    rowKey,
    merge: mergeRows,
    pageQuery: (page) => {
      const pageUrl = canonicalApiUrl(endpoint, { ...queryParams, page });
      return {
        queryKey: paginatedCompanyDataKey(pageUrl, options.companyId, page, options.pageSize, "daybook-vouchers"),
        queryFn: ({ signal }) => readDaybookPage(pageUrl, signal),
        enabled: !!options.companyId,
        ...frontendQueryPolicies.operational,
        placeholderData: (previous) => previous,
      };
    },
  });

  // The endpoint answers with a paginated envelope, but a plain array is still a
  // valid legacy shape. Normalizing both keeps the table populated either way
  // instead of silently rendering zero rows when the envelope is missing.
  const page = useMemo(() => {
    if (Array.isArray(query.data)) {
      const total = query.data.length;
      return {
        data: query.data,
        pageSize: options.pageSize,
        total,
        totalPages: total ? Math.ceil(total / options.pageSize) : 0,
        hasMore: false,
      };
    }
    return {
      data: query.data?.data ?? [],
      pageSize: query.data?.pageSize ?? options.pageSize,
      total: query.data?.total ?? 0,
      totalPages: query.data?.totalPages ?? 0,
      hasMore: query.data?.hasMore ?? false,
    };
  }, [query.data, options.pageSize]);

  const loadAllVouchers = async (): Promise<Voucher[]> => {
    // A filtered export must be drawn from the same SQL predicate as Daybook's
    // paged list. The legacy unpaged endpoint does not implement cost-center filtering.
    // Exports retain the complete accounting batch regardless of the Daybook display switch.
    if (options.retail || (options.filters.costCenterId && options.filters.costCenterId !== "all")) {
      const items: Voucher[] = [];
      for (let pageNumber = 1; pageNumber <= 1000; pageNumber++) {
        const url = canonicalApiUrl(endpoint, {
          ...queryParams,
          headerFilters: undefined,
          hideHistoricalOtw: undefined,
          profile: "page",
          page: pageNumber,
          pageSize: 250,
        });
        const response = await apiRequest("GET", url);
        const batch = (await response.json()) as { items: (Voucher | DaybookRow)[]; totalPages: number };
        if (!Array.isArray(batch.items)) throw new Error(daybookText("daybook.invalidVoucherExportResult"));
        items.push(...vouchersIn(batch.items as DaybookRow[]));
        if (pageNumber >= batch.totalPages) return items;
      }
      throw new Error(daybookText("daybook.tooManyMatchingVouchers"));
    }
    const exportUrl = canonicalApiUrl(API.vouchers.root.path, {
      ...queryParams,
      headerFilters: undefined,
      hideHistoricalOtw: undefined,
      profile: undefined,
      page: undefined,
      pageSize: undefined,
    });
    const response = await fetch(exportUrl, { credentials: "include" });
    if (!response.ok) {
      const body = await response.json().catch(() => ({ message: daybookText("daybook.failedToLoadComplete") }));
      throw new Error(body.message || daybookText("daybook.failedToLoadComplete"));
    }
    return unwrapList<Voucher>(await response.json());
  };

  const loadAllRows = async (signal?: AbortSignal): Promise<DaybookRow[]> => {
    return collectCompleteDaybookRows(async (pageNumber) => {
      const url = canonicalApiUrl(endpoint, { ...queryParams, page: pageNumber, pageSize: 250 });
      const response = await fetch(url, { credentials: "include", signal });
      if (!response.ok) throw new Error(daybookText("daybook.failedToLoadThe"));
      return response.json();
    });
  };

  return {
    ...query,
    queryUrl,
    response: page,
    vouchers: page.data,
    rows:
      !Array.isArray(query.data) && Array.isArray(query.data?.items)
        ? query.data.items
        : page.data.map((data) => ({ _type: "voucher" as const, data })),
    // The API summary covers all matching vouchers, not just the loaded page.
    summary: !Array.isArray(query.data) ? (query.data?.summary ?? null) : null,
    loadAllVouchers,
    loadAllRows,
  };
}
