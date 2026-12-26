import { useMemo } from "react";

import { computeSnapshotTotals, pickerCandidates, pickerCard } from "./financialSnapshotTotals";
import { useFactoryFinancialSnapshotData } from "./useFactoryFinancialSnapshotData";

export function useFactoryFinancialSnapshotModel() {
  const factoryFinancialSnapshotData = useFactoryFinancialSnapshotData();
  const {
    recordChanges,
    pickerFor,
    pickerSearch,
    netPosition,
    agentAccounts,
    freightAccountRows,
    cashbankPinned,
    advancePinned,
  } = factoryFinancialSnapshotData;

  const computed = useMemo(() => {
    if (!netPosition || !agentAccounts) return null;
    return computeSnapshotTotals({ netPosition, agentAccounts, freightAccountRows, cashbankPinned, advancePinned });
  }, [netPosition, agentAccounts, freightAccountRows, cashbankPinned, advancePinned]);

  const d = factoryFinancialSnapshotData;
  // First load only (no saved figures yet) shows the full skeleton.
  const allLoading = d.isLoading || !computed;

  // ── Account picker helpers ──
  const { cardLabel, pinnedRows: pinnedRowsForCard } = pickerCard(pickerFor, {
    agentAccounts,
    freightAccountRows,
    cashbankPinned,
    advancePinned,
  });
  const pickerAccounts = pickerCandidates(computed?.allAccounts || [], pinnedRowsForCard, pickerSearch);

  return {
    ...d.sections,
    canChangeExistingRecords: recordChanges.allowed,
    addAccountMutation: d.addAccountMutation,
    allLoading,
    cardLabel,
    computed,
    handleRefresh: d.refetchAll,
    isError: d.isError,
    isFetching: d.isFetching,
    isLoading: d.isLoading,
    lastUpdated: d.snapUpdated ? new Date(d.snapUpdated).toLocaleTimeString() : null,
    loadingSnapshot: d.loadingSnapshot,
    netPosition,
    pickerAccounts,
    pickerFor,
    pickerSearch,
    removeAccountMutation: d.removeAccountMutation,
    setPickerFor: d.setPickerFor,
    setPickerSearch: d.setPickerSearch,
    snapshot: d.snapshot,
  };
}
