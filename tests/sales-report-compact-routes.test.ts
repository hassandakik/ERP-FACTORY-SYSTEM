import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import { readModuleFamily } from "../scripts/lib/readModuleFamily.mjs";

/**
 * The Sales Report pages request compact SQL-aggregated routes. A compact route
 * that exists but is never mounted is fatal in a production build: the request
 * falls through to the SPA index.html fallback, the summary fetch rejects, and
 * the page shows "Sales report unavailable".
 *
 * These tests therefore take the URLs the client pages fetch and require the
 * registry the server mounts to serve them. (The compact form used to be applied
 * by a build-time rewrite; it is now the committed source.)
 */

const repoRoot = path.resolve(__dirname, "..");
const read = (relativePath: string) => readFileSync(path.join(repoRoot, relativePath), "utf8");

const REGISTER_RE = /import\s*\{([^}]*)\}\s*from\s*"\.\/([^"]+)"/g;
const APP_ROUTE_RE = /app\s*\.\s*(?:get|post|put|patch|delete|all|use)\s*\(\s*"([^"]+)"/g;

/**
 * Files whose routes actually reach the mounted Express app: a module counts only
 * when the registry *invokes* its registration function, not merely imports it.
 */
function mountedRouteFiles(entryRelative: string, seen = new Set<string>()): string[] {
  const normalized = entryRelative.replace(/\.tsx?$/, "");
  const candidates = [`${normalized}.ts`, `${normalized}/index.ts`].map((rel) => path.join(repoRoot, rel));
  const existing = candidates.find((abs) => {
    try {
      readFileSync(abs);
      return true;
    } catch {
      return false;
    }
  });
  if (!existing) return [];
  const repoRelative = path.relative(repoRoot, existing).split(path.sep).join("/");
  if (seen.has(repoRelative)) return [];
  seen.add(repoRelative);

  const source = read(repoRelative);

  const importedFrom = new Map<string, string>();
  for (const match of source.matchAll(REGISTER_RE)) {
    for (const specifier of match[1]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)) {
      importedFrom.set(specifier, match[2]);
    }
  }

  const invoked = new Set<string>();
  for (const match of source.matchAll(/\b(register\w+)\s*\(\s*app\s*\)/g)) invoked.add(match[1]);

  const base = path.posix.dirname(repoRelative);
  const nested: string[] = [];
  for (const name of invoked) {
    const module = importedFrom.get(name);
    // No import to follow means the function is declared in this same file.
    if (module) nested.push(...mountedRouteFiles(path.posix.join(base, module), seen));
  }
  return [repoRelative, ...nested];
}

function registeredPaths(files: string[]): Set<string> {
  const out = new Set<string>();
  for (const file of files) {
    for (const match of read(file).matchAll(APP_ROUTE_RE)) out.add(match[1]);
  }
  return out;
}

function parseTsx(code: string): ts.SourceFile {
  return ts.createSourceFile("page.tsx", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

/** Every name bound by a variable/function/import declaration (destructuring included). */
function declaredBindings(code: string): Set<string> {
  const names = new Set<string>();
  const bind = (name: ts.BindingName) => {
    if (ts.isIdentifier(name)) names.add(name.text);
    else for (const element of name.elements) if (!ts.isOmittedExpression(element)) bind(element.name);
  };
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) bind(node.name);
    else if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name) names.add(node.name.text);
    else if (ts.isImportClause(node) && node.name) names.add(node.name.text);
    else if (ts.isImportSpecifier(node) || ts.isNamespaceImport(node)) names.add(node.name.text);
    ts.forEachChild(node, visit);
  };
  visit(parseTsx(code));
  return names;
}

