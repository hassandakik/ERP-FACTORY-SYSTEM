// Extracted from ./useAgentCardState.ts
import { useCallback, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import type { AgentDutySummary } from "./types";

export function useAgentCardStatePart1(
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
  const storageKey = `agent-order-${agent.agentName}`;
  const [customOrder, setCustomOrder] = useState<number[] | null>(() => {
    try {
      const s = localStorage.getItem(storageKey);
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  });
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
