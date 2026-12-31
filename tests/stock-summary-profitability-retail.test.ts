import { describe, expect, it } from "vitest";
import {
  retailLines,
  type RetailMovement,
  type RetailPeriod,
} from "../server/services/reports/stock-summary-profitability/retailLines";
import { reportRows, totalRows } from "../server/services/reports/stock-summary-profitability/reportTotals";

let nextId = 1;
const movement = (type: string, quantity: string, quantityAfter: string, over: Partial<RetailMovement> = {}) => ({
  ...{ id: nextId++, variantId: 1, locationId: 1, type, day: "2026-12-05", afterPeriod: false },
  ...{ quantity, quantityAfter, unitCost: null, totalCost: null, transferKey: null, sale: null },
  ...over,
});
const sale = (amount: string, canceled = false) => ({ id: 7, amount, voucherId: 70, canceled });
const report = (period: Partial<RetailPeriod>) => {
  const data = retailLines({
    ...{ stock: [], movements: [], refunds: [] },
    place: (itemId, locationId) => ({
      ...{ itemId, locationId, locationName: `Shop ${locationId}`, itemKind: "variant" },
      ...{ code: `V${itemId}`, name: "Shirt", groupName: "Shirts", uom: "PCS" },
    }),
    ...period,
  });
  const rows = reportRows(22, data);
  return { ...data, rows, totals: totalRows(rows) };
};
const stock = (quantity: string, averageCost: string, value: string, locationId = 1) => ({
  ...{ variantId: 1, locationId, quantity, averageCost, value },
});

describe("retail stock", () => {
  it("rewinds later movements, so the closing is that of the last day asked for", () => {
    const { totals } = report({
      stock: [stock("6", "2", "12")],
      movements: [
        movement("receive", "10", "10", { unitCost: "2" }),
        movement("sale", "-3", "7", { unitCost: "2", sale: sale("15") }),
        movement("sale", "-1", "6", { unitCost: "2", sale: sale("5"), afterPeriod: true, day: "2027-01-02" }),
      ],
    });
    expect(totals.opening.value).toBe("0");
    expect(totals.closing).toMatchObject({ value: "14", quantities: [{ uom: "PCS", quantity: "7" }] });
    expect(totals.sales).toMatchObject({ netSales: "15", costOfGoodsSold: "6", grossProfit: "9" });
  });

  it("never counts a cancelled sale as a sale, and puts its goods back", () => {
    const { totals, lines } = report({
      stock: [stock("5", "2", "10")],
      movements: [
        movement("sale", "-2", "3", { unitCost: "2", sale: sale("20", true) }),
        movement("cancellation", "2", "5", { unitCost: "2" }),
      ],
    });
    expect(lines.map((line) => line.category)).toEqual(["sale", "sale-cancelled"]);
    expect(totals.sales.netSales).toBe("0");
    expect(totals.closing.value).toBe("10");
  });

  it("keeps the cost of refunded goods that did not come back", () => {
    const { totals } = report({
      stock: [stock("4", "2", "8")],
      movements: [
        movement("sale", "-2", "3", { unitCost: "2", sale: sale("20") }),
        movement("return", "1", "4", { unitCost: "2", sale: sale("10") }),
      ],
      refunds: [{ id: 1, saleId: 7, variantId: 1, locationId: 1, day: "2026-12-06", quantity: "1", amount: "10" }],
    });
    expect(totals.sales).toMatchObject({ grossSales: "20", returns: "20", netSales: "0", costOfGoodsSold: "2" });
    expect(totals.sales.missingCostLines).toBe(0);
  });

  it("leaves a transfer between two chosen shops out of the totals, not one that leaves them", () => {
    const ends = (transferKey: string) => [
      movement("transfer_out", "-2", "3", { unitCost: "2", transferKey }),
      movement("transfer_in", "2", "2", { unitCost: "2", transferKey, locationId: 2 }),
    ];
    const both = report({ stock: [stock("3", "2", "6"), stock("2", "2", "4", 2)], movements: ends("t") });
    expect(both.totals.outwards.value).toBe("0");
    expect(both.totals.closing.value).toBe("10");
    const single = report({ stock: [stock("3", "2", "6")], movements: ends("t").slice(0, 1) });
    expect(single.totals.outwards.value).toBe("4");
  });

  it("shows a cost edited without a movement as an adjustment, not as value on an empty shelf", () => {
    const { totals, opening } = report({
      stock: [stock("3", "0", "0")],
      movements: [movement("receive", "3", "3", { unitCost: "1" })],
    });
    expect(opening).toEqual([]);
    expect(totals.inwards.value).toBe("3");
    expect(totals.adjustments.value).toBe("-3");
    expect(totals.closing.value).toBe("0");
  });

  it("uses the recorded cost of a sack over the average, and counts what has no cost or no unbroken history", () => {
    const { totals, brokenChains, withoutCost } = report({
      stock: [stock("8", "2", "16.01")],
      movements: [
        movement("sale", "-1", "9", { unitCost: "2", totalCost: "2.05", sale: sale("5") }),
        movement("adjustment", "-1", "7", { unitCost: "0" }),
      ],
    });
    expect(totals.sales.costOfGoodsSold).toBe("2.05");
    expect(brokenChains).toBe(1);
    expect(withoutCost).toBe(1);
  });
});
