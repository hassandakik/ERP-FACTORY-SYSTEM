import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { AccountStatementRow } from "./AccountTransactionRowsModel";

export const accountStatementColumns = defineLoadedTableColumns(
  ["date", "particulars", "type"] as const,
  { date: "Date", particulars: "Particulars", type: "Type" },
  { date: "date", particulars: "text", type: "text" },
  {
    date: (row: AccountStatementRow) => row.voucherDate || null,
    particulars: (row) => row.voucherDescription || row.narration || null,
    type: (row) => row.voucherType || null,
  }
);
