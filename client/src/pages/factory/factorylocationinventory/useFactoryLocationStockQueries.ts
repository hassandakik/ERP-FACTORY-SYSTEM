// Extracted from ./useFactoryLocationInventoryViewState.ts to keep that module under the source-size cap.
import { defined } from "@shared/defined";
import { useQuery } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryBaleProduct, Location } from "./types";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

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

async function fetchLocationInventory(
  selectedLocation: Location | null,
  suffix: string,
  errorMessage: string
): Promise<FactoryBaleProduct[]> {
  const response = await fetch(
    `/api/factory/location-inventory/${defined(selectedLocation, "selected location").id}${suffix}`,
    {
      credentials: "include",
    }
  );
  if (!response.ok) throw new Error(errorMessage);
  return response.json();
}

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
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { data: inventoryData = [], isLoading: inventoryLoading } = useQuery<FactoryBaleProduct[]>({
    queryKey: companyQueryKey(`/api/factory/location-inventory/${selectedLocation?.id ?? "none"}`, companyId),
    queryFn: () =>
      fetchLocationInventory(selectedLocation, "", factoryStockText("factory-stock.failedToFetchFactoryInventory")),
    enabled: !!selectedLocation && Boolean(companyId),
  });

  const {
    data: bookInventoryData = [],
    isLoading: bookInventoryLoading,
    isError: bookInventoryError,
    refetch: refetchBookInventory,
  } = useQuery<FactoryBaleProduct[]>({
    queryKey: companyQueryKey(`/api/factory/location-inventory/${selectedLocation?.id ?? "none"}`, companyId, "book"),
    queryFn: () =>
      fetchLocationInventory(
        selectedLocation,
        "?view=book",
        factoryStockText("factory-stock.failedToFetchOwnedFactory")
      ),
    enabled: !!selectedLocation && !proformaMode && Boolean(companyId),
  });

  const { data: availableInventoryData = [], isLoading: availableLoading } = useQuery<FactoryBaleProduct[]>({
    queryKey: companyQueryKey(`/api/factory/location-inventory/${selectedLocation?.id ?? "none"}/available`, companyId),
    queryFn: () =>
      fetchLocationInventory(
        selectedLocation,
        "/available",
        factoryStockText("factory-stock.failedToFetchAvailableInventory")
      ),
    enabled: !!selectedLocation && proformaMode && Boolean(companyId),
  });

  const { data: catalogBaleProducts = [], isSuccess: catalogReady } = useQuery<CatalogBaleProduct[]>({
    queryKey: companyQueryKey(API.factory.baleProducts.path, companyId),
    queryFn: async () => {
      const res = await fetch(API.factory.baleProducts.path, { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-stock.failedToFetchBale"));
      return res.json();
    },
    enabled: Boolean(companyId) && (proformaMode || showZeroStock),
  });
  return {
    inventoryData,
    inventoryLoading,
    bookInventoryData,
    bookInventoryLoading,
    bookInventoryError,
    refetchBookInventory,
    availableInventoryData,
    availableLoading,
    catalogBaleProducts,
    catalogReady,
  };
}
