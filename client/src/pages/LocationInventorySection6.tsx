// Extracted from ./LocationInventory.tsx
import { LocationInventoryDialogs } from "./location-inventory/LocationInventoryDialogs";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useLocationInventoryPart1 } from "./useLocationInventoryPart1";
import type { InventoryLocation } from "@/pages/location-inventory/locationInventoryTypes";
import type { NegativeInventoryRow } from "@/pages/location-inventory/locationInventoryTypes";

export function LocationInventorySection6({
  createLocationOpen,
  setCreateLocationOpen,
  createLocationName,
  setCreateLocationName,
  createLocationMutation,
  showNegativeStock,
  setShowNegativeStock,
  selectedLocationLocal,
  negativeStockLoading,
  allNegativeStock,
  negativeSearchTerm,
  setNegativeSearchTerm,
}: {
  createLocationOpen: boolean;
  setCreateLocationOpen: Dispatch<SetStateAction<boolean>>;
  createLocationName: string;
  setCreateLocationName: Dispatch<SetStateAction<string>>;
  createLocationMutation: ReturnType<typeof useLocationInventoryPart1>["createLocationMutation"];
  showNegativeStock: boolean;
  setShowNegativeStock: Dispatch<SetStateAction<boolean>>;
  selectedLocationLocal: InventoryLocation | null;
  negativeStockLoading: boolean;
  allNegativeStock: NegativeInventoryRow[];
  negativeSearchTerm: string;
  setNegativeSearchTerm: Dispatch<SetStateAction<string>>;
}) {
  return (
    <LocationInventoryDialogs
      createLocationOpen={createLocationOpen}
      setCreateLocationOpen={setCreateLocationOpen}
      createLocationName={createLocationName}
      setCreateLocationName={setCreateLocationName}
      createLocationMutation={createLocationMutation}
      showNegativeStock={showNegativeStock}
      setShowNegativeStock={setShowNegativeStock}
      selectedLocationLocal={selectedLocationLocal}
      negativeStockLoading={negativeStockLoading}
      allNegativeStock={allNegativeStock}
      negativeSearchTerm={negativeSearchTerm}
      setNegativeSearchTerm={setNegativeSearchTerm}
    />
  );
}
