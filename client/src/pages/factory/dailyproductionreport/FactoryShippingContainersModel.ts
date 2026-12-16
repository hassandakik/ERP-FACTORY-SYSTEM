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

export function useFactoryShippingContainersModel() {
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const factoryShippingContainersFilters = useFactoryShippingContainersFilters();
  const {
    toast,
    navigate,
    search,
    setSearch,
    filterDocs,
    setFilterDocs,
    filterStatus,
    setFilterStatus,
    destinationFilter,
    setDestinationFilter,
    shippingCompanyFilter,
    setShippingCompanyFilter,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    quickMode,
    setQuickMode,
    page,
    setPage,
    pageSize,
    setPageSize,
    showFilters,
    setShowFilters,
    docsRowId,
    setDocsRowId,
    waRowId,
    setWaRowId,
    shippingInvoiceInputRef,
    shippingInvoiceUploadingId,
    setShippingInvoiceUploadingId,
    doneExpanded,
    setDoneExpanded,
    donePage,
    setDonePage,
    pendingDoneId,
    setPendingDoneId,
    pendingDeleteId,
    setPendingDeleteId,
  } = factoryShippingContainersFilters;

  const factoryShippingContainersData = useFactoryShippingContainersData({
    donePage,
    doneExpanded,
    docsRowId,
    toast,
    setShippingInvoiceUploadingId,
    shippingInvoiceUploadingId,
  });
  const {
    me,
    colVis,
    toggleCol,
    showAllCols,
    hiddenCount,
    clientLeft,
    containerLeft,
    activeRows,
    isLoading,
    activeError,
    activeComplete,
    refetchActive,
    completeDoneRows,
    doneLoading,
    doneError,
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
  } = factoryShippingContainersData;

  // ── Tracking map: containerNumber → {eta, grandTotal} ────────────────────────
  const trackingMap = useMemo(() => {
    const m = new Map<string, TrackingRow>();
    for (const t of trackingData) {
      if (t.containerNumber) m.set(t.containerNumber.trim().toUpperCase(), t);
    }
    return m;
  }, [trackingData]);

  // ── All display rows sorted by status ────────────────────────────────────────
  const allDisplayRows = useAllDisplayRows(activeRows, trackingMap);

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
        const q = search.toLowerCase().trim();
        if (
          q &&
          ![r.invoiceNumber, r.clientName, r.containerNumber, r.destination, r.shippingCompany, r.anything].some(
            (value) => (value || "").toLowerCase().includes(q)
          )
        )
          return false;
        if (destinationFilter !== "all" && r.destination?.trim() !== destinationFilter) return false;
        if (shippingCompanyFilter !== "all" && r.shippingCompany?.trim() !== shippingCompanyFilter) return false;
        const orderDay = (r.orderDate || "").slice(0, 10);
        if (dateFrom && (!orderDay || orderDay < dateFrom)) return false;
        if (dateTo && (!orderDay || orderDay > dateTo)) return false;
        return true;
      }),
    [allDisplayRows, search, destinationFilter, shippingCompanyFilter, dateFrom, dateTo]
  );

  const filtered = useMemo(
    () =>
      scopedRows.filter((r) => {
        if (filterDocs === "has" && r.documentCount === 0) return false;
        if (filterDocs === "missing" && r.documentCount > 0) return false;
        if (filterStatus !== "all") {
          const effective = r.status === "PENDING_VERIFICATION" ? "VERIFIED" : r.status;
          if (effective !== filterStatus) return false;
        }
        if (quickMode === "overdue" && !isShippingEtaOverdue(r, today)) return false;
        if (quickMode === "arrived" && !r.containerArrivedDate) return false;
        return true;
      }),
    [scopedRows, filterDocs, filterStatus, quickMode, today]
  );

  // Reset the paginator when the selected record set changes.
  useEffect(
    () => setPage(1),
    [
      search,
      destinationFilter,
      shippingCompanyFilter,
      dateFrom,
      dateTo,
      filterStatus,
      filterDocs,
      quickMode,
      pageSize,
      setPage,
    ]
  );
  const columns = shippingColumns((field) => colVis[field]);
  const columnRules = useToolbarColumnRules(
    activeComplete && !isLoading ? filtered : [],
    columns,
    JSON.stringify([
      selectedCompany?.id,
      selectedCompany?.role,
      search,
      filterDocs,
      filterStatus,
      destinationFilter,
      shippingCompanyFilter,
      dateFrom,
      dateTo,
      quickMode,
      columns.fields,
      activeComplete,
    ]),
    "shipping-active",
    "Shipping column filters",
    () => setPage(1)
  );
  const tableRows = activeComplete ? columnRules.filteredRows : filtered;
  const tableRowCount = tableRows.length;
  const pageCount = Math.max(1, Math.ceil(tableRowCount / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleRows = tableRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const hasActiveFilters = filterDocs !== "all" || filterStatus !== "all" || quickMode !== "all";

  function applyQuickSelection(value: ShippingQuickSelection) {
    if (value === "all") {
      setFilterStatus("all");
      setFilterDocs("all");
      setQuickMode("all");
    } else if (value === "LOADING" || value === "VERIFIED" || value === "FINALIZED") {
      setFilterStatus(value);
      setFilterDocs("all");
      setQuickMode("all");
    } else if (value === "missing" || value === "has") {
      setFilterStatus("all");
      setFilterDocs(value);
      setQuickMode("all");
    } else {
      setFilterStatus("all");
      setFilterDocs("all");
      setQuickMode(value);
    }
  }

  const shipmentFilters = {
    search,
    setSearch,
    filterDocs,
    setFilterDocs,
    filterStatus,
    setFilterStatus,
    destinationFilter,
    setDestinationFilter,
    shippingCompanyFilter,
    setShippingCompanyFilter,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
  };
  return {
    navigate,
    ...shipmentFilters,
    quickMode,
    setQuickMode,
    setPage,
    pageSize,
    setPageSize,
    showFilters,
    setShowFilters,
    docsRowId,
    setDocsRowId,
    waRowId,
    setWaRowId,
    shippingInvoiceInputRef,
    doneExpanded,
    setDoneExpanded,
    donePage,
    setDonePage,
    pendingDoneId,
    setPendingDoneId,
    pendingDeleteId,
    setPendingDeleteId,
    me,
    colVis,
    toggleCol,
    showAllCols,
    hiddenCount,
    clientLeft,
    containerLeft,
    isLoading,
    activeError,
    activeComplete,
    refetchActive,
    completeDoneRows,
    doneLoading,
    doneError,
    columnRules,
    tableRowCount,
    done,
    doneTotal,
    doneTotalPages,
    docsRow,
    patchRowMutation,
    syncOrderMutation,
    doneMutation,
    restoreMutation,
    deleteRowMutation,
    handleShippingInvoiceFileChange,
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
