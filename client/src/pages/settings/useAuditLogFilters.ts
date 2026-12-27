// Extracted from ./AuditLogAuditLog.tsx
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { useDebouncedState } from "@/hooks/use-debounce";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { apiRequest } from "@/lib/queryClient";
import type { SettingsAuditLogRow } from "./settingsTypes";
import { type AuditLogProps } from "./AuditLogGroupLogsByDay";

export function useAuditLogFilters(defaultActions: Exclude<AuditLogProps["defaultActions"], undefined>) {
  const { selectedCompany, isLoading: isCompanyLoading } = useCompany();
  const activeCompanyId = selectedCompany?.id ?? null;

  const [filterAction, setFilterAction] = useState(defaultActions);
  const [filterModule, setFilterModule] = useState("");
  const [filterSearch, setFilterSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useDebouncedState(filterSearch, 350);
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState<SettingsAuditLogRow | null>(null);

  // ERP phones read activity as day-grouped cards; the six-column table needs a desktop width.
  const appMode = useAppMode();
  const erpPhone = useErpPhoneLayout() && appMode === "erp";

  useEffect(() => {
    setPage(1);
  }, [filterAction, filterModule, debouncedSearch, filterDateFrom, filterDateTo, activeCompanyId]);

  useEffect(() => {
    // A dialog opened under one company must disappear immediately when the
    // company changes, even while the new company history is still loading.
    setSelectedLog(null);
  }, [activeCompanyId, isCompanyLoading]);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: [
      "/api/audit-log",
      activeCompanyId,
      {
        action: filterAction === "all" ? "" : filterAction,
        module: filterModule,
        search: debouncedSearch,
        from: filterDateFrom,
        to: filterDateTo,
        page,
      },
    ],
    enabled: activeCompanyId !== null && !isCompanyLoading,
    queryFn: async () => {
      const params = new URLSearchParams({
        action: filterAction === "all" ? "all" : filterAction,
        module: filterModule,
        search: debouncedSearch,
        from: filterDateFrom,
        to: filterDateTo,
        page: page.toString(),
        limit: "50",
        profile: "summary",
      });
      const res = await apiRequest("GET", `/api/audit-log?${params.toString()}`);
      return res.json();
    },
  });

  const selectedLogId = selectedLog?.id ?? null;
  const { data: selectedLogDetail } = useQuery({
    queryKey: ["/api/audit-log/detail", activeCompanyId, selectedLogId],
    enabled: activeCompanyId !== null && selectedLogId !== null,
    queryFn: async () => {
      const response = await apiRequest("GET", `/api/audit-log?detailId=${selectedLogId}`);
      return response.json();
    },
  });
  return {
    selectedCompany,
    isCompanyLoading,
    activeCompanyId,
    filterAction,
    setFilterAction,
    filterModule,
    setFilterModule,
    filterSearch,
    setFilterSearch,
    setDebouncedSearch,
    filterDateFrom,
    setFilterDateFrom,
    filterDateTo,
    setFilterDateTo,
    page,
    setPage,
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
