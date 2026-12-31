import { renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useCombinedStockRows } from "@/pages/location-inventory/useCombinedStockRows";
import type { InventoryItem } from "@/pages/location-inventory/locationInventoryTypes";

function stock(locationName: string, locationId: number, quantity: string, totalValue: string) {
  return { locationName, locationId, quantity, totalValue, stockItemId: 1, stockGroupName: "HMD" } as InventoryItem;
}

it("values only selected locations and restores every location when cleared", () => {
  const allInventoryData = [stock("A", 1, "5", "50"), stock("B", 2, "-1", "-6"), stock("C", 3, "6", "96")];
  const { result, rerender } = renderHook(
    (allStockLocationFilter: string[]) =>
      useCombinedStockRows({
        allInventoryData,
        allStockLocationFilter,
        allStockGroupFilter: "",
        allStockCategoryFilter: [],
        allStockSearchTerm: "",
      }),
    { initialProps: ["A", "B"] }
  );
  expect(result.current.filteredCombinedRows[0]).toMatchObject({ totalQty: 4, totalValue: 44, avgCost: 11 });
  expect(result.current.filteredCombinedRows[0].qtyByLocationName).toEqual({ A: 5, B: -1 });
  expect(result.current.allInventoryLocations).toHaveLength(3);
  rerender(["C"]);
  expect(result.current.filteredCombinedRows[0]).toMatchObject({ totalQty: 6, totalValue: 96 });
  rerender(["Empty"]);
  expect(result.current.filteredCombinedRows).toHaveLength(0);
  rerender([]);
  expect(result.current.filteredCombinedRows[0]).toMatchObject({ totalQty: 10, totalValue: 140 });
});
