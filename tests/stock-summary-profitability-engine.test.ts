import { describe, expect, it } from "vitest";
import {
  erpOpening,
  erpReportLines,
  type ErpNames,
} from "../server/services/reports/stock-summary-profitability/erpReportLines";
import type { ScopedMovement } from "../server/services/reports/stock-summary-profitability/inwardsMath";
import {
  projectOpeningRow,
  type OpeningRow,
} from "../server/services/reports/stock-summary-profitability/openingBalanceMath";
import { addSales, totalSales } from "../server/services/reports/stock-summary-profitability/profitabilityMath";
import {
  groupReportRows,
  hasActivity,
  lineCategories,
  locationTotals,
  reportRows,
  totalRows,
} from "../server/services/reports/stock-summary-profitability/reportTotals";

let nextLine = 1;
const move = (overrides: Partial<ScopedMovement> = {}): ScopedMovement => ({
  source: "sale",
  lineId: nextLine++,
  locationId: 5,
  stockItemId: 9,
  stockGroupId: 2,
  uom: "BL",
  day: "2026-12-01",
  quantity: "-2",
  value: "-80.01",
  basis: "posted",
  declaredValue: null,
  voucherId: 15,
  documentValue: "120",
  commercialCost: "80.03",
  ...overrides,
});
const stock = (locationId: number, stockItemId: number, quantity: string, totalValue: string, group = "AJ") =>
  projectOpeningRow(locationId, {
    stockItemId,
    stockItemCode: `${group}.${stockItemId}`,
    stockItemName: `Item ${stockItemId}`,
    stockGroupId: 2,
    stockGroupName: group,
    stockGroupCode: group,
    stockItemUom: "BL",
    quantity,
    totalValue,
    averageRate: "0",
    categoryId: null,
    categoryName: null,
    stockItemActive: true,
  });
const names: ErpNames = {
  items: new Map(
    [9, 10, 11].map((id) => {
      const groupName = id === 10 ? "GCC" : "AJ";
      return [id, { code: `${groupName}.${id}`, name: `Item ${id}`, groupName, uom: "bl" }];
    })
  ),
  locations: new Map([
    [5, "Main"],
    [6, "Shop"],
  ]),
};
const salesOfMovements = (rows: ScopedMovement[]) =>
  addSales(erpReportLines(rows, names).flatMap((line) => line.sales ?? []));
const totals = (rows: ScopedMovement[]) => totalSales([{ uom: "BL", sales: salesOfMovements(rows) }]);
const report = (opening: OpeningRow[], movements: ScopedMovement[]) =>
  reportRows(8, { opening: erpOpening(opening, names), lines: erpReportLines(movements, names) });

