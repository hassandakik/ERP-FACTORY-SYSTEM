// Extracted from ./LocationInventory.tsx
import { AlertCircle, Globe, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LocationGrid } from "./location-inventory/LocationGrid";
import { StockGroupsView } from "./location-inventory/StockGroupsView";
import { StockGroupItemsView } from "./location-inventory/StockGroupItemsView";
import { AllItemsView } from "./location-inventory/AllItemsView";
import { LocationInventoryBreadcrumb } from "./location-inventory/LocationInventoryBreadcrumb";
import type { InventoryLocation as Location } from "./location-inventory/locationInventoryTypes";
import type { AuthMe } from "@shared/apiTypes";
import type { StockGroupSummary } from "@/pages/location-inventory/locationInventoryTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { InventoryItem } from "@/pages/location-inventory/locationInventoryTypes";
import type { useLocation as useRoute } from "wouter";
import { API } from "@/lib/api/endpoints";

export function LocationInventoryLocationList({
  stockQueryEnabled,
  posUser,
  selectedLocationLocal,
  selectedGroup,
  viewAllItems,
  goBackToLocations,
  setSelectedGroup,
  setViewAllItems,
  setItemSearchTerm,
  showNegativeStock,
  setShowNegativeStock,
  setShowAllStock,
  canCreate,
  setCreateLocationOpen,
  locations,
  locationsLoading,
  setSelectedLocationLocal,
  setGroupSearchTerm,
  setGroupCategoryFilter,
  locationSearchTerm,
  setLocationSearchTerm,
  canManageWhatsapp,
  canChangeExistingRecords,
  openRenameDialog,
  openWaGroupDialog,
  canViewInventoryCost,
  activeInventoryLoading,
  stockGroups,
  totalItems,
  totalQty,
  totalValue,
  formatAmount,
  handleExportInventory,
  handlePrintWithOption,
  handlePrintGroup,
  showZeroStock,
  setShowZeroStock,
  setDeleteDialogOpen,
  groupSearchTerm,
  groupCategoryFilter,
  categoriesList,
  filteredStockGroups,
  setItemCategoryFilter,
  setArchiveDialogOpen,
  itemSearchTerm,
  itemCategoryFilter,
  filteredStockItems,
  showMovement,
  openingInventoryMap,
  selectedRowIndex,
  setSelectedRowIndex,
  navigate,
  inventory,
  allItemsFiltered,
}: {
  stockQueryEnabled: boolean;
  posUser: AuthMe | undefined;
  selectedLocationLocal: Location | null;
  selectedGroup: StockGroupSummary | null;
  viewAllItems: boolean;
  goBackToLocations: () => void;
  setSelectedGroup: Dispatch<SetStateAction<StockGroupSummary | null>>;
  setViewAllItems: Dispatch<SetStateAction<boolean>>;
  setItemSearchTerm: Dispatch<SetStateAction<string>>;
  showNegativeStock: boolean;
  setShowNegativeStock: Dispatch<SetStateAction<boolean>>;
  setShowAllStock: Dispatch<SetStateAction<boolean>>;
  canCreate: (method: string, path: string) => boolean;
  setCreateLocationOpen: Dispatch<SetStateAction<boolean>>;
  locations: Location[];
  locationsLoading: boolean;
  setSelectedLocationLocal: Dispatch<SetStateAction<Location | null>>;
  setGroupSearchTerm: Dispatch<SetStateAction<string>>;
  setGroupCategoryFilter: Dispatch<SetStateAction<string>>;
  locationSearchTerm: string;
  setLocationSearchTerm: Dispatch<SetStateAction<string>>;
  canManageWhatsapp: boolean;
  canChangeExistingRecords: boolean;
  openRenameDialog: (loc: Location, e?: { stopPropagation: () => void }) => void;
  openWaGroupDialog: (loc: Location, e?: { stopPropagation: () => void }) => void;
  canViewInventoryCost: boolean;
  activeInventoryLoading: boolean;
  stockGroups: StockGroupSummary[];
  totalItems: number;
  totalQty: number;
  totalValue: number;
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
  handleExportInventory: () => Promise<void>;
  handlePrintWithOption: (withCost: boolean) => Promise<void>;
  handlePrintGroup: (group: { groupId: number | null; groupName: string }, withCost: boolean) => Promise<void>;
  showZeroStock: boolean;
  setShowZeroStock: Dispatch<SetStateAction<boolean>>;
  setDeleteDialogOpen: Dispatch<SetStateAction<boolean>>;
  groupSearchTerm: string;
  groupCategoryFilter: string;
  categoriesList: { id: number; name: string; active: boolean }[];
  filteredStockGroups: StockGroupSummary[];
  setItemCategoryFilter: Dispatch<SetStateAction<string[]>>;
  setArchiveDialogOpen: Dispatch<SetStateAction<boolean>>;
  itemSearchTerm: string;
  itemCategoryFilter: string[];
  filteredStockItems: InventoryItem[];
  showMovement: boolean;
  openingInventoryMap: Map<number, number>;
  selectedRowIndex: number;
  setSelectedRowIndex: Dispatch<SetStateAction<number>>;
  navigate: ReturnType<typeof useRoute>[1];
  inventory: InventoryItem[];
  allItemsFiltered: InventoryItem[];
}) {
  const activeGroup = selectedGroup ? stockGroups.find((group) => group.groupId === selectedGroup.groupId) : undefined;
  return (
    <div className="space-y-4 py-3 sm:px-6 sm:py-4">
      {/* ── Breadcrumb ──────────────────────────────────────────────── */}
      <LocationInventoryBreadcrumb
        compactPhoneRoot={!posUser}
        selectedLocationLocal={selectedLocationLocal}
        selectedGroup={selectedGroup}
        viewAllItems={viewAllItems}
        goBackToLocations={goBackToLocations}
        onBackToLocation={() => {
          setSelectedGroup(null);
          setViewAllItems(false);
          setItemSearchTerm("");
        }}
      />

      {/* ── NO LOCATION SELECTED: grid header + cards ───────────────── */}
      {!selectedLocationLocal && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 border-l-4 border-violet-500 pl-3">
              <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Locations</h2>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">Your inventory locations</p>
            </div>
            {!posUser && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant={showNegativeStock ? "destructive" : "outline"}
                  size="sm"
                  className="h-9 gap-2 rounded-xl border-violet-200 bg-white/85 shadow-sm dark:border-violet-300/25 dark:bg-violet-400/5"
                  onClick={() => setShowNegativeStock(!showNegativeStock)}
                  data-testid="button-negative-stock"
                >
                  <AlertCircle className="h-4 w-4" /> Negative Stock
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 gap-2 rounded-xl border-violet-200 bg-white/85 shadow-sm dark:border-violet-300/25 dark:bg-violet-400/5"
                  onClick={() => setShowAllStock(true)}
                  data-testid="button-view-all-stock"
                >
                  <Globe className="h-4 w-4" /> View All Stock
                </Button>
                {canCreate("POST", API.locations.list.path) && (
                  <Button
                    size="sm"
                    className="h-9 gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 font-semibold text-white shadow-[0_5px_18px_-8px_rgba(147,51,234,.85)] hover:from-violet-700 hover:to-fuchsia-700"
                    onClick={() => setCreateLocationOpen(true)}
                    data-testid="button-create-location"
                  >
                    <Plus className="h-4 w-4" /> Add Location
                  </Button>
                )}
              </div>
            )}
          </div>
          <LocationGrid
            locations={locations}
            locationsLoading={locationsLoading}
            selectedLocationLocal={selectedLocationLocal}
            setSelectedLocationLocal={(loc) => {
              setSelectedLocationLocal(loc as Location | null);
              setSelectedGroup(null);
              setViewAllItems(false);
              setGroupSearchTerm("");
              setItemSearchTerm("");
              setGroupCategoryFilter("");
            }}
            locationSearchTerm={locationSearchTerm}
            setLocationSearchTerm={setLocationSearchTerm}
            posUser={posUser}
            canManageWhatsapp={canManageWhatsapp && canChangeExistingRecords}
            openRenameDialog={canChangeExistingRecords ? openRenameDialog : undefined}
            openWaGroupDialog={canChangeExistingRecords ? openWaGroupDialog : undefined}
          />
        </>
      )}

      {/* ── LOCATION SELECTED, no group, no view-all: stock groups ──── */}
      {selectedLocationLocal && !selectedGroup && !viewAllItems && (
        <StockGroupsView
          key={JSON.stringify([selectedLocationLocal.id, showMovement])}
          showMovement={showMovement}
          selectedLocationLocal={selectedLocationLocal}
          posUser={posUser}
          canViewCost={canViewInventoryCost}
          canManageWhatsapp={canManageWhatsapp}
          canChangeExistingRecords={canChangeExistingRecords}
          openRenameDialog={openRenameDialog}
          openWaGroupDialog={openWaGroupDialog}
          activeInventoryLoading={activeInventoryLoading}
          stockGroups={stockGroups}
          totalItems={totalItems}
          totalQty={totalQty}
          totalValue={totalValue}
          formatAmount={formatAmount}
          handleExportInventory={handleExportInventory}
          handlePrintWithOption={handlePrintWithOption}
          handlePrintGroup={handlePrintGroup}
          setViewAllItems={setViewAllItems}
          setItemSearchTerm={setItemSearchTerm}
          showZeroStock={showZeroStock}
          setShowZeroStock={setShowZeroStock}
          setDeleteDialogOpen={setDeleteDialogOpen}
          groupSearchTerm={groupSearchTerm}
          setGroupSearchTerm={setGroupSearchTerm}
          groupCategoryFilter={groupCategoryFilter}
          setGroupCategoryFilter={setGroupCategoryFilter}
          categoriesList={categoriesList}
          filteredStockGroups={filteredStockGroups}
          setSelectedGroup={setSelectedGroup}
          setItemCategoryFilter={setItemCategoryFilter}
        />
      )}

      {/* ── STOCK GROUP SELECTED: items table ───────────────────────── */}
      {selectedLocationLocal &&
        selectedGroup &&
        !viewAllItems &&
        (activeInventoryLoading ? (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            Loading inventory...
          </p>
        ) : !activeGroup ? (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            No items in this stock group for this view.
          </p>
        ) : (
          <StockGroupItemsView
            key={JSON.stringify([selectedLocationLocal.id, activeGroup.groupId, showMovement])}
            locationId={selectedLocationLocal.id}
            locationName={selectedLocationLocal.name}
            stockQueryEnabled={stockQueryEnabled}
            selectedGroup={activeGroup}
            posUser={posUser}
            canViewCost={canViewInventoryCost}
            formatAmount={formatAmount}
            setArchiveDialogOpen={setArchiveDialogOpen}
            canChangeExistingRecords={canChangeExistingRecords}
            itemSearchTerm={itemSearchTerm}
            setItemSearchTerm={setItemSearchTerm}
            itemCategoryFilter={itemCategoryFilter}
            setItemCategoryFilter={setItemCategoryFilter}
            categoriesList={categoriesList}
            filteredStockItems={filteredStockItems}
            showMovement={showMovement}
            openingInventoryMap={openingInventoryMap}
            selectedRowIndex={selectedRowIndex}
            setSelectedRowIndex={setSelectedRowIndex}
            navigate={navigate}
            inventory={inventory}
          />
        ))}

      {/* ── VIEW ALL ITEMS ───────────────────────────────────────────── */}
      {selectedLocationLocal && viewAllItems && !selectedGroup && (
        <AllItemsView
          stockQueryEnabled={stockQueryEnabled}
          key={selectedLocationLocal.id}
          locationId={selectedLocationLocal.id}
          locationName={selectedLocationLocal.name}
          showZeroStock={showZeroStock}
          showNegativeStock={showNegativeStock}
          isLoading={activeInventoryLoading}
          canViewCost={canViewInventoryCost}
          formatAmount={formatAmount}
          itemSearchTerm={itemSearchTerm}
          setItemSearchTerm={setItemSearchTerm}
          allItemsFiltered={allItemsFiltered}
          showMovement={showMovement}
          openingInventoryMap={openingInventoryMap}
          selectedRowIndex={selectedRowIndex}
          setSelectedRowIndex={setSelectedRowIndex}
          navigate={navigate}
          inventory={inventory}
        />
      )}
    </div>
  );
}
