// Extracted from ./useFactoryDaybookModel.ts: Factory Daybook filters, paged query and entry state.
import { searchAny } from "@shared/searchNormalization";
import { useMemo, useEffect } from "react";
import type { DisplayEntry } from "./types";
import { parseBalesMeta, expandBaleEntries, formatDaybookDescription, formatTxType } from "./daybookUtils";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";
import type { CondensedRow } from "./useFactoryDaybookModel";
import { useFactoryDaybookFilterState } from "./useFactoryDaybookFilterState";

export function useFactoryDaybookFiltersModel() {
  const factoryDaybookFilterState = useFactoryDaybookFilterState();
  const {
    wrapAdminAction,
    AdminDialog,
    formatDisplayDate,
    formatDisplayTime,
    toast,
    navigate,
    routePrefix,
    currentUser,
    isAdminOrOwner,
    initialDaybookStateRef,
    periodFilter,
    setPeriodFilter,
    txTypeFilter,
    setTxTypeFilter,
    currencyFilter,
    setCurrencyFilter,
    statusFilter,
    setStatusFilter,
    searchQuery,
    setSearchQuery,
    minAmount,
    setMinAmount,
    maxAmount,
    setMaxAmount,
    sortOrder,
    debouncedSearchQuery,
    expandedRowKey,
    setExpandedRowKey,
    scrollYRef,
    editEntry,
    setEditEntry,
    editDescription,
    setEditDescription,
    editAmountCurrency,
    setEditAmountCurrency,
    editAmountUsd,
    setEditAmountUsd,
    editTxDate,
    setEditTxDate,
    editReason,
    setEditReason,
    costEditEntry,
    setCostEditEntry,
    costEditAmount,
    setCostEditAmount,
    costEditReason,
    setCostEditReason,
    viewEntry,
    setViewEntry,
    voidEntry,
    setVoidEntry,
    deleteEntry,
    setDeleteEntry,
    isExportingDetailed,
    setIsExportingDetailed,
    urlEntryHandled,
    setUrlEntryHandled,
    stepPeriod,
    queryParams,
    entries,
    isLoading,
    isError,
    error,
    refetch,
    showAmounts,
    availableTxTypes,
  } = factoryDaybookFilterState;

  // ── URL deep link: ?entryId= or ?voucherId= on mount ─────────────────────
  useEffect(() => {
    if (urlEntryHandled || isLoading || entries.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const entryId = parseInt(params.get("entryId") ?? "");
    const voucherId = parseInt(params.get("voucherId") ?? "");
    if (!isNaN(entryId) && entryId !== 0) {
      const found = entries.find((e) => e.id === entryId);
      if (found) {
        setViewEntry(found);
        setUrlEntryHandled(true);
        const url = new URL(window.location.href);
        url.searchParams.delete("entryId");
        window.history.replaceState({}, "", url.toString());
      }
    } else if (!isNaN(voucherId) && voucherId !== 0) {
      const found = entries.find((e) => e.referenceId === voucherId);
      if (found) {
        setViewEntry(found);
        setUrlEntryHandled(true);
        const url = new URL(window.location.href);
        url.searchParams.delete("voucherId");
        window.history.replaceState({}, "", url.toString());
      }
    }
  }, [entries, isLoading, urlEntryHandled, setViewEntry, setUrlEntryHandled]);

  // ── Client-side filters (search, amount range, status) ────────────────────
  const filteredEntries = useMemo(() => {
    let result = entries;
    // Always hide worker edit audit entries
    result = result.filter((e) => e.txType !== "WORKER_EDITED");
    // Non-admins only see their own entries (View Only users are observers — they see everything)
    const ownEntriesUserId = currentUser?.id;
    if (!isAdminOrOwner && !isExistingRecordReadOnlyRole(currentUser?.role) && ownEntriesUserId) {
      result = result.filter((e) => e.createdBy === ownEntriesUserId);
    }
    if (statusFilter === "exclude") result = result.filter((e) => !e.optional);
    else if (statusFilter === "only") result = result.filter((e) => e.optional);
    if (debouncedSearchQuery.trim()) {
      result = result.filter((e) =>
        searchAny(debouncedSearchQuery, formatDaybookDescription(e), formatTxType(e.txType), e.txType)
      );
    }
    const minAmt = minAmount ? parseFloat(minAmount) : null;
    const maxAmt = maxAmount ? parseFloat(maxAmount) : null;
    if (minAmt !== null || maxAmt !== null) {
      result = result.filter((e) => {
        const amt = parseFloat(e.amountCurrency || "0");
        if (minAmt !== null && amt < minAmt) return false;
        if (maxAmt !== null && amt > maxAmt) return false;
        return true;
      });
    }
    result = [...result].sort((a, b) => {
      const aDate = a.effectiveDate || a.txDate;
      const bDate = b.effectiveDate || b.txDate;
      const dateCmp = aDate.localeCompare(bDate) || a.id - b.id;
      return sortOrder === "desc" ? -dateCmp : dateCmp;
    });
    return result;
  }, [
    entries,
    isAdminOrOwner,
    currentUser?.role,
    currentUser?.id,
    statusFilter,
    debouncedSearchQuery,
    minAmount,
    maxAmount,
    sortOrder,
  ]);

  // ── Condensed grouped rows ────────────────────────────────────────────────
  const condensedRows = useMemo(() => {
    const grouped: Record<string, CondensedRow> = {};
    filteredEntries.forEach((e) => {
      const eDate = e.effectiveDate || e.txDate;
      const key = `${eDate}|${e.txType}|${e.currencyCode}`;
      if (!grouped[key]) {
        grouped[key] = {
          date: eDate,
          txType: e.txType,
          currencyCode: e.currencyCode,
          count: 0,
          totalAmountCurrency: 0,
          fxRateToUsd: e.fxRateToUsd,
          totalAmountUsd: 0,
          key,
        };
      }
      // Count individual bales for BALE_STOCK_ENTRY so the count reflects bales not batches
      const baleCount = e.txType === "BALE_STOCK_ENTRY" ? Math.max(parseBalesMeta(e).length, 1) : 1;
      grouped[key].count += baleCount;
      grouped[key].totalAmountCurrency += parseFloat(e.amountCurrency || "0");
      grouped[key].totalAmountUsd += parseFloat(e.amountUsd || "0");
      if (grouped[key].fxRateToUsd !== e.fxRateToUsd) grouped[key].fxRateToUsd = null;
    });
    return Object.values(grouped).sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return a.txType.localeCompare(b.txType);
    });
  }, [filteredEntries]);

  const getEntriesForCondensedRow = (rowKey: string): DisplayEntry[] => {
    const [date, txType, currencyCode] = rowKey.split("|");
    const raw = filteredEntries.filter(
      (e) => (e.effectiveDate || e.txDate) === date && e.txType === txType && e.currencyCode === currencyCode
    );
    if (txType === "BALE_STOCK_ENTRY") {
      return raw.map((e) => ({ ...e, _vKey: String(e.id), _source: e }) as DisplayEntry);
    }
    return expandBaleEntries(raw);
  };

  // ── Active filters detection ──────────────────────────────────────────────
  const hasActiveFilters =
    periodFilter.preset !== "today" ||
    txTypeFilter !== "ALL" ||
    currencyFilter !== "ALL" ||
    statusFilter !== "all" ||
    !!searchQuery ||
    !!minAmount ||
    !!maxAmount;

  return {
    wrapAdminAction,
    AdminDialog,
    formatDisplayDate,
    formatDisplayTime,
    toast,
    navigate,
    routePrefix,
    isAdminOrOwner,
    initialDaybookStateRef,
    periodFilter,
    setPeriodFilter,
    txTypeFilter,
    setTxTypeFilter,
    currencyFilter,
    setCurrencyFilter,
    statusFilter,
    setStatusFilter,
    searchQuery,
    setSearchQuery,
    minAmount,
    setMinAmount,
    maxAmount,
    setMaxAmount,
    sortOrder,
    expandedRowKey,
    setExpandedRowKey,
    scrollYRef,
    editEntry,
    setEditEntry,
    editDescription,
    setEditDescription,
    editAmountCurrency,
    setEditAmountCurrency,
    editAmountUsd,
    setEditAmountUsd,
    editTxDate,
    setEditTxDate,
    editReason,
    setEditReason,
    costEditEntry,
    setCostEditEntry,
    costEditAmount,
    setCostEditAmount,
    costEditReason,
    setCostEditReason,
    viewEntry,
    setViewEntry,
    voidEntry,
    setVoidEntry,
    deleteEntry,
    setDeleteEntry,
    isExportingDetailed,
    setIsExportingDetailed,
    stepPeriod,
    queryParams,
    isLoading,
    isError,
    error,
    refetch,
    showAmounts,
    availableTxTypes,
    filteredEntries,
    condensedRows,
    getEntriesForCondensedRow,
    hasActiveFilters,
  };
}
