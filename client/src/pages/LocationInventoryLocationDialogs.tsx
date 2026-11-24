// Extracted from ./LocationInventory.tsx
import { LocationDialogs } from "./location-inventory/LocationDialogs";
import type { InventoryLocation as Location } from "./location-inventory/locationInventoryTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useLocationInventoryMutations } from "./location-inventory/useLocationInventoryMutations";
import type { StockGroupSummary } from "@/pages/location-inventory/locationInventoryTypes";
import type { StockMovementItem } from "@/pages/location-inventory/locationInventoryTypes";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import type { StockMovementMonth } from "@/pages/location-inventory/locationInventoryTypes";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { useLocation as useRoute } from "wouter";

export function LocationInventoryLocationDialogs({
  renameDialogOpen,
  setRenameDialogOpen,
  renamingLocation,
  renameInput,
  setRenameInput,
  renameDeductionInput,
  setRenameDeductionInput,
  renameLocationMutation,
  deleteDialogOpen,
  setDeleteDialogOpen,
  isDeleting,
  handleDeleteLocation,
  selectedLocationLocal,
  archiveDialogOpen,
  setArchiveDialogOpen,
  isArchiving,
  handleArchiveStockGroup,
  selectedGroup,
  waGroupDialogOpen,
  setWaGroupDialogOpen,
  waChats,
  waChatsLoading,
  waGroupSearch,
  setWaGroupSearch,
  waGroupSelectedId,
  setWaGroupSelectedId,
  waGroupMutation,
  waTestMutation,
  waGroupLocation,
  stockMovementOpen,
  setStockMovementOpen,
  stockMovementItem,
  setStockMovementItem,
  stockMovementPeriod,
  setStockMovementPeriod,
  drillMonth,
  setDrillMonth,
  formatAmount,
  navigate,
}: {
  renameDialogOpen: boolean;
  setRenameDialogOpen: Dispatch<SetStateAction<boolean>>;
  renamingLocation: Location | null;
  renameInput: string;
  setRenameInput: Dispatch<SetStateAction<string>>;
  renameDeductionInput: string;
  setRenameDeductionInput: Dispatch<SetStateAction<string>>;
  renameLocationMutation: ReturnType<typeof useLocationInventoryMutations>["renameLocationMutation"];
  deleteDialogOpen: boolean;
  setDeleteDialogOpen: Dispatch<SetStateAction<boolean>>;
  isDeleting: boolean;
  handleDeleteLocation: () => Promise<void>;
  selectedLocationLocal: Location | null;
  archiveDialogOpen: boolean;
  setArchiveDialogOpen: Dispatch<SetStateAction<boolean>>;
  isArchiving: boolean;
  handleArchiveStockGroup: () => Promise<void>;
  selectedGroup: StockGroupSummary | null;
  waGroupDialogOpen: boolean;
  setWaGroupDialogOpen: Dispatch<SetStateAction<boolean>>;
  waChats: { id: string; name: string; type: string }[];
  waChatsLoading: boolean;
  waGroupSearch: string;
  setWaGroupSearch: Dispatch<SetStateAction<string>>;
  waGroupSelectedId: string;
  setWaGroupSelectedId: Dispatch<SetStateAction<string>>;
  waGroupMutation: ReturnType<typeof useLocationInventoryMutations>["waGroupMutation"];
  waTestMutation: ReturnType<typeof useLocationInventoryMutations>["waTestMutation"];
  waGroupLocation: Location | null;
  stockMovementOpen: boolean;
  setStockMovementOpen: Dispatch<SetStateAction<boolean>>;
  stockMovementItem: StockMovementItem | null;
  setStockMovementItem: Dispatch<SetStateAction<StockMovementItem | null>>;
  stockMovementPeriod: PeriodFilterValue;
  setStockMovementPeriod: Dispatch<SetStateAction<PeriodFilterValue>>;
  drillMonth: StockMovementMonth | null;
  setDrillMonth: Dispatch<SetStateAction<StockMovementMonth | null>>;
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
  navigate: ReturnType<typeof useRoute>[1];
}) {
  return (
    <LocationDialogs
      renameDialogOpen={renameDialogOpen}
      setRenameDialogOpen={setRenameDialogOpen}
      renamingLocation={renamingLocation}
      renameInput={renameInput}
      setRenameInput={setRenameInput}
      renameDeductionInput={renameDeductionInput}
      setRenameDeductionInput={setRenameDeductionInput}
      renameLocationMutation={renameLocationMutation}
      deleteDialogOpen={deleteDialogOpen}
      setDeleteDialogOpen={setDeleteDialogOpen}
      isDeleting={isDeleting}
      handleDeleteLocation={handleDeleteLocation}
      selectedLocationLocal={selectedLocationLocal}
      archiveDialogOpen={archiveDialogOpen}
      setArchiveDialogOpen={setArchiveDialogOpen}
      isArchiving={isArchiving}
      handleArchiveStockGroup={handleArchiveStockGroup}
      selectedGroup={selectedGroup}
      waGroupDialogOpen={waGroupDialogOpen}
      setWaGroupDialogOpen={setWaGroupDialogOpen}
      waChats={waChats}
      waChatsLoading={waChatsLoading}
      waGroupSearch={waGroupSearch}
      setWaGroupSearch={setWaGroupSearch}
      waGroupSelectedId={waGroupSelectedId}
      setWaGroupSelectedId={setWaGroupSelectedId}
      waGroupMutation={waGroupMutation}
      waTestMutation={waTestMutation}
      waGroupLocation={waGroupLocation}
      stockMovementOpen={stockMovementOpen}
      setStockMovementOpen={setStockMovementOpen}
      stockMovementItem={stockMovementItem}
      setStockMovementItem={setStockMovementItem}
      stockMovementPeriod={stockMovementPeriod}
      setStockMovementPeriod={setStockMovementPeriod}
      drillMonth={drillMonth}
      setDrillMonth={setDrillMonth}
      formatAmount={formatAmount}
      navigate={navigate}
    />
  );
}
