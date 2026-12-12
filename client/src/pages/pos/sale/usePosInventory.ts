// What the shop can sell: its stock (SP lots for Supplier Partners) and the
// last price each item sold at.
import { useMemo } from "react";
import { API } from "@/lib/api/endpoints";
import { useQuery } from "@tanstack/react-query";
import { locationInventoryLightUrl } from "@/api/inventoryApi";
import type { APIInventoryItem, InventoryItem, Location } from "../pos-components/posTypes";
import { buildPosInventory, type SpMovement } from "../hooks/posInventory";
import { fetchPosLastSoldPrices, fetchSpStockMovements } from "@/lib/api/posSaleReads";

export interface PosInventory {
  /** Raw location inventory rows (for the inventory export). */
  apiInventory: APIInventoryItem[];
  /** Sellable items as the grid and picker show them. */
  inventory: InventoryItem[];
  loading: boolean;
  error: unknown;
  refetch: () => void;
  lastSoldPrices: Record<number, string>;
}

export function usePosInventory(activeLocation: Location | null, isSpCompany: boolean): PosInventory {
  const posInventoryUrl = activeLocation ? locationInventoryLightUrl(activeLocation.id, true) : null;
  const {
    data: apiInventory = [],
    isLoading: inventoryLoading,
    error: inventoryError,
    refetch: refetchInventory,
  } = useQuery<APIInventoryItem[]>({
    queryKey: posInventoryUrl ? [posInventoryUrl] : [],
    // POS only needs item identity, quantity and selling-price data. The compact
    // route avoids downloading stock-group/category/metadata fields on every
    // location inventory read while preserving the POS cost-visibility boundary.
    enabled: !!posInventoryUrl,
  });

  // Supplier Partner companies still need the SP lots for final-cost/FIFO data.
  // Scope the cache by location so switching locations (or companies, whose
  // location IDs are globally unique) cannot reuse a stale empty stock response.
  const {
    data: spStock = [],
    isLoading: spStockLoading,
    error: spStockError,
    refetch: refetchSpStock,
  } = useQuery<SpMovement[]>({
    queryKey: activeLocation ? [API.sp.stock.path, activeLocation.id] : [],
    queryFn: () => fetchSpStockMovements<SpMovement>(),
    enabled: !!isSpCompany && !!activeLocation,
  });

  const inventory = useMemo(
    () => buildPosInventory(apiInventory, spStock, !!isSpCompany, activeLocation ? Number(activeLocation.id) : null),
    [apiInventory, spStock, isSpCompany, activeLocation]
  );

  const { data: lastSoldPrices = {} } = useQuery<Record<number, string>>({
    queryKey: activeLocation ? [API.pos.lastSoldPrices.path, { locationId: activeLocation.id }] : [],
    queryFn: async () => (activeLocation ? fetchPosLastSoldPrices(activeLocation.id) : {}),
    enabled: !!activeLocation,
    staleTime: 60_000,
  });

  return {
    apiInventory,
    inventory,
    loading: isSpCompany ? inventoryLoading || spStockLoading : inventoryLoading,
    error: isSpCompany ? inventoryError || spStockError : inventoryError,
    refetch: () => {
      void refetchInventory();
      if (isSpCompany) void refetchSpStock();
    },
    lastSoldPrices,
  };
}
