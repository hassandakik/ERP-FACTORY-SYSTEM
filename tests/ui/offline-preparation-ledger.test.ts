import { describe, expect, it } from "vitest";
import { buildOfflinePreparationLedger, promotedPreparationScopes } from "@/lib/offline/offlinePreparationLedger";

describe("encrypted offline preparation ledger planning", () => {
  it("accounts for complete and explicitly unauthorized scopes without losing exact URLs", () => {
    const scopes = promotedPreparationScopes([
      {
        datasetId: "inventory",
        label: "Inventory",
        packId: "erp",
        success: true,
        count: 41,
        scope: "/api/inventory?locationId=7&pageSize=25",
        state: "complete",
      },
      {
        datasetId: "supplier-profit",
        label: "Supplier profit",
        packId: "erp",
        success: false,
        skipped: true,
        count: 0,
        error: "Not authorized for this account",
        scope: "/api/supplier-profit?fromDate=2026-12-01&toDate=2026-12-11",
        state: "skipped",
      },
    ]);
    expect(buildOfflinePreparationLedger({ companyId: 3, userId: "u1" }, scopes, 100, 200)).toMatchObject({
      basis: "offline-preparation-ledger-v1",
      companyId: 3,
      scopes: [
        { completeness: "complete", recordCount: 41, url: "/api/inventory?locationId=7&pageSize=25" },
        { completeness: "not-authorized", recordCount: 0 },
      ],
    });
  });

  it("refuses to promote a ledger that omits a failed or ambiguous requested scope", () => {
    expect(() =>
      promotedPreparationScopes([
        {
          datasetId: "inventory",
          label: "Inventory",
          packId: "erp",
          success: false,
          count: 0,
          scope: "/api/inventory",
        },
      ])
    ).toThrow("OFFLINE_PREPARATION_LEDGER_INCOMPLETE");
    expect(() =>
      promotedPreparationScopes([
        {
          datasetId: "inventory",
          label: "Inventory",
          packId: "erp",
          success: true,
          skipped: true,
          count: 0,
          scope: "/api/inventory",
        },
      ])
    ).toThrow("OFFLINE_PREPARATION_LEDGER_INCOMPLETE");
  });

  it("rejects duplicate exact scopes so two labels cannot disguise one saved response", () => {
    expect(() =>
      buildOfflinePreparationLedger(
        { companyId: 3, userId: "u1" },
        [
          { datasetId: "a", label: "A", packId: "erp", state: "complete", recordCount: 1, url: "/api/inventory" },
          { datasetId: "b", label: "B", packId: "erp", state: "complete", recordCount: 1, url: "/api/inventory" },
        ],
        100,
        200
      )
    ).toThrow("OFFLINE_PREPARATION_LEDGER_INVALID");
  });
});
