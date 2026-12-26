import { type RowsExportColumn } from "@/components/export/RowsExportMenu";
import {
  getRowTotalOwed,
  rowCommissionDisplay,
  rowUsesCanonical,
  type StatementRow,
} from "./useFactorySupplierStatementState";
import { factorySuppliersText } from "@/i18n/catalog/factory-suppliers";
type FormatDate = (date: string) => string;
type StatementColumns = RowsExportColumn<StatementRow>[];

/** Columns of a currency group's container table, as the page shows them. */
export function statementContainerColumns(formatDate: FormatDate): StatementColumns {
  return [
    { header: factorySuppliersText("factory-suppliers.container"), value: (c) => c.containerNumber },
    { header: factorySuppliersText("factory-suppliers.date"), value: (c) => (c.date ? formatDate(c.date) : null) },
    { header: factorySuppliersText("factory-suppliers.origin"), value: (c) => c.origin },
    { header: factorySuppliersText("factory-suppliers.status"), value: (c) => c.status },
    {
      header: factorySuppliersText("factory-suppliers.kg2"),
      value: (c) => parseFloat(c.actualReceivedKg || c.totalKg || "0"),
      type: "number",
    },
    {
      header: factorySuppliersText("factory-suppliers.rate"),
      value: (c) => parseFloat(c.ratePerKg || "0"),
      type: "number",
    },
    { header: factorySuppliersText("factory-suppliers.goodsValue"), value: (c) => parseFloat(c.value), type: "number" },
    {
      header: factorySuppliersText("factory-suppliers.commission"),
      value: (c) => rowCommissionDisplay(c).amount || null,
      type: "number",
    },
    {
      header: factorySuppliersText("factory-suppliers.commissionCurrency"),
      value: (c) => (rowCommissionDisplay(c).amount > 0 ? rowCommissionDisplay(c).currency : null),
    },
    {
      header: factorySuppliersText("factory-suppliers.commissionBasis"),
      value: (c) => (rowCommissionDisplay(c).amount > 0 ? (rowUsesCanonical(c) ? "canonical" : "est.") : null),
    },
    { header: factorySuppliersText("factory-suppliers.totalOwed"), value: (c) => getRowTotalOwed(c), type: "number" },
    {
      header: factorySuppliersText("factory-suppliers.totalBasis"),
      value: (c) => (rowUsesCanonical(c) ? "all-in" : "est."),
    },
  ];
}

/** Columns of the "Commission Earned (as Broker)" table. */
export function brokerCommissionColumns(formatDate: FormatDate): StatementColumns {
  return [
    { header: factorySuppliersText("factory-suppliers.container"), value: (c) => c.containerNumber },
    { header: factorySuppliersText("factory-suppliers.purchaseSupplier"), value: (c) => c.supplierName },
    {
      header: factorySuppliersText("factory-suppliers.date"),
      value: (c) => (c.arrivalDate ? formatDate(c.arrivalDate) : null),
    },
    { header: factorySuppliersText("factory-suppliers.status"), value: (c) => c.status },
    {
      header: factorySuppliersText("factory-suppliers.commissionEarned2"),
      value: (c) => parseFloat(c.commissionAmount || "0"),
      type: "number",
    },
    { header: factorySuppliersText("factory-suppliers.currency"), value: (c) => c.commissionCurrencyCode || "USD" },
  ];
}

// ─── Component ───────────────────────────────────────────────────────────────
