import type { History } from "./CentralizedSupplierHistoryPanel";
import { DataTable } from "@/components/ui/data-table";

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
        <DataTable
          mobileLayout="cards"
          rows={h.rows}
          rowKey={(row) => row.entryId}
          columns={[
            { id: "date", header: "Date", cell: (row) => row.bookedDate },
            { id: "company", header: "Company", cell: (row) => row.companyName ?? row.companyId },
            { id: "reference", header: "Reference", cell: (row) => row.voucherNumber },
            { id: "type", header: "Type", cell: (row) => row.voucherType },
            {
              id: "description",
              header: "Description",
              cell: (row) => row.narration ?? row.description,
              phone: "wide",
              className: "whitespace-normal [overflow-wrap:anywhere]",
            },
            { id: "debit", header: "Dr (USD)", cell: (row) => row.debit },
            { id: "credit", header: "Cr (USD)", cell: (row) => row.credit },
            {
              id: "native",
              header: "Native amount",
              cell: (row) => (
                <>
                  {row.transactionCurrency} {row.transactionDebit ?? "—"} / {row.transactionCredit ?? "—"}
                </>
              ),
            },
            {
              id: "status",
              header: "Status",
              cell: (row) =>
                row.deleted
                  ? "Deleted"
                  : row.optional
                    ? "Optional"
                    : row.countsInHistoricalBalance
                      ? "Original posted line"
                      : "Reference only",
            },
          ]}
        />
      </div>
      <details className="mt-2">
        <summary className="min-h-11 cursor-pointer text-sm font-medium">Original purchase orders</summary>
        <div
          className="max-h-60 min-w-0 overflow-auto"
          role="region"
          aria-label="Original purchase orders"
          tabIndex={0}
        >
          <DataTable
            mobileLayout="cards"
            rows={h.purchaseOrders}
            rowKey={(po) => po.poId}
            columns={[
              { id: "po", header: "PO", cell: (po) => po.poNumber },
              { id: "company", header: "Original company", cell: (po) => po.companyId },
              { id: "container", header: "Container", cell: (po) => po.containerNumber ?? "—" },
              { id: "status", header: "Original status", cell: (po) => po.containerStatus ?? "—" },
            ]}
          />
        </div>
      </details>
    </details>
  );
}
