// Extracted from ./useFactoryDaybookModel.ts: Factory Daybook filters, paged query and entry state.
import { useMemo, useEffect } from "react";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import type { DisplayEntry } from "./types";
import {
  entriesForCondensedRow,
  filterDaybookEntries,
  findDeepLinkedEntry,
  groupCondensedDaybookRows,
} from "./factoryDaybookEntryFilters";
import { useFactoryDaybookFilterState } from "./useFactoryDaybookFilterState";
import { factoryDaybookColumns } from "./factoryDaybookColumnHeaders";

type FilterState = ReturnType<typeof useFactoryDaybookFilterState>;

// ── URL deep link: ?entryId= or ?voucherId= on mount ─────────────────────
function useDaybookEntryDeepLink(
  entries: FilterState["entries"],
  isLoading: boolean,
  urlEntryHandled: boolean,
  setViewEntry: FilterState["setViewEntry"],
  setUrlEntryHandled: FilterState["setUrlEntryHandled"]
) {
  useEffect(() => {
    if (urlEntryHandled || isLoading || entries.length === 0) return;
    const link = findDeepLinkedEntry(entries);
    if (!link) return;
    setViewEntry(link.entry);
    setUrlEntryHandled(true);
    const url = new URL(window.location.href);
    url.searchParams.delete(link.param);
    window.history.replaceState({}, "", url.toString());
  }, [entries, isLoading, urlEntryHandled, setViewEntry, setUrlEntryHandled]);
}

// ── Active filters detection ──────────────────────────────────────────────
function hasActiveDaybookFilters(state: FilterState): boolean {
  return (
    state.periodFilter.preset !== "today" ||
    state.txTypeFilter !== "ALL" ||
    state.currencyFilter !== "ALL" ||
    state.statusFilter !== "all" ||
    !!state.searchQuery ||
    !!state.minAmount ||
    !!state.maxAmount
  );
}

export function useFactoryDaybookFiltersModel() {
  const factoryDaybookFilterState = useFactoryDaybookFilterState();
  const { currentUser, debouncedSearchQuery, urlEntryHandled, setUrlEntryHandled, entries, ...filterState } =
    factoryDaybookFilterState;
  const { isLoading, setViewEntry, isAdminOrOwner, statusFilter, minAmount, maxAmount, sortOrder } = filterState;

  useDaybookEntryDeepLink(entries, isLoading, urlEntryHandled, setViewEntry, setUrlEntryHandled);

  // ── Client-side filters (search, amount range, status) ────────────────────
  const toolbarFilteredEntries = useMemo(
    () =>
      filterDaybookEntries(entries, {
        isAdminOrOwner,
        role: currentUser?.role,
        userId: currentUser?.id,
        statusFilter,
        debouncedSearchQuery,
        minAmount,
        maxAmount,
        sortOrder,
      }),
    [
      entries,
      isAdminOrOwner,
      currentUser?.role,
      currentUser?.id,
      statusFilter,
      debouncedSearchQuery,
      minAmount,
      maxAmount,
      sortOrder,
    ]
  );

  // fetchAllDaybookEntries validates the complete authorized server result
  // before this hook receives it, so shared loaded-row facets are safe here.
  const columnHeaders = useLoadedTableColumnMenus(
    toolbarFilteredEntries,
    factoryDaybookColumns,
    `factory-daybook:${filterState.companyId ?? "none"}`,
    "factory-daybook",
    () => filterState.setExpandedRowKey(null)
  );
  const filteredEntries = columnHeaders.filteredRows;

  // ── Condensed grouped rows ────────────────────────────────────────────────
  const condensedRows = useMemo(
    () => groupCondensedDaybookRows(filteredEntries, columnHeaders.sorted),
    [filteredEntries, columnHeaders.sorted]
  );

  const getEntriesForCondensedRow = (rowKey: string): DisplayEntry[] => entriesForCondensedRow(filteredEntries, rowKey);

  return {
    ...filterState,
    filteredEntries,
    columnHeaders,
    condensedRows,
    getEntriesForCondensedRow,
    hasActiveFilters: hasActiveDaybookFilters(factoryDaybookFilterState) || columnHeaders.active,
  };
}
