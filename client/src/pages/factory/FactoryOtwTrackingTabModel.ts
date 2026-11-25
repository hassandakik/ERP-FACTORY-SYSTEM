import { useHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./FactoryOtwTrackingTab.tsx: state, queries and handlers for FactoryOtwTrackingTab.
import type { ClientErrorLike } from "@/lib/clientError";
import { getErrorDetails } from "@shared/errorUtils";
import { useQuery, useMutation, useQueryClient as useTQClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { ContainerWithSupplier } from "./factoryotwtrackingtab/types";
import { STATUS_ACTIVE } from "./factoryotwtrackingtab/utils";
import {
  countActiveOtwFilters,
  filterAndSortOtwContainers,
  otwCurrencyTotals,
  otwSummaryCounts,
} from "./factoryOtwTrackingRows";
import { useOtwCsvTools } from "./factoryotwtrackingtab/hooks/useOtwCsvTools";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { AuthMe } from "@shared/apiTypes";

function useOtwFilterState() {
  const [supplierFilter, setSupplierFilter] = useHistoryViewState<string>("factory-otw:supplierFilter", "all");
  const [freightFilter, setFreightFilter] = useHistoryViewState<string>("factory-otw:freightFilter", "all");
  const [weightFilter, setWeightFilter] = useHistoryViewState<string>("factory-otw:weightFilter", "all");
  const [docsFilter, setDocsFilter] = useHistoryViewState<string>("factory-otw:docsFilter", "all");
  const [delayedFilter, setDelayedFilter] = useHistoryViewState<string>("factory-otw:delayedFilter", "all");
  const [sortOrder, setSortOrder] = useHistoryViewState<string>("factory-otw:sortOrder", "DEFAULT");
  const [search, setSearch] = useHistoryViewState("factory-otw:search", "");
  const [showFilters, setShowFilters] = useHistoryViewState("factory-otw:showFilters", false);
  const [detailedView, setDetailedView] = useHistoryViewState("factory-otw:detailedView", false);
  function clearFilters() {
    setSearch("");
    setSupplierFilter("all");
    setFreightFilter("all");
    setWeightFilter("all");
    setDocsFilter("all");
    setDelayedFilter("all");
    setSortOrder("DEFAULT");
  }
  return {
    supplierFilter,
    setSupplierFilter,
    freightFilter,
    setFreightFilter,
    weightFilter,
    setWeightFilter,
    docsFilter,
    setDocsFilter,
    delayedFilter,
    setDelayedFilter,
    sortOrder,
    setSortOrder,
    search,
    setSearch,
    showFilters,
    setShowFilters,
    detailedView,
    setDetailedView,
    clearFilters,
  };
}

/** Note, docs and ETA edits of one container, patched into the cache before the refetch. */
function useOtwContainerEdits(
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>,
  companyId: number | undefined,
  toast: ReturnType<typeof useToast>["toast"],
  tqClient: ReturnType<typeof useTQClient>
) {
  /** Immediately patch the in-memory cache entry so the UI reflects the new
   *  value without waiting for the background refetch to complete. */
  function patchCacheContainer(id: number, patch: Partial<ContainerWithSupplier>) {
    tqClient.setQueriesData<ContainerWithSupplier[]>(
      { queryKey: companyQueryKey("/api/factory/containers", companyId) },
      (old) => old?.map((c) => (c.id === id ? { ...c, ...patch } : c))
    );
  }
  async function saveNote(id: number, val: string) {
    if (!recordChanges.allowed) return;
    try {
      await factoryApiRequest("PATCH", `/api/factory/containers/${id}`, { otwNote: val || null });
      patchCacheContainer(id, { otwNote: val || null });
      tqClient.invalidateQueries({ queryKey: companyQueryKey("/api/factory/containers", companyId) });
    } catch (err) {
      toast({
        title: "Failed to save note",
        description: getErrorDetails(err).optionalMessage,
        variant: "destructive",
      });
    }
  }
  async function toggleDoc(id: number, checked: boolean) {
    if (!recordChanges.allowed) return;
    try {
      await factoryApiRequest("PATCH", `/api/factory/containers/${id}`, { otwDocsReceived: checked });
      patchCacheContainer(id, { otwDocsReceived: checked });
      tqClient.invalidateQueries({ queryKey: companyQueryKey("/api/factory/containers", companyId) });
    } catch (err) {
      toast({
        title: "Failed to update docs",
        description: getErrorDetails(err).optionalMessage,
        variant: "destructive",
      });
    }
  }
  const etaMutation = useMutation({
    mutationFn: async ({ id, arrivalDate }: { id: number; arrivalDate: string | null }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("PATCH", `/api/factory/containers/${id}`, {
        arrivalDate: arrivalDate || null,
      });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message || "Failed to update ETA");
      }
      return res.json();
    },
    onSuccess: (_data, variables) => {
      patchCacheContainer(variables.id, { arrivalDate: variables.arrivalDate });
      tqClient.invalidateQueries({ queryKey: companyQueryKey("/api/factory/containers", companyId) });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Failed to update ETA", description: err?.message, variant: "destructive" });
    },
  });
  function saveEta(id: number, val: string | null) {
    etaMutation.mutate({ id, arrivalDate: val });
  }
  return { saveNote, toggleDoc, saveEta };
}

