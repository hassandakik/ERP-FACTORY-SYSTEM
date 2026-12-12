import { describe, expect, it } from "vitest";
import { matchLinkedProductPair, type ProductIdentity } from "./linkedProductPair";

const product = (id: number, companyId: number, attrs: Partial<ProductIdentity> = {}): ProductIdentity => ({
  id,
  companyId,
  code: "MJS100",
  name: "MJS SAMPLE",
  uom: "BALE",
  active: true,
  deletedAt: null,
  ...attrs,
});
const members = { source: 1, destination: 2 };
const before = [product(11, 1), product(21, 2)] as const;
const source = product(12, 1, { code: "MJS200" });
const destination = product(22, 2, { code: "MJS200" });

describe("linked PO product identity", () => {
  it("returns the same company-owned pair starting on either side", () => {
    expect(matchLinkedProductPair(members, before, 1, 12, [source, destination])).toEqual({ source, destination });
    expect(matchLinkedProductPair(members, before, 2, 22, [source, destination])).toEqual({ source, destination });
  });

  it("rejects foreign, missing, ambiguous, inactive and incompatible product identities", () => {
    expect(matchLinkedProductPair(members, before, 3, 12, [source, destination])).toBeNull();
    expect(matchLinkedProductPair(members, before, 1, 22, [source, destination])).toBeNull();
    expect(matchLinkedProductPair(members, before, 1, 12, [source])).toBeNull();
    expect(
      matchLinkedProductPair(members, before, 1, 12, [source, destination, { ...destination, id: 23 }])
    ).toBeNull();
    expect(matchLinkedProductPair(members, before, 1, 12, [source, { ...destination, active: false }])).toBeNull();
    expect(
      matchLinkedProductPair(members, before, 1, 12, [source, { ...destination, name: "Different product" }])
    ).toBeNull();
    expect(matchLinkedProductPair(members, before, 1, 12, [source, { ...destination, uom: "KG" }])).toBeNull();
    expect(
      matchLinkedProductPair(members, before, 1, 12, [
        { ...source, uom: "KG" },
        { ...destination, uom: "KG" },
      ])
    ).toBeNull();
  });
});
