import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./useFactoryDaybookFiltersModel.ts
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { useAppMode } from "@/contexts/AppModeContext";
import { useCompany } from "@/contexts/CompanyContext";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import { PeriodFilterValue, getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useDateJump } from "@/hooks/use-date-jump";
import { useDebounce } from "@/hooks/use-debounce";
import { useDaybookDayKeys } from "@/components/daybook/useDaybookDayKeys";
import type { DaybookEntry, FactoryDaybookUIState } from "./types";
import { formatTxType } from "./daybookUtils";
import { loadFactoryDaybookState } from "./daybookUiState";
import { shiftPeriod } from "./daybookUtils";

const useView = scopedHistoryViewState("factory-daybook");
type StatusFilter = "all" | "exclude" | "only";
const defaultPeriod = (): PeriodFilterValue => getDefaultPeriodValue("today");

export function useFactoryDaybookFilterState() {
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const { formatDisplayDate, formatDisplayTime } = useDateFormat();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const appMode = useAppMode();
  const { selectedCompany } = useCompany();
  const routePrefix: "/properties" | "/factory" = appMode === "properties" ? "/properties" : "/factory";

  const { data: currentUser } = useQuery<{ id?: number; role?: string }>({ queryKey: ["/api/auth/me"] });
  const isAdminOrOwner =
    currentUser?.role === "Admin" || currentUser?.role === "Owner" || currentUser?.role === "Developer";

  // ── Filter state ──────────────────────────────────────────────────────────
  // Restore any saved session state directly in the initializers (not in a
  // post-mount useEffect) so the very first query fires once, with the right
  // dates/filters — never "today" followed immediately by a second, wider fetch.
  const initialDaybookStateRef = useRef<FactoryDaybookUIState | null>(loadFactoryDaybookState());
  const saved = initialDaybookStateRef.current;
  const [periodFilter, setPeriodFilter] = useView("periodFilter", () => saved?.periodFilter || defaultPeriod());
  useDateJump((date) => setPeriodFilter({ fromDate: date, toDate: date, preset: "custom" }));
  const [txTypeFilter, setTxTypeFilter] = useView("txTypeFilter", () => saved?.txTypeFilter || "ALL");
  const [currencyFilter, setCurrencyFilter] = useView("currencyFilter", () => saved?.currencyFilter || "ALL");
  const [statusFilter, setStatusFilter] = useView("statusFilter", () => (saved?.statusFilter as StatusFilter) || "all");
  const [searchQuery, setSearchQuery] = useView("searchQuery", () => saved?.searchQuery || "");
  const [minAmount, setMinAmount] = useView("minAmount", () => saved?.minAmount || "");
  const [maxAmount, setMaxAmount] = useView("maxAmount", () => saved?.maxAmount || "");
  const [sortOrder] = useState<"asc" | "desc">(() => initialDaybookStateRef.current?.sortOrder || "desc");
  // searchQuery filters client-side only (not part of the query key below), but debounce
  // it anyway so rapid typing doesn't thrash the derived filteredEntries memo on large lists.
  const debouncedSearchQuery = useDebounce(searchQuery, 250);

  // ── View/UX state ─────────────────────────────────────────────────────────
  const [expandedRowKey, setExpandedRowKey] = useView<string | null>("expandedRowKey", null);
  const [selectedRowId] = useState<string | null>(null);
  const scrollYRef = useRef(0);

  // ── Dialog state ──────────────────────────────────────────────────────────
  const [editEntry, setEditEntry] = useState<DaybookEntry | null>(null);
  const [editDescription, setEditDescription] = useState("");
  const [editAmountCurrency, setEditAmountCurrency] = useState("");
  const [editAmountUsd, setEditAmountUsd] = useState("");
  const [editTxDate, setEditTxDate] = useState("");
  const [editReason, setEditReason] = useState("");
  const [costEditEntry, setCostEditEntry] = useState<DaybookEntry | null>(null);
  const [costEditAmount, setCostEditAmount] = useState("");
  const [costEditReason, setCostEditReason] = useState("");
  const [viewEntry, setViewEntry] = useState<DaybookEntry | null>(null);
  const [voidEntry, setVoidEntry] = useState<DaybookEntry | null>(null);
  const [deleteEntry, setDeleteEntry] = useState<DaybookEntry | null>(null);
  const [isExportingDetailed, setIsExportingDetailed] = useState(false);
  const [urlEntryHandled, setUrlEntryHandled] = useState(false);

  // ── Derive API date params from periodFilter ──────────────────────────────
  const startDate = periodFilter.fromDate;
  const endDate = periodFilter.toDate;

  const stepPeriod = useCallback((days: number) => setPeriodFilter((p) => shiftPeriod(p, days)), [setPeriodFilter]);

  // ── Keyboard date navigation ("-" / "+") ─────────────────────────────────
  useDaybookDayKeys(stepPeriod);

  // ── Scroll selected row into view ─────────────────────────────────────────
  useEffect(() => {
    if (!selectedRowId) return;
    const el = document.querySelector(`[data-row-id="${selectedRowId}"]`);
    if (el) el.scrollIntoView({ block: "nearest", behavior: "auto" });
  }, [selectedRowId]);

  // ── API query ─────────────────────────────────────────────────────────────
  const queryParams = new URLSearchParams();
  // Empty values are intentional: their presence prevents the paged backend
  // from applying its today-only default when the UI selects All Time.
  queryParams.set("startDate", startDate);
  queryParams.set("endDate", endDate);
  if (txTypeFilter !== "ALL") queryParams.set("txType", txTypeFilter);
  if (currencyFilter !== "ALL") queryParams.set("currencyCode", currencyFilter);
  if (statusFilter !== "all") queryParams.set("optionalStatus", statusFilter);
  if (debouncedSearchQuery.trim()) queryParams.set("search", debouncedSearchQuery.trim());
  if (minAmount.trim()) queryParams.set("minAmount", minAmount.trim());
  if (maxAmount.trim()) queryParams.set("maxAmount", maxAmount.trim());
  queryParams.set("sortOrder", sortOrder);

  const {
    data: entries = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<DaybookEntry[]>({
    queryKey: [
      "/api/factory/daybook",
      selectedCompany?.id,
      startDate,
      endDate,
      txTypeFilter,
      currencyFilter,
      statusFilter,
      debouncedSearchQuery,
      minAmount,
      maxAmount,
      sortOrder,
    ],
    queryFn: async ({ signal }) => {
      // Keep the table and totals hidden until every matching transaction is
      // available. The loader uses small server-side batches (not UI pagination)
      // and rejects incomplete results rather than showing misleading totals.
      const { fetchAllDaybookEntries } = await import("@/lib/daybookPaginationClient");
      return fetchAllDaybookEntries(new URLSearchParams(queryParams), signal);
    },
    // Same-day views refresh when returning to the app. Larger historical ranges
    // use the existing write invalidation instead of repeatedly downloading history.
    enabled: Boolean(selectedCompany?.id),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: Boolean(startDate && startDate === endDate),
    refetchOnReconnect: Boolean(startDate && startDate === endDate),
    // Never show a previous date/company/filter's transactions while fetching.
  });

  const { data: myErpPages } = useQuery<{ hiddenErpCostFields?: string[] }>({
    ...erpPageAccessQueryOptions(selectedCompany?.id, true),
  });
  const hiddenErpCosts: string[] = myErpPages?.hiddenErpCostFields ?? [];
  const showAmounts = !hiddenErpCosts.includes("daybook_amounts");

  // Keep the type dropdown in sync with transactions that actually exist for
  // the selected company and date range. Unlike the full daybook query, this
  // metadata query remains small even with a large history or a type filter.
  const {
    data: availableTypeData,
    isSuccess: typeOptionsReady,
    isFetching: isFetchingTypeOptions,
  } = useQuery<{
    types: string[];
  }>({
    queryKey: ["/api/factory/daybook", "filter-options", selectedCompany?.id, startDate, endDate, currencyFilter],
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const params = new URLSearchParams({
        filterOptions: "true",
        startDate: startDate || "",
        endDate: endDate || "",
      });
      if (currencyFilter !== "ALL") params.set("currencyCode", currencyFilter);
      const res = await fetch(`/api/factory/daybook?${params.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load daybook filter options");
      const result: { types?: unknown } = await res.json();
      if (!Array.isArray(result.types)) throw new Error("Invalid daybook filter options");
      return { types: result.types.filter((type): type is string => typeof type === "string") };
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const availableTxTypes = useMemo(
    () =>
      [
        ...new Set(
          (availableTypeData?.types ?? entries.map((entry) => entry.txType)).filter(
            (type) => type && type !== "WORKER_EDITED"
          )
        ),
      ].sort((a, b) => formatTxType(a).localeCompare(formatTxType(b))),
    [availableTypeData, entries]
  );

  // A type can disappear after moving to another date or after deleting the
  // last matching entry. Reset it so the user isn't stuck on an empty filter.
  useEffect(() => {
    if (
      typeOptionsReady &&
      !isFetchingTypeOptions &&
      txTypeFilter !== "ALL" &&
      !availableTxTypes.includes(txTypeFilter)
    ) {
      setTxTypeFilter("ALL");
    }
  }, [typeOptionsReady, isFetchingTypeOptions, txTypeFilter, availableTxTypes, setTxTypeFilter]);
  return {
    wrapAdminAction,
    AdminDialog,
    formatDisplayDate,
    formatDisplayTime,
    toast,
    navigate,
    routePrefix,
    companyId: selectedCompany?.id,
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
  };
}
