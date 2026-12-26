// Extracted from ./AgentStatementPanelView.tsx
import { ArrowLeft, FileDown, Printer, Store, TrendingDown, TrendingUp, X } from "lucide-react";
import { ErpMobileActionsMenu } from "@/components/ui/erp-mobile-records";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Badge } from "@/components/ui/badge";
import { drCrClass } from "@/lib/formatNumber";
import type { Account } from "@/pages/agents/agentStatementMath";
import type { UseReactToPrintFn } from "react-to-print";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog, AgentsMessage } from "@/i18n/catalog/agents";

export function AgentStatementPanelHeader({
  phone,
  onClearAccount,
  selectedAccount,
  fxWallet,
  formatAmount,
  onExportExcel,
  statementUnavailable,
  hasTransactions,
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
  statementUnavailable: boolean;
  hasTransactions: boolean;
  handlePrint: UseReactToPrintFn;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      {phone && <BackAgentsButton onClearAccount={onClearAccount} />}
      <div className={phone ? "min-w-0 flex-1" : "flex min-w-0 flex-1 items-center gap-4"}>
        {!phone && (
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-sky-200 bg-blue-50 text-sky-600 shadow-sm dark:border-sky-400/25 dark:bg-card dark:text-sky-300">
            <Store className="h-8 w-8" aria-hidden="true" />
          </div>
        )}
        {renderStatementHeading({ phone, selectedAccount, fxWallet, formatAmount })}
      </div>
      {phone ? (
        <ErpMobileActionsMenu
          iconOnly
          data-testid="button-agent-statement-actions"
          actions={[
            {
              label: t("agents.exportExcel"),
              icon: FileDown,
              onSelect: onExportExcel,
              disabled: statementUnavailable || !hasTransactions,
              testId: "button-export-excel",
            },
            {
              label: t("agents.print"),
              icon: Printer,
              onSelect: () => handlePrint(),
              disabled: statementUnavailable,
              testId: "button-print",
            },
          ]}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <ExportButton
            size="sm"
            onClick={onExportExcel}
            disabled={statementUnavailable || !hasTransactions}
            data-testid="button-export-excel"
          />
          <ExportButton
            kind="print"
            size="sm"
            onClick={() => handlePrint()}
            disabled={statementUnavailable}
            data-testid="button-print"
          />
          <Button
            aria-label={t("agents.clear")}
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

function BackAgentsButton({ onClearAccount }: { onClearAccount: () => void }) {
  const { t } = useModuleTranslation(agentsCatalog);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={onClearAccount}
      className="w-full justify-start gap-2"
      data-testid="button-back-to-agents"
    >
      <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      {t("agents.backAgents")}
    </Button>
  );
}

function renderStatementHeading({
  phone,
  selectedAccount,
  fxWallet,
  formatAmount,
}: Pick<Parameters<typeof AgentStatementPanelHeader>[0], "phone" | "selectedAccount" | "fxWallet" | "formatAmount">) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2.5 flex-wrap">
        <h2
          className={`${phone ? "wrap-break-word text-lg" : "text-2xl"} font-extrabold tracking-tight text-foreground`}
          data-testid="text-agent-account-name"
        >
          {selectedAccount.name}
        </h2>
        <Badge
          variant="info"
          className="no-default-active-elevate rounded-lg border px-2.5 py-1 text-xs font-bold capitalize"
        >
          {selectedAccount.type}
        </Badge>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {selectedAccount.balanceSide?.toLowerCase() === "cr" ? (
          <TrendingDown className="h-4 w-4 text-destructive-soft-foreground" />
        ) : (
          <TrendingUp className="h-4 w-4 text-success-soft-foreground" />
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
          {fxWallet ? (
            Number(fxWallet.state.eur) >= 0 ? (
              <AgentsMessage k="agents.dr" />
            ) : (
              <AgentsMessage k="agents.cr" />
            )
          ) : (
            (selectedAccount.balanceSide ?? "")
          )}
        </span>
        <span className="text-xs font-medium text-muted-foreground">
          {fxWallet ? <AgentsMessage k="agents.nativeEurBalance" /> : <AgentsMessage k="agents.currentBalance" />}
        </span>
      </div>
    </div>
  );
}
