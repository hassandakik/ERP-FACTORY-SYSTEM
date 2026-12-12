import { describe, expect, it } from "vitest";
import { LEGACY_RAW_READ_CACHE_STORES } from "@/lib/dbHelpers";
describe("offline read cache v12 invalidation", () => {
  it("clears legacy raw reads without touching journals or replay records", () => {
    expect(LEGACY_RAW_READ_CACHE_STORES).toEqual(
      expect.arrayContaining([
        "offlineReadSnapshots",
        "offlineReadGrants",
        "offlineColdStartTickets",
        "inventoryByLocation",
        "suppliers",
        "customers",
      ])
    );
    for (const preserved of ["syncQueue", "offlineOperations", "browserOperations", "legacyRecoveryEntries"])
      expect(LEGACY_RAW_READ_CACHE_STORES).not.toContain(preserved);
  });
});
