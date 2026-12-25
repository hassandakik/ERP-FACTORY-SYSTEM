/**
 * Pure row checks of a factory REF stock transfer
 * (server/services/factory/factoryRefTransferValidationRows.ts): location
 * selection, bale item codes, per-REF refusals and the aggregate inventory
 * shortfall marking that validateFactoryRefTransfer runs on what it loaded.
 */
import { describe, expect, it } from "vitest";
import { HttpError } from "../server/lib/httpError";
import {
  baleItemCoder,
  baleItemCodes,
  markInventoryShortfalls,
  stockItemDemand,
  transferCandidate,
  transferLocations,
  type TransferCandidate,
  type TransferRowContext,
} from "../server/services/factory/factoryRefTransferValidationRows";
import { groupBy } from "../server/lib/groupBy";

type Bale = Parameters<ReturnType<typeof baleItemCoder>>[0] & {
  id: number;
  referenceNumber: string;
  productName: string | null;
  status: string;
  deletedAt: Date | null;
  locationId: number | null;
  weightKg: string;
  quantity: number;
  updatedAt: Date;
};

const updatedAt = new Date("2026-12-01T08:00:00Z");
const bale = (overrides: Partial<Bale> = {}): Bale => ({
  id: 1,
  referenceNumber: "REF-1",
  articleCode: "ART-A",
  productName: "Mixed Rags",
  productId: null,
  baleCode: "B-1",
  status: "IN_STOCK",
  deletedAt: null,
  locationId: 10,
  weightKg: "30.000",
  quantity: 1,
  updatedAt,
  ...overrides,
});

function context(bales: Bale[], overrides: Partial<TransferRowContext<Bale>> = {}): TransferRowContext<Bale> {
  return {
    seen: new Set(),
    byRef: groupBy(bales, (item) => item.referenceNumber),
    reserved: new Set(),
    byCode: new Map([["ART-A", [500]]]),
    itemCode: baleItemCoder([]),
    sourceLocationId: 10,
    ...overrides,
  };
}

describe("transferLocations", () => {
  const owned = [
    { id: 10, name: "Yard" },
    { id: 20, name: "Store" },
  ];

  it("returns the selected source and destination", () => {
    expect(transferLocations(owned, 10, 20)).toEqual({ source: owned[0], destination: owned[1] });
  });

  it.each([
    [99, 20],
    [10, 99],
  ])("refuses a location outside the company (%i -> %i)", (source, destination) => {
    expect(() => transferLocations(owned, source, destination)).toThrow(HttpError);
    expect(() => transferLocations(owned, source, destination)).toThrow(/active locations/);
  });
});

describe("bale item codes", () => {
  const itemCode = baleItemCoder([
    { id: 1, articleCode: "P-ART", code: "P-CODE" },
    { id: 2, articleCode: null, code: "ONLY-CODE" },
  ]);

  it("prefers the product article code, then the product code, then the bale's own codes", () => {
    expect(itemCode({ productId: 1, articleCode: "OWN", baleCode: "B" })).toBe("P-ART");
    expect(itemCode({ productId: 2, articleCode: "OWN", baleCode: "B" })).toBe("ONLY-CODE");
    expect(itemCode({ productId: 3, articleCode: "OWN", baleCode: "B" })).toBeUndefined();
    expect(itemCode({ productId: null, articleCode: "OWN", baleCode: "B" })).toBe("OWN");
    expect(itemCode({ productId: null, articleCode: null, baleCode: "B" })).toBe("B");
  });

  it("lists each distinct non-empty code once", () => {
    const codes = ["A", null, "B", "A", undefined, ""];
    expect(baleItemCodes(codes, (code) => code)).toEqual(["A", "B"]);
  });

  it("groups values by key in input order", () => {
    expect([...groupBy([1, 2, 3, 4], (value) => value % 2).entries()]).toEqual([
      [1, [1, 3]],
      [0, [2, 4]],
    ]);
  });
});

