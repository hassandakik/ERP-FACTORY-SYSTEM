// Extracted from ./LocationInventory.tsx
import type { AuthMe } from "@shared/apiTypes";
import { LocationInventoryAllStockView } from "./LocationInventoryAllStockView";
import { LocationInventoryLocationList } from "./LocationInventoryLocationList";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useLocationInventoryData } from "./useLocationInventoryData";
import type { InventoryLocation } from "@/pages/location-inventory/locationInventoryTypes";
import type { StockMovementItem } from "@/pages/location-inventory/locationInventoryTypes";
import type { RefObject } from "react";
import type { StockGroupSummary } from "@/pages/location-inventory/locationInventoryTypes";
import type { InventoryItem } from "@/pages/location-inventory/locationInventoryTypes";

export function LocationInventoryContent({
  stockQueryEnabled,
  showAllStock,
  setShowAllStock,
  allInventoryLoading,
  filteredCombinedRows,
  allInventoryData,
  allInventoryLocations,
  locations,
  allInventoryGroups,
  categoriesList,
  allStockSearchTerm,
  setAllStockSearchTerm,
  allStockGroupFilter,
  setAllStockGroupFilter,
  allStockLocationFilter,
  setAllStockLocationFilter,
  allStockCategoryFilter,
  setAllStockCategoryFilter,
  allStockSelectedRowIndex,
  setStockMovementItem,
  setStockMovementOpen,
  formatAmount,
  posUser,
  allStockTableRef,
  selectedLocationLocal,
  selectedGroup,
  viewAllItems,
  goBackToLocations,
  setSelectedGroup,
  setViewAllItems,
  setItemSearchTerm,
  showNegativeStock,
  setShowNegativeStock,
  canCreate,
  setCreateLocationOpen,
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
  handleExportInventory,
  handlePrintWithOption,
  handlePrintGroup,
  showZeroStock,
  setShowZeroStock,
  setDeleteDialogOpen,
  groupSearchTerm,
  groupCategoryFilter,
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
  showAllStock: boolean;
  setShowAllStock: Dispatch<SetStateAction<boolean>>;
  allInventoryLoading: boolean;
  filteredCombinedRows: ReturnType<typeof useLocationInventoryData>["filteredCombinedRows"];
  allInventoryData: ReturnType<typeof useLocationInventoryData>["allInventoryData"];
  allInventoryLocations: { id: number; name: string }[];
  locations: InventoryLocation[];
  allInventoryGroups: { id: number | null; name: string }[];
  categoriesList: { id: number; name: string; active: boolean }[];
  allStockSearchTerm: string;
  setAllStockSearchTerm: Dispatch<SetStateAction<string>>;
  allStockGroupFilter: string;
  setAllStockGroupFilter: Dispatch<SetStateAction<string>>;
  allStockLocationFilter: string;
  setAllStockLocationFilter: Dispatch<SetStateAction<string>>;
  allStockCategoryFilter: string[];
  setAllStockCategoryFilter: Dispatch<SetStateAction<string[]>>;
  allStockSelectedRowIndex: number;
  setStockMovementItem: Dispatch<SetStateAction<StockMovementItem | null>>;
  setStockMovementOpen: Dispatch<SetStateAction<boolean>>;
  formatAmount: ReturnType<typeof useLocationInventoryData>["formatAmount"];
  posUser: AuthMe | undefined;
  allStockTableRef: RefObject<HTMLDivElement | null>;
  selectedLocationLocal: InventoryLocation | null;
  selectedGroup: StockGroupSummary | null;
  viewAllItems: boolean;
  goBackToLocations: () => void;
  setSelectedGroup: Dispatch<SetStateAction<StockGroupSummary | null>>;
  setViewAllItems: Dispatch<SetStateAction<boolean>>;
  setItemSearchTerm: Dispatch<SetStateAction<string>>;
  showNegativeStock: boolean;
  setShowNegativeStock: Dispatch<SetStateAction<boolean>>;
  canCreate: (method: string, path: string) => boolean;
  setCreateLocationOpen: Dispatch<SetStateAction<boolean>>;
  locationsLoading: boolean;
  setSelectedLocationLocal: Dispatch<SetStateAction<InventoryLocation | null>>;
  setGroupSearchTerm: Dispatch<SetStateAction<string>>;
  setGroupCategoryFilter: Dispatch<SetStateAction<string>>;
  locationSearchTerm: string;
  setLocationSearchTerm: Dispatch<SetStateAction<string>>;
  canManageWhatsapp: boolean;
  canChangeExistingRecords: boolean;
  openRenameDialog: (loc: InventoryLocation, e?: { stopPropagation: () => void }) => void;
  openWaGroupDialog: (loc: InventoryLocation, e?: { stopPropagation: () => void }) => void;
  canViewInventoryCost: boolean;
  activeInventoryLoading: boolean;
  stockGroups: StockGroupSummary[];
  totalItems: number;
  totalQty: number;
  totalValue: number;
  handleExportInventory: () => Promise<void>;
  handlePrintWithOption: (withCost: boolean) => Promise<void>;
  handlePrintGroup: (group: { groupId: number | null; groupName: string }, withCost: boolean) => Promise<void>;
  showZeroStock: boolean;
  setShowZeroStock: Dispatch<SetStateAction<boolean>>;
  setDeleteDialogOpen: Dispatch<SetStateAction<boolean>>;
  groupSearchTerm: string;
  groupCategoryFilter: string;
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
  navigate: ReturnType<typeof useLocationInventoryData>["navigate"];
  inventory: InventoryItem[];
  allItemsFiltered: InventoryItem[];
}) {
  return (
    <div className="flex-1 overflow-auto">
      {showAllStock ? (
        <LocationInventoryAllStockView
          setShowAllStock={setShowAllStock}
          allInventoryLoading={allInventoryLoading}
          filteredCombinedRows={filteredCombinedRows}
          allInventoryData={allInventoryData}
          allInventoryLocations={allInventoryLocations}
          locations={locations}
          allInventoryGroups={allInventoryGroups}
          categoriesList={categoriesList}
          allStockSearchTerm={allStockSearchTerm}
          setAllStockSearchTerm={setAllStockSearchTerm}
          allStockGroupFilter={allStockGroupFilter}
          setAllStockGroupFilter={setAllStockGroupFilter}
          allStockLocationFilter={allStockLocationFilter}
          setAllStockLocationFilter={setAllStockLocationFilter}
          allStockCategoryFilter={allStockCategoryFilter}
          setAllStockCategoryFilter={setAllStockCategoryFilter}
          allStockSelectedRowIndex={allStockSelectedRowIndex}
          setStockMovementItem={setStockMovementItem}
          setStockMovementOpen={setStockMovementOpen}
          formatAmount={formatAmount}
          posUser={posUser}
          allStockTableRef={allStockTableRef}
        />
      ) : (
        <LocationInventoryLocationList
          stockQueryEnabled={stockQueryEnabled}
          posUser={posUser}
          selectedLocationLocal={selectedLocationLocal}
          selectedGroup={selectedGroup}
          viewAllItems={viewAllItems}
          goBackToLocations={goBackToLocations}
          setSelectedGroup={setSelectedGroup}
          setViewAllItems={setViewAllItems}
          setItemSearchTerm={setItemSearchTerm}
          showNegativeStock={showNegativeStock}
          setShowNegativeStock={setShowNegativeStock}
          setShowAllStock={setShowAllStock}
          canCreate={canCreate}
          setCreateLocationOpen={setCreateLocationOpen}
          locations={locations}
          locationsLoading={locationsLoading}
          setSelectedLocationLocal={setSelectedLocationLocal}
          setGroupSearchTerm={setGroupSearchTerm}
          setGroupCategoryFilter={setGroupCategoryFilter}
          locationSearchTerm={locationSearchTerm}
          setLocationSearchTerm={setLocationSearchTerm}
          canManageWhatsapp={canManageWhatsapp}
          canChangeExistingRecords={canChangeExistingRecords}
          openRenameDialog={openRenameDialog}
          openWaGroupDialog={openWaGroupDialog}
          canViewInventoryCost={canViewInventoryCost}
          activeInventoryLoading={activeInventoryLoading}
          stockGroups={stockGroups}
          totalItems={totalItems}
          totalQty={totalQty}
          totalValue={totalValue}
          formatAmount={formatAmount}
          handleExportInventory={handleExportInventory}
          handlePrintWithOption={handlePrintWithOption}
          handlePrintGroup={handlePrintGroup}
          showZeroStock={showZeroStock}
          setShowZeroStock={setShowZeroStock}
          setDeleteDialogOpen={setDeleteDialogOpen}
          groupSearchTerm={groupSearchTerm}
          groupCategoryFilter={groupCategoryFilter}
          categoriesList={categoriesList}
          filteredStockGroups={filteredStockGroups}
          setItemCategoryFilter={setItemCategoryFilter}
          setArchiveDialogOpen={setArchiveDialogOpen}
          itemSearchTerm={itemSearchTerm}
          itemCategoryFilter={itemCategoryFilter}
          filteredStockItems={filteredStockItems}
          showMovement={showMovement}
          openingInventoryMap={openingInventoryMap}
          selectedRowIndex={selectedRowIndex}
          setSelectedRowIndex={setSelectedRowIndex}
          navigate={navigate}
          inventory={inventory}
          allItemsFiltered={allItemsFiltered}
        />
      )}
    </div>
  );
}
