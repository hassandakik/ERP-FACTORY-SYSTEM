import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import {
  eligibleRentalContracts,
  type ContractedUnit,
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
  usePropertiesFilters,
  canFilter,
  testIdPrefix,
}: {
  units: Unit[];
  groups: Array<[string, Unit[]]>;
  scope: string;
  usePropertiesFilters: boolean;
  canFilter: boolean;
  testIdPrefix: string;
}) {
  const [selectedContractIds, setSelectedContractIds] = useState<Set<number>>(new Set());
  const [bulkPayOpen, setBulkPayOpen] = useState(false);
  const onHeaderChange = () => {
    setSelectedContractIds(new Set());
    setBulkPayOpen(false);
  };
  useEffect(() => {
    if (!usePropertiesFilters) return;
    setSelectedContractIds(new Set());
    setBulkPayOpen(false);
  }, [scope, usePropertiesFilters]);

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
  const eligibleIds = useMemo(() => new Set(contractedUnits.map((u) => u.contract.id)), [contractedUnits]);
  const visibleSelectedIds = useMemo(
    () =>
      usePropertiesFilters
        ? new Set([...selectedContractIds].filter((id) => eligibleIds.has(id)))
        : selectedContractIds,
    [eligibleIds, selectedContractIds, usePropertiesFilters]
  );

  const toggleSelect = (contractId: number, event: MouseEvent) => {
    event.stopPropagation();
    if (usePropertiesFilters && !eligibleIds.has(contractId)) return;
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
    () =>
      (usePropertiesFilters ? contractedUnits : units).filter(
        (u): u is ContractedUnit => !!u.contract && visibleSelectedIds.has(u.contract.id)
      ),
    [contractedUnits, units, visibleSelectedIds, usePropertiesFilters]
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
