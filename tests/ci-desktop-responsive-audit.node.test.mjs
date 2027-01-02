import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { focusVisibleControls } from "../scripts/lib/browser-control-focus.mjs";
import {
  assertDesktopSurface,
  desktopAuditSettings,
  desktopDestination,
  isCanonicalWorkspaceRoute,
  outermostTableRegions,
  readDesktopSurface,
} from "../scripts/lib/desktop-responsive-audit.mjs";

test("all nine desktop emulations have distinct dimensions and are explicitly not native tests", () => {
  const settings = desktopAuditSettings({ ERP_DESKTOP_AUDIT: "emulated" });
  assert.equal(settings.viewports.length, 9);
  assert.equal(new Set(settings.viewports.map((v) => v.name)).size, 9);
  assert.deepEqual([...new Set(settings.viewports.map((v) => v.deviceScaleFactor))], [1, 1.25, 1.5]);
  assert.match(settings.note, /not native Windows/);
  assert.equal(settings.launch.headless, true);
});
test("desktop audit rejects production and a native claim on an unsupported OS", () => {
  assert.throws(
    () =>
      desktopAuditSettings({
        ERP_DESKTOP_AUDIT: "emulated",
        ERP_SMOKE_BASE_URL: "https://example.com",
      }),
    /localhost/
  );
  const linux = { platform: () => "linux", release: () => "6.1", version: () => "Linux" };
  assert.throws(() => desktopAuditSettings({ ERP_DESKTOP_AUDIT: "windows10-native" }, linux), /Windows host/);
  assert.throws(
    () => desktopAuditSettings({ ERP_DESKTOP_AUDIT: "emulated", ERP_DUO_VIEWPORTS: "invalid" }),
    /Unknown desktop/
  );
});
test("failed route rendering, width caps, missing table scroll ownership and clipping are reported", () => {
  const state = {
    mainHasContent: true,
    workspaceHeight: 800,
    workspaceWidth: 2000,
    available: 2000,
    mainBottom: 950,
    viewportHeight: 950,
    tables: [{ width: 1900, scrollWidth: 2400, overflowX: "auto" }],
  };
  assert.deepEqual(assertDesktopSurface(state, "sample"), []);
  const failures = assertDesktopSurface(
    {
      ...state,
      mainHasContent: false,
      workspaceWidth: 1400,
      mainBottom: 970,
      tables: [{ width: 2100, scrollWidth: 2400, overflowX: "hidden" }],
    },
    "sample"
  );
  assert.equal(failures.length, 5);
});

test("desktop surface audit measures outer scroll owners without double-counting nested table content", () => {
  const outer = { name: "outer", parentElement: { closest: () => null } };
  const nested = { name: "nested", parentElement: { closest: () => outer } };
  const sibling = { name: "sibling", parentElement: { closest: () => null } };
  assert.deepEqual(outermostTableRegions([outer, nested, sibling]), [outer, sibling]);
});

test("legacy redirects count only when their destination is canonical in the same workspace", () => {
  const group = {
    routes: ["/", "/inventory", "/stock?tab=items"],
    parameterized: ["/containers/:id"],
  };
  assert.equal(isCanonicalWorkspaceRoute(group, "/inventory?tab=by-location"), true);
  assert.equal(isCanonicalWorkspaceRoute(group, "/containers/42"), true);
  assert.equal(isCanonicalWorkspaceRoute(group, "/factory/stock-entry"), false);
});

test("desktop measurement can be serialized into an isolated browser realm", async () => {
  const rect = { width: 800, height: 400, bottom: 400 };
  const outer = { parentElement: null, getBoundingClientRect: () => rect, scrollWidth: 900, scrollHeight: 400 };
  const nested = { ...outer, parentElement: { closest: () => outer } };
  const main = {
    clientWidth: 800,
    innerText: "Loaded stock report",
    getBoundingClientRect: () => rect,
    querySelector: () => ({ getBoundingClientRect: () => rect }),
    querySelectorAll: () => [outer, nested],
  };
  const globals = {
    document: { getElementById: () => main },
    getComputedStyle: () => ({
      visibility: "visible",
      paddingLeft: "0",
      paddingRight: "0",
      overflowX: "auto",
      overflowY: "auto",
    }),
    window: { devicePixelRatio: 1.5, screen: {}, visualViewport: { scale: 1 } },
    innerHeight: 400,
  };
  const page = {
    evaluate: (fn, arg) => vm.runInNewContext(`(${fn.toString()})(arg)`, { ...globals, arg }),
  };
  const result = await readDesktopSurface(page);
  assert.equal(result.tables.length, 1);
  assert.equal(result.workspaceWidth, 800);
  assert.equal(result.dpr, 1.5);
});