/** Identifiers read as values (property names and declaration names excluded). */
function referencedIdentifiers(code: string): Set<string> {
  const names = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      const isPropertyName =
        (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
        (ts.isPropertyAssignment(parent) && parent.name === node) ||
        (ts.isBindingElement(parent) && parent.propertyName === node);
      const isDeclarationName =
        (ts.isVariableDeclaration(parent) || ts.isBindingElement(parent) || ts.isParameter(parent)) &&
        parent.name === node;
      if (!isPropertyName && !isDeclarationName) names.add(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(parseTsx(code));
  return names;
}

/** Sales-report URLs the built Sales Report pages fetch (raw lines included). */
function clientRequestedSalesReportUrls(): string[] {
  // Split pages keep part of their source in extracted siblings.
  const family = (relativePath: string) => readModuleFamily(path.join(repoRoot, relativePath));
  const pageSources: Array<[string, string]> = [
    [
      "client/src/pages/sales-report/SalesReportLegacy.tsx",
      family("client/src/pages/sales-report/SalesReportLegacy.tsx"),
    ],
    [
      "client/src/pages/salesreportdetail/useSalesReportDetailModel.ts",
      family("client/src/pages/salesreportdetail/useSalesReportDetailModel.ts"),
    ],
    [
      "client/src/pages/sales-report-comparison/SalesReportComparison.tsx",
      family("client/src/pages/sales-report-comparison/SalesReportComparison.tsx"),
    ],
  ];

  const urls = new Set<string>();
  for (const [, source] of pageSources) {
    for (const match of source.matchAll(/["'`](\/api\/[a-z0-9\-/]+)/gi)) {
      if (match[1].includes("sales-report")) urls.add(match[1]);
    }
  }
  return [...urls].sort();
}

describe("compact sales-report routes are mounted by the live registry", () => {
  const statsRegistryImport = read("server/routes/applicationRoutes.ts").match(
    /import\s*\{\s*registerStatsRoutes\s*\}\s*from\s*"\.\/([^"]+)"/
  )?.[1];

  it("the application mounts exactly one stats registry", () => {
    expect(statsRegistryImport, "applicationRoutes.ts must import registerStatsRoutes").toBeTruthy();
  });

  it("every sales-report URL the built client fetches is registered by that registry", () => {
    expect(statsRegistryImport).toBeTruthy();
    const mounted = mountedRouteFiles(`server/routes/${statsRegistryImport}`);
    const registered = registeredPaths(mounted);
    const requested = clientRequestedSalesReportUrls();

    // Sanity: the pages must be requesting the compact routes at all, and the
    // mount graph must be resolving real files.
    expect(requested.length).toBeGreaterThan(3);
    expect(registered.size).toBeGreaterThan(10);

    const missing = requested.filter((url) => !registered.has(url));
    expect(missing, `unmounted sales-report endpoints: ${missing.join(", ")}`).toEqual([]);
  });

  it("keeps the automatic COGS reconciliation query and its bindings in the built Sales Report", () => {
    const file = "client/src/pages/sales-report/SalesReportLegacy.tsx";
    // The page is split across its module family.
    const source = readModuleFamily(path.join(repoRoot, file));

    // The page still requests the reconciliation endpoint...
    expect(clientRequestedSalesReportUrls()).toEqual(expect.arrayContaining(["/api/sales-report/cogs-reconciliation"]));

    // ...and still declares and reads the bindings that render it.
    const bindings = declaredBindings(source);
    const references = referencedIdentifiers(source);
    for (const name of ["isAllTimeReconciliationView", "cogsReconciliation", "displayedCostProfit"]) {
      expect(bindings.has(name), `${name} must stay declared`).toBe(true);
      expect(references.has(name), `${name} must stay in use`).toBe(true);
    }
  });

  it("registers the compact summary routes before the legacy raw report route", () => {
    const registry = read(`server/routes/${statsRegistryImport}.ts`);
    const compact = registry.indexOf("registerSalesReportBandwidthRoutes(app)");
    const raw = registry.indexOf("registerStatsDataRoutes(app)");
    expect(compact).toBeGreaterThan(-1);
    expect(raw).toBeGreaterThan(-1);
    expect(compact).toBeLessThan(raw);
  });

  it("keeps a single registration list for the stats folder", () => {
    // A second `registerStatsRoutes` in server/routes/stats/ is what allowed the
    // compact routes to be "registered" in a file nothing imports. The folder
    // barrel that once held that copy was removed in the dead-code cleanup.
    expect(existsSync(path.join(repoRoot, "server/routes/stats/index.ts"))).toBe(false);
  });
});
