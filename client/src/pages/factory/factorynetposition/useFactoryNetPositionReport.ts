import { queryOptions, useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { getAppDate, getQueryFn } from "@/lib/queryClient";
import { visibleTabInterval } from "@/lib/queryPolicies";
import type { NetPositionData } from "./types";

const reportEndpoint = "/api/factory/net-position";
const readReport = getQueryFn<NetPositionData>({ on401: "throw" });

function reportOptions(
  companyId: number | undefined,
  asOf: string,
  valuationMode: "selling" | "cost",
  pollToday: boolean
) {
  const poll = !asOf && pollToday;
  return queryOptions({
    queryKey: companyQueryKey(reportEndpoint, companyId, asOf || "company-today", valuationMode),
    queryFn: (context) => {
      const params = new URLSearchParams({ valuationMode });
      if (asOf) params.set("asOf", asOf);
      return readReport({ ...context, queryKey: [`${reportEndpoint}?${params}`] });
    },
    staleTime: poll ? 30_000 : 60_000,
    refetchInterval: poll ? visibleTabInterval(120_000) : false,
    refetchOnWindowFocus: false,
    retry: (count, error) => (error as { code?: string }).code === "ENDPOINT_BUSY" && count < 3,
    retryDelay: 6_000,
  });
}

export function useFactoryNetPositionReport(asOf: string, pollToday: boolean) {
  const { selectedCompany } = useCompany();
  const { prefs, isLoading: loadingPreferences, updatePref, isPending: isSavingValuationMode } = useUserPreferences();
  const valuationMode = prefs?.factoryNetPositionValuationMode === "selling" ? "selling" : "cost";
  const isToday = !asOf;
  const ready = selectedCompany?.id != null && !loadingPreferences;

  const query = useQuery({
    ...reportOptions(selectedCompany?.id, asOf, valuationMode, pollToday),
    enabled: ready,
  });

  const data = ready ? query.data : undefined;
  return {
    data,
    error: ready ? query.error : null,
    refetch: query.refetch,
    isLoading: !ready || query.isLoading,
    isFetching: !ready || query.isFetching,
    displayAsOf: asOf || data?.asOf || getAppDate(),
    companyToday: data?.businessToday || getAppDate(),
    isToday,
    valuationMode,
    updatePref,
    isSavingValuationMode,
  };
}
