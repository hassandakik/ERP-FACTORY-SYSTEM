// Extracted from ./FactoryShippingContainers.tsx: state, queries and handlers for FactoryShippingContainers.
import { useEffect, useMemo } from "react";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { shippingColumns } from "../factoryshippingcontainers/shippingColumnRules";
import type { DisplayRow, TrackingRow } from "../factoryshippingcontainers/types";
import { STATUS_ORDER, localIsoDate } from "../factoryshippingcontainers/utils";
import { isShippingEtaOverdue } from "../factoryshippingcontainers/components/ShippingDashboardOverview";
import { type ShippingQuickSelection } from "../factoryshippingcontainers/components/ShippingStatusChips";
import { useFactoryShippingContainersFilters } from "./useFactoryShippingContainersFilters";
import { useFactoryShippingContainersData } from "./useFactoryShippingContainersData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

const SHIPPING_PAGE_SIZE = 50;

export function useFactoryShippingContainersModel() {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const filters = useFactoryShippingContainersFilters();
  const { setPage } = filters;
  const data = useFactoryShippingContainersData({
    donePage: filters.donePage,
    setDonePage: filters.setDonePage,
    doneExpanded: filters.doneExpanded,
    docsRowId: filters.docsRowId,
    toast: filters.toast,
    setShippingInvoiceUploadingId: filters.setShippingInvoiceUploadingId,
    shippingInvoiceUploadingId: filters.shippingInvoiceUploadingId,
  });

  // ── Tracking map: containerNumber → {eta, grandTotal} ────────────────────────
  const trackingMap = useTrackingMap({ data });

  // ── All display rows sorted by status ────────────────────────────────────────
  const allDisplayRows = useAllDisplayRows(data.activeRows, trackingMap);

  // ── Shipping filters and local pagination (backing rows are unchanged). ──
  const today = localIsoDate();

  const destinations = useMemo(
    () => [...new Set(allDisplayRows.map((r) => r.destination?.trim()).filter((v): v is string => Boolean(v)))].sort(),
    [allDisplayRows]
  );
  const shippingCompanies = useMemo(
    () =>
      [...new Set(allDisplayRows.map((r) => r.shippingCompany?.trim()).filter((v): v is string => Boolean(v)))].sort(),
    [allDisplayRows]
  );

  // Date controls compare ISO calendar dates rather than timestamps. Blank = no restriction.
  const scopedRows = useMemo(
    () =>
      allDisplayRows.filter((r) => {
        const q = filters.search.toLowerCase().trim();
        if (
          q &&
          ![r.invoiceNumber, r.clientName, r.containerNumber, r.destination, r.shippingCompany, r.anything].some(
            (value) => (value || "").toLowerCase().includes(q)
          )
        )
          return false;
        if (filters.destinationFilter !== "all" && r.destination?.trim() !== filters.destinationFilter) return false;
        if (filters.shippingCompanyFilter !== "all" && r.shippingCompany?.trim() !== filters.shippingCompanyFilter)
          return false;
        const orderDay = (r.orderDate || "").slice(0, 10);
        if (filters.dateFrom && (!orderDay || orderDay < filters.dateFrom)) return false;
        if (filters.dateTo && (!orderDay || orderDay > filters.dateTo)) return false;
        return true;
      }),
    [
      allDisplayRows,
      filters.search,
      filters.destinationFilter,
      filters.shippingCompanyFilter,
      filters.dateFrom,
      filters.dateTo,
    ]
  );

  const filtered = useMemo(
    () =>
      scopedRows.filter((r) => {
        if (filters.filterDocs === "has" && r.documentCount === 0) return false;
        if (filters.filterDocs === "missing" && r.documentCount > 0) return false;
        if (filters.filterStatus !== "all") {
          const effective = r.status === "PENDING_VERIFICATION" ? "VERIFIED" : r.status;
          if (effective !== filters.filterStatus) return false;
        }
        if (filters.quickMode === "overdue" && !isShippingEtaOverdue(r, today)) return false;
        if (filters.quickMode === "arrived" && !r.containerArrivedDate) return false;
        return true;
      }),
    [scopedRows, filters.filterDocs, filters.filterStatus, filters.quickMode, today]
  );

  // Reset the paginator when the selected record set changes.
  useEffect(
    () => setPage(1),
    [
      filters.search,
      filters.destinationFilter,
      filters.shippingCompanyFilter,
      filters.dateFrom,
      filters.dateTo,
      filters.filterStatus,
      filters.filterDocs,
      filters.quickMode,
      setPage,
    ]
  );
  const columns = shippingColumns((field) => data.colVis[field]);
  const columnRules = useToolbarColumnRules(
    data.activeComplete && !data.isLoading ? filtered : [],
    columns,
    JSON.stringify([
      selectedCompany?.id,
      selectedCompany?.role,
      filters.search,
      filters.filterDocs,
      filters.filterStatus,
      filters.destinationFilter,
      filters.shippingCompanyFilter,
      filters.dateFrom,
      filters.dateTo,
      filters.quickMode,
      columns.fields,
      data.activeComplete,
    ]),
    "shipping-active",
    mt("factory-production.shippingColumnFilters"),
    () => setPage(1)
  );
  const tableRows = data.activeComplete ? columnRules.filteredRows : filtered;
  const tableRowCount = tableRows.length;
  const pageCount = Math.max(1, Math.ceil(tableRowCount / SHIPPING_PAGE_SIZE));
  const currentPage = Math.min(filters.page, pageCount);
  const visibleRows = tableRows.slice(0, currentPage * SHIPPING_PAGE_SIZE);
  const hasActiveFilters =
    filters.filterDocs !== "all" || filters.filterStatus !== "all" || filters.quickMode !== "all";

  function applyQuickSelection(value: ShippingQuickSelection) {
    if (value === "all") {
      filters.setFilterStatus("all");
      filters.setFilterDocs("all");
      filters.setQuickMode("all");
    } else if (value === "LOADING" || value === "VERIFIED" || value === "FINALIZED") {
      filters.setFilterStatus(value);
      filters.setFilterDocs("all");
      filters.setQuickMode("all");
    } else if (value === "missing" || value === "has") {
      filters.setFilterStatus("all");
      filters.setFilterDocs(value);
      filters.setQuickMode("all");
    } else {
      filters.setFilterStatus("all");
      filters.setFilterDocs("all");
      filters.setQuickMode(value);
    }
  }

  const shipmentFilters = {
    search: filters.search,
    setSearch: filters.setSearch,
    filterDocs: filters.filterDocs,
    setFilterDocs: filters.setFilterDocs,
    filterStatus: filters.filterStatus,
    setFilterStatus: filters.setFilterStatus,
    destinationFilter: filters.destinationFilter,
    setDestinationFilter: filters.setDestinationFilter,
    shippingCompanyFilter: filters.shippingCompanyFilter,
    setShippingCompanyFilter: filters.setShippingCompanyFilter,
    dateFrom: filters.dateFrom,
    setDateFrom: filters.setDateFrom,
    dateTo: filters.dateTo,
    setDateTo: filters.setDateTo,
  };
  return {
    navigate: filters.navigate,
    ...shipmentFilters,
    quickMode: filters.quickMode,
    setQuickMode: filters.setQuickMode,
    setPage,
    pageSize: SHIPPING_PAGE_SIZE,
    showFilters: filters.showFilters,
    setShowFilters: filters.setShowFilters,
    docsRowId: filters.docsRowId,
    setDocsRowId: filters.setDocsRowId,
    waRowId: filters.waRowId,
    setWaRowId: filters.setWaRowId,
    shippingInvoiceInputRef: filters.shippingInvoiceInputRef,
    doneExpanded: filters.doneExpanded,
    setDoneExpanded: filters.setDoneExpanded,
    donePage: filters.donePage,
    setDonePage: filters.setDonePage,
    pendingDoneId: filters.pendingDoneId,
    setPendingDoneId: filters.setPendingDoneId,
    pendingDeleteId: filters.pendingDeleteId,
    setPendingDeleteId: filters.setPendingDeleteId,
    me: data.me,
    colVis: data.colVis,
    toggleCol: data.toggleCol,
    showAllCols: data.showAllCols,
    hiddenCount: data.hiddenCount,
    clientLeft: data.clientLeft,
    containerLeft: data.containerLeft,
    isLoading: data.isLoading,
    activeError: data.activeError,
    activeComplete: data.activeComplete,
    refetchActive: data.refetchActive,
    completeDoneRows: data.completeDoneRows,
    doneLoading: data.doneLoading,
    doneError: data.doneError,
    loadMoreDone: data.loadMoreDone,
    columnRules,
    tableRowCount,
    done: data.done,
    doneTotal: data.doneTotal,
    doneTotalPages: data.doneTotalPages,
    docsRow: data.docsRow,
    patchRowMutation: data.patchRowMutation,
    syncOrderMutation: data.syncOrderMutation,
    doneMutation: data.doneMutation,
    restoreMutation: data.restoreMutation,
    deleteRowMutation: data.deleteRowMutation,
    handleShippingInvoiceFileChange: data.handleShippingInvoiceFileChange,
    allDisplayRows,
    today,
    destinations,
    shippingCompanies,
    scopedRows,
    filtered,
    pageCount,
    currentPage,
    visibleRows,
    hasActiveFilters,
    applyQuickSelection,
  };
}

