// Extracted from ./useFactoryDaybookModel.ts: Factory Daybook filters, paged query and entry state.
import { useMemo, useEffect } from "react";
import type { DisplayEntry } from "./types";
import {
  entriesForCondensedRow,
  filterDaybookEntries,
  findDeepLinkedEntry,
  groupCondensedDaybookRows,
} from "./factoryDaybookEntryFilters";
import { useFactoryDaybookFilterState } from "./useFactoryDaybookFilterState";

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
  const filteredEntries = useMemo(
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

  // ── Condensed grouped rows ────────────────────────────────────────────────
  const condensedRows = useMemo(() => groupCondensedDaybookRows(filteredEntries), [filteredEntries]);

  const getEntriesForCondensedRow = (rowKey: string): DisplayEntry[] => entriesForCondensedRow(filteredEntries, rowKey);

  return {
    ...filterState,
    filteredEntries,
    condensedRows,
    getEntriesForCondensedRow,
    hasActiveFilters: hasActiveDaybookFilters(factoryDaybookFilterState),
  };
}
