import { describe, expect, it } from "vitest";
import { stockQueryDirectoryContract } from "@shared/stockQueryDirectoryHeaders";

describe("Stock Query directory header contract", () => {
  it("allows only the three redacted displayed fields", () => {
    expect(
      stockQueryDirectoryContract.parse(
        JSON.stringify({
          filters: { status: { mode: "include", values: ["Active"] } },
          conditions: { code: { operator: "contains", value: "%_\\" } },
          sort: { field: "name", direction: "desc" },
        })
      )
    ).not.toBeNull();
    for (const field of ["openingRate", "openingValue", "sellingPrice", "companyId", "locationId"]) {
      expect(
        stockQueryDirectoryContract.parse(JSON.stringify({ filters: {}, sort: { field, direction: "asc" } }))
      ).toBeNull();
    }
  });
});
