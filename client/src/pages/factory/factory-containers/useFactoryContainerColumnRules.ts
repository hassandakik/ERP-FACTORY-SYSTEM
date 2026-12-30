import { FACTORY_CONTAINERS_ON_THE_WAY } from "@shared/factoryContainersOnTheWay";
import { useMemo } from "react";
import { searchAny } from "@shared/searchNormalization";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { factoryContainersText } from "@/i18n/catalog/factory-containers";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import {
  type ContainerWithSupplier,
  getContainerStatusLabel,
  otwContainerByCurrency,
  otwMergeCurrencyMaps,
  otwNum,
} from "./otwHelpers";

/**
 * Header rules for the Factory Containers list and the on-the-way summary. Both
 * read the complete company container list. Commission, charges and value are
 * amounts and are never filter options.
 */
export const factoryContainerColumns = defineLoadedTableColumns(
  ["container", "supplier", "origin", "weight", "status"] as const,
  {
    get container() {
      return factoryContainersText("factory-containers.container");
    },
    get supplier() {
      return factoryContainersText("factory-containers.supplier");
    },
    get origin() {
      return factoryContainersText("factory-containers.origin");
    },
    get weight() {
      return factoryContainersText("factory-containers.weightKg");
    },
    get status() {
      return factoryContainersText("factory-containers.status");
    },
  },
  { container: "text", supplier: "text", origin: "text", weight: "number", status: "text" },
  {
    container: (c: ContainerWithSupplier) => c.containerNumber || null,
    supplier: (c: ContainerWithSupplier) => c.supplierName || factoryContainersText("factory-containers.noSupplier"),
    origin: (c: ContainerWithSupplier) => c.origin || null,
    weight: (c: ContainerWithSupplier) => (c.totalKg ? String(Number(c.totalKg)) : null),
    status: (c: ContainerWithSupplier) => getContainerStatusLabel(c.status),
  }
);

/** On-the-way containers grouped per supplier, with per-supplier kg and currency totals. */
function groupOtwBySupplier(otwContainers: ContainerWithSupplier[]) {
  const map = new Map<
    string,
    {
      supplierId: number | null;
      supplierName: string;
      containers: ContainerWithSupplier[];
      totalKg: number;
      totalsByCurrency: Record<string, number>;
    }
  >();
  for (const c of otwContainers) {
    const key = String(c.supplierId ?? "none");
    let group = map.get(key);
    if (!group) {
      group = {
        supplierId: c.supplierId ?? null,
        supplierName: c.supplierName || factoryContainersText("factory-containers.noSupplier"),
        containers: [],
        totalKg: 0,
        totalsByCurrency: {},
      };
      map.set(key, group);
    }
    group.containers.push(c);
    group.totalKg += otwNum(c.totalKg);
    otwMergeCurrencyMaps(group.totalsByCurrency, otwContainerByCurrency(c));
  }
  return Array.from(map.values()).sort((a, b) => a.supplierName.localeCompare(b.supplierName));
}

function otwTotals(groups: ReturnType<typeof groupOtwBySupplier>) {
  const totalsByCurrency: Record<string, number> = {};
  let count = 0;
  let kg = 0;
  for (const g of groups) {
    count += g.containers.length;
    kg += g.totalKg;
    otwMergeCurrencyMaps(totalsByCurrency, g.totalsByCurrency);
  }
  return { containers: count, kg, totalsByCurrency };
}

function matchesStatus(c: ContainerWithSupplier, statusFilter: string): boolean {
  if (statusFilter === "all") return true;
  if (statusFilter === "HAS_WEIGHT") return parseFloat(c.totalKg ?? "") > 0;
  if (statusFilter === "NO_WEIGHT") return !(parseFloat(c.totalKg ?? "") > 0);
  return c.status === statusFilter;
}

function toolbarContainers(containers: ContainerWithSupplier[], searchQuery: string, statusFilter: string) {
  const rows = containers.filter(
    (c) =>
      matchesStatus(c, statusFilter) &&
      (!searchQuery.trim() || searchAny(searchQuery, c.containerNumber, c.supplierName, c.origin))
  );
  // Keep supplier grouping, but list each supplier's offloaded containers by number.
  if (statusFilter !== "OFFLOADED") return rows;
  return rows.sort((a, b) =>
    (a.containerNumber ?? "").localeCompare(b.containerNumber ?? "", undefined, { numeric: true, sensitivity: "base" })
  );
}

const NONE: ContainerWithSupplier[] = [];

/** The rows both views show, after the toolbar and then the column rules. */
export function useFactoryContainerColumnRules(
  containers: ContainerWithSupplier[] | undefined,
  toolbar: { searchQuery: string; statusFilter: string },
  companyId: number | undefined,
  /** Bulk selection must not keep rows that a rule has just hidden. */
  clearSelection: () => void
) {
  const all = containers ?? NONE;
  const otwRows = useMemo(() => all.filter((c) => FACTORY_CONTAINERS_ON_THE_WAY.has(c.status)), [all]);
  const listRows = useMemo(
    () => toolbarContainers(all, toolbar.searchQuery, toolbar.statusFilter),
    [all, toolbar.searchQuery, toolbar.statusFilter]
  );
  const scope = String(companyId ?? "");
  const label = factoryContainersText("factory-containers.containerColumnFilters");
  const otw = useToolbarColumnRules(otwRows, factoryContainerColumns, scope, "factory-otw-containers", label);
  const list = useToolbarColumnRules(
    listRows,
    factoryContainerColumns,
    scope,
    "factory-containers",
    label,
    clearSelection
  );
  const otwSupplierGroups = useMemo(() => groupOtwBySupplier(otw.filteredRows), [otw.filteredRows]);
  const otwGrandTotals = useMemo(() => otwTotals(otwSupplierGroups), [otwSupplierGroups]);
  return {
    // Rows on the way before column rules: an empty rule result is not an empty list.
    otwContainers: otwRows,
    otwSupplierGroups,
    otwGrandTotals,
    otwColumnControls: otw.controls,
    filteredContainers: containers && list.filteredRows,
    listColumnControls: list.controls,
  };
}
