import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { useState } from "react";
import { LocationInventoryMovementFilter } from "@/pages/location-inventory/LocationInventoryMovementFilter";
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

function params(
  inventoryData: InventoryItem[],
  selectedGroup: StockGroupSummary
): Parameters<typeof useStockGroupSummaries>[0] {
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

  it("uses matched opening and closing snapshots after date changes while the group stays open", () => {
    const oldClose = row(7, 42, 9, "10");
    const original = params([oldClose], selection([oldClose]));
    const { result, rerender } = renderHook(useStockGroupSummaries, { initialProps: original });
    expect(result.current.filteredStockItems).toEqual([oldClose]);
    const firstPeriod = {
      ...original,
      fromDate: "2026-10-01",
      asOfDate: "2026-10-15",
      openingInventoryData: [row(7, 42, 9, "8")],
      closingInventoryData: [oldClose],
    };
    rerender(firstPeriod);
    expect(result.current.showMovement).toBe(true);
    expect(result.current.filteredStockItems).toEqual([oldClose]);

    const latestClose = row(7, 42, 9, "4");
    const nextPeriod = {
      ...firstPeriod,
      fromDate: "2026-10-16",
      asOfDate: "2026-11-01",
      openingInventoryData: [row(7, 42, 9, "7"), row(7, 99, 9, "200")],
      closingInventoryData: [latestClose, row(50, 99, 9, "100")],
    };
    rerender(nextPeriod);
    expect(result.current.filteredStockItems).toEqual([latestClose]);
    expect(result.current.stockGroups[0].totalQuantity).toBe(4);
    expect(result.current.openingInventoryMap.get(7)).toBe(7);
    expect(
      Number(result.current.filteredStockItems[0].quantity) - (result.current.openingInventoryMap.get(7) ?? 0)
    ).toBe(-3);

    for (const pending of [{ openingInventoryLoading: true }, { closingInventoryLoading: true }]) {
      rerender({ ...nextPeriod, ...pending });
      expect(result.current.activeInventoryLoading).toBe(true);
      expect(result.current.filteredStockItems).toEqual([]);
    }
    rerender({ ...nextPeriod, closingInventoryData: [row(7, 99)] });
    expect(result.current.filteredStockItems).toEqual([]);
    rerender(original);
    expect(result.current.showMovement).toBe(false);
    expect(result.current.filteredStockItems).toEqual([oldClose]);
  });
});

it("updates the open group's movement through the actual date controls", () => {
  const originalClosing = row(7, 42, 9, "10");
  const selectionBeforeDateChange = selection([originalClosing]);
  const location = { id: 42, code: "Test", name: "Stockroom", city: null, state: null, country: null };

  function Fixture() {
    const [fromDate, setFromDate] = useState("2026-10-01");
    const [asOfDate, setAsOfDate] = useState("2026-10-15");
    const openingQty = fromDate === "2026-10-01" ? "8" : "7";
    const closingQty = asOfDate === "2026-10-15" ? "10" : "4";
    const summary = useStockGroupSummaries({
      ...params([originalClosing], selectionBeforeDateChange),
      fromDate,
      asOfDate,
      openingInventoryData: [row(7, 42, 9, openingQty)],
      closingInventoryData: [row(7, 42, 9, closingQty)],
    });
    const closing = Number(summary.filteredStockItems[0]?.quantity);
    const opening = summary.openingInventoryMap.get(7) ?? 0;
    return (
      <>
        <LocationInventoryMovementFilter
          selectedLocationLocal={location}
          viewAllItems={false}
          fromDate={fromDate}
          setFromDate={setFromDate}
          asOfDate={asOfDate}
          setAsOfDate={setAsOfDate}
        />
        <output data-testid="movement-fixture">{JSON.stringify([opening, closing, closing - opening])}</output>
      </>
    );
  }

  render(<Fixture />);
  expect(screen.getByTestId("movement-fixture").textContent).toBe("[8,10,2]");
  fireEvent.change(screen.getByLabelText("Movement from"), { target: { value: "2026-10-16" } });
  fireEvent.change(screen.getByLabelText("Movement to"), { target: { value: "2026-11-01" } });
  expect(screen.getByTestId("movement-fixture").textContent).toBe("[7,4,-3]");
});
