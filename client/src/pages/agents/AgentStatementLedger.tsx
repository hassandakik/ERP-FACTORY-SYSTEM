// Extracted from ./AgentStatementPanelView.tsx: the printable ledger table and its column rules.
import { useMemo, type ReactNode } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { balanceSideLabel } from "./agentStatementMath";
import { agentStatementColumns } from "./agentStatementColumns";
import type { AgentStatementPanelProps } from "./AgentStatementPanelTypes";
import { AgentStatementTransactionsTable } from "./AgentStatementTransactionsTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog } from "@/i18n/catalog/agents";

type LedgerProps = Pick<AgentStatementPanelProps, "companyName" | "selectedAccount" | "formatAmount"> & {
  statement: NonNullable<AgentStatementPanelProps["statement"]>;
  phone: boolean;
  periodLabel: string;
  printRef: React.RefObject<HTMLDivElement | null>;
  /** Print-only header rendered inside the printed area, above the table. */
  children: ReactNode;
};

/**
 * Column rules run over the complete statement chain after its running
 * balances. They hide rows on screen only: cards, opening/closing rows, export
 * and the printed copy keep every voucher. The scope changes with the company,
 * account and period, so each statement starts with no rules.
 */
export function AgentStatementLedger(props: LedgerProps) {
  const { t } = useModuleTranslation(agentsCatalog);
  const { companyName, selectedAccount, statement, phone, formatAmount, periodLabel, printRef, children } = props;
  const { selectedCompany } = useCompany();
  const { openingBalance, periodDebit, periodCredit, closingBalance, vouchersWithBalance } = statement;
  const scope = [selectedCompany?.id, companyName, selectedAccount.type, selectedAccount.id, periodLabel].join(":");
  const rules = useToolbarColumnRules(
    vouchersWithBalance,
    agentStatementColumns,
    scope,
    "agent-statement",
    t("agents.agentStatementFilters")
  );
  const shownIds = useMemo(() => new Set(rules.filteredRows.map((v) => v.voucherId)), [rules.filteredRows]);
  return (
    <>
      {rules.controls && <div className="print:hidden">{rules.controls}</div>}
      <div ref={printRef} className="print-container">
        {children}
        <AgentStatementTransactionsTable
          selectedAccount={selectedAccount}
          openingBalance={openingBalance}
          formatAmount={formatAmount}
          openingSide={balanceSideLabel(openingBalance, selectedAccount.type)}
          vouchersWithBalance={vouchersWithBalance}
          phone={phone}
          periodDebit={periodDebit}
          periodCredit={periodCredit}
          closingSide={balanceSideLabel(closingBalance, selectedAccount.type)}
          closingBalance={closingBalance}
          shownIds={shownIds}
          noMatches={rules.noMatches}
        />
      </div>
    </>
  );
}
