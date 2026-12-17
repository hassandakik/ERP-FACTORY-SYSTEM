import { useInventoryScope } from "@/hooks/useInventoryScope";
// Extracted from ./useCombinedInventoryState.ts
import { useCallback, useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type {
  CombinedRow,
  Container,
  ContainerDetailPayload,
  InventoryRow,
  StockItem,
  ViewMode,
} from "./CombinedInventoryTypes";
import { API } from "@/lib/api/endpoints";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { offlineApi } from "@/lib/api/offlineEndpoints";
import { OFFLINE_PAGE_READS_ENABLED } from "@/lib/offlineReadFeature";
import { loadCombinedInventoryPreview, loadCompleteCombinedInventory } from "./loadCompleteCombinedInventory";
import { idKey, nameKey, addContainerItems, isContainerDetailComplete, addInHandToRow } from "./addContainerItems";

// Capture the complete, quantity-only snapshot for the disconnected workspace.
// Wait for the company session to be verified before requesting it.
function useOfflineCombinedInventoryCapture(companyId: number | undefined, scopeReady: boolean) {
  useQuery({
    queryKey: [offlineApi.offlineCombinedInventory, companyId],
    enabled: OFFLINE_PAGE_READS_ENABLED && scopeReady,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useCombinedInventoryData() {
  const inventoryFilters = useInventoryFilters();
  const { includeZero } = inventoryFilters;
  const { formatAmount } = useCurrencyContext();
  const { selectedCompany, scopeReady } = useInventoryScope();
  const { toast } = useToast();
  const scope = JSON.stringify([selectedCompany?.id, selectedCompany?.role, scopeReady]);
  const [fullScope, setFullScope] = useState<string | null>(null);
  if (fullScope !== null && fullScope !== scope) setFullScope(null);
  const fullRequested = fullScope === scope;

  useOfflineCombinedInventoryCapture(selectedCompany?.id, scopeReady);

  const {
    data: containers = [],
    isLoading: loadingContainers,
    isSuccess: containersReady,
    isError: containersError,
    isFetching: containersFetching,
  } = useQuery<Container[]>({
    queryKey: [API.containers.list.path, selectedCompany?.id, selectedCompany?.role],
    enabled: scopeReady,
  });

  const otwContainers = useMemo(() => containers.filter((c) => c.status === "OTW"), [containers]);

  const containerDetailsQueries = useQueries({
    queries: otwContainers.map((container) => ({
      queryKey: [erpEndpoints.container(container.id), selectedCompany?.id, selectedCompany?.role],
      enabled: scopeReady && !!container.id,
    })),
  });

  const {
    data: inventoryPage,
    isLoading: loadingInventory,
    isFetching: isFetchingInventory,
    isError: isInventoryError,
    refetch: refetchInventory,
  } = useQuery<{ data: InventoryRow[]; total: number; page: number; pageSize: number; totalPages: number }>({
    // Include company ID so each company's data is cached separately and
    // cross-company cache reuse is impossible when switching companies.
    queryKey: [API.inventory.root.path, selectedCompany?.id, selectedCompany?.role, "combined-preview"],
    queryFn: ({ signal }) => loadCombinedInventoryPreview(signal),
    enabled: scopeReady,
    // Long stale time — combined inventory is large; only re-download when the
    // user explicitly clicks Refresh, not on focus / mount / reconnect.
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: false,
  });

  const fullInventory = useFullInventory(selectedCompany, scope, fullRequested, scopeReady);
  const activeInventoryPage = fullRequested && fullInventory.isSuccess ? fullInventory.data : inventoryPage;
  const inventoryRows = useMemo(() => activeInventoryPage?.data ?? [], [activeInventoryPage?.data]);
  const inventoryTotal = activeInventoryPage?.total ?? 0;
  const inventoryTotalPages = activeInventoryPage?.totalPages ?? 1;
  const inventoryComplete = buildInventoryComplete({
    scopeReady,
    activeInventoryPage,
    fullRequested,
    fullInventory,
    isInventoryError,
    isFetchingInventory,
  });
  const loadAllInventory = () => {
    if (fullRequested) void fullInventory.refetch();
    else setFullScope(scope);
  };
  const refreshInventory = () => {
    void refetchInventory();
    if (fullRequested) void fullInventory.refetch();
  };

  const {
    data: allStockItems = [],
    isLoading: loadingStockItems,
    isSuccess: stockItemsReady,
    isFetching: stockItemsFetching,
    isError: stockItemsError,
  } = useQuery<StockItem[]>({
    queryKey: [API.stockItems.light.path, selectedCompany?.id, selectedCompany?.role],
    enabled: includeZero && scopeReady,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });

  // Only block on containers list + inventory — OTW details load progressively
  const isLoading = !scopeReady || loadingContainers || loadingInventory || (includeZero && loadingStockItems);
  const isLoadingOtw = containerDetailsQueries.some((q) => q.isLoading);
  const loadedOtwCount = containerDetailsQueries.filter((q) => !q.isLoading && q.data).length;
  const otwComplete =
    containersReady &&
    !containersError &&
    !containersFetching &&
    containerDetailsQueries.every(isContainerDetailComplete);
  const canLoadInventory = () =>
    scopeReady && otwComplete && (!includeZero || (stockItemsReady && !stockItemsError && !stockItemsFetching));
  const exportSourcesReady = canLoadInventory();
  const filtersReady = inventoryComplete && exportSourcesReady;
  const inventoryFailed = () =>
    containersError ||
    (fullRequested ? fullInventory.isError : isInventoryError) ||
    containerDetailsQueries.some((q) => q.isError) ||
    (includeZero && stockItemsError);
  const filterLoadError = inventoryFailed();

  const calculateCombinedData = useCallback(
    (inventoryRowsForExport: readonly InventoryRow[]): CombinedRow[] => {
      // Use string keys so we can handle null stockItemId gracefully.
      // Key strategy:
      //   - stockItemId is set (non-null, non-zero) → "id:N"
      //   - stockItemId is null/0 (legacy rows)     → "name:<normalised name>"
      const map = new Map<string, CombinedRow>();

      containerDetailsQueries.forEach((q) => addContainerItems(map, q.data as ContainerDetailPayload | undefined));

      inventoryRowsForExport.forEach((inv) => {
        const qty = parseFloat(inv.quantity || "0");
        const value = parseFloat(inv.totalValue || "0");

        // Try ID key first; if OTW data for this item was stored under a name
        // key (because its stockItemId was null at the time), find it that way.
        const primaryKey = idKey(inv.stockItemId);
        const fallbackKey = nameKey(inv.stockItemName);
        let key = primaryKey ?? fallbackKey;

        const otwEntry = primaryKey && !map.has(primaryKey) ? map.get(fallbackKey) : undefined;
        if (primaryKey && otwEntry) {
          // The OTW entry exists under the name key — promote it to the ID key.
          otwEntry.stockItemId = inv.stockItemId;
          if (!otwEntry.stockGroupId && inv.stockGroupId) {
            otwEntry.stockGroupId = inv.stockGroupId;
            otwEntry.stockGroupName = inv.stockGroupName;
          }
          map.set(primaryKey, otwEntry);
          map.delete(fallbackKey);
          key = primaryKey;
        }

        const existing = map.get(key);
        if (existing) {
          addInHandToRow(existing, inv, qty, value);
        } else {
          map.set(key, {
            stockItemId: inv.stockItemId,
            stockItemName: inv.stockItemName,
            stockGroupId: inv.stockGroupId ?? null,
            stockGroupName: inv.stockGroupName || "",
            otwQty: 0,
            inHandQty: qty,
            totalQty: qty,
            inHandValue: value,
            otwWeightedCostSum: 0,
            avgRate: 0,
            combinedValue: 0,
          });
        }
      });

      if (includeZero) {
        allStockItems.forEach((item) => {
          const zeroKey = `id:${item.id}`;
          if (!map.has(zeroKey)) {
            map.set(zeroKey, {
              stockItemId: item.id,
              stockItemName: item.name,
              stockGroupId: item.stockGroupId ?? null,
              stockGroupName: item.stockGroupName || "",
              otwQty: 0,
              inHandQty: 0,
              totalQty: 0,
              inHandValue: 0,
              otwWeightedCostSum: 0,
              avgRate: 0,
              combinedValue: 0,
            });
          }
        });
      }

      map.forEach((row) => {
        if (row.inHandQty > 0) {
          row.avgRate = row.inHandValue / row.inHandQty;
        } else if (row.otwQty > 0 && row.otwWeightedCostSum > 0) {
          row.avgRate = row.otwWeightedCostSum / row.otwQty;
        } else {
          row.avgRate = 0;
        }
        row.combinedValue = row.avgRate * row.totalQty;
      });

      return Array.from(map.values()).sort((a, b) => a.stockItemName.localeCompare(b.stockItemName));
    },
    [containerDetailsQueries, allStockItems, includeZero]
  );
  return {
    ...inventoryFilters,
    formatAmount,
    selectedCompany,
    toast,
    otwContainers,
    containerDetailsQueries,
    inventoryPage,
    isFetchingInventory: isFetchingInventory || fullInventory.isFetching,
    isInventoryError,
    refetchInventory: refreshInventory,
    filtersReady,
    exportSourcesReady,
    inventoryComplete,
    filterLoadError,
    loadingFullInventory: fullRequested && fullInventory.isFetching,
    loadAllInventory,
    inventoryRows,
    inventoryTotal,
    inventoryTotalPages,
    loadingStockItems,
    isLoading,
    isLoadingOtw,
    loadedOtwCount,
    calculateCombinedData,
  };
}

function useFullInventory(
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

function buildInventoryComplete({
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

function useInventoryFilters() {
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("groups");
  const [selectedGroupId, setSelectedGroupId] = useState<number | null | undefined>(undefined);
  const [includeZero, setIncludeZero] = useState(false);
  return { search, setSearch, viewMode, setViewMode, selectedGroupId, setSelectedGroupId, includeZero, setIncludeZero };
}
