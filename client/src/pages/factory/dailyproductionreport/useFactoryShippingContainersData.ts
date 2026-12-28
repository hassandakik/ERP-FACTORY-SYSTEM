// Extracted from ./FactoryShippingContainersModel.ts
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { ShippingRow, TrackingRow } from "../factoryshippingcontainers/types";
import { LIST_KEY } from "../factoryshippingcontainers/utils";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useShippingColumnVisibility } from "../factoryshippingcontainers/hooks/useShippingColumnVisibility";
import type { useFactoryShippingContainersFilters } from "./useFactoryShippingContainersFilters";
import { API } from "@/lib/api/endpoints";
import { readCompleteOrderSummary, type CompleteOrderList } from "@/lib/readCompleteOrderSummary";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
import { saveErrorToast } from "@/lib/saveErrorToast";

interface AuthMe {
  id: number;
  role?: string;
  currentCompanyId?: number | null;
  companyId?: number | null;
}

type DonePage = { rows: ShippingRow[]; total: number; totalPages: number };

const doneRows = (response: DonePage) => response.rows;
const doneRowKey = (row: ShippingRow) => row.id;
const mergeDoneRows = (first: DonePage, rows: ShippingRow[]): DonePage => ({ ...first, rows });

/** One server page of completed rows: the fallback when the complete list cannot be confirmed. */
async function readShippingDonePage(donePage: number, signal: AbortSignal): Promise<DonePage> {
  const response = await fetch(LIST_KEY + "?isDone=true&page=" + donePage + "&pageSize=100", {
    credentials: "include",
    signal,
    cache: "no-store",
  });
  if (!response.ok) throw new Error(factoryProductionText("factory-production.failedToLoadCompleted"));
  const rows: ShippingRow[] = await response.json();
  const total = Number(response.headers.get("X-Total-Count")) || rows.length;
  const totalPages = Number(response.headers.get("X-Total-Pages")) || (total > 0 ? 1 : 0);
  return { rows, total, totalPages };
}

type ShippingListFilters = Pick<
  ReturnType<typeof useFactoryShippingContainersFilters>,
  | "donePage"
  | "setDonePage"
  | "doneExpanded"
  | "docsRowId"
  | "toast"
  | "setShippingInvoiceUploadingId"
  | "shippingInvoiceUploadingId"
>;

