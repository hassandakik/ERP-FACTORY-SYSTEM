import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";

export type TransactionJournalFilters = {
  periodFilter: PeriodFilterValue;
  selectedCos: number[];
  voucherType: string;
  currency: string;
  optionalFilter: string;
  includeFactory: boolean;
  searchInput: string;
  search: string;
  /** Encoded server-side header rules (see globalJournalColumnContract); "" for none. */
  headerFilters: string;
};

export function createTransactionJournalFilters(): TransactionJournalFilters {
  return {
    periodFilter: getDefaultPeriodValue("today"),
    selectedCos: [],
    voucherType: "all",
    currency: "all",
    optionalFilter: "active",
    includeFactory: false,
    searchInput: "",
    search: "",
    headerFilters: "",
  };
}

/** Query string of the All Daybook list request: toolbar scope, header rules and page. */
export function journalQueryString(
  filters: Pick<
    TransactionJournalFilters,
    | "periodFilter"
    | "voucherType"
    | "currency"
    | "optionalFilter"
    | "includeFactory"
    | "search"
    | "selectedCos"
    | "headerFilters"
  > & { page: number; limit: number }
): string {
  const { periodFilter, selectedCos, search, headerFilters } = filters;
  return new URLSearchParams({
    ...(periodFilter.fromDate ? { startDate: periodFilter.fromDate } : {}),
    ...(periodFilter.toDate ? { endDate: periodFilter.toDate } : {}),
    voucherType: filters.voucherType,
    currency: filters.currency,
    optional: filters.optionalFilter,
    includeFactory: String(filters.includeFactory),
    page: String(filters.page),
    limit: String(filters.limit),
    ...(search ? { search } : {}),
    ...(selectedCos.length ? { companyIds: selectedCos.join(",") } : {}),
    ...(headerFilters ? { headerFilters } : {}),
  }).toString();
}
