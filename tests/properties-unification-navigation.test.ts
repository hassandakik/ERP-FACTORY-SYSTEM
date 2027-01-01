import { describe, expect, it } from "vitest";
import {
  PROPERTIES_NAVIGATION,
  PROPERTIES_LEGACY_RENTAL_REDIRECTS,
  PROPERTIES_RENTAL_TABS,
  canNavigateProperties,
  findPropertiesNavigationEntry,
} from "../client/src/properties/config/propertiesNavigation";

const property = { companyType: "properties" as const, role: "User" };
const admin = { companyType: "properties" as const, role: "Admin" };
const developer = { companyType: "properties" as const, role: "Developer" };

describe("Phase 10 Properties navigation and legacy compatibility", () => {
  it("keeps exactly nine visible pinned workspace roots, starting with the dashboard", () => {
    const pinned = PROPERTIES_NAVIGATION.filter((entry) => entry.navigation === "pinned");
    expect(pinned.map((entry) => entry.path)).toEqual([
      "/properties/dashboard",
      "/properties/daybook",
      "/properties/transaction-journal",
      "/properties/agents",
      "/properties/global-ledger",
      "/properties/rentals",
      "/properties/accounts",
      "/properties/vouchers",
      "/properties/analytics",
    ]);
    expect(findPropertiesNavigationEntry("/properties/dashboard")?.navigation).toBe("pinned");
    expect(canNavigateProperties("/properties/dashboard", { role: "User" }, property)).toBe(true);
  });

  it("preserves all three rental tabs and every legacy replacement target", () => {
    expect(PROPERTIES_RENTAL_TABS.map((tab) => tab.value)).toEqual(["warehouses", "shops", "payments"]);
    expect(PROPERTIES_LEGACY_RENTAL_REDIRECTS).toEqual({
      "/properties/rental/warehouses": "/properties/rentals",
      "/properties/rental/shops": "/properties/rentals?tab=shops",
      "/properties/rental/payments": "/properties/rentals?tab=payments",
    });
    for (const path of Object.values(PROPERTIES_LEGACY_RENTAL_REDIRECTS)) {
      expect(findPropertiesNavigationEntry(path)).toBeDefined();
    }
  });

  it("recognizes concrete voucher and ledger URLs and does not match arbitrary prefixes", () => {
    for (const path of [
      "/properties/vouchers/123/edit",
      "/properties/voucher-detail/456",
      "/properties/ledger-monthly/12",
      "/properties/ledger-vouchers/12/2026/11",
    ]) {
      expect(canNavigateProperties(path, { currentRole: "User" }, property)).toBe(true);
    }
    for (const path of [
      "/properties/vouchers/123/edit/extra",
      "/properties/vouchers//edit",
      "/properties/ledger-monthly",
      "/properties/unknown",
      "/properties/dashboard-malicious",
      "/properties/rentals/not-a-tab",
    ]) {
      expect(findPropertiesNavigationEntry(path)).toBeUndefined();
    }
  });

  it("resolves recognized tab query URLs and tolerates benign query parameters", () => {
    expect(findPropertiesNavigationEntry("/properties/rentals?tab=shops")?.label).toBe("Shops");
    expect(findPropertiesNavigationEntry("/properties/rentals?tab=payments&from=bookmark")?.label).toBe("Payments");
    expect(findPropertiesNavigationEntry("/properties/rentals?tab=invalid")?.label).toBe("Rentals");
    expect(canNavigateProperties("/properties/rentals?tab=shops", { role: "User" }, property)).toBe(true);
    expect(
      canNavigateProperties("/properties/rentals?tab=shops", { role: "User" }, { companyType: "erp", role: "User" })
    ).toBe(false);
  });

  it("uses selected-company role for developer and admin direct links, including query URLs", () => {
    expect(canNavigateProperties("/properties/settings", { role: "Developer" }, property)).toBe(false);
    expect(canNavigateProperties("/properties/settings", { role: "User" }, admin)).toBe(true);
    expect(canNavigateProperties("/properties/accounting/open-items", { role: "Admin" }, admin)).toBe(false);
    expect(canNavigateProperties("/properties/accounting/open-items", { role: "User" }, developer)).toBe(true);
    expect(canNavigateProperties("/properties/transfer", { role: "User" }, developer)).toBe(true);
    expect(
      canNavigateProperties("/properties/my-settings", { role: "ERP Tester" }, { ...property, role: "ERP Tester" })
    ).toBe(false);
  });
});
