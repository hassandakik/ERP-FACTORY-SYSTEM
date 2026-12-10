// Extracted from ./AgentStatementPanel.tsx to keep that module under the source-size cap.
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import type { Account, GroupedVoucher } from "./agentStatementMath";
import { voucherTypePillClass } from "@/lib/statusColors";

export function voucherBadgeClass(type: string) {
  return voucherTypePillClass(type);
}

export interface AgentStatementPanelProps {
  companyName: string | undefined;
  selectedAccount: Account;
  fxWallet?: {
    state: { usd: string; eur: string; eurBookUsd: string };
    currentUsd: string | null;
    synchronized: boolean;
  };
  periodFilter: PeriodFilterValue;
  onPeriodChange: (value: PeriodFilterValue) => void;
  statement?: {
    vouchersWithBalance: GroupedVoucher[];
    openingBalance: number;
    periodDebit: number;
    periodCredit: number;
    closingBalance: number;
  };
  statementLoading: boolean;
  statementError?: string;
  retryStatement: () => void;
  retryingStatement: boolean;
  onExportExcel: () => void;
  onClearAccount: () => void;
  formatAmount: (value: number) => string;
  formatDisplayDate: (date: Date | string) => string;
  /** Phone layout: the statement is its own screen with Back to the agent list. */
  phone?: boolean;
}
