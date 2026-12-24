import { describe, expect, it } from "vitest";
import { projectSackProfitability } from "../server/services/retail/read-sack-profitability/sackProfitabilityProjection";
import { sackProfitabilityQuerySchema } from "../server/services/retail/read-sack-profitability/sackProfitabilityFilters";

type Snapshot = Parameters<typeof projectSackProfitability>[0];
const pending = (id: number, change: object = {}) => ({
  id,
  importDate: "2026-12-04",
  supplierName: null,
  metadata: {
    status: "pending",
    supplierId: 1,
    locationId: 2,
    sackReference: `W-${id}`,
    baseTotal: "100.000000",
    ...change,
  },
});
/** A submitted sack with two red coats offloaded to location 7 and one blue hat still in receiving. */
const submitted = (id: number, change: object = {}) => {
  const row = (rowNumber: number, quantity: number, total: string) => ({
    rowNumber,
    quantity,
    unitCostFloor: "10.000000",
    higherCostQuantity: 0,
    totalCost: total,
  });
  const batch = (rowNumber: number, quantity: number, locationId: number, status: string) => ({
    sackId: id,
    rowNumber,
    variantId: rowNumber,
    barcode: `S${id}-${rowNumber}`,
    locationId,
    offset: 0,
    quantity,
    status,
  });
  return {
    id,
    importDate: "2026-12-04",
    supplierName: "Supplier A",
    metadata: {
      status: "submitted",
      version: 1,
      supplierId: 1,
      locationId: 2,
      sackReference: `W-${id}`,
      articleCode: "ART-9",
      baleType: " Mixed ",
      baseTotal: "30.000000",
      quantity: 3,
      allocation: { quantity: 3, totalCost: "30.000000", lines: [row(2, 2, "20.000000"), row(3, 1, "10.000000")] },
      contents: [
        { rowNumber: 2, name: "Red coat", quantity: 2, category: "Winter", sellingPrice: 25 },
        { rowNumber: 3, name: "Blue hat", quantity: 1, category: "Summer", sellingPrice: 5 },
      ],
      batches: [batch(2, 2, 7, "available"), batch(3, 1, 2, "receiving")],
      ...change,
    },
  };
};
const offload = (sackId: number) => ({
  operationId: 1000 + sackId,
  sourceAccountId: 1,
  destinationAccountId: 2,
  voucherId: 9,
  sackId,
  fromLocationId: 2,
  toLocationId: 7,
  offloadDate: "2026-12-10",
  movedRanges: [
    {
      sackId,
      rowNumber: 2,
      variantId: 2,
      barcode: `S${sackId}-2`,
      locationId: 7,
      offset: 0,
      quantity: 2,
      status: "available" as const,
      value: "20.000000",
    },
  ],
  movedQuantity: 2,
  movedValue: "20.000000",
  bookedValue: "20.00",
  cumulativeQuantity: 2,
  cumulativeValue: "20.000000",
  cumulativeBookedValue: "20.00",
});
const report = (sacks: Snapshot["sacks"], filters: object = {}, exportAll = false) => {
  const snapshot: Snapshot = {
    sacks,
    events: new Map(sacks.map(({ id }) => [id, [offload(id)]])),
    losses: [],
    sales: [],
    names: new Map([[2, "Shop"]]),
  };
  return projectSackProfitability(snapshot, sackProfitabilityQuerySchema.parse(filters), exportAll);
};

