import { describe, expect, it } from "vitest";
import { offlineSeedReads } from "@/lib/offline/offlineBackgroundCatalog";

describe("automatic offline financial seeds", () => {
  it("adds one bounded canonical Net Profit statement for a valid ERP business date", () => {
    const seeds = offlineSeedReads("erp", "Owner", "2026-12-14");
    expect(seeds).toContainEqual({
      page: "/net-profit-report",
      url: "/api/reports/net-profit-statement?startDate=2026-12-14&endDate=2026-12-14",
    });
    expect(seeds.filter((seed) => seed.url.startsWith("/api/reports/net-profit-statement"))).toHaveLength(1);
    expect(seeds).toContainEqual({
      page: "/vouchers",
      url: "/api/offline-reports/voucher-history?startDate=2026-12-14&endDate=2026-12-14",
    });
    expect(seeds.filter((seed) => seed.url.startsWith("/api/offline-reports/voucher-history"))).toHaveLength(1);
  });

  it("does not invent a financial date when the business date is absent or invalid", () => {
    for (const value of [undefined, "2026-02-30", "2026-2-03", "not-a-date"]) {
      expect(
        offlineSeedReads("erp", "Owner", value).some((seed) =>
          seed.url.startsWith("/api/reports/net-profit-statement")
        )
      ).toBe(false);
      expect(
        offlineSeedReads("erp", "Owner", value).some((seed) =>
          seed.url.startsWith("/api/offline-reports/voucher-history")
        )
      ).toBe(false);
    }
  });

  it("never enrolls the company-wide statement for a POS actor", () => {
    expect(
      offlineSeedReads("erp", "POS", "2026-12-14").some((seed) =>
        seed.url.startsWith("/api/reports/net-profit-statement")
      )
    ).toBe(false);
    expect(
      offlineSeedReads("erp", "POS", "2026-12-14").some((seed) =>
        seed.url.startsWith("/api/offline-reports/voucher-history")
      )
    ).toBe(false);
  });

  it("does not auto-prepare company-wide customer balances for a location-bound POS actor", () => {
    expect(
      offlineSeedReads("erp", "POS", "2026-12-14").some(
        (seed) => seed.url === "/api/pos/customers"
      )
    ).toBe(false);
  });
});
