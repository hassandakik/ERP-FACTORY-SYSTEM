// Extracted from ./MovementLog.tsx
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { getDefaultPeriodValue } from "@/components/ui/period-filter";
import type { LogEntry } from "../types";
import { dayTotal, groupByDay, movementTotals } from "./movementLogTotals";
import { useMovementLogRules } from "./useMovementLogRules";

/**
 * The movement log of the period, direction and item toolbar. The summary
 * cards and the export keep every loaded movement of that scope; column rules
 * only narrow the day-by-day list (see useMovementLogRules).
 */
export function useMovementLogState() {
  const [period, setPeriod] = useState(() => getDefaultPeriodValue("last_7_days"));
  const { fromDate: from, toDate: to } = period;
  const [direction, setDirection] = useState<"all" | "IN" | "OUT">("all");
  const [filterItemId, setFilterItemId] = useState<string>("all");
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (direction !== "all") params.set("action", direction);
  if (filterItemId !== "all") params.set("itemId", filterItemId);

  const {
    data: logEntriesData,
    isLoading,
    isError,
    isFetching,
    error,
    refetch,
  } = useQuery<LogEntry[]>({
    queryKey: ["/api/factory/sheets-sacks/log", from, to, direction, filterItemId],
    queryFn: async () => (await apiRequest("GET", `/api/factory/sheets-sacks/log?${params}`)).json(),
    staleTime: 30000,
    refetchOnWindowFocus: false,
  });
  const logEntries = useMemo(() => logEntriesData ?? [], [logEntriesData]);
  const columnRules = useMovementLogRules(params);
  const { filtered, state } = columnRules;
  const shownEntries = useMemo(
    () => filtered?.rows ?? (state.query ? [] : logEntries),
    [filtered, state.query, logEntries]
  );
  const byDay = useMemo(() => groupByDay(shownEntries), [shownEntries]);
  const totals = useMemo(() => movementTotals(logEntries), [logEntries]);

  return {
    period,
    setPeriod,
    direction,
    setDirection,
    filterItemId,
    setFilterItemId,
    from,
    to,
    isLoading: isLoading || columnRules.filteredLoading,
    isError,
    isFetching,
    error,
    logEntriesData,
    refetch,
    logEntries,
    shownEntries,
    byDay,
    totals,
    dayTotal,
    columnRules,
  };
}
