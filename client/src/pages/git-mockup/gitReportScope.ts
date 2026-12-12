import type { CompanyViewMode, EnrichedContainerApi, GitContainersResponse } from "./types";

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


/** Group by the authorized destination, not the physical tracking-record owner.
 * One physical container contributes to exactly one group. Ambiguous links get
 * a separate, explicitly labelled group rather than duplicating their value.
 */
export function gitDetailCompany(row: EnrichedContainerApi): { id: string; name: string } {
  const destinations = [...new Map((row.linkedDestinationCompanies ?? []).map((company) => [company.id, company])).values()]
    .sort((a, b) => a.id - b.id);
  if (destinations.length === 1) {
    const destination = destinations[0];
    return { id: `company:${destination.id}`, name: destination.name };
  }
  if (destinations.length > 1) {
    return {
      id: `multiple:${destinations.map((company) => company.id).join(",")}`,
      name: `Multiple destinations — ${destinations.map((company) => company.name).join(" / ")}`,
    };
  }
  return { id: `company:${row.companyId}`, name: row.companyName };
}

export function groupGitDetailCompanies(rows: readonly EnrichedContainerApi[]) {
  const groups = new Map<string, { id: string; name: string; rows: EnrichedContainerApi[] }>();
  for (const row of rows) {
    const company = gitDetailCompany(row);
    const existing = groups.get(company.id);
    if (existing) existing.rows.push(row);
    else groups.set(company.id, { ...company, rows: [row] });
  }
  return [...groups.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  );
}
