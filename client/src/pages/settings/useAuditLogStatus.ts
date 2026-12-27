// Extracted from ./AuditLogAuditLog.tsx
import type { useAuditLogFilters } from "./useAuditLogFilters";

export function useAuditLogStatus({ error }: Pick<ReturnType<typeof useAuditLogFilters>, "error">) {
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
  return { isPermissionError, isCompanyError };
}
