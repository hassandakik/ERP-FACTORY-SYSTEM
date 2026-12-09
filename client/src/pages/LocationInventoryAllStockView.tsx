// Extracted from ./LocationInventory.tsx
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CombinedStockView } from "./location-inventory/CombinedStockView";
import type { InventoryLocation as Location } from "./location-inventory/locationInventoryTypes";
import type { AuthMe } from "@shared/apiTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useCombinedStockRows } from "./location-inventory/useCombinedStockRows";
import type { useLocationInventoryQueries } from "./location-inventory/useLocationInventoryQueries";
import type { StockMovementItem } from "@/pages/location-inventory/locationInventoryTypes";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { RefObject } from "react";

export function LocationInventoryAllStockView({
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
}: {
  setShowAllStock: Dispatch<SetStateAction<boolean>>;
  allInventoryLoading: boolean;
  filteredCombinedRows: ReturnType<typeof useCombinedStockRows>["filteredCombinedRows"];
  allInventoryData: ReturnType<typeof useLocationInventoryQueries>["allInventoryData"];
  allInventoryLocations: { id: number; name: string }[];
  locations: Location[];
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
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
  posUser: AuthMe | undefined;
  allStockTableRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="py-3 sm:p-6">
      <div className="flex items-center gap-2 mb-4">
        <Button variant="ghost" size="sm" className="gap-1" onClick={() => setShowAllStock(false)}>
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> Back
        </Button>
      </div>
      <CombinedStockView
        allInventoryLoading={allInventoryLoading}
        filteredCombinedRows={filteredCombinedRows}
        allInventoryData={allInventoryData}
        allInventoryLocations={allInventoryLocations}
        allLocations={locations}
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
        openMovement={(l, n, sId, sName) => {
          setStockMovementItem({ stockItemId: sId, stockItemName: sName, locationId: l, locationName: n });
          setStockMovementOpen(true);
        }}
        formatAmount={formatAmount}
        posUser={posUser}
        allStockTableRef={allStockTableRef}
      />
    </div>
  );
}
