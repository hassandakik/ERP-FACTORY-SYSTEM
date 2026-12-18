import type { History } from "./CentralizedSupplierHistoryPanel";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/** Read-only original history, kept separate from the current ledger. */
export function OriginalSupplierArchive({ historyDigest, history: h }: History) {
  return (
    <details className="min-w-0 space-y-2 rounded-lg border p-3">
      <summary className="min-h-11 cursor-pointer text-sm font-medium [overflow-wrap:anywhere]">
        {h.originalSupplier.code} — {h.originalSupplier.name} · Original company #{h.sourceCompanyId} · {h.cutoverDate}
      </summary>
      <p className="text-xs">
        Original opening: {h.opening} · Original closing: {h.originalClosing} (debit positive) ·{" "}
        {h.purchaseOrders.length} original POs
      </p>
      <p className="break-all text-xs text-muted-foreground">Evidence SHA-256: {historyDigest}</p>
      <div
        className="max-h-72 min-w-0 overflow-auto"
        role="region"
        aria-label="Original supplier transactions"
        tabIndex={0}
      >
        <Table mobileLayout="cards">
          <TableHeader>
            <TableRow>
              {[
                "Date",
                "Company",
                "Reference",
                "Type",
                "Description",
                "Dr (USD)",
                "Cr (USD)",
                "Native amount",
                "Status",
              ].map((x) => (
                <TableHead key={x}>{x}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {h.rows.map((row) => (
              <TableRow key={row.entryId}>
                <TableCell>{row.bookedDate}</TableCell>
                <TableCell>{row.companyName ?? row.companyId}</TableCell>
                <TableCell>{row.voucherNumber}</TableCell>
                <TableCell>{row.voucherType}</TableCell>
                <TableCell data-mobile-cell="wide" className="whitespace-normal [overflow-wrap:anywhere]">
                  {row.narration ?? row.description}
                </TableCell>
                <TableCell>{row.debit}</TableCell>
                <TableCell>{row.credit}</TableCell>
                <TableCell>
                  {row.transactionCurrency} {row.transactionDebit ?? "—"} / {row.transactionCredit ?? "—"}
                </TableCell>
                <TableCell>
                  {row.deleted
                    ? "Deleted"
                    : row.optional
                      ? "Optional"
                      : row.countsInHistoricalBalance
                        ? "Original posted line"
                        : "Reference only"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <details className="mt-2">
        <summary className="min-h-11 cursor-pointer text-sm font-medium">Original purchase orders</summary>
        <div
          className="max-h-60 min-w-0 overflow-auto"
          role="region"
          aria-label="Original purchase orders"
          tabIndex={0}
        >
          <Table mobileLayout="cards">
            <TableHeader>
              <TableRow>
                <TableHead>PO</TableHead>
                <TableHead>Original company</TableHead>
                <TableHead>Container</TableHead>
                <TableHead>Original status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {h.purchaseOrders.map((po) => (
                <TableRow key={po.poId}>
                  <TableCell>{po.poNumber}</TableCell>
                  <TableCell>{po.companyId}</TableCell>
                  <TableCell>{po.containerNumber ?? "—"}</TableCell>
                  <TableCell>{po.containerStatus ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </details>
    </details>
  );
}
