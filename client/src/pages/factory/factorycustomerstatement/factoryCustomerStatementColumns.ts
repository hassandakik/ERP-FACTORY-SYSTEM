import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { BalanceEntry } from "./statementHelpers";
import { factorySalesText } from "@/i18n/catalog/factory-sales";

const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/*
 * /api/factory/customers/:id/statement returns every balance row of the
 * customer for the selected dates, with the running balance worked out on the
 * server. Rules run after the destination and date toolbar; each row keeps its
 * server balance. Debit, Credit, Balance and Side are posted money values and
 * are never facets; Bales and Kg are quantities.
 */
export const factoryCustomerStatementColumns = defineLoadedTableColumns(
  ["date", "type", "container", "destination", "bales", "kg"] as const,
  labelSet(
    {
      date: "factory-sales.date",
      type: "factory-sales.type",
      container: "factory-sales.container2",
      destination: "factory-sales.destination2",
      bales: "factory-sales.bales2",
      kg: "factory-sales.kg13",
    },
    factorySalesText
  ),
  { date: "date", type: "text", container: "text", destination: "text", bales: "number", kg: "number" },
  {
    date: (row: BalanceEntry) => (row.transactionDate ? String(row.transactionDate).slice(0, 10) : null),
    type: (row: BalanceEntry) => text(row.transactionType),
    container: (row: BalanceEntry) => text(row.containerNumber),
    destination: (row: BalanceEntry) => text(row.destination),
    bales: (row: BalanceEntry) => (row.totalQtyBales == null ? null : String(row.totalQtyBales)),
    kg: (row: BalanceEntry) => (row.totalWeightKg == null ? null : String(row.totalWeightKg)),
  }
);
