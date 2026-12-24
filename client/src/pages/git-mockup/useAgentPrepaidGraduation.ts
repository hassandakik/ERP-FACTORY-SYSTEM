import { useEffect, useMemo, useRef } from "react";
import type { ApiAllocatedRow, ApiPreviewRow } from "./types";
import type { useAgentCardUiState } from "./useAgentCardUiState";

/**
 * A prepaid container that has left transit is dropped from the saved prepaid list, and moved
 * to the top of the open containers once it appears there.
 */
export function useAgentPrepaidGraduation(
  input: {
    activePreviewRows: ApiPreviewRow[];
    allOpenPartial: ApiAllocatedRow[];
    dbPrepaidIds: number[];
  } & Pick<ReturnType<typeof useAgentCardUiState>, "customOrder" | "pendingGraduationIds" | "setPendingGraduationIds">,
  saveDesignations: (containerIds: number[]) => void,
  saveOrder: (order: number[] | null) => void
) {
  const { activePreviewRows, allOpenPartial, dbPrepaidIds, customOrder } = input;
  const { pendingGraduationIds, setPendingGraduationIds } = input;
  const validTransitIdSet = useMemo(() => new Set(activePreviewRows.map((r) => r.id)), [activePreviewRows]);
  // Each stale list is sent once: a refused save rolls the list back and must not start over.
  const sentFor = useRef("");
  useEffect(() => {
    const staleIds = dbPrepaidIds.filter((id) => !validTransitIdSet.has(id));
    const list = JSON.stringify(dbPrepaidIds);
    if (staleIds.length === 0 || sentFor.current === list) return;
    sentFor.current = list;
    setPendingGraduationIds((prev) => [...new Set([...prev, ...staleIds])]);
    saveDesignations(dbPrepaidIds.filter((id) => validTransitIdSet.has(id)));
  }, [dbPrepaidIds, saveDesignations, validTransitIdSet, setPendingGraduationIds]);
  useEffect(() => {
    if (pendingGraduationIds.length === 0) return;
    const openPartialIdSet = new Set(allOpenPartial.map((r) => r.id));
    const toPromote = pendingGraduationIds.filter((id) => openPartialIdSet.has(id));
    if (toPromote.length === 0) return;
    setPendingGraduationIds((prev) => prev.filter((id) => !openPartialIdSet.has(id)));
    const existing = customOrder ?? allOpenPartial.map((r) => r.id);
    saveOrder([...toPromote, ...existing.filter((id) => !toPromote.includes(id))]);
  }, [allOpenPartial, customOrder, pendingGraduationIds, saveOrder, setPendingGraduationIds]);
}
