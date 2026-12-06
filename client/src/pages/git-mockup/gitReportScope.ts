import type { CompanyViewMode, GitContainersResponse } from "./types";

// A linked physical container can belong to the source company but be authorized in the
// selected destination company. Trust the server's report scope, not individual row owner IDs.
export function isCompleteGitReport(
  data: GitContainersResponse & { hasMore?: boolean },
  mode: CompanyViewMode,
  activeCompanyId: number
): boolean {
  if (data.hasMore || !Array.isArray(data.containers) || data.containers.length !== data.total) return false;
  return mode === "all" ? data.mode === "all" : data.mode === "single" && data.companyId === activeCompanyId;
}
