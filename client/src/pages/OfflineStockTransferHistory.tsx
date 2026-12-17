import { isCurrentDefaultRead } from "@/lib/offline/offlineSnapshotFields";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { offlineApi } from "@/lib/api/offlineEndpoints";
import { formatDateTime } from "@/lib/format";
type Row = {
  voucherNumber: string;
  voucherDate: string;
  inventoryApplied: boolean | null;
  sourceLocationName: string;
  destinationLocationName: string;
  itemCount: number;
  stockItemNames: string[];
  createdAt: string;
};
function parse(read: SavedStockQueryRead, now: number) {
  if (read.page !== "/sales-tools?tab=transfers" || !isCurrentDefaultRead(read, now)) return null;
  const url = new URL(read.label, "https://offline.invalid");
  if (
    url.pathname !== offlineApi.stockTransferList ||
    [...url.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key))
  )
    return null;
  try {
    const rows = JSON.parse(read.body);
    return Array.isArray(rows)
      ? {
          rows: rows as Row[],
          start: url.searchParams.get("startDate") || "all dates",
          end: url.searchParams.get("endDate") || "all dates",
          cachedAt: read.cachedAt,
        }
      : null;
  } catch {
    return null;
  }
}
export function OfflineStockTransferHistory({ reads, now }: { reads: readonly SavedStockQueryRead[]; now: number }) {
  const saved = reads
    .map((read) => parse(read, now))
    .filter((value): value is NonNullable<ReturnType<typeof parse>> => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4" aria-labelledby="offline-transfer-history-heading">
      <h2 id="offline-transfer-history-heading" className="text-xl font-semibold">
        Stock Transfer History
      </h2>
      {!saved ? (
        <p role="status">No exact saved transfer history is available for this date range.</p>
      ) : (
        <>
          <p>
            Saved range {saved.start} to {saved.end} · captured {formatDateTime(saved.cachedAt)} · read only
          </p>
          <ErpListTable
            pageKey="offline-stock-transfer-history"
            scrollLabel="Stock transfer history"
            mobileLayout="cards"
          >
            <TableHeader>
              <TableRow>
                <TableHead>Voucher</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saved.rows.map((row, index) => (
                <TableRow key={`${row.voucherNumber}-${index}`}>
                  <TableCell>{row.voucherNumber}</TableCell>
                  <TableCell>{row.voucherDate}</TableCell>
                  <TableCell>{row.sourceLocationName}</TableCell>
                  <TableCell>{row.destinationLocationName}</TableCell>
                  <TableCell>{row.stockItemNames?.join(", ") || row.itemCount}</TableCell>
                  <TableCell>{row.inventoryApplied ? "Applied" : "Pending"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
