// Extracted from ./RetailSalesHistory.tsx
import { defined } from "@shared/defined";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { getJson, type Location } from "./retailInventoryTypes";
import { fetchRetailCustomerHistory, searchRetailCustomers, searchRetailSalesHistoryPage } from "@/pages/pos/retailApi";
import type { RetailCustomerSummary } from "@/pages/pos/retailTypes";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { usePaginatedFilterState } from "@/hooks/use-paginated-filter-state";
import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
import { API } from "@/lib/api/endpoints";

interface SalesHistorySearch {
  receipt: string;
  search: string;
  barcode: string;
  dateFrom: string;
  dateTo: string;
  locationId: number | "";
}

/** What the list shows now, as opposed to what is still being typed. */
interface AppliedFilters extends Record<string, unknown> {
  submitted: SalesHistorySearch | null;
  headerFilters: string;
  customer: RetailCustomerSummary | null;
}

type SalesPage = Awaited<ReturnType<typeof searchRetailSalesHistoryPage>>;
type Sale = SalesPage["items"][number];
const salesOf = (response: SalesPage) => response.items;
const saleKey = (sale: Sale) => sale.id;
const mergeSales = (first: SalesPage, items: Sale[]): SalesPage => ({ ...first, items });

const useViewState = scopedHistoryViewState("retail-sales-history");

function useSalesPages(options: {
  companyKey: number;
  submittedFilters: SalesHistorySearch | null;
  customerId: number | undefined;
  headerFilters: string;
  page: number;
  setPage: (page: number) => void;
  enabled: boolean;
}) {
  const { companyKey, submittedFilters, customerId, headerFilters, page, setPage, enabled } = options;
  return useLoadedPages({
    page,
    onPageChange: setPage,
    scope: JSON.stringify([companyKey, submittedFilters, customerId, headerFilters]),
    rowsOf: salesOf,
    rowKey: saleKey,
    merge: mergeSales,
    pageQuery: (requestedPage) => ({
      queryKey: ["retail-history-sales", companyKey, submittedFilters, customerId, headerFilters, requestedPage],
      queryFn: () =>
        searchRetailSalesHistoryPage({
          receipt: submittedFilters?.receipt || undefined,
          search: submittedFilters?.search || undefined,
          barcode: submittedFilters?.barcode || undefined,
          dateFrom: submittedFilters?.dateFrom || undefined,
          dateTo: submittedFilters?.dateTo || undefined,
          locationId: submittedFilters?.locationId || undefined,
          customerId: customerId,
          headerFilters: headerFilters || undefined,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
          page: requestedPage,
          pageSize: 25,
        }),
      enabled: enabled && (Boolean(submittedFilters) || customerId !== undefined),
    }),
  });
}

export function useRetailSalesHistoryState() {
  const { selectedCompany } = useCompany();
  const retailEnabled = selectedCompany?.companyType === "retail";
  const companyKey = selectedCompany?.id ?? 0;
  const [filters, setFilters] = useViewState<SalesHistorySearch>("search", {
    receipt: "",
    search: "",
    barcode: "",
    dateFrom: "",
    dateTo: "",
    locationId: "",
  });
  const [customerTerm, setCustomerTerm] = useViewState("customer-term", "");
  // The company is part of the key, so another company never sees these filters or this customer.
  const applied = usePaginatedFilterState<AppliedFilters>({
    createInitialFilters: () => ({ submitted: null, headerFilters: "", customer: null }),
    viewKey: `retail-sales-history:${companyKey}`,
  });
  const { page, setPage } = applied;
  const { submitted: submittedFilters, headerFilters, customer } = applied.filters;

  const locationsQuery = useQuery({
    queryKey: ["retail-history-locations", companyKey],
    queryFn: () => getJson<Location[]>(API.locations.list.path),
    enabled: retailEnabled,
  });

  const customersQuery = useQuery({
    queryKey: ["retail-history-customers", companyKey, customerTerm],
    queryFn: () => searchRetailCustomers(customerTerm, 10),
    enabled: retailEnabled && !customer && customerTerm.trim().length > 1,
  });

  const historyQuery = useSalesPages({
    companyKey,
    submittedFilters,
    customerId: customer?.id,
    headerFilters,
    page,
    setPage,
    enabled: retailEnabled,
  });

  const customerHistoryQuery = useQuery({
    queryKey: ["retail-customer-history", companyKey, customer?.id],
    queryFn: () => fetchRetailCustomerHistory(defined(customer, "selected customer").id),
    enabled: retailEnabled && Boolean(customer),
  });
  return {
    retailEnabled,
    filters,
    setFilters,
    setSubmittedFilters: (value: SalesHistorySearch | null) => applied.setFilter("submitted", value),
    submittedFilters,
    customerTerm,
    setCustomerTerm,
    customer,
    setCustomer: (value: RetailCustomerSummary | null) => applied.setFilter("customer", value),
    locationsQuery,
    customersQuery,
    historyQuery,
    customerHistoryQuery,
    page,
    setPage,
    companyKey,
    headerFilters,
    setHeaderFilters: (value: string) => applied.setFilter("headerFilters", value),
  };
}
