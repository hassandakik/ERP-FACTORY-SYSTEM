import { ErrorState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog, agentsText } from "@/i18n/catalog/agents";
import { GlobalLedgerFigures, GlobalLedgerHeading } from "./GlobalLedgerHeading";
import type { useGlobalLedger } from "./useGlobalLedger";

/** The page heading and, once the accounts are known, their totals. */
export function GlobalLedgerTop({
  ledger,
  canAdd,
  busy,
  onManageGroups,
  onOpenAddDialog,
  formatAmount,
}: {
  ledger: Pick<ReturnType<typeof useGlobalLedger>, "canManage" | "loading" | "pinned">;
  /** True when at least one company lets this user add accounts. */
  canAdd: boolean;
  busy: boolean;
  onManageGroups: () => void;
  onOpenAddDialog: () => void;
  formatAmount: (value: number) => string;
}) {
  return (
    <>
      <GlobalLedgerHeading
        canManage={ledger.canManage}
        canAdd={ledger.canManage && canAdd}
        busy={busy}
        onManageGroups={onManageGroups}
        onOpenAddDialog={onOpenAddDialog}
      />
      {!ledger.loading && <GlobalLedgerFigures accounts={ledger.pinned} formatAmount={formatAmount} />}
    </>
  );
}

/** Saved accounts this user can no longer see are counted, not listed. */
export function UnavailableAccountsNote({
  ledger,
}: {
  ledger: Pick<ReturnType<typeof useGlobalLedger>, "loading" | "unavailableCount">;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  if (ledger.loading || ledger.unavailableCount <= 0) return null;
  return <p className="text-xs text-muted-foreground px-2">{t("agents.someSavedAccounts")}</p>;
}

/** Shown in the list when some accounts could not be loaded. */
export function ledgerLoadError({ loadError, retry }: Pick<ReturnType<typeof useGlobalLedger>, "loadError" | "retry">) {
  if (!loadError) return undefined;
  return (
    <ErrorState title={agentsText("agents.unableLoadSome")} actionLabel={agentsText("agents.retry")} onAction={retry} />
  );
}
