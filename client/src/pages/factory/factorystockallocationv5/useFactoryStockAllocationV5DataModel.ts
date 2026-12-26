// Extracted from ./useFactoryStockAllocationV5Model.tsx: state, queries and mutations for useFactoryStockAllocationV5Model.
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useFactoryStockAllocationV5State } from "./useFactoryStockAllocationV5State";
import { useFactoryStockAllocationV5DraftEditing } from "./useFactoryStockAllocationV5DraftEditing";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";

export function useFactoryStockAllocationV5DataModel() {
  const { t } = useModuleTranslation(factorySalesCatalog);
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
    queryFn: createUnlinkedQueryQueryFn({ t }),
    enabled: !!linkDialog && Boolean(selectedCompany?.id),
    staleTime: 15000,
  });

  const linkMut = useMutation({
    mutationFn: linkRequest,
    onSuccess: (_data, { orderIds }) => {
      toast({
        title: t("factory-sales.linkedContainersToProforma", {
          count: orderIds.length,
          count2: String(orderIds.length),
        }),
      });
      setLinkDialog(null);
      setLinkSelected(new Set());
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/v5/stock-allocation"] });
    },
    onError: (err: ClientErrorLike) => {
      toast({
        title: t("factory-sales.linkingFailed"),
        description: err.message ?? t("factory-sales.unknownError"),
        variant: "destructive",
      });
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
    queryFn: createCancelledContainersQueryQueryFn({ t }),
    enabled: restoreDialogOpen && Boolean(selectedCompany?.id),
    staleTime: 15000,
  });

  const restoreContainerMut = useMutation({
    mutationFn: async (orderId: number) => {
      const res = await apiRequest("POST", `/api/factory/v5/containers/${orderId}/restore`, {});
      return (await res.json()) as { restoredTo?: string };
    },
    onSuccess: (data: { restoredTo?: string }) => {
      toast({
        title: t("factory-sales.containerRestoredTo", {
          value: String(data?.restoredTo === "LOADING" ? t("factory-sales.loading2") : t("factory-sales.draft")),
        }),
      });
      void cancelledContainersQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/v5/stock-allocation"] });
    },
    onError: (err: ClientErrorLike) => {
      toast({
        title: t("factory-sales.restoreFailed"),
        description: err.message ?? t("factory-sales.unknownError"),
        variant: "destructive",
      });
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

async function linkRequest({ proformaId, orderIds }: { proformaId: number; orderIds: number[] }) {
  const results = [];
  for (const orderId of orderIds) {
    const r = await apiRequest("PATCH", `/api/factory/customer-orders/${orderId}/link-proforma`, { proformaId });
    results.push(r);
  }
  return results;
}

function createUnlinkedQueryQueryFn({ t }: { t: typeof factorySalesText }) {
  return async () => {
    const res = await fetch("/api/factory/v5/unlinked-loading-orders", { credentials: "include" });
    if (!res.ok) {
      const e = await res.json();
      throw new Error(e.message || t("factory-sales.failed"));
    }
    return res.json();
  };
}

function createCancelledContainersQueryQueryFn({ t }: { t: typeof factorySalesText }) {
  return async () => {
    const res = await fetch("/api/factory/v5/recently-cancelled-containers", { credentials: "include" });
    if (!res.ok) {
      const e = await res.json();
      throw new Error(e.message || t("factory-sales.failed"));
    }
    return res.json();
  };
}
