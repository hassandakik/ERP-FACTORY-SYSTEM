import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "@shared/loadedColumnHeaders";
import { truckHeaderKinds, truckHeaderValues } from "@/pages/git-mockup/gitTruckHeaders";
import { groupTruckRows, truckLocationRows } from "@/pages/git-mockup/truckLocationReport";
import type { EnrichedContainerApi } from "@/pages/git-mockup/types";

const row = (id: number, overrides: Partial<EnrichedContainerApi> = {}) =>
  ({
    id,
    companyName: "Zambia",
    containerNumber: "CTR-" + id,
    numberPlate: "T" + id,
    status: "Offloaded",
    supplierName: "Eurogulf",
    supplierCode: "EG",
    shopName: "Shop 9",
    trackingLocation: "MIKESE",
    ...overrides,
  }) as EnrichedContainerApi;

describe("Truck / Location shared header filters", () => {
  it("applies exact literal rules to the whole toolbar result without trimming the full truck report", () => {
    const input = [
      ...Array.from({ length: 549 }, (_, i) => row(i + 1)),
      row(550, { agent: "100%_NCA" }),
      row(551, { numberPlate: "  " }),
    ];
    const original = truckLocationRows(input, {
      truckView: "with",
      statusFilter: "Offloaded",
      shopFilter: "all",
      searchQuery: "MIKESE",
    });
    const found = applyLoadedColumnHeaders(
      original.visibleRows,
      { filters: {}, conditions: { agent: { operator: "contains", value: "%_" } } },
      truckHeaderValues,
      truckHeaderKinds
    );
    expect(found.map((r) => r.id)).toEqual([550]);
    expect(original.withTruck).toHaveLength(550);
    expect(original.noTruck.map((r) => r.id)).toEqual([551]);
  });

  it("retains natural groups and header sort inside groups, with the exact counts for both layouts", () => {
    const source = [row(3, { shopName: "Shop 10" }), row(2, { shopName: "Shop 2" }), row(1, { shopName: "Shop 2" })];
    const sorted = applyLoadedColumnHeaders(
      source,
      { filters: {}, sort: { field: "container", direction: "desc" } },
      truckHeaderValues,
      truckHeaderKinds
    );
    const groups = groupTruckRows(sorted);
    expect(groups.map((g) => [g.shop, g.count, g.supplierGroups.flatMap((s) => s.rows.map((r) => r.id))])).toEqual([
      ["Shop 2", 2, [2, 1]],
      ["Shop 10", 1, [3]],
    ]);
  });

  it("treats a blank plate as blank and shows the fallback supplier name in the facet", () => {
    const source = [
      row(1, { supplierCode: null, numberPlate: " " }),
      row(2, { supplierCode: "AJ", numberPlate: "T2" }),
    ];
    expect(loadedColumnFacet(source, { filters: {} }, truckHeaderValues, "plate", truckHeaderKinds)).toEqual([
      "T2",
      null,
    ]);
    expect(loadedColumnFacet(source, { filters: {} }, truckHeaderValues, "supplier", truckHeaderKinds)).toEqual([
      "AJ",
      "Eurogulf",
    ]);
  });
});
