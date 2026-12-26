import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { AccountStatementRow } from "./AccountTransactionRowsModel";
import { accountsText } from "@/i18n/catalog/accounts";

export const accountStatementColumns = defineLoadedTableColumns(
  ["date", "particulars", "type"] as const,
  {
    get date() {
      return accountsText("accounts.date");
    },
    get particulars() {
      return accountsText("accounts.particulars");
    },
    get type() {
      return accountsText("accounts.type");
    },
  },
  { date: "date", particulars: "text", type: "text" },
  {
    date: (row: AccountStatementRow) => row.voucherDate || null,
    particulars: (row) => row.voucherDescription || row.narration || null,
    type: (row) => row.voucherType || null,
  }
);
