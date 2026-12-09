import { describe, expect, it } from "vitest";
import { planDestinationStockMapping } from "../server/services/intercompany/destinationStockMapping";

const destination = {
  id: 14,
  companyId: 8,
  code: "EG12345",
  name: "3AP Test Item",
  uom: "BL",
  stockGroupId: 66,
  active: true,
  deletedAt: null,
};
const source = { ...destination, companyId: 13, id: 23, code: "IC-HIST-8-14" };
const unrelated = { ...destination, companyId: 13, id: 24, name: "EG Other Item" };
const proof = {
  version: "properties-historical-stock-source-identity-v1" as const,
  propertiesCompanyId: 13 as const,
  propertiesStockItemId: 23,
  erpCompanyId: 8 as const,
  erpStockItemId: 14,
  storageCode: "IC-HIST-8-14",
  original: { code: "EG12345", name: "3AP Test Item", uom: "BL", aliases: [] as string[], groupId: 66 },
};
const input = {
  sourceCompanyId: 13,
  allowedDestinationIds: [8],
  kinshasaEurogulfStockGroupId: 66,
  historicalStockProofs: new Map([[14, proof]]),
  items: [destination, source],
  aliases: [],
  lines: [{ containerNumber: "SYNTHETIC", rowNum: 4, destinationCompanyId: 8, barcode: "EG12345", itemName: "" }],
};
describe("historical Kinshasa stock proof", () => {
  it("reuses the audited historical stock ID without renaming or seeding", () => {
    const plan = planDestinationStockMapping(input);
    expect(plan.sourceCreations).toEqual([]);
    expect(plan.creations).toEqual([]);
    expect(plan.assignments[0]).toMatchObject({ sourceItemId: 23, destinationItemId: 14 });
  });
  it("a canonical barcode used by another Properties item does not override destination-specific proof", () => {
    expect(
      planDestinationStockMapping({ ...input, items: [...input.items, unrelated] }).assignments[0].sourceItemId
    ).toBe(23);
  });
  it.each([
    { storageCode: "BAD" },
    { propertiesStockItemId: 999 },
    { erpStockItemId: 99 },
    { original: { ...proof.original, groupId: 21 } },
  ])("rejects a stale or contradictory proof", (changes) => {
    expect(() =>
      planDestinationStockMapping({ ...input, historicalStockProofs: new Map([[14, { ...proof, ...changes }]]) })
    ).toThrow(/conflict/i);
  });
  it("follows a merged placeholder to the item now holding the destination code", () => {
    const kept = { ...source, id: 77, code: "EG12345" };
    const merged = { ...source, active: false, deletedAt: new Date() };
    const plan = planDestinationStockMapping({
      ...input,
      items: [destination, merged, kept],
      historicalStockProofs: new Map([[14, { ...proof, resolvedPropertiesStockItemId: 77 }]]),
    });
    expect(plan.creations).toEqual([]);
    expect(plan.sourceCreations).toEqual([]);
    expect(plan.assignments[0]).toMatchObject({ sourceItemId: 77, destinationItemId: 14 });
  });
  it("rejects a resolved item under an unrelated code", () => {
    const other = { ...source, id: 78, code: "EG99999" };
    expect(() =>
      planDestinationStockMapping({
        ...input,
        items: [destination, other],
        historicalStockProofs: new Map([[14, { ...proof, resolvedPropertiesStockItemId: 78 }]]),
      })
    ).toThrow(/conflict/i);
  });
  it("never adopts a same-name historical item without proven linkage", () => {
    expect(() => planDestinationStockMapping({ ...input, historicalStockProofs: new Map() })).toThrow(/conflict/i);
  });
  it("does not use the archival proof outside the verified supplier and group profile", () => {
    expect(() => planDestinationStockMapping({ ...input, kinshasaEurogulfStockGroupId: undefined })).toThrow();
  });
});
