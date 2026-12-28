import { Badge } from "@/components/ui/badge";
import type { DataTableColumn } from "@/components/ui/data-table";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { SuppliersMessage, suppliersText } from "@/i18n/catalog/suppliers";
import { formatDate } from "@/lib/format";
import { voucherTypePillClass } from "@/lib/statusColors";
import { sumRows } from "@/lib/sumRows";
import type { SupplierLedgerRow } from "@/pages/suppliers/supplierDisplay";

type SupplierLedgerTableRow = { txn: SupplierLedgerRow; isPayment: boolean };

export const DATE_TO_TYPE_COLUMNS: DataTableColumn<SupplierLedgerTableRow>[] = [
  {
    id: "date",
    header: uiLabel("date"),
    className: "py-2.5 font-mono text-muted-foreground whitespace-nowrap",
    cell: ({ txn }) => (txn.date ? formatDate(txn.date) : "-"),
  },
  {
    id: "company",
    header: uiLabel("company"),
    className: "py-2.5",
    cell: ({ txn }) => (
      <Badge variant="secondary" className="text-xs">
        {txn.companyName}
      </Badge>
    ),
  },
  {
    id: "destination",
    header: uiLabel("destination"),
    className: "py-2.5",
    cell: ({ txn }) => txn.destinationCompanyName || suppliersText("suppliers.unassigned"),
  },
  {
    id: "type",
    header: uiLabel("type"),
    className: "py-2.5",
    cell: ({ txn, isPayment }) => (
      <Badge
        variant="secondary"
        className={`text-xs ${voucherTypePillClass(isPayment ? "Payment" : txn.voucherType, "")}`}
      >
        {isPayment ? <SuppliersMessage k="suppliers.payment" /> : txn.voucherType}
      </Badge>
    ),
  },
];

export const debitCreditColumns = (
  formatAmount: (value: number) => string
): DataTableColumn<SupplierLedgerTableRow>[] => [
  {
    id: "debit",
    header: uiLabel("debit"),
    numeric: true,
    className: "py-2.5 font-mono",
    cell: ({ txn }) => (txn.debit > 0 ? formatAmount(txn.debit) : "—"),
    total: (rows) => formatAmount(sumRows(rows, ({ txn }) => txn.debit)),
  },
  {
    id: "credit",
    header: uiLabel("credit"),
    numeric: true,
    className: "py-2.5 font-mono",
    cell: ({ txn }) => (txn.credit > 0 ? formatAmount(txn.credit) : "—"),
    total: (rows) => formatAmount(sumRows(rows, ({ txn }) => txn.credit)),
  },
];
