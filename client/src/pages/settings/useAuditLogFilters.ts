// Extracted from ./AuditLogAuditLog.tsx
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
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
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState<SettingsAuditLogRow | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ERP phones read activity as day-grouped cards; the six-column table needs a desktop width.
  const appMode = useAppMode();
  const erpPhone = useErpPhoneLayout() && appMode === "erp";

  const handleSearchChange = useCallback((value: string) => {
    setFilterSearch(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setDebouncedSearch(value);
    }, 350);
  }, []);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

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
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        const requestError = new Error(payload?.message || "Failed to fetch activity history") as Error & {
          status?: number;
          code?: string;
        };
        requestError.status = res.status;
        requestError.code = payload?.code;
        throw requestError;
      }
      return res.json();
    },
  });

  const selectedLogId = selectedLog?.id ?? null;
  const { data: selectedLogDetail } = useQuery({
    queryKey: ["/api/audit-log/detail", activeCompanyId, selectedLogId],
    enabled: activeCompanyId !== null && selectedLogId !== null,
    queryFn: async () => {
      const response = await apiRequest("GET", `/api/audit-log?detailId=${selectedLogId}`);
      if (!response.ok) throw new Error("Failed to load activity details");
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
    handleSearchChange,
    data,
    isLoading,
    error,
    refetch,
    isFetching,
    selectedLogDetail,
  };
}
