import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";

export interface LedgerMonthlyFilterRow {
  month: number;
  monthName: string;
  debit: number;
  credit: number;
  closingBalance: number;
}

export const ledgerMonthlyColumns = defineLoadedTableColumns(
  ["month", "debit", "credit", "net"] as const,
  { month: "Month", debit: "Debit", credit: "Credit", net: "Net Movement" },
  { month: "text", debit: "number", credit: "number", net: "number" },
  {
    month: (row: LedgerMonthlyFilterRow) => row.monthName || null,
    debit: (row) => (row.debit > 0 ? String(row.debit) : null),
    credit: (row) => (row.credit > 0 ? String(row.credit) : null),
    net: (row) => String(row.debit - row.credit),
  }
);
