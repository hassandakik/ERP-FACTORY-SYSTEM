import { describe, expect, it } from "vitest";
import {
  createHmdCurrentStateSourceBindings,
  HMD_CURRENT_STATE_REPORT_SOURCES,
} from "../server/services/hmdConnector/reportSourceBindings";

describe("HMD canonical current-state source bindings", () => {
  it("exposes the reviewed domain batch with closed bounded contracts", () => {
    const bindings = createHmdCurrentStateSourceBindings({
      erpCommit: "e".repeat(40),
      principalUserId: "synthetic-user",
    });
    expect(bindings).toHaveLength(14);
    expect(bindings.map((binding) => binding.name)).toHaveLength(new Set(bindings.map((binding) => binding.name)).size);
    expect(bindings.map((binding) => binding.resource)).toEqual(
      expect.arrayContaining([
        "inventory.items",
        "purchasing.supplier_partner",
        "logistics.erp",
        "retail.sales",
        "properties.contracts",
        "factory.bales",
      ])
    );
    for (const binding of bindings) {
      expect(binding.querySchema.additionalProperties).toBe(false);
      expect(binding.rowSchema.additionalProperties).toBe(false);
      expect(binding.reviewId).toContain("eeeeeeeeeeee");
    }
    expect(HMD_CURRENT_STATE_REPORT_SOURCES).toHaveLength(14);
  });

  it("rejects invalid revisions, principals, duplicates and period sources", () => {
    expect(() => createHmdCurrentStateSourceBindings({ erpCommit: "main", principalUserId: "x" })).toThrow();
    expect(() => createHmdCurrentStateSourceBindings({ erpCommit: "e".repeat(40), principalUserId: "" })).toThrow();
    expect(() =>
      createHmdCurrentStateSourceBindings({
        erpCommit: "e".repeat(40),
        principalUserId: "x",
        sources: ["stock-item-master", "stock-item-master"],
      })
    ).toThrow();
  });
});
