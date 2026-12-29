// The three views of one open location: its stock groups, one group's items, and the flat item list.
import { useLocation as useRoute } from "wouter";
import type { AuthMe } from "@shared/apiTypes";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useToast } from "@/hooks/use-toast";
import { StockGroupsView } from "./StockGroupsView";
import { StockGroupItemsView } from "./StockGroupItemsView";
import { AllItemsView } from "./AllItemsView";
import { useLocationInventoryExports } from "./useLocationInventoryExports";
import type { InventoryLocation, StockGroupSummary, StockMovementItem } from "./locationInventoryTypes";
import type {
  LocationPeriod,
  LocationRecordActions,
  LocationSelection,
  LocationStockFilters,
  StockCategory,
} from "./locationInventoryFeatureTypes";
import type { LocationStock } from "./useLocationStock";

interface LocationPaneProps {
  location: InventoryLocation;
  posUser: AuthMe | undefined;
  stock: LocationStock;
  filters: LocationStockFilters;
}

export function LocationGroupsPane({
  location,
  posUser,
  stock,
  filters,
  selection,
  period,
  actions,
  categoriesList,
}: LocationPaneProps & {
  selection: Pick<LocationSelection, "setGroup" | "setViewAllItems">;
  period: Pick<LocationPeriod, "showZeroStock" | "setShowZeroStock">;
  actions: LocationRecordActions;
  categoriesList: StockCategory[];
}) {
  const { toast } = useToast();
  const { formatAmount } = useCurrencyContext();
  const exports = useLocationInventoryExports(location, toast);
  return (
    <StockGroupsView
      key={JSON.stringify([location.id, stock.showMovement])}
      selectedLocationLocal={location}
      posUser={posUser}
      stock={stock}
      filters={filters}
      period={period}
      actions={actions}
      exports={exports}
      formatAmount={formatAmount}
      categoriesList={categoriesList}
      setViewAllItems={selection.setViewAllItems}
      setSelectedGroup={selection.setGroup}
    />
  );
}

export function LocationGroupItemsPane({
  location,
  posUser,
  stock,
  filters,
  group,
  openMovement,
  actions,
  categoriesList,
}: LocationPaneProps & {
  group: StockGroupSummary;
  openMovement?: (item: StockMovementItem) => void;
  actions: Pick<LocationRecordActions, "canChangeExistingRecords" | "openArchiveDialog">;
  categoriesList: StockCategory[];
}) {
  const [, navigate] = useRoute();
  const { formatAmount } = useCurrencyContext();
  return (
    <StockGroupItemsView
      key={JSON.stringify([location.id, group.groupId, stock.showMovement])}
      locationId={location.id}
      locationName={location.name}
      openMovement={openMovement}
      selectedGroup={group}
      posUser={posUser}
      stock={stock}
      filters={filters}
      formatAmount={formatAmount}
      setArchiveDialogOpen={(open) => open && actions.openArchiveDialog()}
      canChangeExistingRecords={actions.canChangeExistingRecords}
      categoriesList={categoriesList}
      navigate={navigate}
    />
  );
}

export function LocationAllItemsPane({
  location,
  stock,
  filters,
  openMovement,
  showZeroStock,
  showNegativeStock,
}: Omit<LocationPaneProps, "posUser"> & {
  openMovement?: (item: StockMovementItem) => void;
  showZeroStock: boolean;
  showNegativeStock: boolean;
}) {
  const [, navigate] = useRoute();
  const { formatAmount } = useCurrencyContext();
  return (
    <AllItemsView
      openMovement={openMovement}
      key={location.id}
      locationId={location.id}
      locationName={location.name}
      showZeroStock={showZeroStock}
      showNegativeStock={showNegativeStock}
      stock={stock}
      filters={filters}
      formatAmount={formatAmount}
      navigate={navigate}
    />
  );
}
