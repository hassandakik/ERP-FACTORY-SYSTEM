// Extracted from ./RetailSalesHistory.tsx
import { defined } from "@shared/defined";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { getJson, type Location } from "./retailInventoryTypes";
import { fetchRetailCustomerHistory, searchRetailCustomers, searchRetailSalesHistoryPage } from "@/pages/pos/retailApi";
import type { RetailCustomerSummary } from "@/pages/pos/retailTypes";
import { API } from "@/lib/api/endpoints";

export function useRetailSalesHistoryState() {
  const { selectedCompany } = useCompany();
  const retailEnabled = selectedCompany?.companyType === "retail";
  const companyKey = selectedCompany?.id ?? 0;
  const [filters, setFilters] = useState({
    receipt: "",
    search: "",
    barcode: "",
    dateFrom: "",
    dateTo: "",
    locationId: "" as number | "",
  });
  const [submittedFilters, setSubmittedFiltersState] = useState<typeof filters | null>(null);
  const [customerTerm, setCustomerTerm] = useState("");
  const [customer, setCustomer] = useState<RetailCustomerSummary | null>(null);
  const [page, setPage] = useState(1);
  const [headerFilters, setHeaderFiltersState] = useState("");
  const setHeaderFilters = (value: string) => {
    setPage(1);
    setHeaderFiltersState(value);
  };
  const setSubmittedFilters = (value: typeof filters | null) => {
    setPage(1);
    setSubmittedFiltersState(value);
  };
  useEffect(() => setPage(1), [customer?.id]);
  useEffect(() => {
    setCustomer(null);
    setSubmittedFiltersState(null);
    setHeaderFiltersState("");
    setPage(1);
  }, [companyKey]);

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

  const historyQuery = useQuery({
    queryKey: ["retail-history-sales", companyKey, submittedFilters, customer?.id, headerFilters, page],
    queryFn: () =>
      searchRetailSalesHistoryPage({
        receipt: submittedFilters?.receipt || undefined,
        search: submittedFilters?.search || undefined,
        barcode: submittedFilters?.barcode || undefined,
        dateFrom: submittedFilters?.dateFrom || undefined,
        dateTo: submittedFilters?.dateTo || undefined,
        locationId: submittedFilters?.locationId || undefined,
        customerId: customer?.id,
        headerFilters: headerFilters || undefined,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        page,
        pageSize: 25,
      }),
    enabled: retailEnabled && (Boolean(submittedFilters) || Boolean(customer)),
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
    setSubmittedFilters,
    submittedFilters,
    customerTerm,
    setCustomerTerm,
    customer,
    setCustomer,
    locationsQuery,
    customersQuery,
    historyQuery,
    customerHistoryQuery,
    page,
    setPage,
    companyKey,
    headerFilters,
    setHeaderFilters,
  };
}
