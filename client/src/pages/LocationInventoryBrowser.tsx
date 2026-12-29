// Extracted from ./LocationInventory.tsx
import type { AuthMe } from "@shared/apiTypes";
import { LocationInventoryBreadcrumb } from "./location-inventory/LocationInventoryBreadcrumb";
import { LocationInventoryOverview } from "./location-inventory/LocationInventoryOverview";
import {
  LocationAllItemsPane,
  LocationGroupItemsPane,
  LocationGroupsPane,
} from "./location-inventory/LocationStockPanes";
import type {
  LocationDirectory,
  LocationPeriod,
  LocationRecordActions,
  LocationSelection,
  LocationStockFilters,
} from "./location-inventory/locationInventoryFeatureTypes";
import type { LocationStock } from "./location-inventory/useLocationStock";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import {
  type InventoryLocation,
  type StockGroupSummary,
  type StockMovementItem,
} from "@/pages/location-inventory/locationInventoryTypes";

export interface LocationInventoryBrowserProps {
  posUser: AuthMe | undefined;
  openMovement?: (item: StockMovementItem) => void;
  selection: LocationSelection;
  filters: LocationStockFilters;
  period: LocationPeriod;
  stock: LocationStock;
  directory: LocationDirectory;
  actions: LocationRecordActions;
  openCreateLocation: () => void;
}

/** Overview → location (stock groups) → group items, or the location's flat item list. */
export function LocationInventoryBrowser({
  posUser,
  openMovement,
  selection,
  filters,
  period,
  stock,
  directory,
  actions,
  openCreateLocation,
}: LocationInventoryBrowserProps) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const { location, group, viewAllItems } = selection;
  const activeGroup = group ? stock.stockGroups.find((g) => g.groupId === group.groupId) : undefined;
  const pane = { posUser, stock, filters };
  return (
    <div className="space-y-4 py-3 sm:px-6 sm:py-4">
      {/* ── Breadcrumb ──────────────────────────────────────────────── */}
      <InventoryBreadcrumbs
        posUser={posUser}
        location={location}
        group={group}
        viewAllItems={viewAllItems}
        selection={selection}
      />

      {/* ── NO LOCATION SELECTED: grid header + cards ───────────────── */}
      {!location && (
        <LocationInventoryOverview
          posUser={posUser}
          selection={selection}
          directory={directory}
          actions={actions}
          openCreateLocation={openCreateLocation}
        />
      )}

      {/* ── LOCATION SELECTED, no group, no view-all: stock groups ──── */}
      {location && !group && !viewAllItems && (
        <LocationGroupsPane
          {...pane}
          location={location}
          selection={selection}
          period={period}
          actions={actions}
          categoriesList={directory.categoriesList}
        />
      )}

      {/* ── STOCK GROUP SELECTED: items table ───────────────────────── */}
      {location &&
        group &&
        !viewAllItems &&
        (stock.activeInventoryLoading ? (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            {t("location-inventory.loadingInventory")}
          </p>
        ) : !activeGroup ? (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            {t("location-inventory.noItemsInThis")}
          </p>
        ) : (
          <LocationGroupItemsPane
            {...pane}
            location={location}
            group={activeGroup}
            openMovement={locationMovementHandler(location, openMovement)}
            actions={actions}
            categoriesList={directory.categoriesList}
          />
        ))}

      {/* ── VIEW ALL ITEMS ───────────────────────────────────────────── */}
      {location && viewAllItems && !group && (
        <LocationAllItemsPane
          location={location}
          stock={stock}
          filters={filters}
          openMovement={locationMovementHandler(location, openMovement)}
          showZeroStock={period.showZeroStock}
          showNegativeStock={selection.showNegativeStock}
        />
      )}
    </div>
  );
}

function InventoryBreadcrumbs({
  posUser,
  location,
  group,
  viewAllItems,
  selection,
}: {
  posUser: AuthMe | undefined;
  location: InventoryLocation | null;
  group: StockGroupSummary | null;
  viewAllItems: boolean;
  selection: LocationSelection;
}) {
  return (
    <LocationInventoryBreadcrumb
      compactPhoneRoot={!posUser}
      selectedLocationLocal={location}
      selectedGroup={group}
      viewAllItems={viewAllItems}
      goBackToLocations={() => selection.selectLocation(null)}
      onBackToLocation={selection.backToLocation}
    />
  );
}

function locationMovementHandler(
  location: InventoryLocation | null,
  openMovement: LocationInventoryBrowserProps["openMovement"]
) {
  if (!location || !openMovement) return undefined;
  return (item: StockMovementItem) =>
    openMovement({
      stockItemId: item.stockItemId,
      stockItemName: item.stockItemName,
      locationId: location.id,
      locationName: location.name,
    });
}
