// Extracted from ./AgentStatementPanel.tsx to keep that module under the source-size cap.
import { ErrorText } from "@/components/error-help/ErrorText";
import { useMemo, useRef } from "react";
import { SURFACE_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { useReactToPrint } from "react-to-print";
import { balanceSideLabel } from "./agentStatementMath";
import { type AgentStatementPanelProps } from "./AgentStatementPanelTypes";
import { AgentStatementPanelHeader } from "./AgentStatementPanelHeader";
import { AgentStatementFigures } from "./AgentStatementFigures";
import { AgentStatementLedger } from "./AgentStatementLedger";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog } from "@/i18n/catalog/agents";
import { AgentStatementPrintHeader } from "./AgentStatementPrintHeader";

export function AgentStatementPanel({
  companyName,
  selectedAccount,
  fxWallet,
  periodFilter,
  onPeriodChange,
  statement,
  statementLoading,
  statementError,
  retryStatement,
  retryingStatement,
  onExportExcel,
  onClearAccount,
  formatAmount,
  formatDisplayDate,
  phone = false,
}: AgentStatementPanelProps) {
  const { t } = useModuleTranslation(agentsCatalog);

  const printRef = useRef<HTMLDivElement>(null);

  const periodLabel = useMemo(() => {
    const hasStart = !!periodFilter.fromDate;
    const hasEnd = !!periodFilter.toDate;
    if (hasStart && hasEnd)
      return `${formatDisplayDate(periodFilter.fromDate)} → ${formatDisplayDate(periodFilter.toDate)}`;
    if (hasStart) return t("agents.from", { fromDate: formatDisplayDate(periodFilter.fromDate) });
    if (hasEnd) return t("agents.upTo", { toDate: formatDisplayDate(periodFilter.toDate) });
    return t("agents.allDates");
  }, [periodFilter, formatDisplayDate, t]);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: selectedAccount
      ? t("agents.agentStatement", { name: selectedAccount.name })
      : t("agents.agentStatement2"),
  });

  return (
    <div
      className={
        phone
          ? "min-w-0 space-y-4"
          : cn(SURFACE_CLASS, "relative isolate min-h-full min-w-0 space-y-4 p-4 max-md:rounded-none max-md:p-3")
      }
      data-testid="agent-statement-panel"
    >
      {/* Header */}
      <AgentStatementPanelHeader
        phone={phone}
        onClearAccount={onClearAccount}
        selectedAccount={selectedAccount}
        fxWallet={fxWallet}
        formatAmount={formatAmount}
        onExportExcel={onExportExcel}
        statementUnavailable={!statement || Boolean(statementError)}
        hasTransactions={Boolean(statement?.vouchersWithBalance.length)}
        handlePrint={handlePrint}
      />

      {fxWallet && <AgentNativeFxWallet fxWallet={fxWallet} />}

      {/* Period filter */}
      <ReportPeriodFilter jumpMode="day" scopeKey={selectedAccount.id} value={periodFilter} onChange={onPeriodChange} />

      {statementError && (
        <ErrorState
          title={statementError}
          actionLabel={t("agents.retry")}
          onAction={retryStatement}
          actionPending={retryingStatement}
        />
      )}
      {!statementError && statementLoading && <LoadingState title={t("agents.loadingAgentStatement")} />}
      {!statementError && statement && (
        <AgentStatementBody
          companyName={companyName}
          selectedAccount={selectedAccount}
          fxWallet={fxWallet}
          statement={statement}
          phone={phone}
          formatAmount={formatAmount}
          formatDisplayDate={formatDisplayDate}
          periodLabel={periodLabel}
          printRef={printRef}
        />
      )}
    </div>
  );
}

function AgentStatementBody({
  companyName,
  selectedAccount,
  fxWallet,
  statement,
  phone,
  formatAmount,
  formatDisplayDate,
  periodLabel,
  printRef,
}: Pick<
  AgentStatementPanelProps,
  "companyName" | "selectedAccount" | "fxWallet" | "formatAmount" | "formatDisplayDate"
> & {
  statement: NonNullable<AgentStatementPanelProps["statement"]>;
  phone: boolean;
  periodLabel: string;
  printRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { t } = useModuleTranslation(agentsCatalog);

  const { openingBalance, periodDebit, periodCredit, closingBalance } = statement;
  const openingSide = balanceSideLabel(openingBalance, selectedAccount.type);
  const closingSide = balanceSideLabel(closingBalance, selectedAccount.type);

  return (
    <>
      <AgentStatementFigures
        {...{ openingBalance, openingSide, periodDebit, periodCredit, closingBalance, closingSide, formatAmount }}
      />

      {/* Ledger table */}
      <AgentStatementLedger
        companyName={companyName}
        selectedAccount={selectedAccount}
        statement={statement}
        phone={phone}
        formatAmount={formatAmount}
        periodLabel={periodLabel}
        printRef={printRef}
      >
        <AgentStatementPrintHeader {...{ fxWallet, companyName, selectedAccount, periodLabel, formatDisplayDate }} />
      </AgentStatementLedger>
    </>
  );
}

function AgentNativeFxWallet({ fxWallet }: { fxWallet: NonNullable<AgentStatementPanelProps["fxWallet"]> }) {
  const { t } = useModuleTranslation(agentsCatalog);
  return (
    <div
      className="space-y-1 rounded-xl border border-brand-soft-border bg-brand-soft/70 p-4"
      data-testid="agent-native-fx-wallet"
    >
      <p className="text-sm font-semibold">{t("agents.fxAgentNativeBalance")}</p>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm font-mono tabular-nums">
        <span>
          EUR{" "}
          {Number(fxWallet.state.eur).toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
        <span>
          USD{" "}
          {Number(fxWallet.state.usd).toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </span>
        <span>
          {t("agents.usdEquivalent")}{" "}
          {fxWallet.currentUsd == null
            ? t("agents.fxRateMissing")
            : Number(fxWallet.currentUsd).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">{t("agents.nativeCurrencyBalanceIsSeparateFrom")}</p>
      {!fxWallet.synchronized && (
        <ErrorText role="alert" className="text-xs text-destructive">
          {t("agents.accountAndFxWalletMismatchSettlements")}
        </ErrorText>
      )}
    </div>
  );
}
