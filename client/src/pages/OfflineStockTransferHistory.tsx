import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
import { savedReadHasVariants, type SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";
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

const transferColumns: ReadonlyArray<DataTableColumnInput<Row>> = [
  { id: "voucher", header: "Voucher", phone: "title", cell: (row) => row.voucherNumber },
  { id: "date", header: "Date", cell: (row) => row.voucherDate },
  { id: "from", header: "From", cell: (row) => row.sourceLocationName },
  { id: "to", header: "To", cell: (row) => row.destinationLocationName },
  { id: "items", header: "Items", cell: (row) => row.stockItemNames?.join(", ") || row.itemCount },
  { id: "status", header: "Status", cell: (row) => (row.inventoryApplied ? "Applied" : "Pending") },
];

function parse(read: SavedStockQueryRead, now: number) {
  if (
    read.page !== "/sales-tools?tab=transfers" ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    savedReadHasVariants(read)
  )
    return null;
  const url = new URL(read.label, "https://offline.invalid");
  if (
    url.pathname !== API.stockTransfers.list.path ||
    [...url.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key))
  )
    return null;
  try {
    const rows: unknown = JSON.parse(read.body);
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
          <DataTable
            columns={transferColumns}
            rows={saved.rows}
            rowKey={(row, index) => `${row.voucherNumber}-${index}`}
            scrollLabel="Saved stock transfer history"
          />
        </>
      )}
    </section>
  );
}
