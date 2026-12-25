import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./FactoryContainers.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { FactorySupplier } from "@shared/schema";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { usePaginatedFilterState } from "@/hooks/use-paginated-filter-state";
import type { ContainerWithSupplier } from "./otwHelpers";
import { useFactoryContainerColumnRules } from "./useFactoryContainerColumnRules";
import type { ApiListRow } from "@shared/apiTypes";
import { formatNumber } from "@/lib/format/numbers";
import { API } from "@/lib/api/endpoints";

const useView = scopedHistoryViewState("factory-containers");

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

  const columnRules = useFactoryContainerColumnRules(
    containers,
    { searchQuery, statusFilter },
    selectedCompany?.id,
    () => setSelectedIds(new Set())
  );

  const fmtOtwKg = (n: number) => formatNumber(n, { maximumFractionDigits: 0 });
  const toggleOtwGroup = (key: string) => {
    setOpenOtwGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const openEdit = (c: ContainerWithSupplier) => {
    setEditingContainer(c);
  };
  return {
    ...columnRules,
    bulkDeleteOpen,
    containers,
    editingContainer,
    expandedSuppliers,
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
