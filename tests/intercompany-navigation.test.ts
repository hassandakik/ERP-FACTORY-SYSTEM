import { describe, expect, it } from "vitest";
import {
  INTERCOMPANY_CANONICAL_DESTINATIONS,
  LEGACY_PROPERTIES_INTERCOMPANY_ROUTES,
  legacyErpIntercompanyPaymentDestination,
  legacyPropertiesIntercompanyDestination,
} from "../client/src/pages/intercompany/intercompanyLegacyNavigation";
import {
  PROPERTIES_NAVIGATION,
  canNavigateProperties,
  findPropertiesNavigationEntry,
  getPropertiesParentRoute,
} from "../client/src/properties/config/propertiesNavigation";
import {
  PROPERTIES_NAV_SECTIONS,
  PROPERTIES_PINNED_DEFAULTS,
  getPropertiesVisibleNavSections,
} from "../client/src/components/PropertiesSidebar";

const owner = { companyType: "properties" as const, role: "Owner" };
const viewer = { companyType: "properties" as const, role: "View Only" };
const erp = { companyType: "erp" as const, role: "Owner" };

// The retired routes are mounted in tests/ui/intercompany-legacy-routes.test.tsx, the
// embedded container workflow in tests/ui/properties-container-intercompany-workflow.test.tsx
// and the normal-voucher payments in tests/ui/normal-intercompany-voucher.test.tsx.
describe("Phase 7 retired intercompany navigation and protected compatibility", () => {
  it("keeps Properties logistics, supplier and normal voucher entry points", () => {
    for (const path of [
      "/properties/containers",
      "/properties/tracking",
      "/properties/suppliers",
      "/properties/po-import",
      "/properties/vouchers",
    ]) {
      expect(findPropertiesNavigationEntry(path)).toBeDefined();
      expect(canNavigateProperties(path, owner, owner)).toBe(true);
      expect(canNavigateProperties(path, erp, erp)).toBe(false);
    }
    // ERP-style sidebar: Tracking and Vouchers are pinned, the rest sit in groups.
    expect(PROPERTIES_PINNED_DEFAULTS.map((entry) => entry.url)).toContain("/properties/vouchers");
    expect(PROPERTIES_PINNED_DEFAULTS.map((entry) => entry.url)).toContain("/properties/tracking");
    const admin = { companyType: "properties" as const, role: "Admin" };
    expect(canNavigateProperties("/properties/stock", admin, admin)).toBe(true);
    expect(canNavigateProperties("/properties/po-import", admin, admin)).toBe(true);
    expect(canNavigateProperties("/properties/linked-trades", admin, admin)).toBe(false);
    const allItems = getPropertiesVisibleNavSections(false, true).flatMap((section) => section.items);
    for (const path of ["/properties/containers", "/properties/suppliers"]) {
      expect(allItems.some((entry) => entry.url === path)).toBe(true);
    }
    expect(allItems.some((entry) => entry.url === "/properties/po-import")).toBe(false);
    expect(
      getPropertiesVisibleNavSections(true, true)
        .flatMap((section) => section.items)
        .some((entry) => entry.url === "/properties/po-import")
    ).toBe(false);
    expect(findPropertiesNavigationEntry("/properties/po-import")?.navigation).toBe("hidden");
    expect(
      getPropertiesVisibleNavSections(false, false)
        .flatMap((section) => section.items)
        .some((entry) => entry.url === "/properties/po-import")
    ).toBe(false);
  });

  it("removes all three duplicate Properties Trading sidebar entries, including the Recent menu sources", () => {
    expect(PROPERTIES_NAV_SECTIONS.some((section) => section.label === "Trading")).toBe(false);
    const visible = getPropertiesVisibleNavSections(true, true).flatMap((section) => section.items);
    for (const legacy of Object.values(LEGACY_PROPERTIES_INTERCOMPANY_ROUTES)) {
      expect(visible.some((entry) => entry.url === legacy)).toBe(false);
      expect(PROPERTIES_PINNED_DEFAULTS.some((entry) => entry.url === legacy)).toBe(false);
      const registry = PROPERTIES_NAVIGATION.find((entry) => entry.path === legacy);
      expect(registry?.navigation).toBe("hidden");
      expect(registry?.capability).toBe("trading");
    }
  });

  it("replaces legacy Properties links with exact canonical destinations, preserving a verified physical ID", () => {
    expect(legacyPropertiesIntercompanyDestination("linked-trades")).toBe("/properties/containers");
    expect(legacyPropertiesIntercompanyDestination("intercompany-lifecycle")).toBe("/properties/containers");
    for (const screen of ["linked-trades", "intercompany-lifecycle"] as const) {
      expect(legacyPropertiesIntercompanyDestination(screen, "?containerId=432")).toBe("/properties/containers/432");
      expect(legacyPropertiesIntercompanyDestination(screen, "?physicalContainerId=432")).toBe(
        "/properties/containers/432"
      );
      expect(legacyPropertiesIntercompanyDestination(screen, "?containerId=432&physicalContainerId=432")).toBe(
        "/properties/containers/432"
      );
      for (const search of [
        "?containerId=0",
        "?containerId=-1",
        "?containerId=1.0",
        "?containerId=001",
        "?containerId=1%2F..",
        "?containerId=9007199254740992",
        "?containerId=abc",
        "?containerId=32&physicalContainerId=33",
        "?tradeId=432",
      ]) {
        expect(legacyPropertiesIntercompanyDestination(screen, search)).toBe("/properties/containers");
      }
    }
    expect(legacyPropertiesIntercompanyDestination("intercompany-payments")).toBe(
      INTERCOMPANY_CANONICAL_DESTINATIONS.propertiesVouchers
    );
    expect(legacyErpIntercompanyPaymentDestination()).toBe(INTERCOMPANY_CANONICAL_DESTINATIONS.erpVouchers);
  });

  it("retains the original trading permissions for bookmarks rather than making redirects a privilege bypass", () => {
    for (const route of Object.values(LEGACY_PROPERTIES_INTERCOMPANY_ROUTES)) {
      expect(canNavigateProperties(route, owner, owner)).toBe(true);
      expect(canNavigateProperties(route, viewer, viewer)).toBe(false);
      expect(canNavigateProperties(route, erp, erp)).toBe(false);
    }
    expect(getPropertiesParentRoute("/properties/linked-trades")).toBe("/properties/containers");
    expect(getPropertiesParentRoute("/properties/intercompany-lifecycle")).toBe("/properties/containers");
    expect(getPropertiesParentRoute("/properties/intercompany-payments")).toBe(
      INTERCOMPANY_CANONICAL_DESTINATIONS.propertiesVouchers
    );
  });
});
