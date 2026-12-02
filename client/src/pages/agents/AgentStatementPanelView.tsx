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
          : "relative isolate min-h-full min-w-0 space-y-6 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-blue-400/20 dark:bg-[#07152b] lg:p-6 max-md:rounded-none max-md:border-0 max-md:p-3"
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
            Native currency balance is separate from historical USD journal totals shown below.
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
          description={statement ? "Showing the last loaded statement." : undefined}
          actionLabel="Retry"
          onAction={retryStatement}
          actionPending={retryingStatement}
        />
      )}
      {!statementError && statementLoading && <LoadingState title="Loading agent statement…" />}
      {statement && (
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
        <div className="relative space-y-2 overflow-hidden rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-sky-50 p-4 shadow-sm dark:border-sky-500/35 dark:from-[#163e68] dark:to-[#0d2545]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-200">Opening</p>
            <span className="rounded-xl bg-sky-100 p-2 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300">
              <Layers3 className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="break-words font-mono text-lg font-extrabold leading-tight tracking-tight tabular-nums text-slate-900 dark:text-white">
            {formatAmount(Math.abs(openingBalance))}
          </p>
          <p className="text-xs text-muted-foreground">{openingSide}</p>
        </div>
        <div className="relative space-y-2 overflow-hidden rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 to-red-50 p-4 shadow-sm dark:border-rose-500/45 dark:from-[#542238] dark:to-[#361725]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-red-700 dark:text-red-200">Debit</p>
            <span className="rounded-xl bg-red-100 p-2 text-red-600 dark:bg-red-400/20 dark:text-red-200">
              <ArrowDownRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="break-words font-mono text-lg font-extrabold leading-tight tracking-tight tabular-nums text-red-700 dark:text-red-100">
            {formatAmount(periodDebit)}
          </p>
          <p className="text-xs text-muted-foreground">this period</p>
        </div>
        <div className="relative space-y-2 overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-green-50 p-4 shadow-sm dark:border-emerald-500/45 dark:from-[#0b5038] dark:to-[#073324]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-200">Credit</p>
            <span className="rounded-xl bg-emerald-100 p-2 text-emerald-600 dark:bg-emerald-400/20 dark:text-emerald-200">
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="break-words font-mono text-lg font-extrabold leading-tight tracking-tight tabular-nums text-emerald-700 dark:text-emerald-100">
            {formatAmount(periodCredit)}
          </p>
          <p className="text-xs text-muted-foreground">this period</p>
        </div>
        <div
          className={`relative space-y-2 overflow-hidden rounded-2xl border p-4 shadow-sm ${closingSide.toLowerCase() === "cr" ? "border-red-200 bg-red-50/70 dark:border-red-500/45 dark:bg-red-950/30" : "border-green-200 bg-green-50/70 dark:border-green-500/45 dark:bg-green-950/30"}`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className={`text-xs font-bold uppercase tracking-wider ${drCrClass(closingSide)}`}>Closing</p>
            <span
              className={`rounded-xl p-2 ${closingSide.toLowerCase() === "cr" ? "bg-red-100 dark:bg-red-950" : "bg-green-100 dark:bg-green-950"} ${drCrClass(closingSide)}`}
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
        {fxWallet && (
          <div className="hidden print:block text-xs mb-3">
            <strong>FX Agent Native Balance:</strong> EUR {fxWallet.state.eur}, USD {fxWallet.state.usd}. Current USD
            equivalent: {fxWallet.currentUsd ?? "FX rate missing"}. Historical journal entries below remain in USD.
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
