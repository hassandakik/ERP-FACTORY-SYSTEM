import { isPlainSavedPageRead, type SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, formatNumber } from "@/lib/format";
import { offlineApi } from "@/lib/api/offlineEndpoints";

type Row = { activityDate: string; locationName: string; stockItemName: string; quantity: number; totalValue: number };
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

type SavedDetailPage = { rows?: unknown; page?: unknown; totalPages?: unknown };
type SavedDetailBody = { stockIn?: SavedDetailPage; stockOut?: SavedDetailPage; revision?: unknown };

function parse(read: SavedStockQueryRead, now: number, query: string): Capture | null {
  try {
    if (read.expiresAt <= now || read.cachedAt > now || !isPlainSavedPageRead(read)) return null;
    const savedPage = new URL(read.page, "https://offline.invalid");
    const requestedPage = new URL(
      `/sales-report/detail${query.startsWith("?") ? query : `?${query}`}`,
      "https://offline.invalid"
    );
    savedPage.searchParams.sort();
    requestedPage.searchParams.sort();
    if (savedPage.pathname !== requestedPage.pathname || savedPage.search !== requestedPage.search) return null;
    const url = new URL(read.label, "https://offline.invalid");
    if (url.pathname !== offlineApi.stockInSalesDetail || url.searchParams.has("exportAll")) return null;
    const allowed = new Set([
      "startDate",
      "endDate",
      "locationIds",
      "stockGroupIds",
      "search",
      "stockInPage",
      "stockOutPage",
      "limit",
    ]);
    if ([...url.searchParams.keys()].some((key) => !allowed.has(key))) return null;
    const start = url.searchParams.get("startDate") || "",
      end = url.searchParams.get("endDate") || "";
    const limit = Number(url.searchParams.get("limit")),
      inPage = Number(url.searchParams.get("stockInPage")),
      outPage = Number(url.searchParams.get("stockOutPage"));
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(start) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(end) ||
      start > end ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !Number.isInteger(inPage) ||
      inPage < 1 ||
      !Number.isInteger(outPage) ||
      outPage < 1
    )
      return null;
    const value = JSON.parse(read.body) as SavedDetailBody;
    if (
      !value.stockIn ||
      !value.stockOut ||
      !Array.isArray(value.stockIn.rows) ||
      !Array.isArray(value.stockOut.rows) ||
      value.stockIn.rows.length > limit ||
      value.stockOut.rows.length > limit ||
      !value.stockIn.rows.every(validRow) ||
      !value.stockOut.rows.every(validRow)
    )
      return null;
    return {
      cachedAt: read.cachedAt,
      scope: `${start} to ${end}${url.searchParams.get("locationIds") ? ` · locations ${url.searchParams.get("locationIds")}` : " · authorized locations"}`,
      stockIn: value.stockIn.rows,
      stockOut: value.stockOut.rows,
      pages: `Stock in page ${value.stockIn.page} of ${value.stockIn.totalPages}; sales page ${value.stockOut.page} of ${value.stockOut.totalPages}`,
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
  const captures = reads
    .map((read) => parse(read, now, query))
    .filter((value): value is Capture => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt);
  return (
    <section className="space-y-4 sm:p-4 md:p-6">
      <h2 className="text-xl font-semibold">Stock Flow Details</h2>
      <p className="text-sm text-muted-foreground">
        Prepared page pairs that show the same verified revision come from one coherent server snapshot. Independently
        saved captures are not reconciled and no combined total is reported.
      </p>
      {!captures.length ? (
        <p role="status">No exact bounded detail page was saved for these filters.</p>
      ) : (
        captures.map((capture) => (
          <section className="space-y-2" key={capture.cachedAt}>
            <h3 className="font-medium">{capture.scope}</h3>
            <p className="text-sm text-muted-foreground">
              {capture.pages} · saved {formatDateTime(capture.cachedAt)}
              {capture.revision ? ` · verified revision ${capture.revision.slice(0, 12)}` : " · independent capture"}
            </p>
            <ErpListTable
              companyId={companyId}
              pageKey={`offline-sales-detail-${capture.cachedAt}`}
              scrollLabel="Saved stock flow detail"
            >
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Qty</TableHead>
                  <TableHead>Value</TableHead>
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
