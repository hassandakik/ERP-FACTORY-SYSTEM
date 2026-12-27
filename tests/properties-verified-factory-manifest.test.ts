import { describe, expect, it } from "vitest";
import { pinVerifiedFactoryImportLines } from "../server/services/import/verifiedFactoryImportManifest";

describe("verified Factory stock identity manifest", () => {
  const source = [
    { articleCode: "A", quantity: 2, rate: "3.50", lineTotal: "7.00" },
    { articleCode: "B", quantity: 1, rate: "8.00", lineTotal: "8.00" },
  ];
  const requested = [{ barcode: "B" }, { barcode: "A" }];
  const resolved = [
    { index: 0, stockItemId: 12 },
    { index: 1, stockItemId: 11 },
  ];
  it("pins exact source money and stock IDs despite order changes", () => {
    expect(pinVerifiedFactoryImportLines(source, requested, resolved)).toEqual([
      { ...source[0], stockItemId: 11 },
      { ...source[1], stockItemId: 12 },
    ]);
  });
  it("rejects missing, forged, duplicate and aliased article identities", () => {
    expect(pinVerifiedFactoryImportLines(source, requested, resolved.slice(1))).toBeNull();
    expect(pinVerifiedFactoryImportLines(source, [{ barcode: "X" }, requested[1]], resolved)).toBeNull();
    expect(pinVerifiedFactoryImportLines(source, requested, [resolved[0], { index: 0, stockItemId: 11 }])).toBeNull();
    expect(pinVerifiedFactoryImportLines(source, requested, [resolved[0], { index: 1, stockItemId: 12 }])).toBeNull();
    expect(pinVerifiedFactoryImportLines(source, requested, [resolved[0], { index: 2, stockItemId: 11 }])).toBeNull();
    expect(pinVerifiedFactoryImportLines(source, requested, [resolved[0], { index: 1, stockItemId: 0 }])).toBeNull();
    expect(pinVerifiedFactoryImportLines(source, [requested[0], requested[0]], resolved)).toBeNull();
  });
});