test("mobile focus is exercised without assigning a transient selector", () => {
  const document = { activeElement: null };
  class Control {
    hasAttribute() {
      return false;
    }
    getBoundingClientRect() {
      return { width: 200, height: 44 };
    }
    focus() {
      document.activeElement = this;
    }
    blur() {
      document.activeElement = null;
    }
  }
  const text = new Control();
  const scanner = new Control();
  document.querySelectorAll = () => [text];
  document.querySelector = () => scanner;
  const result = vm.runInNewContext(`(${focusVisibleControls.toString()})(selectors)`, {
    document,
    HTMLElement: Control,
    getComputedStyle: () => ({ display: "block", visibility: "visible" }),
    selectors: ["[data-testid=scan]"],
  });
  assert.equal(result.focusedTextControl, true);
  assert.equal(result.scannerFocused, true);
  assert.equal(text.id, undefined);
  assert.equal(document.activeElement, null);
});

test("the route inventory leaves out hidden and retired pages and keeps their neighbours", async () => {
  const { discoverDuoRouteInventory } = await import("../scripts/lib/iphone-duo-route-inventory.mjs");
  const { groups } = await discoverDuoRouteInventory();
  const routes = groups.flatMap((group) => [...group.static, ...group.parameterized]);
  const hidden =
    /\/(tickets|cost-centers|accounting\/toolbox|supplier-profit-reconciliation|item-market-analysis)(\/|$)/;
  assert.deepEqual(
    routes.filter((route) => hidden.test(route) || route === "/create"),
    []
  );
  for (const kept of ["/accounting/open-items", "/factory/create", "/properties/accounting/open-items", "/accounts"]) {
    assert.ok(routes.includes(kept), `${kept} must stay in the inventory`);
  }
});

test("desktop fixture routes bind every declared dynamic route to the appropriate record key", async () => {
  const { discoverDuoRouteInventory } = await import("../scripts/lib/iphone-duo-route-inventory.mjs");
  const { desktopSeededRoutes } = await import("../scripts/lib/duo-desktop-fixtures.mjs");
  const { DESKTOP_SEEDED_ROUTES, SEED_KEYS } = await import("../scripts/lib/factory-mobile-routes.mjs");
  const ids = Object.fromEntries(
    [
      "sale",
      "container",
      "account",
      "year",
      "month",
      "voucher",
      "stockItem",
      "offload",
      "supplier",
      "purchaseOrder",
      "location",
      "group",
      "product",
      "worker",
      "order",
      "dispatch",
      "batch",
      "ride",
      "customer",
      "employee",
      "proforma",
      "openingBalance",
    ].map((key, index) => [key, index + 1])
  );
  const inventory = await discoverDuoRouteInventory();
  const matches = (pattern, route) => {
    const segments = route.split("?")[0].split("/");
    const expected = pattern.split("/");
    return (
      expected.length === segments.length &&
      expected.every((segment, index) => segment.startsWith(":") || segment === segments[index])
    );
  };
  for (const group of inventory.groups) {
    const routes =
      group.workspace === "factory"
        ? DESKTOP_SEEDED_ROUTES.filter((r) => (SEED_KEYS[r.key] || [r.key]).every((key) => ids[key])).map((r) =>
            r.path(ids)
          )
        : desktopSeededRoutes(group.workspace, group.parameterized, ids);
    assert.deepEqual(
      group.parameterized.filter((pattern) => !routes.some((route) => matches(pattern, route))),
      [],
      `missing dynamic route fixture binding in ${group.workspace}`
    );
  }
  assert.deepEqual(desktopSeededRoutes("erp", ["/pos/edit/:id", "/containers/:id"], { container: 17 }), [
    "/containers/17",
  ]);
  assert.deepEqual(
    desktopSeededRoutes("erp", ["/locations/:locationId/stock-items/:stockItemId/history"], {
      location: 3,
      stockItem: 17,
    }),
    ["/locations/3/stock-items/17/history"]
  );
  assert.deepEqual(
    desktopSeededRoutes("erp", ["/locations/:locationId/stock-items/:stockItemId/history"], { location: 3 }),
    []
  );
  assert.deepEqual(desktopSeededRoutes("properties", ["/properties/voucher-detail/:voucherId"], { voucher: 9 }), [
    "/properties/voucher-detail/9",
  ]);
});

test("retired URLs require the exact workspace, edit record and tab", () => {
  for (const [workspace, prefix] of [
    ["erp", ""],
    ["properties", "/properties"],
    ["factory", "/factory"],
  ]) {
    const base = prefix + "/vouchers";
    const destination = base + "?edit=42&tab=journal&from=daybook";
    assert.equal(desktopDestination(workspace, base + "/42/edit"), destination);
    assert.equal(desktopDestination(workspace, destination), destination);
  }
  assert.equal(desktopDestination("factory", "/vouchers/42/edit"), "/vouchers/42/edit");
  assert.equal(desktopDestination("erp", "/stock-items/1/history"), "/stock-items/1/history");
  assert.equal(desktopDestination("erp", "/stock-items"), "/stock?tab=items");
  assert.equal(desktopDestination("pos", "/pos-settings"), "/my-settings");
});
