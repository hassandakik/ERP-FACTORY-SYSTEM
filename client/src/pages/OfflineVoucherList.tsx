import { isCurrentDefaultRead } from "@/lib/offline/offlineSnapshotFields";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { offlineApi } from "@/lib/api/offlineEndpoints";
import { formatDateTime } from "@/lib/format";

type Voucher = {
  id: number;
  voucherNumber: string;
  voucherType: string;
  voucherDate: string;
  optional: boolean;
  totalAmount: string | number;
  currency: string | null;
  locationName: string | null;
  createdAt: string;
};

function parse(read: SavedStockQueryRead, now: number) {
  if (read.page !== "/vouchers" || !isCurrentDefaultRead(read, now)) return null;
  const url = new URL(read.label, "https://offline.invalid");
  if (
    url.pathname !== offlineApi.offlineVoucherHistory ||
    [...url.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key))
  )
    return null;
  try {
    const body = JSON.parse(read.body) as Record<string, unknown>;
    const scope = body.scope as Record<string, unknown> | undefined;
    const rows = body.rows as unknown;
    if (
      body.basisVersion !== "offline-voucher-history-v1" ||
      body.complete !== true ||
      !scope ||
      scope.startDate !== url.searchParams.get("startDate") ||
      scope.endDate !== url.searchParams.get("endDate") ||
      !Array.isArray(rows) ||
      rows.length > 5_000 ||
      !rows.every((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) return false;
        const row = value as Record<string, unknown>;
        return (
          Number.isSafeInteger(row.id) &&
          Number(row.id) > 0 &&
          typeof row.voucherNumber === "string" &&
          typeof row.voucherType === "string" &&
          typeof row.voucherDate === "string" &&
          typeof row.optional === "boolean" &&
          ["string", "number"].includes(typeof row.totalAmount) &&
          (row.currency === null || typeof row.currency === "string") &&
          (row.locationName === null || typeof row.locationName === "string") &&
          typeof row.createdAt === "string"
        );
      })
    )
      return null;
    return { rows: rows as Voucher[], scope: `${scope.startDate} to ${scope.endDate}`, cachedAt: read.cachedAt };
  } catch {
    return null;
  }
}

export function OfflineVoucherList({ reads, now }: { reads: readonly SavedStockQueryRead[]; now: number }) {
  const saved = reads
    .map((read) => parse(read, now))
    .filter((value): value is NonNullable<ReturnType<typeof parse>> => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4" aria-labelledby="offline-voucher-list-heading">
      <h2 id="offline-voucher-list-heading" className="text-xl font-semibold">
        Saved Vouchers
      </h2>
      <p>
        Genuine voucher history · read only. Opening, editing, finalizing, importing, posting, and exports require a
        connection.
      </p>
      {!saved ? (
        <p role="status">No exact saved voucher-history period is available. Daybook rows are not substituted.</p>
      ) : (
        <>
          <p>
            Exact saved scope {saved.scope} · captured {formatDateTime(saved.cachedAt)}
          </p>
          <ErpListTable pageKey="offline-voucher-list" scrollLabel="Saved vouchers" mobileLayout="cards">
            <TableHeader>
              <TableRow>
                <TableHead>Number</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saved.rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.voucherNumber}</TableCell>
                  <TableCell>{row.voucherDate}</TableCell>
                  <TableCell>{row.voucherType}</TableCell>
                  <TableCell>{row.locationName || "—"}</TableCell>
                  <TableCell>
                    {row.totalAmount} {row.currency}
                  </TableCell>
                  <TableCell>{row.optional ? "Optional" : "Posted"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
