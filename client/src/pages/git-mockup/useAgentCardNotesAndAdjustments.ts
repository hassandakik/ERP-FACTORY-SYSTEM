// Extracted from ./useAgentCardState.ts
import type { ClientErrorLike } from "@/lib/clientError";
import { useCallback, useMemo } from "react";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useToast } from "@/hooks/use-toast";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { sendAgentCardToWhatsApp } from "./agentCardWaSend";
import type { AgentDutySummary } from "./types";
import type { AdjEntry } from "./AgentCardTypes";
import type { useAgentCardUiState } from "./useAgentCardUiState";
import type { useAgentCardPrepaid } from "./useAgentCardPrepaid";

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
  // ── Note ──────────────────────────────────────────────────────────────────
  const formatDisplayAmount = useDisplayUsdFormatter();
  const { note, saveNote, cancelNote } = useAgentNote({ draftNote, setEditingNote, setDraftNote }, companyId, agent);

  // ── Adjustments ──────────────────────────────────────────────────────────
  const adjQKey = [`/api/git/agent-adjustments/${companyId}/${encodeURIComponent(agent.agentName)}`];
  const { data: adjData } = useQuery<AdjEntry[]>({ queryKey: adjQKey, staleTime: 120_000 });
  const adjustments: AdjEntry[] = useMemo(() => adjData ?? [], [adjData]);
  const createAdjMutation = useMutation({
    mutationFn: (body: { description: string; amount: number; type: "debit" | "credit" }) =>
      apiRequest("POST", `/api/git/agent-adjustments/${companyId}/${encodeURIComponent(agent.agentName)}`, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adjQKey });
      setNewDesc("");
      setNewAmount("");
      setNewType("debit");
      setShowAdjForm(false);
    },
    onError: (e: ClientErrorLike) =>
      toast({ title: "Failed to add entry", description: e.message, variant: "destructive" }),
  });
  const deleteAdjMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest("DELETE", `/api/git/agent-adjustments/${companyId}/${encodeURIComponent(agent.agentName)}/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adjQKey }),
    onError: (e: ClientErrorLike) =>
      toast({ title: "Failed to delete", description: e.message, variant: "destructive" }),
  });
  const saveAdj = () => {
    const amt = parseFloat(newAmount);
    if (!newDesc.trim() || isNaN(amt) || amt <= 0) {
      toast({
        title: "Invalid entry",
        description: "Please enter a description and a positive amount.",
        variant: "destructive",
      });
      return;
    }
    createAdjMutation.mutate({ description: newDesc.trim(), amount: amt, type: newType });
  };

  // ── sendToWhatsApp (delegated) ────────────────────────────────────────────
  const sendToWhatsApp = useCallback(async () => {
    await sendAgentCardToWhatsApp({
      agent,
      customOrder,
      dbPrepaidIds,
      adjustments,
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
  const { toast } = useToast();
  const noteQKey = [`/api/git/agent-note/${companyId}/${encodeURIComponent(agent.agentName)}`];
  const { data: noteData } = useQuery<{ note: string }>({ queryKey: noteQKey, staleTime: 120_000 });
  const note = noteData?.note ?? "";
  const noteMutation = useMutation({
    mutationFn: (newNote: string) =>
      apiRequest("PUT", `/api/git/agent-note/${companyId}/${encodeURIComponent(agent.agentName)}`, { note: newNote }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: noteQKey }),
    onError: (e: ClientErrorLike) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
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
