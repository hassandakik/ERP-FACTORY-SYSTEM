import { isPlainSavedPageRead, type SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { formatDateTime } from "@/lib/format";
import { offlineApi } from "@/lib/api/offlineEndpoints";

type Row = {
  stockItemId: number;
  code: string;
  name: string;
  stockGroupName: string;
  sellingPrice: string | null;
  quantity: string;
};
type Saved = { locationId: number; fromDate: string; toDate: string; rows: Row[]; cachedAt: number };

function parse(read: SavedStockQueryRead, now: number): Saved | null {
  try {
    if (read.expiresAt <= now || read.cachedAt > now || !Array.isArray(read.variants) || !isPlainSavedPageRead(read))
      return null;
    if (!["/pos-price-list", "/price-list", "/sales-tools?tab=pricelist"].includes(read.page)) return null;
    const url = new URL(read.label, "https://offline.invalid");
    if (url.origin !== "https://offline.invalid" || url.pathname !== offlineApi.posPriceList || url.hash) return null;
    const locationId = Number(url.searchParams.get("locationId"));
    if (!Number.isSafeInteger(locationId) || locationId <= 0 || url.searchParams.getAll("locationId").length !== 1)
      return null;
    const allowed = new Set(["locationId", "fromDate", "toDate"]);
    if ([...url.searchParams.keys()].some((key) => !allowed.has(key))) return null;
    const fromDate = url.searchParams.get("fromDate") ?? "";
    const toDate = url.searchParams.get("toDate") ?? "";
    if (
      (fromDate && !/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) ||
      (toDate && !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) ||
      (fromDate && toDate && fromDate > toDate)
    )
      return null;
    const value: unknown = JSON.parse(read.body);
    if (!Array.isArray(value) || value.length > 100_000) return null;
    const rows = value as Array<Record<string, unknown>>;
    if (
      !rows.every(
        (row): row is Record<string, unknown> & Row =>
          Number.isSafeInteger(row.stockItemId) &&
          typeof row.code === "string" &&
          typeof row.name === "string" &&
          typeof row.stockGroupName === "string" &&
          (row.sellingPrice === null || typeof row.sellingPrice === "string") &&
          typeof row.quantity === "string"
      )
    )
      return null;
    return { locationId, fromDate, toDate, rows, cachedAt: read.cachedAt };
  } catch {
    return null;
  }
}

export function OfflinePosPriceList({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const saved = reads
    .map((read) => parse(read, now))
    .filter((value): value is Saved => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt);
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-pos-price-list-heading">
      <h2 id="offline-pos-price-list-heading" className="text-xl font-semibold">
        POS Price List
      </h2>
      <p className="text-sm text-muted-foreground">
        Saved read-only price lists are kept per exact authorized location and capture. Costs, sales history, editing,
        imports, exports, and all-location master pricing require a connection.
      </p>
      {!saved.length ? (
        <p role="status">No authorized location price list was saved for offline use.</p>
      ) : (
        saved.map((capture) => (
          <section className="space-y-2" key={`${capture.locationId}:${capture.cachedAt}`}>
            <h3 className="font-medium">Location {capture.locationId}</h3>
            <p className="text-sm text-muted-foreground">
              Saved at {formatDateTime(capture.cachedAt)}
              {capture.fromDate || capture.toDate
                ? ` · sales window ${capture.fromDate || "start"} to ${capture.toDate || "present"} (history not retained)`
                : ""}
              . Captures are not combined.
            </p>
            <ErpListTable
              companyId={companyId}
              pageKey={`offline-pos-price-list-${capture.locationId}-${capture.cachedAt}`}
              scrollLabel={`Saved price list for location ${capture.locationId}`}
            >
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Group</TableHead>
                  <TableHead>Selling price</TableHead>
                  <TableHead>Quantity</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {capture.rows.map((row) => (
                  <TableRow key={row.stockItemId}>
                    <TableCell>{row.code}</TableCell>
                    <TableCell>{row.name}</TableCell>
                    <TableCell>{row.stockGroupName}</TableCell>
                    <TableCell>{row.sellingPrice ?? "—"}</TableCell>
                    <TableCell>{row.quantity}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </ErpListTable>
          </section>
        ))
      )}
    </section>
  );
}
