// Extracted from ./useAgentCardState.ts
import type { AgentDutySummary } from "./types";
import { useAgentCardStatePart1 } from "./useAgentCardStatePart1";
import { useAgentCardStatePart2 } from "./useAgentCardStatePart2";
import { useAgentCardStatePart3 } from "./useAgentCardStatePart3";

export function useAgentCardStatePart4(
  agent: {
    agent: AgentDutySummary;
    companyId: number;
    waGroupChatId?: string;
  }["agent"],
  companyId: {
    agent: AgentDutySummary;
    companyId: number;
    waGroupChatId?: string;
  }["companyId"]
) {
  const step1Result = useAgentCardStatePart1(agent);
  const {
    toast,
    waSending,
    setWaSending,
    showCleared,
    setShowCleared,
    showAdjForm,
    setShowAdjForm,
    editingNote,
    setEditingNote,
    draftNote,
    setDraftNote,
    newDesc,
    setNewDesc,
    newAmount,
    setNewAmount,
    newType,
    setNewType,
    transitTransporterFilter,
    setTransitTransporterFilter,
    replaceTarget,
    setReplaceTarget,
    replaceAmountWarning,
    setReplaceAmountWarning,
    setReplaceConfirmDiff,
    pendingGraduationIds,
    setPendingGraduationIds,
    customOrder,
    saveOrder,
  } = step1Result;
  const step2Result = useAgentCardStatePart2(
    { saveOrder, toast, setReplaceTarget, setReplaceAmountWarning },
    companyId,
    agent
  );
  const { resetOrder, dbPrepaidIds, isDbOverride, setAllPrepaidMutation, replacePrepaidMutation } = step2Result;

  const step3Result = useAgentCardStatePart3(
    {
      draftNote,
      setEditingNote,
      setDraftNote,
      setNewDesc,
      setNewAmount,
      setNewType,
      setShowAdjForm,
      toast,
      newAmount,
      newDesc,
      newType,
      customOrder,
      transitTransporterFilter,
      setWaSending,
      dbPrepaidIds,
    },
    companyId,
    agent
  );
  const {
    note,
    saveNote,
    cancelNote,
    adjustments,
    createAdjMutation,
    deleteAdjMutation,
    saveAdj,
    sendToWhatsApp,
    agentName,
    matchConfidence,
    ledgerBalance,
    offloadedDutyTotal,
    clearedByPayments,
    warnings,
    clearedRows,
    partialRows,
    openRows,
  } = step3Result;
  return {
    waSending,
    showCleared,
    setShowCleared,
    showAdjForm,
    setShowAdjForm,
    editingNote,
    setEditingNote,
    draftNote,
    setDraftNote,
    newDesc,
    setNewDesc,
    newAmount,
    setNewAmount,
    newType,
    setNewType,
    transitTransporterFilter,
    setTransitTransporterFilter,
    replaceTarget,
    setReplaceTarget,
    replaceAmountWarning,
    setReplaceAmountWarning,
    setReplaceConfirmDiff,
    pendingGraduationIds,
    setPendingGraduationIds,
    customOrder,
    saveOrder,
    resetOrder,
    dbPrepaidIds,
    isDbOverride,
    setAllPrepaidMutation,
    replacePrepaidMutation,
    note,
    saveNote,
    cancelNote,
    adjustments,
    createAdjMutation,
    deleteAdjMutation,
    saveAdj,
    sendToWhatsApp,
    agentName,
    matchConfidence,
    ledgerBalance,
    offloadedDutyTotal,
    clearedByPayments,
    warnings,
    clearedRows,
    partialRows,
    openRows,
  };
}
