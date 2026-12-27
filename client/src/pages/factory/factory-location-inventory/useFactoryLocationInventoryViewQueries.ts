// Extracted from ./useFactoryLocationInventoryViewState.ts to keep that module under the source-size cap.
import type { Location } from "./types";
import { useFactoryLocationCostVisibility } from "./useFactoryLocationCostVisibility";
import { useFactoryLocationStockQueries } from "./useFactoryLocationStockQueries";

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
  const { myAccess, hideSellingPrice, hideAvgCost } = useFactoryLocationCostVisibility(companyId);
  const {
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
  } = useFactoryLocationStockQueries({ companyId, selectedLocation, proformaMode, showZeroStock });
  return {
    myAccess,
    hideSellingPrice,
    hideAvgCost,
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
