import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { FxTransfer, StatementDisplayRow } from "./factorySupplierTypes";
import { factorySuppliersText } from "@/i18n/catalog/factory-suppliers";

/**
 * Account Ledger rules over every statement row the date toolbar keeps.
 * Amount and Balance are money and are never filter options; running balances
 * are computed over the whole ledger before any rule, and the summary cards,
 * Net Balance rows and export keep the toolbar scope.
 */
export function supplierLedgerColumns(statusDisplayLabel: (status: string) => string) {
  return defineLoadedTableColumns(
    ["date", "type", "reference", "status", "detail"] as const,
    {
      date: factorySuppliersText("factory-suppliers.date"),
      type: factorySuppliersText("factory-suppliers.type"),
      reference: factorySuppliersText("factory-suppliers.reference"),
      status: factorySuppliersText("factory-suppliers.status"),
      detail: factorySuppliersText("factory-suppliers.details"),
    },
    { date: "date", type: "text", reference: "text", status: "text", detail: "text" },
    {
      date: (row: StatementDisplayRow) => (row.date ? row.date.slice(0, 10) : null),
      type: (row: StatementDisplayRow) => row.type.toUpperCase(),
      // Payment references carry the native amount and rate; the facet uses the bare reference.
      reference: (row: StatementDisplayRow) => row.filterRef ?? row.ref,
      status: (row: StatementDisplayRow) => (row.status ? statusDisplayLabel(row.status) : null),
      detail: (row: StatementDisplayRow) => row.detail || null,
    }
  );
}

export function fxTransferDirection(transfer: FxTransfer, statementSupplierId: number): string {
  if (transfer.toSupplierId === transfer.fromSupplierId)
    return factorySuppliersText("factory-suppliers.internalSettlement");
  return transfer.toSupplierId === statementSupplierId
    ? factorySuppliersText("factory-suppliers.transferIn")
    : factorySuppliersText("factory-suppliers.transferOut");
}

/**
 * FX Settlement Log rules over every transfer the statement returns for this
 * supplier. The native amount, rate and USD cost are never filter options.
 */
export function fxTransferColumns(statementSupplierId: number) {
  return defineLoadedTableColumns(
    ["date", "type", "currency"] as const,
    {
      date: factorySuppliersText("factory-suppliers.date"),
      type: factorySuppliersText("factory-suppliers.type"),
      currency: factorySuppliersText("factory-suppliers.currency"),
    },
    { date: "date", type: "text", currency: "text" },
    {
      date: (transfer: FxTransfer) => (transfer.date ? transfer.date.slice(0, 10) : null),
      type: (transfer: FxTransfer) => fxTransferDirection(transfer, statementSupplierId),
      currency: (transfer: FxTransfer) => transfer.fromCurrencyCode || null,
    }
  );
}
