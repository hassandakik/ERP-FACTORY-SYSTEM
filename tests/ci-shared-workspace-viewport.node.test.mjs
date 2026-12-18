import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertLayout } from "../scripts/lib/responsive-workspace-metrics.mjs";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("all four workspace shells give the main content room to resize", () => {
  for (const mode of ["Erp", "Factory", "Properties", "Pos"]) {
    const shell = source(`client/src/app/${mode}Shell.tsx`);
    assert.match(shell, /flex h-full min-h-0 w-full min-w-0 overflow-hidden/);
    assert.match(shell, /flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden/);
    assert.match(shell, /flex-1 min-h-0 min-w-0 overflow-/);
    assert.match(shell, /<WorkspaceRouteBoundary/);
  }
});

test("shared viewport uses one dynamic height and accounts for mobile safe areas", () => {
  const css = source("client/src/styles/mobile/mobile-viewport.css");
  assert.match(css, /--app-viewport-height: 100vh/);
  assert.match(css, /@supports \(height: 100dvh\)/);
  assert.match(
    css,
    /--app-workspace-height: calc\(var\(--app-viewport-height\) - var\(--safe-area-top\) - var\(--safe-area-bottom\)\)/
  );
  assert.match(css, /\[data-slot="sidebar-wrapper"\]\s*\{\s*height: var\(--app-workspace-height\)/);
  assert.match(
    source("client/src/styles/foundation/index-mobile-responsive.css"),
    /height: var\(--app-viewport-height, 100vh\)/
  );
  const boundary = source("client/src/components/ui/workspace-route-boundary.tsx");
  assert.match(boundary, /"w-full min-w-0 max-w-full"/);
  assert.doesNotMatch(boundary, /min-\[1800px\]:max-w-\[1600px\]/);
});

test("browser audit detects capped content and clipped shell on wide and scaled viewports", () => {
  const fixture = {
    viewport: { width: 2560, height: 1310 },
    shell: { y: 0, height: 1310 },
    main: { y: 64, height: 1246 },
    workspace: { width: 2289 },
    availableWidth: 2289,
  };
  assert.deepEqual(assertLayout(fixture, "workspace", "wide"), []);
  assert.match(
    assertLayout({ ...fixture, workspace: { width: 1600 } }, "workspace", "capped").join(),
    /shared workspace width/
  );
  const scaled = {
    ...fixture,
    viewport: { width: 911, height: 425 },
    shell: { y: 0, height: 425 },
    main: { y: 64, height: 361 },
    workspace: { width: 848 },
    availableWidth: 848,
  };
  assert.deepEqual(assertLayout(scaled, "workspace", "scaled"), []);
  assert.match(
    assertLayout({ ...scaled, main: { y: 64, height: 450 } }, "workspace", "clipped").join(),
    /extends below/
  );
  assert.match(assertLayout({ ...scaled, shell: { y: 0, height: 500 } }, "workspace", "tall").join(), /does not fill/);
});
