import { describe, expect, it } from "vitest";
import { buildCombinedStockExport } from "./combinedStockExport";
import type { CombinedStockRow } from "./locationInventoryTypes";

const row: CombinedStockRow = {
  stockItemId: 1,
  stockItemName: "Sweatshirt",
  stockItemCode: "001",
  stockGroupId: 1,
  stockGroupName: "HMD",
  categoryId: 1,
  categoryName: "Winter",
  qtyByLocationName: { Main: 8, Depot: -2 },
  totalQty: 6,
  weightedCostSum: 60,
  totalValue: 60,
  avgCost: 10,
};
const currency = { selectedCurrency: "USD", baseCurrency: "USD", displayCurrency: "ZMW", exchangeRate: 25 };

describe("combined stock Excel export", () => {
  it("exports only supplied filtered rows and visible location columns with matching totals", () => {
    const { columns, footer, currencyCode } = buildCombinedStockExport(
      [row],
      [{ id: 2, name: "Depot" }],
      true,
      false,
      currency
    );
    expect(columns.map((column) => column.header)).toEqual([
      "Item Name",
      "Stock Group",
      "Category",
      "Depot",
      "Total",
      "Avg Cost",
      "Total Value",
    ]);
    expect(columns.map((column) => column.value(row))).toEqual(["Sweatshirt", "HMD", "Winter", -2, 6, 10, 60]);
    expect(footer).toEqual(["Total (1 items)", null, null, -2, 6, null, 60]);
    expect(currencyCode).toBe("USD");
  });

  it("preserves numeric display currency and does not invent missing rates", () => {
    const locations = [{ id: 1, name: "Main" }];
    const converted = buildCombinedStockExport([row], locations, false, false, {
      ...currency,
      selectedCurrency: "ZMW",
    });
    expect(converted.currencyCode).toBe("ZMW");
    expect(converted.columns.at(-1)?.value(row)).toBe(1500);
    expect(converted.footer.at(-1)).toBe(1500);
    const fallback = buildCombinedStockExport([row], locations, false, false, {
      ...currency,
      selectedCurrency: "ZMW",
      exchangeRate: null,
    });
    expect(fallback.currencyCode).toBe("USD");
    expect(fallback.columns.at(-1)?.value(row)).toBe(60);
  });

  it("omits financial columns and totals for POS users and category when hidden", () => {
    const { columns, footer } = buildCombinedStockExport([row], [{ id: 1, name: "Main" }], false, true, currency);
    expect(columns.map((column) => column.header)).toEqual(["Item Name", "Stock Group", "Main", "Total"]);
    expect(columns.map((column) => column.value(row))).toEqual(["Sweatshirt", "HMD", 8, 6]);
    expect(footer).toEqual(["Total (1 items)", null, 8, 6]);
  });
});
