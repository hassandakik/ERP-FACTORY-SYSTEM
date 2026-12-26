/** Exact sack cost allocation: every piece keeps its original cost, and evidence that does not add up is refused. */
import { describe, expect, it } from "vitest";

import { allocateFactorySackTrip } from "../server/services/retail/retail-sack-custody/allocateFactorySackTrip.mjs";
import {
  allocateRetailSackCost as allocateSackCost,
  retailSackRangeCost as sliceSackCost,
} from "../server/services/retail/retail-sack-custody/retailSackCostAllocation.mjs";
import {
  applySackPosRangeChanges,
  bookedSackPieceCost,
  planSackPosReturn,
  planSackPosSale,
  planSackStockRemoval,
  rangeMicros,
  type AvailableRange,
  type SaleRange,
} from "../server/services/retail/retail-sack-custody/retailSackPosAllocation.mjs";

// Three pieces for 10.00: two at 3.333333 and, first, one at 3.333334.
const LINE = { rowNumber: 2, quantity: 3, totalCost: "10.000000", unitCostFloor: "3.333333", higherCostQuantity: 1 };
const source = (over: Partial<AvailableRange> = {}): AvailableRange => ({
  sackId: 7,
  sackReference: "SACK-7",
  rowNumber: 2,
  variantId: 1,
  locationId: 1,
  offset: 0,
  quantity: 3,
  status: "available",
  allocation: LINE,
  ...over,
});

describe("sack piece costs", () => {
  it("a range outside the line, or a line that does not reconcile, has no cost", () => {
    expect(rangeMicros(LINE, 0, 3)).toBe(10_000_000n);
    expect(() => rangeMicros(LINE, 2, 2)).toThrow("Invalid original piece range");
    expect(() => rangeMicros({ ...LINE, totalCost: "10.000001" }, 0, 1)).toThrow("Original allocation is inconsistent");
  });

  it("a sale takes tracked pieces first and refuses stock whose value or place disagrees", () => {
    const stock = { quantity: "3.000000", averageCost: "3.333333", exactValue: "10.000000000000" };
    const sold = planSackPosSale(stock, [source()], 1, 1, 1);
    expect([sold.exactCost, sold.ranges.length, sold.quantity]).toEqual(["3.333334", 1, "2.000000"]);
    expect(() => planSackStockRemoval(stock, [source()], 1, 1, 0)).toThrow("Invalid stock movement quantity");
    expect(() => planSackPosSale(stock, [source({ locationId: 2 })], 1, 1, 1)).toThrow(
      "Unexpected sack location or stock status"
    );
    const cheaper = { quantity: "3.000000", averageCost: "3.000000", exactValue: "9.000000000000" };
    expect(() => planSackPosSale(cheaper, [source()], 1, 1, 1)).toThrow(
      "Aggregate stock value disagrees with tracked sack cost"
    );
  });

  it("partial returns of untracked pieces add up to exactly their original cost", () => {
    const sale = { quantity: 3, ranges: [], legacyQuantity: 3, legacyCost: "10.000000", exactCost: "10.000000" };
    const none = () => LINE;
    const parts = [0, 1, 2].map((done) => planSackPosReturn(sale, done, 1, none).exactCost);
    expect(parts).toEqual(["3.333333", "3.333333", "3.333334"]);
    expect(planSackPosReturn(sale, 0, 3, none)).toMatchObject({ legacyQuantity: 3, exactCost: "10.000000" });
    expect(() => planSackPosReturn(sale, 3, 1, none)).toThrow("Invalid original sale return quantity");
  });

  it("a movement or a sale of pieces the evidence does not hold is refused", () => {
    const change: SaleRange = {
      sackId: 7,
      sackReference: "SACK-7",
      rowNumber: 2,
      variantId: 1,
      locationId: 1,
      offset: 0,
      quantity: 1,
      value: "3.333334",
    };
    expect(() => applySackPosRangeChanges([], [change], 5, "sale")).toThrow("Original POS piece range is missing");
    const events = [{ movedRanges: [{ ...change, quantity: 2, value: "6.666667" }] }];
    const line = () => LINE;
    expect(bookedSackPieceCost(events, [change], line)).toBe("3.33");
    expect(() => bookedSackPieceCost(events, [{ ...change, offset: 2 }], line)).toThrow(
      "Offload evidence does not cover the sold pieces"
    );
  });

  it("a received sack's cost is spread over unique rows of whole pieces only", () => {
    const [line] = allocateSackCost("10.00", [{ rowNumber: 2, quantity: 3 }]).lines;
    expect(line).toMatchObject({ unitCostFloor: "3.333333", totalCost: "10.000000" });
    expect(sliceSackCost(line, 0, 1)).toBe("3.333334");
    expect(() => allocateSackCost("-1", [{ rowNumber: 2, quantity: 3 }])).toThrow("non-negative decimal");
    expect(() =>
      allocateSackCost("10.00", [
        { rowNumber: 2, quantity: 3 },
        { rowNumber: 2, quantity: 1 },
      ])
    ).toThrow("unique positive spreadsheet row identities");
    expect(() => allocateSackCost("10.00", [{ rowNumber: 2, quantity: 0 }])).toThrow("positive integer up to 100000");
    expect(() => sliceSackCost(line, 3, 1)).toThrow("Invalid sack piece range");
    expect(() => sliceSackCost({ ...line, totalCost: "9.000000" }, 0, 1)).toThrow("does not reconcile");
  });
});

