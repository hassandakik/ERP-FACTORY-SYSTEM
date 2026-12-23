import { useMemo } from "react";

import { computeSnapshotTotals, pickerCandidates, pickerCard } from "./financialSnapshotTotals";
import { useFactoryFinancialSnapshotData } from "./useFactoryFinancialSnapshotData";

type SnapshotData = ReturnType<typeof useFactoryFinancialSnapshotData>;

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
    canChangeExistingRecords: recordChanges.allowed,
    addAccountMutation: d.addAccountMutation,
    advanceExpanded: d.advanceExpanded,
    allLoading,
    cardLabel,
    cashBankExpanded: d.cashBankExpanded,
    computed,
    customerExpanded: d.customerExpanded,
    freightExpanded: d.freightExpanded,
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
    setAdvanceExpanded: d.setAdvanceExpanded,
    setAgentExpanded: d.setAgentExpanded,
    setCashBankExpanded: d.setCashBankExpanded,
    setCustomerExpanded: d.setCustomerExpanded,
    setFreightExpanded: d.setFreightExpanded,
    setPickerFor: d.setPickerFor,
    setPickerSearch: d.setPickerSearch,
    setSupplierExpanded: d.setSupplierExpanded,
    snapshot: d.snapshot,
    supplierExpanded: d.supplierExpanded,
    agentExpanded: d.agentExpanded,
  };
}
