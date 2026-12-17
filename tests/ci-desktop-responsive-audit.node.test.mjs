import assert from "node:assert/strict";
import test from "node:test";
import { assertDesktopSurface, desktopAuditSettings, isCanonicalWorkspaceRoute, outermostTableRegions } from "../scripts/lib/desktop-responsive-audit.mjs";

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
