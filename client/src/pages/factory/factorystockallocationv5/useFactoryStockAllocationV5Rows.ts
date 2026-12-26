// Extracted from ./useFactoryStockAllocationV5Model.tsx
import { searchAny } from "@shared/searchNormalization";
import type { ClientErrorLike } from "@/lib/clientError";
import { useState, useMemo, useCallback, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { FACTORY_V5_ALLOCATION_BASE } from "@/lib/factoryAllocationReadModel";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { V5Data, V5Row } from "./types";
import { useFactoryStockAllocationV5DataModel } from "./useFactoryStockAllocationV5DataModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";

export function isGarbageOrWipers(row: V5Row) {
  if (row.isGarbageOrWipers) return true;
  const n = row.productName.toLowerCase();
  return n.includes("wiper") || n.includes("garbage");
}

function toggleInSet(prev: Set<string>, code: string) {
  const next = new Set(prev);
  if (next.has(code)) next.delete(code);
  else next.add(code);
  return next;
}

function categoryNames(rows: V5Row[]) {
  const cats = new Set<string>();
  rows.forEach((r) => {
    if (r.categoryName) cats.add(r.categoryName);
  });
  return Array.from(cats).sort();
}

export function useFactoryStockAllocationV5Rows() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const hs = useFactoryStockAllocationV5DataModel();

  /* ── Cancel-Container dialog state ──────────────────────────────────────── */
  const [cancelDialog, setCancelDialog] = useState<{
    orderId: number;
    containerName: string;
    status: "DRAFT" | "LOADING";
  } | null>(null);

  const cancelContainerMut = useMutation({
    // The cancel dialogs are a plain confirmation: the route takes no
    // supervisor step-up, so no credentials are collected or sent.
    mutationFn: ({ orderId }: { orderId: number }) =>
      apiRequest("POST", `/api/factory/customer-orders/${orderId}/cancel`, {}),
    onSuccess: () => {
      hs.toast({ title: t("factory-sales.containerCancelled") });
      setCancelDialog(null);
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/v5/stock-allocation"] });
    },
    onError: createCancelContainerOnError({ hs, t }),
  });

  /* ── Query ──────────────────────────────────────────────────────────────── */
  const query = useQuery<V5Data>({
    queryKey: companyQueryKey(
      FACTORY_V5_ALLOCATION_BASE,
      hs.selectedCompany?.id,
      hs.hideZero,
      hs.debouncedSearch || undefined
    ),
    enabled: Boolean(hs.selectedCompany?.id),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (hs.hideZero) params.set("hideZero", "true");
      if (hs.debouncedSearch.trim()) params.set("search", hs.debouncedSearch.trim());
      // The overview is a complete, naturally scrolling table. Bypass the legacy
      // 50-row progressive fetch interceptor and allow the server to return all rows.
      params.set("fullAction", "1");
      const res = await fetch(`/api/factory/v5/stock-allocation?${params}`, { credentials: "include" });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.message || t("factory-sales.failed"));
      }
      return res.json();
    },
    retry: 1,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });

  const allRows = useMemo(
    () => (query.data?.rows ?? []).slice().sort((a, b) => a.productName.localeCompare(b.productName)),
    [query.data?.rows]
  );
  const garbageWipersCount = allRows.filter(isGarbageOrWipers).length;
  const rows = useMemo(() => {
    const filteredRows = hs.showGarbageWipers ? allRows : allRows.filter((r) => !isGarbageOrWipers(r));
    const negativeFilteredRows = hs.showNegativeOnly ? filteredRows.filter((r) => r.freeToPromise < 0) : filteredRows;
    const categoryFilteredRows =
      hs.categoryFilter.length > 0
        ? negativeFilteredRows.filter((r) => hs.categoryFilter.includes(r.categoryName ?? ""))
        : negativeFilteredRows;

    if (!hs.searchQuery.trim()) return categoryFilteredRows;
    return categoryFilteredRows.filter((r) => searchAny(hs.searchQuery, r.productName, r.articleCode));
  }, [allRows, hs.categoryFilter, hs.searchQuery, hs.showGarbageWipers, hs.showNegativeOnly]);

  // Unique sorted category names from all loaded rows (unfiltered) for the dropdown
  const allCategories = useMemo(() => categoryNames(allRows), [allRows]);
  const totals = query.data?.totals;

  // Auto-expand rows that contain the focused proforma, then scroll to the
  // first match once. Previously `rows` was rebuilt on every render, so this
  // effect repeatedly called scrollIntoView and pulled the user back down while
  // they were trying to scroll upward.
  const { focusProformaId, autoScrolledProformaIdRef, firstMatchRef, setExpandedRows } = hs;
  useEffect(() => {
    if (!focusProformaId) {
      autoScrolledProformaIdRef.current = null;
      firstMatchRef.current = null;
      return;
    }
    if (rows.length === 0 || autoScrolledProformaIdRef.current === focusProformaId) return;

    const toExpand = rows
      .filter((r) => r.proformaDetails.some((p) => p.proformaId === focusProformaId))
      .map((r) => r.articleCode);
    if (toExpand.length === 0) return;

    // Clear any stale target from a previously focused proforma, then mark this
    // focus as handled before the state update can trigger another render.
    firstMatchRef.current = null;
    autoScrolledProformaIdRef.current = focusProformaId;
    setExpandedRows((prev) => {
      const next = new Set(prev);
      toExpand.forEach((c) => next.add(c));
      return next;
    });

    const scrollTimer = window.setTimeout(() => {
      firstMatchRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => window.clearTimeout(scrollTimer);
  }, [focusProformaId, rows, autoScrolledProformaIdRef, firstMatchRef, setExpandedRows]);

  // Preserve older "Edit in Allocation" bookmarked links without opening a popup.
  const { openEditOnLoad, navigate } = hs;
  useEffect(() => {
    if (openEditOnLoad && focusProformaId !== null && Number.isSafeInteger(focusProformaId) && focusProformaId > 0) {
      navigate(`/factory/stock-allocation-v5/proformas/${focusProformaId}/edit`, { replace: true });
    }
  }, [openEditOnLoad, focusProformaId, navigate]);

  const { setRefreshFlash } = hs;
  const handleRefresh = useCallback(() => {
    void query.refetch().then(() => {
      setRefreshFlash(true);
      setTimeout(() => setRefreshFlash(false), 1500);
    });
  }, [query, setRefreshFlash]);

  // Stable, so memoized article rows do not re-render when another row expands.
  const toggleRow = useCallback(
    (code: string) => setExpandedRows((prev) => toggleInSet(prev, code)),
    [setExpandedRows]
  );
  return {
    hs,
    cancelDialog,
    setCancelDialog,
    cancelContainerMut,
    query,
    garbageWipersCount,
    rows,
    allCategories,
    totals,
    handleRefresh,
    toggleRow,
  };
}

function createCancelContainerOnError({
  hs,
  t,
}: {
  hs: ReturnType<typeof useFactoryStockAllocationV5DataModel>;
  t: typeof factorySalesText;
}) {
  return (err: ClientErrorLike) => {
    hs.toast({
      title: t("factory-sales.cancelFailed"),
      description: err.message ?? t("factory-sales.unknownError"),
      variant: "destructive",
    });
  };
}
