import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { GroupedVoucher } from "./agentStatementMath";
import { agentsText } from "@/i18n/catalog/agents";

const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/*
 * The agent statement (Agents and Global Ledger) reads every page of the
 * account's complete-history snapshot before it renders, and the running
 * balance of each voucher is worked out over that whole chain. Date, Type and
 * Particulars rules narrow the rows on screen only: each row keeps its running
 * balance, the opening/closing rows, the summary cards, the Excel export and
 * the printed statement keep the whole chain. Debit, Credit and Balance are
 * money and are never facets.
 */
export const agentStatementColumns = defineLoadedTableColumns(
  ["date", "type", "particulars"] as const,
  {
    get date() {
      return agentsText("agents.date");
    },
    get type() {
      return agentsText("agents.type");
    },
    get particulars() {
      return agentsText("agents.particulars");
    },
  },
  { date: "date", type: "text", particulars: "text" },
  {
    date: (row: GroupedVoucher) => text(row.voucherDate)?.slice(0, 10) ?? null,
    type: (row: GroupedVoucher) => text(row.voucherType),
    particulars: (row: GroupedVoucher) => text(row.narration) ?? text(row.voucherDescription),
  }
);
