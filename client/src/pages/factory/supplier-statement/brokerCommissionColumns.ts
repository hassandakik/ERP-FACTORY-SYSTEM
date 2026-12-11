import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { StatementRow } from "./useFactorySupplierStatementState";

const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/*
 * The Commission Earned (as Broker) table lists every broker container of the
 * supplier statement the server returns for the selected company (the same
 * complete response the currency-pool tables filter). Container, Purchase
 * Supplier, Date, Status and Currency rules narrow the rows on screen. The
 * commission amounts are in mixed currencies and are never a facet; the Total
 * Commission Earned line and the statement export keep the whole list.
 */
export const brokerCommissionTableColumns = defineLoadedTableColumns(
  ["container", "supplier", "date", "status", "currency"] as const,
  { container: "Container", supplier: "Purchase Supplier", date: "Date", status: "Status", currency: "Currency" },
  { container: "text", supplier: "text", date: "date", status: "text", currency: "text" },
  {
    container: (row: StatementRow) => text(row.containerNumber),
    supplier: (row: StatementRow) => text(row.supplierName),
    date: (row: StatementRow) => (row.arrivalDate ? String(row.arrivalDate).slice(0, 10) : null),
    status: (row: StatementRow) => text(row.status),
    currency: (row: StatementRow) => text(row.commissionCurrencyCode) ?? "USD",
  }
);
