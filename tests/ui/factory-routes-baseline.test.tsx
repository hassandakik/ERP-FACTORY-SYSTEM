/**
 * The Factory Phase 1 baseline (docs/factory-unification/phase-1-source-fixture.json)
 * against the running code: the access registry the app loads holds exactly the
 * recorded 62 pages with their routes, access levels, sidebar and pinned flags,
 * and the route table FactoryRoutes renders declares the recorded 152 paths.
 * Pages added since that recording are listed here by name (INTELLIGENCE_PAGES, STOCK_SUMMARY_PAGE):
 * Developers get the developer-only tools, the guarded Production Bonuses route
 * exists only for Admin and Owner without the production-targets restriction. Selected-company
 * cache keys and fail-closed action capabilities are checked as before.
 */
import { defined } from "@shared/defined";
import fs from "node:fs";
import React from "react";
import { describe, expect, it } from "vitest";
import { FACTORY_ACCESS_REGISTRY, factoryPageAllowsRole, resolveFactoryPage } from "@shared/factoryAccessRegistry";
import { factoryActionCapabilities } from "@shared/factoryActionCapabilities";
import { companyQueryKey, isCompanySessionQueryKey, isGlobalQueryKey } from "@/lib/companyQueryScope";
import { FactoryRoutes } from "@/components/FactoryRoutes";

type Fixture = {
  counts: {
    registryPages: number;
    routerDeclarations: number;
    uniqueRouterPaths: number;
    nonFactoryRouterPaths: string[];
  };
  registry: Array<{ key: string; route: string; accessLevel: string; sidebar: boolean; pinned: boolean }>;
  routerPaths: string[];
};
const fixture = JSON.parse(fs.readFileSync("docs/factory-unification/phase-1-source-fixture.json", "utf8")) as Fixture;

/** Accounting tools, chat, spreadsheet and balance repair are declared for Developers only. */
const DEVELOPER_ONLY = [
  "/factory/accounting/toolbox",
  "/factory/balance-repair",
  "/factory/accounting/open-items",
  "/factory/accounting/cash-bank",
  "/factory/accounting/monetary-fx",
  "/factory/accounting/production",
  "/factory/accounting/rentals",
  "/factory/accounting/consolidation",
  "/factory/accounting/history",
  "/factory/accounting/statements",
  "/factory/accounting/fiscal-review",
  "/factory/accounting/dashboard",
  "/factory/accounting/rollout",
  "/factory/spreadsheet",
  "/factory/chat",
];

/** Factory Intelligence (3.36.0), added after the baseline was recorded. Feature pages stay closed until switched on. */
const INTELLIGENCE_PAGES = [
  { key: "factory/owner-control-dashboard", accessLevel: "owner" },
  { key: "factory/intelligence/live-profit", accessLevel: "user" },
  { key: "factory/intelligence/expected-actual", accessLevel: "user" },
  { key: "factory/intelligence/price-simulator", accessLevel: "user" },
  { key: "factory/intelligence/stock-aging", accessLevel: "user" },
  { key: "factory/intelligence/dead-stock", accessLevel: "user" },
  { key: "factory/intelligence/production-planning", accessLevel: "user" },
  { key: "factory/intelligence/balance-control", accessLevel: "user" },
  { key: "factory/intelligence-settings", accessLevel: "owner" },
].map(({ key, accessLevel }) => ({ key, route: `/${key}`, accessLevel, sidebar: true, pinned: false }));

/** Stock Summary & Profitability shows costs, so it is for admins. It stands after Analytics in the registry. */
const STOCK_SUMMARY_PAGE = {
  ...{ key: "factory/stock-summary-profitability", route: "/factory/stock-summary-profitability" },
  ...{ accessLevel: "admin", sidebar: true, pinned: false },
};
const ADDED_PAGES = [...INTELLIGENCE_PAGES, STOCK_SUMMARY_PAGE];
const afterAnalytics = fixture.registry.findIndex((page) => page.key === "factory/analytics") + 1;
const REGISTRY = [
  ...fixture.registry.slice(0, afterAnalytics),
  STOCK_SUMMARY_PAGE,
  ...fixture.registry.slice(afterAnalytics),
  ...INTELLIGENCE_PAGES,
];

/** The recorded routes with the added ones where FactoryRoutes declares them. */
const partiesAt = fixture.routerPaths.indexOf("/factory/parties");
const netPositionAt = fixture.routerPaths.indexOf("/factory/net-position-details");
const ROUTER_PATHS = [
  ...fixture.routerPaths.slice(0, partiesAt),
  ...INTELLIGENCE_PAGES.map((page) => page.route),
  ...fixture.routerPaths.slice(partiesAt, netPositionAt),
  STOCK_SUMMARY_PAGE.route,
  ...fixture.routerPaths.slice(netPositionAt),
];

