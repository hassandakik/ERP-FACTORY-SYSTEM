import type { QueryClient, QueryFunctionContext } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";

import { fetchAllStockEntryHistoryPages } from "./utils";
import type { BaleDetail, GroupRow } from "./types";

interface GroupBaleQueryResult {
  data?: BaleDetail[];
  isLoading: boolean;
}

interface CreateGroupBaleHelpersInput {
  useLite: boolean;
  groupBaleQueries: Map<string, GroupBaleQueryResult>;
  queryClient: QueryClient;
  params: URLSearchParams;
  companyId: number | string | null | undefined;
}

export function groupKey(group: GroupRow) {
  // Imported rows can share nullable IDs while retaining different names/codes.
  return JSON.stringify([
    group.stockEntryDate,
    group.erpLocationId,
    group.workerId,
    group.productId,
    group.workerName,
    group.productName,
    group.articleCode,
  ]);
}

export function groupBalesQuery(
  group: GroupRow,
  companyId: CreateGroupBaleHelpersInput["companyId"],
  filters: URLSearchParams
) {
  const params = new URLSearchParams({
    startDate: group.stockEntryDate,
    endDate: group.stockEntryDate,
    scopeDate: "1",
    workerId: String(group.workerId ?? "null"),
    productId: String(group.productId ?? "null"),
    locationId: String(group.erpLocationId ?? "null"),
    groupLabels: JSON.stringify([group.workerName, group.productName, group.articleCode]),
  });
  for (const filter of ["status", "search"]) {
    const value = filters.get(filter);
    if (value) params.set(filter, value);
  }
  return {
    queryKey: companyQueryKey("/api/factory/bales/stock-entry-history/group", companyId, params.toString()),
    queryFn: async ({ signal }: QueryFunctionContext) => {
      const rows = await fetchAllStockEntryHistoryPages(params, signal);
      return rows.filter((row) => groupKey(row) === groupKey(group)).flatMap((row) => row.bales ?? []);
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  };
}

export function createStockEntryHistoryGroupBaleHelpers({
  useLite,
  groupBaleQueries,
  queryClient,
  params,
  companyId,
}: CreateGroupBaleHelpersInput) {
  function getGroupBales(group: GroupRow): BaleDetail[] {
    if (!useLite) return group.bales;
    return groupBaleQueries.get(groupKey(group))?.data ?? [];
  }

  async function resolveGroupBaleIds(group: GroupRow): Promise<number[]> {
    if (!useLite) return group.bales.map((bale) => bale.id);
    // Validate current group membership before a bulk write, even if the
    // read-only expansion is still within its short display cache window.
    const bales = await queryClient.fetchQuery({ ...groupBalesQuery(group, companyId, params), staleTime: 0 });
    return bales.map((bale) => bale.id);
  }

  function isGroupBalesLoading(group: GroupRow): boolean {
    return groupBaleQueries.get(groupKey(group))?.isLoading ?? false;
  }

  async function fetchGroupsWithBales(): Promise<GroupRow[]> {
    const fullParams = new URLSearchParams(params);
    fullParams.delete("lite");
    fullParams.delete("page");
    fullParams.delete("limit");
    return fetchAllStockEntryHistoryPages(fullParams);
  }

  return { getGroupBales, resolveGroupBaleIds, isGroupBalesLoading, fetchGroupsWithBales };
}
