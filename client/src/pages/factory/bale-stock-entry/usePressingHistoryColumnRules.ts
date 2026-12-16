import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PressingReportFilters } from "@shared/pressingReportContracts";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import {
  pressingDisplayDateTime,
  type PressingDetailRow,
  type PressingCondensedRow,
  type PressingReportResponse,
} from "../pressing-scanner/pressingReportClient";
import { readPressingColumnHistory } from "../pressing-scanner/readPressingColumnHistory";
import { ROOT, workerName } from "./usePressingHistoryReportState";

const detailColumns = defineLoadedTableColumns(
  ["reference", "article", "product", "weight", "worker", "time"] as const,
  {
    reference: "Reference",
    article: "Article",
    product: "Product",
    weight: "KG",
    worker: "Scanned by",
    time: "Date & Time (Beirut)",
  },
  { reference: "text", article: "text", product: "text", weight: "number", worker: "text", time: "text" },
  {
    reference: (r: PressingDetailRow) => r.referenceNumber,
    article: (r: PressingDetailRow) => r.articleCode,
    product: (r: PressingDetailRow) => r.productName,
    weight: (r: PressingDetailRow) => r.weightKg,
    worker: (r: PressingDetailRow) => workerName(r.operatorName),
    time: (r: PressingDetailRow) => pressingDisplayDateTime(r.confirmedAt, r.timezoneName),
  }
);
const condensedColumns = defineLoadedTableColumns(
  ["day", "worker", "product", "items", "weight", "first", "last"] as const,
  {
    day: "Day",
    worker: "Worker",
    product: "Product name",
    items: "Items",
    weight: "KG",
    first: "First scan (Beirut)",
    last: "Last scan (Beirut)",
  },
  { day: "date", worker: "text", product: "text", items: "number", weight: "number", first: "text", last: "text" },
  {
    day: (r: PressingCondensedRow) => r.productionDate,
    worker: (r: PressingCondensedRow) => workerName(r.operatorName),
    product: (r: PressingCondensedRow) => r.productName,
    items: (r: PressingCondensedRow) => String(r.bales),
    weight: (r: PressingCondensedRow) => r.weightKg,
    first: (r: PressingCondensedRow) => pressingDisplayDateTime(r.firstScanAt, r.timezoneName),
    last: (r: PressingCondensedRow) => pressingDisplayDateTime(r.lastScanAt, r.timezoneName),
  }
);

export function usePressingHistoryColumnRules({
  companyId,
  userId,
  filters,
  live,
  liveReady,
  corrections,
}: HistoryRuleOptions) {
  const { scope, sameCompany, requested, setRequestedScope, page, setPage, snapshot } = useHistorySnapshot(
    companyId,
    userId,
    filters,
    corrections
  ); // A genuinely complete single-page result needs no additional network reads.
  const singlePage = buildSinglePage(liveReady, live, filters);
  const complete =
    sameCompany && !corrections
      ? requested
        ? !snapshot.isError
          ? snapshot.data
          : undefined
        : singlePage
      : undefined;
  const detailed = complete?.rows.filter((r): r is PressingDetailRow => "id" in r) ?? [];
  const condensed = complete?.rows.filter((r): r is PressingCondensedRow => !("id" in r)) ?? [];
  const reset = () => setPage(1);
  const ruleScope = JSON.stringify([scope, !!complete, requested, corrections]);
  const detailRules = useToolbarColumnRules(
    detailed,
    detailColumns,
    ruleScope,
    "pressing-history-detail",
    "Pressing detail column filters",
    reset
  );
  const condensedRules = useToolbarColumnRules(
    condensed,
    condensedColumns,
    ruleScope,
    "pressing-history-condensed",
    "Pressing summary column filters",
    reset
  );
  const rules = filters.mode === "detailed" ? detailRules : condensedRules;
  const count = rules.filteredRows.length;
  const pages = Math.max(1, Math.ceil(count / filters.limit));
  const currentPage = Math.min(page, pages);
  return {
    complete,
    requested,
    loading: requested && snapshot.isFetching,
    error: requested ? snapshot.error : null,
    request: () => {
      setRequestedScope(scope);
      reset();
    },
    clear: () => {
      setRequestedScope(null);
      detailRules.clear();
      condensedRules.clear();
      reset();
    },
    controls: complete ? rules.controls : null,
    count,
    pages,
    page: currentPage,
    setPage,
    details: detailRules.filteredRows.slice((currentPage - 1) * filters.limit, currentPage * filters.limit),
    condensed: condensedRules.filteredRows.slice((currentPage - 1) * filters.limit, currentPage * filters.limit),
  };
}

function buildSinglePage(liveReady: boolean, live: PressingReportResponse | undefined, filters: PressingReportFilters) {
  return liveReady && live && live.page === 1 && live.rows.length === live.total && live.mode === filters.mode
    ? live
    : undefined;
}
function useHistorySnapshot(companyId: number, userId: string, filters: PressingReportFilters, corrections: boolean) {
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const sameCompany = !selectedCompany || selectedCompany.id === companyId;
  const scopeFilters = { ...filters, page: 1, limit: 250, asOf: undefined };
  const scope = JSON.stringify([companyId, userId, selectedCompany?.role, scopeFilters]);
  const [requestedScope, setRequestedScope] = useState<string | null>(null);
  const requested = requestedScope === scope;
  if (requestedScope !== null && !requested) setRequestedScope(null);
  const [pageState, setPageState] = useState({ scope, page: 1 });
  const page = pageState.scope === scope ? pageState.page : 1;
  const setPage = (value: number) => setPageState({ scope, page: value });
  const snapshot = useQuery({
    queryKey: [ROOT, "data", companyId, userId, "column-history", scope],
    enabled: requested && sameCompany && !corrections,
    queryFn: ({ signal }) => readPressingColumnHistory(scopeFilters, signal),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    placeholderData: () => undefined,
    retry: false,
  });
  return { scope, sameCompany, requested, setRequestedScope, page, setPage, snapshot };
}

type HistoryRuleOptions = {
  companyId: number;
  userId: string;
  filters: PressingReportFilters;
  live?: PressingReportResponse;
  liveReady: boolean;
  corrections: boolean;
};
