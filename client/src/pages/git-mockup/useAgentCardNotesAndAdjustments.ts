// Extracted from ./useAgentCardState.ts
import { useSaveAction } from "@/hooks/use-save-action";
import { useCallback, useMemo } from "react";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { sendAgentCardToWhatsApp } from "./agentCardWaSend";
import type { AgentDutySummary } from "./types";
import type { AdjEntry } from "./AgentCardTypes";
import type { useAgentCardUiState } from "./useAgentCardUiState";
import type { useAgentCardPrepaid } from "./useAgentCardPrepaid";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";
import { errorToast } from "@/lib/errorToast";

export function useAgentCardNotesAndAdjustments(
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
  }: Pick<
    ReturnType<typeof useAgentCardUiState>,
    | "draftNote"
    | "setEditingNote"
    | "setDraftNote"
    | "setNewDesc"
    | "setNewAmount"
    | "setNewType"
    | "setShowAdjForm"
    | "toast"
    | "newAmount"
    | "newDesc"
    | "newType"
    | "customOrder"
    | "transitTransporterFilter"
    | "setWaSending"
  > &
    Pick<ReturnType<typeof useAgentCardPrepaid>, "dbPrepaidIds">,
  companyId: {
    agent: AgentDutySummary;
    companyId: number;
    waGroupChatId?: string;
  }["companyId"],
  agent: {
    agent: AgentDutySummary;
    companyId: number;
    waGroupChatId?: string;
  }["agent"]
) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  // ── Note ──────────────────────────────────────────────────────────────────
  const formatDisplayAmount = useDisplayUsdFormatter();
  const { note, saveNote, cancelNote } = useAgentNote({ draftNote, setEditingNote, setDraftNote }, companyId, agent);

  // ── Adjustments ──────────────────────────────────────────────────────────
  const adjQKey = [`/api/git/agent-adjustments/${companyId}/${encodeURIComponent(agent.agentName)}`];
  const { data: adjData } = useQuery<AdjEntry[]>({ queryKey: adjQKey, staleTime: 120_000 });
  const adjustments: AdjEntry[] = useMemo(() => adjData ?? [], [adjData]);
  const createAdjMutation = useSaveAction({
    mutationFn: (body: { description: string; amount: number; type: "debit" | "credit" }) =>
      apiRequest("POST", `/api/git/agent-adjustments/${companyId}/${encodeURIComponent(agent.agentName)}`, body),
    invalidate: [{ queryKey: adjQKey }],
    onSaved: () => {
      setNewDesc("");
      setNewAmount("");
      setNewType("debit");
      setShowAdjForm(false);
    },
    errorTitle: t("git-mockup.failedToAddEntry"),
  });
  const deleteAdjMutation = useSaveAction({
    mutationFn: (id: number) =>
      apiRequest("DELETE", `/api/git/agent-adjustments/${companyId}/${encodeURIComponent(agent.agentName)}/${id}`),
    invalidate: [{ queryKey: adjQKey }],
    errorTitle: t("git-mockup.failedToDelete"),
  });
  const saveAdj = () => {
    const amt = parseFloat(newAmount);
    if (!newDesc.trim() || isNaN(amt) || amt <= 0) {
      toast(errorToast(t("git-mockup.invalidEntry"), t("git-mockup.pleaseEnterADescription")));
      return;
    }
    createAdjMutation.mutate({ description: newDesc.trim(), amount: amt, type: newType });
  };

  // ── sendToWhatsApp (delegated) ────────────────────────────────────────────
  const sendToWhatsApp = useCallback(async () => {
    await sendAgentCardToWhatsApp({
      agentName: agent.agentName,
      parts: [{ agent, customOrder, adjustments, prepaidIds: dbPrepaidIds }],
      transitTransporterFilter,
      toast,
      setWaSending,
      formatDisplayAmount: (value) => formatDisplayAmount(value, 0),
    });
  }, [
    agent,
    customOrder,
    dbPrepaidIds,
    adjustments,
    transitTransporterFilter,
    toast,
    setWaSending,
    formatDisplayAmount,
  ]);

  // ── Computed state ────────────────────────────────────────────────────────
  const {
    agentName,
    matchConfidence,
    ledgerBalance,
    offloadedDutyTotal,
    clearedByPayments,
    warnings,
    clearedRows,
    partialRows,
    openRows,
  } = agent;
  return {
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

function useAgentNote(
  {
    draftNote,
    setEditingNote,
    setDraftNote,
  }: Pick<ReturnType<typeof useAgentCardUiState>, "draftNote" | "setEditingNote" | "setDraftNote">,
  companyId: number,
  agent: AgentDutySummary
) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const noteQKey = [`/api/git/agent-note/${companyId}/${encodeURIComponent(agent.agentName)}`];
  const { data: noteData } = useQuery<{ note: string }>({ queryKey: noteQKey, staleTime: 120_000 });
  const note = noteData?.note ?? "";
  const noteMutation = useSaveAction({
    mutationFn: (newNote: string) =>
      apiRequest("PUT", `/api/git/agent-note/${companyId}/${encodeURIComponent(agent.agentName)}`, { note: newNote }),
    invalidate: [{ queryKey: noteQKey }],
    errorTitle: t("git-mockup.saveFailed"),
  });
  const saveNote = () => {
    noteMutation.mutate(draftNote.trim());
    setEditingNote(false);
  };
  const cancelNote = () => {
    setDraftNote(note);
    setEditingNote(false);
  };
  return { note, saveNote, cancelNote };
}
