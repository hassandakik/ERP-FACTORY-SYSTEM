import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { SackProfitReport } from "@shared/retailSackProfitability";
import { assertCompanyReadSnapshot, captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { getJson, type Location } from "./retailInventoryTypes";
import { profitHref, profitQuery, readProfitFilters, type ProfitFilters } from "./retailSackProfitabilityFilters";
import { API } from "@/lib/api/endpoints";
import { retailText } from "@/i18n/catalog/retail";

export const profitEndpoint = "/api/retail/sack-profitability";
export const profitPageSize = 40;
export const profitGroups = ["Sacks", "Suppliers", "Bale types"] as const;
export type ProfitGroup = (typeof profitGroups)[number];
export function profitGroupLabel(group: ProfitGroup): string {
  if (group === "Suppliers") return retailText("retail.suppliers");
  return group === "Sacks" ? retailText("retail.sacks") : retailText("retail.baleTypes");
}
export type ProfitReportScope = {
  companyId: number;
  assignedLocationId?: number | null;
  basePath: string;
  canExport: boolean;
  params: URLSearchParams;
  sackId?: number;
  compared: number[];
  navigate: (href: string) => void;
};

type ProfitLine = SackProfitReport["rows"][number] | SackProfitReport["items"][number];
const profitLines = (report: SackProfitReport) => [...report.rows, ...report.items];
const isProfitItem = (line: ProfitLine): line is SackProfitReport["items"][number] => "rowNumber" in line;
const profitLineKey = (line: ProfitLine) =>
  isProfitItem(line) ? `item-${line.sackId}-${line.rowNumber}-${line.locationId}` : `sack-${line.sackId}`;
/** Totals and groups cover the whole result on every page, so only the listed lines grow. */
const mergeProfitLines = (first: SackProfitReport, lines: ProfitLine[]): SackProfitReport => ({
  ...first,
  rows: lines.filter((line): line is SackProfitReport["rows"][number] => !isProfitItem(line)),
  items: lines.filter(isProfitItem),
});

function useProfitData(scope: ProfitReportScope, queryKey: string, page: number, setPage: (page: number) => void) {
  return useLoadedPages({
    page,
    onPageChange: setPage,
    scope: `${scope.companyId}|${queryKey}`,
    rowsOf: profitLines,
    rowKey: profitLineKey,
    merge: mergeProfitLines,
    pageQuery: (requestedPage) => {
      const offset = (requestedPage - 1) * profitPageSize;
      return {
        queryKey: ["retail-sack-profitability", scope.companyId, queryKey, offset],
        queryFn: async ({ signal }): Promise<SackProfitReport> => {
          const request = new URLSearchParams(queryKey);
          request.set("offset", String(scope.sackId ? 0 : offset));
          request.set("limit", String(profitPageSize));
          request.set("itemOffset", String(scope.sackId ? offset : 0));
          request.set("itemLimit", String(profitPageSize));
          const companySnapshot = captureCompanyReadSnapshot();
          assertCompanyReadSnapshot(companySnapshot);
          const result = await getJson<SackProfitReport>(profitEndpoint + "?" + request, signal);
          assertCompanyReadSnapshot(companySnapshot);
          return result;
        },
        staleTime: 0,
        retry: false,
      };
    },
  });
}

function useSackSelection(queryKey: string) {
  const [selection, setSelection] = useState({ key: queryKey, ids: [] as number[] });
  const [error, setError] = useState("");
  const selected = selection.key === queryKey ? selection.ids : [];
  function toggle(id: number) {
    const ids = selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id];
    if (ids.length > 200) {
      setError(retailText("retail.chooseUpTo200"));
      return;
    }
    setSelection({ key: queryKey, ids });
    setError("");
  }
  function clear() {
    setSelection({ key: "", ids: [] });
    setError("");
  }
  return { selected, toggle, error, clear, clearError: () => setError("") };
}

export function useRetailSackProfitReport(scope: ProfitReportScope) {
  const { assignedLocationId, sackId, companyId } = scope;
  const applied = readProfitFilters(scope.params, assignedLocationId);
  const filterQuery = profitQuery(applied, sackId, scope.compared);
  filterQuery.set("companyId", String(companyId));
  const queryKey = filterQuery.toString();
  const [page, setPage] = useState(1);
  const [group, setGroup] = useState<ProfitGroup>("Sacks");
  const selection = useSackSelection(queryKey);
  const report = useProfitData(scope, queryKey, page, setPage);
  const locations = useQuery({
    queryKey: ["retail-locations", companyId],
    queryFn: ({ signal }) => getJson<Location[]>(API.locations.list.path, signal),
    enabled: !assignedLocationId,
    staleTime: 60_000,
    retry: false,
  });
  const data = report.isError ? undefined : report.data;
  const detail = sackId ? data?.rows[0] : undefined;
  function open(filters: ProfitFilters, id?: number, comparison: number[] = []) {
    const query = profitQuery(filters, id, comparison);
    // Keep the original selection in the browser URL when opening a single sack.
    if (id && comparison.length) query.set("sackIds", comparison.join(","));
    selection.clear();
    setPage(1);
    scope.navigate(profitHref(scope.basePath, companyId, query));
  }
  return {
    scope,
    applied,
    queryKey,
    page,
    group,
    setGroup,
    selection,
    report,
    locations,
    data,
    detail,
    open,
    setPage,
  };
}

export type ProfitReportView = ReturnType<typeof useRetailSackProfitReport>;