describe("a factory trip's payable per sack", () => {
  const trip = (over: object = {}) => ({
    currency: "USD",
    bales: [
      { baleId: 1, lineTotal: "10.00" },
      { baleId: 2, lineTotal: "20.00" },
    ],
    goodsSubtotal: "30.00",
    billableChargesTotal: "3.00",
    discountTotal: "0.30",
    customerTotal: "32.70",
    charges: [
      { id: 1, kind: "BILLABLE", currency: "USD", amount: "3.00" },
      { id: 2, kind: "DISCOUNT", currency: "USD", amount: "0.30" },
      { id: 3, kind: "INTERNAL", currency: "USD", amount: "99.00" },
    ],
    ...over,
  });
  it("shares charges and discounts by goods value, to the invoice total", () => {
    expect(allocateFactorySackTrip(trip()).map((line: { payableCost: string }) => line.payableCost)).toEqual([
      "10.90",
      "21.80",
    ]);
  });
  it("a free trip owes nothing for any sack", () => {
    const free = trip({
      bales: [{ baleId: 1, lineTotal: "0.00" }],
      goodsSubtotal: "0.00",
      billableChargesTotal: "0.00",
      discountTotal: "0.00",
      customerTotal: "0.00",
      charges: [],
    });
    expect(allocateFactorySackTrip(free)).toEqual([
      { baleId: 1, goodsCost: "0.00", billableChargeCost: "0.00", discountCost: "0.00", payableCost: "0.00" },
    ]);
  });
  it.each([
    ["totals that do not add up", { customerTotal: "32.71" }, "Frozen trip amounts do not reconcile"],
    ["charges that do not add up", { charges: [] }, "Frozen trip charge evidence does not reconcile"],
    [
      "a repeated charge",
      { charges: [1, 1].map((id) => ({ id, kind: "BILLABLE", currency: "USD", amount: "1.50" })) },
      "Invalid frozen trip charge identity",
    ],
    [
      "a repeated bale",
      { bales: [1, 1].map((baleId) => ({ baleId, lineTotal: "15.00" })) },
      "Invalid frozen trip bale identity",
    ],
  ])("refuses %s", (_name, over, message) => {
    expect(() => allocateFactorySackTrip(trip(over))).toThrow(message);
  });
});
