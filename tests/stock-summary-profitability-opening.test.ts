import { describe, expect, it } from "vitest";
import type { HistoricalLocationInventoryRow } from "../server/services/helpers/inventoryHistoryHelpers";
import {
  groupOpeningRows,
  openingCutoff,
  projectOpeningRow,
  summarizeOpeningRows,
} from "../server/services/reports/stock-summary-profitability/openingBalanceMath";

function row(overrides: Partial<HistoricalLocationInventoryRow> = {}): HistoricalLocationInventoryRow {
  return {
    stockItemId: 1,
    quantity: "10",
    totalValue: "100.01",
    averageRate: "999",
    stockItemCode: "AJ1",
    stockItemName: "AJ item",
    stockItemUom: "BL",
    stockGroupId: 2,
    stockGroupName: "AJ",
    stockGroupCode: "AJ",
    categoryId: null,
    categoryName: null,
    stockItemActive: true,
    ...overrides,
  };
}

describe("stock summary opening balance", () => {
  it("uses the end of the day preceding the selected start", () => {
    expect(openingCutoff("2026-01-01")).toBe("2025-12-31");
    expect(openingCutoff("2024-03-01")).toBe("2024-02-29");
    expect(openingCutoff("2026-12-31")).toBe("2026-12-30");
    expect(() => openingCutoff("2026-02-30")).toThrow();
    expect(() => openingCutoff("2026-1-01")).toThrow();
  });
  it("uses stored carrying value rather than current rate and never fabricates bale weight", () => {
    const result = projectOpeningRow(10, row());
    expect(result.averageCost).toBe("10.001");
    expect(result.carryingValue).toBe("100.01");
    expect(result.weightKg).toBeNull();
    expect(result.quality).toEqual(["missing_weight"]);
  });
  it("preserves exact decimal weights when inventory is measured in kg", () => {
    const result = projectOpeningRow(10, row({ stockItemUom: "KG", quantity: "1.125", totalValue: "0.45" }));
    expect(result.weightKg).toBe("1.125");
    expect(result.averageCost).toBe("0.4");
  });
  it("separates negative inventory, zero-quantity residue and incorrect sign", () => {
    const rows = [
      projectOpeningRow(10, row()),
      projectOpeningRow(11, row({ quantity: "-2", totalValue: "-20" })),
      projectOpeningRow(12, row({ quantity: "0", totalValue: "0.19" })),
      projectOpeningRow(13, row({ quantity: "1", totalValue: "-5" })),
    ];
    const total = summarizeOpeningRows(rows);
    expect(total.carryingValue).toBe("75.2");
    expect(total.ownedValue).toBe("100.01");
    expect(total.shortageValue).toBe("-20");
    expect(total.anomalyValue).toBe("-4.81");
    expect(total.financialValue).toBe("80.01");
    expect(total.quantitiesByUom[0].quantity).toBe("9");
    expect(total.quantitiesByUom[0].averageOwnedCost).toBeNull();
    expect(total.missingCostRows).toBe(1);
  });
  it("groups without adding distinct units or masking missing costs", () => {
    const rows = [
      projectOpeningRow(10, row({ totalValue: "0.1" })),
      projectOpeningRow(11, row({ stockItemId: 2, totalValue: "0.2" })),
      projectOpeningRow(
        10,
        row({
          stockItemId: 3,
          stockItemUom: "PCS",
          quantity: "1",
          totalValue: "0",
        })
      ),
    ];
    const groups = groupOpeningRows(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0].carryingValue).toBe("0.3");
    expect(groups[0].quantitiesByUom).toEqual([
      {
        uom: "BL",
        quantity: "20",
        ownedQuantity: "20",
        averageOwnedCost: "0.015",
      },
      { uom: "PCS", quantity: "1", ownedQuantity: "1", averageOwnedCost: null },
    ]);
  });
  it("projects a dated Kinshasa opening balance using stored relief, not the display rate", () => {
    // Read-only production evidence for BB.006 at location 122 on 2026-12-31:
    // 66 remaining + 1 sold = 67 opening, 5980.95 + 90.62 = 6071.57.
    const opening = projectOpeningRow(
      122,
      row({
        stockItemId: 5487,
        stockItemCode: "BB.006",
        quantity: "67",
        totalValue: "6071.57",
      })
    );
    expect(opening.quantity).toBe("67");
    expect(opening.carryingValue).toBe("6071.57");
    expect(opening.averageCost).toBe("90.620448");
  });
  it("rejects invalid numeric evidence rather than replacing it with zero", () => {
    expect(() => projectOpeningRow(10, row({ totalValue: "bad" }))).toThrow("STOCK_OPENING_INVALID_NUMERIC_EVIDENCE");
  });
});
