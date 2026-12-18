// Extracted from ./POImport.tsx to keep that module under the source-size cap.
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { Supplier } from "@shared/schema";

import { API } from "@/lib/api/endpoints";
export function useImportReferenceData(companyId: number | undefined) {
  const {
    data: suppliers = [],
    isLoading: suppliersLoading,
    isError: suppliersError,
  } = useQuery<Supplier[]>({
    queryKey: companyQueryKey("/api/suppliers?allowParentFallback=true", companyId),
    enabled: Boolean(companyId),
    // Parent-company assignment can change while this page's company-scoped
    // supplier cache is still inside the normal 30-minute reference-data
    // stale window. PO Import must always re-check the server relationship on
    // entry so a newly created/linked child immediately inherits its parent's
    // suppliers instead of reusing an old empty list.
    staleTime: 0,
    refetchOnMount: "always",
  });

  const { data: parentFreightAccounts = [] } = useQuery<{ id: number; name: string; code: string }[]>({
    queryKey: companyQueryKey("/api/purchase-orders/parent-freight-accounts", companyId),
    enabled: Boolean(companyId),
    retry: false,
  });

  // Keep the parsed preview usable while a stock item is created elsewhere in
  // the app. StockItemCreateDialog invalidates this shared query key, which
  // gives the import screen a signal to re-check missing item references.
  const { dataUpdatedAt: stockItemsUpdatedAt } = useQuery({
    queryKey: [API.stockItems.list.path],
    enabled: Boolean(companyId),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  return { suppliers, suppliersLoading, suppliersError, parentFreightAccounts, stockItemsUpdatedAt };
}
