import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { FACTORY_CUSTOMER_ORDER_ANALYTICS_PATH } from "@/lib/api/pagedListPaths";
import { apiRequest } from "@/lib/queryClient";
import type { FactoryCustomerOrderAnalytics } from "./types";

type OrderCustomer = FactoryCustomerOrderAnalytics["rows"][number];
const rowsOf = (response: FactoryCustomerOrderAnalytics) => response.rows;
const rowKey = (customer: OrderCustomer) => `${customer.customerId}|${customer.customerName}`;
const merge = (first: FactoryCustomerOrderAnalytics, rows: OrderCustomer[]): FactoryCustomerOrderAnalytics => ({
  ...first,
  rows,
});

export interface FactoryCustomerOrdersOptions {
  companyId: number | undefined;
  enabled: boolean;
  fromDate: string;
  toDate: string;
  status: string;
  destination: string;
  includeCharges: boolean;
  page: number;
  setPage: (page: number) => void;
}

function ordersUrl(options: FactoryCustomerOrdersOptions, page: number) {
  const params = new URLSearchParams();
  if (options.fromDate) params.append("startDate", options.fromDate);
  if (options.toDate) params.append("endDate", options.toDate);
  params.append("status", options.status);
  if (options.destination !== "all") params.append("destinationExact", options.destination);
  params.append("includeCharges", String(options.includeCharges));
  params.append("page", String(page));
  params.append("pageSize", "50");
  return `${FACTORY_CUSTOMER_ORDER_ANALYTICS_PATH}?${params.toString()}`;
}

/** Orders by customer for the period and filters, fifty customers more each time the end comes near. */
export function useFactoryCustomerOrders(options: FactoryCustomerOrdersOptions) {
  const { companyId, fromDate, toDate, status, destination, includeCharges } = options;
  return useLoadedPages({
    page: options.page,
    onPageChange: options.setPage,
    scope: `${companyId}|${ordersUrl(options, 1)}`,
    rowsOf,
    rowKey,
    merge,
    pageQuery: (page) => ({
      queryKey: [
        FACTORY_CUSTOMER_ORDER_ANALYTICS_PATH,
        companyId,
        fromDate,
        toDate,
        status,
        destination,
        includeCharges,
        page,
      ],
      queryFn: async (): Promise<FactoryCustomerOrderAnalytics> => {
        const response = await apiRequest("GET", ordersUrl(options, page));
        return response.json();
      },
      enabled: options.enabled,
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    }),
  });
}
