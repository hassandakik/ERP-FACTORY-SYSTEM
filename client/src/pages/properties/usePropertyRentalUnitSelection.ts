import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import {
  eligibleRentalContracts,
  propertyRentalHeaderFields,
  propertyRentalHeaderKinds,
  propertyRentalHeaderLabels,
  propertyRentalHeaderValues,
  retainRentalGroups,
} from "./propertyRentalUnitFilterModel";
import type { Unit } from "./property-rental/types";

const columns = defineLoadedTableColumns(
  propertyRentalHeaderFields,
  propertyRentalHeaderLabels,
  propertyRentalHeaderKinds,
  propertyRentalHeaderValues
);
const noRows: Unit[] = [];

export function usePropertyRentalUnitSelection({
  units,
  groups,
  scope,
  canFilter,
  testIdPrefix,
}: {
  units: Unit[];
  groups: Array<[string, Unit[]]>;
  scope: string;
  canFilter: boolean;
  testIdPrefix: string;
}) {
  const [selectedContractIds, setSelectedContractIds] = useState<Set<number>>(new Set());
  const [bulkPayOpen, setBulkPayOpen] = useState(false);
  const onHeaderChange = () => {
    setSelectedContractIds(new Set());
    setBulkPayOpen(false);
  };
  // Every module: a company, module or unit-type change clears the selection.
  useEffect(() => {
    setSelectedContractIds(new Set());
    setBulkPayOpen(false);
  }, [scope]);

  const headerMenus = useLoadedTableColumnMenus(
    canFilter ? units : noRows,
    columns,
    scope,
    `${testIdPrefix}-header`,
    onHeaderChange
  );
  const unitHeaderFilters = canFilter ? headerMenus : undefined;
  const visible = unitHeaderFilters?.active ? unitHeaderFilters.filteredRows : units;
  const grouped = useMemo(
    () => (visible === units ? groups : retainRentalGroups(groups, visible)),
    [groups, units, visible]
  );
  const contractedUnits = useMemo(() => eligibleRentalContracts(visible), [visible]);
  const eligibleIds = useMemo(() => new Set(contractedUnits.map((u) => u.contract!.id)), [contractedUnits]);
  // Bulk payment acts only on displayed, manageable contracts: shared and reference rows are never
  // eligible, and a column rule drops hidden contracts from the selection.
  const visibleSelectedIds = useMemo(
    () => new Set([...selectedContractIds].filter((id) => eligibleIds.has(id))),
    [eligibleIds, selectedContractIds]
  );

  const toggleSelect = (contractId: number, event?: MouseEvent) => {
    event?.stopPropagation();
    if (!eligibleIds.has(contractId)) return;
    setSelectedContractIds((prev) => {
      const next = new Set(prev);
      if (next.has(contractId)) next.delete(contractId);
      else next.add(contractId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedContractIds(visibleSelectedIds.size === contractedUnits.length ? new Set() : new Set(eligibleIds));
  };

  const selectedUnits = useMemo(
    () => contractedUnits.filter((u) => u.contract && visibleSelectedIds.has(u.contract.id)),
    [contractedUnits, visibleSelectedIds]
  );

  return {
    grouped,
    unitHeaderFilters,
    contractedUnits,
    selectedContractIds: visibleSelectedIds,
    setSelectedContractIds,
    bulkPayOpen,
    setBulkPayOpen,
    selectedUnits,
    toggleSelect,
    toggleSelectAll,
  };
}
