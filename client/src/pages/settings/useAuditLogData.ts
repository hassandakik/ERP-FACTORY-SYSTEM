// Extracted from ./AuditLogAuditLog.tsx
import { useMemo } from "react";
import type { SettingsAuditLogRow } from "./settingsTypes";
import { groupLogsByDay, type AuditLogProps } from "./AuditLogGroupLogsByDay";
import type { useAuditLogFilters } from "./useAuditLogFilters";

export function useAuditLogData(
  {
    isCompanyLoading,
    activeCompanyId,
    isLoading,
    data,
    filterAction,
    filterModule,
    filterSearch,
    filterDateFrom,
    filterDateTo,
  }: Pick<
    ReturnType<typeof useAuditLogFilters>,
    | "isCompanyLoading"
    | "activeCompanyId"
    | "isLoading"
    | "data"
    | "filterAction"
    | "filterModule"
    | "filterSearch"
    | "filterDateFrom"
    | "filterDateTo"
  >,
  defaultActions: Exclude<AuditLogProps["defaultActions"], undefined>
) {
  const activityLoading = isCompanyLoading || activeCompanyId === null || isLoading;
  const rawAuditLogs: SettingsAuditLogRow[] = useMemo(() => data?.logs || [], [data?.logs]);

  // Defence in depth: the API is company-scoped, but the browser also rejects
  // any unexpected row so a stale cache or future backend regression cannot
  // display another company's activity.
  const auditLogs = useMemo(
    () => rawAuditLogs.filter((log) => Number(log.companyId) === activeCompanyId),
    [rawAuditLogs, activeCompanyId]
  );

  const totalPages = data?.totalPages || 1;
  const total = data?.total ?? null;
  const knownModules: string[] = data?.knownModules || [];
  const groupedDays = useMemo(() => groupLogsByDay(auditLogs), [auditLogs]);

  const isDirty =
    filterAction !== defaultActions ||
    filterModule !== "" ||
    filterSearch !== "" ||
    filterDateFrom !== "" ||
    filterDateTo !== "";
  return { activityLoading, auditLogs, totalPages, total, knownModules, groupedDays, isDirty };
}
