// Extracted from ./AuditLogAuditLog.tsx
import { type AuditLogProps } from "./AuditLogGroupLogsByDay";
import type { useAuditLogFilters } from "./useAuditLogFilters";

export function useAuditLogStatus(
  {
    setFilterAction,
    setFilterModule,
    setFilterSearch,
    setDebouncedSearch,
    setFilterDateFrom,
    setFilterDateTo,
    setPage,
    error,
  }: Pick<
    ReturnType<typeof useAuditLogFilters>,
    | "setFilterAction"
    | "setFilterModule"
    | "setFilterSearch"
    | "setDebouncedSearch"
    | "setFilterDateFrom"
    | "setFilterDateTo"
    | "setPage"
    | "error"
  >,
  defaultActions: Exclude<AuditLogProps["defaultActions"], undefined>
) {
  const handleReset = () => {
    setFilterAction(defaultActions);
    setFilterModule("");
    setFilterSearch("");
    setDebouncedSearch("");
    setFilterDateFrom("");
    setFilterDateTo("");
    setPage(1);
  };

  const errorStatus = (error as unknown as (Error | null) & { status: unknown })?.status;
  const errorCode = (error as unknown as (Error | null) & { code: unknown })?.code;
  const isPermissionError =
    errorStatus === 403 ||
    String(error?.message || "")
      .toLowerCase()
      .includes("access denied") ||
    String(error?.message || "")
      .toLowerCase()
      .includes("permission");
  const isCompanyError = errorStatus === 409 || errorCode === "AUDIT_COMPANY_REQUIRED";
  return { handleReset, isPermissionError, isCompanyError };
}
