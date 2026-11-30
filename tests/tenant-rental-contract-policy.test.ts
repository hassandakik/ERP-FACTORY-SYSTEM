import { describe, expect, it, vi } from "vitest";
import {
  linkedTenantContractFilter,
  mergeTenantRentalContracts,
  ownedTenantShopContractFilter,
} from "../server/services/rental/tenantRentalContractPolicy";

vi.mock("@shared/schema", () => ({
  propertyContracts: {
    companyId: "company",
    module: "module",
    status: "status",
    linkedCompanyId: "linked_company",
  },
  propertyUnits: { unitType: "unit_type" },
}));
vi.mock("drizzle-orm", () => ({
  eq: (column: string, value: unknown) => ({ column, value }),
  and: (...conditions: unknown[]) => conditions,
}));

describe("shared tenant rental contract selection", () => {
  it("keeps owned active shops separate from linked leases of any unit type", () => {
    expect(ownedTenantShopContractFilter(12, "ERP")).toEqual([
      { column: "company", value: 12 },
      { column: "module", value: "ERP" },
      { column: "status", value: "ACTIVE" },
      { column: "unit_type", value: "SHOP" },
    ]);
    expect(linkedTenantContractFilter(12)).toEqual([
      { column: "linked_company", value: 12 },
      { column: "status", value: "ACTIVE" },
    ]);
  });

  it("deduplicates without changing existing first/last projection precedence", () => {
    const owned = [
      { id: 1, source: "owned" },
      { id: 2, source: "owned" },
    ];
    const linked = [
      { id: 2, source: "linked" },
      { id: 3, source: "linked" },
    ];
    expect(mergeTenantRentalContracts(owned, linked, "first")).toEqual([owned[0], owned[1], linked[1]]);
    expect(mergeTenantRentalContracts(owned, linked, "last")).toEqual([owned[0], linked[0], linked[1]]);
    expect(owned).toHaveLength(2);
    expect(linked).toHaveLength(2);
  });
});
