// Extracted from ./AgentCard.tsx to keep that module under the source-size cap.
import { useCallback, useEffect, useMemo } from "react";
import { clientReallocate } from "./helpers";
import type { AgentDutySummary, ApiAllocatedRow, ApiAllocStatus } from "./types";
import { useAgentCardData } from "./useAgentCardData";

export function useAgentCardState({
  agent,
  companyId,
  waGroupChatId,
}: {
  agent: AgentDutySummary;
  companyId: number;
  waGroupChatId?: string;
}) {
  const cardData = useAgentCardData(agent, companyId);
  const {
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
  } = cardData;
  const activePreviewRows = agent.activePreviewRows;
  const allOpenPartial = useMemo(() => [...partialRows, ...openRows], [partialRows, openRows]);
  const clearedTotal = useMemo(() => clearedRows.reduce((s, r) => s + r.dutyFee, 0), [clearedRows]);
  const remainderForOP = Math.max(clearedByPayments - clearedTotal, 0);

  const openAndPartial = useMemo((): ApiAllocatedRow[] => {
    if (!customOrder || customOrder.length === 0) return clientReallocate(allOpenPartial, remainderForOP);
    const orderMap = new Map(customOrder.map((id, i) => [id, i]));
    const sorted = [...allOpenPartial].sort((a, b) => {
      const ai = orderMap.get(a.id) ?? customOrder.length + allOpenPartial.findIndex((r) => r.id === a.id);
      const bi = orderMap.get(b.id) ?? customOrder.length + allOpenPartial.findIndex((r) => r.id === b.id);
      return ai - bi;
    });
    return clientReallocate(sorted, remainderForOP);
  }, [customOrder, allOpenPartial, remainderForOP]);

  const moveRow = useCallback(
    (containerId: number, direction: "up" | "down") => {
      const ids = openAndPartial.map((r) => r.id);
      const idx = ids.indexOf(containerId);
      if (idx === -1) return;
      const newIds = [...ids];
      if (direction === "up" && idx > 0) [newIds[idx], newIds[idx - 1]] = [newIds[idx - 1], newIds[idx]];
      else if (direction === "down" && idx < newIds.length - 1)
        [newIds[idx], newIds[idx + 1]] = [newIds[idx + 1], newIds[idx]];
      saveOrder(newIds);
    },
    [openAndPartial, saveOrder]
  );
  const moveToTop = useCallback(
    (containerId: number) => {
      const ids = openAndPartial.map((r) => r.id);
      if (ids.indexOf(containerId) <= 0) return;
      saveOrder([containerId, ...ids.filter((id) => id !== containerId)]);
    },
    [openAndPartial, saveOrder]
  );

  const openSum = openAndPartial.reduce((s, r) => s + r.remainingAmount, 0);
  const hasBalance = ledgerBalance !== null;
  const isCustomOrder = !!(customOrder && customOrder.length > 0);
  const netAdjustment = adjustments.reduce((s, a) => s + (a.type === "debit" ? a.amount : -a.amount), 0);
  const adjustedBalance = ledgerBalance !== null ? ledgerBalance - netAdjustment : null;
  const hasAdjustments = adjustments.length > 0;
  const isReconciled = hasAdjustments && adjustedBalance !== null && Math.abs(adjustedBalance) <= 0.01;
  const isMismatch =
    hasAdjustments && adjustedBalance !== null && !isReconciled && Math.abs(adjustedBalance - openSum) > 0.01;
  const prepaidBudget = Math.max(0, adjustedBalance ?? 0);
  const effectivePrepaidIds = dbPrepaidIds;
  const prepaidTransitSet = useMemo(() => new Set(effectivePrepaidIds), [effectivePrepaidIds]);
  const prepaidTransitRows = useMemo(
    () => activePreviewRows.filter((r) => !r.trackingOnly && prepaidTransitSet.has(r.id)),
    [activePreviewRows, prepaidTransitSet]
  );
  const remainingTransitRows = useMemo(
    () => activePreviewRows.filter((r) => r.trackingOnly || !prepaidTransitSet.has(r.id)),
    [activePreviewRows, prepaidTransitSet]
  );
  const designatedPrepaidSum = useMemo(
    () => prepaidTransitRows.reduce((s, r) => s + Number(r.dutyFee ?? 0), 0),
    [prepaidTransitRows]
  );
  const minOpenRemaining =
    allOpenPartial.length > 0
      ? Math.min(...allOpenPartial.map((r) => r.remainingAmount).filter((a) => a > 0.01))
      : Infinity;
  const allBudgetDesignated = getAllBudgetDesignated(
    designatedPrepaidSum,
    prepaidBudget,
    minOpenRemaining,
    netAdjustment
  );
  const enhancedRemainder = allBudgetDesignated
    ? (offloadedDutyTotal ?? 0) * 2 + 1
    : remainderForOP + designatedPrepaidSum;
  const enhancedAllocated = useMemo(() => {
    let rem = enhancedRemainder;
    return openAndPartial.map((row) => {
      const needed = row.remainingAmount;
      if (needed <= 0) return { ...row, allocationStatus: "Cleared" as ApiAllocStatus };
      if (rem >= needed) {
        rem -= needed;
        return {
          ...row,
          clearedAmount: row.dutyFee,
          remainingAmount: 0,
          allocationStatus: "Cleared" as ApiAllocStatus,
        };
      } else if (rem > 0) {
        const extra = rem;
        rem = 0;
        return {
          ...row,
          clearedAmount: row.clearedAmount + extra,
          remainingAmount: row.remainingAmount - extra,
          allocationStatus: "Partially Cleared" as ApiAllocStatus,
        };
      }
      return row;
    });
  }, [openAndPartial, enhancedRemainder]);
  const enhancedCoveredIds = useMemo(
    () => new Set(enhancedAllocated.filter((r) => r.clearedAmount >= r.dutyFee).map((r) => r.id)),
    [enhancedAllocated]
  );
  const visibleOpenPartial = useMemo(
    () => openAndPartial.filter((r) => !enhancedCoveredIds.has(r.id)),
    [openAndPartial, enhancedCoveredIds]
  );

  // ── Stale-ID graduation ───────────────────────────────────────────────────
  const validTransitIdSet = useMemo(() => new Set(activePreviewRows.map((r) => r.id)), [activePreviewRows]);
  useEffect(() => {
    if (!isDbOverride || dbPrepaidIds.length === 0) return;
    const staleIds = dbPrepaidIds.filter((id) => !validTransitIdSet.has(id));
    if (staleIds.length === 0) return;
    setPendingGraduationIds((prev) => [...new Set([...prev, ...staleIds])]);
    setAllPrepaidMutation.mutate(dbPrepaidIds.filter((id) => validTransitIdSet.has(id)));
  }, [dbPrepaidIds, isDbOverride, setAllPrepaidMutation, validTransitIdSet, setPendingGraduationIds]);
  useEffect(() => {
    if (pendingGraduationIds.length === 0) return;
    const openPartialIdSet = new Set(allOpenPartial.map((r) => r.id));
    const toPromote = pendingGraduationIds.filter((id) => openPartialIdSet.has(id));
    if (toPromote.length === 0) return;
    setPendingGraduationIds((prev) => prev.filter((id) => !openPartialIdSet.has(id)));
    const existing = customOrder ?? allOpenPartial.map((r) => r.id);
    saveOrder([...toPromote, ...existing.filter((id) => !toPromote.includes(id))]);
  }, [allOpenPartial, customOrder, pendingGraduationIds, saveOrder, setPendingGraduationIds]);

  const confidenceBadge = {
    exact: { label: "Exact match", cls: "bg-success-soft text-emerald-200 border-success-soft-border" },
    fuzzy: { label: "Fuzzy match", cls: "bg-warning-soft text-amber-200 border-warning-soft-border" },
    unmapped: { label: "No mapping", cls: "bg-muted text-slate-200 border-slate-400/30" },
  }[matchConfidence];
  // These cards are projections of the existing duty allocation state, not new calculations.
  const displayBalance = hasAdjustments ? adjustedBalance : ledgerBalance;
  const containerCount = clearedRows.length + partialRows.length + openRows.length + activePreviewRows.length;
  const upcomingDuty = remainingTransitRows.reduce((sum, row) => sum + row.dutyFee, 0);
  const resolveDisplayBalanceDrCr = (activeDisplayBalance: NonNullable<typeof displayBalance>) => activeDisplayBalance > 0 ? "Dr" : activeDisplayBalance < 0 ? "Cr" : "";
  const balanceKind = displayBalance === null ? "" : resolveDisplayBalanceDrCr(displayBalance);
  return {
    activePreviewRows,
    adjustedBalance,
    adjustments,
    agentName,
    allBudgetDesignated,
    balanceKind,
    cancelNote,
    clearedRows,
    confidenceBadge,
    containerCount,
    createAdjMutation,
    deleteAdjMutation,
    designatedPrepaidSum,
    displayBalance,
    draftNote,
    editingNote,
    effectivePrepaidIds,
    hasAdjustments,
    hasBalance,
    isCustomOrder,
    isDbOverride,
    isMismatch,
    isReconciled,
    ledgerBalance,
    moveRow,
    moveToTop,
    newAmount,
    newDesc,
    newType,
    note,
    openAndPartial,
    openSum,
    prepaidBudget,
    prepaidTransitRows,
    remainingTransitRows,
    replaceAmountWarning,
    replacePrepaidMutation,
    replaceTarget,
    resetOrder,
    saveAdj,
    saveNote,
    sendToWhatsApp,
    setAllPrepaidMutation,
    setDraftNote,
    setEditingNote,
    setNewAmount,
    setNewDesc,
    setNewType,
    setReplaceAmountWarning,
    setReplaceConfirmDiff,
    setReplaceTarget,
    setShowAdjForm,
    setShowCleared,
    setTransitTransporterFilter,
    showAdjForm,
    showCleared,
    transitTransporterFilter,
    upcomingDuty,
    visibleOpenPartial,
    waGroupChatId,
    waSending,
    warnings,
  };
}

function getAllBudgetDesignated(
  designatedPrepaidSum: number,
  prepaidBudget: number,
  minOpenRemaining: number,
  netAdjustment: number
) {
  return (
    designatedPrepaidSum > 0 &&
    prepaidBudget > 0 &&
    (designatedPrepaidSum >= prepaidBudget - 0.01 ||
      prepaidBudget - designatedPrepaidSum <= (isFinite(minOpenRemaining) ? minOpenRemaining : 0) ||
      Math.abs(designatedPrepaidSum + netAdjustment - prepaidBudget) <= 1.0)
  );
}
