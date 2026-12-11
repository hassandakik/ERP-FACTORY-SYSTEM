// Extracted from ./useBalesHistoryUiState.ts
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDebounce } from "@/hooks/use-debounce";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { getQueryFn } from "@/lib/queryClient";
import type { BalesPage } from "./useBalesHistoryModelTypes";
import { API } from "@/lib/api/endpoints";

const endpoint = API.factory.bales.path;

export function useBalesHistoryPage(
  companyId: number | undefined | null,
  date: string,
  status: string,
  batch: string,
  searchTerm: string
) {
  const search = useDebounce(searchTerm.trim(), 300);
  const params = new URLSearchParams();
  // A text search spans production dates. Only effective filters identify a result set.
  if (search) params.set("search", search);
  else if (date) params.set("date", date);
  if (status !== "all") params.set("status", status);
  if (batch !== "all") params.set("mixBatchId", batch);

  const filters = params.toString();
  const [paging, setPaging] = useState({ companyId, filters, page: 1 });
  const sameResults = paging.companyId === companyId && paging.filters === filters;
  const currentPage = sameResults ? paging.page : 1;
  const setCurrentPage = (page: number) => setPaging({ companyId, filters, page });
  if (!sameResults) setCurrentPage(1);

  params.set("lite", "1");
  params.set("page", String(currentPage));
  params.set("limit", "100");
  const url = `${endpoint}?${params}`;
  const { data: balesResponse, isLoading } = useQuery({
    queryKey: companyQueryKey(endpoint, companyId, filters, currentPage),
    queryFn: (context) => getQueryFn<BalesPage>({ on401: "throw" })({ ...context, queryKey: [url] }),
    enabled: Boolean(companyId),
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: true,
  });
  return { balesResponse, isLoading, currentPage, setCurrentPage };
}
