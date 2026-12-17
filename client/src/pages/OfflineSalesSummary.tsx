import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatNumber } from "@/lib/format";

type Group = {
  dateKey: string;
  displayDate: string;
  totalSales: number;
  totalCost: number;
  costProfit: number;
  itemCount: number;
  totalQty: number;
  isCreditSale: boolean;
  hasMixedSales: boolean;
};
type Totals = Pick<Group, "totalSales" | "totalCost" | "costProfit" | "itemCount" | "totalQty"> & {
  totalConfiguredCost: number;
  configuredProfit: number;
};
type Saved = {
  groups: Group[];
  totals: Totals;
  startDate: string;
  endDate: string;
  grouping: string;
  cachedAt: number;
};
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const amount = (value: number) => formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function exactOne(params: URLSearchParams, key: string) {
  const values = params.getAll(key);
  return values.length === 1 ? values[0] : null;
}
function validIds(value: string | null) {
  return value === null || (/^[1-9]\d*(?:,[1-9]\d*)*$/.test(value) && value.split(",").length <= 100);
}

const ALLOWED_QUERY_KEYS = new Set([
  "startDate",
  "endDate",
  "grouping",
  "mergeView",
  "profitFilter",
  "search",
  "locationIds",
  "stockGroupIds",
]);
const TOTAL_KEYS = [
  "itemCount",
  "totalQty",
  "totalSales",
  "totalCost",
  "totalConfiguredCost",
  "costProfit",
  "configuredProfit",
];
type ExactQuery = {
  startDate: string;
  endDate: string;
  grouping: string;
  mergeView: string | null;
  profitFilter: string | null;
};

/** True when grouping, merge view and profit filter are each one of the report's own choices. */
function choicesValid(grouping: string | null, mergeView: string | null, profitFilter: string | null) {
  return (
    ["daily", "monthly", "yearly"].includes(grouping ?? "") &&
    ["true", "false"].includes(mergeView ?? "") &&
    ["all", "positive", "negative"].includes(profitFilter ?? "")
  );
}

/** True when the location, stock-group and search filters are single, bounded values. */
function filterParamsValid(params: URLSearchParams) {
  return !(
    !validIds(params.get("locationIds")) ||
    !validIds(params.get("stockGroupIds")) ||
    params.getAll("locationIds").length > 1 ||
    params.getAll("stockGroupIds").length > 1 ||
    params.getAll("search").length > 1 ||
    (params.get("search")?.length ?? 0) > 100
  );
}

/** The saved request's exact filter set, or null when it is not one the offline page can show. */
function exactQuery(params: URLSearchParams): ExactQuery | null {
  if ([...params.keys()].some((key) => !ALLOWED_QUERY_KEYS.has(key))) return null;
  const startDate = exactOne(params, "startDate");
  const endDate = exactOne(params, "endDate");
  const grouping = exactOne(params, "grouping");
  const mergeView = exactOne(params, "mergeView");
  const profitFilter = exactOne(params, "profitFilter");
  if (
    !startDate ||
    !endDate ||
    !grouping ||
    !datePattern.test(startDate) ||
    !datePattern.test(endDate) ||
    startDate > endDate ||
    !choicesValid(grouping, mergeView, profitFilter) ||
    !filterParamsValid(params)
  )
    return null;
  return { startDate, endDate, grouping, mergeView, profitFilter };
}

/** True when the prepared capture's location and stock-group scope equals the request's. */
function scopeIdsMatch(scope: Record<string, unknown>, params: URLSearchParams) {
  const ids = (key: string) => params.get(key)?.split(",").map(Number) ?? [];
  return (
    JSON.stringify(scope.locationIds) === JSON.stringify(ids("locationIds")) &&
    JSON.stringify(scope.stockGroupIds) === JSON.stringify(ids("stockGroupIds"))
  );
}

/** True when the prepared capture's recorded scope is exactly the requested filter set. */
function scopeMatches(scope: Record<string, unknown> | null, params: URLSearchParams, query: ExactQuery) {
  return (
    !!scope &&
    scope.startDate === query.startDate &&
    scope.endDate === query.endDate &&
    scope.grouping === query.grouping &&
    scope.mergeView === (query.mergeView === "true") &&
    scope.profitFilter === query.profitFilter &&
    scope.search === (params.get("search") ?? "") &&
    scopeIdsMatch(scope, params)
  );
}

