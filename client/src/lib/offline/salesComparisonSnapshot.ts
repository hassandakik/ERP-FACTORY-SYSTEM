import { isSnapshotRow, OfflineSnapshotError, pick, type Row } from "./offlineSnapshotFields";

export function salesComparisonSnapshot(parsed: unknown, parsedUrl: URL): string {
  const { record, requestedCodes } = comparisonRequest(parsed, parsedUrl);
  const responseCodes = Array.isArray(record.companyCodes) ? record.companyCodes.map(String) : [];
  const companies = Array.isArray(record.companies) ? record.companies : [];
  const rows = Array.isArray(record.rows) ? record.rows : [];
  verifyComparisonResponse(record, parsedUrl, requestedCodes, { responseCodes, companies, rows });
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyIds: record.companyIds,
    companyCodes: responseCodes,
    companies: companies.map((company) => pick(company as Row, ["id", "code", "name"])),
    startDate: record.startDate,
    endDate: record.endDate,
    capturedAt: record.capturedAt,
    complete: true,
    rows: rows.map((row) =>
      pick(row as Row, [
        "stockItemId",
        "stockItemCode",
        "stockItemName",
        "stockGroupName",
        "quantity",
        "totalSales",
        "costProfit",
        "companyId",
        "companyCode",
        "companyName",
      ])
    ),
  });
}

function comparisonRequest(parsed: unknown, parsedUrl: URL) {
  const allowed = new Set(["startDate", "endDate", "companyFilter", "offlineScope"]);
  const requestedCodes = (parsedUrl.searchParams.get("companyFilter") ?? "")
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  if (
    parsedUrl.searchParams.get("offlineScope") !== "exact-v1" ||
    [...parsedUrl.searchParams.keys()].some((key) => !allowed.has(key)) ||
    requestedCodes.length < 2 ||
    new Set(requestedCodes).size !== requestedCodes.length ||
    !isSnapshotRow(parsed)
  )
    throw new OfflineSnapshotError("OFFLINE_SALES_COMPARISON_SCOPE");
  return { record: parsed as Row, requestedCodes };
}
function verifyComparisonResponse(
  record: Row,
  parsedUrl: URL,
  requestedCodes: string[],
  { responseCodes, companies, rows }: { responseCodes: string[]; companies: unknown[]; rows: unknown[] }
) {
  if (
    record.basisVersion !== "sales-comparison-exact-v1" ||
    record.complete !== true ||
    JSON.stringify(responseCodes) !== JSON.stringify(requestedCodes) ||
    record.startDate !== parsedUrl.searchParams.get("startDate") ||
    record.endDate !== parsedUrl.searchParams.get("endDate") ||
    companies.length !== requestedCodes.length ||
    rows.length > 10_000 ||
    companies.some(
      (company) => !company || typeof company !== "object" || !requestedCodes.includes(String((company as Row).code))
    ) ||
    rows.some((row) => !row || typeof row !== "object" || !requestedCodes.includes(String((row as Row).companyCode)))
  )
    throw new OfflineSnapshotError("OFFLINE_SALES_COMPARISON_INCOMPLETE");
}
