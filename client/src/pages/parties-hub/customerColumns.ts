import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";

const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/*
 * /api/customers/stats returns every customer of the active company (non-POS)
 * with no row limit. The Customer rule runs after the search and hide-zero
 * controls. Balance is not a facet: it is a posted, FX-projected value.
 */
export const customerDirectoryColumns = defineLoadedTableColumns(
  ["customer"] as const,
  { customer: "Customer" },
  { customer: "text" },
  { customer: (row: { legalName: string }) => text(row.legalName) }
);

export interface CustomerStatementTxn {
  voucherDate?: string | null;
  voucherType?: string | null;
  narration?: string | null;
  voucherDescription?: string | null;
}

/*
 * /api/customers/:id/transactions returns every entry of the customer's ledger
 * in the active company, with no row limit. Running balances are computed over
 * every entry before any rule, so a rule never changes a balance; the opening
 * line and the Debit, Credit and closing footers keep the whole statement.
 */
export const customerStatementColumns = defineLoadedTableColumns(
  ["date", "type", "description"] as const,
  { date: "Date", type: "Type", description: "Description" },
  { date: "date", type: "text", description: "text" },
  {
    date: (line: { txn?: CustomerStatementTxn }) => text(line.txn?.voucherDate?.slice(0, 10)),
    type: (line: { txn?: CustomerStatementTxn }) => text(line.txn?.voucherType),
    description: (line: { txn?: CustomerStatementTxn }) =>
      text(line.txn?.narration) ?? text(line.txn?.voucherDescription),
  }
);
