import type { DataTableColumn } from "@/components/ui/data-table";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { FactorySalesMessage } from "@/i18n/catalog/factory-sales";
import { formatCount, formatNumber } from "@/lib/format/numbers";
import { sumRows } from "@/lib/sumRows";
import type { CustomerOrder } from "./useFactoryPendingInvoicesState";

export const ORDER_NUMBER_TO_NOTES_COLUMNS: DataTableColumn<CustomerOrder>[] = [
  {
    id: "orderNumber",
    header: <FactorySalesMessage k="factory-sales.order2" />,
    className: "font-mono",
    cellProps: (order) => ({ "data-testid": `text-order-number-${order.id}` }),
    cell: (order) => order.invoiceNumber || `#${order.id}`,
  },
  {
    id: "customer",
    header: uiLabel("customer"),
    cellProps: (order) => ({ "data-testid": `text-customer-name-${order.id}` }),
    cell: (order) => order.customerName,
  },
  {
    id: "proforma",
    header: <FactorySalesMessage k="factory-sales.proforma" />,
    className: "text-sm text-muted-foreground",
    cellProps: (order) => ({ "data-testid": `text-proforma-${order.id}` }),
    cell: (order) => order.proformaName || <span className="text-muted-foreground/50">—</span>,
  },
  {
    id: "container",
    header: uiLabel("container"),
    className: "font-mono text-sm",
    cellProps: (order) => ({ "data-testid": `text-container-${order.id}` }),
    cell: (order) => order.containerNumber || <span className="text-muted-foreground/50">—</span>,
  },
  {
    id: "notes",
    header: uiLabel("notes"),
    className: "text-sm max-w-[200px] truncate",
    cellProps: (order) => ({
      "data-testid": `text-notes-${order.id}`,
      title: order.containerNotes ?? undefined,
    }),
    cell: (order) => order.containerNotes || <span className="text-muted-foreground/50">—</span>,
  },
];

type FormatDate = (value: string) => string;

export const orderDateColumn = (formatDisplayDate: FormatDate): DataTableColumn<CustomerOrder> => ({
  id: "date",
  header: uiLabel("date"),
  className: "font-mono text-sm",
  cellProps: (order) => ({ "data-testid": `text-order-date-${order.id}` }),
  cell: (order) => (order.orderDate ? formatDisplayDate(order.orderDate) : "-"),
});

export const BALES_TO_TOTAL_COLUMNS: DataTableColumn<CustomerOrder>[] = [
  {
    id: "bales",
    header: uiLabel("bales"),
    numeric: true,
    className: "font-mono",
    cellProps: (order) => ({ "data-testid": `text-total-bales-${order.id}` }),
    cell: (order) => order.totalQtyBales ?? "-",
    total: (rows) => formatCount(sumRows(rows, (order) => order.totalQtyBales)),
  },
  {
    id: "total",
    header: uiLabel("total"),
    numeric: true,
    className: "font-mono font-semibold",
    cellProps: (order) => ({ "data-testid": `text-grand-total-${order.id}` }),
    cell: (order) =>
      formatNumber(parseFloat(order.grandTotal || "0"), {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }),
    total: (rows) =>
      formatNumber(
        sumRows(rows, (order) => order.grandTotal),
        { minimumFractionDigits: 0, maximumFractionDigits: 2 }
      ),
  },
];