export type FactoryShippingContainersModel = ReturnType<typeof useFactoryShippingContainersModel>;

function useAllDisplayRows(
  activeRows: import("../factoryshippingcontainers/types").ShippingRow[],
  trackingMap: Map<string, TrackingRow>
) {
  return useMemo((): DisplayRow[] => {
    const display: DisplayRow[] = activeRows.map((r) => {
      const ckey = (r.containerNumber || "").trim().toUpperCase();
      const tracked = ckey ? trackingMap.get(ckey) : undefined;
      return { ...r, _isGhost: false, _trackedEta: tracked?.eta ?? null };
    });
    display.sort((a, b) => {
      const sa = STATUS_ORDER[a.status] ?? 9;
      const sb = STATUS_ORDER[b.status] ?? 9;
      if (sa !== sb) return sa - sb;
      return (b.orderDate || "").localeCompare(a.orderDate || "");
    });
    return display;
  }, [activeRows, trackingMap]);
}

function useTrackingMap({ data }: { data: ReturnType<typeof useFactoryShippingContainersData> }) {
  return useMemo(() => {
    const m = new Map<string, TrackingRow>();
    for (const t of data.trackingData) {
      if (t.containerNumber) m.set(t.containerNumber.trim().toUpperCase(), t);
    }
    return m;
  }, [data.trackingData]);
}
