import { describe, expect, it } from "vitest";
import type { InventoryItem } from "./locationInventoryTypes";
import {
  filterLocationInventoryItems,
  quantityFilterOptions,
  type QuantityFilter,
} from "./locationInventoryQuantityFilter";

const quantities = ["-5", "-0.5", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "9.5", "10", "10.5", "100"];
const items: InventoryItem[] = quantities.map((quantity, index) => ({
  inventoryId: index + 1,
  locationId: 1,
  stockItemId: index + 1,
  quantity,
  averageRate: "2",
  totalValue: String(Number(quantity) * 2),
  stockItemCode: String(index),
  stockItemName: `Item ${index}`,
  stockItemUom: "BL",
  stockGroupId: null,
  stockGroupName: null,
  stockGroupCode: null,
  stockItemActive: true,
}));

function matching(selected: QuantityFilter[], showZeroStock = false, showNegativeStock = false) {
  return filterLocationInventoryItems(items, selected, showZeroStock, showNegativeStock).map((item) => item.quantity);
}

describe("location inventory quantity filter", () => {
  it("offers each exact quantity from zero through nine, 10+ and negative", () => {
    expect(quantityFilterOptions).toEqual(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10+", "negative"]);
    for (const option of quantityFilterOptions.slice(0, 10)) {
      expect(matching([option])).toEqual([option]);
    }
  });

  it("includes 10 and all greater quantities, but not 9.5", () => {
    expect(matching(["10+"])).toEqual(["10", "10.5", "100"]);
  });

  it("matches all negative quantities without including zero", () => {
    expect(matching(["negative"])).toEqual(["-5", "-0.5"]);
  });

  it("combines selections with OR and overrides the older zero and negative toggles", () => {
    expect(matching(["0", "2", "10+", "negative"], false, true)).toEqual(["-5", "-0.5", "0", "2", "10", "10.5", "100"]);
    expect(matching(["0"])).toEqual(["0"]);
  });

  it("restores the previous visibility rules on clear", () => {
    expect(matching([])).toEqual(quantities.filter((quantity) => quantity !== "0"));
    expect(matching([], true)).toEqual(quantities);
    expect(matching([], true, true)).toEqual(["-5", "-0.5"]);
  });

  it("does not change the quantity or order of the matching rows", () => {
    const result = filterLocationInventoryItems(items, ["10+", "2"], false, false);
    expect(result).toEqual([items[4], items[13], items[14], items[15]]);
    expect(result[0]).toBe(items[4]);
  });
});
