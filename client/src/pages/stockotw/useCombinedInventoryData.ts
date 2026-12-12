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

export function useCombinedInventoryData() {
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("groups");
  const [selectedGroupId, setSelectedGroupId] = useState<number | null | undefined>(undefined);
  const [includeZero, setIncludeZero] = useState(false);
  const { formatAmount } = useCurrencyContext();
  const { selectedCompany } = useCompany();
  const { toast } = useToast();

  // The normal Combined view captures one complete, atomic, quantity-only
  // representation for a disconnected restart. The live tables below retain
  // their richer online data sources and never treat a partial page as complete.
  useQuery({
    queryKey: ["/api/offline-reports/combined-inventory", selectedCompany?.id],
    enabled: !!selectedCompany?.id,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const { data: containers = [], isLoading: loadingContainers } = useQuery<Container[]>({
    queryKey: [API.containers.list.path],
  });

  const otwContainers = useMemo(() => containers.filter((c) => c.status === "OTW"), [containers]);

  const containerDetailsQueries = useQueries({
    queries: otwContainers.map((container) => ({
      queryKey: [`/api/containers/${container.id}`],
      enabled: !!container.id,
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
    queryKey: ["/api/inventory", selectedCompany?.id],
    queryFn: async () => {
      const res = await fetch("/api/inventory?page=1&pageSize=100", { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: !!selectedCompany?.id,
    // Long stale time — combined inventory is large; only re-download when the
    // user explicitly clicks Refresh, not on focus / mount / reconnect.
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: false,
  });

  const inventoryRows = useMemo(() => inventoryPage?.data ?? [], [inventoryPage?.data]);
  const inventoryTotal = inventoryPage?.total ?? 0;
  const inventoryTotalPages = inventoryPage?.totalPages ?? 1;

  const { data: allStockItems = [], isLoading: loadingStockItems } = useQuery<StockItem[]>({
    queryKey: [API.stockItems.light.path, selectedCompany?.id],
    enabled: includeZero,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });

  // Only block on containers list + inventory — OTW details load progressively
  const isLoading = loadingContainers || loadingInventory || (includeZero && loadingStockItems);
  const isLoadingOtw = containerDetailsQueries.some((q) => q.isLoading);
  const loadedOtwCount = containerDetailsQueries.filter((q) => !q.isLoading && q.data).length;

  const calculateCombinedData = useCallback(
    (inventoryRowsForExport: readonly InventoryRow[]): CombinedRow[] => {
      // Use string keys so we can handle null stockItemId gracefully.
      // Key strategy:
      //   - stockItemId is set (non-null, non-zero) → "id:N"
      //   - stockItemId is null/0 (legacy rows)     → "name:<normalised name>"
      const map = new Map<string, CombinedRow>();

      const idKey = (id: number | null | undefined) => (id != null && id !== 0 ? `id:${id}` : null);
      const nameKey = (name: string) => `name:${(name || "").toLowerCase().trim()}`;

      containerDetailsQueries.forEach((q) => {
        if (!q.data) return;
        const containerData = q.data as unknown as ContainerDetailPayload;
        containerData?.pos?.forEach((po) => {
          po.items?.forEach((item) => {
            const qty = parseFloat(item.quantity || "0");
            const rate = parseFloat(item.rate || "0");
            const itemName = item.stockItemName || item.itemName || "";
            const key = idKey(item.stockItemId) ?? nameKey(itemName);

            const existing = map.get(key);
            if (existing) {
              existing.otwQty += qty;
              existing.totalQty += qty;
              existing.otwWeightedCostSum += qty * rate;
            } else {
              map.set(key, {
                stockItemId: item.stockItemId ?? null,
                stockItemName: itemName,
                stockGroupId: item.stockGroupId ?? null,
                stockGroupName: item.stockGroupName || "",
                otwQty: qty,
                inHandQty: 0,
                totalQty: qty,
                inHandValue: 0,
                otwWeightedCostSum: qty * rate,
                avgRate: 0,
                combinedValue: 0,
              });
            }
          });
        });
      });

      inventoryRowsForExport.forEach((inv) => {
        const qty = parseFloat(inv.quantity || "0");
        const value = parseFloat(inv.totalValue || "0");

        // Try ID key first; if OTW data for this item was stored under a name
        // key (because its stockItemId was null at the time), find it that way.
        const primaryKey = idKey(inv.stockItemId);
        const fallbackKey = nameKey(inv.stockItemName);
        let key = primaryKey ?? fallbackKey;

        if (primaryKey && !map.has(primaryKey) && map.has(fallbackKey)) {
          // The OTW entry exists under the name key — promote it to the ID key.
          const otwEntry = map.get(fallbackKey)!;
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
          existing.inHandQty += qty;
          existing.totalQty += qty;
          existing.inHandValue += value;
          // Backfill group info if the OTW entry lacked it
          if (!existing.stockGroupId && inv.stockGroupId) {
            existing.stockGroupId = inv.stockGroupId;
            existing.stockGroupName = inv.stockGroupName;
          }
          // Prefer the canonical name from inventory (from stockItems.name join)
          if (!existing.stockItemName && inv.stockItemName) {
            existing.stockItemName = inv.stockItemName;
          }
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
    search,
    setSearch,
    viewMode,
    setViewMode,
    selectedGroupId,
    setSelectedGroupId,
    includeZero,
    setIncludeZero,
    formatAmount,
    selectedCompany,
    toast,
    otwContainers,
    containerDetailsQueries,
    inventoryPage,
    isFetchingInventory,
    isInventoryError,
    refetchInventory,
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
