import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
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
  if (
    read.page !== "/sales-tools?tab=transfers" ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length
  )
    return null;
  const url = new URL(read.label, "https://offline.invalid");
  if (
    url.pathname !== "/api/stock-transfers/list" ||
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
            Saved range {saved.start} to {saved.end} · captured {new Date(saved.cachedAt).toLocaleString()} · read only
          </p>
          <table>
            <thead>
              <tr>
                <th>Voucher</th>
                <th>Date</th>
                <th>From</th>
                <th>To</th>
                <th>Items</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {saved.rows.map((row, index) => (
                <tr key={`${row.voucherNumber}-${index}`}>
                  <td>{row.voucherNumber}</td>
                  <td>{row.voucherDate}</td>
                  <td>{row.sourceLocationName}</td>
                  <td>{row.destinationLocationName}</td>
                  <td>{row.stockItemNames?.join(", ") || row.itemCount}</td>
                  <td>{row.inventoryApplied ? "Applied" : "Pending"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
