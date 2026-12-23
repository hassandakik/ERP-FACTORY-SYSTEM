import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./FactoryContainers.tsx to keep that module under the source-size cap.
import { searchAny } from "@shared/searchNormalization";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { FactorySupplier } from "@shared/schema";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { usePaginatedFilterState } from "@/hooks/use-paginated-filter-state";
import {
  type ContainerWithSupplier,
  otwContainerByCurrency,
  otwMergeCurrencyMaps,
  otwNum,
  STATUS_ACTIVE,
} from "./otwHelpers";
import type { ApiListRow } from "@shared/apiTypes";
import { formatNumber } from "@/lib/format/numbers";
import { API } from "@/lib/api/endpoints";

const useView = scopedHistoryViewState("factory-containers");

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
        supplierName: c.supplierName || "No Supplier",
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

export function useFactoryContainersState() {
  const { selectedCompany } = useCompany();
  const recordChanges = useExistingRecordChangeAccess();
  const [viewMode, setViewMode] = useView<"list" | "summary">("viewMode", "summary");
  const [openOtwGroups, setOpenOtwGroups] = useView("openOtwGroups", new Set<string>());
  const [editingContainer, setEditingContainer] = useState<ContainerWithSupplier | null>(null);
  const [expandedSuppliers, setExpandedSuppliers] = useView("expandedSuppliers", new Set<string>(["__all__"]));
  const [viewContainer, setViewContainer] = useState<ContainerWithSupplier | null>(null);
  const {
    filters: { searchQuery, statusFilter },
    setFilter,
    resetFilters,
    hasActiveFilters,
  } = usePaginatedFilterState<{ searchQuery: string; statusFilter: string }>({
    createInitialFilters: () => ({ searchQuery: "", statusFilter: "all" }),
    storageKey: selectedCompany?.id ? `erp-factory-containers-filters-v1:${selectedCompany.id}` : undefined,
  });
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [, navigate] = useLocation();

  const [reversingContainer, setReversingContainer] = useState<ContainerWithSupplier | null>(null);
  const [postOffloadContainer, setPostOffloadContainer] = useState<ContainerWithSupplier | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const {
    data: containers,
    error,
    isError,
    isFetching,
    isPending,
    refetch,
  } = useQuery<ContainerWithSupplier[]>({
    queryKey: companyQueryKey(API.factory.containers.path, selectedCompany?.id),
  });
  const { data: suppliers } = useQuery<FactorySupplier[]>({
    queryKey: companyQueryKey(API.factory.suppliers.path, selectedCompany?.id),
  });
  const { data: ledgerAccounts = [] } = useQuery<ApiListRow[]>({
    queryKey: companyQueryKey("/api/factory/containers/account-options", selectedCompany?.id),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  // ── OTW Summary computed values ──────────────────────────────────────────
  const otwContainers = useMemo(() => (containers || []).filter((c) => STATUS_ACTIVE.has(c.status)), [containers]);

  const otwSupplierGroups = useMemo(() => groupOtwBySupplier(otwContainers), [otwContainers]);

  const otwGrandTotals = useMemo(() => {
    const totalsByCurrency: Record<string, number> = {};
    let count = 0;
    let kg = 0;
    for (const g of otwSupplierGroups) {
      count += g.containers.length;
      kg += g.totalKg;
      otwMergeCurrencyMaps(totalsByCurrency, g.totalsByCurrency);
    }
    return { containers: count, kg, totalsByCurrency };
  }, [otwSupplierGroups]);

  const fmtOtwKg = (n: number) => formatNumber(n, { maximumFractionDigits: 0 });
  const toggleOtwGroup = (key: string) => {
    setOpenOtwGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const filteredContainers = containers?.filter((c) => {
    if (statusFilter === "HAS_WEIGHT") {
      if (!(parseFloat((c as { totalKg: string }).totalKg) > 0)) return false;
    } else if (statusFilter === "NO_WEIGHT") {
      if (parseFloat((c as { totalKg: string }).totalKg) > 0) return false;
    } else if (statusFilter !== "all" && c.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      if (!searchAny(searchQuery, c.containerNumber, c.supplierName, c.origin)) return false;
    }
    return true;
  });

  // Keep supplier grouping, but list each supplier's offloaded containers by number.
  if (statusFilter === "OFFLOADED") {
    filteredContainers?.sort((a, b) =>
      (a.containerNumber ?? "").localeCompare(b.containerNumber ?? "", undefined, {
        numeric: true,
        sensitivity: "base",
      })
    );
  }

  const openEdit = (c: ContainerWithSupplier) => {
    setEditingContainer(c);
  };
  return {
    bulkDeleteOpen,
    containers,
    editingContainer,
    expandedSuppliers,
    filteredContainers,
    fmtOtwKg,
    hasActiveFilters,
    error,
    isError,
    isFetching,
    isPending,
    refetch,
    ledgerAccounts,
    navigate,
    openEdit,
    openOtwGroups,
    otwContainers,
    otwGrandTotals,
    otwSupplierGroups,
    pendingDeleteId,
    postOffloadContainer,
    recordChanges,
    resetFilters,
    reversingContainer,
    searchQuery,
    selectedIds,
    setBulkDeleteOpen,
    setEditingContainer,
    setExpandedSuppliers,
    setFilter,
    setPendingDeleteId,
    setPostOffloadContainer,
    setReversingContainer,
    setSelectedIds,
    setViewContainer,
    setViewMode,
    statusFilter,
    suppliers,
    toggleOtwGroup,
    viewContainer,
    viewMode,
  };
}
