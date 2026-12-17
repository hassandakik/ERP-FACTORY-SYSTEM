import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { formatDateTime, formatNumber } from "@/lib/format";
import { offlineApi } from "@/lib/api/offlineEndpoints";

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

const SUMMARY_PARAMS = [
  "startDate",
  "endDate",
  "grouping",
  "mergeView",
  "profitFilter",
  "search",
  "locationIds",
  "stockGroupIds",
];
const TOTAL_KEYS = [
  "itemCount",
  "totalQty",
  "totalSales",
  "totalCost",
  "totalConfiguredCost",
  "costProfit",
  "configuredProfit",
];

type SummaryRequest = {
  startDate: string;
  endDate: string;
  grouping: string;
  mergeView: string | null;
  profitFilter: string | null;
  search: string;
  params: URLSearchParams;
};

const validDates = (startDate: string, endDate: string) =>
  datePattern.test(startDate) && datePattern.test(endDate) && startDate <= endDate;

const validChoices = (grouping: string, mergeView: string | null, profitFilter: string | null) =>
  ["daily", "monthly", "yearly"].includes(grouping) &&
  ["true", "false"].includes(mergeView ?? "") &&
  ["all", "positive", "negative"].includes(profitFilter ?? "");

function validFilters(params: URLSearchParams) {
  return (
    validIds(params.get("locationIds")) &&
    validIds(params.get("stockGroupIds")) &&
    params.getAll("locationIds").length <= 1 &&
    params.getAll("stockGroupIds").length <= 1 &&
    params.getAll("search").length <= 1 &&
    (params.get("search")?.length ?? 0) <= 100
  );
}

/** The exact report request the saved URL encodes, or null when any parameter is missing, repeated or invalid. */
function summaryRequest(params: URLSearchParams): SummaryRequest | null {
  const startDate = exactOne(params, "startDate");
  const endDate = exactOne(params, "endDate");
  const grouping = exactOne(params, "grouping");
  const mergeView = exactOne(params, "mergeView");
  const profitFilter = exactOne(params, "profitFilter");
  if (
    !startDate ||
    !endDate ||
    !grouping ||
    !validDates(startDate, endDate) ||
    !validChoices(grouping, mergeView, profitFilter) ||
    !validFilters(params)
  )
    return null;
  return { startDate, endDate, grouping, mergeView, profitFilter, search: params.get("search") ?? "", params };
}

const requestedIds = (params: URLSearchParams, key: string) => params.get(key)?.split(",").map(Number) ?? [];

function preparedBasisValid(value: Record<string, unknown>, companyId: number) {
  return (
    value.basisVersion === "sales-summary-exact-v1" &&
    value.companyId === companyId &&
    value.complete === true &&
    typeof value.capturedAt === "string" &&
    Number.isFinite(Date.parse(value.capturedAt))
  );
}

/** A prepared summary must have been captured for exactly the requested scope. */
function preparedScopeMatches(value: Record<string, unknown>, request: SummaryRequest, companyId: number) {
  const scope = value.scope as Record<string, unknown> | null;
  return (
    preparedBasisValid(value, companyId) &&
    !!scope &&
    scope.startDate === request.startDate &&
    scope.endDate === request.endDate &&
    scope.grouping === request.grouping &&
    scope.mergeView === (request.mergeView === "true") &&
    scope.profitFilter === request.profitFilter &&
    scope.search === request.search &&
    JSON.stringify(scope.locationIds) === JSON.stringify(requestedIds(request.params, "locationIds")) &&
    JSON.stringify(scope.stockGroupIds) === JSON.stringify(requestedIds(request.params, "stockGroupIds"))
  );
}

const validGroup = (row: Record<string, unknown>, keyPattern: RegExp) =>
  typeof row.dateKey === "string" &&
  keyPattern.test(row.dateKey) &&
  typeof row.displayDate === "string" &&
  [row.totalSales, row.totalCost, row.costProfit, row.itemCount, row.totalQty].every(finite) &&
  typeof row.isCreditSale === "boolean" &&
  typeof row.hasMixedSales === "boolean";

function validGroups(groups: Array<Record<string, unknown>>, grouping: string) {
  const keyPattern =
    grouping === "daily" ? /^\d{4}-\d{2}-\d{2}$/ : grouping === "monthly" ? /^\d{4}-\d{2}$/ : /^\d{4}$/;
  return groups.every((row) => validGroup(row, keyPattern));
}

function savedReportUrl(read: SavedStockQueryRead) {
  const url = new URL(read.label, "https://offline.invalid");
  const prepared = url.pathname === offlineApi.offlineSalesSummary;
  if (
    url.origin !== "https://offline.invalid" ||
    (!prepared && url.pathname !== offlineApi.salesSummary) ||
    url.hash ||
    [...url.searchParams.keys()].some((key) => !SUMMARY_PARAMS.includes(key))
  )
    return null;
  return { params: url.searchParams, prepared };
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
    const url = savedReportUrl(read);
    const request = url && summaryRequest(url.params);
    if (!url || !request) return null;
    const value = JSON.parse(read.body) as Record<string, unknown>;
    if (url.prepared && !preparedScopeMatches(value, request, companyId)) return null;
    const totals = value.totals as Record<string, unknown> | null;
    if (!totals || !Array.isArray(value.groups) || value.groups.length > 10_000) return null;
    if (!TOTAL_KEYS.every((key) => finite(totals[key]))) return null;
    const groups = value.groups as Array<Record<string, unknown>>;
    if (!validGroups(groups, request.grouping)) return null;
    return {
      groups: groups as Group[],
      totals: totals as Totals,
      startDate: request.startDate,
      endDate: request.endDate,
      grouping: request.grouping,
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
