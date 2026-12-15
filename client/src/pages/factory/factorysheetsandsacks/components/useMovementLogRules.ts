/**
 * Column rules for the movement log. The server returns the latest 500
 * movements of the toolbar scope, so rules travel as `headerFilters` and run
 * in SQL before that limit; the filtered read reports how many matched. Rules
 * belong to one toolbar scope and reset when it changes.
 */
import { API } from "@/lib/api/endpoints";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { ServerHeaderState } from "@/pages/stock-ledger/ServerHeaderFilterMenu";
import type { LogEntry } from "../types";

const endpoint = API.factory.sheetsSacksLog.path;
export type FilteredMovementLog = { rows: LogEntry[]; total: number; unfilteredTotal: number };

export function useMovementLogRules(params: URLSearchParams) {
  const scope = params.toString();
  const [rules, setRules] = useState({ scope, query: "" });
  const query = rules.scope === scope ? rules.query : "";
  const filteredParams = new URLSearchParams(params);
  filteredParams.set("headerFilters", query);
  const filtered = useQuery<FilteredMovementLog>({
    queryKey: [endpoint, "column-rules", filteredParams.toString()],
    queryFn: async () => (await apiRequest("GET", `${endpoint}?${filteredParams}`)).json(),
    enabled: Boolean(query),
    staleTime: 30000,
    refetchOnWindowFocus: false,
  });
  const state: ServerHeaderState = {
    query,
    setQuery: (next: string) => setRules({ scope, query: next }),
    queryUrl: `${endpoint}?${params}`,
  };
  return {
    state,
    filtered: query ? (filtered.data ?? null) : null,
    filteredLoading: Boolean(query) && filtered.isLoading,
  };
}
