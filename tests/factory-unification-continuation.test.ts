import { describe, expect, it } from "vitest";
import { companyQueryKey, isCompanySessionQueryKey } from "../client/src/lib/companyQueryScope";
import { factoryActionCapabilities } from "../shared/factoryActionCapabilities";

// The screens reading through these selected-company keys, and hubs and costs
// waiting for same-company access, are exercised in
// tests/ui/factory-company-scoped-queries.test.tsx.
describe("Factory Phase 2 continuation: selected-company key and capability rules", () => {
  it("isolates staff-tracking and attendance keys by company and preserves URL-first prefix", () => {
    const productionA = companyQueryKey(
      "/api/factory/staff-tracking",
      1,
      "production",
      "daily",
      "2026-11-09",
      "2026-11-09"
    );
    const productionB = companyQueryKey(
      "/api/factory/staff-tracking",
      2,
      "production",
      "daily",
      "2026-11-09",
      "2026-11-09"
    );
    expect(productionA[0]).toBe("/api/factory/staff-tracking");
    expect(productionA).not.toEqual(productionB);
    expect(companyQueryKey("/api/factory/attendance", 1, "2026-11-09")).not.toEqual(
      companyQueryKey("/api/factory/attendance", 2, "2026-11-09")
    );
    expect(isCompanySessionQueryKey(productionA)).toBe(true);
  });

  it("keeps production-bonus management fail closed until same-company access is known", () => {
    for (const role of ["Admin", "Owner", "Developer", "View Only", "Create Only"]) {
      expect(factoryActionCapabilities({ role, hasFactoryAccess: false })["production.manage-bonuses"]).toBe(false);
    }
    expect(factoryActionCapabilities({ role: "Admin", hasFactoryAccess: true })["production.manage-bonuses"]).toBe(
      true
    );
    expect(factoryActionCapabilities({ role: "Owner", hasFactoryAccess: true })["production.manage-bonuses"]).toBe(
      true
    );
    expect(factoryActionCapabilities({ role: "Developer", hasFactoryAccess: true })["production.manage-bonuses"]).toBe(
      false
    );
  });
});
