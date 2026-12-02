import { dirname, relative, resolve } from "node:path";

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { WorkspaceConsistencyBoundary } from "@/components/ui/workspace-route-boundary";
import { readFileSync } from "node:fs";

/**
 * Phase 1 contract for the critical legacy master/detail flows (Agents, Account Groups, Chat):
 * the pages carry their phone stacking as `max-md:` classes, checked on the rendered pages in
 * tests/ui/mobile-layout-rendered.test.tsx; here the workspace route marker and the shared
 * stylesheets (checked only for what they must or must not contain).
 */
/** A stylesheet with its relative @import files inlined, as the bundler sees it. */
function stylesheetWithImports(path: string): string {
  const absolute = resolve(process.cwd(), path);
  return readFileSync(absolute, "utf8").replace(/@import\s+["'](\.{1,2}\/[^"']+\.css)["'];?/g, (_match, file: string) =>
    stylesheetWithImports(relative(process.cwd(), resolve(dirname(absolute), file)))
  );
}
const source = stylesheetWithImports;

afterEach(cleanup);

describe("Mobile repair Phase 1 critical flows", () => {
  it("marks each workspace route so page-level layout can key off a stable attribute", () => {
    render(
      <WorkspaceConsistencyBoundary routeKey="/agents">
        <p>page</p>
      </WorkspaceConsistencyBoundary>
    );
    expect(screen.getByText("page").closest("[data-workspace-route]")).toHaveAttribute(
      "data-workspace-route",
      "/agents"
    );
  });

  it("keeps the shared mobile stylesheet free of page layout and class-string selectors", () => {
    const compat = source("client/src/styles/mobile/mobile-browser-compat.css");
    const withoutComments = compat.replace(/\/\*[\s\S]*?\*\//g, "");

    // Page layout lives on the pages; the shared stylesheet never names a route.
    expect(withoutComments).not.toContain("[data-workspace-route");
    expect(withoutComments).not.toContain("chat-page");
    // No substring matches on Tailwind class strings, and nothing outside the documented
    // Firefox 110+ baseline (no :has()).
    expect(withoutComments).not.toContain("[class*=");
    expect(withoutComments).not.toContain(":has(");
    expect(compat).toContain("documented Firefox 110+ baseline");
  });

  it("makes hover-hidden row actions visible to coarse pointers through the touch variant", () => {
    const css = source("client/src/index.css");

    // A custom variant with a doubled selector, so it out-ranks width variants on the same element.
    expect(css).toContain("@custom-variant touch {");
    expect(css).toContain("@media (hover: none) and (pointer: coarse) {\n    &:is(&) {");
    // Rows using it (Raw Stock actions) are rendered in tests/ui/mobile-layout-rendered.test.tsx.
  });
});
