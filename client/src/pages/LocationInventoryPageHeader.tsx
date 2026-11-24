// Extracted from ./LocationInventory.tsx
import { LocationInventoryHeader } from "./location-inventory/LocationInventoryHeader";
import type { AuthMe } from "@shared/apiTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { InventoryLocation } from "@/pages/location-inventory/locationInventoryTypes";
import type { NegativeInventoryRow } from "@/pages/location-inventory/locationInventoryTypes";

export function LocationInventoryPageHeader({
  posUser,
  showNegativeStock,
  setShowNegativeStock,
  selectedLocationLocal,
  showAllStock,
  locationsLoading,
  locations,
  negativeStockLoading,
  negativeStockError,
  allNegativeStock,
}: {
  posUser: AuthMe | undefined;
  showNegativeStock: boolean;
  setShowNegativeStock: Dispatch<SetStateAction<boolean>>;
  selectedLocationLocal: InventoryLocation | null;
  showAllStock: boolean;
  locationsLoading: boolean;
  locations: InventoryLocation[];
  negativeStockLoading: boolean;
  negativeStockError: boolean;
  allNegativeStock: NegativeInventoryRow[];
}) {
  return (
    <LocationInventoryHeader
      posUser={posUser}
      showNegativeStock={showNegativeStock}
      setShowNegativeStock={setShowNegativeStock}
      landing={!selectedLocationLocal && !showAllStock}
      locationsCount={locationsLoading ? null : locations.length}
      negativeCount={posUser || negativeStockLoading || negativeStockError ? null : allNegativeStock.length}
      linkedGroupsCount={locationsLoading ? null : locations.filter((loc) => Boolean(loc.whatsappGroupChatId)).length}
      activeReportsCount={
        locationsLoading
          ? null
          : locations.filter((loc) => Boolean(loc.whatsappGroupChatId && loc.whatsappStockReportsEnabled)).length
      }
    />
  );
}