/** True when a prepared offline capture is this company's complete exact summary for the request. */
function preparedCaptureMatches(
  value: Record<string, unknown>,
  params: URLSearchParams,
  query: ExactQuery,
  companyId: number
) {
  return (
    value.basisVersion === "sales-summary-exact-v1" &&
    value.companyId === companyId &&
    value.complete === true &&
    typeof value.capturedAt === "string" &&
    Number.isFinite(Date.parse(value.capturedAt)) &&
    scopeMatches(value.scope as Record<string, unknown> | null, params, query)
  );
}

const groupKeyPattern = (grouping: string) =>
  grouping === "daily" ? /^\d{4}-\d{2}-\d{2}$/ : grouping === "monthly" ? /^\d{4}-\d{2}$/ : /^\d{4}$/;

/** True when every saved group row has the period key and numeric totals the table shows. */
function groupsValid(groups: Array<Record<string, unknown>>, keyPattern: RegExp) {
  return groups.every(
    (row) =>
      typeof row.dateKey === "string" &&
      keyPattern.test(row.dateKey) &&
      typeof row.displayDate === "string" &&
      [row.totalSales, row.totalCost, row.costProfit, row.itemCount, row.totalQty].every(finite) &&
      typeof row.isCreditSale === "boolean" &&
      typeof row.hasMixedSales === "boolean"
  );
}

function parseSaved(read: SavedStockQueryRead, now: number, companyId: number): Saved | null {
  if (
    read.page !== "/sales-report" ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length
  )
    return null;
  try {
    const url = new URL(read.label, "https://offline.invalid");
    const prepared = url.pathname === API.offlineReports.salesSummary.path;
    if (
      url.origin !== "https://offline.invalid" ||
      (!prepared && url.pathname !== API.salesReport.summary.path) ||
      url.hash
    )
      return null;
    const query = exactQuery(url.searchParams);
    if (!query) return null;
    const value = JSON.parse(read.body) as Record<string, unknown>;
    if (prepared && !preparedCaptureMatches(value, url.searchParams, query, companyId)) return null;
    const totals = value.totals as Record<string, unknown> | null;
    if (!totals || !Array.isArray(value.groups) || value.groups.length > 10_000) return null;
    if (!TOTAL_KEYS.every((key) => finite(totals[key]))) return null;
    const groups = value.groups as Array<Record<string, unknown>>;
    if (!groupsValid(groups, groupKeyPattern(query.grouping))) return null;
    return {
      groups: groups as Group[],
      totals: totals as Totals,
      startDate: query.startDate,
      endDate: query.endDate,
      grouping: query.grouping,
      cachedAt: read.cachedAt,
    };
  } catch {
    return null;
  }
}

export function OfflineSalesSummary({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const saved = reads
    .map((read) => parseSaved(read, now, companyId))
    .filter((value) => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-sales-summary-heading">
      <h2 id="offline-sales-summary-heading" className="text-xl font-semibold">
        Sales Report
      </h2>
      <p className="text-sm text-muted-foreground">
        Saved aggregate sales for one exact company, date range, grouping, and filter set. Customer names, voucher rows,
        exports, drilldowns, filter changes, and edits require a connection.
      </p>
      {!saved ? (
        <p role="status">An exact aggregate Sales Report wasn’t saved for offline use.</p>
      ) : (
        <>
          <p>
            {saved.startDate} to {saved.endDate} · {saved.grouping} grouping
          </p>
          <p className="text-sm text-muted-foreground">
            Saved at {formatDateTime(saved.cachedAt)}. One authoritative response; no dates, filters, pages, or
            snapshots are combined.
          </p>
          <p>
            Total sales: {amount(saved.totals.totalSales)} · Cost: {amount(saved.totals.totalCost)} · Profit:{" "}
            {amount(saved.totals.costProfit)} · Quantity: {amount(saved.totals.totalQty)}
          </p>
          <ErpListTable companyId={companyId} pageKey="offline-sales-summary" scrollLabel="Saved sales aggregates">
            <TableHeader>
              <TableRow>
                <TableHead>Period</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Quantity</TableHead>
                <TableHead>Sales</TableHead>
                <TableHead>Cost</TableHead>
                <TableHead>Profit</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saved.groups.map((row, index) => (
                <TableRow key={`${row.dateKey}:${row.isCreditSale}:${index}`}>
                  <TableCell>{row.displayDate}</TableCell>
                  <TableCell>{row.hasMixedSales ? "Mixed" : row.isCreditSale ? "Credit" : "Cash"}</TableCell>
                  <TableCell>{row.itemCount}</TableCell>
                  <TableCell>{amount(row.totalQty)}</TableCell>
                  <TableCell>{amount(row.totalSales)}</TableCell>
                  <TableCell>{amount(row.totalCost)}</TableCell>
                  <TableCell>{amount(row.costProfit)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