describe("sacks still waiting for their contents", () => {
  it("shows the cost of a pending sack and none for a reversed one", () => {
    const result = report([
      pending(1),
      pending(2, { status: "reversed", reversedFromStatus: "pending", sackCode: "S2" }),
    ]);
    expect(result.rows.map((r) => [r.sackCode, r.supplierName, r.baleType, r.originalCost, r.remainingCost])).toEqual([
      ["SACK-ID-1", "Supplier #1", null, "100.00", "100.00"],
      ["S2", "Supplier #1", null, "100.00", "0.00"],
    ]);
    expect(result.baleTypes.map((b) => [b.key, b.label])).toEqual([["", "Unspecified"]]);
  });
  it.each<[string, object, number]>([
    ["its location", { locationId: 2 }, 1],
    ["another location", { locationId: 3 }, 0],
    ["its reference", { search: "w-1" }, 1],
    ["its article code", { search: "art" }, 1],
    ["another text", { search: "coat" }, 0],
    ["a category", { category: "Winter" }, 0],
    ["an offload date from", { offloadFrom: "2026-01-01" }, 0],
    ["an offload date to", { offloadTo: "2027-01-01" }, 0],
    ["a lowest price", { minPrice: 0 }, 0],
    ["a highest price", { maxPrice: 10 }, 0],
    ["a lowest quantity", { minQuantity: 1 }, 0],
    ["any quantity", { minQuantity: 0, maxQuantity: 5 }, 1],
  ])("filters by %s", (_name, filters, total) => {
    expect(report([pending(1, { articleCode: " ART-1 " })], filters).total).toBe(total);
  });
});

describe("contents of submitted sacks", () => {
  it("lists every article with its location, or its number when the location is gone", () => {
    const { items, rows } = report([submitted(1)], { sackIds: [1] });
    expect(items.map((i) => [i.name, i.locationName, i.sellingPrice, i.remainingCost])).toEqual([
      ["Red coat", "Location #7", "25.00", "20.00"],
      ["Blue hat", "Shop", "5.00", "10.00"],
    ]);
    expect(rows[0]).toMatchObject({
      sackCode: "SACK-ID-1",
      baleType: "Mixed",
      articleCode: "ART-9",
      remainingCost: "30.00",
    });
    expect(report([submitted(1)]).items).toEqual([]);
  });
  it.each<[string, object, string[]]>([
    ["location", { locationId: 7 }, ["Red coat"]],
    ["category in any case", { category: "winter" }, ["Red coat"]],
    ["lowest price", { minPrice: 10 }, ["Red coat"]],
    ["highest price", { maxPrice: 10 }, ["Blue hat"]],
    ["name", { search: "HAT" }, ["Blue hat"]],
    ["article code", { search: "art-9" }, ["Red coat", "Blue hat"]],
    ["remaining quantity", { minQuantity: 2 }, ["Red coat"]],
    ["remaining quantity up to", { maxQuantity: 1 }, ["Blue hat"]],
    ["offload date from", { offloadFrom: "2026-12-10" }, ["Red coat"]],
    ["offload date to", { offloadTo: "2026-12-09" }, []],
    ["another text", { search: "boots" }, []],
  ])("filters by %s", (_name, filters, names) => {
    const result = report([submitted(1)], { ...filters, sackId: 1 });
    expect(result.items.map((i) => i.name)).toEqual(names);
    expect(result.total).toBe(names.length ? 1 : 0);
  });
  it("keeps the cost but no stock of a reversed receipt", () => {
    const [row] = report([
      submitted(1, { status: "reversed", reversedFromStatus: "submitted", reversedStockQuantity: 3 }),
    ]).rows;
    expect(row).toMatchObject({ originalCost: "30.00", remainingCost: "0.00", remainingQuantity: 0 });
  });
  it.each<[string, object, string]>([
    ["missing contents", { contents: [] }, "do not match allocated lines"],
    [
      "a reversal without its stock",
      { status: "reversed", reversedFromStatus: "submitted" },
      "missing its original stock cancellation",
    ],
  ])("refuses %s", (_name, change, message) => {
    expect(() => report([submitted(1, change)])).toThrow(message);
  });
  it("pages rows and articles and exports all of them", () => {
    const sacks = [submitted(1), submitted(2), submitted(3)];
    expect(report(sacks, { limit: 2 })).toMatchObject({ total: 3, nextOffset: 2 });
    expect(report(sacks, { limit: 2, offset: 2 }).nextOffset).toBeNull();
    const all = report(sacks, { limit: 1, itemLimit: 1 }, true);
    expect([all.rows.length, all.items.length, all.nextOffset]).toEqual([3, 6, null]);
  });
});
