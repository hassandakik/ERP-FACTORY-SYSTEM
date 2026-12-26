import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { remainingStockWarning } from "../server/services/inventory/remainingStockWarning";

const item = { name: "Rice", uom: "BAG" };

describe("remainingStockWarning", () => {
  it("says nothing while stock is left", () => {
    expect(remainingStockWarning(item, new Decimal("5"), new Decimal("4.99"))).toBeNull();
  });

  it("warns when the sale empties the location", () => {
    expect(remainingStockWarning(item, new Decimal("5"), new Decimal("5"))).toEqual({
      row: "Stock will reach zero",
      summary: "Rice: Stock will reach zero (Current: 5.00, Selling: 5.00 BAG)",
    });
  });

  it("warns with the shortfall when the sale exceeds the stock", () => {
    expect(remainingStockWarning(item, new Decimal("5"), new Decimal("7.5"))).toEqual({
      row: "Stock will go negative (-2.50 BAG)",
      summary: "Rice: Stock will go negative (Current: 5.00, Selling: 7.50, Remaining: -2.50 BAG)",
    });
  });
});
