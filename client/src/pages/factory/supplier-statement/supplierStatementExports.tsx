import { type RowsExportColumn } from "@/components/export/RowsExportMenu";
import {
  getRowTotalOwed,
  rowCommissionDisplay,
  rowUsesCanonical,
  type StatementRow,
} from "./useFactorySupplierStatementState";
type FormatDate = (date: string) => string;
type StatementColumns = RowsExportColumn<StatementRow>[];

/** Columns of a currency group's container table, as the page shows them. */
export function statementContainerColumns(formatDate: FormatDate): StatementColumns {
  return [
    { header: "Container", value: (c) => c.containerNumber },
    { header: "Date", value: (c) => (c.date ? formatDate(c.date) : null) },
    { header: "Origin", value: (c) => c.origin },
    { header: "Status", value: (c) => c.status },
    { header: "Kg", value: (c) => parseFloat(c.actualReceivedKg || c.totalKg || "0"), type: "number" },
    { header: "Rate", value: (c) => parseFloat(c.ratePerKg || "0"), type: "number" },
    { header: "Goods Value", value: (c) => parseFloat(c.value), type: "number" },
    { header: "Commission", value: (c) => rowCommissionDisplay(c).amount || null, type: "number" },
    {
      header: "Commission Currency",
      value: (c) => (rowCommissionDisplay(c).amount > 0 ? rowCommissionDisplay(c).currency : null),
    },
    {
      header: "Commission Basis",
      value: (c) => (rowCommissionDisplay(c).amount > 0 ? (rowUsesCanonical(c) ? "canonical" : "est.") : null),
    },
    { header: "Total Owed", value: (c) => getRowTotalOwed(c), type: "number" },
    { header: "Total Basis", value: (c) => (rowUsesCanonical(c) ? "all-in" : "est.") },
  ];
}

/** Columns of the "Commission Earned (as Broker)" table. */
export function brokerCommissionColumns(formatDate: FormatDate): StatementColumns {
  return [
    { header: "Container", value: (c) => c.containerNumber },
    { header: "Purchase Supplier", value: (c) => c.supplierName },
    { header: "Date", value: (c) => (c.arrivalDate ? formatDate(c.arrivalDate) : null) },
    { header: "Status", value: (c) => c.status },
    { header: "Commission Earned", value: (c) => parseFloat(c.commissionAmount || "0"), type: "number" },
    { header: "Currency", value: (c) => c.commissionCurrencyCode || "USD" },
  ];
}

// ─── Component ───────────────────────────────────────────────────────────────
