import type { History } from "./CentralizedSupplierHistoryPanel";
import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";

type ArchiveRow = History["history"]["rows"][number];
type ArchivePurchaseOrder = History["history"]["purchaseOrders"][number];

function rowStatus(row: ArchiveRow): string {
  if (row.deleted) return "Deleted";
  if (row.optional) return "Optional";
  return row.countsInHistoricalBalance ? "Original posted line" : "Reference only";
}

const transactionColumns: DataTableColumnInput<ArchiveRow>[] = [
  { id: "date", header: "Date", value: (row) => row.bookedDate },
  { id: "company", header: "Company", value: (row) => row.companyName ?? row.companyId },
  { id: "reference", header: "Reference", value: (row) => row.voucherNumber },
  { id: "type", header: "Type", value: (row) => row.voucherType },
  {
    id: "description",
    header: "Description",
    value: (row) => row.narration ?? row.description,
    phone: "wide",
    className: "whitespace-normal [overflow-wrap:anywhere]",
  },
  { id: "debit", header: "Dr (USD)", value: (row) => row.debit },
  { id: "credit", header: "Cr (USD)", value: (row) => row.credit },
  {
    id: "native",
    header: "Native amount",
    cell: (row) => `${row.transactionCurrency} ${row.transactionDebit ?? "—"} / ${row.transactionCredit ?? "—"}`,
  },
  { id: "status", header: "Status", value: rowStatus },
];

const purchaseOrderColumns: DataTableColumnInput<ArchivePurchaseOrder>[] = [
  { id: "po", header: "PO", value: (po) => po.poNumber },
  { id: "company", header: "Original company", value: (po) => po.companyId },
  { id: "container", header: "Container", value: (po) => po.containerNumber ?? "—" },
  { id: "status", header: "Original status", value: (po) => po.containerStatus ?? "—" },
];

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
      <DataTable
        columns={transactionColumns}
        rows={h.rows}
        rowKey={(row) => row.entryId}
        mobileLayout="cards"
        maxHeight="18rem"
        scrollLabel="Original supplier transactions"
      />
      <details className="mt-2">
        <summary className="min-h-11 cursor-pointer text-sm font-medium">Original purchase orders</summary>
        <DataTable
          columns={purchaseOrderColumns}
          rows={h.purchaseOrders}
          rowKey={(po) => po.poId}
          mobileLayout="cards"
          maxHeight="15rem"
          scrollLabel="Original purchase orders"
        />
      </details>
    </details>
  );
}
