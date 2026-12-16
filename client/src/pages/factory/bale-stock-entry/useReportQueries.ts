import { useQuery } from "@tanstack/react-query";
import type { PressingReportFilters } from "@shared/pressingReportContracts";
import { fetchPressingReport, fetchCompletePressingReport } from "../pressing-scanner/pressingReportClient";
export function useReportQueries({
  key,
  filters,
  active,
  invalidDates,
  historyExpanded,
  companyId,
  headerFilters,
}: {
  key: readonly unknown[];
  filters: PressingReportFilters;
  active: boolean;
  invalidDates: boolean;
  historyExpanded: boolean;
  companyId: number;
  headerFilters: Parameters<typeof fetchCompletePressingReport>[2];
}) {
  const baseReport = useQuery({
    queryKey: [...key, { ...filters, page: 1 }],
    enabled: active && !invalidDates,
    queryFn: () => fetchPressingReport({ ...filters, page: 1 }),
    staleTime: 0,
    refetchInterval: active ? 30000 : false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
  const history = useQuery({
    queryKey: [...key, "complete-history", { ...filters, page: 1 }, headerFilters],
    enabled: active && historyExpanded && !invalidDates,
    queryFn: ({ signal }) => fetchCompletePressingReport(filters, companyId, headerFilters, signal),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  return { baseReport, history };
}

export function invalidPressingPeriod(filters: PressingReportFilters) {
  return Boolean(
    filters.from &&
    filters.to &&
    (filters.from > filters.to ||
      (filters.from === filters.to && !!filters.fromTime && !!filters.toTime && filters.fromTime > filters.toTime))
  );
}