/** The `path` of every <Route> in the element tree FactoryRoutes returns. */
function routePaths(role: string, hiddenCostFields: string[] = []): string[] {
  const tree = FactoryRoutes({
    user: { id: "u1", username: "user", role },
    myAccess: { hiddenCostFields },
    factoryDefaultPage: "/factory",
  });
  const paths: string[] = [];
  const walk = (node: React.ReactNode) => {
    React.Children.forEach(node, (child) => {
      if (!React.isValidElement(child)) return;
      const props = child.props as { path?: string; children?: React.ReactNode };
      if (typeof props.path === "string") paths.push(props.path);
      else walk(props.children);
    });
  };
  walk(tree);
  return paths;
}

describe("Factory Phase 1 baseline", () => {
  it("loads exactly the recorded 62 pages and the pages added since", () => {
    const actual = FACTORY_ACCESS_REGISTRY.map((page) => ({
      key: page.key,
      route: page.route,
      accessLevel: page.accessLevel ?? "user",
      sidebar: page.sidebar === true,
      pinned: page.pinned === true,
    }));
    expect(actual).toEqual(REGISTRY);
    expect(actual).toHaveLength(fixture.counts.registryPages + ADDED_PAGES.length);
    expect(new Set(actual.map((page) => page.key)).size).toBe(actual.length);
    expect(actual.find((page) => page.key === "factory/production-bonuses")?.accessLevel).toBe("admin");
  });

  it("renders the recorded 152 and the added route paths across roles, with the developer-only tools withheld from others", () => {
    const withoutBonuses = ROUTER_PATHS.filter((path) => path !== "/factory/production-bonuses");
    // A Developer gets every recorded route except the guarded Production Bonuses.
    expect(routePaths("Developer")).toEqual(withoutBonuses);
    // An Admin gets Production Bonuses but not the developer-only tools.
    const admin = routePaths("Admin");
    expect(admin).toEqual(ROUTER_PATHS.filter((path) => !DEVELOPER_ONLY.includes(path)));
    // An Owner also loses the top-level balance repair utility.
    expect(routePaths("Owner")).toEqual(admin.filter((path) => path !== "/balance-repair"));

    const declared = new Set([...routePaths("Developer"), ...admin]);
    expect(declared.size).toBe(fixture.counts.uniqueRouterPaths + ADDED_PAGES.length);
    expect(fixture.routerPaths.filter((path) => !path.startsWith("/factory/"))).toEqual(
      fixture.counts.nonFactoryRouterPaths
    );
    for (const page of REGISTRY) expect([...declared], page.key).toContain(page.route);
    for (const path of [
      "/factory/stock-allocation",
      "/factory/stock-allocation-v3",
      "/factory/stock-allocation-v5",
      "/factory/invoicing/proformas/:id/edit",
      "/factory/stock-allocation-v5/proformas/new",
      "/factory/sales/loading/dispatch/:orderId/:dispatchId",
      "/factory/sales/loading/dispatch/:orderId/:dispatchId/report",
    ]) {
      expect(admin).toContain(path);
    }
  });

  it("declares Production Bonuses only for Admin and Owner without the targets restriction", () => {
    expect(routePaths("Owner")).toContain("/factory/production-bonuses");
    for (const role of ["Developer", "Manager", "View Only"]) {
      expect(routePaths(role), role).not.toContain("/factory/production-bonuses");
    }
    expect(routePaths("Admin", ["hide_tab_stockentry_production_targets"])).not.toContain(
      "/factory/production-bonuses"
    );

    expect(resolveFactoryPage("/factory/others?tab=comparison")?.key).toBe("factory/production-report");
    const bonuses = defined(
      resolveFactoryPage("/factory/production-bonuses"),
      "...ryPage('/factory/production-bonuses')"
    );
    expect(factoryPageAllowsRole(bonuses, "Developer")).toBe(false);
    expect(factoryPageAllowsRole(bonuses, "Admin")).toBe(true);
    expect(factoryPageAllowsRole(bonuses, "Owner")).toBe(true);
  });

  it("keeps selected-company cache keys and fail-closed action capabilities", () => {
    expect(companyQueryKey("/api/factory/my-access", 1)).not.toEqual(companyQueryKey("/api/factory/my-access", 2));
    expect(isCompanySessionQueryKey(["/api/factory/stock-allocation"])).toBe(true);
    expect(isGlobalQueryKey(["/api/user/companies"])).toBe(true);
    const viewOnly = factoryActionCapabilities({ role: "View Only", hasFactoryAccess: true });
    expect(viewOnly["dispatch.close"]).toBe(false);
    expect(viewOnly["dispatch.reopen"]).toBe(false);
    expect(factoryActionCapabilities({ role: "Developer" })["production.manage-bonuses"]).toBe(false);
  });
});
