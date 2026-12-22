#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { readModuleFamily } from "./lib/readModuleFamily.mjs";

const ROOT = process.cwd();

async function read(relativePath) {
  return readModuleFamily(path.join(ROOT, relativePath));
}

const [
  routes,
  statsRegistry,
  applicationRoutes,
  client,
  salesReport,
  salesDetail,
  salesComparison,
  orphanedRecords,
  queryClient,
  reportAccess,
  comparisonRoute,
  comparisonService,
] = await Promise.all([
  read("server/routes/stats/salesReportBandwidthRoutes.ts"),
  read("server/routes/stats/statsRoutes.ts"),
  read("server/routes/applicationRoutes.ts"),
  read("client/src/lib/salesReportBandwidthClient.ts"),
  read("client/src/pages/sales-report/SalesReportLegacy.tsx"),
  read("client/src/pages/salesreportdetail/useSalesReportDetailModel.ts"),
  read("client/src/pages/sales-report-comparison/SalesReportComparison.tsx"),
  read("client/src/pages/orphaned-records/OrphanedRecords.tsx"),
  read("client/src/lib/queryClientGetQueryFn.ts"),
  read("server/services/security/filterReportReadAccess.ts"),
  read("server/routes/stats/salesComparisonRows.ts"),
  read("server/services/analytics/salesComparison.ts"),
]);

