import { isCurrentDefaultRead } from "@/lib/offline/offlineSnapshotFields";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";

type Metrics = {
  openingStockQty: number;
  stockInQty: number;
  stockOutQty: number;
  closingStockQty: number;
  closingStockValue: number;
  totalSales: number;
  costProfit: number;
};
type Row = Metrics & { periodKey: string; periodStart: string; periodEnd: string };
type Capture = { cachedAt: number; filters: string; rows: Row[]; summary: Metrics };
const numeric = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const validMetrics = (row: Record<string, unknown>): row is Metrics =>
  [
    "openingStockQty",
    "stockInQty",
    "stockOutQty",
    "closingStockQty",
    "closingStockValue",
    "totalSales",
    "costProfit",
  ].every((key) => numeric(row[key]));

function isMetrics(value: unknown): value is Metrics {
  return (
    !!value && typeof value === "object" && !Array.isArray(value) && validMetrics(value as Record<string, unknown>)
  );
}

function isRow(value: unknown): value is Row {
  if (!isMetrics(value)) return false;
  const row: Record<string, unknown> = value;
  return typeof row.periodKey === "string" && typeof row.periodStart === "string" && typeof row.periodEnd === "string";
}

function describeStockSalesFilters(read: SavedStockQueryRead): string | null {
  const url = new URL(read.label, "https://offline.invalid");
  if (url.origin !== "https://offline.invalid" || url.pathname !== API.reports.stockInSales.path || url.hash)
    return null;
  const allowed = new Set([
    "startDate",
    "endDate",
    "grouping",
    "profitFilter",
    "locationIds",
    "stockGroupIds",
    "search",
  ]);
  if ([...url.searchParams.keys()].some((key) => !allowed.has(key))) return null;
  const start = url.searchParams.get("startDate") ?? "";
  const end = url.searchParams.get("endDate") ?? "";
  const grouping = url.searchParams.get("grouping") ?? "daily";
  if (!validStockSalesWindow(start, end, grouping)) return null;
  return stockSalesFilterText(url, start, end, grouping);
}

function parse(read: SavedStockQueryRead, now: number): Capture | null {
  try {
    if (!isCurrentDefaultRead(read, now) || !read.page?.startsWith("/stock-in-sales-report")) return null;
    const filters = describeStockSalesFilters(read);
    if (filters === null) return null;
    const value = JSON.parse(read.body) as Record<string, unknown>;
    if (
      !value ||
      !Array.isArray(value.rows) ||
      value.rows.length > 100_000 ||
      !value.summary ||
      typeof value.summary !== "object"
    )
      return null;
    const rows: unknown[] = value.rows;
    const summary: unknown = value.summary;
    if (!isMetrics(summary) || !rows.every(isRow)) return null;
    return {
      cachedAt: read.cachedAt,
      filters,
      rows,
      summary,
    };
  } catch {
    return null;
  }
}

const qty = (n: number) => formatNumber(n, { maximumFractionDigits: 3 });
const money = (n: number) => formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function OfflineStockInSalesSummary({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const { t, tNode } = useModuleTranslation(offlineWorkspaceCatalog);
  const captures = reads
    .map((read) => parse(read, now))
    .filter((value): value is Capture => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt);
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-stock-in-sales-heading">
      <h2 id="offline-stock-in-sales-heading" className="text-xl font-semibold">
        {t("offline-workspace.stockSalesReport")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("offline-workspace.eachTableIsOne")}</p>
      {!captures.length ? (
        <p role="status">{t("offline-workspace.noCompleteStockSales")}</p>
      ) : (
        captures.map((capture) => (
          <section className="space-y-2" key={capture.cachedAt}>
            <h3 className="font-medium">{capture.filters}</h3>
            <p className="text-sm text-muted-foreground">
              {tNode("offline-workspace.savedAtCapturesAnd", { cachedAt: formatDateTime(capture.cachedAt) })}
            </p>
            <ErpListTable
              companyId={companyId}
              pageKey={`offline-stock-in-sales-${capture.cachedAt}`}
              scrollLabel={t("offline-workspace.savedStockAndSales")}
            >
              <TableHeader>
                <TableRow>
                  <TableHead>{t("offline-workspace.period")}</TableHead>
                  <TableHead>{t("offline-workspace.opening")}</TableHead>
                  <TableHead>{t("offline-workspace.stockIn")}</TableHead>
                  <TableHead>{t("offline-workspace.stockOut")}</TableHead>
                  <TableHead>{t("offline-workspace.closing")}</TableHead>
                  <TableHead>{t("offline-workspace.stockValue")}</TableHead>
                  <TableHead>{t("offline-workspace.sales")}</TableHead>
                  <TableHead>{t("offline-workspace.grossProfit")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {capture.rows.map((row) => (
                  <TableRow key={`${row.periodKey}:${row.periodStart}:${row.periodEnd}`}>
                    <TableCell>{row.periodKey}</TableCell>
                    <TableCell>{qty(row.openingStockQty)}</TableCell>
                    <TableCell>{qty(row.stockInQty)}</TableCell>
                    <TableCell>{qty(row.stockOutQty)}</TableCell>
                    <TableCell>{qty(row.closingStockQty)}</TableCell>
                    <TableCell>{money(row.closingStockValue)}</TableCell>
                    <TableCell>{money(row.totalSales)}</TableCell>
                    <TableCell>{money(row.costProfit)}</TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell>{t("offline-workspace.total")}</TableCell>
                  <TableCell>{qty(capture.summary.openingStockQty)}</TableCell>
                  <TableCell>{qty(capture.summary.stockInQty)}</TableCell>
                  <TableCell>{qty(capture.summary.stockOutQty)}</TableCell>
                  <TableCell>{qty(capture.summary.closingStockQty)}</TableCell>
                  <TableCell>{money(capture.summary.closingStockValue)}</TableCell>
                  <TableCell>{money(capture.summary.totalSales)}</TableCell>
                  <TableCell>{money(capture.summary.costProfit)}</TableCell>
                </TableRow>
              </TableBody>
            </ErpListTable>
          </section>
        ))
      )}
    </section>
  );
}

function stockSalesFilterText(url: URL, start: string, end: string, grouping: string) {
  return `${start || "beginning"} to ${end || "present"} · ${grouping}${url.searchParams.get("locationIds") ? ` · locations ${url.searchParams.get("locationIds")}` : " · authorized locations"}${url.searchParams.get("stockGroupIds") ? ` · groups ${url.searchParams.get("stockGroupIds")}` : ""}${url.searchParams.get("search") ? ` · search ${url.searchParams.get("search")}` : ""}`;
}

function validStockSalesWindow(start: string, end: string, grouping: string) {
  if (
    (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) ||
    (end && !/^\d{4}-\d{2}-\d{2}$/.test(end)) ||
    (start && end && start > end) ||
    !["daily", "monthly", "yearly"].includes(grouping)
  )
    return false;
  return true;
}
