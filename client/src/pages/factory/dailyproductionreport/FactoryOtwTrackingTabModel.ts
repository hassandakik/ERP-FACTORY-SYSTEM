import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./FactoryOtwTrackingTab.tsx: state, queries and handlers for FactoryOtwTrackingTab.
import type { ClientErrorLike } from "@/lib/clientError";
import { getErrorDetails } from "@shared/errorUtils";
import { useQuery, useMutation, useQueryClient as useTQClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { ContainerWithSupplier } from "../factoryotwtrackingtab/types";
import { STATUS_ACTIVE } from "../factoryotwtrackingtab/utils";
import {
  countActiveOtwFilters,
  filterAndSortOtwContainers,
  otwCurrencyTotals,
  otwSummaryCounts,
} from "./factoryOtwTrackingRows";
import { useOtwCsvTools } from "../factoryotwtrackingtab/hooks/useOtwCsvTools";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { AuthMe } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

const useView = scopedHistoryViewState("factory-otw");

function useOtwFilterState() {
  const [supplierFilter, setSupplierFilter] = useView<string>("supplierFilter", "all");
  const [freightFilter, setFreightFilter] = useView<string>("freightFilter", "all");
  const [weightFilter, setWeightFilter] = useView<string>("weightFilter", "all");
  const [docsFilter, setDocsFilter] = useView<string>("docsFilter", "all");
  const [delayedFilter, setDelayedFilter] = useView<string>("delayedFilter", "all");
  const [sortOrder, setSortOrder] = useView<string>("sortOrder", "DEFAULT");
  const [search, setSearch] = useView("search", "");
  const [showFilters, setShowFilters] = useView("showFilters", false);
  const [detailedView, setDetailedView] = useView("detailedView", false);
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
  const { t } = useModuleTranslation(factoryProductionCatalog);
  /** Immediately patch the in-memory cache entry so the UI reflects the new
   *  value without waiting for the background refetch to complete. */
  function patchCacheContainer(id: number, patch: Partial<ContainerWithSupplier>) {
    tqClient.setQueriesData<ContainerWithSupplier[]>(
      { queryKey: companyQueryKey(API.factory.containers.path, companyId) },
      (old) => old?.map((c) => (c.id === id ? { ...c, ...patch } : c))
    );
  }
  async function saveNote(id: number, val: string) {
    if (!recordChanges.allowed) return;
    try {
      await factoryApiRequest("PATCH", `/api/factory/containers/${id}`, { otwNote: val || null });
      patchCacheContainer(id, { otwNote: val || null });
      void tqClient.invalidateQueries({ queryKey: companyQueryKey(API.factory.containers.path, companyId) });
    } catch (err) {
      toast({
        title: t("factory-production.failedToSaveNote"),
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
      void tqClient.invalidateQueries({ queryKey: companyQueryKey(API.factory.containers.path, companyId) });
    } catch (err) {
      toast({
        title: t("factory-production.failedToUpdateDocs"),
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
      return res.json();
    },
    onSuccess: (_data, variables) => {
      patchCacheContainer(variables.id, { arrivalDate: variables.arrivalDate });
      void tqClient.invalidateQueries({ queryKey: companyQueryKey(API.factory.containers.path, companyId) });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: t("factory-production.failedToUpdateEta"), description: err?.message, variant: "destructive" });
    },
  });
  function saveEta(id: number, val: string | null) {
    etaMutation.mutate({ id, arrivalDate: val });
  }
  return { saveNote, toggleDoc, saveEta };
}

export function useFactoryOtwTrackingTabModel() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const tqClient = useTQClient();
  // ETA, docs and notes edit existing containers; read-only roles see them without editors.
  const recordChanges = useExistingRecordChangeAccess();
  const { data: currentUser } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const filterState = useOtwFilterState();
  const { supplierFilter, freightFilter, weightFilter, docsFilter, delayedFilter, sortOrder, search } = filterState;
  // Use activeOnly=true so the backend pre-filters to PENDING/IN_TRANSIT/ARRIVED.
  // Canonical scoped query key retains the URL-first prefix for invalidations.
  const { data: containers, isLoading } = useQuery<ContainerWithSupplier[]>({
    queryKey: companyQueryKey(API.factory.containers.path, selectedCompany?.id, "otw"),
    queryFn: async () => {
      const res = await fetch("/api/factory/containers?activeOnly=true", { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-production.failedToFetchContainers"));
      return res.json();
    },
  });
  const otwContainers = (containers || []).filter((c) => STATUS_ACTIVE.has(c.status));
  // Supplier list for filter
  const suppliers = Array.from(
    new Map(
      otwContainers.map((c) => [
        String(c.supplierId ?? "none"),
        c.supplierName || factoryProductionText("factory-production.noSupplier"),
      ])
    ).entries()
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
