// Extracted from ./LocationInventory.tsx
import { LocationInventoryHeader } from "./location-inventory/LocationInventoryHeader";
import type { AuthMe } from "@shared/apiTypes";
import type { LocationDirectory, LocationSelection } from "./location-inventory/locationInventoryFeatureTypes";

export interface LocationInventoryPageHeaderProps {
  posUser: AuthMe | undefined;
  selection: Pick<LocationSelection, "location" | "showAllStock" | "showNegativeStock" | "setShowNegativeStock">;
  directory: Pick<LocationDirectory, "locations" | "locationsLoading" | "negativeStock">;
}

export function LocationInventoryPageHeader({ posUser, selection, directory }: LocationInventoryPageHeaderProps) {
  const { locations, locationsLoading, negativeStock } = directory;
  return (
    <LocationInventoryHeader
      posUser={posUser}
      showNegativeStock={selection.showNegativeStock}
      setShowNegativeStock={selection.setShowNegativeStock}
      landing={!selection.location && !selection.showAllStock}
      locationsCount={locationsLoading ? null : locations.length}
      negativeCount={posUser || negativeStock.loading || negativeStock.error ? null : negativeStock.rows.length}
      linkedGroupsCount={locationsLoading ? null : locations.filter((loc) => Boolean(loc.whatsappGroupChatId)).length}
      activeReportsCount={
        locationsLoading
          ? null
          : locations.filter((loc) => Boolean(loc.whatsappGroupChatId && loc.whatsappStockReportsEnabled)).length
      }
    />
  );
}
