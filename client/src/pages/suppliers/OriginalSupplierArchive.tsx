import type { History } from "./CentralizedSupplierHistoryPanel";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";

type ArchiveRow = History["history"]["rows"][number];
type ArchivePurchaseOrder = History["history"]["purchaseOrders"][number];

function archiveStatus(row: ArchiveRow): string {
  if (row.deleted) return "Deleted";
  if (row.optional) return "Optional";
  return row.countsInHistoricalBalance ? "Original posted line" : "Reference only";
}

const ROW_COLUMNS: DataTableColumn<ArchiveRow>[] = [
  { id: "date", header: "Date", value: (row) => row.bookedDate },
  { id: "company", header: "Company", value: (row) => row.companyName ?? row.companyId },
  { id: "reference", header: "Reference", value: (row) => row.voucherNumber },
  { id: "type", header: "Type", value: (row) => row.voucherType },
  {
    id: "description",
    header: "Description",
    value: (row) => row.narration ?? row.description,
    className: "whitespace-normal [overflow-wrap:anywhere]",
    phone: "wide",
  },
  { id: "debit", header: "Dr (USD)", value: (row) => row.debit },
  { id: "credit", header: "Cr (USD)", value: (row) => row.credit },
  {
    id: "native",
    header: "Native amount",
    cell: (row) => `${row.transactionCurrency} ${row.transactionDebit ?? "—"} / ${row.transactionCredit ?? "—"}`,
  },
  { id: "status", header: "Status", cell: archiveStatus },
];

const PURCHASE_ORDER_COLUMNS: DataTableColumn<ArchivePurchaseOrder>[] = [
  { id: "po", header: "PO", value: (po) => po.poNumber },
  { id: "company", header: "Original company", value: (po) => po.companyId },
  { id: "container", header: "Container", value: (po) => po.containerNumber ?? "—" },
  { id: "status", header: "Original status", value: (po) => po.containerStatus ?? "—" },
];

/** Read-only original history, kept separate from the current ledger. */
export function OriginalSupplierArchive({ historyDigest, history: h }: History) {
  const { t, tNode } = useModuleTranslation(suppliersCatalog);
  return (
    <details className="min-w-0 space-y-2 rounded-lg border p-3">
      <summary className="min-h-11 cursor-pointer text-sm font-medium [overflow-wrap:anywhere]">
        {tNode("suppliers.originalCompany", {
          code: h.originalSupplier.code,
          name: h.originalSupplier.name,
          sourceCompanyId: h.sourceCompanyId,
          cutoverDate: h.cutoverDate,
        })}
      </summary>
      <p className="text-xs">
        {tNode("suppliers.originalOpeningOriginalClosing", {
          opening: h.opening,
          originalClosing: h.originalClosing,
          count: h.purchaseOrders.length,
        })}
      </p>
      <p className="break-all text-xs text-muted-foreground">{tNode("suppliers.evidenceSha256", { historyDigest })}</p>
      <DataTable
        columns={ROW_COLUMNS}
        rows={h.rows}
        rowKey={(row) => row.entryId}
        mobileLayout="cards"
        maxHeight="18rem"
        scrollLabel="Original supplier transactions"
      />
      <details className="mt-2">
        <summary className="min-h-11 cursor-pointer text-sm font-medium">
          {t("suppliers.originalPurchaseOrders")}
        </summary>
        <DataTable
          columns={PURCHASE_ORDER_COLUMNS}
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
