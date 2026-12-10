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

export interface LocationInventoryBrowserProps {
  posUser: AuthMe | undefined;
  stockQueryEnabled: boolean;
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
  stockQueryEnabled,
  selection,
  filters,
  period,
  stock,
  directory,
  actions,
  openCreateLocation,
}: LocationInventoryBrowserProps) {
  const { location, group, viewAllItems } = selection;
  const activeGroup = group ? stock.stockGroups.find((g) => g.groupId === group.groupId) : undefined;
  const pane = { posUser, stock, filters };
  return (
    <div className="space-y-4 py-3 sm:px-6 sm:py-4">
      {/* ── Breadcrumb ──────────────────────────────────────────────── */}
      <LocationInventoryBreadcrumb
        compactPhoneRoot={!posUser}
        selectedLocationLocal={location}
        selectedGroup={group}
        viewAllItems={viewAllItems}
        goBackToLocations={() => selection.selectLocation(null)}
        onBackToLocation={selection.backToLocation}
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
            Loading inventory...
          </p>
        ) : !activeGroup ? (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            No items in this stock group for this view.
          </p>
        ) : (
          <LocationGroupItemsPane
            {...pane}
            location={location}
            group={activeGroup}
            stockQueryEnabled={stockQueryEnabled}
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
          stockQueryEnabled={stockQueryEnabled}
          showZeroStock={period.showZeroStock}
          showNegativeStock={selection.showNegativeStock}
        />
      )}
    </div>
  );
}
