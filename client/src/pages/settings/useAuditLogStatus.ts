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

  const errorStatus = error && "status" in error ? error.status : undefined;
  const errorCode = error && "code" in error ? error.code : undefined;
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
