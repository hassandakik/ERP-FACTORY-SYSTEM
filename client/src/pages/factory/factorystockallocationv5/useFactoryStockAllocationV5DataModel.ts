// Extracted from ./useFactoryStockAllocationV5Model.tsx: state, queries and mutations for useFactoryStockAllocationV5Model.
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useFactoryStockAllocationV5State } from "./useFactoryStockAllocationV5State";
import { useFactoryStockAllocationV5DraftEditing } from "./useFactoryStockAllocationV5DraftEditing";

export function useFactoryStockAllocationV5DataModel() {
  const factoryStockAllocationV5State = useFactoryStockAllocationV5State();
  const {
    toast,
    selectedCompany,
    navigate,
    focusProformaId,
    openEditOnLoad,
    firstMatchRef,
    autoScrolledProformaIdRef,
    createDrawerOpen,
    setCreateDrawerOpen,
    expandedRows,
    setExpandedRows,
    hideZero,
    setHideZero,
    showNegativeOnly,
    setShowNegativeOnly,
    showGarbageWipers,
    setShowGarbageWipers,
    refreshFlash,
    setRefreshFlash,
    searchQuery,
    setSearchQuery,
    categoryFilter,
    setCategoryFilter,
    debouncedSearch,
    exportDialogOpen,
    setExportDialogOpen,
    exportIncludePositive,
    setExportIncludePositive,
    exportIncludeNegative,
    setExportIncludeNegative,
    exportIncludeZero,
    setExportIncludeZero,
    addCtDialog,
    setAddCtDialog,
    ctCount,
    ctNames,
    openAddContainers,
    handleCtCountChange,
    handleCtNameChange,
    addContainersMut,
    submitAddContainers,
    closeDialog,
    setCloseDialog,
    closeProformaMut,
  } = factoryStockAllocationV5State;

  const factoryStockAllocationV5DraftEditing = useFactoryStockAllocationV5DraftEditing({ toast });
  const {
    editDraftDialog,
    setEditDraftDialog,
    editDraftQtys,
    setEditDraftQtys,
    openEditDraft,
    editDraftMut,
    submitEditDraft,
  } = factoryStockAllocationV5DraftEditing;

  /* ── Link-Existing-Container dialog state ───────────────────────────────── */
  interface UnlinkedOrder {
    id: number;
    containerNumber: string;
    status: string;
    customerId: number | null;
    customerName: string;
    createdAt: string;
    loadedBaleCount: number;
  }
  const [linkDialog, setLinkDialog] = useState<{
    proformaId: number;
    proformaName: string;
    proformaCustomerId: number | null;
  } | null>(null);
  const [linkSelected, setLinkSelected] = useState<Set<number>>(new Set());

  const unlinkedQuery = useQuery<{ orders: UnlinkedOrder[] }>({
    queryKey: companyQueryKey("/api/factory/v5/unlinked-loading-orders", selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch("/api/factory/v5/unlinked-loading-orders", { credentials: "include" });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message || "Failed");
      }
      return res.json();
    },
    enabled: !!linkDialog && Boolean(selectedCompany?.id),
    staleTime: 15000,
  });

  const linkMut = useMutation({
    mutationFn: async ({ proformaId, orderIds }: { proformaId: number; orderIds: number[] }) => {
      const results = [];
      for (const orderId of orderIds) {
        const r = await apiRequest("PATCH", `/api/factory/customer-orders/${orderId}/link-proforma`, { proformaId });
        results.push(r);
      }
      return results;
    },
    onSuccess: (_data, { orderIds }) => {
      toast({ title: `Linked ${orderIds.length} container${orderIds.length !== 1 ? "s" : ""} to proforma.` });
      setLinkDialog(null);
      setLinkSelected(new Set());
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/v5/stock-allocation"] });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Linking failed", description: err.message ?? "Unknown error", variant: "destructive" });
    },
  });

  /* ── Restore-Cancelled-Container dialog state ────────────────────────────── */
  interface CancelledContainerRow {
    id: number;
    containerNumber: string;
    customerName: string;
    cancelledAt: string;
    wasLoading: boolean;
    proformaId: number | null;
    proformaName: string | null;
  }
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);

  const cancelledContainersQuery = useQuery<{ orders: CancelledContainerRow[] }>({
    queryKey: companyQueryKey("/api/factory/v5/recently-cancelled-containers", selectedCompany?.id),
    queryFn: async () => {
      const res = await fetch("/api/factory/v5/recently-cancelled-containers", { credentials: "include" });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message || "Failed");
      }
      return res.json();
    },
    enabled: restoreDialogOpen && Boolean(selectedCompany?.id),
    staleTime: 15000,
  });

  const restoreContainerMut = useMutation({
    mutationFn: async (orderId: number) => {
      const res = await apiRequest("POST", `/api/factory/v5/containers/${orderId}/restore`, {});
      return (await res.json()) as { restoredTo?: string };
    },
    onSuccess: (data: { restoredTo?: string }) => {
      toast({ title: `Container restored to ${data?.restoredTo === "LOADING" ? "Loading" : "Draft"}.` });
      void cancelledContainersQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/v5/stock-allocation"] });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Restore failed", description: err.message ?? "Unknown error", variant: "destructive" });
    },
  });

  return {
    toast,
    selectedCompany,
    navigate,
    focusProformaId,
    openEditOnLoad,
    firstMatchRef,
    autoScrolledProformaIdRef,
    createDrawerOpen,
    setCreateDrawerOpen,
    expandedRows,
    setExpandedRows,
    hideZero,
    setHideZero,
    showNegativeOnly,
    setShowNegativeOnly,
    showGarbageWipers,
    setShowGarbageWipers,
    refreshFlash,
    setRefreshFlash,
    searchQuery,
    setSearchQuery,
    categoryFilter,
    setCategoryFilter,
    debouncedSearch,
    exportDialogOpen,
    setExportDialogOpen,
    exportIncludePositive,
    setExportIncludePositive,
    exportIncludeNegative,
    setExportIncludeNegative,
    exportIncludeZero,
    setExportIncludeZero,
    addCtDialog,
    setAddCtDialog,
    ctCount,
    ctNames,
    openAddContainers,
    handleCtCountChange,
    handleCtNameChange,
    addContainersMut,
    submitAddContainers,
    closeDialog,
    setCloseDialog,
    closeProformaMut,
    editDraftDialog,
    setEditDraftDialog,
    editDraftQtys,
    setEditDraftQtys,
    openEditDraft,
    editDraftMut,
    submitEditDraft,
    linkDialog,
    setLinkDialog,
    linkSelected,
    setLinkSelected,
    unlinkedQuery,
    linkMut,
    restoreDialogOpen,
    setRestoreDialogOpen,
    cancelledContainersQuery,
    restoreContainerMut,
  };
}