describe("transferCandidate", () => {
  it("returns the bale and its single linked stock item for a valid REF", () => {
    expect(transferCandidate(" ref-1 ", context([bale()]))).toEqual({
      reference: "REF-1",
      baleId: 1,
      articleCode: "ART-A",
      productName: "Mixed Rags",
      weightKg: "30.000",
      updatedAt: "2026-12-01T08:00:00.000Z",
      stockItemId: 500,
    });
  });

  it("refuses a REF requested twice", () => {
    const ctx = context([bale()]);
    transferCandidate("REF-1", ctx);
    expect(transferCandidate("ref-1", ctx)).toEqual({ reference: "REF-1", error: "Duplicate REF code" });
  });

  it("refuses an unknown or ambiguous REF", () => {
    expect(transferCandidate("NOPE", context([bale()])).error).toMatch(/not found/);
    expect(transferCandidate("REF-1", context([bale(), bale({ id: 2 })])).error).toBe("Ambiguous REF code");
  });

  it.each([
    ["a deleted bale", { deletedAt: updatedAt }, "Unavailable: IN_STOCK"],
    ["a sold bale", { status: "SOLD" }, "Unavailable: SOLD"],
    ["a bale at another location", { locationId: 11 }, "Wrong source location"],
    ["a multi-unit bale", { quantity: 2 }, "Not an individually tracked one-unit bale"],
  ])("refuses %s", (_label, overrides, error) => {
    const row = transferCandidate("REF-1", context([bale(overrides)]));
    expect(row).toMatchObject({ reference: "REF-1", baleId: 1, error });
    expect(row.stockItemId).toBeUndefined();
  });

  it("refuses a bale allocated to a customer loading", () => {
    expect(transferCandidate("REF-1", context([bale()], { reserved: new Set([1]) })).error).toMatch(/allocated/);
  });

  it("refuses a bale with no or several linked inventory items", () => {
    expect(transferCandidate("REF-1", context([bale()], { byCode: new Map() })).error).toMatch(/linked inventory/);
    expect(transferCandidate("REF-1", context([bale()], { byCode: new Map([["ART-A", [1, 2]]]) })).error).toMatch(
      /linked inventory/
    );
    expect(
      transferCandidate("REF-1", context([bale({ productId: 9 })], { byCode: new Map([["", [1]]]) })).stockItemId
    ).toBe(1);
  });
});

describe("inventory demand and shortfalls", () => {
  const rows = (): TransferCandidate[] => [
    { reference: "A", stockItemId: 1 },
    { reference: "B", stockItemId: 1 },
    { reference: "C", stockItemId: 2 },
    { reference: "D", stockItemId: 3 },
    { reference: "E", error: "Duplicate REF code" },
    { reference: "F" },
  ];

  it("counts bales demanded per stock item from valid rows only", () => {
    expect([...stockItemDemand(rows()).entries()]).toEqual([
      [1, 2],
      [2, 1],
      [3, 1],
    ]);
  });

  it("marks short source items and destinations already in shortage", () => {
    const marked = rows();
    markInventoryShortfalls(
      marked,
      [
        { stockItemId: 1, locationId: 10, quantity: "1" },
        { stockItemId: 2, locationId: 10, quantity: 5 },
        { stockItemId: 2, locationId: 20, quantity: "-1" },
        { stockItemId: 3, locationId: 10, quantity: "4" },
        { stockItemId: 3, locationId: 20, quantity: null },
      ],
      stockItemDemand(marked),
      { sourceLocationId: 10, destinationLocationId: 20 }
    );
    expect(marked.map((row) => row.error ?? null)).toEqual([
      "Insufficient linked source inventory for this product",
      "Insufficient linked source inventory for this product",
      "Destination inventory has a shortage; reconcile before transferring",
      null,
      "Duplicate REF code",
      null,
    ]);
  });

  it("marks an item with no source balance as short", () => {
    const marked: TransferCandidate[] = [{ reference: "A", stockItemId: 7 }];
    markInventoryShortfalls(marked, [], new Map(), { sourceLocationId: 10, destinationLocationId: 20 });
    expect(marked[0].error).toMatch(/Insufficient/);
  });
});
