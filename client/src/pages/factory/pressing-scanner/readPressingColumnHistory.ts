import type { PressingReportFilters } from "@shared/pressingReportContracts";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { fetchPressingReport, type PressingReportResponse } from "./pressingReportClient";

export const PRESSING_COLUMN_HISTORY_LIMIT = 5000;

export function pressingHistoryRowKey(row: PressingReportResponse["rows"][number]): string {
  return "id" in row ? "detail:" + row.id : JSON.stringify([
    row.productionDate, row.machineId, row.operatorUserId, row.shiftId,
    row.articleCode, row.productName, row.voided,
  ]);
}

/** On-demand snapshot: never show facets for an incomplete paginated history. */
export async function readPressingColumnHistory(
  filters: PressingReportFilters,
  signal?: AbortSignal,
  fetchPage = fetchPressingReport,
): Promise<PressingReportResponse> {
  const scope = captureCompanyReadSnapshot();
  const check = () => {
    if (signal?.aborted) throw new DOMException("Request aborted", "AbortError");
    assertCompanyReadSnapshot(scope);
  };
  check();
  const first = await fetchPage({ ...filters, asOf: undefined, page: 1, limit: 250 }, signal);
  check();
  if (!Number.isSafeInteger(first.total) || first.total < 0 || first.total > PRESSING_COLUMN_HISTORY_LIMIT) {
    throw new Error("Narrow the report period to at most " + PRESSING_COLUMN_HISTORY_LIMIT + " rows/groups to enable column filters.");
  }
  if (!first.asOf || !Number.isFinite(Date.parse(first.asOf))) throw new Error("Pressing history cutoff is unavailable.");
  const rows: PressingReportResponse["rows"] = [];
  const seen = new Set<string>();
  const add = (response: PressingReportResponse, page: number) => {
    const expected = Math.min(first.limit, Math.max(0, first.total - (page - 1) * first.limit));
    if (response.mode !== filters.mode || response.total !== first.total || response.page !== page ||
        response.limit !== first.limit || Date.parse(response.asOf) !== Date.parse(first.asOf) ||
        response.rows.length !== expected) throw new Error("Pressing history changed; refresh and try again.");
    for (const row of response.rows) {
      if (("id" in row) !== (filters.mode === "detailed")) throw new Error("Unexpected pressing history row type.");
      const key = pressingHistoryRowKey(row);
      if (seen.has(key)) throw new Error("Pressing history contains duplicate page rows; refresh and try again.");
      seen.add(key);
      rows.push(row);
    }
  };
  if (first.limit !== 250) throw new Error("Unexpected pressing history page size.");
  add(first, 1);
  for (let page = 2; page <= Math.ceil(first.total / first.limit); page++) {
    check();
    const next = await fetchPage({ ...filters, asOf: first.asOf, page, limit: first.limit }, signal);
    check();
    add(next, page);
  }
  check();
  if (rows.length !== first.total) throw new Error("Complete pressing history could not be confirmed.");
  return { ...first, rows };
}
