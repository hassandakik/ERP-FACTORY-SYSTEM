import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { apiRequest, keyStartsWith } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { UNDO_TIMEOUT_MS, type PendingLoad, type Proforma, type UndoItem } from "./FactoryPendingLoadingsTypes";
import { API } from "@/lib/api/endpoints";
import { useCompany } from "@/contexts/CompanyContext";
import { type CompleteOrderList } from "@/lib/readCompleteOrderSummary";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { pendingLoadingColumns } from "./pendingLoadingColumns";
import {
  loadingSummaryQuery,
  NO_LOADS,
  COLUMN_FILTER_STORE,
  summarizeLoads,
  filterAndSortLoads,
  groupLoadsByCustomer,
} from "./loadMatchesSearch";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { saveErrorToast } from "@/lib/saveErrorToast";

const useView = scopedHistoryViewState("factory-pending-loadings");

export function useFactoryPendingLoadingsData() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { formatDisplayDate } = useDateFormat();
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const recordChanges = useExistingRecordChangeAccess();
  const canStartLoading = recordChanges.canCreate("POST", "/api/factory/customer-orders-loading");
  const [deleteTarget, setDeleteTarget] = useState<PendingLoad | null>(null);
  const [linkTarget, setLinkTarget] = useState<PendingLoad | null>(null);
  const [collapsedCustomers, setCollapsedCustomers] = useView("collapsedCustomers", new Set<number>());
  const [searchTerm, setSearchTerm] = useView("searchTerm", "");
  const [customerFilter, setCustomerFilter] = useView("customerFilter", "all");
  const [sortOrder, setSortOrder] = useView<"newest" | "oldest" | "bales">("sortOrder", "newest");

  const toggleCustomer = (customerId: number) => {
    setCollapsedCustomers((prev) => {
      const next = new Set(prev);
      if (next.has(customerId)) next.delete(customerId);
      else next.add(customerId);
      return next;
    });
  };
  const [selectedProformaId, setSelectedProformaId] = useState<number | null>(null);
  const [undoItems, setUndoItems] = useState<UndoItem[]>([]);
  const [, forceRender] = useState(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Note editing state
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [editingNoteText, setEditingNoteText] = useState<string>("");

  const saveNoteMutation = useSaveNoteMutation(queryClient, setEditingNoteId, toast);

  // Tick every 100ms to update progress bars
  useEffect(() => {
    tickRef.current = setInterval(() => {
      setUndoItems((prev) => {
        if (prev.length === 0) return prev;
        forceRender((n) => n + 1);
        return prev;
      });
    }, 100);
    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, []);
  const {
    data: loadList,
    isLoading,
    isError: loadsError,
    refetch: refetchLoads,
  } = useQuery<CompleteOrderList<PendingLoad>>(loadingSummaryQuery(selectedCompany?.id, selectedCompany?.role ?? null));
  const loads = loadList?.rows ?? NO_LOADS;
  const listComplete = loadList?.complete === true;

  const { data: proformas = [], isLoading: proformasLoading } = useQuery<Proforma[]>({
    queryKey: ["/api/factory/customer-proformas", linkTarget?.customerId],
    queryFn: async () => {
      if (!linkTarget) return [];
      const res = await fetch(`/api/factory/customer-proformas?customerId=${linkTarget.customerId}&profile=summary`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(t("factory-loading.failedToFetchProformas"));
      return res.json();
    },
    enabled: !!linkTarget,
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/factory/customer-orders/${id}/cancel`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      void queryClient.invalidateQueries({ predicate: keyStartsWith("/api/factory/v5/stock-allocation") });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.deleteFailed") }),
  });

  const restoreMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/factory/customer-orders/${id}/restore-loading`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      void queryClient.invalidateQueries({ predicate: keyStartsWith("/api/factory/v5/stock-allocation") });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.restoreFailed") }),
  });

  const handleDelete = (load: PendingLoad) => {
    setDeleteTarget(load);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const load = deleteTarget;
    setDeleteTarget(null);
    cancelMutation.mutate(load.id);

    const timerId = setTimeout(() => {
      setUndoItems((prev) => prev.filter((u) => u.load.id !== load.id));
    }, UNDO_TIMEOUT_MS);

    setUndoItems((prev) => [
      ...prev.filter((u) => u.load.id !== load.id),
      { load, cancelledAt: Date.now(), timerId, elapsed: 0 },
    ]);
  };

  const handleUndo = (item: UndoItem) => {
    clearTimeout(item.timerId);
    setUndoItems((prev) => prev.filter((u) => u.load.id !== item.load.id));
    restoreMutation.mutate(item.load.id);
  };

  const dismissUndo = (item: UndoItem) => {
    clearTimeout(item.timerId);
    setUndoItems((prev) => prev.filter((u) => u.load.id !== item.load.id));
  };

  const linkProformaMutation = useMutation({
    mutationFn: async ({ orderId, proformaId }: { orderId: number; proformaId: number | null }) => {
      return await apiRequest("PATCH", `/api/factory/customer-orders/${orderId}/link-proforma`, { proformaId });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      void queryClient.invalidateQueries({ predicate: keyStartsWith("/api/factory/v5/stock-allocation") });
      toast({ title: t("factory-loading.proformaUpdated"), description: t("factory-loading.theLoadingSProforma") });
      closeLinkDialog();
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.linkFailed") }),
  });

  const closeLinkDialog = () => {
    setLinkTarget(null);
    setSelectedProformaId(null);
  };

  const handleOpenLink = (load: PendingLoad) => {
    setLinkTarget(load);
    setSelectedProformaId(load.proformaIdUsed);
  };

  const handleConfirmLink = () => {
    if (!linkTarget) return;
    linkProformaMutation.mutate({ orderId: linkTarget.id, proformaId: selectedProformaId });
  };

  const handleExport = async (load: PendingLoad) => {
    try {
      await downloadFromUrl(`/api/factory/customer-orders/${load.id}/pending-export`, {
        fileName: exportFileName(`pending loading ${load.id}`, "xlsx"),
      });
    } catch (error) {
      toast({
        title: t("factory-loading.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-loading.pleaseTryAgain"),
        variant: "destructive",
      });
    }
  };

  const formatDate = createFormatDate({ formatDisplayDate });

  // All dashboard totals come from the existing loading summary response; no financial
  // calculations, stock operations, or server requests are changed by these controls.
  const { totalBales, totalKg, customerCount, customerNames } = useMemo(() => summarizeLoads(loads), [loads]);
  // The list follows the search box at a lower priority, so fast typing never waits on the cards.
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const baseLoads = useMemo(
    () => filterAndSortLoads(loads, customerFilter, deferredSearchTerm, sortOrder),
    [loads, customerFilter, deferredSearchTerm, sortOrder]
  );
  const ready = listComplete && !isLoading && !loadsError;
  const columnRules = useToolbarColumnRules(
    ready ? baseLoads : [],
    pendingLoadingColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, customerFilter, deferredSearchTerm, sortOrder, ready]),
    COLUMN_FILTER_STORE[0],
    factoryLoadingText(COLUMN_FILTER_STORE[1])
  );
  const visibleLoads = ready ? columnRules.filteredRows : baseLoads;
  const groups = useMemo(() => groupLoadsByCustomer(visibleLoads), [visibleLoads]);
  const exportGroups = useMemo(() => groupLoadsByCustomer(baseLoads), [baseLoads]);
  const loadStatus = { refetchLoads, loadsError, listComplete, isLoading };
  return {
    ...loadStatus,
    columnRules,
    exportGroups,
    canStartLoading,
    cancelMutation,
    closeLinkDialog,
    collapsedCustomers,
    customerCount,
    customerFilter,
    customerNames,
    deleteTarget,
    dismissUndo,
    editingNoteId,
    editingNoteText,
    formatDate,
    formatDisplayDate,
    groups,
    handleConfirmDelete,
    handleConfirmLink,
    handleDelete,
    handleExport,
    handleOpenLink,
    handleUndo,
    linkProformaMutation,
    linkTarget,
    loads,
    navigate,
    proformas,
    proformasLoading,
    queryClient,
    recordChanges,
    restoreMutation,
    saveNoteMutation,
    searchTerm,
    selectedProformaId,
    setCustomerFilter,
    setDeleteTarget,
    setEditingNoteId,
    setEditingNoteText,
    setSearchTerm,
    setSelectedProformaId,
    setSortOrder,
    sortOrder,
    toggleCustomer,
    totalBales,
    totalKg,
    undoItems,
    visibleLoads,
  };
}

function useSaveNoteMutation(
  queryClient: import("@tanstack/query-core").QueryClient,
  setEditingNoteId: React.Dispatch<React.SetStateAction<number | null>>,
  toast: ReturnType<typeof useToast>["toast"]
) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return useMutation({
    mutationFn: async ({ id, note }: { id: number; note: string }) => {
      const res = await apiRequest("PATCH", `/api/factory/customer-orders/${id}/loading-note`, { note });
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      setEditingNoteId(null);
      toast({ title: t("factory-loading.noteSaved") });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.failedToSaveNote") }),
  });
}

function createFormatDate({
  formatDisplayDate,
}: {
  formatDisplayDate: ReturnType<typeof useDateFormat>["formatDisplayDate"];
}) {
  return (dateStr: string | null) => {
    if (!dateStr) return "—";
    const date = formatDisplayDate(dateStr.split("T")[0]);
    const time = new Date(dateStr).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return `${date} ${time}`;
  };
}
