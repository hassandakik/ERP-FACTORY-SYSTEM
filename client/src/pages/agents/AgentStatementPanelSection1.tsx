// Extracted from ./AgentStatementPanelView.tsx
import { ArrowLeft, FileDown, Printer, Store, TrendingDown, TrendingUp, X } from "lucide-react";
import { ErpMobileActionsMenu } from "@/components/ui/erp-mobile-records";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Badge } from "@/components/ui/badge";
import { drCrClass } from "@/lib/formatNumber";
import type { Account } from "@/pages/agents/agentStatementMath";
import type { GroupedVoucher } from "@/pages/agents/agentStatementMath";
import type { UseReactToPrintFn } from "react-to-print";

export function AgentStatementPanelSection1({
  phone,
  onClearAccount,
  selectedAccount,
  fxWallet,
  formatAmount,
  onExportExcel,
  transactionsLoading,
  vouchersWithBalance,
  handlePrint,
}: {
  phone: boolean;
  onClearAccount: () => void;
  selectedAccount: Account;
  fxWallet:
    | { state: { usd: string; eur: string; eurBookUsd: string }; currentUsd: string | null; synchronized: boolean }
    | undefined;
  formatAmount: (value: number) => string;
  onExportExcel: () => void;
  transactionsLoading: boolean;
  vouchersWithBalance: GroupedVoucher[];
  handlePrint: UseReactToPrintFn;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      {phone && (
        <Button
          variant="outline"
          size="sm"
          onClick={onClearAccount}
          className="w-full justify-start gap-2"
          data-testid="button-back-to-agents"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          Back to agents
        </Button>
      )}
      <div className={phone ? "min-w-0 flex-1" : "flex min-w-0 flex-1 items-center gap-4"}>
        {!phone && (
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-blue-100 text-sky-600 shadow-sm dark:border-sky-400/25 dark:from-[#153f67] dark:to-[#09213c] dark:text-sky-300">
            <Store className="h-8 w-8" aria-hidden="true" />
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2
              className={`${phone ? "wrap-break-word text-lg" : "text-2xl"} font-extrabold tracking-tight text-slate-900 dark:text-slate-50`}
              data-testid="text-agent-account-name"
            >
              {selectedAccount.name}
            </h2>
            <Badge
              variant="secondary"
              className="no-default-active-elevate rounded-lg border border-blue-200 bg-blue-100 px-2.5 py-1 text-xs font-bold capitalize text-blue-700 dark:border-blue-400/20 dark:bg-blue-600/25 dark:text-blue-200"
            >
              {selectedAccount.type}
            </Badge>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {selectedAccount.balanceSide?.toLowerCase() === "cr" ? (
              <TrendingDown className="h-4 w-4 text-red-500 dark:text-red-400" />
            ) : (
              <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            )}
            <span
              className={`font-mono text-lg font-extrabold tabular-nums ${drCrClass(fxWallet ? (Number(fxWallet.state.eur) >= 0 ? "Dr" : "Cr") : selectedAccount.balanceSide)}`}
              data-testid="text-agent-balance"
            >
              {fxWallet
                ? `EUR ${Number(fxWallet.state.eur).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : formatAmount(Math.abs(selectedAccount.balance))}
            </span>
            <span
              className={`text-xs font-semibold ${drCrClass(fxWallet ? (Number(fxWallet.state.eur) >= 0 ? "Dr" : "Cr") : selectedAccount.balanceSide)}`}
            >
              {fxWallet ? (Number(fxWallet.state.eur) >= 0 ? "Dr" : "Cr") : (selectedAccount.balanceSide ?? "")}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {fxWallet ? "native EUR balance" : "current balance"}
            </span>
          </div>
        </div>
      </div>
      {phone ? (
        <ErpMobileActionsMenu
          iconOnly
          data-testid="button-agent-statement-actions"
          actions={[
            {
              label: "Export Excel",
              icon: FileDown,
              onSelect: onExportExcel,
              disabled: transactionsLoading || vouchersWithBalance.length === 0,
              testId: "button-export-excel",
            },
            {
              label: "Print",
              icon: Printer,
              onSelect: () => handlePrint(),
              disabled: transactionsLoading,
              testId: "button-print",
            },
          ]}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <ExportButton
            size="sm"
            onClick={onExportExcel}
            disabled={transactionsLoading || vouchersWithBalance.length === 0}
            data-testid="button-export-excel"
          />
          <ExportButton
            kind="print"
            size="sm"
            onClick={() => handlePrint()}
            disabled={transactionsLoading}
            data-testid="button-print"
          />
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={onClearAccount}
            data-testid="button-clear-account"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
