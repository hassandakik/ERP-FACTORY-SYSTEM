import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { useState } from "react";
import { useQuery, useQueryClient, type UseQueryOptions } from "@tanstack/react-query";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import type { NamedPeriod } from "@shared/factoryIntelligence/calendar";
import type { DetailPage, IntelligenceReport, ReportRow } from "@shared/factoryIntelligence/report";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { visibleTabInterval } from "@/lib/queryPolicies";

export const SUITE = API.factory.intelligenceSuite.path;
export type QueryParams = Record<string, string | undefined>;

/** Either a named period, which the server places in the factory's timezone, or two dates, or everything. */
export type ReportPeriod = { name: NamedPeriod } | { from: string; to: string } | { all: true };

export function periodParams(period: ReportPeriod): QueryParams {
  if ("name" in period) return { period: period.name };
  return "all" in period ? { all: "1" } : { from: period.from, to: period.to };
}

export function suiteUrl(feature: IntelligenceFeatureKey, path: string, params: QueryParams = {}): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined) query.set(key, value);
  const text = query.toString();
  return `${SUITE}/${feature}/${path}${text ? `?${text}` : ""}`;
}

export function useSuiteCompany() {
  const { selectedCompany } = useCompany();
  return {
    companyId: selectedCompany?.id,
    companyName: selectedCompany?.name ?? "",
    /** Owners and administrators may save shared data: targets, counts and stock reviews. */
    privileged: hasRolePermission(selectedCompany?.role ?? "", "company.privileged"),
  };
}

/** One request per page: the query is cancelled on navigation and polls only while the tab is visible. */
export function useReport<Report extends IntelligenceReport>(
  feature: IntelligenceFeatureKey,
  params: QueryParams,
  refreshSeconds: number,
  enabled = true
) {
  const { companyId } = useSuiteCompany();
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<unknown>(null);
  const queryKey = companyQueryKey(suiteUrl(feature, "report", params), companyId);
  const query = useQuery<Report>({
    queryKey,
    enabled: enabled && !!companyId,
    staleTime: 20_000,
    refetchInterval:
      feature === "expected-actual" ? 60_000 : refreshSeconds > 0 ? visibleTabInterval(refreshSeconds * 1000) : false,
    refetchIntervalInBackground: feature === "expected-actual",
    refetchOnWindowFocus: false,
    retry: false,
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[1] === companyId ? previous : undefined),
  });

  /** Skips the server's short cache as well. */
  const refresh = async () => {
    setRefreshing(true);
    setRefreshError(null);
    try {
      const response = await factoryApiRequest("GET", suiteUrl(feature, "report", { ...params, fresh: "1" }));
      client.setQueryData(queryKey, await response.json());
    } catch (error) {
      setRefreshError(error);
    } finally {
      setRefreshing(false);
    }
  };
  return {
    report: query.data,
    loading: query.isPending,
    error: refreshError ?? query.error,
    /** The figures on screen belong to an earlier request. */
    stale: query.isPlaceholderData || (!!query.data && (query.isError || !!refreshError)),
    busy: refreshing || query.isFetching,
    refresh,
    retry: () => void query.refetch(),
  };
}

const detailRows = (response: DetailPage) => response.rows;
const mergeDetailRows = (first: DetailPage, rows: ReportRow[]): DetailPage => ({ ...first, rows });

export function useDetails(
  feature: IntelligenceFeatureKey,
  params: QueryParams,
  { page, setPage, pageSize }: { page: number; setPage: (page: number) => void; pageSize: number }
) {
  const { companyId } = useSuiteCompany();
  const pageKey = (requestedPage: number) =>
    companyQueryKey(
      suiteUrl(feature, "details", { ...params, page: String(requestedPage), pageSize: String(pageSize) }),
      companyId
    );
  return useLoadedPages({
    page,
    onPageChange: setPage,
    scope: JSON.stringify(pageKey(1)),
    rowsOf: detailRows,
    merge: mergeDetailRows,
    pageQuery: (requestedPage): UseQueryOptions<DetailPage, Error, DetailPage, readonly unknown[]> => ({
      queryKey: pageKey(requestedPage),
      enabled: !!companyId,
      staleTime: 20_000,
      refetchOnWindowFocus: false,
      retry: false,
      placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[1] === companyId ? previous : undefined),
    }),
  });
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : undefined);
