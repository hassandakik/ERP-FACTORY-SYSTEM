import { afterEach, expect, it } from "vitest";
import { pageReadContext } from "@/lib/offline/offlinePageSnapshots";
import { activateVerifiedOfflineReadScope, revokeOfflineReadScope } from "@/lib/offline/offlineReadCache";
import type { CompanyReadSnapshot } from "@/lib/companyCacheScope";

afterEach(revokeOfflineReadScope);

it("matches the same exact saved page when a new request gets a different tracing ID", () => {
  activateVerifiedOfflineReadScope({ companyId: 41, userId: "offline-reader" });
  const scope = { companyId: 41, transitioning: false } as CompanyReadSnapshot;
  const key = (id: string, url = "/api/inventory?page=1", date = "2026-12-10") =>
    pageReadContext(
      url,
      { headers: { Accept: "application/json", "X-Request-Id": id, "X-Client-Date": date } },
      scope,
      "/inventory"
    )?.representation;
  expect(key("first")).toBeDefined();
  expect(key("retry")).toBe(key("first"));
  expect(key("retry", "/api/inventory?page=2")).not.toBe(key("first"));
  expect(key("retry", "/api/inventory?page=1", "2026-12-11")).not.toBe(key("first"));
});

it("refuses a POS customer capture context for another company", () => {
  activateVerifiedOfflineReadScope({ companyId: 41, userId: "offline-reader" });
  const otherCompany = { companyId: 42, transitioning: false } as CompanyReadSnapshot;
  expect(pageReadContext("/api/pos/customers", undefined, otherCompany, "/pos-customers")).toBeNull();
});
