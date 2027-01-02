import { describe, expect, it } from "vitest";
import { supplierGroups } from "../../client/src/pages/supplierprofitcheck/supplierGroups";

describe("Profit Check supplier choices", () => {
  it("lists each name once and keeps all distinct account IDs", () => {
    const first = { id: 2, legalName: "AL ZAYDAAN" };
    const second = { id: 5, legal_name: "  al   Zaydaan " };
    const groups = supplierGroups([
      first,
      first,
      second,
      { id: 8, code: "AJ TURKEY" },
      { id: 9, legalName: "AJ TURKEY NEW" },
    ]);
    expect(groups.map((group) => group.label)).toEqual(["AL ZAYDAAN", "AJ TURKEY", "AJ TURKEY NEW"]);
    expect(groups[0].records).toEqual([first, second]);
  });
});
