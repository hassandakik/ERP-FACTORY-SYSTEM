import type { History } from "./CentralizedSupplierHistoryPanel";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog, suppliersText } from "@/i18n/catalog/suppliers";

type ArchiveRow = History["history"]["rows"][number];
type ArchivePurchaseOrder = History["history"]["purchaseOrders"][number];

function archiveStatus(row: ArchiveRow): string {
  if (row.deleted) return suppliersText("suppliers.deleted");
  if (row.optional) return suppliersText("suppliers.optional");
  return row.countsInHistoricalBalance
    ? suppliersText("suppliers.originalPostedLine")
    : suppliersText("suppliers.referenceOnly");
}

const ROW_COLUMNS: DataTableColumn<ArchiveRow>[] = [
  {
    id: "date",
    get header() {
      return suppliersText("suppliers.date");
    },
    value: (row) => row.bookedDate,
  },
  {
    id: "company",
    get header() {
      return suppliersText("suppliers.company");
    },
    value: (row) => row.companyName ?? row.companyId,
  },
  {
    id: "reference",
    get header() {
      return suppliersText("suppliers.reference");
    },
    value: (row) => row.voucherNumber,
  },
  {
    id: "type",
    get header() {
      return suppliersText("suppliers.type");
    },
    value: (row) => row.voucherType,
  },
  {
    id: "description",
    get header() {
      return suppliersText("suppliers.description");
    },
    value: (row) => row.narration ?? row.description,
    className: "whitespace-normal [overflow-wrap:anywhere]",
    phone: "wide",
  },
  {
    id: "debit",
    get header() {
      return suppliersText("suppliers.drUsd");
    },
    value: (row) => row.debit,
  },
  {
    id: "credit",
    get header() {
      return suppliersText("suppliers.crUsd");
    },
    value: (row) => row.credit,
  },
  {
    id: "native",
    get header() {
      return suppliersText("suppliers.nativeAmount");
    },
    cell: (row) => `${row.transactionCurrency} ${row.transactionDebit ?? "—"} / ${row.transactionCredit ?? "—"}`,
  },
  {
    id: "status",
    get header() {
      return suppliersText("suppliers.status");
    },
    cell: archiveStatus,
  },
];

const PURCHASE_ORDER_COLUMNS: DataTableColumn<ArchivePurchaseOrder>[] = [
  { id: "po", header: "PO", value: (po) => po.poNumber },
  {
    id: "company",
    get header() {
      return suppliersText("suppliers.originalCompany2");
    },
    value: (po) => po.companyId,
  },
  {
    id: "container",
    get header() {
      return suppliersText("suppliers.container");
    },
    value: (po) => po.containerNumber ?? "—",
  },
  {
    id: "status",
    get header() {
      return suppliersText("suppliers.originalStatus");
    },
    value: (po) => po.containerStatus ?? "—",
  },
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
        scrollLabel={t("suppliers.originalSupplierTransactions")}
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
          scrollLabel={t("suppliers.originalPurchaseOrders")}
        />
      </details>
    </details>
  );
}
