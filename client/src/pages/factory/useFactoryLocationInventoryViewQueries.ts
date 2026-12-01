// Extracted from ./useFactoryLocationInventoryViewState.ts to keep that module under the source-size cap.
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import type { FactoryBaleProduct, Location } from "./factorylocationinventory/types";

/** Company-scoped access, settings and inventory queries for the location inventory view. */
export function useFactoryLocationInventoryViewQueries({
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
  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey("/api/factory/my-access", companyId),
    enabled: Boolean(companyId),
  });

  const { data: factorySettingsData } = useQuery<{ hideSellingPrice?: boolean; hideAvgCost?: boolean }>({
    queryKey: companyQueryKey("/api/factory/settings", companyId),
    enabled: Boolean(companyId),
    queryFn: async () => {
      const res = await fetch("/api/factory/settings", { credentials: "include" });
      return res.ok ? res.json() : {};
    },
  });
  // Do not apply permission data from a different selected company.
  const scopedAccess = myAccess?.companyId === companyId ? myAccess : undefined;
  const perUserHidden = scopedAccess?.hiddenCostFields ?? [];
  const noCostAccess = !scopedAccess || !scopedAccess.hasFactoryAccess || scopedAccess.hideAllCosts;
  const hideSellingPrice =
    noCostAccess ||
    !!factorySettingsData?.hideSellingPrice ||
    perUserHidden.includes("inventory_sell_price") ||
    perUserHidden.includes("inventory_sell_value") ||
    perUserHidden.includes("hide_export_selling_price");
  const hideAvgCost =
    noCostAccess ||
    !!factorySettingsData?.hideAvgCost ||
    perUserHidden.includes("inventory_avg_rate") ||
    perUserHidden.includes("inventory_total_value") ||
    perUserHidden.includes("hide_export_cost_price");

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

  const { data: catalogBaleProducts = [] } = useQuery<
    Array<{
      id: number;
      articleCode: string | null;
      name: string;
      nameAr: string | null;
      sellingPrice: string | null;
      productionPrice: string | null;
      categoryId: number | null;
      active: boolean;
    }>
  >({
    queryKey: companyQueryKey("/api/factory/bale-products", companyId),
    queryFn: async () => {
      const res = await fetch("/api/factory/bale-products", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch bale products catalog");
      return res.json();
    },
    enabled: Boolean(companyId) && (proformaMode || showZeroStock),
  });
  return {
    myAccess,
    hideSellingPrice,
    hideAvgCost,
    inventoryData,
    inventoryLoading,
    availableInventoryData,
    availableLoading,
    catalogBaleProducts,
  };
}
