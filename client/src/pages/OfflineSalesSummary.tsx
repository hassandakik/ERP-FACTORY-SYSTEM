import { isCurrentDefaultRead } from "@/lib/offline/offlineSnapshotFields";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { offlineApi } from "@/lib/api/offlineEndpoints";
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

function parseSaved(read: SavedStockQueryRead, now: number, companyId: number): Saved | null {
  if (read.page !== "/sales-report" || !isCurrentDefaultRead(read, now)) return null;
  try {
    const url = new URL(read.label, "https://offline.invalid");
    const prepared = url.pathname === offlineApi.offlineSalesSummary;
    if (url.origin !== "https://offline.invalid" || (!prepared && url.pathname !== offlineApi.salesSummary) || url.hash)
      return null;
    const filters = summaryFilters(url);
    if (!filters) return null;
    const { startDate, endDate, grouping, mergeView, profitFilter } = filters;
    const value = JSON.parse(read.body) as Record<string, unknown>;
    if (prepared) {
      const scope = value.scope as Record<string, unknown> | null;
      const ids = (key: string) => url.searchParams.get(key)?.split(",").map(Number) ?? [];
      if (
        value.basisVersion !== "sales-summary-exact-v1" ||
        value.companyId !== companyId ||
        value.complete !== true ||
        typeof value.capturedAt !== "string" ||
        !Number.isFinite(Date.parse(value.capturedAt)) ||
        !scope ||
        scope.startDate !== startDate ||
        scope.endDate !== endDate ||
        scope.grouping !== grouping ||
        scope.mergeView !== (mergeView === "true") ||
        scope.profitFilter !== profitFilter ||
        scope.search !== (url.searchParams.get("search") ?? "") ||
        JSON.stringify(scope.locationIds) !== JSON.stringify(ids("locationIds")) ||
        JSON.stringify(scope.stockGroupIds) !== JSON.stringify(ids("stockGroupIds"))
      )
        return null;
    }
    const totals = value.totals as Record<string, unknown> | null;
    if (!totals || !Array.isArray(value.groups) || value.groups.length > 10_000) return null;
    const totalKeys = [
      "itemCount",
      "totalQty",
      "totalSales",
      "totalCost",
      "totalConfiguredCost",
      "costProfit",
      "configuredProfit",
    ];
    if (!totalKeys.every((key) => finite(totals[key]))) return null;
    const keyPattern =
      grouping === "daily" ? /^\d{4}-\d{2}-\d{2}$/ : grouping === "monthly" ? /^\d{4}-\d{2}$/ : /^\d{4}$/;
    const groups = value.groups as Array<Record<string, unknown>>;
    if (
      !groups.every(
        (row) =>
          typeof row.dateKey === "string" &&
          keyPattern.test(row.dateKey) &&
          typeof row.displayDate === "string" &&
          [row.totalSales, row.totalCost, row.costProfit, row.itemCount, row.totalQty].every(finite) &&
          typeof row.isCreditSale === "boolean" &&
          typeof row.hasMixedSales === "boolean"
      )
    )
      return null;
    return {
      groups: groups as Group[],
      totals: totals as Totals,
      startDate,
      endDate,
      grouping,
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

function summaryFilters(url: URL) {
  const allowed = new Set([
    "startDate",
    "endDate",
    "grouping",
    "mergeView",
    "profitFilter",
    "search",
    "locationIds",
    "stockGroupIds",
  ]);
  if ([...url.searchParams.keys()].some((key) => !allowed.has(key))) return null;
  const startDate = exactOne(url.searchParams, "startDate");
  const endDate = exactOne(url.searchParams, "endDate");
  const grouping = exactOne(url.searchParams, "grouping");
  const mergeView = exactOne(url.searchParams, "mergeView");
  const profitFilter = exactOne(url.searchParams, "profitFilter");
  if (
    !startDate ||
    !endDate ||
    !validSummaryDates(startDate, endDate) ||
    !grouping ||
    !["daily", "monthly", "yearly"].includes(grouping) ||
    !validViewFilters(mergeView, profitFilter) ||
    !validSummarySearch(url)
  )
    return null;
  return { startDate, endDate, grouping, mergeView, profitFilter };
}

function validSummarySearch(url: URL) {
  return !(
    !validIds(url.searchParams.get("locationIds")) ||
    !validIds(url.searchParams.get("stockGroupIds")) ||
    url.searchParams.getAll("locationIds").length > 1 ||
    url.searchParams.getAll("stockGroupIds").length > 1 ||
    url.searchParams.getAll("search").length > 1 ||
    (url.searchParams.get("search")?.length ?? 0) > 100
  );
}

function validSummaryDates(startDate: string, endDate: string) {
  return datePattern.test(startDate) && datePattern.test(endDate) && startDate <= endDate;
}

function validViewFilters(mergeView: string | null, profitFilter: string | null) {
  return ["true", "false"].includes(mergeView ?? "") && ["all", "positive", "negative"].includes(profitFilter ?? "");
}
