// Extracted from ./useAgentCardState.ts
import type { AgentDutySummary } from "./types";
import { useAgentCardUiState } from "./useAgentCardUiState";
import { useAgentCardPrepaid } from "./useAgentCardPrepaid";
import { useAgentCardNotesAndAdjustments } from "./useAgentCardNotesAndAdjustments";

export function useAgentCardData(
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
  const uiState = useAgentCardUiState(agent);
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
  } = uiState;
  const prepaid = useAgentCardPrepaid(
    { saveOrder, toast, setReplaceTarget, setReplaceAmountWarning },
    companyId,
    agent
  );
  const { resetOrder, dbPrepaidIds, isDbOverride, setAllPrepaidMutation, replacePrepaidMutation } = prepaid;

  const notesAndAdjustments = useAgentCardNotesAndAdjustments(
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
  } = notesAndAdjustments;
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
