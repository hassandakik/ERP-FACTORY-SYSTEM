import { describe, expect, it } from "vitest";
import {
  computeFactoryDefaultPage,
  computeFactoryGuardRedirect,
  resolvePageKey,
  type MyAccess,
} from "@/app/factoryAccessGuard";
import { FACTORY_SETTINGS_PAGES } from "@/app/factoryAccessRegistry";
import { FACTORY_TAB_REGISTRY } from "@shared/factoryPermissionCatalog";
import { FACTORY_TABS } from "@/pages/settings/users/UserManagementConstants";
import { PRESSING_OPERATOR_PAGES, withPressingOperatorTabs } from "@/pages/settings/users/PressingOperatorPresetCard";

const restrictedAccountsOnly: MyAccess = {
  fullAccess: false,
  pageKeys: ["factory/accounts"],
  hasErpAccess: true,
  hasFactoryAccess: true,
  hiddenCostFields: [],
};

describe("Pressing Operator route restrictions", () => {
  const pressingOnly: MyAccess = {
    fullAccess: false,
    pageKeys: ["factory/stock-entry"],
    hasErpAccess: false,
    hasFactoryAccess: true,
    hiddenCostFields: [
      "hide_tab_stockentry_history",
      "hide_tab_stockentry_ground_scan",
      "hide_tab_stockentry_daily_scan",
    ],
  };

  it("lands on Stock Entry and redirects unrelated Factory pages", () => {
    expect(computeFactoryDefaultPage(pressingOnly)).toBe("/factory/stock-entry");
    expect(
      computeFactoryGuardRedirect({
        isFactoryRoute: true,
        isAdminOwner: false,
        myAccess: pressingOnly,
        factorySettings: undefined,
        factoryDefaultPage: "/factory/stock-entry",
        currentLocation: "/factory/accounts",
      })
    ).toBe("/factory/stock-entry");
  });
});

describe("Factory per-user page restrictions", () => {
  it("resolves pinned and inherited Factory routes to managed page keys", () => {
    expect(resolvePageKey("/factory/accounts")).toBe("factory/accounts");
    expect(resolvePageKey("/factory/vouchers/123/edit")).toBe("factory/vouchers");
    expect(resolvePageKey("/factory/raw-stock/recalculate")).toBe("factory/raw-materials");
    expect(resolvePageKey("/factory/sales/loading/new")).toBe("factory/invoicing");
    expect(resolvePageKey("/factory/insurance")).toBe("factory/payroll-hub");
  });

  it("uses an allowed pinned page as the restricted user's landing page", () => {
    expect(computeFactoryDefaultPage(restrictedAccountsOnly)).toBe("/factory/accounts");
  });

  it("allows an assigned page and redirects an unassigned page", () => {
    expect(
      computeFactoryGuardRedirect({
        isFactoryRoute: true,
        isAdminOwner: false,
        myAccess: restrictedAccountsOnly,
        factorySettings: undefined,
        factoryDefaultPage: "/factory/accounts",
        currentLocation: "/factory/accounts",
      })
    ).toBeNull();

    expect(
      computeFactoryGuardRedirect({
        isFactoryRoute: true,
        isAdminOwner: false,
        myAccess: restrictedAccountsOnly,
        factorySettings: undefined,
        factoryDefaultPage: "/factory/accounts",
        currentLocation: "/factory/vouchers",
      })
    ).toBe("/factory/accounts");
  });

  it("allows admins to open Factory net position details instead of redirecting to the default production page", () => {
    expect(resolvePageKey("/factory/net-position-details")).toBe("factory/net-position-details");

    expect(
      computeFactoryGuardRedirect({
        isFactoryRoute: true,
        isAdminOwner: true,
        userRole: "Admin",
        myAccess: {
          fullAccess: true,
          pageKeys: [],
          hasErpAccess: true,
          hasFactoryAccess: true,
          hiddenCostFields: [],
        },
        factorySettings: undefined,
        factoryDefaultPage: "/factory/production-report",
        currentLocation: "/factory/net-position-details",
      })
    ).toBeNull();
  });

  it("default-denies unregistered Factory routes for restricted users", () => {
    expect(
      computeFactoryGuardRedirect({
        isFactoryRoute: true,
        isAdminOwner: false,
        myAccess: restrictedAccountsOnly,
        factorySettings: undefined,
        factoryDefaultPage: "/factory/accounts",
        currentLocation: "/factory/not-a-managed-page",
      })
    ).toBe("/factory/accounts");
  });
});

describe("Factory restriction catalogs", () => {
  // The Users panel wiring, tab-visibility checkboxes and sidebar filter are
  // exercised in tests/ui/factory-restriction-settings.test.tsx, and the
  // Factory users list in tests/factory-users-access-coverage.test.ts.
  it("exposes the expanded Factory page and tab catalogs", () => {
    const settingsKeys = new Set(FACTORY_SETTINGS_PAGES.map((page) => page.key));
    for (const key of [
      "factory/production-report",
      "factory/agents",
      "factory/accounts",
      "factory/vouchers",
      "factory/stock-query",
      "factory/dispatch-batches",
      "factory/production-comparison",
    ]) {
      expect(settingsKeys.has(key), key).toBe(true);
    }

    // Settings lists exactly the shared tab registry the server enforces.
    expect(FACTORY_TABS).toBe(FACTORY_TAB_REGISTRY);
    const tabKeys = new Set(FACTORY_TAB_REGISTRY.map((tab) => tab.key));
    for (const key of [
      "hide_tab_parties_customers",
      "hide_tab_payrollhub_workers",
      "hide_tab_supplier_intel_report",
      "hide_tab_production_intel_summary",
      "hide_tab_overview_production",
      "hide_invoicing_invoices_tab",
    ]) {
      expect(tabKeys.has(key), key).toBe(true);
    }
  });
});

describe("Pressing Operator preset", () => {
  it("shows Pressing Scan and Production Targets, hides the other Stock Entry tabs and keeps unrelated fields", () => {
    const hidden = withPressingOperatorTabs([
      "hide_tab_stockentry_entry",
      "hide_tab_stockentry_production_targets",
      "hide_cost_raw_material",
    ]);
    expect([...hidden].sort()).toEqual(
      [
        "hide_cost_raw_material",
        "hide_tab_stockentry_daily_scan",
        "hide_tab_stockentry_ground_scan",
        "hide_tab_stockentry_history",
      ].sort()
    );
    expect(PRESSING_OPERATOR_PAGES).toEqual(["factory/stock-entry"]);
  });
});
