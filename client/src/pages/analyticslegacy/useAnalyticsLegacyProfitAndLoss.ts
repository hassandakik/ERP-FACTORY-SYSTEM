// Extracted from ./useAnalyticsLegacy.tsx to keep that module under the source-size cap.
import { useQuery } from "@tanstack/react-query";
import {
  withExpenseParents,
  type ExpensePeriodBreakdown,
  type ExpensePeriodResponse,
} from "./useAnalyticsLegacyWithExpenseParents";
import type { useAnalyticsLegacySalesData } from "./useAnalyticsLegacySalesData";
import { useAnalyticsLegacyStockAndContainers } from "./useAnalyticsLegacyStockAndContainers";
import { analyticsText } from "@/i18n/catalog/analytics";

export function useAnalyticsLegacyProfitAndLoss(filters: ReturnType<typeof useAnalyticsLegacySalesData>) {
  const { accounts, appMode, plEndDate, plStartDate, selectedCompany } = filters;
  const { showingExpensePeriod, ...reports } = useAnalyticsLegacyStockAndContainers(filters);
  const {
    data: rawPeriodExpenses,
    isLoading: loadingPeriodExpenses,
    isError: periodExpensesError,
  } = useQuery<ExpensePeriodResponse>({
    queryKey: ["analytics-period-expenses", appMode, selectedCompany?.id, plStartDate, plEndDate],
    queryFn: async () => {
      const base = appMode === "factory" ? "/api/factory/analytics" : "/api/reports/net-profit-statement";
      const params = new URLSearchParams();
      if (plStartDate) params.set("startDate", plStartDate);
      if (plEndDate) params.set("endDate", plEndDate);
      const suffix = params.toString() ? `?${params}` : "";
      const indirectParams = new URLSearchParams(params);
      if (appMode !== "factory" && selectedCompany?.companyType === "erp")
        indirectParams.set("includeStockMixing", "1");
      const indirectSuffix = indirectParams.toString() ? `?${indirectParams}` : "";
      const [directResponse, indirectResponse] = await Promise.all([
        fetch(`${base}/direct-expenses${suffix}`, { credentials: "include" }),
        fetch(`${base}/indirect-expenses${indirectSuffix}`, { credentials: "include", cache: "no-store" }),
      ]);
      if (!directResponse.ok || !indirectResponse.ok) {
        throw new Error(analyticsText("analytics.couldNotLoadExpenses2"));
      }
      return {
        direct: (await directResponse.json()) as ExpensePeriodBreakdown,
        indirect: (await indirectResponse.json()) as ExpensePeriodBreakdown,
      };
    },
    enabled: !!selectedCompany && showingExpensePeriod,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    retry: 1,
  });
  const periodExpenses = rawPeriodExpenses
    ? {
        direct: withExpenseParents(rawPeriodExpenses.direct, accounts),
        indirect: withExpenseParents(rawPeriodExpenses.indirect, accounts),
      }
    : undefined;
  return { ...reports, periodExpenses, loadingPeriodExpenses, periodExpensesError };
}
