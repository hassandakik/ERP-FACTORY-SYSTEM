// Extracted from ./AgentStatementPanel.tsx to keep that module under the source-size cap.
import { useMemo, useRef } from "react";
import { ArrowDownRight, ArrowUpRight, Flag, Layers3 } from "lucide-react";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { PeriodFilter } from "@/components/ui/period-filter";
import { drCrClass } from "@/lib/formatNumber";
import { useReactToPrint } from "react-to-print";
import { balanceSideLabel } from "./agentStatementMath";
import { type AgentStatementPanelProps } from "./AgentStatementPanelTypes";
import { AgentStatementPanelHeader } from "./AgentStatementPanelHeader";
import { AgentStatementTransactionsTable } from "./AgentStatementTransactionsTable";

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
  const printRef = useRef<HTMLDivElement>(null);

  const periodLabel = useMemo(() => {
    const hasStart = !!periodFilter.fromDate;
    const hasEnd = !!periodFilter.toDate;
    if (hasStart && hasEnd)
      return `${formatDisplayDate(periodFilter.fromDate)} → ${formatDisplayDate(periodFilter.toDate)}`;
    if (hasStart) return `From ${formatDisplayDate(periodFilter.fromDate)}`;
    if (hasEnd) return `Up to ${formatDisplayDate(periodFilter.toDate)}`;
    return "All dates";
  }, [periodFilter, formatDisplayDate]);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: selectedAccount ? `Agent Statement - ${selectedAccount.name}` : "Agent Statement",
  });

  return (
    <div
      className={
        phone
          ? "min-w-0 space-y-4"
          : "relative isolate min-h-full min-w-0 space-y-6 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-blue-400/20 dark:bg-card lg:p-6 max-md:rounded-none max-md:border-0 max-md:p-3"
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

      {fxWallet && (
        <div
          className="space-y-1 rounded-xl border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-500/30 dark:bg-sky-950/30"
          data-testid="agent-native-fx-wallet"
        >
          <p className="text-sm font-semibold">FX Agent Native Balance</p>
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
              USD equivalent:{" "}
              {fxWallet.currentUsd == null
                ? "FX rate missing"
                : Number(fxWallet.currentUsd).toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Native currency balance is separate from the translated historical USD journal totals shown below.
          </p>
          {!fxWallet.synchronized && (
            <p role="alert" className="text-xs text-destructive">
              Account and FX wallet mismatch; settlements are blocked pending reconciliation.
            </p>
          )}
        </div>
      )}

      {/* Period filter */}
      <PeriodFilter value={periodFilter} onChange={onPeriodChange} />

      {statementError && (
        <ErrorState
          title={statementError}
          actionLabel="Retry"
          onAction={retryStatement}
          actionPending={retryingStatement}
        />
      )}
      {!statementError && statementLoading && <LoadingState title="Loading agent statement…" />}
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
  const { openingBalance, periodDebit, periodCredit, closingBalance, vouchersWithBalance } = statement;
  const openingSide = balanceSideLabel(openingBalance, selectedAccount.type);
  const closingSide = balanceSideLabel(closingBalance, selectedAccount.type);

  return (
    <>
      {/* Stats grid */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <div className="relative space-y-2 overflow-hidden rounded-2xl border border-blue-200 bg-blue-50 p-4 shadow-sm dark:border-sky-500/35 dark:bg-card ">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-200">Opening</p>
            <span className="rounded-xl bg-sky-100 p-2 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300">
              <Layers3 className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="break-words font-mono text-lg font-extrabold leading-tight tracking-tight tabular-nums text-foreground dark:text-white">
            {formatAmount(Math.abs(openingBalance))}
          </p>
          <p className="text-xs text-muted-foreground">{openingSide}</p>
        </div>
        <div className="relative space-y-2 overflow-hidden rounded-2xl border border-destructive-soft-border bg-rose-50 p-4 shadow-sm dark:bg-card ">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-destructive-soft-foreground">Debit</p>
            <span className="rounded-xl bg-destructive-soft p-2 text-destructive-soft-foreground">
              <ArrowDownRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="break-words font-mono text-lg font-extrabold leading-tight tracking-tight tabular-nums text-destructive-soft-foreground">
            {formatAmount(periodDebit)}
          </p>
          <p className="text-xs text-muted-foreground">this period</p>
        </div>
        <div className="relative space-y-2 overflow-hidden rounded-2xl border border-success-soft-border bg-emerald-50 p-4 shadow-sm dark:bg-card ">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-success-soft-foreground">Credit</p>
            <span className="rounded-xl bg-success-soft p-2 text-success-soft-foreground">
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="break-words font-mono text-lg font-extrabold leading-tight tracking-tight tabular-nums text-success-soft-foreground">
            {formatAmount(periodCredit)}
          </p>
          <p className="text-xs text-muted-foreground">this period</p>
        </div>
        <div
          className={`relative space-y-2 overflow-hidden rounded-2xl border p-4 shadow-sm ${closingSide.toLowerCase() === "cr" ? "border-destructive-soft-border bg-red-50/70 dark:bg-red-950/30" : "border-success-soft-border bg-green-50/70 dark:bg-green-950/30"}`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className={`text-xs font-bold uppercase tracking-wider ${drCrClass(closingSide)}`}>Closing</p>
            <span
              className={`rounded-xl p-2 ${closingSide.toLowerCase() === "cr" ? "bg-destructive-soft" : "bg-success-soft"} ${drCrClass(closingSide)}`}
            >
              <Flag className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p
            className={`break-words font-mono text-lg font-extrabold leading-tight tracking-tight tabular-nums ${drCrClass(closingSide)}`}
          >
            {formatAmount(Math.abs(closingBalance))}
          </p>
          <p className={`text-xs font-semibold ${drCrClass(closingSide)}`}>{closingSide}</p>
        </div>
      </div>

      {/* Ledger table */}
      <div ref={printRef} className="print-container">
        <AgentStatementPrintHeader {...{ fxWallet, companyName, selectedAccount, periodLabel, formatDisplayDate }} />

        <AgentStatementTransactionsTable
          selectedAccount={selectedAccount}
          openingBalance={openingBalance}
          formatAmount={formatAmount}
          openingSide={openingSide}
          vouchersWithBalance={vouchersWithBalance}
          phone={phone}
          periodDebit={periodDebit}
          periodCredit={periodCredit}
          closingSide={closingSide}
          closingBalance={closingBalance}
        />
      </div>
    </>
  );
}

function AgentStatementPrintHeader({
  fxWallet,
  companyName,
  selectedAccount,
  periodLabel,
  formatDisplayDate,
}: Pick<AgentStatementPanelProps, "fxWallet" | "companyName" | "selectedAccount" | "formatDisplayDate"> & {
  periodLabel: string;
}) {
  return (
    <>
      {fxWallet && (
        <div className="hidden print:block text-xs mb-3">
          <strong>FX Agent Native Balance:</strong> EUR {fxWallet.state.eur}, USD {fxWallet.state.usd}. Current USD
          equivalent: {fxWallet.currentUsd ?? "FX rate missing"}. Historical journal entries below are displayed in the
          selected currency; the booked USD amounts are unchanged.
        </div>
      )}
      {/* Print-only header */}
      <div className="hidden print:block mb-4">
        <div className="text-center">
          <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{companyName}</h1>
          <h2 style={{ fontSize: 14, fontWeight: 600, margin: "4px 0 0" }}>Agent Ledger: {selectedAccount.name}</h2>
        </div>
        <div
          style={{
            borderTop: "1px solid #ccc",
            borderBottom: "1px solid #ccc",
            padding: "6px 0",
            fontSize: 11,
            marginTop: 8,
          }}
        >
          <div>Period: {periodLabel}</div>
          <div>Generated: {formatDisplayDate(new Date())}</div>
        </div>
      </div>
    </>
  );
}