describe("stock summary profitability", () => {
  it("takes the profit from the saved sale and cost, after returns", () => {
    const refund = move({
      source: "customer-return",
      quantity: "1",
      value: "40",
      documentValue: "60",
      commercialCost: "40.01",
    });
    expect(totals([move(), move({ documentValue: "130.50" }), refund])).toMatchObject({
      netQuantities: [{ uom: "BL", quantity: "3" }],
      grossSales: "250.5",
      returns: "60",
      netSales: "190.5",
      costOfGoodsSold: "120.05",
      grossProfit: "70.45",
      averageSellingPrice: "63.5",
      profitPerUnit: "23.483333",
      marginPercent: "36.981627",
      missingCostLines: 0,
    });
  });

  it("keeps a loss negative", () => {
    expect(totals([move({ documentValue: "60.03" })])).toMatchObject({ grossProfit: "-20", profitPerUnit: "-10" });
  });

  it("never counts transfers, consumption, notes to suppliers or adjustments as sales", () => {
    const others = ["transfer-out", "consumption", "adjustment", "debit-note", "supplier-return"].map((source) =>
      move({ source, documentValue: "999", commercialCost: "1" })
    );
    expect(totals([move(), ...others])).toEqual(totals([move()]));
  });

  it("leaves the profit unknown when a sale has no saved amount, and counts sales without a cost", () => {
    expect(totals([move(), move({ documentValue: null })])).toMatchObject({
      grossSales: null,
      grossProfit: null,
      marginPercent: null,
    });
    expect(totals([move({ commercialCost: null })])).toMatchObject({ costOfGoodsSold: null, missingCostLines: 1 });
    expect(totals([move({ commercialCost: "0" })])).toMatchObject({ grossProfit: "120", missingCostLines: 1 });
  });

  it("shows no margin without net sales and no unit price across different units", () => {
    expect(totals([])).toMatchObject({ grossProfit: "0", marginPercent: null, averageSellingPrice: null });
    const mixed = totalSales([
      { uom: "BL", sales: salesOfMovements([move()]) },
      { uom: "KG", sales: salesOfMovements([move()]) },
    ]);
    expect(mixed).toMatchObject({ averageSellingPrice: null, profitPerUnit: null, grossProfit: "79.94" });
  });

  it("works the margin out from the totals, not from the margins below", () => {
    const rows = [
      { uom: "BL", sales: salesOfMovements([move({ documentValue: "100", commercialCost: "50" })]) },
      { uom: "BL", sales: salesOfMovements([move({ documentValue: "900", commercialCost: "810" })]) },
    ];
    expect(totalSales(rows).marginPercent).toBe("14");
  });

  it("cancels a transfer inside the selection in the totals and keeps both ends per location", () => {
    const leg = { lineId: 900, documentValue: null, commercialCost: null, value: "-40", quantity: "-1" };
    const movements = [
      move({ ...leg, source: "transfer-out" }),
      move({ ...leg, source: "transfer-in", locationId: 6, value: "40", quantity: "1" }),
      move(),
    ];
    const rows = report([stock(5, 9, "10", "400")], movements);
    expect(totalRows(rows)).toMatchObject({
      opening: { value: "400" },
      inwards: { quantities: [], value: "0" },
      outwards: { quantities: [{ uom: "BL", quantity: "2" }], value: "80.01" },
      closing: { quantities: [{ uom: "BL", quantity: "8" }], value: "319.99" },
    });
    expect(locationTotals(rows).map((row) => [row.name, row.totals.inwards.value, row.totals.outwards.value])).toEqual([
      ["Main", "0", "120.01"],
      ["Shop", "40", "0"],
    ]);
    const lines = erpReportLines(movements, names);
    expect(lineCategories(lines, ["inwards", "internalIn"])).toEqual([
      { category: "internal-transfer-in", quantities: [{ uom: "BL", quantity: "1" }], value: "40" },
    ]);
    expect(lineCategories(lines, ["outwards", "internalOut"])).toEqual([
      { category: "internal-transfer-out", quantities: [{ uom: "BL", quantity: "1" }], value: "40" },
      { category: "sale", quantities: [{ uom: "BL", quantity: "2" }], value: "80.01" },
    ]);
  });

  it("keeps a transfer that leaves the selection as an issue", () => {
    const movements = [move({ source: "transfer-out", documentValue: null, commercialCost: null })];
    const rows = report([stock(5, 9, "10", "400")], movements);
    expect(totalRows(rows).outwards.value).toBe("80.01");
    expect(totalRows(rows).sales.grossSales).toBe("0");
  });

  it("adds items to groups and groups to the total without losing a cent", () => {
    const movements = [
      move(),
      move({ stockItemId: 10, value: "-0.01", documentValue: "0.02", commercialCost: "0.01" }),
    ];
    const opening = [stock(5, 9, "10", "400.10"), stock(5, 10, "4", "0.04", "GCC"), stock(5, 11, "0", "0")];
    const rows = report(opening, movements).filter(hasActivity);
    const groups = groupReportRows(rows);
    expect(groups.map((group) => [group.name, group.items.length, group.totals.sales.grossProfit])).toEqual([
      ["AJ", 1, "39.97"],
      ["GCC", 1, "0.01"],
    ]);
    expect(totalRows(rows)).toMatchObject({ closing: { value: "320.12" }, sales: { grossProfit: "39.98" } });
  });

  it("refuses a source line that arrives twice", () => {
    const line = move();
    expect(() => report([], [line, line])).toThrow("STOCK_REPORT_DUPLICATE_LINE");
  });
});
