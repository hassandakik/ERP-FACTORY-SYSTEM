// Extracted from ./LocationInventory.tsx
import { LocationInventorySection3 } from "./LocationInventorySection3";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { InventoryLocation } from "@/pages/location-inventory/locationInventoryTypes";
import type { useLocationInventoryPart1 } from "./useLocationInventoryPart1";
import type { StockGroupSummary } from "@/pages/location-inventory/locationInventoryTypes";
import type { StockMovementItem } from "@/pages/location-inventory/locationInventoryTypes";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import type { StockMovementMonth } from "@/pages/location-inventory/locationInventoryTypes";

export function LocationInventorySection7({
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
  renamingLocation: InventoryLocation | null;
  renameInput: string;
  setRenameInput: Dispatch<SetStateAction<string>>;
  renameDeductionInput: string;
  setRenameDeductionInput: Dispatch<SetStateAction<string>>;
  renameLocationMutation: ReturnType<typeof useLocationInventoryPart1>["renameLocationMutation"];
  deleteDialogOpen: boolean;
  setDeleteDialogOpen: Dispatch<SetStateAction<boolean>>;
  isDeleting: boolean;
  handleDeleteLocation: () => Promise<void>;
  selectedLocationLocal: InventoryLocation | null;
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
  waGroupMutation: ReturnType<typeof useLocationInventoryPart1>["waGroupMutation"];
  waTestMutation: ReturnType<typeof useLocationInventoryPart1>["waTestMutation"];
  waGroupLocation: InventoryLocation | null;
  stockMovementOpen: boolean;
  setStockMovementOpen: Dispatch<SetStateAction<boolean>>;
  stockMovementItem: StockMovementItem | null;
  setStockMovementItem: Dispatch<SetStateAction<StockMovementItem | null>>;
  stockMovementPeriod: PeriodFilterValue;
  setStockMovementPeriod: Dispatch<SetStateAction<PeriodFilterValue>>;
  drillMonth: StockMovementMonth | null;
  setDrillMonth: Dispatch<SetStateAction<StockMovementMonth | null>>;
  formatAmount: ReturnType<typeof useLocationInventoryPart1>["formatAmount"];
  navigate: ReturnType<typeof useLocationInventoryPart1>["navigate"];
}) {
  return (
    <LocationInventorySection3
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
