// Extracted from ./AgentStatementPanelView.tsx
import { agentStatementColumns, agentStatementLines, agentStatementRowProps } from "./agentStatementLines";
import type { Account } from "@/pages/agents/agentStatementMath";
import type { GroupedVoucher } from "@/pages/agents/agentStatementMath";
import { BLUE_HEAD_CLASS } from "@/components/pageLook";
import { DataTable } from "@/components/ui/data-table";

export function AgentStatementTransactionsTable({
  selectedAccount,
  openingBalance,
  formatAmount,
  openingSide,
  vouchersWithBalance,
  phone,
  periodDebit,
  periodCredit,
  closingSide,
  closingBalance,
  shownIds,
  noMatches,
}: {
  selectedAccount: Account;
  openingBalance: number;
  formatAmount: (value: number) => string;
  openingSide: "Dr" | "Cr";
  vouchersWithBalance: GroupedVoucher[];
  phone: boolean;
  periodDebit: number;
  periodCredit: number;
  closingSide: "Dr" | "Cr";
  closingBalance: number;
  /** Vouchers the column rules keep on screen; the rest stay in the printed statement only. */
  shownIds: ReadonlySet<number>;
  noMatches: boolean;
}) {
  const isSupplier = selectedAccount.type === "supplier";
  const debtorSide = isSupplier ? -openingBalance : openingBalance;
  const columns = agentStatementColumns({
    phone,
    accountType: selectedAccount.type,
    formatAmount,
    opening: {
      debit: debtorSide > 0 ? formatAmount(Math.abs(openingBalance)) : "—",
      credit: debtorSide < 0 ? formatAmount(Math.abs(openingBalance)) : "—",
      balance: Math.abs(openingBalance),
      side: openingSide,
    },
    closing: { debit: periodDebit, credit: periodCredit, balance: Math.abs(closingBalance), side: closingSide },
  });
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card print:rounded-none print:border-0">
      <DataTable
        rows={agentStatementLines(vouchersWithBalance, noMatches)}
        rowKey={(line) => (line.kind === "voucher" ? line.voucher.voucherId : line.kind)}
        rowProps={(line) => agentStatementRowProps(line, shownIds)}
        columns={columns}
        className={BLUE_HEAD_CLASS}
      />
    </div>
  );
}
