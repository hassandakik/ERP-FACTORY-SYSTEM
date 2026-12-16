import { useMemo } from "react";

import { computeSnapshotTotals, pickerCandidates, pickerCard } from "./financialSnapshotTotals";
import { useFactoryFinancialSnapshotData } from "./useFactoryFinancialSnapshotData";

type SnapshotData = ReturnType<typeof useFactoryFinancialSnapshotData>;

/** Loading/fetching flags, the last-updated time and the refresh action of the snapshot queries. */
function snapshotQueryStatus(d: SnapshotData) {
  // True only on first load (no cached data yet) — triggers full skeleton screen
  const isLoading =
    d.loadingSnapshot ||
    d.loadingNP ||
    d.loadingAgents ||
    d.loadingFreight ||
    d.loadingCashbank ||
    d.loadingAdvancePinned;
  // True whenever any background refetch is in flight — used only for the button spinner
  const isFetching = d.fetchingSnapshot || d.fetchingNP || d.fetchingAgents;

  const handleRefresh = () => {
    void d.refetchSnapshot();
    void d.refetchNP();
    void d.refetchAgents();
  };

  const lastUpdated = d.snapUpdated ? new Date(d.snapUpdated).toLocaleTimeString() : null;
  return { isLoading, isFetching, handleRefresh, lastUpdated };
}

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
  const { isLoading, isFetching, handleRefresh, lastUpdated } = snapshotQueryStatus(factoryFinancialSnapshotData);

  const computed = useMemo(() => {
    if (!netPosition || !agentAccounts) return null;
    return computeSnapshotTotals({ netPosition, agentAccounts, freightAccountRows, cashbankPinned, advancePinned });
  }, [netPosition, agentAccounts, freightAccountRows, cashbankPinned, advancePinned]);

  const allLoading = isLoading || !computed;

  // ── Account picker helpers ──
  const { cardLabel, pinnedRows: pinnedRowsForCard } = pickerCard(pickerFor, {
    agentAccounts,
    freightAccountRows,
    cashbankPinned,
    advancePinned,
  });
  const pickerAccounts = pickerCandidates(computed?.allAccounts || [], pinnedRowsForCard, pickerSearch);

  const d = factoryFinancialSnapshotData;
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
    handleRefresh,
    isFetching,
    isLoading,
    lastUpdated,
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
