// Extracted from ./useCombinedInventoryState.ts
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import type { InventoryRow, ViewMode } from "./CombinedInventoryTypes";
import { API } from "@/lib/api/endpoints";
import { OFFLINE_PAGE_READS_ENABLED } from "@/lib/offlineReadFeature";
import { loadCompleteCombinedInventory } from "./loadCompleteCombinedInventory";

// Capture the complete, quantity-only snapshot for the disconnected workspace.
// Wait for the company session to be verified before requesting it.
export function useCombinedInventorySnapshotCapture(companyId: number | undefined, scopeReady: boolean) {
  useQuery({
    queryKey: [API.offlineReports.combinedInventory.path, companyId],
    enabled: OFFLINE_PAGE_READS_ENABLED && scopeReady,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useFullInventory(
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"],
  scope: string,
  fullRequested: boolean,
  scopeReady: boolean
) {
  return useQuery({
    queryKey: [API.inventory.root.path, selectedCompany?.id, scope, "complete-column-filters"],
    queryFn: ({ signal }) => loadCompleteCombinedInventory(signal),
    enabled: fullRequested && scopeReady,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}

export function buildInventoryComplete({
  scopeReady,
  activeInventoryPage,
  fullRequested,
  fullInventory,
  isInventoryError,
  isFetchingInventory,
}: {
  scopeReady: boolean;
  activeInventoryPage:
    { data: InventoryRow[]; total: number; page: number; pageSize: number; totalPages: number } | undefined;
  fullRequested: boolean;
  fullInventory: import("@tanstack/react-query").UseQueryResult<
    import("./loadCompleteCombinedInventory").CompleteInventoryPage,
    Error
  >;
  isInventoryError: boolean;
  isFetchingInventory: boolean;
}) {
  return (
    scopeReady &&
    !!activeInventoryPage &&
    Array.isArray(activeInventoryPage.data) &&
    activeInventoryPage.data.length === activeInventoryPage.total &&
    (fullRequested ? fullInventory.isSuccess && !fullInventory.isFetching : !isInventoryError && !isFetchingInventory)
  );
}

export function useInventoryFilters() {
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("groups");
  const [selectedGroupId, setSelectedGroupId] = useState<number | null | undefined>(undefined);
  const [includeZero, setIncludeZero] = useState(false);
  return { search, setSearch, viewMode, setViewMode, selectedGroupId, setSelectedGroupId, includeZero, setIncludeZero };
}
