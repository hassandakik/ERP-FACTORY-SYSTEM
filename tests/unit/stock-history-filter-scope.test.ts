import { describe, expect, it } from "vitest";
import { permittedStockHistoryFilterColumns } from "../../client/src/pages/stock-transfer-order/stockHistoryFilterScope";

describe("stock movement filters respect quantity-only server responses", () => {
  const columns = ["month", "openingQty", "openingRate", "openingValue", "closingQty", "closingValue"].map((id) => ({
    id,
  }));
  const costs = ["openingRate", "openingValue", "closingValue"];

  it("removes redacted monetary facets, not quantity or date facets", () => {
    expect(permittedStockHistoryFilterColumns(columns, false, costs).map((c) => c.id)).toEqual([
      "month",
      "openingQty",
      "closingQty",
    ]);
    expect(columns).toHaveLength(6);
  });

  it("preserves permitted and legacy authorized column definitions", () => {
    expect(permittedStockHistoryFilterColumns(columns, true, costs)).toBe(columns);
    expect(permittedStockHistoryFilterColumns(columns, undefined, costs)).toBe(columns);
  });

  it("removes both monetary facets for detail rows", () => {
    const detail = ["type", "date", "reference", "qty", "rate", "value"].map((id) => ({ id }));
    expect(permittedStockHistoryFilterColumns(detail, false, ["rate", "value"]).map((c) => c.id)).toEqual([
      "type",
      "date",
      "reference",
      "qty",
    ]);
  });
});
