// Extracted from ./useFactoryLocationInventoryViewState.ts to keep that module under the source-size cap.
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryBaleProduct, Location } from "./factorylocationinventory/types";

type CatalogBaleProduct = {
  id: number;
  articleCode: string | null;
  name: string;
  nameAr: string | null;
  sellingPrice: string | null;
  productionPrice: string | null;
  categoryId: number | null;
  active: boolean;
};

/** Location stock, proforma-available stock and bale catalog queries for the location inventory view. */
export function useFactoryLocationStockQueries({
  companyId,
  selectedLocation,
  proformaMode,
  showZeroStock,
}: {
  companyId: number | undefined;
  selectedLocation: Location | null;
  proformaMode: boolean;
  showZeroStock: boolean;
}) {
  const { data: inventoryData = [], isLoading: inventoryLoading } = useQuery<FactoryBaleProduct[]>({
    queryKey: companyQueryKey(`/api/factory/location-inventory/${selectedLocation?.id ?? "none"}`, companyId),
    queryFn: async () => {
      const response = await fetch(`/api/factory/location-inventory/${selectedLocation!.id}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch factory inventory");
      return response.json();
    },
    enabled: !!selectedLocation && Boolean(companyId),
  });

  const {
    data: bookInventoryData = [],
    isLoading: bookInventoryLoading,
    isError: bookInventoryError,
    refetch: refetchBookInventory,
  } = useQuery<FactoryBaleProduct[]>({
    queryKey: companyQueryKey(`/api/factory/location-inventory/${selectedLocation?.id ?? "none"}`, companyId, "book"),
    queryFn: async () => {
      const response = await fetch(`/api/factory/location-inventory/${selectedLocation!.id}?view=book`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch owned factory inventory");
      return response.json();
    },
    enabled: !!selectedLocation && !proformaMode && Boolean(companyId),
  });

  const { data: availableInventoryData = [], isLoading: availableLoading } = useQuery<FactoryBaleProduct[]>({
    queryKey: companyQueryKey(`/api/factory/location-inventory/${selectedLocation?.id ?? "none"}/available`, companyId),
    queryFn: async () => {
      const response = await fetch(`/api/factory/location-inventory/${selectedLocation!.id}/available`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch available inventory");
      return response.json();
    },
    enabled: !!selectedLocation && proformaMode && Boolean(companyId),
  });

  const { data: catalogBaleProducts = [] } = useQuery<CatalogBaleProduct[]>({
    queryKey: companyQueryKey("/api/factory/bale-products", companyId),
    queryFn: async () => {
      const res = await fetch("/api/factory/bale-products", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch bale products catalog");
      return res.json();
    },
    enabled: Boolean(companyId) && (proformaMode || showZeroStock),
  });
  return { inventoryData, inventoryLoading, bookInventoryData, bookInventoryLoading, bookInventoryError, refetchBookInventory, availableInventoryData, availableLoading, catalogBaleProducts };
}
