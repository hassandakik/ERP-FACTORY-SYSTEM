import { describe, expect, it } from "vitest";
import {
  baleItemCodes,
  baleItemCoder,
  markInventoryShortfalls,
  stockItemDemand,
  transferCandidate,
  transferLocations,
  type TransferCandidate,
  type TransferRowContext,
} from "../server/services/factory/factoryRefTransferValidationRows";
import { groupBy } from "../server/lib/groupBy";

type Bale = Parameters<typeof transferCandidate>[1] extends TransferRowContext<infer B> ? B : never;

const updatedAt = new Date("2026-05-01T10:00:00.000Z");
const bale = (over: Partial<Bale> = {}): Bale => ({
  id: 1,
  referenceNumber: "REF1",
  articleCode: "ART",
  productName: "Rags",
  productId: null,
  baleCode: "BC1",
  status: "IN_STOCK",
  deletedAt: null,
  locationId: 7,
  weightKg: "25",
  quantity: 1,
  updatedAt,
  ...over,
});

function context(bales: Bale[], over: Partial<TransferRowContext<Bale>> = {}): TransferRowContext<Bale> {
  return {
    seen: new Set(),
    byRef: groupBy(bales, (b) => b.referenceNumber),
    reserved: new Set(),
    byCode: new Map([["ART", [100]]]),
    itemCode: (b) => b.articleCode,
    sourceLocationId: 7,
    ...over,
  };
}

describe("transferLocations", () => {
  const owned = [{ id: 1 }, { id: 2 }];
  it("returns both owned locations", () => {
    expect(transferLocations(owned, 1, 2)).toEqual({ source: { id: 1 }, destination: { id: 2 } });
  });
  it.each([
    [3, 2],
    [1, 3],
  ])("refuses a location outside the company (%i -> %i)", (source, destination) => {
    expect(() => transferLocations(owned, source, destination)).toThrow(/Select active locations/);
  });
});

describe("baleItemCoder and baleItemCodes", () => {
  const coder = baleItemCoder([
    { id: 1, articleCode: "P-ART", code: "P1" },
    { id: 2, articleCode: null, code: "P2" },
  ]);
  it("prefers the product's article code, then its code, then the bale's own codes", () => {
    expect(coder({ productId: 1, articleCode: "X", baleCode: "B" })).toBe("P-ART");
    expect(coder({ productId: 2, articleCode: "X", baleCode: "B" })).toBe("P2");
    expect(coder({ productId: 3, articleCode: "X", baleCode: "B" })).toBeUndefined();
    expect(coder({ productId: null, articleCode: "X", baleCode: "B" })).toBe("X");
    expect(coder({ productId: null, articleCode: null, baleCode: "B" })).toBe("B");
  });
  it("lists distinct non-empty codes", () => {
    expect(baleItemCodes(["a", "b", "a", "", "c"], (v) => (v === "c" ? null : v))).toEqual(["a", "b"]);
  });
});

describe("transferCandidate", () => {
  it("accepts a movable bale and refuses a repeated REF", () => {
    const ctx = context([bale()]);
    expect(transferCandidate(" ref1 ", ctx)).toEqual({
      reference: "REF1",
      baleId: 1,
      articleCode: "ART",
      productName: "Rags",
      weightKg: "25",
      updatedAt: updatedAt.toISOString(),
      stockItemId: 100,
    });
    expect(transferCandidate("REF1", ctx)).toEqual({ reference: "REF1", error: "Duplicate REF code" });
  });

  it.each([
    ["unknown REF", [], {}, /REF not found/],
    ["ambiguous REF", [bale(), bale({ id: 2 })], {}, /Ambiguous REF/],
    ["deleted bale", [bale({ deletedAt: updatedAt })], {}, /Unavailable: IN_STOCK/],
    ["sold bale", [bale({ status: "SOLD" })], {}, /Unavailable: SOLD/],
    ["bale elsewhere", [bale({ locationId: 8 })], {}, /Wrong source location/],
    ["reserved bale", [bale()], { reserved: new Set([1]) }, /allocated to a customer loading/],
    ["multi-unit bale", [bale({ quantity: 2 })], {}, /one-unit bale/],
    ["unlinked item", [bale({ articleCode: "OTHER" })], {}, /Missing or ambiguous linked inventory item/],
    ["no item code", [bale({ articleCode: null })], {}, /Missing or ambiguous linked inventory item/],
    ["ambiguous item", [bale()], { byCode: new Map([["ART", [1, 2]]]) }, /Missing or ambiguous/],
  ])("refuses a %s", (_label, bales, over, error) => {
    expect(transferCandidate("REF1", context(bales, over)).error).toMatch(error);
  });
});

describe("stock item demand and shortfalls", () => {
  const rows = (): TransferCandidate[] => [
    { reference: "A", stockItemId: 1 },
    { reference: "B", stockItemId: 1 },
    { reference: "C", stockItemId: 2 },
    { reference: "D", stockItemId: 3 },
    { reference: "E", stockItemId: 4 },
    { reference: "F", error: "Duplicate REF code", stockItemId: 1 },
    { reference: "G" },
  ];

  it("counts only valid rows with a stock item", () => {
    expect([...stockItemDemand(rows())]).toEqual([
      [1, 2],
      [2, 1],
      [3, 1],
      [4, 1],
    ]);
  });

  it("marks source shortfalls and destination shortages", () => {
    const list = rows();
    markInventoryShortfalls(
      list,
      [
        { stockItemId: 1, locationId: 7, quantity: "2" },
        { stockItemId: 1, locationId: 8, quantity: null },
        { stockItemId: 2, locationId: 7, quantity: 0 },
        { stockItemId: 3, locationId: 7, quantity: "5" },
        { stockItemId: 3, locationId: 8, quantity: "-1" },
      ],
      stockItemDemand(list),
      { sourceLocationId: 7, destinationLocationId: 8 }
    );
    expect(list.map((row) => row.error ?? null)).toEqual([
      null,
      null,
      "Insufficient linked source inventory for this product",
      "Destination inventory has a shortage; reconcile before transferring",
      "Insufficient linked source inventory for this product",
      "Duplicate REF code",
      null,
    ]);
  });

  it("treats a missing demand count as zero", () => {
    const list: TransferCandidate[] = [{ reference: "A", stockItemId: 9 }];
    markInventoryShortfalls(list, [{ stockItemId: 9, locationId: 7, quantity: "0" }], new Map(), {
      sourceLocationId: 7,
      destinationLocationId: 8,
    });
    expect(list[0].error).toBeUndefined();
  });
});