export function useFactoryOtwTrackingTabModel() {
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const tqClient = useTQClient();
  // ETA, docs and notes edit existing containers; read-only roles see them without editors.
  const recordChanges = useExistingRecordChangeAccess();
  const { data: currentUser } = useQuery<AuthMe>({ queryKey: ["/api/auth/me"] });
  const filterState = useOtwFilterState();
  const { supplierFilter, freightFilter, weightFilter, docsFilter, delayedFilter, sortOrder, search } = filterState;
  // Use activeOnly=true so the backend pre-filters to PENDING/IN_TRANSIT/ARRIVED.
  // Canonical scoped query key retains the URL-first prefix for invalidations.
  const { data: containers, isLoading } = useQuery<ContainerWithSupplier[]>({
    queryKey: companyQueryKey("/api/factory/containers", selectedCompany?.id, "otw"),
    queryFn: async () => {
      const res = await fetch("/api/factory/containers?activeOnly=true", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch containers");
      return res.json();
    },
  });
  const otwContainers = (containers || []).filter((c) => STATUS_ACTIVE.has(c.status));
  // Supplier list for filter
  const suppliers = Array.from(
    new Map(otwContainers.map((c) => [String(c.supplierId ?? "none"), c.supplierName || "No Supplier"])).entries()
  ).sort((a, b) => a[1].localeCompare(b[1]));
  const filters = { supplierFilter, freightFilter, weightFilter, docsFilter, delayedFilter, search };
  // Apply filters + sort
  const filtered = filterAndSortOtwContainers(otwContainers, filters, sortOrder);
  const { freightByCurrency, totalByCurrencyWithUsdBalance } = otwCurrencyTotals(filtered);
  const activeFilterCount = countActiveOtwFilters(filters, sortOrder);
  const { saveNote, toggleDoc, saveEta } = useOtwContainerEdits(recordChanges, selectedCompany?.id, toast, tqClient);
  const { importing, exportCsv, handleImportFile, canImport } = useOtwCsvTools(filtered, otwContainers);

  return {
    toast,
    recordChanges,
    currentUser,
    ...filterState,
    isLoading,
    otwContainers,
    suppliers,
    filtered,
    ...otwSummaryCounts(otwContainers, filtered),
    freightByCurrency,
    totalByCurrencyWithUsdBalance,
    activeFilterCount,
    saveNote,
    toggleDoc,
    saveEta,
    importing,
    exportCsv,
    handleImportFile,
    canImport,
  };
}

export type FactoryOtwTrackingTabModel = ReturnType<typeof useFactoryOtwTrackingTabModel>;
