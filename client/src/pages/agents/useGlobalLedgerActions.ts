import { useState } from "react";
import type { GlobalLedgerGroupAction } from "@shared/globalLedgerPolicy";
import { useToast } from "@/hooks/use-toast";
import {
  computeClosingBalance,
  computeOpeningBalance,
  computePeriodTotals,
  computeRunningBalances,
  groupTransactions,
} from "./agentStatementMath";
import type { GlobalAccount, useGlobalLedger } from "./useGlobalLedger";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog, agentsText } from "@/i18n/catalog/agents";

type Ledger = ReturnType<typeof useGlobalLedger>;
type StatementData = NonNullable<Ledger["statement"]["data"]>;
type Toast = ReturnType<typeof useToast>["toast"];

/** Running balances over the complete statement, before any presentation. */
export function buildGlobalLedgerStatement(selected: GlobalAccount, data: StatementData) {
  const openingBalance = computeOpeningBalance(selected, true, data.opening);
  const vouchersWithBalance = computeRunningBalances(
    groupTransactions(data.transactions),
    openingBalance,
    selected.type
  );
  return {
    vouchersWithBalance,
    openingBalance,
    closingBalance: computeClosingBalance(vouchersWithBalance, openingBalance),
    ...computePeriodTotals(vouchersWithBalance),
  };
}

export type GlobalLedgerStatement = ReturnType<typeof buildGlobalLedgerStatement>;

const errorText = (error: unknown) => (error instanceof Error ? error.message : undefined);

function failure(toast: Toast, title: string, error: unknown, fallback?: string) {
  toast({ title, description: errorText(error) ?? fallback, variant: "destructive" });
}

async function exportStatement(selected: GlobalAccount, statement: GlobalLedgerStatement, toast: Toast) {
  try {
    const { buildAgentStatementExcelRows, exportAgentStatementExcel } = await import("./agentStatementExcel");
    const account = { ...selected, name: selected.sourceCompanyName + " - " + selected.name };
    const rows = buildAgentStatementExcelRows({
      account,
      vouchersWithBalance: statement.vouchersWithBalance,
      openingBalance: statement.openingBalance,
      projectAmount: (value) => value,
      fxNote: null,
    });
    await exportAgentStatementExcel(account, rows, "USD");
    toast({ title: agentsText("agents.exportedSuccessfully") });
  } catch (error) {
    failure(toast, agentsText("agents.exportFailed"), error);
  }
}

/** Pin, group, move, import and export actions with their toasts. */
export function useGlobalLedgerActions({
  ledger,
  selectedId,
  clearSelection,
  statement,
}: {
  ledger: Ledger;
  selectedId: string | null;
  clearSelection: () => void;
  statement: GlobalLedgerStatement | undefined;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  const { toast } = useToast();
  const [importing, setImporting] = useState(false);
  async function changePin(id: string, add: boolean, groupId: string | null = null) {
    try {
      await ledger.updatePin(id, add, groupId);
      if (!add && selectedId === id) clearSelection();
      toast({ title: add ? t("agents.accountAddedGlobal") : t("agents.accountRemovedGlobal") });
    } catch (error) {
      failure(toast, agentsText("agents.couldNotSaveSelection"), error, agentsText("agents.pleaseTryAgain"));
      throw error;
    }
  }
  async function changeGroup(change: GlobalLedgerGroupAction) {
    await ledger.changeGroup(change);
    toast({ title: t("agents.sharedAccountGroups") });
  }
  async function moveAccount(id: string, groupId: string | null, target?: { anchor: string; after: boolean }) {
    try {
      const initialOrder = ledger.pinned.filter((account) => account.groupId === groupId).map((account) => account.id);
      await ledger.movePin(id, groupId, target && { ...target, initialOrder });
    } catch (error) {
      failure(toast, agentsText("agents.couldNotMoveAccount"), error);
      throw error;
    }
  }
  async function importPreviousSelections() {
    setImporting(true);
    try {
      await ledger.importPreviousSelections();
      toast({ title: t("agents.previousSelections") });
    } finally {
      setImporting(false);
    }
  }
  function exportExcel() {
    if (ledger.selected && statement && !ledger.statement.isError)
      void exportStatement(ledger.selected, statement, toast);
  }
  return {
    busy: importing || ledger.saving,
    changePin,
    changeGroup,
    moveAccount,
    importPreviousSelections,
    exportExcel,
  };
}
