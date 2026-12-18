import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { FEATURE_KEYS, FEATURE_PAGE_INFO, FEATURE_ROUTES, ROUTE_TO_FEATURE } from "@shared/schema";
import * as catalog from "@shared/erpFeatureCatalog";
import { getErpRouteFeatureKeys } from "@shared/erpRouteAccess";
import { defined } from "@shared/defined";

const ROOT = resolve(import.meta.dirname, "..");

/** Relative value imports (type-only imports are erased by the bundler). */
function relativeValueImports(file: string): string[] {
  const source = readFileSync(file, "utf8");
  const specifiers: string[] = [];
  for (const match of source.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+"(\.[^"]+)";/gm)) {
    specifiers.push(match[1]);
  }
  return specifiers.map((specifier) => {
    const base = resolve(dirname(file), specifier);
    const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`];
    return candidates.find((candidate) => existsSync(candidate) && candidate.match(/\.tsx?$/)) ?? base;
  });
}

function staticClosure(entry: string): Set<string> {
  const seen = new Set<string>([entry]);
  const stack = [entry];
  while (stack.length > 0) {
    for (const dependency of relativeValueImports(defined(stack.pop(), "stack.pop()"))) {
      if (!seen.has(dependency) && existsSync(dependency)) {
        seen.add(dependency);
        stack.push(dependency);
      }
    }
  }
  return seen;
}

// The client sidebar and route guards import these modules. Reaching
// shared/schema from them ships the whole Drizzle schema to every browser.
describe("ERP route access stays free of the database schema", () => {
  it.each(["shared/erpRouteAccess.ts", "shared/erpNavigationPolicy.ts"])("%s does not reach shared/schema", (file) => {
    const reached = [...staticClosure(resolve(ROOT, file))].map((path) => path.slice(ROOT.length + 1));
    expect(reached.filter((path) => path === "shared/schema.ts" || path.startsWith("shared/schema/"))).toEqual([]);
  });

  it("re-exports the same feature catalog through shared/schema", () => {
    expect(catalog.FEATURE_KEYS).toBe(FEATURE_KEYS);
    expect(catalog.FEATURE_PAGE_INFO).toBe(FEATURE_PAGE_INFO);
    expect(catalog.FEATURE_ROUTES).toBe(FEATURE_ROUTES);
    expect(catalog.ROUTE_TO_FEATURE).toBe(ROUTE_TO_FEATURE);
  });

  it("still maps ERP routes to their page features", () => {
    expect(getErpRouteFeatureKeys("/stock-items?tab=1")).toEqual(["stock_items"]);
    expect(getErpRouteFeatureKeys("/parties")).toEqual(["suppliers", "customers"]);
    expect(getErpRouteFeatureKeys("/unknown")).toEqual([]);
  });
});
