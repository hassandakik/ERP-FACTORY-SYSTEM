import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { TransporterDetail } from "./FactoryTransportersPaymentDialog";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

type Transaction = TransporterDetail["transactions"][number];
const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/*
 * /api/factory/transporters/:id returns every charge and payment of the
 * transporter in the active company, with the running balance worked out on the
 * server. Date, Type and Description rules narrow the rows on screen only: each
 * row keeps its server balance, the TOTALS row and the summary cards keep the
 * whole statement, and the printed statement still lists every row. Charge,
 * Payment and Balance are money and are never facets.
 */
export const transporterStatementColumns = defineLoadedTableColumns(
  ["date", "type", "description"] as const,
  labelSet(
    { date: "factory-loading.date", type: "factory-loading.type", description: "factory-loading.description" },
    factoryLoadingText
  ),
  { date: "date", type: "text", description: "text" },
  {
    date: (row: Transaction) => text(row.txDate)?.slice(0, 10) ?? null,
    type: (row: Transaction) =>
      row.txType === "charge"
        ? factoryLoadingText("factory-loading.charge")
        : factoryLoadingText("factory-loading.payment"),
    description: (row: Transaction) => text(row.description),
  }
);
