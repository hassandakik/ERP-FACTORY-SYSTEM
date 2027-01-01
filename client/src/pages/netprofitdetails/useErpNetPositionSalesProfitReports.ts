import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import type { SalesReportSummaryResponse } from "@/lib/salesReportBandwidthClient";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { getQueryFn } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import {
  selectExpensePeriodReport,
  withExpenseParents,
  type ExpensePeriodBreakdown,
} from "../analyticslegacy/useAnalyticsLegacyWithExpenseParents";
import { refreshLists } from "@/lib/refreshGroups";

/** The report dates: a comparison without dates reads all time; the plain card reads today. */
function reportDates(fromDate: string | undefined, toDate: string | undefined, comparing: boolean) {
  const today = getDefaultPeriodValue("today");
  const dates = new URLSearchParams();
  if (!comparing) {
    dates.set("startDate", fromDate || toDate || today.fromDate);
    dates.set("endDate", toDate || today.toDate);
    return dates;
  }
  if (fromDate) dates.set("startDate", fromDate);
  if (toDate || fromDate) dates.set("endDate", toDate || today.toDate);
  return dates;
}

function indirectExpenses(data: ExpensePeriodBreakdown | undefined, usable: boolean) {
  if (!data || !usable) return undefined;
  return selectExpensePeriodReport(
    { direct: { accounts: [], total: 0 }, indirect: withExpenseParents(data, []) },
    "indirect-expenses"
  );
}

/**
 * The Sales Report summary and, when comparing with Net Position, the Analytics
 * indirect expenses for the same dates. A comparison without dates reads all
 * time; the plain card reads today.
 */
export function useErpNetPositionSalesProfitReports(
  companyId: number,
  fromDate: string | undefined,
  toDate: string | undefined,
  comparing: boolean
) {
  const dates = reportDates(fromDate, toDate, comparing);
  const params = new URLSearchParams({
    ...Object.fromEntries(dates),
    grouping: "daily",
    mergeView: "true",
    profitFilter: "all",
  });
  const sales = useQuery({
    queryKey: erpCompanyDataKey(`${API.salesReport.summary.path}?${params}`, companyId),
    queryFn: getQueryFn<SalesReportSummaryResponse>({ on401: "throw" }),
    staleTime: 30_000,
    retry: false,
  });
  const expenseParams = new URLSearchParams(dates);
  expenseParams.set("includeStockMixing", "1");
  const expense = useQuery({
    queryKey: erpCompanyDataKey(`${API.reports.netProfitIndirectExpenses.path}?${expenseParams}`, companyId),
    queryFn: getQueryFn<ExpensePeriodBreakdown>({ on401: "throw" }),
    enabled: comparing,
  });
  const indirect = indirectExpenses(expense.data, comparing && !expense.isError);
  return { sales, expense, indirect };
}

/** Drop and refetch this company's comparison reports, so a refresh never shows another period's figures. */
export function useRefreshSalesProfitReports(companyId: number | undefined) {
  const queryClient = useQueryClient();
  return () => {
    const comparisonQueries = {
      predicate: ({ queryKey: [url, company] }: { queryKey: readonly unknown[] }) =>
        company === companyId &&
        typeof url === "string" &&
        (url.startsWith(`${API.reports.netProfitIndirectExpenses.path}?`) ||
          url.startsWith(`${API.salesReport.summary.path}?`)),
    };
    queryClient.removeQueries({ ...comparisonQueries, type: "inactive" });
    refreshLists([comparisonQueries]);
  };
}
