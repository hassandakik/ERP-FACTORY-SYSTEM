import { describe, expect, it } from "vitest";

import { functionDefinition, hasColumn } from "./helpers/schemaManifest";

// Which implementation the facade routes to is exercised by the exact-apply,
// apply-behaviour and routes-v4 suites; registration order by the route manifest;
// the prepared-request freeze by the client-freeze and V8 readiness suites.
describe("Historical Replay final wiring", () => {
  it("ships the schema migration and database-boundary ownership guard", () => {
    expect(hasColumn("factory_mix_batch_sources", "inventory_supplier_id")).toBe(true);
    expect(hasColumn("factory_raw_material_adjustments", "valuation_basis")).toBe(true);
    expect(functionDefinition("factory_resolve_mix_source_inventory_supplier")).toContain(
      "INVENTORY_SUPPLIER_UNRESOLVED"
    );
  });
});
