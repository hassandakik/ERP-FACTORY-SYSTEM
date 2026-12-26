// Extracted from ./AgentCardTable.tsx
import { useMobileCardTable } from "@/components/ui/mobile-card-table";
import type { AgentCardTableProps } from "./AgentCardTableTypes";
import { gitMockupText } from "@/i18n/catalog/git-mockup";

export function useAgentCardTableState(props: AgentCardTableProps) {
  const {
    prepaidTransitRows,
    visibleOpenPartial,
    openAndPartial,
    isReconciled,
    showCleared,
    effectivePrepaidIds,
    setAllPrepaidMutate,
    remainingTransitRows,
    setReplaceTarget,
    setReplaceAmountWarning,
    setReplaceConfirmDiff,
    moveRow,
    moveToTop,
    ledgerBalance,
    openSum,
    hasBalance,
    hasAdjustments,
    adjustedBalance,
    isMismatch,
    allBudgetDesignated,
    clearedRows,
  } = props;

  // ERP phones read each container as a card (labels from these headers); desktop keeps the grid.
  const { tableProps } = useMobileCardTable();
  const cols = [
    gitMockupText("git-mockup.colContainer"),
    gitMockupText("git-mockup.supplier2"),
    gitMockupText("git-mockup.colPlate"),
    gitMockupText("git-mockup.colOffloadDate"),
    gitMockupText("git-mockup.colBorderDate"),
    gitMockupText("git-mockup.transporter2"),
    gitMockupText("git-mockup.location"),
    gitMockupText("git-mockup.colDuty"),
    gitMockupText("git-mockup.colCleared"),
    gitMockupText("git-mockup.colRemaining"),
    gitMockupText("git-mockup.colStatus"),
    "",
  ];
  return {
    prepaidTransitRows,
    remainingTransitRows,
    setReplaceTarget,
    setReplaceAmountWarning,
    setReplaceConfirmDiff,
    setAllPrepaidMutate,
    effectivePrepaidIds,
    isReconciled,
    visibleOpenPartial,
    moveToTop,
    moveRow,
    hasBalance,
    ledgerBalance,
    openSum,
    hasAdjustments,
    adjustedBalance,
    isMismatch,
    allBudgetDesignated,
    clearedRows,
    openAndPartial,
    showCleared,
    tableProps,
    cols,
  };
}
