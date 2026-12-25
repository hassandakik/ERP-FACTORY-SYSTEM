import { expect, it } from "vitest";
import {
  transferLocations,
  baleItemCoder,
  baleItemCodes,
  transferCandidate,
  stockItemDemand,
  markInventoryShortfalls,
  type TransferCandidate,
} from "../server/services/factory/factoryRefTransferValidationRows";
import { groupBy } from "../server/lib/groupBy";

const bale = {
  id: 1,
  referenceNumber: "ABC",
  articleCode: "A",
  productName: "Cotton",
  productId: 4,
  baleCode: "B",
  status: "IN_STOCK",
  deletedAt: null,
  locationId: 1,
  weightKg: "45",
  quantity: 1,
  updatedAt: new Date(0),
};
const itemCode = baleItemCoder([
  { id: 4, articleCode: "C", code: "D" },
  { id: 5, articleCode: null, code: "E" },
]);
function context() {
  return {
    seen: new Set<string>(),
    sourceLocationId: 1,
    reserved: new Set<number>(),
    byRef: groupBy([bale], (b) => b.referenceNumber),
    byCode: new Map([["C", [9]]]),
    itemCode,
  };
}
it("requires both locations in the company's active selection", () => {
  const a = { id: 1 },
    b = { id: 2 };
  expect(transferLocations([b, a], 1, 2)).toEqual({ source: a, destination: b });
  for (const missing of [a, b]) expect(() => transferLocations([missing], 1, 2)).toThrow(/active locations/);
});
it("uses product codes before bale codes and never guesses a missing product", () => {
  const single = { ...bale, productId: null };
  expect(
    baleItemCodes(
      [bale, bale, { ...bale, productId: 5 }, single, { ...single, articleCode: null }, { ...bale, productId: 6 }],
      itemCode
    )
  ).toEqual(["C", "E", "A", "B"]);
  expect(groupBy([1, 2, 3], (n) => n % 2).get(1)).toEqual([1, 3]);
});
it("normalizes repeated scans and refuses missing or ambiguous matches", () => {
  const ctx = context();
  expect(transferCandidate(" abc ", ctx)).toMatchObject({
    reference: "ABC",
    baleId: 1,
    stockItemId: 9,
    updatedAt: bale.updatedAt.toISOString(),
  });
  expect(transferCandidate("ABC", ctx).error).toMatch(/Duplicate/);
  expect(transferCandidate("unknown", ctx).error).toMatch(/not found/);
  expect(
    transferCandidate("ABC", { ...context(), byRef: groupBy([bale, bale], (b) => b.referenceNumber) }).error
  ).toMatch(/Ambiguous/);
});
it.each([
  [{ deletedAt: new Date() }, /Unavailable/],
  [{ status: "SOLD" }, /Unavailable/],
  [{ locationId: 2 }, /Wrong source/],
  [{ quantity: 2 }, /one-unit/],
  [{ productId: 7 }, /inventory item/],
] as const)("rejects an ineligible bale %o", (patch, error) => {
  const row = transferCandidate("ABC", { ...context(), byRef: new Map([["ABC", [{ ...bale, ...patch }]]]) });
  expect(row.error).toMatch(error);
  expect(row.stockItemId).toBeUndefined();
});
it("keeps reserved and ambiguous inventory out of demand", () => {
  expect(transferCandidate("ABC", { ...context(), reserved: new Set([1]) }).error).toMatch(/allocated/);
  expect(transferCandidate("ABC", { ...context(), byCode: new Map([["C", [8, 9]]]) }).error).toMatch(/ambiguous/);
});
it("checks the entire requested quantity per item and preserves earlier refusals", () => {
  const rows: TransferCandidate[] = [9, 9, 10, 11, 12, 13].map((stockItemId, i) => ({
    reference: String(i),
    stockItemId,
  }));
  rows.push({ reference: "bad", error: "Duplicate", stockItemId: 9 }, { reference: "unmapped" });
  const counts = stockItemDemand(rows);
  expect(counts.get(9)).toBe(2);
  const balance = (stockItemId: number, quantity: string, locationId = 1) => ({ stockItemId, locationId, quantity });
  markInventoryShortfalls(
    rows,
    [
      balance(9, "1.999"),
      balance(11, "1"),
      balance(11, "-0.1", 2),
      balance(12, "1"),
      balance(13, "2"),
      balance(13, "0", 2),
    ],
    counts,
    { sourceLocationId: 1, destinationLocationId: 2 }
  );
  for (const r of rows.slice(0, 3)) expect(r.error).toMatch(/Insufficient/);
  expect(rows[3].error).toMatch(/Destination/);
  expect(rows.slice(4).map((r) => r.error)).toEqual([undefined, undefined, "Duplicate", undefined]);
});
