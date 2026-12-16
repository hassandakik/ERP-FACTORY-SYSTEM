import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./FactoryPendingLoadings.tsx to keep that module under the source-size cap.
import { visibleTabInterval } from "@/lib/queryPolicies";
import type { ClientErrorLike } from "@/lib/clientError";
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
import { companyQueryKey } from "@/lib/companyQueryScope";
import { readCompleteOrderSummary, type CompleteOrderList } from "@/lib/readCompleteOrderSummary";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { pendingLoadingColumns } from "./pendingLoadingColumns";

/** The loading orders' complete summary directory; the URL is also its cache-key prefix. */
const LOADING_SUMMARY_URL = `${API.factory.customerOrders.path}?status=LOADING&profile=summary&pageSize=250`;
const loadingSummaryQuery = (companyId: number | undefined, role: string | null) => ({
  queryKey: companyQueryKey(LOADING_SUMMARY_URL, companyId, "complete-directory", role),
  queryFn: ({ signal }: { signal: AbortSignal }) => readCompleteOrderSummary<PendingLoad>(LOADING_SUMMARY_URL, signal),
  enabled: Boolean(companyId),
  placeholderData: () => undefined,
  refetchInterval: visibleTabInterval(60_000),
});

const NO_LOADS: PendingLoad[] = [];
/** The column filters' storage key and accessible label. */
const COLUMN_FILTER_STORE = ["pending-loadings", "Pending loading column filters"] as const;

const customerLabel = (load: PendingLoad) => load.customerName || "Customer #" + load.customerId;

function summarizeLoads(loads: PendingLoad[]) {
  return {
    totalBales: loads.reduce((sum, load) => sum + (load.totalQtyBales || 0), 0),
    totalKg: loads.reduce((sum, load) => sum + (Number.parseFloat(load.totalWeightKg || "0") || 0), 0),
    customerCount: new Set(loads.map((load) => load.customerId)).size,
    customerNames: new Map(loads.map((load) => [load.customerId, customerLabel(load)])),
  };
}

function loadMatchesSearch(load: PendingLoad, search: string) {
  if (!search) return true;
  const values = [
    load.customerName,
    String(load.id),
    load.proformaName,
    String(load.proformaIdUsed || ""),
    load.containerNotes,
  ];
  return values.some((value) =>
    String(value || "")
      .toLocaleLowerCase()
      .includes(search)
  );
}

const startedAt = (load: PendingLoad) => Date.parse(load.loadingStartedAt || "") || 0;

function compareLoads(sortOrder: string) {
  return (a: PendingLoad, b: PendingLoad) => {
    if (sortOrder === "bales") return (b.totalQtyBales || 0) - (a.totalQtyBales || 0);
    const difference = startedAt(a) - startedAt(b);
    return sortOrder === "newest" ? -difference : difference;
  };
}

function filterAndSortLoads(loads: PendingLoad[], customerFilter: string, searchTerm: string, sortOrder: string) {
  const search = searchTerm.trim().toLocaleLowerCase();
  return loads
    .filter((load) => customerFilter === "all" || String(load.customerId) === customerFilter)
    .filter((load) => loadMatchesSearch(load, search))
    .sort(compareLoads(sortOrder));
}

function groupLoadsByCustomer(visibleLoads: PendingLoad[]) {
  const groups = new Map<number, { customerId: number; customerName: string; loads: PendingLoad[] }>();
  for (const load of visibleLoads) {
    let group = groups.get(load.customerId);
    if (!group) {
      group = { customerId: load.customerId, customerName: customerLabel(load), loads: [] };
      groups.set(load.customerId, group);
    }
    group.loads.push(load);
  }
  return groups;
}

const useView = scopedHistoryViewState("factory-pending-loadings");

export function useFactoryPendingLoadingsData() {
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
      if (!res.ok) throw new Error("Failed to fetch proformas");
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
    onError: (err: ClientErrorLike) => {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/factory/customer-orders/${id}/restore-loading`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      void queryClient.invalidateQueries({ predicate: keyStartsWith("/api/factory/v5/stock-allocation") });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Restore failed", description: err.message, variant: "destructive" });
    },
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
      toast({ title: "Proforma updated", description: "The loading's proforma has been saved successfully." });
      closeLinkDialog();
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Link failed", description: err.message, variant: "destructive" });
    },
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
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "—";
    const date = formatDisplayDate(dateStr.split("T")[0]);
    const time = new Date(dateStr).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return `${date} ${time}`;
  };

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
    ...COLUMN_FILTER_STORE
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
  return useMutation({
    mutationFn: async ({ id, note }: { id: number; note: string }) => {
      const res = await apiRequest("PATCH", `/api/factory/customer-orders/${id}/loading-note`, { note });
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      setEditingNoteId(null);
      toast({ title: "Note saved" });
    },
    onError: (error: Error) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Failed to save note", description: error.message, variant: "destructive" });
    },
  });
}
