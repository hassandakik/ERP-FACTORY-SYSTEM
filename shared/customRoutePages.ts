import pageCatalog from "./permissions-v2-page-catalog.json";
import supplemental from "./custom-route-supplement.json";
import { matchPagePattern } from "./permissionPageCatalog";

/** Exact registered route patterns, not prefixes. Grouping is for display only. */
const catalogRoutes = pageCatalog.pages.flatMap((page) =>
  page.paths.map((path) => ({ path, label: page.label, area: page.area }))
);
const supplementaryRoutes = supplemental.map((path) => ({
  path,
  label: path
    .split("/")
    .filter(Boolean)
    .map((segment) => segment.replaceAll("-", " "))
    .join(" / "),
  area: path.startsWith("/factory/")
    ? "factory"
    : path.startsWith("/properties/")
      ? "properties"
      : path.startsWith("/retail")
        ? "pos_retail"
        : path.startsWith("/sp")
          ? "supplier_partner"
          : "erp",
}));
const hubTabs = [
  { host: "/stock", tabs: ["items", "query", "offload", "otw"] },
  { host: "/parties", tabs: ["suppliers", "customers", "profit-check"] },
  { host: "/inventory", tabs: ["by-location", "on-the-way", "containers"] },
] as const;
const tabRoutes = hubTabs.flatMap(({ host, tabs }) =>
  tabs.map((tab) => ({
    path: host + "?tab=" + tab,
    label: host.slice(1) + " / " + tab.replaceAll("-", " "),
    area: "erp",
  }))
);
const routes = [...catalogRoutes, ...supplementaryRoutes];
export const customRoutePages = [...routes, ...tabRoutes];
const patterns = [...new Set(routes.map((page) => page.path))];
const patternSet = new Set(customRoutePages.map((page) => page.path));

export function customHubTabAllowed(paths: readonly string[] | undefined, host: string, tab: string): boolean {
  if (paths === undefined) return true;
  return paths.includes(host) && paths.includes(host + "?tab=" + tab);
}

export function validCustomRoutePaths(paths: readonly string[]): boolean {
  return new Set(paths).size === paths.length && paths.every((path) => patternSet.has(path));
}

/** Resolve the most specific declared route before checking the allowlist.
 * A wildcard/parameter route does not authorize a more specific sibling. */
export function customRouteAllowed(paths: readonly string[] | undefined, location: string): boolean {
  if (paths === undefined) return true;
  const matches = patterns.filter((pattern) => matchPagePattern(pattern, location) !== null);
  const specificity = (pattern: string) => pattern.split("/").filter((part) => part.startsWith(":")).length;
  const minimum = Math.min(...matches.map(specificity));
  const best = matches.filter((pattern) => specificity(pattern) === minimum);
  return best.length > 0 && best.every((pattern) => paths.includes(pattern));
}

const reviewedReadTabs: Readonly<Record<string, { host: string; tab: string } | undefined>> = {
  page_stock_items: { host: "/stock", tab: "items" },
  page_stock_query: { host: "/stock", tab: "query" },
  page_suppliers: { host: "/parties", tab: "suppliers" },
  page_customers: { host: "/parties", tab: "customers" },
};

/** Shared masters are used by several screens. Only reviewed host pages are
 * eligible here. These checks are additional denials, never API grants. */
export function customMasterRouteAllowed(paths: readonly string[] | undefined, pageGrant: string): boolean {
  if (paths === undefined) return true;
  const selected = reviewedReadTabs[pageGrant];
  return selected !== undefined && customHubTabAllowed(paths, selected.host, selected.tab);
}

export function customRouteGrantError(entry: { customRoutePaths?: string[]; strictDataReads?: true }): string | null {
  if (entry.customRoutePaths === undefined) return null;
  return entry.strictDataReads && validCustomRoutePaths(entry.customRoutePaths)
    ? null
    : "Choose valid page routes and enable verified data restrictions.";
}
