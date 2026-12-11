import { describe, expect, it } from "vitest";
import { factoryActionCapabilities } from "../shared/factoryActionCapabilities";

// The Factory hubs, records and Sheets & Sacks screens reading through
// selected-company keys and waiting for same-company access are exercised in
// tests/ui/factory-company-scoped-queries.test.tsx; the review inventory runs in
// tests/factory-audit-inventory-run.test.ts.
describe("Factory Phase 2 dispatch capability matrix", () => {
  it("keeps the dispatch capability matrix fail closed regardless of UI state", () => {
    for (const role of ["View Only", "Create Only", "Admin", "Owner", "Developer"]) {
      const c = factoryActionCapabilities({ role, hasFactoryAccess: false });
      expect(c["dispatch.close"]).toBe(false);
      expect(c["dispatch.approve-discrepancy"]).toBe(false);
      expect(c["dispatch.reopen"]).toBe(false);
      expect(c["production.manage-bonuses"]).toBe(false);
    }
    expect(factoryActionCapabilities({ role: "Developer", hasFactoryAccess: true })["production.manage-bonuses"]).toBe(
      false
    );
  });
});
