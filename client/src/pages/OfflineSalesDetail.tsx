import { isCurrentDefaultRead } from "@/lib/offline/offlineSnapshotFields";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { savedReportCatalog } from "@/i18n/catalog/saved-report";
import { offlineWorkspaceCatalog, offlineWorkspaceText } from "@/i18n/catalog/offline-workspace";

type Row = { activityDate: string; locationName: string; stockItemName: string; quantity: number; totalValue: number };
type SavedSection = { rows?: unknown; page?: unknown; totalPages?: unknown };
type Capture = {
  cachedAt: number;
  scope: string;
  stockIn: Row[];
  stockOut: Row[];
  pages: string;
  revision: string | null;
};
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const validRow = (value: unknown): value is Row =>
  !!value &&
  typeof value === "object" &&
  typeof (value as Row).activityDate === "string" &&
  typeof (value as Row).locationName === "string" &&
  typeof (value as Row).stockItemName === "string" &&
  finite((value as Row).quantity) &&
  finite((value as Row).totalValue);

/** The saved capture's location filter, or the user's authorized locations when it has none. */
const locationScope = (url: URL) =>
  url.searchParams.get("locationIds")
    ? ` · locations ${url.searchParams.get("locationIds")}`
    : " · authorized locations";

const DETAIL_QUERY_KEYS = new Set([
  "startDate",
  "endDate",
  "locationIds",
  "stockGroupIds",
  "search",
  "stockInPage",
  "stockOutPage",
  "limit",
]);
const isoDate = (value: string | null): value is string => value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value);
const positiveInt = (value: string | null, max = Infinity) => {
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= max;
};

/** The saved capture's date range and page size, or null when its query is not an exact detail page. */
function detailScope(url: URL): { start: string; end: string; limit: number } | null {
  const params = url.searchParams;
  if ([...params.keys()].some((key) => !DETAIL_QUERY_KEYS.has(key))) return null;
  const start = params.get("startDate"),
    end = params.get("endDate");
  if (!isoDate(start) || !isoDate(end) || start > end) return null;
  const pagesValid = ["stockInPage", "stockOutPage"].every((key) => positiveInt(params.get(key)));
  if (!positiveInt(params.get("limit"), 100) || !pagesValid) return null;
  return { start, end, limit: Number(params.get("limit")) };
}

function parse(read: SavedStockQueryRead, now: number, query: string): Capture | null {
  try {
    if (!isCurrentDefaultRead(read, now)) return null;
    if (!read.page) return null;
    const savedPage = new URL(read.page, "https://offline.invalid");
    const requestedPage = new URL(
      `/sales-report/detail${query.startsWith("?") ? query : `?${query}`}`,
      "https://offline.invalid"
    );
    savedPage.searchParams.sort();
    requestedPage.searchParams.sort();
    if (savedPage.pathname !== requestedPage.pathname || savedPage.search !== requestedPage.search) return null;
    const url = new URL(read.label, "https://offline.invalid");
    if (url.pathname !== API.reports.stockInSalesDetail.path || url.searchParams.has("exportAll")) return null;
    const scope = detailScope(url);
    if (!scope) return null;
    const { start, end, limit } = scope;
    const value = JSON.parse(read.body) as { stockIn?: SavedSection; stockOut?: SavedSection; revision?: unknown };
    const stockIn = value.stockIn;
    const stockOut = value.stockOut;
    const inRows: unknown = stockIn?.rows;
    const outRows: unknown = stockOut?.rows;
    if (
      !stockIn ||
      !stockOut ||
      !Array.isArray(inRows) ||
      !Array.isArray(outRows) ||
      inRows.length > limit ||
      outRows.length > limit ||
      !inRows.every(validRow) ||
      !outRows.every(validRow)
    )
      return null;
    return {
      cachedAt: read.cachedAt,
      scope: `${start} to ${end}${locationScope(url)}`,
      stockIn: inRows,
      stockOut: outRows,
      pages: offlineWorkspaceText("offline-workspace.stockInPageOf", {
        page: String(stockIn.page),
        totalPages: String(stockIn.totalPages),
        page2: String(stockOut.page),
        totalPages2: String(stockOut.totalPages),
      }),
      revision: typeof value.revision === "string" && /^[a-f0-9]{64}$/.test(value.revision) ? value.revision : null,
    };
  } catch {
    return null;
  }
}

function Rows({ rows }: { rows: Row[] }) {
  return (
    <>
      {rows.map((row, index) => (
        <TableRow key={`${row.activityDate}:${row.stockItemName}:${index}`}>
          <TableCell>{row.activityDate}</TableCell>
          <TableCell>{row.locationName}</TableCell>
          <TableCell>{row.stockItemName}</TableCell>
          <TableCell>{formatNumber(row.quantity, { maximumFractionDigits: 3 })}</TableCell>
          <TableCell>{formatNumber(row.totalValue, { minimumFractionDigits: 2, maximumFractionDigits: 3 })}</TableCell>
        </TableRow>
      ))}
    </>
  );
}

export function OfflineSalesDetail({
  companyId,
  reads,
  now,
  query,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
  query: string;
}) {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  const { t, tNode } = useModuleTranslation(savedReportCatalog);

  const captures = reads
    .map((read) => parse(read, now, query))
    .filter((value): value is Capture => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt);
  return (
    <section className="space-y-4 sm:p-4 md:p-6">
      <h2 className="text-xl font-semibold">{t("saved.salesDetail.stockFlowDetails")}</h2>
      <p className="text-sm text-muted-foreground">{t("saved.salesDetail.revisionScope")}</p>
      {!captures.length ? (
        <p role="status">{t("saved.salesDetail.unavailable")}</p>
      ) : (
        captures.map((capture) => (
          <section className="space-y-2" key={capture.cachedAt}>
            <h3 className="font-medium">{capture.scope}</h3>
            <p className="text-sm text-muted-foreground">
              {tNode("saved.salesDetail.saved", {
                pages: capture.pages,
                cachedAt: formatDateTime(capture.cachedAt),
              })}
              {capture.revision
                ? ` ${mt("offline-workspace.verifiedRevision", { revision: capture.revision.slice(0, 12) })}`
                : ` ${mt("offline-workspace.independentCapture")}`}
            </p>
            <ErpListTable
              companyId={companyId}
              pageKey={`offline-sales-detail-${capture.cachedAt}`}
              scrollLabel={mt("offline-workspace.savedStockFlowDetail")}
            >
              <TableHeader>
                <TableRow>
                  <TableHead>{t("saved.salesDetail.date")}</TableHead>
                  <TableHead>{t("saved.salesDetail.location")}</TableHead>
                  <TableHead>{t("saved.salesDetail.item")}</TableHead>
                  <TableHead>{t("saved.salesDetail.qty")}</TableHead>
                  <TableHead>{t("saved.salesDetail.value")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <Rows rows={capture.stockIn} />
                <Rows rows={capture.stockOut} />
              </TableBody>
            </ErpListTable>
          </section>
        ))
      )}
    </section>
  );
}
