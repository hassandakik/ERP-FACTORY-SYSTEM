import { describe, expect, it } from "vitest";
import {
  applyLocationItemHeaders,
  locationItemContract,
  buildLocationItemsExport,
} from "../../client/src/pages/location-inventory/locationItemHeaders";
import { filterLocationInventoryItems } from "../../client/src/pages/location-inventory/locationInventoryQuantityFilter";
import type { InventoryItem } from "../../client/src/pages/location-inventory/locationInventoryTypes";
import { defined } from "@shared/defined";

function row(id: number, locationId: number, quantity: string, categoryName: string | null = "Winter"): InventoryItem {
  return {
    inventoryId: id * 10,
    locationId,
    stockItemId: id,
    stockItemCode: String(id).padStart(6, "0"),
    stockItemName: "Drapes 40kg " + id,
    stockGroupId: 18,
    stockGroupName: "Drapes",
    stockGroupCode: "D",
    stockItemUom: "BL",
    stockItemActive: true,
    quantity,
    categoryName,
    averageRate: "123.12",
    totalValue: "246.24",
  };
}

describe("selected location item headers", () => {
  it("filters the complete selected location, not a page or stale location", () => {
    const rows = Array.from({ length: 514 }, (_, i) => row(i + 1, 8, "1"));
    rows.push(row(701, 9, "1"));
    const state = defined(
      locationItemContract.parse('{"filters":{},"conditions":{"item":{"operator":"contains","value":"40KG"}}}'),
      "state"
    );
    expect(applyLocationItemHeaders(rows, 8, state).map((item) => item.stockItemId)).toEqual(
      Array.from({ length: 514 }, (_, i) => i + 1)
    );
  });

  it("intersects zero/negative policy, blank category and signed quantity bounds", () => {
    const rows = [
      row(1, 8, "0", null),
      row(2, 8, "-3.25", null),
      row(3, 8, "-1.5", null),
      row(4, 9, "-2", null),
      row(5, 8, "3"),
    ];
    const state = defined(
      locationItemContract.parse(
        '{"filters":{"category":{"mode":"include","values":[null]}},"conditions":{"quantity":{"operator":"between","value":"-4","end":"-1"}},"sort":{"field":"quantity","direction":"desc"}}'
      ),
      "state"
    );
    const result = applyLocationItemHeaders(filterLocationInventoryItems(rows, [], false, true), 8, state);
    expect(result.map((item) => item.stockItemId)).toEqual([3, 2]);
    const sheet = buildLocationItemsExport(result);
    expect(sheet.footer).toEqual(["TOTAL", null, null, -4.75]);
    expect(sheet.columns.map((column) => column.header)).toEqual(["Stock Code", "Item", "Category", "Quantity"]);
    expect(sheet.columns.map((column) => column.value(sheet.rows[0]))).toEqual(["000003", "Drapes 40kg 3", null, -1.5]);
    expect(JSON.stringify(sheet.rows)).not.toMatch(/123\.12|246\.24|averageRate|totalValue/);
    expect(rows[0].quantity).toBe("0");
    expect(
      locationItemContract.parse('{"filters":{},"conditions":{"averageRate":{"operator":"equals","value":"5"}}}')
    ).toBeNull();
  });
});
