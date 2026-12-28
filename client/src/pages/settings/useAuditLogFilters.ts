// Extracted from ./AuditLogAuditLog.tsx
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { useDebouncedState } from "@/hooks/use-debounce";
import { usePaginatedFilterState, type FilterStateAction } from "@/hooks/use-paginated-filter-state";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { apiRequest } from "@/lib/queryClient";
import type { SettingsAuditLogRow } from "./settingsTypes";
import { type AuditLogProps } from "./AuditLogGroupLogsByDay";

/** The full changes of one opened entry; the list only carries summaries. */
function useAuditLogDetail(companyId: number | null, logId: number | null) {
  const { data } = useQuery({
    queryKey: ["/api/audit-log/detail", companyId, logId],
    enabled: companyId !== null && logId !== null,
    queryFn: async () => {
      const response = await apiRequest("GET", `/api/audit-log?detailId=${logId}`);
      return response.json();
    },
  });
  return data;
}

interface AuditLogPage {
  logs: SettingsAuditLogRow[];
  total?: number;
  totalPages?: number;
  knownModules?: string[];
}
const logsOf = (response: AuditLogPage) => response.logs ?? [];
const logKey = (log: SettingsAuditLogRow) => log.id;
const mergeLogs = (first: AuditLogPage, logs: SettingsAuditLogRow[]): AuditLogPage => ({ ...first, logs });

export function useAuditLogFilters(defaultActions: Exclude<AuditLogProps["defaultActions"], undefined>) {
  const { selectedCompany, isLoading: isCompanyLoading } = useCompany();
  const activeCompanyId = selectedCompany?.id ?? null;

  const { filters, setFilter, resetFilters, page, setPage } = usePaginatedFilterState({
    createInitialFilters: () => ({ action: defaultActions, module: "", search: "", dateFrom: "", dateTo: "" }),
    viewKey: `audit-log:${defaultActions}`,
    resetPageKey: activeCompanyId ?? undefined,
  });
  const {
    action: filterAction,
    module: filterModule,
    search: filterSearch,
    dateFrom: filterDateFrom,
    dateTo: filterDateTo,
  } = filters;
  const [debouncedSearch, setDebouncedSearch] = useDebouncedState(filterSearch, 350);
  const [selectedLog, setSelectedLog] = useState<SettingsAuditLogRow | null>(null);

  // ERP phones read activity as day-grouped cards; the six-column table needs a desktop width.
  const appMode = useAppMode();
  const erpPhone = useErpPhoneLayout() && appMode === "erp";

  useEffect(() => {
    // A dialog opened under one company must disappear immediately when the
    // company changes, even while the new company history is still loading.
    setSelectedLog(null);
  }, [activeCompanyId, isCompanyLoading]);

  const scope = {
    action: filterAction === "all" ? "" : filterAction,
    module: filterModule,
    search: debouncedSearch,
    from: filterDateFrom,
    to: filterDateTo,
  };
  const { data, isLoading, error, refetch, isFetching, pager } = useLoadedPages({
    page,
    onPageChange: setPage,
    scope: JSON.stringify([activeCompanyId, scope]),
    rowsOf: logsOf,
    rowKey: logKey,
    merge: mergeLogs,
    pageQuery: (requestedPage) => ({
      queryKey: ["/api/audit-log", activeCompanyId, { ...scope, page: requestedPage }],
      enabled: activeCompanyId !== null && !isCompanyLoading,
      queryFn: async (): Promise<AuditLogPage> => {
        const params = new URLSearchParams({
          ...scope,
          action: filterAction === "all" ? "all" : filterAction,
          page: requestedPage.toString(),
          limit: "50",
          profile: "summary",
        });
        const res = await apiRequest("GET", `/api/audit-log?${params.toString()}`);
        return res.json();
      },
    }),
  });

  const selectedLogDetail = useAuditLogDetail(activeCompanyId, selectedLog?.id ?? null);
  return {
    selectedCompany,
    isCompanyLoading,
    activeCompanyId,
    filterAction,
    setFilterAction: (next: FilterStateAction<typeof filterAction>) => setFilter("action", next),
    filterModule,
    setFilterModule: (next: FilterStateAction<string>) => setFilter("module", next),
    filterSearch,
    setFilterSearch: (next: FilterStateAction<string>) => setFilter("search", next),
    resetFilters: () => {
      resetFilters();
      setDebouncedSearch("");
    },
    filterDateFrom,
    setFilterDateFrom: (next: FilterStateAction<string>) => setFilter("dateFrom", next),
    filterDateTo,
    setFilterDateTo: (next: FilterStateAction<string>) => setFilter("dateTo", next),
    pager,
    selectedLog,
    setSelectedLog,
    erpPhone,
    data,
    isLoading,
    error,
    refetch,
    isFetching,
    selectedLogDetail,
  };
}
