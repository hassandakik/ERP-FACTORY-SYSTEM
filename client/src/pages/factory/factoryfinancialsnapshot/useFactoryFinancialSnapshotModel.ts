import { useMemo } from "react";

import type { PinnedRow } from "./types";
import { useFactoryFinancialSnapshotData } from "./useFactoryFinancialSnapshotData";

export function useFactoryFinancialSnapshotModel() {
  const factoryFinancialSnapshotData = useFactoryFinancialSnapshotData();
  const {
    recordChanges,
    cashBankExpanded,
    setCashBankExpanded,
    agentExpanded,
    setAgentExpanded,
    freightExpanded,
    setFreightExpanded,
    supplierExpanded,
    setSupplierExpanded,
    customerExpanded,
    setCustomerExpanded,
    advanceExpanded,
    setAdvanceExpanded,
    pickerFor,
    setPickerFor,
    pickerSearch,
    setPickerSearch,
    snapshot,
    loadingSnapshot,
    fetchingSnapshot,
    refetchSnapshot,
    snapUpdated,
    netPosition,
    loadingNP,
    fetchingNP,
    refetchNP,
    agentAccounts,
    loadingAgents,
    fetchingAgents,
    refetchAgents,
    freightAccountRows,
    loadingFreight,
    cashbankPinned,
    loadingCashbank,
    advancePinned,
    loadingAdvancePinned,
    addAccountMutation,
    removeAccountMutation,
  } = factoryFinancialSnapshotData;

  // True only on first load (no cached data yet) — triggers full skeleton screen
  const isLoading =
    loadingSnapshot || loadingNP || loadingAgents || loadingFreight || loadingCashbank || loadingAdvancePinned;
  // True whenever any background refetch is in flight — used only for the button spinner
  const isFetching = fetchingSnapshot || fetchingNP || fetchingAgents;

  const handleRefresh = () => {
    refetchSnapshot();
    refetchNP();
    refetchAgents();
  };

  const lastUpdated = snapUpdated ? new Date(snapUpdated).toLocaleTimeString() : null;

  const computed = useMemo(() => {
    if (!netPosition || !agentAccounts) return null;

    const allAccounts = [
      ...(netPosition.forUs?.accounts || []).map((a) => ({ ...a, side: "forUs" as const })),
      ...(netPosition.onUs?.accounts || []).map((a) => ({ ...a, side: "onUs" as const })),
    ];

    const signedValue = (a: { value: number; side: "forUs" | "onUs" }) => (a.side === "forUs" ? a.value : -a.value);

    // ── Mix Batches on Tables — from net position "Balance on Table" top-level field ──
    const mixBatchValue = netPosition.balanceOnTableValue ?? 0;

    // ── Raw Material Value — from net position "Factory Raw Material Stock" top-level field ──
    const rawMaterialValue = netPosition.rawMaterialValue ?? 0;

    // ── Supplier Balances (auto: all suppliers from net position) ──
    const supplierAccounts = (netPosition.onUs?.accounts || []).filter((a) => a.category === "Supplier");
    const overpaidSupplierAccounts = (netPosition.forUs?.accounts || []).filter(
      (a) => a.category === "Supplier Overpayments"
    );
    const supplierNet = netPosition.supplierLiabilities ?? 0;
    const supplierList = [
      ...supplierAccounts.map((a) => ({ name: a.name, value: a.value, breakdown: a.breakdown, overpaid: false })),
      ...overpaidSupplierAccounts.map((a) => ({
        name: a.name,
        value: -a.value,
        breakdown: a.breakdown,
        overpaid: true,
      })),
    ].sort((x, y) => Math.abs(y.value) - Math.abs(x.value));

    // ── Customer Credit (auto: all Dr customers from net position) ──
    const customerAccounts = (netPosition.forUs?.accounts || []).filter((a) => a.category === "Customer");
    const customerNet = customerAccounts.reduce((sum, a) => sum + a.value, 0);
    const customerList = customerAccounts
      .map((a) => ({ name: a.name, value: a.value }))
      .sort((x, y) => y.value - x.value);

    // ── Agent Accounts ──
    const agentNames = new Set(agentAccounts.map((a) => a.accountName.toLowerCase().trim()));
    const agentIds = new Set(
      agentAccounts
        .map((a) => {
          const parts = a.accountId.split("-");
          return parseInt(parts[parts.length - 1] || "0");
        })
        .filter(Boolean)
    );
    const agentAccountItems = allAccounts.filter(
      (a) => agentNames.has(a.name.toLowerCase().trim()) || agentIds.has(Number(a.id))
    );
    const agentNet = agentAccountItems.reduce((sum, a) => sum + signedValue(a), 0);
    const agentList = agentAccountItems
      .map((a) => ({
        id: a.id as number,
        compositeId: `ledger-${a.id}`,
        name: a.name,
        code: a.code,
        signedBalance: signedValue(a),
      }))
      .sort((x, y) => Math.abs(y.signedBalance) - Math.abs(x.signedBalance));

    // ── Freight Accounts ──
    const freightIds = new Set(
      (freightAccountRows || [])
        .map((a) => {
          const parts = a.accountId.split("-");
          return parseInt(parts[parts.length - 1] || "0");
        })
        .filter(Boolean)
    );
    const freightNames = new Set((freightAccountRows || []).map((a) => a.accountName.toLowerCase().trim()));
    const freightAccountItems =
      freightAccountRows && freightAccountRows.length > 0
        ? allAccounts.filter((a) => freightNames.has(a.name.toLowerCase().trim()) || freightIds.has(Number(a.id)))
        : [];
    const freightNet = freightAccountItems.reduce((sum, a) => sum + signedValue(a), 0);
    const freightList = freightAccountItems
      .map((a) => ({
        id: a.id as number,
        compositeId: `ledger-${a.id}`,
        name: a.name,
        code: a.code,
        signedBalance: signedValue(a),
      }))
      .sort((x, y) => Math.abs(y.signedBalance) - Math.abs(x.signedBalance));

    // ── Cash & Bank (manual pinned) ──
    const cashbankIds = new Set(
      (cashbankPinned || [])
        .map((a) => {
          const parts = a.accountId.split("-");
          return parseInt(parts[parts.length - 1] || "0");
        })
        .filter(Boolean)
    );
    const cashbankNames = new Set((cashbankPinned || []).map((a) => a.accountName.toLowerCase().trim()));
    const cashBankItems =
      cashbankPinned && cashbankPinned.length > 0
        ? allAccounts.filter((a) => cashbankNames.has(a.name.toLowerCase().trim()) || cashbankIds.has(Number(a.id)))
        : [];
    const cashBankTotal = cashBankItems.reduce((sum, a) => sum + signedValue(a), 0);
    const cashBankList = cashBankItems
      .map((a) => ({
        id: a.id as number,
        compositeId: `ledger-${a.id}`,
        name: a.name,
        code: a.code,
        signedBalance: signedValue(a),
      }))
      .sort((x, y) => Math.abs(y.signedBalance) - Math.abs(x.signedBalance));

    // ── Worker Advances (pinned) ──
    const buildPinnedList = (pinned: PinnedRow[] | undefined) => {
      if (!pinned || pinned.length === 0) return { items: [], net: 0, list: [] };
      const pinnedIds = new Set(
        pinned
          .map((p) => {
            const parts = p.accountId.split("-");
            return parseInt(parts[parts.length - 1] || "0");
          })
          .filter(Boolean)
      );
      const pinnedNames = new Set(pinned.map((p) => p.accountName.toLowerCase().trim()));
      const items = allAccounts.filter(
        (a) => pinnedNames.has(a.name.toLowerCase().trim()) || pinnedIds.has(Number(a.id))
      );
      const net = items.reduce((sum, a) => sum + signedValue(a), 0);
      const list = items
        .map((a) => ({
          id: a.id as number,
          compositeId: `ledger-${a.id}`,
          name: a.name,
          code: a.code,
          signedBalance: signedValue(a),
        }))
        .sort((x, y) => Math.abs(y.signedBalance) - Math.abs(x.signedBalance));
      return { items, net, list };
    };
    const advanceData = buildPinnedList(advancePinned);

    return {
      rawMaterialValue,
      mixBatchValue,
      supplierNet,
      supplierCount: supplierList.length,
      supplierList,
      customerNet,
      customerCount: customerList.length,
      customerList,
      cashBankTotal,
      cashBankCount: cashBankItems.length,
      cashBankList,
      freightNet,
      freightCount: freightAccountItems.length,
      freightList,
      agentNet,
      agentCount: agentAccountItems.length,
      agentList,
      advanceNet: advanceData.net,
      advanceCount: advanceData.items.length,
      advanceList: advanceData.list,
      allAccounts,
    };
  }, [netPosition, agentAccounts, freightAccountRows, cashbankPinned, advancePinned]);

  const allLoading = isLoading || !computed;

  // ── Account picker helpers ──
  const pinnedRowsForCard: PinnedRow[] =
    pickerFor === "agent"
      ? agentAccounts || []
      : pickerFor === "freight"
        ? freightAccountRows || []
        : pickerFor === "cashbank"
          ? cashbankPinned || []
          : pickerFor === "advance"
            ? advancePinned || []
            : [];

  const pickerSelectedIds = new Set(pinnedRowsForCard.map((a) => a.accountId));
  const pickerAccounts = (computed?.allAccounts || [])
    .filter((a) => {
      const compositeId = `ledger-${a.id}`;
      if (pickerSelectedIds.has(compositeId)) return false;
      if (!pickerSearch.trim()) return true;
      return (
        a.name.toLowerCase().includes(pickerSearch.toLowerCase()) ||
        (a.code || "").toLowerCase().includes(pickerSearch.toLowerCase())
      );
    })
    .slice(0, 80);

  const cardLabel =
    pickerFor === "agent"
      ? "Agent"
      : pickerFor === "freight"
        ? "Freight / Embassy"
        : pickerFor === "cashbank"
          ? "Cash & Bank"
          : pickerFor === "advance"
            ? "Advance"
            : "";

  return {
    canChangeExistingRecords: recordChanges.allowed,
    addAccountMutation,
    advanceExpanded,
    allLoading,
    cardLabel,
    cashBankExpanded,
    computed,
    customerExpanded,
    freightExpanded,
    handleRefresh,
    isFetching,
    isLoading,
    lastUpdated,
    loadingSnapshot,
    netPosition,
    pickerAccounts,
    pickerFor,
    pickerSearch,
    removeAccountMutation,
    setAdvanceExpanded,
    setAgentExpanded,
    setCashBankExpanded,
    setCustomerExpanded,
    setFreightExpanded,
    setPickerFor,
    setPickerSearch,
    setSupplierExpanded,
    snapshot,
    supplierExpanded,
    agentExpanded,
  };
}
