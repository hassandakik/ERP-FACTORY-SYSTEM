import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useStockGroupSummaries } from "@/pages/location-inventory/useStockGroupSummaries";
import type { InventoryItem, StockGroupSummary } from "@/pages/location-inventory/locationInventoryTypes";

function row(id: number, locationId = 42, groupId: number | null = 9, quantity = "1"): InventoryItem {
  return {
    inventoryId: id,
    stockItemId: id,
    locationId,
    stockItemCode: `A${id}`,
    stockItemName: `Item ${String(id).padStart(4, "0")}`,
    stockItemUom: "BL",
    stockGroupId: groupId,
    stockGroupName: "Test group",
    stockGroupCode: "TG",
    stockItemActive: true,
    categoryId: 1,
    categoryName: "Winter",
    quantity,
    averageRate: "20",
    totalValue: "20",
  };
}

function selection(items: InventoryItem[], groupId: number | null = 9): StockGroupSummary {
  return {
    groupId,
    groupCode: "TG",
    groupName: "Old group name",
    items,
    itemCount: items.length,
    averageRate: 1,
    totalQuantity: 1,
    totalValue: 1,
  };
}

function params(inventoryData: InventoryItem[], selectedGroup: StockGroupSummary) {
  return {
    openingInventoryData: [],
    inventoryData,
    closingInventoryData: [],
    openingInventoryLoading: false,
    closingInventoryLoading: false,
    inventoryLoading: false,
    fromDate: "",
    asOfDate: "",
    showZeroStock: false,
    showNegativeStock: false,
    groupSearchTerm: "",
    groupCategoryFilter: "",
    itemSearchTerm: "",
    itemCategoryFilter: [],
    selectedGroup,
    currentLocationId: 42,
  };
}

describe("current stock group drilldown", () => {
  it("re-resolves the group by ID against full current location rows on refresh", () => {
    const old = selection([row(9000)]);
    const rows = Array.from({ length: 1_204 }, (_, i) => row(i + 1));
    const { result, rerender } = renderHook(useStockGroupSummaries, {
      initialProps: params([...rows, row(9998, 90), row(9999, 42, 8)], old),
    });
    expect(result.current.filteredStockItems.map((item) => item.stockItemId)).toEqual(
      rows.map((item) => item.stockItemId)
    );
    expect(result.current.stockGroups.find((group) => group.groupId === 9)?.groupName).toBe("Test group");
    const replacement = row(1205);
    rerender(params([replacement, row(9998, 90)], old));
    expect(result.current.filteredStockItems).toEqual([replacement]);
    rerender(params([row(9998, 90), row(9999, 42, 8)], old));
    expect(result.current.filteredStockItems).toEqual([]);
  });

  it("keeps ungrouped, negative, zero and category choices scoped to the current location", () => {
    const negative = row(1, 42, null, "-2.5");
    const zero = row(2, 42, null, "0");
    const { result } = renderHook(useStockGroupSummaries, {
      initialProps: {
        ...params([negative, zero, row(3, 90, null, "-9")], selection([row(99)], null)),
        showZeroStock: true,
        showNegativeStock: true,
        itemCategoryFilter: ["1"],
      },
    });
    expect(result.current.filteredStockItems).toEqual([negative]);
    expect(result.current.stockGroups[0].totalQuantity).toBe(-2.5);
  });

  it("does not apply current location rules to the existing historical view", () => {
    const historical = row(7, 42, 9, "6");
    const { result } = renderHook(useStockGroupSummaries, {
      initialProps: {
        ...params([row(8)], selection([historical])),
        fromDate: "2026-10-01",
        asOfDate: "2026-11-01",
        openingInventoryData: [row(7, 42, 9, "3")],
        closingInventoryData: [historical],
      },
    });
    expect(result.current.showMovement).toBe(true);
    expect(result.current.filteredStockItems).toEqual([historical]);
    expect(result.current.openingInventoryMap.get(7)).toBe(3);
  });
});