assert.match(routes, /\/api\/sales-report\/summary/, "current-company compact summary route is required");
assert.match(
  routes,
  /\/api\/dashboard\/sales-report-all\/summary/,
  "all-company compact summary route is required"
);
assert.match(
  comparisonRoute,
  /\/api\/dashboard\/sales-report-comparison/,
  "compact company-comparison route is required"
);
assert.match(routes, /GROUP BY \$\{dateKey\}/, "main report aggregation must happen in SQL");
assert.match(
  comparisonService,
  /COALESCE\(SUM\(COALESCE\(sales\.total_sales/,
  "summary totals must be calculated server-side with null-safe aggregation"
);
// Both aggregate routes must derive their database scope from independently
// authorized company memberships, not the caller's requested company filter.
assert.match(reportAccess, /getAccessibleCompanyIds\(context\.userId\)/, "analytics authorization must resolve company memberships");
assert.match(reportAccess, /canAccess\(target\.role, "mod_analytics", map\)/, "each company must authorize analytics");
assert.match(reportAccess, /financial && !reportFinancialFieldsAllowed/, "each company must authorize financial fields");
assert.match(comparisonRoute, /authorizedWholeCompanyAnalyticsIds\(req, true\)/, "company selection must require financial analytics access");
assert.match(comparisonRoute, /\.filter\(\(company\) => accessibleSet\.has\(company\.id\)\)/, "company options must be limited to authorized IDs");
for (const [endpoint, source, scope] of [
  [
    "/api/dashboard/sales-report-all/summary",
    routes,
    /createTenantDatabaseScope\(primaryCompanyId, authorizedIds, "authorized-companies"\)/,
  ],
  [
    "/api/dashboard/sales-report-comparison",
    comparisonRoute,
    /loadComparisonRows\(selectedCompanies, period, primaryCompanyId, authorizedIds\)/,
  ],
]) {
  // Formatting may wrap the path onto the line after `app.get(`.
  const start = source.search(new RegExp("app\\.get\\(\\s*\"" + endpoint.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&") + "\""));
  assert.ok(start >= 0, "missing " + endpoint);
  const next = source.indexOf("\n  app.get(", start + 1);
  const handler = source.slice(start, next < 0 ? source.length : next);
  assert.match(handler, /requireErpFinancialReportAccess\(req, res, "sales", true\)/, endpoint + " must authorize company-wide sales access");
  assert.match(handler, /const accessibleCompanies = await getAccessibleCompanies\(req\)/, endpoint + " must resolve accessible companies");
  assert.match(handler, /filterCompaniesByCodes\(accessibleCompanies, req\.query\.companyFilter\)/, endpoint + " must restrict requested companies");
  assert.match(handler, /const authorizedIds = accessibleCompanies\.map\(\(company\) => company\.id\)/, endpoint + " must derive scope from authorized companies");
  assert.match(handler, scope, endpoint + " must retain tenant database scope");
}
assert.match(
  comparisonService,
  /createTenantDatabaseScope\(primaryCompanyId, authorizedIds, "authorized-companies"\),\s*\(\) => buildComparisonRows\(/,
  "company comparison rows must be read inside the tenant database scope"
);

assert.match(routes, /stockGroupNames/, "all-company stock groups must filter by cross-company names");

// The compact endpoints must be mounted by the registry the server actually
// uses. A barrel that nothing imports can hold a perfectly ordered list and
// still 404 every report: the SPA fallback then answers the API request with
// index.html and the page only shows "Sales report unavailable".
assert.match(
  applicationRoutes,
  /import\s*\{\s*registerStatsRoutes\s*\}\s*from\s*"\.\/stats\/statsRoutes"/,
  "the application must mount server/routes/stats/statsRoutes.ts, the registry this check reads"
);
assert.match(
  statsRegistry,
  /import\s*\{[^}]*registerSalesReportBandwidthRoutes[^}]*\}\s*from\s*"\.\/salesReportBandwidthRoutes"/,
  "the mounted stats registry must import the compact Sales Report route module"
);
assert.ok(
  statsRegistry.indexOf("registerSalesReportBandwidthRoutes(app)") > -1,
  "the mounted stats registry must invoke registerSalesReportBandwidthRoutes(app)"
);
assert.ok(
  statsRegistry.indexOf("registerSalesReportBandwidthRoutes(app)") <
    statsRegistry.indexOf("registerStatsDataRoutes(app)"),
  "compact Sales Report routes must register before legacy raw routes"
);
assert.equal(
  await fs.access(path.join(ROOT, "server/routes/stats/index.ts")).then(
    () => true,
    () => false
  ),
  false,
  "server/routes/stats/index.ts must not return as a second registration list that can drift from the mounted one"
);

assert.match(client, /fetchSalesReportSummary/, "compact summary client is required");
assert.match(client, /fetchSalesReportRows/, "explicit raw-row fetch helper is required for export");

// The compact Sales Report is plain source. It used to be produced at build
// time by build/viteSalesReportBandwidthPlugin.ts and
// build/viteSalesReportInvalidationPlugin.ts; these markers pin the same result.
assert.match(salesReport, /\/api\/sales-report\/summary/, "main Sales Report must use the compact summary endpoint");
assert.match(
  salesReport,
  /\/api\/dashboard\/sales-report-all\/summary/,
  "multi-company Sales Report must use the compact summary endpoint"
);
assert.match(
  salesReport,
  /fetchSalesReportRows\(isMultiCompanyMode \? multiCompanyRawUrl : singleCompanyRawUrl\)/,
  "raw sales rows must be fetched only by the explicit export path"
);
assert.match(salesReport, /debouncedSearchTerm/, "search must be debounced before server requests");
assert.match(salesReport, /isError: isErrorSingle/, "compact main report must preserve current error and retry state");
assert.match(
  salesComparison,
  /\/api\/dashboard\/sales-report-comparison\?\$\{queryString\}/,
  "comparison filters must be encoded into the compact comparison URL"
);
assert.match(
  salesDetail,
  /if \(allCompanies && stockGroupName\) queryParams\.append\("stockGroupName", stockGroupName\);/,
  "all-company drill-down must preserve stock-group scope by name"
);
assert.match(
  orphanedRecords,
  /key\.startsWith\("\/api\/sales-report"\)/,
  "Sales Report writes must invalidate current-company raw and compact keys"
);
assert.match(
  orphanedRecords,
  /key\.startsWith\("\/api\/dashboard\/sales-report"\)/,
  "Sales Report writes must invalidate all-company summary/comparison keys"
);
assert.doesNotMatch(
  orphanedRecords,
  /invalidateQueries\(\{ queryKey: \["\/api\/sales-report"\] \}\)/,
  "Sales Report writes must not use the narrow legacy invalidation"
);
assert.match(
  queryClient,
  /readApiJson\(queryKey\[0\] as string/,
  "verification assumes the global query function fetches the first key element"
);

console.log(
  JSON.stringify(
    {
      ok: true,
      phase: 3,
      area: "sales-report-bandwidth",
      checks: [
        "compact routes mounted by the stats registry the server uses",
        "server-side current-company summary aggregation",
        "server-side all-company summary aggregation",
        "server-side product/company comparison aggregation",
        "company access boundaries",
        "production-default compact main-list activation",
        "server-side filter adoption and search debounce",
        "raw rows isolated to drill-down/export",
        "comparison query URL filter correctness",
        "refactored all-company stock-group drill-down scope",
        "error/retry state preservation",
        "mutation cache invalidation",
      ],
    },
    null,
    2
  )
);