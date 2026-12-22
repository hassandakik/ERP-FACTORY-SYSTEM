// Extracted from ./useFactorySuppliersMutations.ts
import type { SupplierWithBalance } from "./factorySupplierTypes";
import type { useFactorySuppliersDataModel } from "./useFactorySuppliersDataModel";

export function deriveFactorySuppliersDirectory({
  activeFilter,
  directContainersData,
  showInactive,
  statementData,
  suppliers,
}: Pick<
  Awaited<ReturnType<typeof useFactorySuppliersDataModel>>,
  "activeFilter" | "directContainersData" | "showInactive" | "statementData" | "suppliers"
>) {
  const allSuppliers = suppliers || [];
  const activeSuppliers = allSuppliers.filter((supplier) => supplier.isActive);
  const subAccountsByParent = allSuppliers.reduce<Record<number, SupplierWithBalance[]>>((accumulator, supplier) => {
    if (supplier.parentId) (accumulator[supplier.parentId] ||= []).push(supplier);
    return accumulator;
  }, {});
  // UI-only: company 12's BANIN is supplier #34. Keep its records and ledger
  // intact, but never include it in this directory (even with Show Inactive).
  // Directory KPIs also use this visible set; other financial reports do not.
  const hiddenDirectorySupplierIds = new Set([34]);
  const displayedTopLevel = (showInactive ? allSuppliers : activeSuppliers).filter(
    (supplier) => !supplier.parentId && !hiddenDirectorySupplierIds.has(supplier.id)
  );
  const isDirectoryBroker = (supplier: SupplierWithBalance) =>
    !!supplier.isBroker || !!subAccountsByParent[supplier.id]?.length;
  const brokerCount = displayedTopLevel.filter(isDirectoryBroker).length;
  const standaloneCount = displayedTopLevel.length - brokerCount;
  // Broker rows already roll up linked-supplier containers and exposure into their top-level totals.
  // Summing all suppliers would count linked suppliers twice in the summary cards.
  const summarySuppliers = displayedTopLevel;
  const totalContainers = summarySuppliers.reduce((sum, supplier) => sum + (supplier.totalContainers || 0), 0);
  // Directory KPI aggregates the same current-rate equivalent displayed on each
  // card. Missing FX rates make those suppliers unpriced, never zero or partial.
  // Broker-pool signs are not equivalent to ordinary payable account signs.
  const pricedSuppliers = summarySuppliers.filter((s) => s.usdEquivalentBalance != null);
  const unpricedSupplierCount = summarySuppliers.length - pricedSuppliers.length;
  const totalUsdOwed = pricedSuppliers.reduce((sum, supplier) => {
    const value = Number(supplier.usdEquivalentBalance);
    return value > 0 ? sum + value : sum;
  }, 0);
  const totalUsdOverpaid = pricedSuppliers.reduce((sum, supplier) => {
    const value = Number(supplier.usdEquivalentBalance);
    return value < 0 ? sum + Math.abs(value) : sum;
  }, 0);
  const filteredTopLevel = displayedTopLevel.filter((supplier) => {
    if (activeFilter === "brokers") return isDirectoryBroker(supplier);
    if (activeFilter === "standalone") return !isDirectoryBroker(supplier);
    if (activeFilter === "with-balance")
      return isDirectoryBroker(supplier)
        ? (supplier.brokerStatementBalances || []).some((pool) => Math.abs(Number(pool.balance)) > 0.005)
        : supplier.usdEquivalentBalance === null
          ? (supplier.currencyBalances || []).some((b) => Math.abs(b.balance) > 0.005)
          : Math.abs(Number(supplier.usdEquivalentBalance ?? supplier.totalValue ?? "0")) > 0.005;
    if (activeFilter === "zero-balance") return hasZeroSupplierBalance(isDirectoryBroker, supplier);
    if (activeFilter === "has-foreign")
      return (supplier.currencyBalances || []).some((balance) => balance.currencyCode !== "USD");
    return true;
  });
  const directContainers = directContainersData || [];
  const isBrokerStatement = !!statementData?.linkedSupplierGroups?.length;
  return {
    activeSuppliers,
    allSuppliers,
    brokerCount,
    directContainers,
    filteredTopLevel,
    isBrokerStatement,
    standaloneCount,
    subAccountsByParent,
    totalContainers,
    totalUsdOverpaid,
    totalUsdOwed,
    unpricedSupplierCount,
  };
}

function hasZeroSupplierBalance(
  isDirectoryBroker: (supplier: SupplierWithBalance) => boolean,
  supplier: SupplierWithBalance
) {
  return isDirectoryBroker(supplier)
    ? supplier.brokerStatementBalances != null &&
        supplier.brokerStatementBalances.every((pool) => Math.abs(Number(pool.balance)) <= 0.005)
    : supplier.usdEquivalentBalance !== null &&
        Math.abs(Number(supplier.usdEquivalentBalance ?? supplier.totalValue ?? "0")) <= 0.005;
}
