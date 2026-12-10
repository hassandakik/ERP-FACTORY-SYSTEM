import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./useFactoryDaybookFiltersModel.ts
import { useState, useEffect, useRef, useCallback } from "react";
import { useLocation } from "wouter";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { useQuery } from "@tanstack/react-query";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { useAppMode } from "@/contexts/AppModeContext";
import { useCompany } from "@/contexts/CompanyContext";
import { useDaybookAmountAccess } from "./useDaybookAmountAccess";
import { PeriodFilterValue, getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useDateJump } from "@/hooks/use-date-jump";
import { useDebounce } from "@/hooks/use-debounce";
import { useDaybookDayKeys } from "@/components/daybook/useDaybookDayKeys";
import type { DaybookEntry, FactoryDaybookUIState } from "./types";
import { useDaybookTransactionTypes } from "./useDaybookTransactionTypes";
import { loadFactoryDaybookState } from "./daybookUiState";
import { shiftPeriod } from "./daybookUtils";
import { API } from "@/lib/api/endpoints";

const useView = scopedHistoryViewState("factory-daybook");
type StatusFilter = "all" | "exclude" | "only";
const defaultPeriod = (): PeriodFilterValue => getDefaultPeriodValue("today");

function daybookQueryParams({
  startDate,
  endDate,
  txTypeFilter,
  currencyFilter,
  statusFilter,
  debouncedSearchQuery,
  minAmount,
  maxAmount,
  sortOrder,
}: {
  startDate: string;
  endDate: string;
  txTypeFilter: string;
  currencyFilter: string;
  statusFilter: string;
  debouncedSearchQuery: string;
  minAmount: string;
  maxAmount: string;
  sortOrder: string;
}) {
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

  return queryParams;
}

export function useFactoryDaybookFilterState(transactionsActive: boolean) {
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const { formatDisplayDate, formatDisplayTime } = useDateFormat();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const appMode = useAppMode();
  const { selectedCompany } = useCompany();
  const routePrefix: "/properties" | "/factory" = appMode === "properties" ? "/properties" : "/factory";

  const { data: currentUser } = useQuery<{ id?: number; role?: string }>({ queryKey: [API.auth.me.path] });
  const isAdminOrOwner = hasRolePermission(currentUser?.role, "company.privileged");

  // ── Filter state ──────────────────────────────────────────────────────────
  // Restore any saved session state directly in the initializers (not in a
  // post-mount useEffect) so the very first query fires once, with the right
  // dates/filters — never "today" followed immediately by a second, wider fetch.
  const [saved] = useState<FactoryDaybookUIState | null>(loadFactoryDaybookState);
  const [periodFilter, setPeriodFilter] = useView("periodFilter", () => saved?.periodFilter || defaultPeriod());
  useDateJump((date) => setPeriodFilter({ fromDate: date, toDate: date, preset: "custom" }));
  const [txTypeFilter, setTxTypeFilter] = useView("txTypeFilter", () => saved?.txTypeFilter || "ALL");
  const [currencyFilter, setCurrencyFilter] = useView("currencyFilter", () => saved?.currencyFilter || "ALL");
  const [statusFilter, setStatusFilter] = useView("statusFilter", () => (saved?.statusFilter as StatusFilter) || "all");
  const [searchQuery, setSearchQuery] = useView("searchQuery", () => saved?.searchQuery || "");
  const [minAmount, setMinAmount] = useView("minAmount", () => saved?.minAmount || "");
  const [maxAmount, setMaxAmount] = useView("maxAmount", () => saved?.maxAmount || "");
  const [sortOrder] = useState<"asc" | "desc">(() => saved?.sortOrder || "desc");
  // Debounce both server filtering and the visible projection while typing.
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
  const queryParams = daybookQueryParams({
    startDate,
    endDate,
    txTypeFilter,
    currencyFilter,
    statusFilter,
    debouncedSearchQuery,
    minAmount,
    maxAmount,
    sortOrder,
  });
  const historical = Boolean(endDate && endDate < getAppDate());
  const enabled = transactionsActive && Boolean(selectedCompany?.id);
  const {
    data: entries = [],
    isSuccess,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<DaybookEntry[]>({
    queryKey: [
      API.factory.daybook.path,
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
    enabled,
    staleTime: historical ? 60_000 : 0,
    refetchOnMount: historical ? true : "always",
    refetchOnWindowFocus: Boolean(startDate && startDate === endDate),
    refetchOnReconnect: Boolean(startDate && startDate === endDate),
    // Never show a previous date/company/filter's transactions while fetching.
  });

  const amountAccess = useDaybookAmountAccess(selectedCompany?.id);

  const { availableTxTypes, setTypeMenuOpen, typeOptionsReady } = useDaybookTransactionTypes({
    companyId: selectedCompany?.id,
    startDate,
    endDate,
    currencyFilter,
    entries,
    queryParams,
    complete: isSuccess,
    enabled,
  });

  // A type can disappear after moving to another date or after deleting the
  // last matching entry. Reset it so the user isn't stuck on an empty filter.
  useEffect(() => {
    if (typeOptionsReady && transactionsActive && txTypeFilter !== "ALL" && !availableTxTypes.includes(txTypeFilter)) {
      setTxTypeFilter("ALL");
    }
  }, [typeOptionsReady, transactionsActive, txTypeFilter, availableTxTypes, setTxTypeFilter]);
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
    savedScrollY: saved?.scrollY ?? 0,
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
    ...amountAccess,
    availableTxTypes,
    setTypeMenuOpen,
  };
}
