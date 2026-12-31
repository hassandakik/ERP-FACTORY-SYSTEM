// Extracted from ./useAgentCardState.ts
import { useCallback, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { agentOrderStorageKey, savedAgentOrder } from "./agentCardParts";
import type { AgentDutySummary } from "./types";

export function useAgentCardUiState(
  agent: {
    agent: AgentDutySummary;
    companyId: number;
    waGroupChatId?: string;
  }["agent"]
) {
  const { toast } = useToast();
  const [waSending, setWaSending] = useState(false);
  const [showCleared, setShowCleared] = useState(false);
  const [showAdjForm, setShowAdjForm] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [draftNote, setDraftNote] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newType, setNewType] = useState<"debit" | "credit">("debit");
  const [transitTransporterFilter, setTransitTransporterFilter] = useState<string | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<{ id: number; containerNumber: string; dutyFee: number } | null>(
    null
  );
  const [replaceAmountWarning, setReplaceAmountWarning] = useState<{
    oldAmount: number;
    newAmount: number;
    newContainerId: number;
  } | null>(null);
  const [, setReplaceConfirmDiff] = useState(false);
  const [pendingGraduationIds, setPendingGraduationIds] = useState<number[]>([]);

  // ── Custom order (localStorage) ───────────────────────────────────────────
  const storageKey = agentOrderStorageKey(agent.agentName);
  const [customOrder, setCustomOrder] = useState<number[] | null>(() => savedAgentOrder(agent.agentName));
  const saveOrder = useCallback(
    (order: number[] | null) => {
      if (order === null) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify(order));
      setCustomOrder(order);
    },
    [storageKey]
  );
  return {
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
  };
}