export function useFactoryShippingContainersData({
  donePage,
  setDonePage,
  doneExpanded,
  docsRowId,
  toast,
  setShippingInvoiceUploadingId,
  shippingInvoiceUploadingId,
}: ShippingListFilters) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const { data: me } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const { colVis, toggleCol, showAllCols, hiddenCount } = useShippingColumnVisibility(me?.id);
  const clientLeft: 130 | 0 = colVis.invoiceNumber ? 130 : 0;
  const containerLeft = clientLeft + (colVis.clientName ? 144 : 0);

  // ── Data ──────────────────────────────────────────────────────────────────────
  const activeQuery = useQuery<CompleteOrderList<ShippingRow>>({
    queryKey: companyQueryKey(LIST_KEY, selectedCompany?.id, "active-complete", selectedCompany?.role),
    queryFn: ({ signal }) => readCompleteOrderSummary<ShippingRow>(LIST_KEY + "?isDone=false&pageSize=500", signal),
    enabled: Boolean(selectedCompany?.id),
    placeholderData: () => undefined,
  });
  const activeRows = useMemo(() => activeQuery.data?.rows ?? [], [activeQuery.data?.rows]);
  const isLoading = activeQuery.isLoading;
  const activeError = activeQuery.isError;
  const activeComplete = activeQuery.data?.complete === true && !activeError;

  const { completeDoneRows, done, doneTotal, doneTotalPages, doneLoading, doneError, loadMoreDone } =
    useCompletedShippingRows(selectedCompany, donePage, setDonePage, doneExpanded);

  const { data: trackingData = [] } = useQuery<TrackingRow[]>({
    queryKey: companyQueryKey("/api/factory/invoice-container-tracking", selectedCompany?.id, selectedCompany?.role),
    enabled: Boolean(selectedCompany?.id),
    placeholderData: () => undefined,
  });

  // Auto-create backing rows for all active orders on mount
  const syncMutation = useRecordChangeMutation({
    mutationFn: () => apiRequest("POST", `${LIST_KEY}/sync`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [LIST_KEY] }),
  });
  const syncShippingContainers = syncMutation.mutate;
  useEffect(() => {
    if (!me?.id) return;
    const companyScope = me.currentCompanyId ?? me.companyId ?? "current";
    const storageKey = `factory-shipping-containers:last-sync:${companyScope}`;
    const now = Date.now();
    try {
      const lastSync = Number(localStorage.getItem(storageKey) || 0);
      if (now - lastSync < 5 * 60_000) return;
      localStorage.setItem(storageKey, String(now));
    } catch {
      // Storage can be unavailable in privacy mode; a single page-mount sync is still safe.
    }
    syncShippingContainers();
  }, [me?.id, me?.currentCompanyId, me?.companyId, syncShippingContainers]);

  const rows = useMemo(() => [...activeRows, ...(completeDoneRows ?? done)], [activeRows, completeDoneRows, done]);

  // Current row for docs modal (search real rows only)
  const docsRow = docsRowId ? rows.find((r) => r.id === docsRowId) : null;

  // ── Mutations ─────────────────────────────────────────────────────────────────

  const patchRowMutation = useRecordChangeMutation({
    mutationFn: ({ id, patch }: { id: number; patch: object }) => apiRequest("PATCH", `${LIST_KEY}/${id}`, patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [LIST_KEY] }),
    onError: saveErrorToast(toast, { title: t("factory-production.updateFailed") }),
  });

  const syncOrderMutation = useRecordChangeMutation({
    mutationFn: ({ id, patch }: { id: number; patch: object }) =>
      apiRequest("PATCH", `${LIST_KEY}/${id}/sync-order`, patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [LIST_KEY] }),
    onError: saveErrorToast(toast, { title: t("factory-production.updateFailed") }),
  });

  const doneMutation = useRecordChangeMutation({
    mutationFn: ({ id, markWaSent }: { id: number; markWaSent?: boolean }) =>
      apiRequest("POST", `${LIST_KEY}/${id}/done`, { markWhatsappSent: markWaSent }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [LIST_KEY] });
      toast({ title: t("factory-production.markedAsDone") });
    },
    onError: saveErrorToast(toast, { title: t("factory-production.updateFailed") }),
  });

  const restoreMutation = useRecordChangeMutation({
    mutationFn: (id: number) => apiRequest("POST", `${LIST_KEY}/${id}/restore`, {}),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [LIST_KEY] });
      toast({ title: t("factory-production.restoredToActive") });
    },
    onError: saveErrorToast(toast, { title: t("factory-production.updateFailed") }),
  });

  const deleteRowMutation = useRecordChangeMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `${LIST_KEY}/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [LIST_KEY] });
      toast({ title: t("factory-production.containerRecordDeleted") });
    },
    onError: saveErrorToast(toast, { title: t("factory-production.deleteFailed") }),
  });

  const uploadShippingInvoiceMutation = useRecordChangeMutation({
    mutationFn: createUploadShippingInvoiceRequest({ t }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [LIST_KEY] });
      toast({ title: t("factory-production.shippingInvoiceUploaded") });
      setShippingInvoiceUploadingId(null);
    },
    onError: (e: Error) => {
      saveErrorToast(toast, { title: t("factory-production.uploadFailed") })(e);
      setShippingInvoiceUploadingId(null);
    },
  });

  function handleShippingInvoiceFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || shippingInvoiceUploadingId === null) return;
    uploadShippingInvoiceMutation.mutate({ id: shippingInvoiceUploadingId, file });
    e.target.value = "";
  }
  const columnVisibility = { colVis, toggleCol, showAllCols, hiddenCount };
  return {
    me,
    ...columnVisibility,
    clientLeft,
    containerLeft,
    activeRows,
    isLoading,
    activeError,
    activeComplete,
    refetchActive: activeQuery.refetch,
    completeDoneRows,
    doneLoading,
    doneError,
    loadMoreDone,
    done,
    doneTotal,
    doneTotalPages,
    trackingData,
    docsRow,
    patchRowMutation,
    syncOrderMutation,
    doneMutation,
    restoreMutation,
    deleteRowMutation,
    handleShippingInvoiceFileChange,
  };
}

function useCompletedShippingRows(
  selectedCompany: NonNullable<ReturnType<typeof useOptionalCompany>>["selectedCompany"] | undefined,
  donePage: number,
  setDonePage: (page: number) => void,
  doneExpanded: boolean
) {
  const completedQuery = useQuery<CompleteOrderList<ShippingRow>>({
    queryKey: companyQueryKey(LIST_KEY, selectedCompany?.id, "done-complete", selectedCompany?.role),
    queryFn: ({ signal }) => readCompleteOrderSummary<ShippingRow>(LIST_KEY + "?isDone=true&pageSize=500", signal),
    enabled: doneExpanded && Boolean(selectedCompany?.id),
    placeholderData: () => undefined,
    staleTime: 60_000,
  });
  const doneComplete = completedQuery.data?.complete === true && !completedQuery.isError;
  const useFallback = doneExpanded && (completedQuery.isError || completedQuery.data?.complete === false);
  const {
    data: donePageData,
    isLoading: donePageLoading,
    isError: donePageError,
    loadMore: loadMoreDone,
  } = useLoadedPages({
    page: useFallback ? donePage : 1,
    onPageChange: setDonePage,
    scope: `${selectedCompany?.id}|${selectedCompany?.role}`,
    rowsOf: doneRows,
    rowKey: doneRowKey,
    merge: mergeDoneRows,
    pageQuery: (page) => ({
      queryKey: companyQueryKey(LIST_KEY, selectedCompany?.id, "done-page", page, selectedCompany?.role),
      queryFn: ({ signal }) => readShippingDonePage(page, signal),
      enabled: useFallback && Boolean(selectedCompany?.id),
      placeholderData: () => undefined,
    }),
  });
  const completeDoneRows = doneComplete ? completedQuery.data?.rows : undefined;
  const done = useMemo(
    () => completeDoneRows?.slice(0, donePage * 100) ?? donePageData?.rows ?? [],
    [completeDoneRows, donePage, donePageData?.rows]
  );
  const doneTotal = completeDoneRows?.length ?? donePageData?.total ?? 0;
  const doneTotalPages = completeDoneRows ? Math.ceil(completeDoneRows.length / 100) : (donePageData?.totalPages ?? 0);
  const doneLoading = doneExpanded && (completedQuery.isLoading || (useFallback && donePageLoading));
  const doneError = useFallback && donePageError;
  return { completeDoneRows, done, doneTotal, doneTotalPages, doneLoading, doneError, loadMoreDone };
}

function createUploadShippingInvoiceRequest({ t }: { t: typeof factoryProductionText }) {
  return async ({ id, file }: { id: number; file: File }) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${LIST_KEY}/${id}/shipping-invoice`, {
      method: "POST",
      body: fd,
      credentials: "include",
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: t("factory-production.uploadFailed") }));
      throw new Error(err.message || t("factory-production.uploadFailed"));
    }
    return res.json();
  };
}
